# Dokumentasi Lengkap — My AI Server (Windows Remote `D-SHARINGPRO`)

Dokumen ini berisi spesifikasi teknis, arsitektur layanan, daftar lengkap menu & fitur (Chat Global, Dashboard Admin, Floating Widget, SQL Agent, RAG), serta panduan integrasi **My AI** yang berjalan di server Windows Remote **`D-SHARINGPRO`**.

---

## 1. Alamat Akses Utama

| Layanan | URL Publik | Keterangan |
|---|---|---|
| **Chat Global (Umum)** | `http://103.152.141.126:8080/` | Portal chat AI bebas untuk diskusi umum (tanpa API key project) |
| **Dashboard Admin** | `http://103.152.141.126:8080/admin` | Panel manajemen multi-project, Knowledge Base, Learned SQL, Feedback User, Widget, & Integrasi |
| **Swagger API Docs** | `http://103.152.141.126:8080/docs` | Dokumentasi interaktif OpenAPI / Swagger resmi FastAPI |
| **Halaman Demo Widget** | `http://103.152.141.126:8080/demo` | Halaman uji coba embed floating widget |
| **Script Widget Klien** | `http://103.152.141.126:8080/widget.js` | File JavaScript embeddable untuk aplikasi web klien |
| **Health Check** | `http://103.152.141.126:8080/health` | Endpoint pemantauan status gateway (`HTTP 200`) |
| **Akses Remote (Tailscale)** | `100.72.146.3` (SSH `administrator@100.72.146.3`) | Jalur manajemen internal & SSH tunnel database |

---

## 2. Spesifikasi Server Windows (`D-SHARINGPRO`)

### A. Spesifikasi Hardware & Sistem Operasi
| Komponen | Spesifikasi Terverifikasi |
|---|---|
| **Hostname / Peran** | `D-SHARINGPRO` (PC Kantor + Server AI Lokal) |
| **Sistem Operasi** | Microsoft Windows 11 Pro (`10.0.26300`) |
| **Prosesor (CPU)** | Intel Core i7-9700K @ 3.60GHz (8 Cores / 8 Threads) |
| **Memori (RAM)** | 15,8 GB (16 GB) |
| **Kartu Grafis (GPU)** | NVIDIA GeForce GTX 1660 Ti — **6.144 MiB (6 GB VRAM)**, Driver `610.60` |
| **Penyimpanan (`C:`)** | 460,1 GB total (`~313,7 GB` tersedia) |

### B. Stack Software & AI Engine
| Komponen | Detail | Lokasi / Port |
|---|---|---|
| **LLM Engine** | `llama.cpp` (`llama-server` / `MonsteraLlama8080`) | `127.0.0.1:8081` |
| **Model AI Aktif** | `Qwen3.5-4B-Q4_K_M.gguf` (4,2B parameter, ~3,02 GB, quant `Q4_K - Medium`, context window `16.128` token, multimodal text/image/video) | `C:\Monstera-AI\MODELS\Qwen3.5-4B-Vision\` |
| **API Gateway** | Python `3.12.10` + FastAPI + Uvicorn (`MyAIGateway` Scheduled Task) | `0.0.0.0:8080` (`C:\MyAI\app\`) |
| **Database Internal AI** | **MariaDB `13.1.2-MariaDB`** (database `my_ai`: tabel `projects`, `knowledge_chunks`, `learned_queries`, `usage_logs`, `feedback`) | `127.0.0.1:3306` (`C:\MyAI\mariadb-data`) |
| **Jaringan Internal** | Tailscale VPN + OpenSSH Server | `100.72.146.3:22` |

---

## 3. Arsitektur Sistem

```mermaid
flowchart LR
    User["Browser User / Web Klien<br/>(TPD Lokal, Staging, dll.)"]
    GW["MyAIGateway (:8080)<br/>FastAPI + Uvicorn<br/>(Windows D-SHARINGPRO)"]
    DBAI["MariaDB (:3306)<br/>DB: my_ai<br/>(Projects, RAG, Learned SQL, Logs)"]
    LLM["llama-server (:8081)<br/>Qwen3.5-4B-Q4_K_M<br/>(GPU GTX 1660 Ti)"]
    PG["PostgreSQL Klien (READ-ONLY)<br/>via SSH Tunnel / Private Network<br/>(:5432 Lokal / :5433 Staging)"]

    User -->|"widget.js / SSE /v1/chat/stream"| GW
    GW -->|"Cache, RAG, Config, Logs"| DBAI
    GW -->|"Plan SQL & Susun Jawaban"| LLM
    GW -->|"SELECT Read-Only (ai_readonly)"| PG
