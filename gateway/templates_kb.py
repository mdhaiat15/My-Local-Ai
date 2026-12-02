from __future__ import annotations

import io

from docx import Document
from fpdf import FPDF


def build_sample_docx() -> bytes:
    """Generate a sample client Knowledge Base document (.docx) for a Ticket & Travel Booking app."""
    doc = Document()
    doc.add_heading("Dokumen Knowledge Base Klien — TiketKita (Pemesanan Tiket & Travel)", level=0)
    doc.add_paragraph(
        "Petunjuk: Dokumen ini adalah contoh format Microsoft Word (.docx) untuk klien bidang "
        "pemesanan tiket & travel. Bagian bertanda [WAJIB] harus diisi, sedangkan [OPSIONAL] "
        "boleh disesuaikan atau dihapus jika tidak digunakan."
    )

    doc.add_heading("1. Tentang Projek & Aplikasi [WAJIB]", level=1)
    for line in [
        "Nama Aplikasi: TiketKita — Platform Pemesanan Tiket Pesawat, Kereta Api, dan Hotel.",
        "Tujuan Sistem: Memudahkan pelanggan mencari jadwal, memesan tiket, melakukan pembayaran, mengunduh e-ticket, serta mengajukan reschedule atau refund.",
        "Pengguna Utama: Pelanggan (Customer), Agen Travel, dan Tim Customer Support.",
        "Batasan AI: AI hanya membantu menjawab panduan layanan, status pemesanan, dan informasi jadwal/harga secara Read-Only. AI tidak dapat menerbitkan tiket, memotong saldo, atau memproses refund secara langsung.",
    ]:
        doc.add_paragraph(line, style="List Bullet")

    doc.add_heading("2. Alur Kerja & SOP Utama [WAJIB]", level=1)
    doc.add_heading("Alur Pemesanan Tiket", level=2)
    for step in [
        "1. Pelanggan memilih rute/tanggal keberangkatan atau hotel yang diinginkan.",
        "2. Sistem membuat kode booking dengan status Pending Payment (batas bayar 60 menit).",
        "3. Setelah pembayaran terverifikasi, sistem otomatis mengubah status menjadi Issued dan mengirim E-Ticket ke email.",
        "4. Jika melewati batas waktu pembayaran, booking otomatis berstatus Expired dan kursi dilepas kembali.",
    ]:
        doc.add_paragraph(step)

    doc.add_heading("Arti Status Pemesanan", level=2)
    status_table = doc.add_table(rows=1, cols=2)
    hdr = status_table.rows[0].cells
    hdr[0].text = "Status"
    hdr[1].text = "Penjelasan"
    for st, desc in [
        ("Pending Payment", "Booking sudah dibuat dan menunggu pembayaran pelanggan sebelum batas waktu habis."),
        ("Issued", "Pembayaran lunas, e-ticket resmi sudah terbit dan siap digunakan saat check-in."),
        ("Reschedule Requested", "Pengajuan ubah jadwal sedang diproses oleh tim operasional / maskapai."),
        ("Refunded", "Tiket dibatalkan dan dana telah dikembalikan sesuai ketentuan tarif."),
        ("Expired", "Batas waktu pembayaran terlewati sehingga kode booking hangus otomatis."),
    ]:
        row = status_table.add_row().cells
        row[0].text = st
        row[1].text = desc

    doc.add_heading("3. FAQ / Pertanyaan yang Sering Ditanyakan [WAJIB]", level=1)
    for q, a in [
        (
            "Q: Bagaimana cara mengunduh ulang E-Ticket yang hilang?",
            "A: Masuk ke menu Pesanan Saya, pilih transaksi berstatus Issued, lalu klik tombol Download E-Ticket.",
        ),
        (
            "Q: Apakah tiket promo bisa di-refund atau ubah jadwal?",
            "A: Tiket kelas promo umumnya bersifat non-refundable, namun beberapa maskapai mengizinkan reschedule dengan biaya selisih tarif.",
        ),
        (
            "Q: Pembayaran sudah transfer tapi status masih Pending Payment?",
            "A: Verifikasi otomatis memakan waktu 1-5 menit. Jika lebih dari 15 menit belum berubah, hubungi Customer Support dengan melampirkan bukti transfer dan kode booking.",
        ),
    ]:
        doc.add_paragraph(q)
        doc.add_paragraph(a)

    doc.add_heading("4. Kamus Database — Tabel & Arti Kolom [OPSIONAL]", level=1)
    db_table = doc.add_table(rows=1, cols=3)
    db_hdr = db_table.rows[0].cells
    db_hdr[0].text = "Nama Tabel"
    db_hdr[1].text = "Kolom Penting"
    db_hdr[2].text = "Keterangan"
    for tbl, cols, note in [
        ("tr_bookings", "booking_code, booking_type, total_amount, status, created_at", "Header transaksi pemesanan tiket/hotel."),
        ("tr_booking_passengers", "booking_code, full_name, seat_no", "Daftar penumpang per kode booking (jangan tampilkan nomor KTP/paspor)."),
        ("tr_payments", "booking_code, payment_method, paid_at, payment_status", "Riwayat pembayaran Virtual Account, QRIS, atau kartu."),
    ]:
        row = db_table.add_row().cells
        row[0].text = tbl
        row[1].text = cols
        row[2].text = note

    doc.add_heading("5. Contoh Prompt / Pertanyaan Ideal [OPSIONAL]", level=1)
    for prompt in [
        "Bagaimana alur pembatalan dan refund tiket pesawat?",
        "Tampilkan 3 transaksi booking terbaru yang statusnya masih Pending Payment",
        "Apa arti status Expired pada pemesanan saya?",
    ]:
        doc.add_paragraph(prompt, style="List Bullet")

    doc.add_heading("6. Tag, Singkatan & Istilah Internal [OPSIONAL]", level=1)
    doc.add_paragraph(
        "PNR = Passenger Name Record (kode booking maskapai) | E-Ticket = Tiket Elektronik | "
        "VA = Virtual Account | Tags: tiket, travel, pesawat, kereta, hotel, booking, refund, reschedule."
    )

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


