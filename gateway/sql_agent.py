from __future__ import annotations

from collections.abc import AsyncIterator
import json
import re
import time
from typing import Any
from urllib.parse import unquote, urlparse

import httpx
import psycopg
from psycopg.rows import dict_row
import pymysql
import pymysql.cursors

_SCHEMA_CACHE: dict[str, tuple[float, tuple[dict[str, list[str]], list[str]]]] = {}
_SCHEMA_TTL_SECONDS = 300.0

_FORBIDDEN_SQL_RE = re.compile(
    r"\b(insert|update|delete|drop|alter|truncate|grant|revoke|create|copy|execute|exec|call|do|pg_sleep|pg_read_file|sleep|waitfor|load_file|outfile)\b",
    re.IGNORECASE,
)


def _detect_db_dialect(db_dsn: str) -> str:
    low = (db_dsn or "").strip().lower()
    if low.startswith(("mysql://", "mariadb://")):
        return "mysql"
    if low.startswith(("mssql://", "sqlserver://")):
        return "mssql"
    return "postgresql"


def _parse_dsn(db_dsn: str) -> dict[str, Any]:
    u = urlparse(db_dsn.strip())
    return {
        "host": u.hostname or "127.0.0.1",
        "port": u.port,
        "user": unquote(u.username) if u.username else "",
        "password": unquote(u.password) if u.password else "",
        "database": unquote(u.path.lstrip("/")) if u.path else "",
    }


def _dialect_meta(dialect: str) -> tuple[str, str, str]:
    if dialect == "mysql":
        return ("MySQL / MariaDB", "LIMIT 3", "LIKE")
    if dialect == "mssql":
        return ("Microsoft SQL Server (T-SQL)", "SELECT TOP 3 ...", "LIKE")
    return ("PostgreSQL", "LIMIT 3", "ILIKE")

_NEEDS_DB_RE = re.compile(
    r"\b(tampilkan|cari|cek|berapa|jumlah|daftar|list|stok|stock|po|pr|grn|"
    r"supplier|vendor|item|barang|harga|total|terbaru|pending|status|data|detail|"
    r"siapa|nama|user)\b",
    re.IGNORECASE,
)

_SOP_OR_GUIDE_RE = re.compile(
    r"\b(alur|cara|bagaimana|gimana|prosedur|sop|syarat|panduan|ketentuan|"
    r"apa itu|apakah bisa|bisa buat|bisa bikin|fitur|kemampuan)\b",
    re.IGNORECASE,
)


_SENSITIVE_COL_RE = re.compile(
    r"(password|passwd|secret|token|api_key|otp|reset_code|email|phone|hp|rekening|account_no)",
    re.IGNORECASE,
)


def _get_accessible_schema(db_dsn: str) -> tuple[dict[str, list[str]], list[str]]:
    now = time.monotonic()
    cached = _SCHEMA_CACHE.get(db_dsn)
    if cached and (now - cached[0]) < _SCHEMA_TTL_SECONDS:
        return cached[1]

    dialect = _detect_db_dialect(db_dsn)
    tables: dict[str, list[str]] = {}
    fks: list[str] = []

    if dialect == "mysql":
        cfg = _parse_dsn(db_dsn)
        conn = pymysql.connect(
            host=cfg["host"],
            port=cfg["port"] or 3306,
            user=cfg["user"],
            password=cfg["password"],
            database=cfg["database"],
            connect_timeout=5,
            read_timeout=10,
        )
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT TABLE_NAME, COLUMN_NAME
                    FROM information_schema.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE()
                    ORDER BY TABLE_NAME, ORDINAL_POSITION
                    """
                )
                for table_name, col_name in cur.fetchall():
                    tables.setdefault(table_name, []).append(col_name)
                try:
                    cur.execute(
                        """
                        SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
                        FROM information_schema.KEY_COLUMN_USAGE
                        WHERE TABLE_SCHEMA = DATABASE()
                          AND REFERENCED_TABLE_NAME IS NOT NULL
                        ORDER BY TABLE_NAME, COLUMN_NAME
                        """
                    )
                    for src_t, src_c, dst_t, dst_c in cur.fetchall():
                        if src_t in tables and dst_t in tables:
                            fks.append(f"{src_t}.{src_c} -> {dst_t}.{dst_c}")
                except Exception:
                    pass
        finally:
            conn.close()
    elif dialect == "mssql":
        try:
            import pymssql  # type: ignore
        except ImportError as exc:
            raise RuntimeError("Driver pymssql belum terpasang di server. Jalankan: pip install pymssql") from exc
        cfg = _parse_dsn(db_dsn)
        conn = pymssql.connect(
            server=cfg["host"],
            port=cfg["port"] or 1433,
            user=cfg["user"],
            password=cfg["password"],
            database=cfg["database"],
            login_timeout=5,
            timeout=10,
        )
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT TABLE_NAME, COLUMN_NAME
                    FROM INFORMATION_SCHEMA.COLUMNS
                    WHERE TABLE_CATALOG = DB_NAME()
                    ORDER BY TABLE_NAME, ORDINAL_POSITION
                    """
                )
                for table_name, col_name in cur.fetchall():
                    tables.setdefault(table_name, []).append(col_name)
                try:
                    cur.execute(
                        """
                        SELECT tp.name, cp.name, tr.name, cr.name
                        FROM sys.foreign_key_columns fkc
                        JOIN sys.tables tp ON fkc.parent_object_id = tp.object_id
                        JOIN sys.columns cp ON fkc.parent_object_id = cp.object_id AND fkc.parent_column_id = cp.column_id
                        JOIN sys.tables tr ON fkc.referenced_object_id = tr.object_id
                        JOIN sys.columns cr ON fkc.referenced_object_id = cr.object_id AND fkc.referenced_column_id = cr.column_id
                        """
                    )
                    for src_t, src_c, dst_t, dst_c in cur.fetchall():
                        if src_t in tables and dst_t in tables:
                            fks.append(f"{src_t}.{src_c} -> {dst_t}.{dst_c}")
                except Exception:
                    pass
        finally:
            conn.close()
    else:
        col_query = """
            SELECT c.table_name, c.column_name
            FROM information_schema.columns c
            JOIN information_schema.tables t
              ON t.table_schema = c.table_schema AND t.table_name = c.table_name
            WHERE c.table_schema = 'public'
              AND t.table_type IN ('BASE TABLE', 'VIEW')
              AND has_column_privilege(current_user, quote_ident(c.table_schema) || '.' || quote_ident(c.table_name), c.column_name, 'SELECT')
            ORDER BY c.table_name, c.ordinal_position
        """
        fk_query = """
            SELECT
                kcu.table_name AS src_table,
                kcu.column_name AS src_col,
                ccu.table_name AS dst_table,
                ccu.column_name AS dst_col
            FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu
              ON tc.constraint_name = kcu.constraint_name
             AND tc.table_schema = kcu.table_schema
            JOIN information_schema.constraint_column_usage ccu
              ON ccu.constraint_name = tc.constraint_name
             AND ccu.table_schema = tc.table_schema
            WHERE tc.constraint_type = 'FOREIGN KEY'
              AND tc.table_schema = 'public'
            ORDER BY kcu.table_name, kcu.column_name
        """
        with psycopg.connect(db_dsn, connect_timeout=5) as conn:
            with conn.cursor() as cur:
                cur.execute(col_query)
                for table_name, col_name in cur.fetchall():
                    tables.setdefault(table_name, []).append(col_name)
                try:
                    cur.execute(fk_query)
                    for src_t, src_c, dst_t, dst_c in cur.fetchall():
                        if src_t in tables and dst_t in tables:
                            fks.append(f"{src_t}.{src_c} -> {dst_t}.{dst_c}")
                except Exception:
                    pass

    result = (tables, fks)
    _SCHEMA_CACHE[db_dsn] = (now, result)
    return result


