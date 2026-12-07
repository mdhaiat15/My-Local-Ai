# Dokumentasi & Planning Integrasi `My AI` (Projek Polosan)

Dokumen ini menjelaskan arsitektur, file yang terlibat, dan langkah step-by-step untuk menghubungkan **1 Server `My AI`** ke **banyak projek aplikasi/klien yang masih bersih (polosan)** menggunakan **Widget JS + PostgreSQL `READ-ONLY`**, tanpa aplikasi pihak ketiga (`n8n`/`Dify`) dan tanpa menulis kode AI di backend projek klien.

---

## 1. Gambaran Besar Arsitektur

```text
[Browser / Web Klien]
   └── <script src="http://SERVER_MY_AI:8080/widget.js" data-api-key="proj_xxx">
          ├── GET  /v1/widget/config   (ambil warna, judul, & Quick Prompts dari Admin)
          ├── POST /v1/chat/stream     (SSE streaming + X-API-Key)
          └── POST /v1/feedback        (kirim 👍 / 👎 user ke Admin)
                 │
                 ▼
[Server My AI — gateway/app.py]
   ├── Cek API Key, Kuota Token, RAG (knowledge_chunks), & Memori SQL (learned_queries) di MySQL/MariaDB
   ├── Jika projek punya db_dsn ──► [gateway/sql_agent.py]
   │                                    ├── Direct SQL Cache hit atau generate SQL SELECT
   │                                    ├── Validasi ketat (hanya SELECT/WITH + LIMIT)
   │                                    └── Query ke PostgreSQL Klien (user: ai_readonly)
   └── Kirim ke Otak AI (LLM_BASE_URL di .env)
          ├── Dev Lokal (MacBook):   http://127.0.0.1:11434/v1 (Ollama qwen3.5:4b)
          └── Server Windows Kantor: http://127.0.0.1:8081/v1  (llama-server Qwen3.5-4B, --gpu-layers 99 --reasoning off)

[Permukaan UI Internal di Server My AI]
   ├── /       → Chat UI Umum (widget/chat.html -> POST /v1/general/chat/stream, bebas data klien)
   ├── /admin  → Admin Dashboard (gateway/admin.html: Klien, Kustomisasi Widget, Memori & Latihan AI, KB)
   └── /demo   → Demo Floating Widget (widget/demo.html)
```

---

## 2. Yang Ada & Yang Perlu Ditambah di Sisi `My AI`

### A. File Utama di `My AI` (Sudah Terpasang & Aktif)
* `docker-compose.yml` — menjalankan **MySQL** (`myai-mysql`) untuk pengembangan di Mac.
* `.env` & `.env.example` — konfigurasi `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`, `ADMIN_KEY`, `GATEWAY_PORT`, dan `MYSQL_*`.
* `gateway/app.py` — API Gateway multi-projek (`/v1/chat`, `/v1/chat/stream`, `/v1/general/chat/stream`, `/v1/widget/config`, `/v1/feedback`, `/admin/*`, `/widget.js`, `/`, `/admin`, `/demo`).
* `gateway/sql_agent.py` — SQL Agent `READ-ONLY` PostgreSQL + Direct SQL Cache (`learned_queries`) + generator & validator SQL otomatis (`generate_verified_sql`).
* `gateway/rag.py` — Ekstraksi dokumen (PDF/DOCX/TXT/MD/HTML), chunking, & pencarian Knowledge Base.
* `gateway/admin.html` — Dashboard Admin lengkap dengan tab **Kustomisasi Widget** dan **Memori & Latihan AI**.
* `widget/widget.js` — Floating widget embeddable bergaya *dark-glass* dengan Quick Prompts slide, Executive Data Cards, feedback 👍/👎, dan kustomisasi dinamis.
* `widget/chat.html` & `widget/demo.html` — Chat UI Umum (`/`) dan halaman demo widget (`/demo`).

### B. Yang Perlu Ditambah/Ubah di `My AI` untuk Baca Database Klien (Phase 2)
*Dibuat **1 kali saja** di `My AI`, berlaku untuk semua klien:*

1. **Tambah dependensi** di `gateway/requirements.txt`:
   * Tambahkan `psycopg[binary]` (driver PostgreSQL Python) dan install ke `.venv`.