```

### Alur Kerja Saat User Bertanya
1. **Answer Cache (In-Memory)**: jika kalimat persis sama baru saja ditanyakan, langsung dibalas dalam hitungan milidetik.
2. **SQL Cache + Core-Intent Matching (`learned_queries`)**:
   - Jika pertanyaan (atau himpunan kata kunci intinya setelah membuang kata pengisi seperti *tolong, dong, saat ini, terkini* dan menyamakan sinonim dasar) cocok dengan query terverifikasi di `learned_queries`:
   - Gateway **melewati pencarian RAG**, langsung menjalankan SQL ke PostgreSQL klien, dan memformat hasil secara instan (**Instant Card Formatter**, 0 panggilan LLM, ~0,6–1,2 detik via internet dengan data live).
3. **Jalur LLM Penuh + Auto-Learn**:
   - Jika pertanyaan benar-benar baru, gateway mengambil skema tabel relevan (dan chunk RAG untuk pertanyaan SOP/panduan), meminta LLM menyusun query `SELECT` read-only (atau langsung menjawab jika pertanyaan SOP), menjalankan query dengan 1× *auto-retry* bila ada error, lalu streaming jawaban via SSE (`event: status` → `event: delta` → `event: done`).
   - Query SQL yang sukses mengembalikan data otomatis disimpan ke `learned_queries` agar pertanyaan berikutnya jauh lebih cepat.

---

## 4. Menu, Halaman, & Fitur Lengkap

### A. Chat Global (`GET /` — `widget/chat.html`)
Halaman chat AI mandiri bergaya modern untuk diskusi umum (brainstorming, merangkum teks, tanya-jawab bebas) tanpa memerlukan API key project tertentu.
- Menggunakan endpoint `POST /v1/general/chat/stream` (streaming SSE kata per kata).
- Terpisah sepenuhnya dari database dan dokumen milik klien (tidak mengakses `db_dsn` project mana pun).

### B. Dashboard Admin (`GET /admin` — `gateway/admin.html`)
Panel kontrol terpusat berbasis web (dilindungi header `X-Admin-Key`) untuk mengelola seluruh klien/project secara multi-tenant:

1. **Manajemen Project (`GET/POST/PATCH/DELETE /admin/projects`)**
   - Tambah, edit, aktif/nonaktifkan, atau hapus project klien.
   - Kelola `system_prompt`, `db_dsn` (password otomatis disembunyikan/masked di tampilan), kuota token bulanan, dan rotasi API key (`POST /admin/projects/{id}/rotate-key`).
   - Tersedia tombol salin snippet `<script>` integrasi siap tempel.
2. **Knowledge Base / RAG (`GET/POST/DELETE /admin/projects/{id}/knowledge`)**
   - Upload dokumen SOP, panduan, katalog, atau FAQ dalam format **`.pdf`**, **`.docx`**, **`.txt`**, **`.md`**, dan **`.html`**.
   - Dilengkapi **AI Document Verifier** untuk mencegah kebocoran rahasia/kredensial.
   - Tersedia **3 Template Knowledge Base siap unduh** (`GET /admin/knowledge-template/{fmt}`: `.md` ERP, `.docx` Travel, `.pdf` Toko Online).
   - Terisolasi ketat per `project_id`.
3. **Learned Queries / Golden SQL (`GET/POST/DELETE /admin/projects/{id}/learned-queries`)**
   - Melihat, menambah, menguji, dan menghapus pasangan `(pertanyaan → SQL terverifikasi)`.
   - **Test SQL (`POST .../learned-queries/test`)**: uji eksekusi query langsung ke `db_dsn` read-only dengan preview baris hasil.
   - **`✨ Generate SQL dengan AI` (`POST .../learned-queries/generate`)**: cukup ketik pertanyaan bahasa Indonesia, AI otomatis membuat query PostgreSQL sesuai skema + `system_prompt` + aturan ketat (`COUNT(DISTINCT ...)`, wildcard multi-kata `ILIKE '%kata1%kata2%'`, kode status resmi) lengkap dengan preview hasil yang sudah disanitasi.
4. **Widget Customizer (`widget_config`)**
   - Atur tampilan floating widget per project **tanpa mengubah kode website klien**: judul asisten, subjudul, tema warna (`primary_color`, `accent_color`), posisi kanan/kiri, pesan sambutan (*welcome message*), dan daftar tombol **Quick Prompts** yang bisa digeser.
5. **Menu Terpisah `💬 Feedback User` (`GET /admin/projects/{id}/feedback`, `POST .../resolve`)**
   - Menu sidebar tersendiri dengan pemilih project, filter (**Semua / Belum Selesai (Open) / 👎 Perlu Perbaikan / 👍 Positif**), ringkasan jawaban AI, dan tombol **`Latih SQL`** yang langsung berpindah ke *Memori & Latihan AI* dengan pertanyaan terisi otomatis.
6. **Menu `⚙️ Integrasi & API` + Generator Kode Multi-Bahasa**
   - Menampilkan perbandingan 2 opsi koneksi data live (**Direct Read-Only DB** vs **Via REST API Klien / 2-Endpoint Bridge & Function Calling**), spesifikasi kontrak API ala Swagger, dan **dropdown contoh kodingan siap salin** untuk **PHP Native, CodeIgniter 3, Laravel, Node.js, Golang, Python FastAPI, dan React/Next.js**.
7. **Monitoring Pemakaian (`GET /admin/usage`)**
   - Laporan total request, prompt tokens, completion tokens, dan total tokens per project.

### C. Floating Chat Widget (`GET /widget.js`)
Widget chat ringan (1 file JS mandiri tanpa dependensi framework) yang langsung membaca konfigurasi dari `GET /v1/widget/config`:
- **Live SSE Streaming**: menampilkan status progres bertahap (*"Mencari referensi dokumen..."* / *"Memeriksa skema & data database..."*), diikuti indikator live **"Menyusun jawaban..."** (`.myai-streaming-bar`) selama teks masih mengalir hingga selesai.
- **Tampilan Anti-Tabel Sempit**: prompt melarang tabel Markdown; jika ada tabel `| ... |` atau daftar perbandingan berbagian (`### Judul`, `**Judul:**`, `- **Judul:**`), widget otomatis merendernya menjadi **Data/Comparison Card** yang lega dengan pill label bertumpuk (`myai-data-kv-stack`) untuk deskripsi panjang.
- **Status Badge Berwarna & Daftar Modern**: status teks (`Approved`, `Process`, `New`, `Closed`, `Canceled`, `Menipis`, dll.) tampil sebagai pill badge berwarna; daftar bullet & langkah bernomor memakai desain modern.
- **Riwayat Chat Harian & Quick Prompts**: menyimpan riwayat percakapan di `localStorage` browser dengan **auto-reset harian otomatis** (saat ganti tanggal `YYYY-MM-DD`, riwayat kemarin dibersihkan tanpa membebani database server) serta tombol pertanyaan cepat di atas kolom chat.

