# Catatan Perbandingan Model AI Lokal — My AI (Project TPD Purchasing)

Dokumen ini merangkum hasil uji coba (*benchmark*) **lengkap 6 model × 2 engine (`llama-server` dan `Ollama`)** pada perangkat keras yang sama, penjelasan perbedaan *engine*, arti angka VRAM, penentuan pemenang final, serta estimasi waktu yang dibutuhkan agar model lokal siap dipakai secara optimal di operasional.

---

## 1. Spesifikasi Perangkat & Kondisi Pengujian

- **Perangkat Uji**: PC Windows **`D-SHARINGPRO`** (`100.72.146.3`)
- **CPU / RAM**: Intel Core `i7-9700K` / `16 GB RAM`
- **GPU**: `NVIDIA GeForce GTX 1660 Ti` (`6 GB` / `6.144 MiB VRAM`)
- **Idle VRAM Windows** (saat server AI mati): `552 MiB`
- **Setelan Pengujian Terbaik per Engine**:
  - **`llama-server`**: `--gpu-layers 99` (full offload ke GPU; khusus `Qwen3.5-4B` juga dibandingkan dengan setelan bawaan `--gpu-layers 20`), `--ctx-size 16000`, `--reasoning off`, `temperature = 0.2`.
  - **`Ollama`**: otomatis offload GPU penuh, `temperature = 0.2`, `reasoning_effort = "none"` (sesuai logika `sql_agent`).
- **Aturan Pengujian**:
  - Model dijalankan **bergantian satu per satu** (tidak bersamaan) agar tiap model mendapat alokasi VRAM penuh 6 GB.
  - Pengujian dilakukan **tanpa SQL cache** (`learned_queries` dinonaktifkan sementara) agar terlihat kemampuan asli model membaca skema database & dokumen RAG.
  - 4 skenario TPD yang sama:
    1. **Latest PO**: *"Tampilkan 3 PO terbaru"*
    2. **PR Pending**: *"Tampilkan 3 PR terbaru yang statusnya pending"*
    3. **Low Stock KBJ**: *"Barang apa saja yang stoknya menipis di gudang KBJ?"*
    4. **SOP PR→PO**: *"Apa alur pembuatan PR hingga PO?"*

---

## 2. Tabel Perbandingan Lengkap: `llama-server` vs `Ollama` (6 Model)

### A. Hasil di Engine `llama-server` (`llama.cpp` langsung, `--ctx-size 16000 --reasoning off`)

| Model | GPU Layers | VRAM (`nvidia-smi`) | 1. Latest PO | 2. PR Pending | 3. Low Stock KBJ | 4. SOP PR→PO | Total Waktu | Skor |
|---|---:|---:|---:|---:|---:|---:|---:|:---:|
| **`Qwen3.5-4B` (Full GPU)** | `99` | `4.314 MiB` (~4,21 GB) | `19,7s` (OK) | `18,6s` (OK) | `17,8s` (OK) | `13,0s` (OK) | **`69,0s`** | **4/4** |
| **`Qwen3.5-4B` (Bawaan)** | `20` | `3.609 MiB` (~3,52 GB) | `35,1s` (OK) | `27,7s` (OK) | `26,5s` (OK) | `22,5s` (OK) | `111,8s` | **4/4** |
| **`qwen2.5-coder:7b`** | `99` | `5.840 MiB` (~5,70 GB) | `28,7s` (OK) | `25,6s` (OK) | `29,1s` (OK) | `19,9s` (OK) | **`103,3s`** | **4/4** |
| **`qwen2.5-coder:3b`** | `99` | `3.197 MiB` (~3,12 GB) | `13,3s` (OK) | `12,0s` (OK) | `9,0s` (**MISS**) | `9,5s` (OK) | **`43,8s`** | 3/4 |
| **`qwen2.5:3b`** | `99` | `3.197 MiB` (~3,12 GB) | `14,0s` (OK\*) | `12,6s` (OK\*) | `12,4s` (OK) | `9,5s` (OK) | **`48,5s`** | 4/4\* |
| **`qwen3:8b`** | `99` | `5.866 MiB` (~5,73 GB) | `57,5s` (OK) | `53,4s` (OK) | `48,8s` (OK) | `40,1s` (OK) | `199,7s` | **4/4** |
| **`qwen3:4b`** | `99` | `5.430 MiB` (~5,30 GB) | `77,2s` (**MISS**) | `48,9s` (**MISS**) | `94,1s` (**MISS**) | `14,1s` (**MISS**) | `234,4s` | 0/4 |