2. **Buat file baru** `gateway/sql_agent.py`:
   * Fungsi baca daftar tabel & kolom dari `information_schema.columns` (di-cache agar cepat).
   * Fungsi minta **Qwen** memutuskan: jawab langsung atau hasilkan 1 query `SELECT`.
   * **Validator SQL wajib:** tolak jika bukan `SELECT`/`WITH`, blokir `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `GRANT`, multi-statement (`;`), dan paksa `LIMIT 50`.
   * Fungsi eksekusi query ke `db_dsn` (`READ-ONLY`) dan kembalikan hasil JSON ke Qwen untuk dirangkai jadi jawaban.
3. **Ubah** `gateway/app.py`:
   * Tambah kolom opsional `db_dsn` di tabel `projects` (`gateway/chatbot.db`) dan di payload `POST /admin/projects`.
   * Di endpoint `POST /v1/chat`: jika projek memiliki `db_dsn`, jalankan alur `sql_agent.py` sebelum membalas ke widget.

---

## 3. Yang Perlu Dilakukan di Sisi Projek Klien / TPD Polosan

*Asumsi: aplikasi klien masih bersih dan belum punya fitur AI sama sekali.*

### A. Di Database PostgreSQL Klien (0 ubah tabel bisnis)
Jalankan 1x oleh admin database klien untuk membuat akun **khusus baca (`ai_readonly`)**:

```sql
-- 1. Buat user read-only dengan timeout query 5 detik
CREATE USER ai_readonly WITH PASSWORD 'password_kuat_acak';
ALTER ROLE ai_readonly SET default_transaction_read_only = on;
ALTER ROLE ai_readonly SET statement_timeout = '5s';

-- 2. Beri izin connect & akses schema public
GRANT CONNECT ON DATABASE nama_db_klien TO ai_readonly;
GRANT USAGE ON SCHEMA public TO ai_readonly;

-- 3. Beri izin SELECT HANYA pada tabel/view bisnis yang aman
-- JANGAN beri akses ke tabel password/token/rahasia!
GRANT SELECT ON TABLE nama_tabel_po, nama_tabel_pr, nama_tabel_stok TO ai_readonly;
```

### B. Di Kode Aplikasi Klien (Cuma 1 Baris di File Layout/Footer)
Tidak perlu membuat controller, model, atau endpoint AI di backend klien. Cukup buka **1 file template/layout utama** (misal `footer.php`, `app.blade.php`, atau `index.html`) dan tempel sebelum `</body>`:

```html
<script src="http://localhost:8000/widget.js"
  data-api-key="API_KEY_PROJEK_KLIEN"
  data-title="AI Assistant"></script>
```
*(Saat pindah ke server perusahaan, ganti `http://localhost:8000` dengan domain/IP server `My AI` Anda.)*

---

## 4. Langkah Step-by-Step dari Awal sampai Jalan

1. **Nyalakan Layanan `My AI`:**
   ```bash
   OLLAMA_FLASH_ATTENTION=1 OLLAMA_KV_CACHE_TYPE=q8_0 OLLAMA_KEEP_ALIVE=24h brew services start ollama
   cd "/Users/haiat/kerja/My AI" && docker compose up -d
   cd "/Users/haiat/kerja/My AI" && .venv/bin/uvicorn gateway.app:app --host 0.0.0.0 --port 8000
   ```
2. **Siapkan Akun `ai_readonly` di Database Klien** (jika klien langganan paket baca data live).
3. **Daftarkan Projek Klien ke `My AI`** lewat `POST http://localhost:8000/admin/projects` (header `X-Admin-Key`):
   * Isi `name`, `system_prompt`, `monthly_token_limit`, dan `db_dsn` (`postgresql://ai_readonly:...@host:5432/nama_db`).
   * Simpan `api_key` yang dikembalikan (`proj_...`).
4. **Tempel 1 Baris `<script>` Widget** di layout HTML aplikasi klien memakai `api_key` tersebut.
5. **Uji Coba & Pantau Billing:**
   * Klik tombol `💬` di pojok kanan bawah web klien dan ajukan pertanyaan.
   * Cek total request & pemakaian token tiap projek melalui `GET http://localhost:8000/admin/usage`.

---

## 5. Pindah dari MacBook ke Server Perusahaan

Ketika siap production di server perusahaan (saat ini aktif di PC Windows **`D-SHARINGPRO`**):
1. `MyAIMariaDB` (port `3306`) & `MonsteraLlama8080` (`llama-server.exe` di `127.0.0.1:8081` dengan `Qwen3.5-4B-Q4_K_M.gguf`, `--gpu-layers 99 --ctx-size 16000 --reasoning off`).
2. `MyAIGateway` berjalan di `0.0.0.0:8080` (`LLM_BASE_URL=http://127.0.0.1:8081/v1`) dengan akses publik `http://103.152.141.126:8080/`.
3. Klien cukup mengarahkan tag `<script src="http://103.152.141.126:8080/widget.js" data-api-key="API_KEY_KLIEN"></script>`; kustomisasi tampilan & Quick Prompts diatur langsung dari `/admin` tanpa menyentuh kode klien.
