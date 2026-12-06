# Roadmap Pengembangan `My AI` (Local Dev → SaaS Multi-Klien)

Dokumen ini merangkum rencana bertahap pengembangan `My AI` di `/Users/haiat/kerja/My AI` dari kondisi saat ini hingga siap dijual ke banyak klien.

---

## Status Selesai (Update 5 Des 2026)
* [x] **Gateway & SQL Agent (`gateway/app.py`, `gateway/sql_agent.py`):** PostgreSQL `READ-ONLY` (`ai_readonly`), auto-deteksi relasi `Foreign Key` + inferensi `*_id`, ringkasan 12 tabel + `cols[:35]`, auto-split pencarian multi-kata (`_split_multiword_ilike`), `temperature: 0.0`, SOP guard, sanitasi ID/kolom sensitif, dan **Direct SQL Cache (`learned_queries`)** + **Answer Cache (TTL 120s)**.
* [x] **Streaming SSE (`POST /v1/chat/stream` + `widget/widget.js`):** Status progres instan + aliran token kata demi kata, *Data Card* dengan badge header, *Step Card* bernomor, *Context Bar*, *Quick Prompts* geser, dan dukungan **Mode Proxy Backend (`data-chat-url`)**.
* [x] **RAG & Knowledge Templates (`gateway/rag.py`, `gateway/templates_kb.py`):** Upload `.pdf`, `.docx`, `.txt`, `.md`, `.html`, AI Document Verifier anti-bocor secret, plus 3 template klien (`.md` ERP, `.docx` TiketKita, `.pdf` TokoLaris) di `/admin`.
* [x] **Keamanan & Kuota:** Auth `/v1beta` dikunci wajib API key (`401`), query `usage_logs` terindeks penuh, dan kuota token dibebaskan sementara (`enforce_token_limit: False`).
* [x] **Server Windows 24 Jam (`D-SHARINGPRO` / `100.72.146.3`):** Tailscale + OpenSSH aktif, `llama-server` (`Qwen3.5-4B-Q4_K_M` di `:8080`), MariaDB (`MyAIMariaDB`, data `my_ai` termigrasi: 3 projek, 134 chunks, 29 *learned queries*), dan `MyAIGateway` (`:8000`) berjalan native tanpa Docker Desktop.

---

## Task Berikutnya (Antrean Upgrade)
* [ ] **Tuning GPU Windows (Opsional nanti):** Naikkan `--gpu-layers` `llama-server` di `D-SHARINGPRO` dari `20` ke `~28–32` (memakai sisa ~2,4 GB VRAM GTX 1660 Ti) + atur **Never Sleep** & Auto-Start `llama-server` + `cloudflared` di Windows.
* [ ] **Otomasi Onboarding Klien (`/admin`):** Tombol *Test Koneksi DB*, *Auto-Scan Schema* (hapus sisa `core` TPD di `sql_agent.py`), *Generator Script `ai_readonly`*, dan *Auto-Build System Prompt*.
* [ ] **Keamanan & Config ala Mailtrap:** Login Admin (`admin_users` username/password), Rate Limit per IP, `allowed_origins` (Domain Whitelist), copy config `.env` di `/admin`, dan auto-cleanup `learned_queries`.
* [ ] **Channel Telegram Bot:** Webhook Telegram per projek klien (kuota tetap bebas).
* [ ] **Perluasan Sumber Data:** Multi-DB (`mysql://`, `mssql://`) di `sql_agent.py` dan upload `.xlsx`/`.csv` di `rag.py`.
* [ ] **Push ke GitHub Pribadi:** Tambahkan remote GitHub pribadi & push 3 branch (`staging` default, `development`, `production`).

---

## Fase 1 — UX Cepat & Manajemen Klien (*Prioritas Utama*)

### 1A. Streaming Jawaban (`SSE` — Kata per Kata)
* **Tujuan:** Kata pertama tampil dalam ~1 detik agar chat terasa responsif tanpa menunggu seluruh paragraf selesai.
* **Perubahan File:**
  * `gateway/app.py` — tambah endpoint `POST /v1/chat/stream` (`StreamingResponse` `text/event-stream`).
  * `gateway/sql_agent.py` — langkah 1 (planner SQL) tetap non-stream; langkah 2 (merangkai jawaban) pakai `stream: True` ke LLM.
  * `widget/widget.js` — baca `ReadableStream` (`fetch`) dan update isi bubble secara bertahap.
* **Selesai jika:** Pertanyaan umum & hasil SQL tampil kata demi kata di browser, dan token tetap tercatat ke `usage_logs`.