### B. Hasil di Engine `Ollama` (`127.0.0.1:11434`)

| Model | Ukuran Model | VRAM (`nvidia-smi`) | 1. Latest PO | 2. PR Pending | 3. Low Stock KBJ | 4. SOP PR→PO | Total Waktu | Skor |
|---|---:|---:|---:|---:|---:|---:|---:|:---:|
| **`qwen2.5-coder:3b`** | 1,9 GB | `2.708 MiB` (~2,64 GB) | `14,1s` (OK) | `12,0s` (OK) | `9,1s` (**MISS**) | `9,5s` (OK) | **`44,6s`** | 3/4 |
| **`qwen2.5:3b`** | 1,9 GB | `2.708 MiB` (~2,64 GB) | `13,9s` (OK\*) | `12,3s` (OK\*) | `12,3s` (OK) | `9,2s` (OK) | **`47,7s`** | 4/4\* |
| **`qwen2.5-coder:7b`** | 4,7 GB | `4.652 MiB` (~4,54 GB) | `35,6s` (OK) | `31,4s` (OK) | `28,6s` (OK) | `28,9s` (OK) | **`124,6s`** | **4/4** |
| **`Qwen3.5-4B` (import GGUF)** | 2,7 GB | `3.841 MiB` (~3,75 GB) | `55,6s` (**MISS**) | `42,7s` (**MISS**) | `43,0s` (**MISS**) | `16,0s` (**MISS**) | `157,4s` | 0/4 |
| **`qwen3:8b`** | 5,2 GB | *tidak dicatat\*\** | `52,0s` (OK) | `41,4s` (**MISS**) | `41,2s` (OK) | `46,4s` (OK) | `181,1s` | 3/4 |
| **`qwen3:4b`** | 2,5 GB | `3.676 MiB` (~3,59 GB) | `147,5s` (**MISS**) | `82,1s` (**MISS**) | `128,2s` (**MISS**) | `18,6s` (OK\*\*\*) | `376,5s` | 1/4 |

### Catatan Penting dari Hasil Uji Silang
- **`Qwen3.5-4B` dengan `--gpu-layers 99` di `llama-server` (`69,0s`, `4/4`) adalah temuan terbaik:** Dengan menaikkan `--gpu-layers` dari `20` menjadi `99`, kecepatannya melonjak hampir **2× lebih cepat** (`111,8s` → **`69,0s`**, hanya `13–19 detik` per pertanyaan), **4/4 lulus sempurna** dengan Bahasa Indonesia dan format PO/PR/Stok/SOP paling rapi, serta VRAM masih aman di **`4.314 / 6.144 MiB`** (sisa ~1,8 GB VRAM).
- **Kenapa `Qwen3.5-4B` gagal (`0/4`) saat diimpor mentah ke `Ollama`:** File `.gguf` yang diimpor tanpa `Modelfile` chat template & parameter non-thinking khusus `Qwen3.5` membuat Ollama menghabiskan `~1.972` token pada *reasoning* internal dengan balasan akhir kosong.
- **`qwen2.5-coder:7b` lebih cepat di `llama-server` (`103,3s` vs `124,6s`)**, namun dengan `--ctx-size 16000` penuh di GPU pemakaian VRAM-nya mencapai `5.840 / 6.144 MiB` (sangat mepet dengan batas 6 GB).
- **`qwen3:8b` naik skornya di `llama-server` (`3/4` → `4/4`)** karena flag `--reasoning off` mencegah *thinking* nyasar, namun tetap paling lambat (`199,7s`) karena ukuran model mendekati batas VRAM 6 GB (`5.866 MiB`).
- **`qwen2.5:3b` (`4/4*`)** konsisten di kedua engine (`47,7s` Ollama vs `48,5s` `llama-server`): SQL selalu berhasil, tetapi format jawaban PO/PR masih memaksakan masuk ke template stok barang (`Kode Barang`, `Lokasi Gudang`).
- **`qwen2.5-coder:3b` (`3/4`)** konsisten di kedua engine (`44,6s` Ollama vs `43,8s` `llama-server`), tetap gagal di `Low Stock KBJ`.
- **`qwen3:4b`** tidak cocok untuk alur *tool/SQL agent* My AI di kedua engine (`0/4` di `llama-server` dan `1/4` di Ollama karena `ct` habis di ribuan token reasoning/format).
- **`\*\*VRAM qwen3:8b` di Ollama:** Pada sesi pengujian awal belum dicatat dengan `nvidia-smi` (bukan 0 VRAM); di `llama-server` dengan `--gpu-layers 99` terukur `5.866 MiB`.