def get_schema_summary(db_dsn: str, question: str = "", system_prompt: str = "") -> str:
    tables, fks = _get_accessible_schema(db_dsn)
    if not tables:
        return "(tidak ada tabel yang dapat diakses)"

    if len(tables) <= 12:
        selected = list(tables.items())
    else:
        ctx_low = f"{question} {system_prompt}".lower()
        tokens = set(re.findall(r"[a-z0-9]{2,}", question.lower()))
        core = {
            "in_ms_item", "in_ms_item_stock", "in_ms_uom", "in_po", "in_po_detail",
            "in_pr", "in_pr_item", "in_grn", "in_grn_detail", "in_supplier",
            "ms_project", "ms_department", "ms_ai_knowledge", "ms_user",
        }
        scored: list[tuple[int, str, list[str]]] = []
        for tbl, cols in tables.items():
            score = 2 if tbl in core else 0
            if tbl.lower() in ctx_low:
                score += 6
            hay = f"{tbl} {' '.join(cols)}".lower()
            score += sum(1 for tok in tokens if tok in hay)
            scored.append((score, tbl, cols))
        scored.sort(key=lambda x: (-x[0], x[1]))
        selected = [(tbl, cols) for _, tbl, cols in scored[:12]]

    selected_names = {tbl for tbl, _ in selected}
    lines = [f"- {tbl}({', '.join(cols[:35])})" for tbl, cols in selected]
    rel_fks = [
        fk for fk in fks
        if fk.split(".", 1)[0] in selected_names and fk.split(" -> ", 1)[1].split(".", 1)[0] in selected_names
    ]
    if not rel_fks:
        pk_map = {
            cols[0]: tbl
            for tbl, cols in selected
            if cols and cols[0].endswith("_id")
        }
        for tbl, cols in selected:
            for col in cols[1:22]:
                target_tbl = pk_map.get(col)
                if target_tbl and target_tbl != tbl:
                    rel_fks.append(f"{tbl}.{col} -> {target_tbl}.{col}")
    if rel_fks:
        lines.append("\nRelasi JOIN:")
        lines.extend(f"- {fk}" for fk in rel_fks[:20])
    return "\n".join(lines)


