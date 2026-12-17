# Analisis Perbandingan Deployment Server Lokal LLM (My AI): Windows 11 Pro vs Linux (Ubuntu 24.04 LTS)

Dokumen ini menyajikan hasil riset dan evaluasi teknis menjalankan server AI lokal **My AI** (model **`Qwen3.5-4B-Q4_K_M.gguf`** via `llama.cpp`, `FastAPI`, dan `MariaDB`) pada sistem operasi **Windows 11 Pro** dibandingkan **Linux (Ubuntu 24.04 LTS)** sebagai bahan pertimbangan operasional dan ekspansi menuju produksi 24/7.

---

## 1. Spesifikasi Hardware Acuan (`D-SHARINGPRO`)

| Komponen | Spesifikasi Terverifikasi |
|---|---|
| **Prosesor (CPU)** | Intel Core i7-9700K @ 3.60GHz (8 Cores / 8 Threads) |
| **Memori (RAM)** | 16 GB |
| **Kartu Grafis (GPU)** | NVIDIA GeForce GTX 1660 Ti — **6 GB VRAM** (Arsitektur Turing) |
| **Model LLM Aktif** | `Qwen3.5-4B-Q4_K_M.gguf` (4,2B parameter, ~3,02 GB, context window `16.128` token) |
| **Stack Aplikasi** | `llama.cpp` (`llama-server`), Python 3.12 + FastAPI + Uvicorn, MariaDB 13.1 |

---

## 2. Analisis Perbandingan Detail (6 Aspek Utama)

### A. Performa & Efisiensi Hardware (VRAM, RAM, CPU)
- **Windows 11 Pro:** Sistem operasi dan antarmuka grafis (*Desktop Window Manager*) memakan **3–4 GB RAM** serta **300–600 MB VRAM** saat idle (meningkat saat digunakan membuka browser/Office). Sisa VRAM bersih pada GTX 1660 Ti (6 GB) menjadi lebih sempit (~5,2 GB).
- **Linux (Ubuntu Server / Headless):** Hanya memakan **~0,4–0,6 GB RAM** dan **~0–20 MB VRAM** saat idle. Hampir seluruh **6 GB VRAM** dapat dialokasikan penuh untuk model LLM dan *context window* yang lebih panjang. Kecepatan inferensi (*tokens/sec*) rata-rata **5–15% lebih stabil/cepat** karena tidak berebut *GPU scheduler* (WDDM) dengan aplikasi desktop.

### B. Driver GPU (NVIDIA CUDA) & Kemudahan Setup
- **Windows 11 Pro:** Driver NVIDIA GeForce/Studio langsung siap pakai (*plug-and-play*) dan `llama-server.exe` dapat segera dijalankan tanpa kompilasi tambahan.
- **Linux (Ubuntu 24.04 LTS):** NVIDIA menyediakan dukungan driver resmi (`nvidia-driver` + `cuda-toolkit`) penuh untuk **GTX 1660 Ti (Turing)**. Setup awal memerlukan konfigurasi terminal (instalasi driver, penonaktifan *Secure Boot* BIOS bila diperlukan, verifikasi `nvidia-smi`).

### C. Stabilitas Operasional 24/7 & Manajemen Service
- **Windows 11 Pro:** Menggunakan **Task Scheduler** (`MyAIGateway`, `MonsteraLlama8080`). Rentan terhenti apabila terjadi **restart otomatis Windows Update**, mode *Sleep/Hibernate*, atau penggunaan RAM/VRAM oleh aplikasi kantor lain.
- **Linux (Ubuntu 24.04 LTS):** Menggunakan **`systemd`** (`Restart=always`). Dirancang khusus untuk server 24/7: tidak pernah reboot paksa, tidak pernah *sleep*, otomatis hidup kembali dalam 1–2 detik jika proses *crash*, serta rotasi log (`journalctl` / `logrotate`) rapi.

### D. Kompatibilitas Stack `My AI`
- **Windows 11 Pro:** Berjalan baik, namun beberapa driver database (`pyodbc` MSSQL) dan *multi-worker* Uvicorn lebih terbatas; Docker membutuhkan WSL2 (+2–4 GB RAM).
- **Linux (Ubuntu 24.04 LTS):** Lingkungan *native* untuk Python, FastAPI, Uvicorn *multi-worker*, `llama.cpp`, MariaDB, Nginx/Caddy, Cloudflare Tunnel, cron backup `mysqldump`, dan Docker tanpa WSL2. **Migrasi dari Windows ke Ubuntu membutuhkan 0 perubahan kode aplikasi** (cukup `git clone` + impor dump MariaDB `my_ai`).