### 1B. Dashboard Admin Web (`/admin`)
* **Tujuan:** Kelola klien, API key, `db_dsn`, kuota, dan pantau billing tanpa query MySQL manual.
* **Perubahan File:**
  * `gateway/app.py` — tambah endpoint `PATCH /admin/projects/{id}` (edit prompt, kuota, aktif/nonaktif), `DELETE /admin/projects/{id}`, dan `GET /admin` (menyajikan halaman admin).
  * `gateway/admin.html` *(baru)* — UI ringan (HTML + vanilla JS) dengan login `X-Admin-Key` (disimpan di `sessionStorage`), form tambah/edit projek, salin snippet `<script>`, dan tabel pemakaian token bulanan.
* **Keamanan:** Proteksi `require_admin` di semua endpoint `/admin/*`; `db_dsn` dimask password-nya saat ditampilkan di daftar.
* **Selesai jika:** Bisa membuat, mengedit, menonaktifkan klien, dan melihat total token dari browser.

---

## Fase 2 — Knowledge Base Dokumen (`RAG` per Projek)

### 2. Upload & Pencarian Dokumen SOP / PDF / FAQ
* **Tujuan:** Klien paket Basic/Pro bisa upload SOP/katalog/FAQ tanpa menjejali `system_prompt`.
* **Perubahan File:**
  * `gateway/requirements.txt` — tambah `pypdf` (ekstrak teks PDF).
  * `gateway/rag.py` *(baru)* — pemecah teks (*chunking* ~500 karakter per bagian) + pencarian relevansi (tahap awal pakai MySQL `FULLTEXT` / keyword scoring ringan; bisa ditingkatkan ke embedding Ollama `nomic-embed-text` / `qwen3-embedding`).
  * `gateway/app.py` — tambah tabel MySQL `knowledge_chunks (id, project_id, source_name, content, FULLTEXT(content))`, endpoint `POST /admin/projects/{id}/knowledge` (validasi ekstensi `.txt`/`.md`/`.pdf` & batas ukuran max 5 MB), dan sisipkan top-3 chunk relevan ke prompt `/v1/chat`.
* **Keamanan:** Validasi tipe & ukuran file, isolasi ketat `WHERE project_id = %s` agar dokumen antar-klien tidak pernah tercampur.
* **Selesai jika:** Upload 1 dokumen SOP lalu tanya isi dokumen tersebut via widget dan AI menjawab akurat sesuai dokumen.

---

## Fase 3 — Perluasan Pasar Klien (*Multi-Database*)

### 3. Dukungan Database MySQL Klien di `sql_agent.py`
* **Tujuan:** Mendukung aplikasi klien yang memakai MySQL/MariaDB (Laravel/CI/WordPress), bukan hanya PostgreSQL.
* **Perubahan File:**
  * `gateway/sql_agent.py` — deteksi skema DSN (`postgresql://...` → `psycopg`, `mysql://...` → `pymysql`); query skema `information_schema.columns` disesuaikan untuk MySQL; validator SQL tetap sama (`SELECT`/`WITH` saja, blokir tulis/hapus, paksa `LIMIT 30`, timeout).
* **Selesai jika:** Projek dengan `db_dsn` `mysql://ai_readonly:...` bisa ditanya datanya lewat widget yang sama.

---

## Fase 4 — Paket Enterprise (*Channel & Aksi*)

### 4A. Channel WhatsApp / Telegram Webhook
* **Tujuan:** 1 otak AI & knowledge yang sama melayani widget web sekaligus chat WhatsApp/Telegram klien.
* **Perubahan File:**
  * `gateway/channels.py` *(baru)* — webhook penerima pesan WA/Telegram → meneruskan ke alur `/v1/chat` berdasarkan mapping nomor/bot token ke `project_id`.

### 4B. *HTTP Action* (Aksi Tulis Terkontrol ke API Klien)
* **Tujuan:** AI bisa menjalankan aksi (misal buat draft PR/order) lewat REST API resmi klien.
* **Perubahan File:**
  * `gateway/app.py` / `gateway/actions.py` *(baru)* — tabel `project_actions (project_id, name, description, method, url, headers_json)` + konfirmasi 2 langkah di widget (*"Ya, Jalankan"*) sebelum eksekusi.
* **Keamanan:** Allowlist URL per projek (blokir IP lokal/metadata server agar anti-SSRF) dan wajib konfirmasi user sebelum `POST`/`PUT`.

---

## Checklist Siap Produksi (Sebelum Jualan ke Klien Publik)
1. **Server GPU:** Minimal GPU 24 GB VRAM (RTX 3090/4090 atau L4) dengan model `qwen2.5:14b` / `qwen3:14b` (atau `vLLM`).
2. **Keamanan:** Ganti `ADMIN_KEY`, password MySQL, dan pasang **HTTPS + Reverse Proxy (Nginx/Caddy)** serta **Rate Limiter** (misal max 20 chat/menit per IP).
3. **Monitoring:** Backup harian MySQL `my_ai` (`projects`, `usage_logs`, `knowledge_chunks`).
