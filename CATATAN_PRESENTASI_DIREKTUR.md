# Catatan Pegangan Presentasi — My AI (Untuk Direktur)

> **File Presentasi:** `presentasi-direktur/index.html`  
> **Kontrol:** `←` / `→` / `Spasi` (pindah slide) • `F` (Fullscreen) • `N` (tampilkan/sembunyikan catatan di layar)

---

## 0. Spesifikasi Server AI Saat Ini (`D-SHARINGPRO`)

- **OS:** Windows 11 Pro
- **CPU:** Intel Core i7-9700K @ 3.60GHz (8 Cores)
- **RAM:** 16 GB
- **GPU:** NVIDIA GeForce GTX 1660 Ti — **6 GB VRAM**
- **Model AI:** `Qwen3.5-4B-Q4_K_M.gguf` (4,2B parameter, ~3,02 GB, context `16.128` token, berjalan via `llama.cpp` di GPU)
- **Backend & DB:** Python 3.12 + FastAPI + Uvicorn + MariaDB 13.1 (`my_ai`)

---

## 1. Alur Cara Kerja Sistem (Wajib Dikuasai — 6 Langkah)

1. **User mengetik pertanyaan di aplikasi (misal TPD)**  
   Browser mengirim 3 hal ke server My AI: `API Key` (identitas aplikasi), `User Token` (identitas & hak akses user bertanda tangan HMAC-SHA256 dari backend), dan `Pertanyaan`.
2. **Gerbang Keamanan (My AI Gateway di Windows)**  
   - Cek `API Key` aktif & kuota bulanan.
   - Verifikasi tanda tangan `User Token` pakai `Signing Secret` (jika palsu / diedit di Inspect Element / kosong → tolak **`401 Unauthorized`**).
   - Baca hak akses (RBAC) user yang login.
3. **Cek Otak Pendukung (MariaDB My AI)**  
   - **Memori SQL (`learned_queries`):** jika pertanyaan sudah pernah dilatih & diverifikasi Admin → langsung pakai SQL itu (super cepat & 100% akurat).
   - **Knowledge Base (RAG):** ambil potongan dokumen SOP/PDF/Word yang paling relevan.
4. **Proses oleh LLM Lokal (`Qwen 3.5` di GPU Windows — 100% Offline/Privat)**  
   - Menerima: System Prompt + Hak Akses User + Potongan SOP + Skema Tabel + Pertanyaan.
   - Jika user tidak punya izin modulnya → AI menolak dengan sopan.
   - Jika butuh data live & belum ada di Memori → AI menyusun query `SELECT` baru.
5. **Eksekusi Read-Only ke Database Klien**  
   - Gateway memastikan query 100% `SELECT` (memblokir keras `INSERT/UPDATE/DELETE/DROP`), lalu menjalankannya lewat akun **`ai_readonly`**.
   - Angka asli dari database dikirim balik ke LLM untuk dirangkum jadi kalimat rapi.
6. **Jawaban Streaming + Siklus Feedback (👍 / 👎)**  
   - Jawaban tampil bertahap di layar user + statistik tercatat di menu **Overview**.
   - Jika user klik **👎** → masuk menu **Feedback User** → Admin klik **Latih SQL** → Test Run → Simpan ke **Memori SQL** (agar ke depannya 100% akurat).

---

## 2. Poin Bicara Cepat per Slide (12 Slide)