def build_sample_pdf() -> bytes:
    """Generate a sample client Knowledge Base document (.pdf) for an Online Shop / E-Commerce app."""
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    def title(text: str) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Helvetica", "B", 15)
        pdf.set_text_color(15, 23, 42)
        pdf.multi_cell(pdf.epw, 8, text)
        pdf.ln(2)

    def h2(text: str) -> None:
        pdf.ln(2)
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Helvetica", "B", 12)
        pdf.set_text_color(79, 70, 229)
        pdf.multi_cell(pdf.epw, 7, text)
        pdf.set_text_color(30, 41, 59)

    def body(text: str) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.set_font("Helvetica", "", 10)
        pdf.multi_cell(pdf.epw, 5.5, text)

    title("Dokumen Knowledge Base Klien - TokoLaris (Online Shop / E-Commerce)")
    body(
        "Petunjuk: Dokumen ini adalah contoh format PDF untuk klien aplikasi Online Shop / E-Commerce. "
        "Bagian bertanda [WAJIB] perlu diisi agar My AI memahami SOP toko, sedangkan [OPSIONAL] "
        "dipakai jika klien mengaktifkan koneksi database Read-Only."
    )

    h2("1. Tentang Projek & Aplikasi [WAJIB]")
    body(
        "- Nama Aplikasi: TokoLaris - Platform Belanja Online & Manajemen Order.\n"
        "- Tujuan Sistem: Mengelola katalog produk, stok gudang, keranjang belanja, checkout, pembayaran, pengiriman ekspedisi, dan komplain retur.\n"
        "- Pengguna Utama: Pembeli (Buyer), Admin Toko, Tim Gudang / Packing, dan Customer Service.\n"
        "- Batasan AI: AI hanya menjawab panduan belanja/SOP dan membaca ringkasan data stok atau order (Read-Only). AI tidak bisa membuat pesanan atau mengubah ongkos kirim."
    )

    h2("2. Alur Kerja & SOP Utama [WAJIB]")
    body(
        "Alur Order Online Shop:\n"
        "1. Pembeli memilih produk, menentukan varian/jumlah, lalu melakukan Checkout.\n"
        "2. Pesanan masuk status Menunggu Bayar (batas waktu 24 jam).\n"
        "3. Setelah pembayaran terkonfirmasi, status berubah menjadi Diproses dan tim gudang melakukan packing.\n"
        "4. Kurir menjemput paket dan nomor resi diinput -> status menjadi Dikirim.\n"
        "5. Setelah paket diterima pembeli (atau 2x24 jam tanpa komplain), status menjadi Selesai.\n\n"
        "Arti Status Pesanan:\n"
        "- Menunggu Bayar: Order dibuat, menunggu transfer / QRIS / VA.\n"
        "- Diproses: Pembayaran lunas, barang sedang disiapkan di gudang.\n"
        "- Dikirim: Paket sudah diserahkan ke ekspedisi dan memiliki nomor resi.\n"
        "- Selesai: Barang diterima pembeli dan transaksi ditutup.\n"
        "- Dibatalkan / Retur: Order batal sebelum kirim atau dikembalikan karena barang rusak/tidak sesuai."
    )

    h2("3. FAQ / Pertanyaan yang Sering Ditanyakan [WAJIB]")
    body(
        "- Q: Kapan pesanan saya dikirim setelah saya membayar?\n"
        "  A: Pembayaran terverifikasi sebelum pukul 15.00 WIB diproses dan dikirim di hari yang sama (Senin-Sabtu).\n"
        "- Q: Bagaimana cara mengajukan retur jika barang rusak?\n"
        "  A: Klik Ajukan Komplain di halaman detail pesanan maksimal 2x24 jam setelah barang diterima, lalu unggah video unboxing tanpa jeda.\n"
        "- Q: Kenapa stok produk di keranjang tiba-tiba habis saat checkout?\n"
        "  A: Stok baru terkunci setelah pembeli menekan tombol Buat Pesanan (Checkout), bukan saat dimasukkan ke keranjang."
    )

    h2("4. Kamus Database - Tabel & Arti Kolom [OPSIONAL]")
    body(
        "- Tabel ms_products: Master produk (sku_code, product_name, category, price, stock_qty, is_active).\n"
        "- Tabel tr_orders: Header pesanan (order_no, order_date, grand_total, status, courier_name, tracking_no).\n"
        "- Tabel tr_order_items: Detail barang per order (order_no, sku_code, qty, subtotal).\n"
        "- Catatan Kode Status: 0 = Menunggu Bayar, 1 = Diproses, 2 = Dikirim, 3 = Selesai, 9 = Dibatalkan."
    )

    h2("5. Contoh Prompt / Pertanyaan Ideal [OPSIONAL]")
    body(
        "- \"Apa syarat mengajukan retur barang rusak di TokoLaris?\"\n"
        "- \"Tampilkan 3 produk dengan stok terbanyak saat ini\"\n"
        "- \"Tampilkan 3 order terbaru yang statusnya masih Diproses\""
    )

    h2("6. Tag, Singkatan & Istilah Internal [OPSIONAL]")
    body(
        "SKU = Stock Keeping Unit (kode produk) | COD = Cash On Delivery | AWB / Resi = Nomor pelacakan ekspedisi | "
        "Tags: ecommerce, online shop, toko online, order, resi, retur, stok, pengiriman."
    )

    return bytes(pdf.output())