### D. Keamanan SQL Agent & Dukungan Multi-Database (Read-Only Guard)
- **Multi-DB Otomatis**: 1 kolom `Database DSN Read-Only` di `/admin` otomatis mendeteksi dan menyesuaikan dialek SQL untuk **PostgreSQL** (`postgresql://`), **MySQL** (`mysql://`), **MariaDB** (`mariadb://`), dan **SQL Server / MSSQL** (`mssql://`, driver `pymssql` sudah terpasang di Windows).
- Hanya mengizinkan query `SELECT` / `WITH` (`validate_readonly_sql`); memblokir keras `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `EXEC`, dan multi-statement `;`.
- Koneksi database klien wajib memakai role read-only (`ai_readonly`) dengan batas baris (`LIMIT` / `TOP 10`) dan `connect_timeout`.
- Sanitasi otomatis menyembunyikan kolom ID internal (`id`, `*_id`) serta menerjemahkan kode status angka ke teks status yang mudah dibaca.

---

## 5. Status Project Aktif di Windows Saat Ini

| Project ID | Nama Project | Status | Knowledge Chunks | Learned Queries | Target Database (`db_dsn`) |
|---|---|---|---|---|---|
| `1` | Demo Project | Aktif | 0 | 0 | Tidak ada (chat umum/SOP) |
| `2` | TPD Purchasing (Read-Only) — **Lokal** | Aktif | 67 | 95 | `127.0.0.1:5432/tpd_purchasing_live` (tunnel Docker Mac) |
| `4` | TPD Staging (Read-Only) — **Staging** | Aktif | 67 | 104 | `34.34.221.91:25401/tpd_purchasing_pg_db` (**koneksi langsung 24 jam**, tanpa tunnel Mac) |

*(Live Production TPD `https://purchasing.monstera.co` tidak terhubung ke My AI dan tetap dinonaktifkan via guard `$is_live_env`.)*

