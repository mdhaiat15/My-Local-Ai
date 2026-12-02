# Roadmap Pengembangan `My AI` (Local Dev → SaaS Multi-Klien)

Dokumen ini merangkum rencana bertahap pengembangan `My AI` di `/Users/haiat/kerja/My AI` dari kondisi saat ini hingga siap dijual ke banyak klien.

---

## Status Fondasi Saat Ini (Sudah Jalan — Update 30 Nov 2026)
* **Otak AI:** Ollama (`qwen3:8b` dengan `reasoning_effort: "none"` + `qwen2.5:3b` untuk mode cepat + `nomic-embed-text` untuk embedding, *standby* `24h`) — switchable ke server perusahaan (`103.152.141.126:8080` / `vLLM`) via `.env`.
* **Gateway & SQL Agent:** `gateway/app.py` + `gateway/sql_agent.py` (PostgreSQL `READ-ONLY`, `has_column_privilege`, `temperature: 0.0`, SOP guard, `LIMIT 3` default / `LIMIT 10` hard cap, auto-retry 1×, sanitasi ID/kolom sensitif, dan **Self-Learning Query Memory** di `learned_queries`).
* **Semantic RAG & AI Doc Verifier:** `gateway/rag.py` (`pypdf`, upload `.pdf`/`.txt`/`.md`/`.html`, verifikasi AI + blokir kebocoran password/secret, pencarian vector *cosine similarity*).
* **Admin Console (`/admin`):** `gateway/admin.html` (sidebar responsif: `Overview`, `Projek & Klien`, `Knowledge Base`, `Integrasi & API`, auto-refresh *live* 5 detik, Edit & Rotate Key, mask `db_dsn`).
* **Database Internal:** MySQL 8.0 (`myai-mysql`, database `my_ai`: tabel `projects`, `usage_logs`, `knowledge_chunks`, `learned_queries`).
* **Widget:** `widget/widget.js` (tema global, card *expand/collapse*, list `<ol>`/`<ul>`, status badge, tombol Salin, *daily-reset* `localStorage`).

---

## Yang Tersisa untuk Fase Berikutnya
* **Streaming Jawaban (`SSE`):** `POST /v1/chat/stream` agar kata pertama muncul ~1 detik.
* **Keamanan Widget / Opsi Tertutup:** `allowed_origins` + rate limit per IP (atau proxy backend-to-backend untuk ERP tertutup).
* **Multi-Database Klien:** Tambah dukungan `mysql://` (`pymysql`) di `gateway/sql_agent.py`.
* **Paket Enterprise:** Channel WhatsApp/Telegram (`gateway/channels.py`) & *HTTP Action* dengan konfirmasi user.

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
