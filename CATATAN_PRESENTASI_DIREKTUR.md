# Catatan Pribadi & Naskah Lengkap Presentasi — My AI (Untuk Direktur)

> **File Presentasi:** `presentasi-direktur/index.html`  
> **Kontrol Layar:** `←` / `→` / `Spasi` (pindah slide) • `F` (Fullscreen) • `N` (tampilkan/sembunyikan catatan singkat di layar)  
> **URL Demo Live:** `http://103.152.141.126:8080/demo` • **Admin Console:** `http://103.152.141.126:8080/admin`

---

## 0. Spesifikasi Server AI Saat Ini (`D-SHARINGPRO`)
Jika Direktur bertanya *"ini jalannya di komputer mana dan speknya kuat tidak?"*:
- **Hostname / OS:** `D-SHARINGPRO` — Microsoft Windows 11 Pro
- **CPU:** Intel Core i7-9700K @ 3.60GHz (8 Cores / 8 Threads)
- **RAM:** 16 GB
- **GPU (VGA):** NVIDIA GeForce GTX 1660 Ti — **6 GB VRAM** *(AI diproses oleh GPU, bukan CPU, makanya respon cepat)*
- **Model AI:** `Qwen3.5-4B-Q4_K_M.gguf` (4,2 miliar parameter, ukuran ~3,02 GB, context window `16.128` token, berjalan via `llama.cpp`)
- **Backend & Database Internal AI:** Python 3.12 + FastAPI + Uvicorn (`:8080`) + MariaDB 13.1 (`my_ai` di `:3306`)

---

## 1. Alur Cara Kerja Sistem (Penjelasan Mendalam — 6 Langkah)

Kalau Direktur bilang *"Saya mau tahu dulu cara kerjanya di balik layar"*, jelaskan runtut 6 langkah ini:

1. **User membuka aplikasi (misal TPD) & widget meminta Token Sesi 5 Menit**
   - Di HTML halaman TPD **tidak ada lagi `API Key` maupun `Token`** — cuma 1 baris `<script data-token-url="/api_chatai.tpd">`.
   - Begitu halaman terbuka, `widget.js` diam-diam memanggil `/api_chatai.tpd` di server PHP TPD (pakai cookie login user).
   - Server PHP mengecek apakah user benar-benar login, membaca jabatan & hak akses menunya (PR, PO, GRN, Stok), lalu membuat **Token Sesi 5 Menit** yang dicap stempel rahasia **`HMAC-SHA256`** memakai `Signing Secret`.
   - Token itu disimpan **hanya di memori RAM JavaScript** (tidak muncul di Inspect Element HTML). Jika 5 menit habis, `widget.js` otomatis minta token baru di background **tanpa me-refresh halaman**.

2. **User mengetik pertanyaan → Masuk ke Gerbang Keamanan (`MyAIGateway` di Windows)**
   - Browser mengirim pesan user + header `Authorization: Bearer <token>` ke server My AI (`FastAPI`).
   - Gateway mengecek 4 hal sebelum memproses chat:
     1. Apakah **domain asal (`Allowed Origins`)** diizinkan? Kalau dari domain luar → tolak **`403 Forbidden`**.
     2. Apakah **tanda tangan `HMAC-SHA256`** cocok dan belum expired (`5 menit`)? Kalau dimodifikasi 1 huruf saja → tolak **`401 Unauthorized`**.
     3. Apakah **kuota token bulanan** klien masih cukup (jika auto-block aktif)? Kalau habis → tolak **`429 Too Many Requests`**.
     4. Baca **hak akses (RBAC)** user yang login (misal: hanya boleh akses PR, tidak boleh lihat PO).

3. **Cek Otak Pendukung di MariaDB My AI**
   - **Memori SQL (`learned_queries`):** cek apakah pertanyaan ini sudah pernah diverifikasi / dilatih sebelumnya. Jika sudah ada → langsung pakai SQL terverifikasi itu (super cepat & 100% akurat).
   - **Knowledge Base (`RAG` dengan Hybrid Search):** cari potongan dokumen SOP/PDF yang paling relevan menggunakan gabungan pencarian **makna (embedding)** + **kata persis (keyword)** agar singkatan internal seperti `KBJ`, `HO`, `GRN` pasti ketemu.