def validate_readonly_sql(raw_sql: str, dialect: str = "postgresql") -> str:
    sql = raw_sql.strip()
    sql = re.sub(r"^```(?:sql)?\s*", "", sql, flags=re.IGNORECASE)
    sql = re.sub(r"\s*```$", "", sql).strip()
    sql = sql.rstrip(";").strip()

    if not sql:
        raise ValueError("Empty SQL query")
    if ";" in sql:
        raise ValueError("Multiple SQL statements are not allowed")
    if not re.match(r"^(select|with)\b", sql, re.IGNORECASE):
        raise ValueError("Only SELECT or WITH queries are allowed")
    if _FORBIDDEN_SQL_RE.search(sql):
        raise ValueError("Forbidden SQL keyword detected")

    if dialect == "mssql":
        m_lim = re.search(r"\blimit\s+(\d+)\b", sql, re.IGNORECASE)
        lim_n = min(int(m_lim.group(1)), 10) if m_lim else 10
        if m_lim:
            sql = re.sub(r"\s*\blimit\s+\d+\b", "", sql, flags=re.IGNORECASE).strip()
        if re.search(r"\btop\s+\d+\b", sql, re.IGNORECASE):
            sql = re.sub(
                r"\btop\s+(\d+)\b",
                lambda m: f"TOP {min(int(m.group(1)), 10)}",
                sql,
                count=1,
                flags=re.IGNORECASE,
            )
        elif not re.search(r"\bfetch\s+next\b", sql, re.IGNORECASE):
            sql = re.sub(
                r"^(select\s+(?:distinct\s+)?)",
                rf"\1TOP {lim_n} ",
                sql,
                count=1,
                flags=re.IGNORECASE,
            )
    else:
        if not re.search(r"\blimit\s+\d+\b", sql, re.IGNORECASE):
            sql = f"{sql} LIMIT 10"
        else:
            sql = re.sub(
                r"\blimit\s+(\d+)\b",
                lambda m: f"LIMIT {min(int(m.group(1)), 10)}",
                sql,
                flags=re.IGNORECASE,
            )
    return sql


def _split_multiword_ilike(sql: str) -> str | None:
    """If a query returned 0 rows with a multi-word ILIKE '%a b%', split into (col ILIKE '%a%' AND col ILIKE '%b%')."""
    changed = False

    def _repl(m: re.Match[str]) -> str:
        nonlocal changed
        col, term = m.group(1), m.group(2).strip()
        words = [w for w in term.split() if len(w) >= 1]
        if len(words) < 2:
            return m.group(0)
        changed = True
        conds = " AND ".join(f"{col} ILIKE '%{w}%'" for w in words[:4])
        return f"({conds})"

    new_sql = re.sub(
        r"([a-zA-Z_][a-zA-Z0-9_.]*)\s+ILIKE\s+'%([^'%]+)%'",
        _repl,
        sql,
        flags=re.IGNORECASE,
    )
    return new_sql if changed else None


def run_readonly_query(db_dsn: str, sql: str) -> list[dict[str, Any]]:
    dialect = _detect_db_dialect(db_dsn)
    safe_sql = validate_readonly_sql(sql, dialect=dialect)
    if dialect == "mysql":
        cfg = _parse_dsn(db_dsn)
        conn = pymysql.connect(
            host=cfg["host"],
            port=cfg["port"] or 3306,
            user=cfg["user"],
            password=cfg["password"],
            database=cfg["database"],
            connect_timeout=5,
            read_timeout=10,
            cursorclass=pymysql.cursors.DictCursor,
        )
        try:
            with conn.cursor() as cur:
                cur.execute(safe_sql)
                rows = cur.fetchmany(10)
            return [dict(r) for r in rows]
        finally:
            conn.close()
    if dialect == "mssql":
        try:
            import pymssql  # type: ignore
        except ImportError as exc:
            raise RuntimeError("Driver pymssql belum terpasang di server. Jalankan: pip install pymssql") from exc
        cfg = _parse_dsn(db_dsn)
        conn = pymssql.connect(
            server=cfg["host"],
            port=cfg["port"] or 1433,
            user=cfg["user"],
            password=cfg["password"],
            database=cfg["database"],
            login_timeout=5,
            timeout=10,
            as_dict=True,
        )
        try:
            with conn.cursor() as cur:
                cur.execute(safe_sql)
                rows = cur.fetchmany(10)
            return [dict(r) for r in rows]
        finally:
            conn.close()
    with psycopg.connect(db_dsn, connect_timeout=5, row_factory=dict_row) as conn:
        with conn.cursor() as cur:
            cur.execute(safe_sql)
            rows = cur.fetchmany(10)
    return [dict(r) for r in rows]


_STATUS_CODE_LABELS: dict[int, str] = {
    0: "Inactive",
    1: "New",
    2: "Edit",
    3: "Process",
    4: "Approved",
    5: "Disapproved",
    6: "Canceled",
    7: "Posted",
    8: "Closed",
    9: "Deleted",
    10: "Audit",
    11: "View",
    12: "Rejected",
    13: "Cash",
    14: "Unlock",
    15: "Print",
}


def _map_status_value(col_name: str, val: Any) -> Any:
    kl = col_name.lower()
    if kl == "status" or kl.endswith("_status") or kl.startswith("status_"):
        if isinstance(val, bool):
            return val
        try:
            code = int(str(val).strip())
            if code in _STATUS_CODE_LABELS:
                return _STATUS_CODE_LABELS[code]
        except Exception:
            pass
    return val