---

## 6. Panduan Integrasi ke Aplikasi Klien

### Cara 1 — Embed Floating Widget Langsung (Paling Cepat)
Tempelkan 1 baris tag `<script>` sebelum tag penutup `</body>` di halaman aplikasi klien (setelah user login):

```html
<script
  src="http://103.152.141.126:8080/widget.js"
  data-api-key="API_KEY_PROJECT_KLIEN">
</script>
```

### Cara 2 — Mode Login / ERP dengan 1-Endpoint Session Auth (`data-token-url` / HMAC-SHA256) ⭐
Untuk aplikasi yang memiliki login & hak akses berbeda per user (seperti ERP, HRIS, Portal Member), aktifkan **`Wajib Signed User Token`** di menu **Projek & Klien → Edit**.
- Simpan `MYAI_PROJECT_ID` dan `MYAI_SIGNING_SECRET` di server klien (**jangan pernah** taruh `API Key` atau `Signing Secret` di HTML/JS browser).
- Backend klien cukup menyediakan **1 endpoint kecil** (mis. `GET /api_chatai`) yang mengecek login user lalu mengembalikan token sesi berumur **5 menit** bertanda tangan `HMAC-SHA256` berisi `project_id`, `user_id`, `user_name`, `user_role`, `permissions`, `exp` (contoh siap salin PHP Native, CI3, Laravel, Node.js, dan Python tersedia di menu **⚙️ Integrasi & API**):
  ```php
  $p = rtrim(strtr(base64_encode(json_encode([
      'project_id'  => (int) $_ENV['MYAI_PROJECT_ID'],
      'user_id'     => $_SESSION['user_id'],
      'user_name'   => $_SESSION['user_name'],
      'user_role'   => $_SESSION['user_role'],
      'permissions' => $_SESSION['permissions'],
      'exp'         => time() + 300, // 5 menit, auto-refresh diam-diam oleh widget.js
  ])), '+/', '-_'), '=');
  echo json_encode(['token' => $p . '.' . hash_hmac('sha256', $p, $_ENV['MYAI_SIGNING_SECRET'])]);
  ```
- Tempel **1 baris `<script>`** di layout/footer klien (**0 `API Key` & 0 `Token` di HTML!**):
  ```html
  <script
    src="http://103.152.141.126:8080/widget.js"
    data-token-url="/api_chatai"
    defer>
  </script>
  ```