4. **Otak AI Lokal (`Qwen 3.5` di GPU GTX 1660 Ti — 100% Offline/Privat)**
   - Gateway mengirim gabungan: **System Prompt + Hak Akses User + Potongan SOP + Struktur Tabel Database + Riwayat Chat Terakhir + Pertanyaan User** ke GPU lokal.
   - Jika user menanyakan modul yang bukan haknya (misal staff gudang tanya data PO), AI **langsung menolak dengan sopan**.
   - Jika pertanyaan butuh data live dan belum ada di Memori SQL, AI membuat query `SELECT` baru (dengan membaca 2–3 chat terakhir supaya pertanyaan lanjutan seperti *"dari PO tersebut siapa yang approve?"* nyambung).

5. **Eksekusi Read-Only ke Database Klien + Auto-Retry (Self-Correction)**
   - Gateway memvalidasi keras bahwa query 100% **`SELECT`** (memblokir `INSERT`, `UPDATE`, `DELETE`, `DROP`), lalu menjalankannya lewat akun khusus **`ai_readonly`**.
   - Jika query baru dari AI kebetulan error (misal salah nama kolom), gateway tidak langsung menyerah — pesan error database dikirim balik ke AI untuk **memperbaiki query-nya sendiri (maksimal 2x percobaan)**.
   - Angka asli dari database dikirim balik ke LLM untuk dirangkum jadi bahasa Indonesia yang rapi.

6. **Jawaban Streaming (`SSE`) + Follow-Up Proaktif + Siklus Belajar Mandiri (👍 / 👎)**
   - Jawaban dikirim kata demi kata secara real-time (**SSE / efek mengetik**) ke layar user.
   - Setiap jawaban informatif otomatis ditutup **pertanyaan lanjutan kontekstual** (ala ChatGPT) + **ajakan halus untuk klik 👍 / 👎**.
   - Jika user klik **👍** → selain mencatat kepuasan, query `SELECT` non-personal yang baru sukses **otomatis tersimpan ke Memori SQL (`learned_queries`)** sehingga AI makin pintar sendiri!
   - Jika user klik **👎** → masuk antrean **Feedback User** di Admin → Admin klik **Latih SQL** → perbaiki & Test Run → simpan ke Memori SQL.

---

## 2. Naskah Bicara Lengkap per Slide (Slide 1 – 14)

### Slide 1 — Cover Eksekutif
> *"Selamat pagi/siang Pak. Hari ini saya mau memaparkan **My AI** — platform asisten AI internal yang sudah kita bangun dan berjalan 100% di server GPU kita sendiri. Ada 4 nilai utamanya: pertama, **100% lokal dan privat** jadi data perusahaan tidak keluar ke cloud luar; kedua, **Rp 0 biaya token bulanan** dibanding pakai ChatGPT/Gemini API; ketiga, arsitekturnya **multi-klien** jadi satu server ini bisa dipakai TPD maupun aplikasi klien lain ke depannya; dan keempat, keamanannya sudah **RBAC per-user** dengan standar industri."*

### Slide 2 — Cara Kerja & Spesifikasi Server
> *"Bedanya My AI dengan chatbot biasa adalah AI kita tidak mengarang jawaban. Ia menggabungkan 3 sumber: **dokumen SOP perusahaan**, **database live secara read-only**, serta **Memori SQL dan Feedback Loop** supaya makin lama makin akurat. Saat ini seluruh sistemnya berjalan ringan di PC kantor `D-SHARINGPRO` berspesifikasi Windows 11 Pro, i7-9700K, RAM 16 GB, dan VGA GTX 1660 Ti 6 GB VRAM dengan model Qwen 3.5 4B."*

### Slide 3 — Alur Kerja End-to-End (6 Langkah)
> *"Nah, ini alur kerja lengkap di balik layar dari saat karyawan mengetik pertanyaan sampai jawaban muncul di layar. Pertama, widget meminta token sesi 5 menit dari server aplikasi, lalu mengirim pertanyaan lewat gerbang keamanan My AI. Di gerbang ini dicek tanda tangan digitalnya, kuota, dan hak akses user. Setelah lolos, sistem mengecek Memori SQL dan dokumen SOP dulu, baru diproses oleh GPU lokal, mengambil angka asli lewat akun database read-only, dan jawabannya tampil real-time di layar user."*