---

## 3. Apa Bedanya Engine `Ollama` dan `llama-server`?

Secara teknis, **keduanya sama-sama berbasis mesin inti `llama.cpp`** dan menyediakan endpoint API OpenAI-compatible `/v1/chat/completions` untuk My AI. Perbedaannya ada di cara pengelolaan dan kontrol parameternya:

| Aspek | `llama-server` (`llama.cpp` langsung) | `Ollama` |
|---|---|---|
| **Cara kerja** | *"Mesin langsung"*: 1 program menjalankan 1 file `.gguf` dengan flag eksplisit (`--gpu-layers`, `--ctx-size`, `--reasoning off`). | *"Manajer model + server otomatis"*: cukup `ollama pull <model>`, otomatis kelola unduhan, GPU offload, dan load/unload di `:11434`. |
| **Kelebihan** | Kontrol penuh per parameter, ringan tanpa lapisan tambahan, perilaku konsisten (misal `--reasoning off` bekerja langsung pada `Qwen3.5-4B` & `qwen3:8b`). | Sangat praktis untuk menguji & berganti-ganti banyak model tanpa mengunduh file `.gguf` manual. |
| **Kekurangan** | Ganti model harus unduh `.gguf` dan ubah argumen batch/service manual. | Kontrol parameter tingkat lanjut lebih tersembunyi (contoh: `Qwen3.5-4B` GGUF impor mentah dan `qwen3:4b` bermasalah di mode *thinking* lewat `/v1`). |

> **Catatan**: Di produksi nanti cukup jalankan **satu engine saja** (`llama-server` saja atau `Ollama` saja) sesuai model terpilih.

---

## 4. Pemenang Final & Daya Saing `qwen2.5:3b`

### A. Pemenang Final untuk `D-SHARINGPRO` (`GTX 1660 Ti 6 GB`)
1. **Pemenang Mutlak (Kecepatan + Kepintaran + Kerapian Terbaik): `Qwen3.5-4B` di `llama-server` dengan `--gpu-layers 99 --reasoning off`**
   - **Skor `4/4`**, total **`69,0s`** (`13–19 detik/pertanyaan`), VRAM **`4.314 / 6.144 MiB`** (~4,21 GB — masih tersisa ~1,8 GB VRAM aman untuk Windows).
   - Unggul telak dibanding setting bawaan `--gpu-layers 20` (`111,8s`) maupun `qwen2.5-coder:7b` (`103,3s` di `llama-server` / `124,6s` di Ollama), tanpa perlu kompromi kualitas atau ubah format prompt.
2. **Runner-up (Alternatif jika memakai Ollama): `qwen2.5-coder:7b` (`Ollama`)** — Skor **`4/4`**, total **`124,6s`**, VRAM **`4.652 / 6.144 MiB`**.
3. **Opsi Ultra-Cepat Khusus Traffic Padat: `qwen2.5:3b` (`47,7s` Ollama / `48,5s` `llama-server`)** — `~10–14 detik/tanya`, tetapi **wajib** perbaikan `system_prompt` dan seeding `learned_queries`.