- `widget.js` otomatis mengambil token sesi ke memori RAM JS (tanpa me-refresh halaman), mengirim `Authorization: Bearer <token>` pada `/v1/widget/config`, `/v1/chat/stream`, dan `/v1/feedback`, serta memperbarui token otomatis saat mendekati kedaluwarsa.
- Gateway My AI memverifikasi tanda tangan di server sebelum memproses chat: token palsu/diedit di Inspect Element, kedaluwarsa (`exp`), atau kosong saat mode wajib aktif otomatis ditolak dengan **`401 Unauthorized`**.
- **Allowed Origins (Domain Whitelist)** & **Blokir Otomatis Kuota Bulanan (`HTTP 429`)** dapat diaktifkan per projek langsung di modal **Edit Klien** (request browser dari domain luar otomatis ditolak **`403 Forbidden`**).
- **Mode Backend Proxy (Keamanan Maksimal — 0 Rahasia di Browser):** jika klien ingin `API Key`, `User Token`, dan URL server My AI 100% tidak terlihat di HTML maupun Network browser, cukup pasang 1 controller proxy kecil di backend klien lalu panggil widget dengan:
  ```html
  <script src="http://103.152.141.126:8080/widget.js"
    data-chat-url="/ai_proxy/chat"
    data-feedback-url="/ai_proxy/feedback" defer></script>
  ```

### Fitur Kecerdasan & Self-Learning Terbaru (Task 11 Des)
- **Follow-up Kontekstual & Ajakan Feedback:** setiap jawaban substantif otomatis ditutup pertanyaan lanjutan yang relevan dengan topik barusan serta ajakan halus klik 👍 / 👎.
- **Auto-Learn SQL saat Klik 👍:** saat user memberi jempol ke atas (`rating: "up"`), query `SELECT` non-personal yang baru dieksekusi otomatis tersimpan (*upsert*) ke **Memori SQL (`learned_queries`)** (`auto_learned: true`).
- **Auto-Retry / Self-Correction SQL:** hingga 2x perbaikan otomatis apabila query SQL baru menghasilkan error database.
- **Hybrid Search RAG:** pencarian dokumen Knowledge Base menggabungkan *vector embedding* + *exact keyword boost* agar kode/singkatan internal (`KBJ`, `HO`, `GRN`, kode PO) selalu akurat.
- **✨ Generate System Prompt dengan AI (Wajib Dokumen KB):** tombol di menu **📚 Knowledge Base** untuk menyusun draf System Prompt otomatis dari SOP klien — otomatis terkunci (*disabled* / tolak `400`) jika dokumen KB masih kosong agar AI tidak mengarang aturan.

### Cara 3 — Integrasi Langsung via REST API (Custom UI / Headless)
Semua endpoint API klien menggunakan header `X-API-Key: <API_KEY_PROJECT_KLIEN>` dan `Content-Type: application/json`:

1. **Chat Non-Stream (`POST /v1/chat`)**
   ```bash
   curl -X POST http://103.152.141.126:8080/v1/chat \
     -H "Content-Type: application/json" \
     -H "X-API-Key: API_KEY_PROJECT_KLIEN" \
     -d '{"messages":[{"role":"user","content":"Tampilkan 3 PO terbaru"}],"user_token":"<opsional_atau_wajib_jika_signed_aktif>"}'
   ```
2. **Chat Streaming SSE (`POST /v1/chat/stream`)**
   Mengembalikan stream `text/event-stream` dengan event `status`, `delta`, dan `done`.
3. **Widget Config (`GET /v1/widget-config`) & Feedback (`POST /v1/feedback`)**
   Mengambil konfigurasi tampilan/quick prompts dari Admin dan mengirim rating 👍 / 👎 dari UI chat kustom agar masuk ke menu **💬 Feedback User**.
4. **Endpoint Kompatibel Gemini (`POST /v1beta/models/{model}:generateContent`)**
   Mendukung aplikasi lama yang sudah memakai format request/response Gemini API.