### Slide 4 — Menu 1: 📊 Overview
> *"Sekarang kita masuk ke panel Admin My AI yang punya 7 menu utama. Menu pertama adalah **Overview** — ini kokpit eksekutif untuk memantau seluruh aktivitas secara live (refresh otomatis tiap 5 detik): berapa klien aktif, total permintaan chat, total token terpakai, rata-rata kecepatan respon, serta bar pemakaian kuota bulanan masing-masing klien."*

### Slide 5 — Menu 2: 🏢 Projek & Klien
> *"Menu kedua adalah **Projek & Klien**. Di sini kita mengelola banyak aplikasi sekaligus dalam 1 server secara terisolasi. Masing-masing klien punya kunci, database, dan aturan sendiri. Di sini juga ada 3 fitur penting: badge keamanan **Signed Token Wajib**, pengaturan **Blokir Otomatis Kuota (HTTP 429)** + **Allowed Origins**, serta fitur **Sinkronisasi Otak AI (Dev → Staging → Prod)** agar kita cukup melatih AI di 1 environment lalu menyalin hasilnya ke environment lain dalam 1 klik tanpa menimpa database target."*

### Slide 6 — Menu 3: 🎨 Kustomisasi Widget
> *"Menu ketiga **Kustomisasi Widget**. Klien tidak perlu ubah kode website untuk ganti warna, judul asisten, pesan pembuka, atau tombol pertanyaan cepat (Quick Prompts). Cukup atur di sini dengan live preview, klik Simpan, dan tampilan di aplikasi klien langsung berubah otomatis."*

### Slide 7 — Menu 4: 📚 Knowledge Base & System Prompt
> *"Menu keempat **Knowledge Base & System Prompt**. Di sini kita sengaja memisahkan dua konsep penting: bagian atas adalah **System Prompt** yaitu aturan wajib dan kepribadian AI yang selalu dibaca di setiap chat — dan sekarang sudah ada tombol **Generate otomatis dengan AI**, tapi sengaja kita kunci jika belum ada dokumen SOP yang di-upload agar AI tidak mengarang aturan. Bagian bawahnya adalah **Knowledge Base** tempat upload file SOP (.pdf, .docx, .md) yang dicari dengan **Hybrid Search RAG** (gabungan makna dan kata persis)."*

### Slide 8 — Menu 5: 🧠 Memori & Latihan AI
> *"Menu kelima **Memori & Latihan AI**. Ini rahasia kenapa angka laporan ERP kita bisa 100% sama dengan dashboard. Admin bisa mengetik pertanyaan bisnis penting, klik Generate SQL, lalu **Test Run langsung** ke database sebelum disimpan ke memori. Selain itu, kalau ada pertanyaan baru yang SQL-nya sempat error, sistem kita sudah punya **Auto-Retry 2x** agar AI memperbaiki query-nya sendiri."*

### Slide 9 — Menu 6: 💬 Feedback User (👍 / 👎) — Siklus Belajar Mandiri
> *"Menu keenam **Feedback User**, ini yang paling menarik sebagai mesin belajar mandiri. Setiap jawaban AI sekarang otomatis ditutup dengan pertanyaan follow-up proaktif dan ajakan halus untuk klik jempol ke atas (👍) atau ke bawah (👎). Kalau user klik **👍**, selain mencatat kepuasan, query SQL yang baru sukses **otomatis tersimpan ke Memori AI** (khusus query umum non-personal agar aman antar-user). Sebaliknya kalau user klik **👎**, laporan langsung masuk ke Admin di menu ini agar Admin bisa klik **Latih SQL**, perbaiki query-nya, dan tandai selesai."*

### Slide 10 — Tampilan Sisi User (Live Chat Widget)
> *"Ini tampilan nyata di sisi karyawan/user. Ringan di pojok kanan bawah, jawabannya muncul mengalir kata demi kata (SSE streaming), ada tombol pertanyaan cepat, dan tombol 👍/👎 tepat di bawah tiap jawaban."*

