# My AI — Self-Hosted AI Chatbot Gateway & Multi-Client Platform

Platform **AI Chatbot Gateway** ringan berbasis **FastAPI + MySQL/MariaDB + `llama-server` / Ollama** yang memisahkan 3 permukaan utama:
- **Chat UI Umum (`/`)** — antarmuka obrolan ala ChatGPT/Gemini (`widget/chat.html`) yang terpisah total dari data & database klien (`POST /v1/general/chat/stream`).
- **Admin Dashboard (`/admin`)** — kelola projek klien, kuota token, Knowledge Base (RAG), **🎨 Kustomisasi Widget** (color picker, 8 palet warna, live preview, Quick Prompts), dan **🧠 Memori & Latihan AI** (Golden Queries, **✨ Generate SQL dengan AI**, Test Run SQL, review feedback 👍/👎).
- **Embeddable Floating Widget (`/widget.js`)** — cukup 1 baris `<script>` di website klien, tampilan *dark-glass* modern dengan Quick Prompts slide, animasi proses, **Executive Data Cards**, feedback 👍/👎, dan kustomisasi dinamis dari `GET /v1/widget/config`.
- **PostgreSQL `READ-ONLY` SQL Agent (`gateway/sql_agent.py`)** — Direct SQL Cache (`learned_queries`), schema pruning, multi-turn context, & validator ketat.
- **Usage Logging & Billing Summary** di MySQL/MariaDB (`projects`, `usage_logs`, `knowledge_chunks`, `learned_queries`, `chat_feedback`).

---

## Prasyarat
- **macOS (Apple Silicon disarankan)** atau **Linux Server (GPU NVIDIA untuk produksi)**
- **Docker & Docker Compose**
- **Python 3.11+**
- **Ollama** (atau server `llama.cpp` / `vLLM` dengan endpoint `/v1/chat/completions`)

---

## Cara Install & Menjalankan (How to Install)

### 1. Clone Repository & Siapkan Environment
```bash
git clone <URL_REPO_GITHUB_ANDA> "My AI"
cd "My AI"
cp .env.example .env
```
Sesuaikan `.env`:
- `LLM_BASE_URL` — `http://127.0.0.1:11434/v1` (Ollama Mac) atau `http://127.0.0.1:8081/v1` (`llama-server` Windows)
- `LLM_MODEL` — `qwen3.5:4b` (Mac Ollama) atau `Qwen3.5-4B-Q4_K_M.gguf` (Windows `llama-server --gpu-layers 99 --reasoning off`)
- `ADMIN_KEY` — ganti dengan secret key yang kuat
- `MYSQL_*` — kredensial MySQL/MariaDB (`my_ai`)

### 2. Install & Jalankan Ollama + Model Qwen
```bash
# macOS (Homebrew)
brew install ollama

# Jalankan dengan optimasi kecepatan (Flash Attention + KV Cache q8 + 24h keep-alive)
launchctl setenv OLLAMA_FLASH_ATTENTION 1
launchctl setenv OLLAMA_KV_CACHE_TYPE q8_0
launchctl setenv OLLAMA_KEEP_ALIVE 24h
brew services start ollama

# Tarik model yang sesuai dengan produksi
ollama pull qwen3.5:4b
```

### 3. Jalankan MySQL & Open WebUI (Docker)
```bash
docker compose up -d --wait mysql
docker compose up -d open-webui
```

### 4. Install Dependensi Python & Jalankan Gateway
```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r gateway/requirements.txt

uvicorn gateway.app:app --host 0.0.0.0 --port 8000
```

---

## Akses Layanan
- **Chat UI Umum (ala ChatGPT):** `http://localhost:8000/`
- **Admin Dashboard:** `http://localhost:8000/admin` (login menggunakan `ADMIN_KEY` dari `.env`)
- **Demo Floating Widget Klien:** `http://localhost:8000/demo`
- **Health Check:** `http://localhost:8000/health`

*(Pada server Windows produksi `D-SHARINGPRO`, port publiknya adalah `:8080` → `http://103.152.141.126:8080/`.)*

---

## Dokumentasi Tambahan
- [DOCS_INTEGRASI.md](DOCS_INTEGRASI.md) — Panduan integrasi ke projek klien (`widget.js` + akun DB `ai_readonly` + kustomisasi).
- [BENCHMARK_MODEL_LOKAL.md](BENCHMARK_MODEL_LOKAL.md) — Hasil uji silang 6 model lokal × 2 engine (`llama-server` vs `Ollama`) di GTX 1660 Ti 6 GB.
- [ROADMAP_MY_AI.md](ROADMAP_MY_AI.md) — Roadmap pengembangan fitur & optimasi.