def _sanitize_rows_for_llm(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Strip internal primary/foreign key IDs while keeping business codes (po_code, pr_code, item_code)."""
    sanitized: list[dict[str, Any]] = []
    for row in rows:
        clean_row = {}
        for k, v in row.items():
            kl = k.lower()
            if (
                kl == "id"
                or kl.endswith("_id")
                or kl in {"user_created", "user_modified", "user_approved"}
                or _SENSITIVE_COL_RE.search(kl)
            ):
                continue
            clean_row[k] = _map_status_value(k, v)
        sanitized.append(clean_row if clean_row else row)
    return sanitized


def _extract_sql_json(text: str) -> str | None:
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    if not cleaned.startswith("{"):
        match = re.search(r"\{[^{}]*\"sql\"\s*:\s*\"[^\"]+\"[^{}]*\}", cleaned, re.DOTALL)
        if not match:
            return None
        cleaned = match.group(0)
    try:
        obj = json.loads(cleaned)
        sql = obj.get("sql")
        return str(sql).strip() if sql else None
    except Exception:
        return None


def _apply_model_opts(payload: dict[str, Any], llm_model: str) -> dict[str, Any]:
    if "qwen3" in llm_model.lower():
        payload["reasoning_effort"] = "none"
    return payload


_FILLER_WORDS = {
    "tolong", "mohon", "dong", "sih", "ya", "yah", "nih", "coba", "bisa", "lihat",
    "kasih", "tampilkan", "cek", "carikan", "berikan", "info", "data", "daftar", "list",
    "saja", "aja", "kah", "apa", "berapa", "yang", "di", "dari", "ke", "dan",
    "untuk", "dengan", "saat", "ini", "sekarang", "terkini", "tersebut", "nya",
}
_SYNONYMS = {
    "pemasok": "supplier",
    "vendor": "supplier",
    "terakhir": "terbaru",
    "departemen": "department",
    "persediaan": "stok",
    "stock": "stok",
}


def _normalize_question(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", text.lower()))


def _core_intent_set(text: str) -> set[str]:
    norm = _normalize_question(text).replace("paling baru", "terbaru").replace("sisa stok", "stok")
    tokens = [_SYNONYMS.get(t, t) for t in norm.split() if t not in _FILLER_WORDS]
    return set(tokens)


def _find_cached_sql(conn, project_id: int, question: str) -> str | None:
    if conn is None or project_id <= 0:
        return None
    norm_q = _normalize_question(question)
    if not norm_q:
        return None
    with conn.cursor() as cur:
        cur.execute(
            "SELECT question, sql_query FROM learned_queries WHERE project_id = %s ORDER BY hit_count DESC, updated_at DESC LIMIT 100",
            (project_id,),
        )
        rows = cur.fetchall()
    for r in rows:
        if _normalize_question(r["question"]) == norm_q:
            return r["sql_query"]
    core_q = _core_intent_set(question)
    if len(core_q) >= 2:
        for r in rows:
            if _core_intent_set(r["question"]) == core_q:
                return r["sql_query"]
    return None


def _format_cell_value(key: str, val: Any) -> str:
    if val is None or str(val).strip() == "":
        return "-"
    val = _map_status_value(key, val)
    k = key.lower()
    s = str(val).strip()
    is_money = any(tok in k for tok in ("harga", "price", "cost", "nilai", "amount", "total_harga", "totalgrand"))
    try:
        num = float(s)
        if is_money:
            rounded = int(round(num))
            return "Rp " + f"{rounded:,}".replace(",", ".")
        if abs(num - round(num)) < 1e-6:
            return f"{int(round(num)):,}".replace(",", ".")
        return f"{num:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    except Exception:
        return s


def _pretty_label(col: str) -> str:
    overrides = {
        "po_code": "No. PO",
        "po_date": "Tanggal PO",
        "pr_code": "No. PR",
        "date_prepare": "Tanggal Prepare",
        "grn_code": "No. GRN",
        "grn_date": "Tanggal GRN",
        "gi_code": "No. Issue",
        "gi_date": "Tanggal Keluar",
        "request_code": "No. Request",
        "request_date": "Tanggal Request",
        "return_code": "No. Return",
        "return_date": "Tanggal Return",
        "adj_code": "No. Adjustment",
        "adj_date": "Tanggal Adjustment",
        "item_code": "Kode Barang",
        "item_desc": "Nama Barang",
        "on_hand_qty": "Stok Fisik",
        "min_stock": "Minimum Stok",
        "uom_out_code": "Satuan",
        "unit_cost": "MAC / Harga",
        "total_harga": "Total Harga",
        "total_nilai_po": "Total Nilai PO",
        "supplier_name": "Supplier",
        "department_name": "Departemen",
        "departemen": "Departemen",
        "lokasi_gudang": "Lokasi Gudang",
        "lokasi": "Lokasi",
        "jumlah_po": "Jumlah PO",
        "jumlah_pr": "Jumlah PR",
        "total_qty": "Total Qty",
        "frekuensi_keluar": "Frekuensi Keluar",
        "frekuensi_minta": "Frekuensi Minta",
        "po_terakhir": "PO Terakhir",
        "remarks": "Keterangan",
        "status": "Status",
    }
    if col in overrides:
        return overrides[col]
    return " ".join(w.capitalize() for w in col.split("_"))


def _format_cached_rows_instantly(rows: list[dict[str, Any]]) -> str:
    if not rows:
        return "Tidak ditemukan data yang sesuai."
    if len(rows) == 1 and len(rows[0]) == 1:
        k, v = next(iter(rows[0].items()))
        return f"Ditemukan hasil:\n- **{_pretty_label(k)}**: {_format_cell_value(k, v)}"

    title_keys = (
        "po_code", "pr_code", "grn_code", "gi_code", "request_code", "return_code", "adj_code",
        "item_desc", "supplier_name", "department_name", "departemen", "nama_approver",
        "project_name", "company_proyek", "no_dokumen", "kode_dokumen",
    )
    cards: list[str] = [f"Ditemukan **{len(rows)} data**:"]
    for row in rows[:10]:
        title_col = next((k for k in title_keys if k in row and row[k]), None)
        if not title_col:
            title_col = next((k for k in row if not k.lower().endswith("_id") and row[k] is not None), list(row.keys())[0])
        title_val = str(row.get(title_col) or "-").strip()
        lines = [f"### {title_val}"]
        has_status = False
        for k, v in row.items():
            if k == title_col or k.lower().endswith("_id"):
                continue
            if k.lower() == "status":
                has_status = True
            lines.append(f"- {_pretty_label(k)}: {_format_cell_value(k, v)}")
        if not has_status and "min_stock" in row and "on_hand_qty" in row:
            try:
                if float(row["min_stock"] or 0) > 0 and float(row["on_hand_qty"] or 0) <= float(row["min_stock"]):
                    lines.append("- Status: Menipis")
            except Exception:
                pass
        cards.append("\n".join(lines))
    return "\n\n".join(cards)


def _get_learned_examples(conn, project_id: int, question: str, top_k: int = 3) -> list[dict[str, str]]:
    if conn is None or project_id <= 0:
        return []
    with conn.cursor() as cur:
        cur.execute(
            "SELECT question, sql_query, hit_count FROM learned_queries WHERE project_id = %s ORDER BY hit_count DESC, updated_at DESC LIMIT 50",
            (project_id,),
        )
        rows = cur.fetchall()
    if not rows:
        return []

    q_tokens = set(re.findall(r"[a-z0-9]{2,}", question.lower()))
    scored: list[tuple[int, dict[str, str]]] = []
    for r in rows:
        r_tokens = set(re.findall(r"[a-z0-9]{2,}", r["question"].lower()))
        overlap = len(q_tokens & r_tokens)
        if overlap > 0:
            scored.append((overlap, {"question": r["question"], "sql_query": r["sql_query"]}))
    scored.sort(key=lambda x: -x[0])
    return [item for _, item in scored[:top_k]]


def _save_learned_query(conn, project_id: int, question: str, sql_query: str) -> None:
    if conn is None or project_id <= 0:
        return
    clean_q = question.strip()[:480]
    if not clean_q:
        return
    with conn.cursor() as cur:
        cur.execute(
            "SELECT id FROM learned_queries WHERE project_id = %s AND question = %s LIMIT 1",
            (project_id, clean_q),
        )
        existing = cur.fetchone()
        if existing:
            cur.execute(
                "UPDATE learned_queries SET sql_query = %s, hit_count = hit_count + 1 WHERE id = %s",
                (sql_query, existing["id"]),
            )
        else:
            cur.execute(
                "INSERT INTO learned_queries (project_id, question, sql_query) VALUES (%s, %s, %s)",
                (project_id, clean_q, sql_query),
            )
    conn.commit()


async def _prepare_sql_or_direct(
    http_client: httpx.AsyncClient,
    llm_base_url: str,
    llm_api_key: str,
    llm_model: str,
    system_prompt: str,
    messages: list[dict[str, str]],
    db_dsn: str,
    db_conn=None,
    project_id: int = 0,
) -> tuple[str, Any, int, int, str | None]:
    last_user_msg = messages[-1].get("content", "") if messages else ""
    user_msgs = [m.get("content", "") for m in messages if m.get("role") == "user" and m.get("content")]
    schema_query = last_user_msg
    if len(user_msgs) >= 2 and len(last_user_msg.split()) <= 8:
        schema_query = f"{user_msgs[-2]} {last_user_msg}"
    endpoint = f"{llm_base_url.rstrip('/')}/chat/completions"
    headers = {"Authorization": f"Bearer {llm_api_key}"}

    # 1. Direct SQL Cache Hit (instant card formatting, 0 LLM calls)
    cached_sql = _find_cached_sql(db_conn, project_id, last_user_msg)
    if cached_sql:
        try:
            cached_rows = run_readonly_query(db_dsn, cached_sql)
            if cached_rows:
                _save_learned_query(db_conn, project_id, last_user_msg, cached_sql)
                return "direct", _format_cached_rows_instantly(cached_rows), 0, 0, cached_sql
        except Exception:
            pass

    # 1b. Conceptual / SOP questions with RAG context should answer directly without forcing SQL
    low_q = last_user_msg.lower()
    if "Referensi Knowledge Base Klien" in system_prompt and re.search(
        r"\b(apa perbedaan|perbedaan|bagaimana rumus|kapan pakai|apa itu|prosedur|bagaimana aturan)\b",
        low_q,
    ) and not re.search(r"\b(tampilkan|cek sisa|cek dokumen|kapan terakhir|siapa saja vendor|berapa total)\b", low_q):
        direct_msgs = [{"role": "system", "content": system_prompt}, *messages]
        resp_sop = await http_client.post(
            endpoint,
            json=_apply_model_opts(
                {"model": llm_model, "messages": direct_msgs, "temperature": 0.2, "max_tokens": 500, "stream": False},
                llm_model,
            ),
            headers=headers,
        )
        resp_sop.raise_for_status()
        d_sop = resp_sop.json()
        u_sop = d_sop.get("usage") or {}
        ans = ((d_sop.get("choices") or [{}])[0].get("message") or {}).get("content") or ""
        if ans.strip():
            return "direct", ans, int(u_sop.get("prompt_tokens", 0)), int(u_sop.get("completion_tokens", 0)), None

    dialect = _detect_db_dialect(db_dsn)
    dialect_label, limit_hint, like_op = _dialect_meta(dialect)
    schema_summary = get_schema_summary(db_dsn, schema_query, system_prompt)
    learned = _get_learned_examples(db_conn, project_id, schema_query)
    learned_block = ""
    if learned:
        examples_text = "\n".join(
            f'- Tanya: "{ex["question"]}" -> SQL: {ex["sql_query"]}' for ex in learned
        )
        learned_block = f"\n\nContoh SQL yang terbukti berhasil sebelumnya:\n{examples_text}"

    planner_system = (
        f"{system_prompt}{learned_block}\n\n"
        f"Anda terhubung ke database {dialect_label} (READ-ONLY). Daftar tabel dan kolom PERSIS:\n"
        f"{schema_summary}\n\n"
        "ATURAN WAJIB:\n"
        "1. Jika pertanyaan butuh data database, balas HANYA dengan JSON: "
        f'{{"sql": "SELECT ... {limit_hint}"}}\n'
        f"2. PENTING: Jika user bertanya 'berapa', 'berapa total', 'berapa banyak', atau 'ada berapa' (pertanyaan hitung), WAJIB gunakan SELECT COUNT(*) (atau SUM(...)) — DILARANG mengembalikan daftar baris {limit_hint}! Jika user meminta daftar ('tampilkan/lihat/daftar') tanpa angka, batasi 3 baris ({limit_hint}); jika menyebut angka, maksimal 10 baris.\n"
        "3. HANYA gunakan nama tabel dan kolom yang tertulis di daftar di atas. JANGAN menebak nama kolom.\n"
        "4. Gunakan JOIN sesuai Relasi JOIN agar hasil lengkap dan mudah dipahami manusia.\n"
        f"5. Jika user mencari nama barang/entitas multi-kata (misal 'kertas a4'), pecah kata kunci dengan AND (contoh: nama {like_op} '%kertas%' AND nama {like_op} '%a4%').\n"
        "6. Jika pertanyaan tidak butuh database (misal penjelasan/SOP/alur/kemampuan asisten), jawab langsung dengan paragraf rapi dan poin terstruktur dalam Bahasa Indonesia TANPA menyebut kata 'SQL', 'SELECT', 'query', atau nama tabel teknis. Jika user bertanya apakah Anda bisa membuat/mengubah/hapus data (seperti buat PO/PR), jawab JUJUR bahwa saat ini Anda hanya bisa membaca data & menjelaskan alurnya (belum bisa membuat/mengubah transaksi langsung)."
    )

    endpoint = f"{llm_base_url.rstrip('/')}/chat/completions"
    headers = {"Authorization": f"Bearer {llm_api_key}"}

    llm_messages = [{"role": "system", "content": planner_system}] + messages
    resp1 = await http_client.post(
        endpoint,
        json=_apply_model_opts(
            {
                "model": llm_model,
                "messages": llm_messages,
                "temperature": 0.0,
                "max_tokens": 400,
                "stream": False,
            },
            llm_model,
        ),
        headers=headers,
    )
    resp1.raise_for_status()
    data1 = resp1.json()
    u1 = data1.get("usage") or {}
    pt = int(u1.get("prompt_tokens", 0))
    ct = int(u1.get("completion_tokens", 0))
    first_content = (data1.get("choices") or [{}])[0].get("message", {}).get("content", "")

    candidate_sql = _extract_sql_json(first_content)
    is_sop_question = bool(_SOP_OR_GUIDE_RE.search(last_user_msg)) and not bool(
        re.search(r"\b(tampilkan|cari|cek|berapa|jumlah|daftar|list|terbaru|pending)\b", last_user_msg, re.IGNORECASE)
    )
    if not candidate_sql and _NEEDS_DB_RE.search(last_user_msg) and not is_sop_question:
        force_resp = await http_client.post(
            endpoint,
            json=_apply_model_opts(
                {
                    "model": llm_model,
                    "messages": llm_messages
                    + [
                        {
                            "role": "user",
                            "content": 'Pertanyaan ini WAJIB mengambil data nyata dari database. Balas HANYA dengan JSON: {"sql": "SELECT ..."}',
                        }
                    ],
                    "temperature": 0.0,
                    "stream": False,
                },
                llm_model,
            ),
            headers=headers,
        )
        force_resp.raise_for_status()
        force_data = force_resp.json()
        fu = force_data.get("usage") or {}
        pt += int(fu.get("prompt_tokens", 0))
        ct += int(fu.get("completion_tokens", 0))
        forced_content = (force_data.get("choices") or [{}])[0].get("message", {}).get("content", "")
        candidate_sql = _extract_sql_json(forced_content)
        if candidate_sql:
            first_content = forced_content

    if not candidate_sql:
        return "direct", first_content, pt, ct, None

    rows: list[dict[str, Any]] | None = None
    last_err: Exception | None = None
    for attempt in range(2):
        try:
            rows = run_readonly_query(db_dsn, candidate_sql)
            last_err = None
            break
        except Exception as exc:
            last_err = exc
            if attempt == 1:
                break
            fix_resp = await http_client.post(
                endpoint,
                json=_apply_model_opts(
                    {
                        "model": llm_model,
                        "messages": llm_messages
                        + [
                            {"role": "assistant", "content": first_content},
                            {
                                "role": "user",
                                "content": (
                                    f"SQL tersebut error: {exc}\n"
                                    "Perbaiki SQL HANYA menggunakan nama kolom yang ada di daftar skema. "
                                    'Balas HANYA dengan JSON: {"sql": "SELECT ..."}'
                                ),
                            },
                        ],
                        "temperature": 0.0,
                        "stream": False,
                    },
                    llm_model,
                ),
                headers=headers,
            )
            fix_resp.raise_for_status()
            fix_data = fix_resp.json()
            fu = fix_data.get("usage") or {}
            pt += int(fu.get("prompt_tokens", 0))
            ct += int(fu.get("completion_tokens", 0))
            fixed_content = (fix_data.get("choices") or [{}])[0].get("message", {}).get("content", "")
            fixed_sql = _extract_sql_json(fixed_content)
            if not fixed_sql:
                break
            candidate_sql = fixed_sql

    if last_err is not None or rows is None:
        return (
            "direct",
            "Maaf, saya belum menemukan struktur data yang tepat untuk pertanyaan itu. "
            "Coba sebutkan kata kunci yang lebih spesifik (misal kode barang, nomor PO, atau nama supplier).",
            pt,
            ct,
            candidate_sql,
        )

    if not rows:
        split_sql = _split_multiword_ilike(candidate_sql)
        if split_sql:
            try:
                retry_rows = run_readonly_query(db_dsn, split_sql)
                if retry_rows:
                    rows = retry_rows
                    candidate_sql = split_sql
            except Exception:
                pass

    if rows:
        _save_learned_query(db_conn, project_id, last_user_msg, candidate_sql)
    return "rows", rows, pt, ct, candidate_sql


async def generate_verified_sql(
    http_client: httpx.AsyncClient,
    llm_base_url: str,
    llm_api_key: str,
    llm_model: str,
    system_prompt: str,
    question: str,
    db_dsn: str,
    db_conn=None,
    project_id: int = 0,
) -> dict[str, Any]:
    """Generate a read-only PostgreSQL query via LLM and verify it against db_dsn (with 1 self-repair retry)."""
    dialect = _detect_db_dialect(db_dsn)
    dialect_label, limit_hint, like_op = _dialect_meta(dialect)
    schema_summary = get_schema_summary(db_dsn, question, system_prompt)
    learned = _get_learned_examples(db_conn, project_id, question)
    learned_block = ""
    if learned:
        examples_text = "\n".join(f'- Tanya: "{ex["question"]}" -> SQL: {ex["sql_query"]}' for ex in learned)
        learned_block = f"\n\nContoh SQL yang terbukti berhasil sebelumnya:\n{examples_text}"

    planner_system = (
        f"{system_prompt}{learned_block}\n\n"
        f"Anda adalah generator SQL {dialect_label} (READ-ONLY). Daftar tabel dan kolom PERSIS:\n"
        f"{schema_summary}\n\n"
        "ATURAN WAJIB:\n"
        f'1. Balas HANYA dengan JSON valid: {{"sql": "SELECT ... {limit_hint}"}}\n'
        "2. HANYA gunakan nama tabel dan kolom yang tertulis di daftar di atas.\n"
        "3. Gunakan JOIN yang sesuai agar hasilnya informatif dan manusiawi; bila menghitung jumlah dokumen saat JOIN detail, gunakan COUNT(DISTINCT ...).\n"
        "4. Ikuti PERSIS kode status dan relasi tabel pada system prompt (jangan mengarang angka status).\n"
        f"5. Untuk pencarian nama barang/entitas multi-kata, gunakan wildcard antar kata (mis. {like_op} '%kertas%a4%').\n"
        "6. Jika pertanyaan mengandung 'berapa', 'berapa total', 'berapa banyak', atau 'ada berapa', WAJIB gunakan SELECT COUNT(*) atau SUM(...) (bukan daftar baris). Maksimal 10 baris."
    )
    endpoint = f"{llm_base_url.rstrip('/')}/chat/completions"
    headers = {"Authorization": f"Bearer {llm_api_key}"}
    msgs: list[dict[str, str]] = [
        {"role": "system", "content": planner_system},
        {"role": "user", "content": question},
    ]

    last_err = "Model tidak menghasilkan SQL yang valid."
    for attempt in range(2):
        resp = await http_client.post(
            endpoint,
            json=_apply_model_opts(
                {"model": llm_model, "messages": msgs, "temperature": 0.0, "max_tokens": 500, "stream": False},
                llm_model,
            ),
            headers=headers,
        )
        resp.raise_for_status()
        content = ((resp.json().get("choices") or [{}])[0].get("message") or {}).get("content") or ""
        raw_sql = _extract_sql_json(content)
        if not raw_sql:
            m = re.search(r"(SELECT\s+[\s\S]+?)(?:;|$)", content, re.IGNORECASE)
            raw_sql = m.group(1).strip() if m else None
        if not raw_sql:
            last_err = "Model tidak mengembalikan JSON SQL."
            msgs.append({"role": "assistant", "content": content})
            msgs.append({"role": "user", "content": 'Balas HANYA dengan JSON valid: {"sql": "SELECT ..."}'})
            continue

        try:
            clean_sql = validate_readonly_sql(raw_sql, dialect=dialect)
            rows = run_readonly_query(db_dsn, clean_sql)
            return {"ok": True, "sql_query": clean_sql, "row_count": len(rows), "rows": _sanitize_rows_for_llm(rows[:5])}
        except Exception as exc:
            last_err = str(exc)
            if attempt == 0:
                msgs.append({"role": "assistant", "content": json.dumps({"sql": raw_sql})})
                msgs.append({"role": "user", "content": f"SQL gagal dijalankan: {last_err}\nPerbaiki SQL dan balas HANYA JSON {{\"sql\": \"...\"}}."})

    raise ValueError(last_err)


def _build_answer_messages(system_prompt: str, messages: list[dict[str, str]], rows: list[dict[str, Any]]) -> list[dict[str, str]]:
    db_result_text = json.dumps(_sanitize_rows_for_llm(rows), default=str, ensure_ascii=False)
    # Slim prompt: strip bulky SQL schema/RAG appendix so LLM formats the answer 2-3x faster
    slim_persona = system_prompt.split("\n\nReferensi Knowledge Base Klien")[0].split("\nKamus ")[0][:300]
    last_only = messages[-2:] if len(messages) > 2 else messages
    return [
        {
            "role": "system",
            "content": (
                f"{slim_persona}\n"
                "Jawab PERSIS sesuai pertanyaan user dalam Bahasa Indonesia yang singkat, padat, dan akurat.\n"
                "ATURAN KETAT:\n"
                "1. Jawab HANYA menggunakan kolom dan nilai yang ada di Data hasil di bawah.\n"
                "2. DILARANG menampilkan ID internal database (*_id). Kode dokumen dan nama BOLEH.\n"
                "3. Format uang dalam Rupiah (contoh: Rp 270.000) dan bulatkan stok bila .00.\n"
                "4. Awali 1 kalimat jumlah temuan, lalu buat **1 card `###` TERPISAH untuk SETIAP baris data** (maks 10 card):\n"
                "### <Nilai Utama>\n- <Label>: <Nilai>\n"
                "(Jika ada min_stock dan stok <= min_stock, tulis Status: Menipis. Jangan ulangi judul di baris `- Label: Nilai`.)\n"
                "5. Jika hanya angka tunggal/ringkasan, jawab dengan paragraf singkat. Jangan sebut kata SQL/query/tabel. DILARANG menggunakan tabel Markdown (`| ...`)."
            ),
        },
        *last_only,
        {
            "role": "user",
            "content": f"Data hasil:\n{db_result_text}",
        },
    ]


async def answer_with_sql_agent(
    http_client: httpx.AsyncClient,
    llm_base_url: str,
    llm_api_key: str,
    llm_model: str,
    system_prompt: str,
    messages: list[dict[str, str]],
    db_dsn: str,
    temperature: float = 0.2,
    db_conn=None,
    project_id: int = 0,
) -> tuple[str, int, int, str | None]:
    kind, data, pt, ct, candidate_sql = await _prepare_sql_or_direct(
        http_client, llm_base_url, llm_api_key, llm_model, system_prompt, messages, db_dsn, db_conn, project_id
    )
    if kind == "direct":
        return str(data), pt, ct, candidate_sql

    endpoint = f"{llm_base_url.rstrip('/')}/chat/completions"
    headers = {"Authorization": f"Bearer {llm_api_key}"}
    answer_messages = _build_answer_messages(system_prompt, messages, data)

    resp2 = await http_client.post(
        endpoint,
        json=_apply_model_opts(
            {
                "model": llm_model,
                "messages": answer_messages,
                "temperature": 0.1,
                "max_tokens": 700,
                "stream": False,
            },
            llm_model,
        ),
        headers=headers,
    )
    resp2.raise_for_status()
    data2 = resp2.json()
    u2 = data2.get("usage") or {}
    pt += int(u2.get("prompt_tokens", 0))
    ct += int(u2.get("completion_tokens", 0))
    final_reply = (data2.get("choices") or [{}])[0].get("message", {}).get("content", "")
    return final_reply, pt, ct, candidate_sql


async def stream_sql_agent(
    http_client: httpx.AsyncClient,
    llm_base_url: str,
    llm_api_key: str,
    llm_model: str,
    system_prompt: str,
    messages: list[dict[str, str]],
    db_dsn: str,
    db_conn=None,
    project_id: int = 0,
) -> AsyncIterator[tuple[str, Any]]:
    last_user_msg = next((m.get("content", "") for m in reversed(messages) if m.get("role") == "user"), "")
    is_sop_q = bool(_SOP_OR_GUIDE_RE.search(last_user_msg)) and not bool(
        re.search(r"\b(tampilkan|cari|cek|berapa|jumlah|daftar|list|terbaru|pending)\b", last_user_msg, re.IGNORECASE)
    )
    yield ("status", "Mencari referensi & menyusun jawaban..." if is_sop_q else "Memeriksa skema & data database...")
    kind, data, pt, ct, candidate_sql = await _prepare_sql_or_direct(
        http_client, llm_base_url, llm_api_key, llm_model, system_prompt, messages, db_dsn, db_conn, project_id
    )
    if kind == "direct":
        text = str(data)
        yield ("delta", text)
        yield ("done", (text, pt, ct, candidate_sql))
        return

    yield ("status", "Menyusun jawaban...")
    endpoint = f"{llm_base_url.rstrip('/')}/chat/completions"
    headers = {"Authorization": f"Bearer {llm_api_key}"}
    answer_messages = _build_answer_messages(system_prompt, messages, data)
    payload = _apply_model_opts(
        {
            "model": llm_model,
            "messages": answer_messages,
            "temperature": 0.1,
            "max_tokens": 700,
            "stream": True,
        },
        llm_model,
    )

    chunks: list[str] = []
    async with http_client.stream("POST", endpoint, json=payload, headers=headers) as resp:
        resp.raise_for_status()
        async for raw_line in resp.aiter_lines():
            line = raw_line.strip()
            if not line.startswith("data:"):
                continue
            body_str = line[5:].strip()
            if body_str == "[DONE]":
                break
            try:
                evt = json.loads(body_str)
                delta = ((evt.get("choices") or [{}])[0].get("delta") or {}).get("content") or ""
                if delta:
                    chunks.append(delta)
                    yield ("delta", delta)
            except Exception:
                continue

    full_reply = "".join(chunks)
    yield ("done", (full_reply, pt, ct, candidate_sql))