### Slide 11 — Menu 7: ⚙️ Integrasi & API
> *"Menu ketujuh **Integrasi & API**, dirancang agar pemasangan ke klien baru sangat cepat dan fleksibel:*
> - ***Mode A (Website Publik tanpa login):** 0 kode backend, cukup tempel 1 baris `<script>`.*
> - ***Mode B (Aplikasi Login / ERP — yang kita pakai di TPD):** cukup 1 endpoint kecil `/api_chatai` (~15 baris) + 1 baris `<script data-token-url="/api_chatai">`. Tidak ada API Key maupun Token di HTML browser!*
> - ***Mode C (Custom UI / Mobile / Bot WA):** jika klien mau bikin tampilan chat sendiri, tinggal panggil REST API `/v1/chat` atau `/v1/chat/stream`."*

### Slide 12 — 4 Lapis Keamanan Enterprise
> *"Untuk keamanan data perusahaan, kita pasang 4 lapis perlindungan: pertama, database 100% **Read-Only** (`SELECT` saja); kedua, **1-Endpoint Session Auth (`HMAC-SHA256`)** berumur 5 menit di RAM JS sehingga **0 API Key & 0 Token di HTML**, ditambah **Allowed Origins** (tolak `403` untuk domain luar) dan opsi **Backend Proxy**; ketiga, **RBAC per-user** mengikuti hak akses login; dan keempat, **privasi total 100% lokal**."*

### Slide 13 — Kamus Singkat Istilah
> *"Slide ini saya sediakan sebagai rujukan cepat arti istilah teknis yang tadi muncul — seperti LLM (otak AI), RAG (buka buku SOP), SSE (efek mengetik), HMAC-SHA256 (stempel sidik jari anti-palsu), dan RBAC (hak akses jabatan)."*

### Slide 14 — Onboarding Klien Baru & Penutup
> *"Kesimpulannya, dari sistem kosongan sampai Go-Live untuk klien baru hanya butuh sekitar **15–20 menit**. Sistem sudah teruji end-to-end dan siap untuk demo live atau diskusi lebih lanjut, Pak."*

---

## 3. Contekan Tanya-Jawab (Q&A) Kritis dengan Direktur

1. **Apakah data perusahaan bocor ke cloud luar (OpenAI / Google)?**  
   → *Tidak, Pak. Model AI (Qwen 3.5) dan database memori berjalan 100% lokal di server GPU kantor kita sendiri. Tidak ada data yang dikirim ke cloud pihak ketiga.*
2. **Berapa biaya per bulan / per chat?**  
   → *Rp 0 biaya token/API. Biaya operasionalnya hanya listrik dan internet server yang sudah ada.*
3. **Bagaimana kalau AI salah menjawab angka PO / stok?**  
   → *Pertanyaan kunci kita kunci dengan Memori SQL terverifikasi (100% sama dengan dashboard). Untuk pertanyaan baru, AI punya Auto-Retry 2x. Jika tetap ada yang kurang tepat, user klik 👎 → masuk Admin → Admin perbaiki ke Memori SQL.*
4. **Apakah aman kalau karyawan/orang dalam buka Inspect Element di browser?**  
   → *Sangat aman, Pak. Di HTML halaman sekarang **0 API Key dan 0 Token** — hanya URL `/api_chatai.tpd`. Token sesi cuma hidup 5 menit di RAM JS dan dicap HMAC-SHA256 dari server. Jika ada yang coba memalsukan role jadi admin, server langsung tolak `401`. Jika dicoba dari domain luar, ditolak `403`.*
5. **Apakah token 5 menit itu bikin halaman TPD ikut me-refresh sendiri?**  
   → *Tidak sama sekali, Pak. Token diperbarui diam-diam di background oleh JavaScript tanpa me-reload halaman dan tanpa mengganggu kerja user.*
6. **Apakah AI bisa tidak sengaja menghapus/mengubah data ERP?**  
   → *Mustahil. Koneksi database memakai akun khusus `ai_readonly` (hanya izin `SELECT`) dan gateway juga memblokir keras semua perintah tulis/hapus.*