- **Slide 1 (Cover):** My AI adalah aset AI internal yang jalan 100% di server GPU sendiri, **Rp 0 biaya token cloud**, data privat, dan mendukung banyak klien.
- **Slide 2 (Cara Kerja):** AI tidak mengarang — menggabungkan 3 sumber: **SOP/Dokumen**, **Database Read-Only Live**, dan **Memori + Feedback Loop**.
- **Slide 3 (Overview):** Kokpit eksekutif real-time (refresh tiap 5 detik): total klien, jumlah chat, pemakaian token, kecepatan respon, dan kuota bulanan.
- **Slide 4 (Projek & Klien):** Manajemen multi-klien terisolasi. Soroti badge **🔒 Signed Token Wajib**, **🔄 Sinkronisasi Otak AI (Dev → Staging → Prod)** 1 klik, serta toggle **Blokir Otomatis Kuota Habis (HTTP 429)** per klien (otomatis reset tanggal 1 atau bisa langsung ditambah Admin).
- **Slide 5 (Kustomisasi Widget):** Ubah warna, judul, welcome message, dan tombol pertanyaan cepat dari Admin → langsung berubah di aplikasi klien tanpa ubah kode klien.
- **Slide 6 (Knowledge Base & System Prompt):** Bedakan tegas: **System Prompt** = aturan wajib yang dibaca di *setiap* chat (kini bisa **✨ Generate otomatis dengan AI**, tapi sengaja dikunci jika belum ada dokumen KB agar AI tidak mengarang); **Knowledge Base** = dokumen SOP/PDF/Word dengan **Hybrid Search RAG** (makna + kata persis).
- **Slide 7 (Memori & Latihan AI):** Kunci akurasi 100% untuk angka ERP. Admin ketik pertanyaan → **Generate SQL** → **Test Run** → **Simpan**. Dilengkapi **Auto-Retry SQL (2x)** agar AI memperbaiki sendiri jika SQL baru error.
- **Slide 8 (Feedback User 👍 / 👎):**
  - Setiap jawaban AI kini ditutup **pertanyaan follow-up kontekstual** + **ajakan halus klik 👍/👎**.
  - **👍 (Auto-Learn SQL):** selain mencatat kepuasan user, klik 👍 **otomatis menyimpan query `SELECT` non-personal** ke Memori SQL agar AI makin pintar sendiri!
  - **👎 (Perlu Perbaikan):** otomatis masuk antrean *Open* di Admin → Admin klik **Latih SQL** → perbaiki → tandai **Selesai**.
- **Slide 9 (Tampilan User):** Tunjukkan widget asli di pojok layar: ringan, streaming cepat, ada quick prompts, dan tombol 👍/👎 di tiap jawaban.
- **Slide 10 (Integrasi & API):** Fleksibel untuk 3 jenis klien: **Mode A** Website Publik (0 kode, 1 baris script), **Mode B** ERP/Login (4 baris Signed Token), **Mode C** Custom UI / Mobile / Bot WA via REST API.
- **Slide 11 (4 Lapis Keamanan):** DB 100% Read-Only, Signed Token HMAC-SHA256 (`401` anti-Inspect Element) + dukungan **Backend Proxy** (0 rahasia di browser) + **Allowed Origins** (`403` domain luar), RBAC per user, dan privasi 100% lokal.
- **Slide 12 (Onboarding & Penutup):** Pasang di klien baru hanya 15–20 menit dari 0 sampai Go-Live. Siap untuk demo live.

---

## 3. Contekan Tanya-Jawab (Q&A) dengan Direktur

1. **Apakah data perusahaan bocor ke cloud (OpenAI/Google)?**  
   → *Tidak, Pak. Model AI dan database memori jalan 100% lokal di server GPU kita sendiri.*
2. **Berapa biaya per bulan / per chat?**  
   → *Rp 0 biaya token/API. Hanya listrik & internet server yang sudah ada.*
3. **Bagaimana kalau AI salah menjawab angka PO / stok?**  
   → *Laporan kunci dikunci pakai Memori SQL terverifikasi (sama 100% dengan dashboard). Jika ada yang keliru, user klik 👎 → masuk Admin → diperbaiki ke Memori SQL.*
4. **Apakah staff biasa bisa intip data modul yang bukan haknya?**  
   → *Tidak bisa. Hak akses ikut user login (RBAC) dan dilindungi Signed Token HMAC-SHA256. Jika dipalsukan di Inspect Element, server langsung tolak `401`.*
5. **Apakah AI bisa tidak sengaja menghapus/mengubah data ERP?**  
   → *Mustahil. Koneksi DB memakai akun khusus `ai_readonly` (`SELECT` saja) dan gateway memblokir semua perintah tulis/hapus.*
6. **Berapa lama pasang di klien baru?**  
   → *15–20 menit. Website publik cukup 1 baris `<script>` (0 kode backend); aplikasi ERP cukup tambah 4 baris token + 1 baris `<script>`.*
