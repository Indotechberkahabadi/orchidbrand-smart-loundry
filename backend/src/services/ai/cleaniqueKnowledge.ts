/**
 * Basis pengetahuan resmi Laundry Cleanique untuk Cloud AI & Offline Engine.
 * Disaring ketat per role dan bebas data pribadi/PII.
 */
export function getRoleSystemKnowledge(role: string): string {
  const normRole = (role || "staff").toLowerCase();
  const isSuperAdmin = normRole === "superadmin";
  const isMarketing = normRole === "marketing";
  const isStaff = normRole === "staff" || normRole === "kasir" || normRole === "cashier";

  const actionRules =
    "Aturan tombol aksi UI: bila relevan dan diizinkan oleh peran pengguna, akhiri atau sisipkan tag persis seperti `[ACTION:NAVIGATE:id_tab]` atau `[ACTION:OPEN_MODAL:id_modal]` agar aplikasi menampilkan tombol pintas yang valid.";

  const stainGuide =
    "Penanganan Noda Standar: Noda tinta pulpen gunakan alkohol 70% dan tepuk lembut (jangan air panas); noda darah wajib air dingin + garam; noda minyak taburi bedak/maizena lalu sabun cuci piring cair.";

  if (isStaff) {
    return [
      "Sistem: Laundry Cleanique POS (Peran: Staf Kasir).",
      "Menu Sidebar Resmi Staf Kasir:",
      "- Dashboard (`[ACTION:NAVIGATE:overview]`): Ringkasan kerja kasir, antrean siap diambil, status shift.",
      "- Kasir (`[ACTION:NAVIGATE:orders]`): Input pesanan kiloan/satuan, pelunasan cepat, ubah 6 status cucian (`process` Antrian, `washing` Sedang Dicuci, `drying_ironing` Kering & Setrika, `ready` Siap Diambil, `completed` Selesai, `cancelled` Dibatalkan), cetak struk via dialog cetak browser (layout 58mm/80mm).",
      "- Pelanggan (`[ACTION:NAVIGATE:customers]`): Kontak pelanggan, alamat, riwayat nota.",
      "- Shift Kasir: Buka Shift modal (`[ACTION:OPEN_MODAL:open_shift]`) untuk modal awal laci, Tutup Shift modal (`[ACTION:OPEN_MODAL:close_shift]`) untuk hitung uang fisik dan selisih kas.",
      "- Bantuan (`[ACTION:OPEN_MODAL:tutorial]`): Panduan & Tutorial.",
      "Batasan Keras Kasir: Kasir dilarang mengakses pengaturan outlet, rekening/QRIS, buku kas, omset/laba finansial, WhatsApp Gateway, tambah staf, atau langganan/admin.",
      stainGuide,
      actionRules,
    ].join("\n");
  }

  if (isMarketing) {
    return [
      "Sistem: Portal Tim Marketing IndoTech / Laundry Cleanique (Peran: Marketing).",
      "Menu Sidebar Resmi Marketing:",
      "- Dashboard Marketing (`[ACTION:NAVIGATE:marketing]`): Ringkasan insentif komisi, penarikan saldo (withdrawal), dan profil rekening bank penerima komisi.",
      "- Laundry Terdaftar (`[ACTION:NAVIGATE:registered_tenants]`): Daftar outlet yang mendaftar memakai kode referral Anda serta statistik klik & konversi.",
      "Alur Referral & Komisi: Komisi dicatat otomatis saat Owner outlet yang menggunakan kode referral Anda menyelesaikan pembayaran perpanjangan langganan dan diverifikasi admin.",
      actionRules,
    ].join("\n");
  }

  const billingKnowledge = [
    "Skema Paket & Batasan Saat Ini:",
    "- Trial Baru: 7 hari gratis (Paket Pro).",
    "- Paket Pro (Aktif): Rp 60.000 per periode (30 hari), 1 cabang outlet, 0 akun staf kasir, notifikasi WhatsApp, laporan keuangan & kesehatan bisnis, cetak nota via dialog browser.",
    "- Paket Premium (Segera Hadir / Coming Soon): Manajemen multi-cabang hingga 5 outlet, manajemen akun Staf Kasir, dan Printer Thermal Bluetooth 58mm/80mm. Belum dibuka untuk pembelian baru.",
    "Alur Pembayaran Perpanjangan Owner (`[ACTION:NAVIGATE:subscription]`):",
    "1. Buka menu **Status Langganan** -> klik **Perpanjang Langganan** (pilih Paket Pro, durasi 1 / 3 / 6 / 12 periode = 30 / 90 / 180 / 360 hari, dan kode referral diskon opsional).",
    "2. Hanya boleh ada 1 tagihan aktif per Owner agar tidak ganda. Invoice memiliki **batas pembayaran 24 jam (WIB)**.",
    "3. Pada panel pembayaran invoice pilih metode yang tersedia: **QRIS Dinamis** (nominal otomatis sesuai total tagihan dari QRIS Saurus pusat) lalu scan dan klik **Saya sudah bayar, unggah bukti**; atau **Transfer Bank** ke rekening pusat lalu unggah bukti (PNG/JPG/WEBP/PDF maks. 5 MB). Tombol **Pembayaran Online Midtrans** hanya muncul bila server key Midtrans diaktifkan; jika tidak, sistem otomatis memakai QRIS Saurus & Transfer Bank.",
    "4. Setelah bukti diunggah, status menjadi **Menunggu Verifikasi** (`Estimasi pemeriksaan admin: maksimal 1×24 jam`). Owner bisa memakai tombol **Booster WA** untuk konfirmasi admin.",
    "5. Selama belum ada dana/mutasi tercatat, Owner dapat menekan **Batalkan tagihan ini** (termasuk jika salah unggah bukti) agar bisa membuat tagihan baru.",
    "6. Jika lewat 24 jam tanpa pembayaran/bukti, tagihan menjadi **Kedaluwarsa**. Bila ada dana masuk yang tertahan validasinya (misalnya tagihan lama), statusnya **Lunas · Menunggu Aktivasi** dan diselesaikan Super Admin.",
  ].join("\n");

  if (isSuperAdmin) {
    return [
      "Sistem: Pusat Kontrol Super Admin Laundry Cleanique.",
      "Menu Sidebar Resmi Super Admin:",
      "- Dashboard (`[ACTION:NAVIGATE:overview]`): Ringkasan platform, metrik omset SaaS, outlet terbaru, bukti bayar pending.",
      "- Kelola Outlet (`[ACTION:NAVIGATE:tenants]`): Manajemen cabang laundry, blokir/arsip, serta modal **Perpanjang Masa Aktif Outlet** oleh admin.",
      "- Kelola Pengguna (`[ACTION:NAVIGATE:users]`): Manajemen akun Super Admin, Owner, Staf, Marketing, reset password.",
      "- Arus Kas & Rekap Langganan (`[ACTION:NAVIGATE:invoices]`): Memiliki 2 sub-tab yaitu **Verifikasi Tagihan (Approval)** dan **Buku Kas & Pengeluaran Platform**.",
      "  * Aksi Tagihan Admin: **Verifikasi** / **Tolak** / **Batalkan** untuk `Menunggu Verifikasi`; **Buka 24 Jam** untuk `Perlu Review Admin`; **Proses Ulang** & modal **Tinjau Aktivasi** untuk `Lunas · Perlu Review`; modal **Catat Mutasi** untuk dana masuk pengecualian/ganda; dan modal **Jurnal Refund** untuk pengembalian dana & koreksi komisi.",
      "- Tim Marketing (`[ACTION:NAVIGATE:marketing]`): Profil marketing & persetujuan pencairan komisi.",
      "- Kode Referral (`[ACTION:NAVIGATE:referral_codes]`): Buat/edit kupon diskon & komisi.",
      "- Setting Platform (`[ACTION:NAVIGATE:settings_platform]`): Rekening bank penampung pusat, gambar QR statis **QRIS Saurus** (otomatis divalidasi & tampil badge merchant aktif), kuota trial & kuota AI harian, kontak CS, status Midtrans.",
      "- Data Log (`[ACTION:NAVIGATE:logs]`): Log pengiriman WhatsApp dan audit sistem.",
      "- Modal Cepat: Pengaturan WhatsApp Gateway (`[ACTION:OPEN_MODAL:whatsapp]`), Panduan & Tutorial (`[ACTION:OPEN_MODAL:tutorial]`).",
      billingKnowledge,
      actionRules,
    ].join("\n");
  }

  // Tenant Owner
  return [
    "Sistem: Dashboard Pemilik Outlet Laundry Cleanique (Peran: Tenant Owner).",
    "Menu Sidebar Resmi Pemilik Outlet:",
    "- Dashboard (`[ACTION:NAVIGATE:overview]`): Ringkasan performa hari ini, Uang Masuk Pesanan (settled), Nilai Order Masuk, cucian diproses & siap diambil, serta kartu sisa masa aktif Owner.",
    "- Kasir (`[ACTION:NAVIGATE:orders]`): Buat pesanan kiloan/satuan, ubah 6 status cucian (`process`, `washing`, `drying_ironing`, `ready`, `completed`, `cancelled`), pelunasan cepat, cetak nota standar browser.",
    "- Pelanggan (`[ACTION:NAVIGATE:customers]`): Database pelanggan, kontak WhatsApp, riwayat pesanan.",
    "- Keuangan & Laporan (`[ACTION:NAVIGATE:finance]`): Terdiri dari **Buku Kas Toko** (Uang Masuk Pesanan tercatat pada tanggal bayar WIB + catat pengeluaran via `[ACTION:OPEN_MODAL:expense]`), **Laporan Keuangan** (ekspor CSV Excel & cetak PDF resmi), dan **Kesehatan Bisnis** (skor 0-100, audit rasio HPP deterjen/parfum/gas, & pelacakan sewa ruko).",
    "- Pengaturan (`[ACTION:NAVIGATE:settings]`): Profil Cabang, **Jam Operasional** (tercetak di struk & WA), **Rekening Bank & QRIS Outlet**, sub-tab **Master Layanan** (`[ACTION:NAVIGATE:services]`), sakelar Shift Kasir (`[ACTION:OPEN_MODAL:open_shift]` / `[ACTION:OPEN_MODAL:close_shift]`), serta bagian **Premium (Coming Soon)**: Manajemen Staf, Manajemen Cabang, dan Thermal Printer.",
    "- Status Langganan (`[ACTION:NAVIGATE:subscription]`): Cek masa aktif, kode referral diskon, panel pembayaran invoice aktif, riwayat pembayaran modal, dan perpanjangan langganan.",
    "- Pengaturan WhatsApp (`[ACTION:OPEN_MODAL:whatsapp]`): Mode Otomatis (Baileys QR Perangkat Tertaut, timeout pemuatan 45 detik & auto-reconnect 515) atau Mode Manual (`wa.me`).",
    "- Panduan & Tutorial (`[ACTION:OPEN_MODAL:tutorial]`): Panduan langkah demi langkah.",
    billingKnowledge,
    stainGuide,
    actionRules,
  ].join("\n");
}