7. **Kalau kita jual ke klien luar, bagaimana cara membatasi pemakaiannya?**  
   → *Di Admin sudah ada fitur **Limit Token Bulanan** per klien + tombol **Blokir Otomatis (HTTP 429)** jika kuota habis (otomatis reset setiap tanggal 1, atau bisa langsung dinaikkan Admin saat klien upgrade).*
8. **Apa yang dibutuhkan sebelum naik ke Live Production penuh?**  
   → *Cukup 3 hal operasional: pasang 1 subdomain **HTTPS (SSL)** permanen agar lancar di website HTTPS maupun Wi-Fi kantor, ganti `ADMIN_KEY` default ke password production, dan aktifkan backup otomatis harian MariaDB.*

---

## 4. Kamus Istilah Teknis + Analogi Sehari-Hari

| Istilah | Kepanjangan / Arti | Analogi Sederhana untuk Direktur |
| :--- | :--- | :--- |
| **LLM** | *Large Language Model* (Qwen 3.5 4B) | **"Otak AI"** yang mengerti bahasa manusia dan merangkum data, berjalan di GPU sendiri. |
| **RAG** | *Retrieval-Augmented Generation* | **Karyawan yang buka buku SOP dulu** sebelum menjawab supaya tidak mengarang. |
| **Hybrid Search** | Gabungan pencarian makna + kata persis | Seperti gabungan **paham konteks + Ctrl+F** agar singkatan (`KBJ`, `GRN`) pasti ketemu. |
| **SSE** | *Server-Sent Events* | **Efek mengetik real-time** — jawaban tampil kata demi kata tanpa menunggu lama. |
| **HMAC-SHA256** | *Hash-based Message Authentication Code* | **"Stempel sidik jari rahasia"** — ubah 1 huruf saja di data user, stempel rusak dan langsung ditolak `401`. |
| **Signing Secret** | Kunci rahasia tanda tangan (`sec_...`) | **Stempel rahasia** yang hanya dipegang server klien & server My AI (tidak pernah terlihat di browser). |
| **data-token-url** | Endpoint token sesi 5 menit (`/api_chatai`) | **Loket kartu tamu 5 menit** di server klien — HTML bersih tanpa API Key, auto-refresh diam-diam di RAM JS. |
| **Allowed Origins** | Domain Whitelist per klien | **Daftar alamat resmi** — request dari website lain otomatis ditolak `403 Forbidden`. |
| **RBAC** | *Role-Based Access Control* | **Kartu akses ruangan** — Manager boleh lihat PO & Approval, Staff Gudang hanya boleh lihat Stok. |
| **Read-Only DB** | Akun DB khusus baca (`ai_readonly`) | Koneksi yang **hanya boleh membaca (`SELECT`)**, mustahil mengubah/menghapus transaksi. |
| **Multi-Tenant** | Banyak klien dalam 1 server | Seperti **gedung apartemen** — 1 gedung, banyak klien, tapi kunci & data terpisah 100%. |

---

## 5. Alasan Pemilihan Tech Stack (Kalau Ditanya Direktur / Tim IT)

- **Python:** Bahasa standar nomor 1 untuk AI/ML, dengan dukungan library baca PDF/Word/RAG dan driver 4 database (PostgreSQL, MySQL, MariaDB, MSSQL) paling matang.
- **FastAPI + Uvicorn:** Sangat cepat & *asynchronous* untuk streaming **SSE** banyak user sekaligus, plus otomatis menyediakan dokumentasi Swagger (`/docs`).
- **`llama.cpp` (bukan Ollama):** Lebih ringan, hemat VRAM (pas di **GTX 1660 Ti 6 GB VRAM**), dan kontrol penuh atas model `Qwen3.5-4B-Q4_K_M.gguf` (`16.128` context window).
- **MariaDB:** Ringan, gratis (*open-source*), stabil di Windows untuk menyimpan data internal My AI (klien, kuota, Memori SQL, Knowledge Base, Feedback) terpisah 100% dari database ERP klien.