### B. Apakah `qwen2.5:3b` Bisa Bersaing Kepintarannya dengan `Qwen3.5-4B` dan `qwen2.5-coder:7b`?
- **Untuk kasus rutin harian (80–90% pemakaian): BISA bersaing sangat dekat**, selama `learned_queries` sudah terisi `30–50` pola pertanyaan utama dan `system_prompt` diperbaiki agar format PO/PR tidak masuk ke template stok barang. Tugas model tinggal membaca hasil SQL dan menyusun kalimat Bahasa Indonesia.
- **Untuk pertanyaan baru / analitik kompleks (*zero-shot*): TIDAK bisa menyamai sepenuhnya.** Untuk pertanyaan bebas yang belum pernah ada di `learned_queries` dan membutuhkan `JOIN` banyak tabel atau agregasi rumit, kapasitas penalaran `3B` tetap di bawah `Qwen3.5-4B` dan `7B`.

### C. Kesimpulan Keputusan Bisnis & Pertanyaan Membesarkan Model (`8B` / `9B`)
- **Keputusan Resmi Bisnis:** Mempertahankan **model bawaan perusahaan (`Qwen3.5-4B`)** yang dijalankan dengan **`llama-server --gpu-layers 99 --ctx-size 16000 --reasoning off`**, dipadukan dengan **sistem My AI** (`FastAPI` + `MariaDB` + `learned_queries` + `RAG`).
  - **Alasan:** Paling cepat di kelas yang lulus `4/4` sempurna (`69,0s` total, `13–19 detik/tanya`), aman di VRAM `6 GB` (`4,21 GB`, masih menyisakan ruang untuk Windows/aplikasi lain), dan My AI sendiri sangat ringan (tidak memakai VRAM GPU).
- **Apakah Model Perusahaan Perlu Dibesarkan ke `8B` / `9B` (misal `Qwen3.5-9B`)?**
  - **Tidak disarankan pada GPU `6 GB` (`GTX 1660 Ti`).** Terbukti pada pengujian `qwen3:8b`, pemakaian VRAM mentok **`5.866 / 6.144 MiB`** dan kecepatan anjlok hampir 3× menjadi **`199,7s`**. Model `9B` + context `16K` akan melampaui 6 GB VRAM dan meluber ke RAM sistem. Ukuran `4B` adalah titik maksimal paling ideal (*sweet spot*) untuk GPU 6 GB; menaikkan model ke `8B–9B` baru masuk akal jika GPU di-upgrade minimal ke **12 GB VRAM**.

---

## 5. Daftar Tuning & Estimasi Waktu Menuju "Pintar"

Model lokal memiliki bobot statis (tidak otomatis pintar hanya karena dibiarkan menyala). Kepintaran operasional My AI dibangun melalui 3 langkah:

1. **Ubah `--gpu-layers 20` → `--gpu-layers 99` pada `llama-server` (`Qwen3.5-4B`)**:
   - **Waktu**: **< 5 menit** (ubah 1 angka di `start_llama_8080.bat` + restart service).
   - **Dampak**: Waktu jawab langsung turun hampir 2× lipat (`111,8s` → **`69,0s`**), VRAM tetap aman di `4,21 / 6,00 GB`. *(Catatan: pastikan aplikasi lain di PC perusahaan tidak menyedot VRAM berlebih saat jam kerja.)*
2. **Seeding Direct SQL Cache (`learned_queries`)** *(saat ini TPD sudah memiliki `29` query)*:
   - **Waktu**: **1–2 hari kerja** untuk mengumpulkan & memverifikasi 30–50 pertanyaan harian terpenting (atau **1–2 minggu** secara organik dari pemakaian user).
   - **Dampak**: Pertanyaan rutin yang sudah tercatat langsung dieksekusi tanpa menebak skema dari nol (bahkan `1 ms` jika pertanyaan identik terkena cache).
3. **Update Knowledge Base / RAG (`rag_chunks`)** *(saat ini `134` chunks)* & **Prompt Format**:
   - **Waktu**: **hitungan menit** untuk upload SOP baru ke KB, dan **beberapa jam** jika ingin menyetel contoh format output di `system_prompt`.