7. **Apa yang dibutuhkan sebelum naik ke Live Production penuh?**  
   → *Pasang domain HTTPS (SSL) permanen agar lancar dari dalam & luar Wi-Fi kantor, ganti `ADMIN_KEY` production, dan jadwalkan backup harian MariaDB.*

---

## 4. Kamus Istilah Teknis (Versi Bahasa Awam untuk Dijelaskan ke Direktur)

| Istilah | Kepanjangan / Arti | Analogi Sederhana untuk Direktur |
| :--- | :--- | :--- |
| **LLM** | *Large Language Model* (di kita: **Qwen 3.5**) | **"Otak AI"** yang mengerti bahasa manusia dan bisa merangkum data. Bedanya dengan ChatGPT, otak ini kita taruh di komputer GPU sendiri. |
| **RAG** | *Retrieval-Augmented Generation* | Seperti **karyawan yang buka buku SOP dulu** sebelum menjawab pertanyaan, supaya jawabannya sesuai aturan perusahaan dan tidak mengarang. |
| **SSE** | *Server-Sent Events* | Teknologi **streaming / efek mengetik langsung** — jawaban muncul kata demi kata secara real-time, jadi user tidak merasa menunggu lama. |
| **HMAC-SHA256** | *Hash-based Message Authentication Code* | **"Stempel rahasia anti-pemalsuan"** yang dibuat server klien pakai `Signing Secret`. Kalau user ubah 1 huruf saja di browser, stempelnya rusak dan langsung ditolak (`401`). |
| **Signing Secret** | Kunci rahasia tanda tangan (`sec_...`) | **Stempel rahasia** yang hanya dipegang server klien dan server My AI (tidak pernah terlihat di browser). |
| **API Key** | Kunci identitas aplikasi (`proj_...`) | **Nomor ID pelanggan/aplikasi** (misal TPD Staging vs Klien B) agar data & kuota tiap klien tidak pernah tercampur. |
| **RBAC** | *Role-Based Access Control* | **Kartu akses ruangan kantor** — Manager boleh lihat PO & Approval, Staff Gudang hanya boleh lihat Stok. |
| **Read-Only DB** | Akun database khusus baca (`ai_readonly`) | Koneksi database yang **hanya punya izin membaca (`SELECT`)**, mustahil mengubah atau menghapus data transaksi. |
| **Multi-Tenant** | Arsitektur banyak klien dalam 1 server | Seperti **gedung apartemen**: 1 gedung (server My AI), banyak penghuni (klien), tapi kunci & isi kamar masing-masing terpisah 100%. |
| **Human-in-the-Loop** | Verifikasi manusia sebelum masuk memori | Query SQL baru tidak langsung otomatis disimpan; **Admin tes & verifikasi dulu** agar kesalahan tidak pernah terkunci di memori AI. |

---

## 5. Alasan Pemilihan Tech Stack (Kalau Ditanya Direktur / IT)

- **Kenapa Python?**  
  Bahasa standar nomor 1 di dunia AI/ML — dukungan library untuk dokumen (`.pdf`, `.docx`), vektor/embedding RAG, dan driver multi-database (**PostgreSQL, MySQL, MariaDB, SQL Server/MSSQL**) paling lengkap dan stabil.
- **Kenapa FastAPI + Uvicorn?**  
  Framework backend Python yang **paling cepat & asynchronous** — sangat cocok untuk **SSE streaming** (efek mengetik real-time) tanpa memblokir user lain, sekaligus otomatis menyediakan dokumentasi API interaktif (**Swagger `/docs`**).
- **Kenapa `llama.cpp` (bukan Ollama)?**  
  Lebih ringan, hemat VRAM (pas di **GTX 1660 Ti 6 GB VRAM**), dan kontrol penuh atas model `Qwen3.5-4B-Q4_K_M.gguf` (termasuk context window `16.128` token dan multimodal).
- **Kenapa MariaDB untuk database internal My AI?**  
  Ringan, cepat, gratis (*open-source*), mudah dipasang & dibackup di Windows (`C:\MyAI\mariadb-data`), serta sangat stabil untuk menyimpan data operasional internal AI (daftar klien, kuota token, Memori SQL, Knowledge Base, dan Feedback User) — terpisah 100% dari database ERP klien.


