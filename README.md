# My AI — Self-Hosted AI Chatbot Gateway & Multi-Client Platform

Platform **AI Chatbot Gateway** ringan berbasis **FastAPI + MySQL + Ollama / OpenAI-compatible LLM** yang memungkinkan 1 server AI melayani banyak aplikasi/klien melalui 1 baris embeddable `<script>` widget, lengkap dengan:
- **Multi-Project API Key & Kuota Token Bulanan**
- **Usage Logging & Billing Summary** di MySQL (`my_ai.projects`, `my_ai.usage_logs`)
- **PostgreSQL `READ-ONLY` SQL Agent** (`gateway/sql_agent.py`) dengan validator query & auto-retry
- **Admin Dashboard** (`http://localhost:8000/admin`) untuk kelola projek klien & pantau pemakaian
- **Embeddable Floating Widget** (`widget/widget.js`) dengan card jawaban, status badge, tombol salin, dan riwayat harian otomatis
- **Open WebUI** (`http://localhost:3080`) untuk uji coba internal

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
- `LLM_BASE_URL` — default `http://127.0.0.1:11434/v1` (Ollama lokal)
- `LLM_MODEL` — contoh `qwen2.5:3b` (cepat untuk MacBook M1) atau `qwen2.5:7b` / `qwen2.5:14b`
- `ADMIN_KEY` — ganti dengan secret key yang kuat
- `MYSQL_*` — kredensial MySQL (`docker-compose.yml`)

### 2. Install & Jalankan Ollama + Model Qwen
```bash
# macOS (Homebrew)
brew install ollama

# Jalankan dengan optimasi kecepatan (Flash Attention + KV Cache q8 + 24h keep-alive)
launchctl setenv OLLAMA_FLASH_ATTENTION 1
launchctl setenv OLLAMA_KV_CACHE_TYPE q8_0
launchctl setenv OLLAMA_KEEP_ALIVE 24h
brew services start ollama

# Tarik model (pilih sesuai RAM/VRAM)
ollama pull qwen2.5:3b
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
- **Demo Widget:** `http://localhost:8000/`
- **Admin Dashboard:** `http://localhost:8000/admin` (login menggunakan `ADMIN_KEY` dari `.env`)
- **Open WebUI:** `http://localhost:3080/`
- **Health Check:** `http://localhost:8000/health`

---

## Dokumentasi Tambahan
- [DOCS_INTEGRASI.md](DOCS_INTEGRASI.md) — Panduan integrasi ke projek klien polosan (Widget + akun DB `ai_readonly`).
- [ROADMAP_MY_AI.md](ROADMAP_MY_AI.md) — Roadmap pengembangan fitur (Streaming SSE, Admin UI, RAG, MySQL klien, WhatsApp/Actions).
