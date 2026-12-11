from __future__ import annotations

import io
import json
import math
import re
from pathlib import Path

import httpx
from docx import Document
from pypdf import PdfReader

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md", ".html"}
MAX_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB

_STOPWORDS = {
    "yang", "dan", "di", "ke", "dari", "untuk", "pada", "dengan", "adalah",
    "ini", "itu", "atau", "jika", "bila", "agar", "apa", "bagaimana", "gimana",
    "cara", "alur", "saya", "anda", "kita", "bisa", "dapat", "akan", "sudah",
}

_SECRET_LEAK_RE = re.compile(
    r"(-----BEGIN [A-Z ]+PRIVATE KEY-----|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}|password\s*[:=]\s*\S+)",
    re.IGNORECASE,
)


async def verify_document_with_ai(
    http_client: httpx.AsyncClient,
    llm_base_url: str,
    llm_api_key: str,
    llm_model: str,
    project_name: str,
    filename: str,
    text: str,
) -> dict:
    """Verify uploaded document readability, secret hygiene, and relevance using My AI."""
    if _SECRET_LEAK_RE.search(text):
        return {
            "verdict": "ditolak",
            "summary": "Dokumen terdeteksi mengandung pola kredensial/password/private key.",
        }

    sample = re.sub(r"\s+", " ", text).strip()[:1600]
    if len(sample) < 40:
        return {
            "verdict": "peringatan",
            "summary": "Teks dokumen sangat sedikit (kemungkinan PDF hasil scan gambar).",
        }

    payload: dict = {
        "model": llm_model,
        "messages": [
            {
                "role": "system",
                "content": (
                    "Anda verifier dokumen Knowledge Base. Periksa cuplikan dokumen untuk projek "
                    f'"{project_name}". Balas HANYA JSON valid: '
                    '{"verdict":"layak|peringatan","summary":"ringkasan 1 kalimat Bahasa Indonesia tentang isi dokumen"}'
                ),
            },
            {
                "role": "user",
                "content": f"Nama file: {filename}\nCuplikan isi:\n{sample}",
            },
        ],
        "temperature": 0.0,
        "max_tokens": 180,
        "stream": False,
    }
    if "qwen3" in llm_model.lower():
        payload["reasoning_effort"] = "none"

    try:
        resp = await http_client.post(
            f"{llm_base_url.rstrip('/')}/chat/completions",
            json=payload,
            headers={"Authorization": f"Bearer {llm_api_key}"},
            timeout=25.0,
        )
        resp.raise_for_status()
        content = (resp.json().get("choices") or [{}])[0].get("message", {}).get("content", "")
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", content.strip(), flags=re.IGNORECASE)
        parsed = json.loads(cleaned)
        verdict = str(parsed.get("verdict", "layak")).lower()
        if verdict not in {"layak", "peringatan"}:
            verdict = "layak"
        return {
            "verdict": verdict,
            "summary": str(parsed.get("summary") or "Dokumen terbaca dan siap diindeks."),
        }
    except Exception:
        return {
            "verdict": "layak",
            "summary": "Teks dokumen berhasil diekstrak dan diindeks.",
        }


def extract_text_from_bytes(filename: str, raw: bytes) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Format file tidak didukung ({ext}). Gunakan PDF, DOCX, TXT, MD, atau HTML.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise ValueError("Ukuran file maksimal 5 MB.")

    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(raw))
        pages = [(page.extract_text() or "").strip() for page in reader.pages]
        return "\n\n".join(p for p in pages if p)

    if ext == ".docx":
        doc = Document(io.BytesIO(raw))
        parts = [p.text.strip() for p in doc.paragraphs if p.text and p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip() for c in row.cells if c.text and c.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
        return "\n".join(parts)

    text = raw.decode("utf-8", errors="ignore")
    if ext == ".html":
        text = re.sub(r"<(script|style)[^>]*>.*?</\1>", " ", text, flags=re.IGNORECASE | re.DOTALL)
        text = re.sub(r"<[^>]+>", " ", text)
    return text


def chunk_text(text: str, chunk_size: int = 650, overlap: int = 100) -> list[str]:
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        return []
    chunks: list[str] = []
    start = 0
    while start < len(cleaned):
        end = min(len(cleaned), start + chunk_size)
        if end < len(cleaned):
            space_idx = cleaned.rfind(" ", start + chunk_size // 2, end)
            if space_idx > start:
                end = space_idx
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(cleaned):
            break
        start = max(end - overlap, start + 1)
    return chunks


async def get_embedding(
    http_client: httpx.AsyncClient,
    llm_base_url: str,
    text: str,
    embed_model: str = "nomic-embed-text",
) -> list[float] | None:
    endpoint = f"{llm_base_url.rstrip('/')}/embeddings"
    try:
        resp = await http_client.post(
            endpoint,
            json={"model": embed_model, "input": text[:2000]},
            timeout=15.0,
        )
        if resp.status_code != 200:
            return None
        data = resp.json()
        emb = (data.get("data") or [{}])[0].get("embedding")
        return [float(x) for x in emb] if isinstance(emb, list) and emb else None
    except Exception:
        return None


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na > 0 and nb > 0 else 0.0


async def search_relevant_chunks(
    http_client: httpx.AsyncClient,
    llm_base_url: str,
    conn,
    project_id: int,
    query: str,
    top_k: int = 3,
    embed_model: str = "nomic-embed-text",
) -> list[str]:
    with conn.cursor() as cur:
        cur.execute(
            "SELECT content, embedding_json FROM knowledge_chunks WHERE project_id = %s",
            (project_id,),
        )
        rows = cur.fetchall()

    if not rows:
        return []

    q_tokens = {t for t in re.findall(r"[a-z0-9_/-]{2,}", query.lower()) if len(t) >= 2}
    has_embeddings = any(r.get("embedding_json") for r in rows)
    if has_embeddings:
        q_emb = await get_embedding(http_client, llm_base_url, query, embed_model)
        if q_emb:
            vec_scored: list[tuple[float, str]] = []
            for r in rows:
                raw_emb = r.get("embedding_json")
                if not raw_emb:
                    continue
                try:
                    c_emb = json.loads(raw_emb)
                    sim = cosine_similarity(q_emb, c_emb)
                    content_low = (r["content"] or "").lower()
                    kw_hits = sum(1 for tok in q_tokens if tok in content_low) if q_tokens else 0
                    hybrid_score = sim + min(0.45, kw_hits * 0.12)
                    if hybrid_score > 0.25:
                        vec_scored.append((hybrid_score, r["content"]))
                except Exception:
                    continue
            if vec_scored:
                vec_scored.sort(key=lambda x: -x[0])
                return [c for _, c in vec_scored[:top_k]]

    tokens = [
        t for t in re.findall(r"[a-z0-9]{2,}", query.lower())
        if t not in _STOPWORDS
    ]
    if not tokens:
        return []

    kw_scored: list[tuple[int, str]] = []
    for row in rows:
        content = row["content"]
        low = content.lower()
        score = sum(low.count(tok) for tok in tokens)
        if score > 0:
            kw_scored.append((score, content))

    kw_scored.sort(key=lambda x: -x[0])
    return [c for _, c in kw_scored[:top_k]]