### E. Keamanan, Jaringan & HTTPS (SSL)
- **Windows 11 Pro:** Permukaan serangan desktop lebih luas (RDP, SMB, aplikasi lokal) dan konfigurasi reverse proxy HTTPS lebih kompleks.
- **Linux (Ubuntu 24.04 LTS):** SSH native, firewall sederhana (`ufw`), serta pemasangan **HTTPS/SSL otomatis** (Nginx/Caddy + Certbot atau `cloudflared` service) jauh lebih mudah dan standar industri.

### F. Dampak pada PC Kerja Harian & Skenario Dual-HDD / Dual-Boot
- Jika PC `D-SHARINGPRO` masih dipakai kerja harian, **mengganti ke Ubuntu atau memasang dual-boot 2 HDD tidak efektif untuk layanan 24/7** — karena saat PC boot ke Windows, server Ubuntu (dan AI-nya) otomatis mati, begitu pula sebaliknya.
- Ubuntu paling ideal dipasang pada **1 PC/Server khusus (*dedicated*)** yang menyala 24/7 tanpa dipakai aktivitas desktop harian.

---

## 3. Tabel Ringkasan Perbandingan

| Aspek | Windows 11 Pro (`D-SHARINGPRO`) | Linux (Ubuntu 24.04 LTS) |
|---|---|---|
| **Konsumsi RAM Idle** | ~3–4 GB | ~0,4–0,6 GB |
| **Konsumsi VRAM Idle** | ~300–600 MB | ~0–20 MB |
| **Stabilitas Inferensi GPU** | Baik (berbagi WDDM desktop) | Sangat Baik (+5–15% lebih stabil) |
| **Driver GTX 1660 Ti** | Plug-and-play | Didukung penuh resmi (setup awal via CLI) |
| **Stabilitas 24/7** | Sedang (rentan Update / Sleep) | Sangat Tinggi (`systemd`, tanpa reboot paksa) |
| **Multi-Worker & Docker** | Terbatas / berat (butuh WSL2) | Native, ringan, optimal |
| **Keamanan & SSL/Proxy** | Lebih kompleks | Standar server (`ufw`, Nginx/Caddy, `cloudflared`) |
| **Bisa Dipakai Kerja Harian?** | **Ya** (PC kantor tetap terpakai) | **Tidak ideal** (khusus server dedicated) |

---

## 4. Kelebihan & Kekurangan Masing-Masing

### Windows 11 Pro
- **Kelebihan:**
  - Setup sangat cepat; driver NVIDIA GTX 1660 Ti langsung siap tanpa konfigurasi kernel.
  - PC kantor tetap bisa digunakan untuk pekerjaan harian tanpa perlu membeli perangkat baru.
  - Sudah berjalan stabil untuk tahap pengembangan, staging, dan demo klien.
- **Kekurangan:**
  - Overhead RAM (~3–4 GB) & VRAM (~300–600 MB) mengurangi ruang bersih GPU 6 GB.
  - Rentan mati mendadak akibat Windows Update, *Sleep*, atau bentrok resource dengan aplikasi desktop.
  - Manajemen HTTPS/SSL, backup otomatis, dan *multi-worker* kurang sepraktis Linux.

### Linux (Ubuntu 24.04 LTS)
- **Kelebihan:**
  - Sangat hemat RAM & VRAM — hampir 100% dari 6 GB VRAM fokus melayani AI.
  - Stabilitas tinggi 24/7 dengan `systemd` auto-restart dan tanpa reboot paksa.
  - Ekosistem native terbaik untuk Python/FastAPI, MariaDB, Docker, HTTPS/SSL, dan backup cron harian.
  - Migrasi 100% mulus tanpa ubah kode `My AI`.
- **Kekurangan:**
  - Butuh setup awal driver NVIDIA CUDA via terminal CLI.
  - Tidak cocok jika PC masih harus dipakai kerja harian berbasis aplikasi Windows (dual-boot mematikan AI saat masuk Windows).

---

## 5. Poin-Poin Penting & Rekomendasi Eksekutif

1. **AI Butuh GPU, Bukan CPU:** Faktor penentu kecepatan respon adalah **VRAM GPU** (`GTX 1660 Ti 6 GB`). Model **`Qwen3.5-4B-Q4_K_M.gguf`** (~3,02 GB) adalah titik paling optimal di kelas 6 GB VRAM.
2. **Tahap Testing & Staging Saat Ini → Tetap di Windows 11 Pro:** Paling efisien tanpa biaya perangkat tambahan dan tidak mengganggu pengguna PC kantor.
3. **Tahap Produksi 24/7 & Ekspansi Banyak Klien → Pindah ke Ubuntu Server 24.04 LTS (Dedicated):** Ketika sudah tersedia 1 PC/Server khusus (idealnya GPU 8–12 GB+ VRAM jika jumlah klien terus bertambah), migrasi ke Ubuntu memberikan uptime 24/7, keamanan server lebih ketat, dan performa VRAM maksimal dengan **0 perubahan kode aplikasi**.
