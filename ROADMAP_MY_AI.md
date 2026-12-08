# Roadmap Pengembangan `My AI` (Local Dev → SaaS Multi-Klien)

Dokumen ini merangkum rencana bertahap pengembangan `My AI` di `/Users/haiat/kerja/My AI` dari kondisi saat ini hingga siap dijual ke banyak klien.

---

## Status Selesai (Update 8 Des 2026)
* [x] **Gateway & SQL Agent (`gateway/app.py`, `gateway/sql_agent.py`):** PostgreSQL `READ-ONLY` (`ai_readonly`), auto-deteksi relasi `Foreign Key` + inferensi `*_id`, ringkasan 12 tabel + `cols[:35]`, auto-split pencarian multi-kata (`_split_multiword_ilike`), `temperature: 0.0`, SOP guard, sanitasi ID/kolom sensitif, dan **Direct SQL Cache (`learned_queries`)** + **Answer Cache (TTL 120s)**.
* [x] **Optimasi Kecepatan & Akurasi (`gateway/app.py`, `gateway/sql_agent.py`):** Skip RAG saat SQL cache hit, **Core-Intent Set Matching** ketat (`_core_intent_set`, exact set equality min 2 token, menjaga kata `sisa` di luar `sisa stok`), **Instant Card Formatter** (`_format_cached_rows_instantly`, 0 panggilan LLM untuk `learned_queries` hit), **Slim Answer Prompt**, terjemahan kode status angka (`0..15`) ke teks status resmi + sanitasi preview `✨ Generate SQL dengan AI`.
* [x] **Streaming SSE & Upgrade UI/UX Widget (`POST /v1/chat/stream` + `widget/widget.js`):** Status progres akurat (SOP vs DB), indikator live **"Menyusun jawaban..."** selama SSE streaming berlangsung, larangan tabel Markdown + konversi otomatis tabel & perbandingan menjadi **Data/Comparison Card** dengan pill bertumpuk (`myai-data-kv-stack`), badge status berwarna, list modern, *Context Bar*, *Quick Prompts* geser, dan **Mode Proxy Backend (`data-chat-url`)**.
* [x] **RAG & Knowledge Templates (`gateway/rag.py`, `gateway/templates_kb.py`):** Upload `.pdf`, `.docx`, `.txt`, `.md`, `.html`, AI Document Verifier anti-bocor secret, plus 3 template klien (`.md` ERP, `.docx` TiketKita, `.pdf` TokoLaris) di `/admin`.
* [x] **Keamanan & Kuota:** Auth `/v1beta` dikunci wajib API key (`401`), query `usage_logs` terindeks penuh, dan kuota token dibebaskan sementara (`enforce_token_limit: False`).
* [x] **Server Windows 24 Jam (`D-SHARINGPRO` / `100.72.146.3` / publik `:8080`):** Tailscale + OpenSSH aktif, `MonsteraLlama8080` (`127.0.0.1:8081`), MariaDB (`my_ai`), dan `MyAIGateway` (`0.0.0.0:8080`) berjalan native tanpa Docker Desktop. Integrasi TPD Lokal (`tpd-purchasing-pg.test`) & TPD Staging (`tpd-staging.34.34.221.91.nip.io`) sudah aktif ke Windows (`Live Prod` tidak disentuh), terverifikasi **7/7 akurat** terhadap database PostgreSQL.
* [x] **Push ke GitHub Pribadi (`My-Local-Ai`):** Branch `staging` tersinkron penuh antara Mac, GitHub, dan Windows.

---

## Prinsip Wajib Arsitektur SaaS (Multi-Tenant Dinamis)
Setiap fitur baru maupun penyempurnaan di `My AI` **wajib 100% dinamis per `project_id`** agar setiap klien baru otomatis mendapat seluruh kemampuan yang sama tanpa *hardcode* khusus satu klien (seperti TPD).

## Task Berikutnya (Antrean Upgrade Prioritas)
* [ ] **Fitur Sync / Clone Antar-Project (`/admin`):** Sinkronisasi selektif (`System Prompt`, `Widget Config & Quick Prompts`, `Knowledge Base`, `Learned Queries`) dari project sumber (mis. Dev/Lokal) ke target (Staging/Prod) **tanpa menimpa `api_key` dan `db_dsn` target**.
* [ ] **Dinamisasi Config Domain Per-Project (`/admin` + `sql_agent.py`):** Pindahkan `status_labels` (JSON mapping kode status), `column_labels`, dan `synonyms` opsional ke setting per project, serta generalisasi `_NEEDS_DB_RE` agar lintas domain (ERP, e-commerce, klinik, HRIS, travel).
* [ ] **Quality Control SQL (`🧪 Test All Learned Queries` di `/admin`):** Menjalankan semua `learned_queries` terhadap `db_dsn` project dan menandai status (`OK`, `0 baris`, `ERROR`) secara otomatis.
* [ ] **Feedback User (`👍 / 👎`) di Widget + Tab *Flagged Answers* (`/admin`):** Mencatat pertanyaan + SQL + jawaban yang dinilai kurang tepat per `project_id` untuk review & perbaikan cepat.
* [ ] **Hardening Produksi (Sebelum Live):** HTTPS (`https://ai.monstera.co` / Cloudflare Tunnel agar bebas *Mixed Content*), tunnel/koneksi DB mandiri tanpa bergantung MacBook, ganti `ADMIN_KEY` + login `admin_users`, Rate Limit per IP, dan `allowed_origins` (Domain Whitelist per project).
* [ ] **Semantic Matching + Entity Guard:** Pencocokan makna via embedding (`nomic-embed-text`) untuk variasi kalimat yang sangat berbeda pada `learned_queries`, dikunci dengan guard entitas agar tidak salah tabel/topik.
* [ ] **User Context / RBAC Opsional:** Dukungan *signed user context* (`user_id`, `department_id`, `role`) agar AI bisa membatasi data dan menjawab konteks personal (*"PR saya yang pending"*).
* [ ] **Otomasi Onboarding Klien (`/admin`):** Tombol *Test Koneksi DB*, *Auto-Scan Schema*, *Generator Script `ai_readonly`*, dan *Auto-Build System Prompt*.
* [ ] **Channel Telegram Bot & Multi-DB:** Webhook Telegram per projek, dukungan `mysql://` & `mssql://` di `sql_agent.py`, serta upload `.xlsx`/`.csv` di `rag.py`.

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