### Step-by-Step Onboarding Klien Baru dari 0 (Kosongan)
1. **Persiapan Klien**: klien membuat 1 user DB *read-only* (`ai_readonly`, izin `SELECT` saja — opsional jika butuh baca data live) dan menyiapkan 1–2 dokumen SOP/panduan bisnis (`.pdf`, `.docx`, `.md`).
2. **Setup di Admin My AI**:
   - **🏢 Projek & Klien → `+ Tambah Klien Baru`**: isi nama, limit token, dan DSN DB Read-Only → sistem otomatis men-generate `API Key` & `Signing Secret`.
   - **Edit Klien**: centang **Wajib Signed User Token** jika aplikasi pakai login/RBAC, lalu salin `API Key` & `Signing Secret`.
   - **📚 Knowledge Base**: isi aturan & kepribadian AI pada kartu **🧠 Aturan & Perilaku AI (System Prompt)**, lalu upload dokumen SOP/panduan.
   - **🎨 Kustomisasi Widget**: atur judul, warna brand, welcome message, dan quick prompts.
3. **Pasang di Aplikasi Klien**:
   - Mode Publik (tanpa login): tempel 1 baris `<script data-api-key="...">` (0 kode backend).
   - Mode Login/ERP: simpan 2 variabel `.env` + 4 baris kode generate `data-user-token` (salin dari menu **⚙️ Integrasi & API**) + 1 baris `<script>`.
4. **Latih Pertanyaan Kunci**: di menu **🧠 Memori & Latihan AI**, simpan 5–10 pertanyaan bisnis utama (✨ Generate SQL → ▶ Test Run SQL → Simpan).
5. **Verifikasi & Pantau**: uji sebagai Admin & User biasa, lalu pantau kuota di **📊 Overview** dan laporan user di **💬 Feedback User**.

### Contoh Integrasi yang Sudah Berjalan di TPD Purchasing
- **Konfigurasi Staging** (`src/application/config/ai.php`):
  - `myai_widget_url = 'http://103.152.141.126:8080/widget.js'`
  - `myai_project_id = 4` & `myai_signing_secret` untuk Project 4 (`TPD Staging (Read-Only)`) dengan **`Wajib Signed User Token = ON`**.
  - `src/application/controllers/api_chatai.php`: endpoint tunggal `/api_chatai.tpd` yang memvalidasi session login + RBAC user (`ms_role_detail / ms_user_role / ms_menu`) lalu mengembalikan token sesi 5 menit bertanda tangan `HMAC-SHA256`.
  - `render_myai_widget()` di `src/application/helpers/tpd_helper.php` hanya mencetak 1 baris `<script src=".../widget.js" data-token-url=".../api_chatai.tpd" defer></script>` (**0 `API Key` & 0 `Token` di HTML**).
  - Guard `$is_live_env` otomatis mematikan modul AI pada domain produksi (`purchasing.monstera.co`, `tpd-live`, `34.101.163.167`).
- **Konfigurasi Lokal** (`src/application/config/ai_local.php`, tidak di-commit): meng-override `myai_project_id = 2`, `myai_api_key`, & `myai_signing_secret` ke Project 2 (`TPD Lokal`).

---

## 7. Operasional & Catatan Sebelum Naik ke Produksi (Live)

### Perintah Operasional Harian di Windows (`administrator@100.72.146.3`)
- **Cek kesehatan gateway**: `curl http://103.152.141.126:8080/health` (harus `200 OK`).
- **Restart gateway**:
  ```cmd
  schtasks /End /TN MyAIGateway
  schtasks /Run /TN MyAIGateway
  ```
- **Lihat log gateway**: `C:\MyAI\app\gateway.log`.
- **Lokasi kode & sinkronisasi**: `C:\MyAI\app\` (sinkron dengan branch `staging` repo GitHub `My-Local-Ai`).

### Checklist Wajib Sebelum Dipakai di Website HTTPS / Produksi (Live)
1. **Pasang HTTPS (SSL)** (mis. domain `https://ai.monstera.co` via Nginx/Caddy/Cloudflare Tunnel) — wajib agar tidak terkena blokir *Mixed Content* di website klien yang sudah HTTPS.
2. **Tunnel / Akses DB Mandiri**: pindahkan tunnel PostgreSQL agar berjalan langsung dari server AI ke server DB (tidak bergantung pada MacBook developer).
3. **Keamanan Admin & CORS**: ganti `ADMIN_KEY` default, tambahkan *domain whitelist* per project, dan jadwalkan backup harian database MariaDB `my_ai`.
