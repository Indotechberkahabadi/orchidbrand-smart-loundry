import { OperationalContext } from "./types";
import { checkRoleAccessViolation } from "./rbacGuard";

/**
 * Fallback cerdas jika API Cloud AI sedang sibuk atau offline
 * Menguasai 100% informasi Menu, Settings, Alur Kasir, Shift, dan Operasional Laundry.
 * DILENGKAPI DENGAN ROLE-BASED ACCESS CONTROL (RBAC) YANG KETAT:
 * - Kasir (staff) TIDAK BOLEH mengakses panduan Setting, Tambah Kasir, Rekening/QRIS,
 *   Buku Kas, Laporan Finansial, WhatsApp Gateway, Langganan, atau Menu Admin Pusat.
 */
export function generateLocalFallbackReply(
  message: string,
  context: OperationalContext,
  role: string
): string {
  const lower = message.toLowerCase();
  const isStaff = role === "staff" || role === "kasir";
  const isOwner = role === "tenant_owner" || role === "owner";
  const isMarketing = role === "marketing";
  const isSubscriptionQuery =
    /\b(langganan|perpanjang|perpanjangan|invoice|tagihan|midtrans|aktivasi|kedaluwarsa|batalkan)\b/i.test(message);

  // =========================================================================
  // 0. GUARD PERAN (RBAC) - TOLAK JIKA BUKAN DI RANAH ROLE PENGGUNA
  // =========================================================================
  const rbacViolation = checkRoleAccessViolation(message, role, context);
  if (rbacViolation) {
    return rbacViolation.reply;
  }

  // =========================================================================
  // 0B. SAPAAN RAMAH & SINGKAT (GREETING)
  // =========================================================================
  const cleanMsg = lower.trim().replace(/[!.,?]/g, "");
  if (["halo", "halo copilot", "hai", "hi", "p", "pagi", "selamat pagi", "siang", "selamat siang", "sore", "selamat sore", "malam", "selamat malam", "assalamualaikum", "tes", "test"].includes(cleanMsg)) {
    return `Halo! Ada yang bisa saya bantu seputar operasional Laundry Cleanique hari ini? 😊`;
  }

  // =========================================================================
  // 0C. INISIASI & REKOMENDASI PROMO STRATEGIS (Owner & Superadmin only)
  // =========================================================================
  if (
    !isSubscriptionQuery &&
    (lower.includes("promo") ||
      lower.includes("diskon") ||
      lower.includes("voucher") ||
      lower.includes("kupon") ||
      lower.includes("potongan harga") ||
      lower.includes("hari sepi") ||
      lower.includes("pelanggan lama") ||
      lower.includes("reaktivasi") ||
      lower.includes("promosi"))
  ) {
    const metrics = context.marketingMetrics;
    const quietDaysStr = metrics?.quietDays && metrics.quietDays.length > 0 ? metrics.quietDays.join(" & ") : "Selasa & Rabu";
    const inactiveCount = metrics?.inactiveCustomersCount || 0;
    const safeDiscount = metrics?.safeMaxDiscountPct || 15;
    const underperforming = metrics?.underperformingServices || [];
    const slowService = underperforming[0]?.name || "Cuci Bedcover";
    const slowPrice = underperforming[0]?.currentPrice || 25000;
    const promoSlowPrice = Math.round(slowPrice * (1 - safeDiscount / 100));

    // Draf WA Promo 1 (Hari Sepi)
    const waQuietDraft = `Halo Kak! ✨ Mau cucian numpuk beres tanpa ribet? Khusus hari ${quietDaysStr}, ada PROMO SPESIAL diskon ${safeDiscount}% untuk Cuci Komplit Kiloan di ${context.outletName}! Yuk antar cucianmu hari ini ya! 🧺✨`;

    // Draf WA Promo 2 (Reaktivasi Pelanggan)
    const waReactivationDraft = `Halo Kak! Sudah lama nih pakaiannya tidak mampir ke ${context.outletName}. Kangen wangi segar khas kami? Dapatkan DISKON KHUSUS ${safeDiscount}% untuk cucian berikutnya. Cukup tunjukkan pesan ini ke kasir ya! 🙏🌸`;

    // Draf WA Promo 3 (Bundling Layanan Satuan)
    const waBundlingDraft = `Halo Kak! Mau tidur makin nyaman? Nikmati PROMO BUNDLING SPESIAL di ${context.outletName}: Diskon spesial untuk layanan ${slowService} hanya Rp ${promoSlowPrice.toLocaleString("id-ID")}! Yuk laundry sekarang juga! 🛏️✨`;

    return (
      `🎯 **Rekomendasi & Inisiasi Promo Berdasarkan Data ${context.outletName}:**\n\n` +
      `Berdasarkan data performa transaksi outlet Anda:\n` +
      `• **Hari Paling Sepi:** ${quietDaysStr} (potensi peningkatan kapasitas mesin)\n` +
      `• **Pelanggan Perlu Reaktivasi:** ${inactiveCount} pelanggan (> 30 hari tidak mencuci)\n` +
      `• **Batas Diskon Aman (Safety Margin):** Maksimal **${safeDiscount}%** (laba tetap sehat)\n\n` +
      `Berikut 3 opsi strategi promo terukur yang siap diinisiasi:\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `### 1. 📅 Promo Hari Sepi ("${quietDaysStr} Berkah Diskon ${safeDiscount}%")\n` +
      `• **Tujuan:** Meratakan antrian mesin cuci & mendongkrak omset di hari transaksi rendah.\n` +
      `• **Strategi:** Diskon ${safeDiscount}% untuk Cuci Komplit Kiloan khusus hari ${quietDaysStr} (Min. 3 kg).\n` +
      `• **Draf WhatsApp:**\n` +
      `> "${waQuietDraft}"\n\n` +
      `[ACTION:COPY_PROMO_WA:${encodeURIComponent(waQuietDraft)}]\n` +
      `[ACTION:CREATE_PROMO_SERVICE:name=Promo+Kiloan+Hari+${encodeURIComponent(quietDaysStr)}&price=7000&unit=kg&duration=48]\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `### 2. 💌 Promo Reaktivasi Pelanggan ("Kangen Wangi Bersih")\n` +
      `• **Tujuan:** Mengajak kembali ${inactiveCount} pelanggan lama yang sudah pasif.\n` +
      `• **Strategi:** Potongan diskon ${safeDiscount}% untuk order pertama setelah masa pasif.\n` +
      `• **Draf WhatsApp:**\n` +
      `> "${waReactivationDraft}"\n\n` +
      `[ACTION:COPY_PROMO_WA:${encodeURIComponent(waReactivationDraft)}]\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `### 3. 🛏️ Promo Bundling Layanan Satuan ("Spesial ${slowService}")\n` +
      `• **Tujuan:** Mendongkrak layanan satuan yang jarang dipesan agar margin omset naik.\n` +
      `• **Strategi:** Paket spesial ${slowService} dari tarif normal Rp ${slowPrice.toLocaleString("id-ID")} menjadi Rp ${promoSlowPrice.toLocaleString("id-ID")}.\n` +
      `• **Draf WhatsApp:**\n` +
      `> "${waBundlingDraft}"\n\n` +
      `[ACTION:COPY_PROMO_WA:${encodeURIComponent(waBundlingDraft)}]\n` +
      `[ACTION:CREATE_PROMO_SERVICE:name=Promo+Spesial+${encodeURIComponent(slowService)}&price=${promoSlowPrice}&unit=${underperforming[0]?.unit || "pcs"}&duration=48]\n\n` +
      `💡 *Gunakan tombol di atas untuk menyalin draf pesan promosi atau langsung inisiasi paket promo tersebut ke Master Layanan kasir POS Anda!*`
    );
  }

  // =========================================================================
  // 0D. QUERY DATABASE PLATFORM HQ (Khusus Superadmin)
  // =========================================================================
  if (role === "superadmin" && context.superadminStats) {
    const stats = context.superadminStats;
    if (
      lower.includes("user") ||
      lower.includes("pengguna") ||
      lower.includes("outlet") ||
      lower.includes("cabang") ||
      lower.includes("tenant") ||
      lower.includes("signup") ||
      lower.includes("pendaftar") ||
      lower.includes("invoice") ||
      lower.includes("tagihan") ||
      lower.includes("marketing") ||
      lower.includes("database")
    ) {
      return (
        `📊 **Ringkasan Data Database Platform Cleanique (Super Admin HQ):**\n\n` +
        `👥 **Data Pengguna (Users):**\n` +
        `• **Total Pengguna Terdaftar:** ${stats.totalUsers} akun (${stats.activeUsers} aktif)\n` +
        `• **Rincian Peran:** Super Admin: ${stats.usersByRole.superadmin} | Owner: ${stats.usersByRole.tenant_owner} | Kasir: ${stats.usersByRole.staff} | Marketing: ${stats.usersByRole.marketing}\n\n` +
        `🏪 **Data Cabang / Outlet:**\n` +
        `• **Total Outlet Dikelola:** ${stats.totalTenants} cabang outlet\n` +
        `• **Status Lisensi:** ${stats.activeTenants} aktif, ${stats.trialTenants} masa trial, ${stats.expiredTenants} expired\n` +
        `• **Daftar Cabang:** ${stats.tenantsList.map((t) => `${t.outletName} (${t.city || "Kota belum diset"})`).join(", ") || "Belum ada cabang"}\n\n` +
        `💳 **Tagihan & Pendaftaran:**\n` +
        `• **Tagihan Lisensi:** ${stats.invoices.total} total invoice (${stats.invoices.pendingVerification} menunggu verifikasi, pendapatan lisensi: Rp ${stats.invoices.totalPaidRevenue.toLocaleString("id-ID")})\n` +
        `• **Pendaftar Mandiri (Signups):** ${stats.signups.total} pendaftar (${stats.signups.pending} pending verifikasi)\n` +
        `• **Tim Marketing:** ${stats.marketing.totalProfiles} anggota (${stats.marketing.activeReferralCodes} kode referral aktif)\n\n` +
        `[ACTION:NAVIGATE:tenants]`
      );
    }
  }

  // =========================================================================
  // 1. PANDUAN PENGATURAN & SETTINGS (Owner & Superadmin only)
  // =========================================================================
  if (
    !isSubscriptionQuery &&
    (lower.includes("setting") ||
      lower.includes("pengaturan") ||
      lower.includes("jam buka") ||
      lower.includes("jam operasional") ||
      lower.includes("jam kerja") ||
      lower.includes("rekening") ||
      lower.includes("qris") ||
      lower.includes("printer") ||
      lower.includes("struk") ||
      lower.includes("tambah kasir") ||
      lower.includes("tambah staf") ||
      lower.includes("coming soon") ||
      lower.includes("ganti password"))
  ) {
    if (lower.includes("jam buka") || lower.includes("jam operasional") || lower.includes("jam kerja")) {
      if (role === "superadmin") {
        return (
          `⏰ **Informasi Jam Operasional Cabang (Super Admin):**\n\n` +
          `Jam operasional masing-masing cabang diatur secara mandiri oleh Pemilik Outlet di menu Pengaturan mereka.\n` +
          `Sebagai Super Admin, Anda dapat menginspeksi atau mengelola data seluruh cabang melalui menu **Kelola Outlet**.\n\n` +
          `[ACTION:NAVIGATE:tenants]`
        );
      }
      return (
        `⏰ **Panduan Mengatur Jam Buka Outlet:**\n\n` +
        `1. Masuk ke menu **Pengaturan** di bilah navigasi kiri.\n` +
        `2. Cari bagian **Informasi Jam Operasional Outlet**.\n` +
        `3. Atur jadwal buka untuk:\n` +
        `   • Senin - Jumat (contoh: *08:00 - 17:00*)\n` +
        `   • Sabtu (contoh: *08:00 - 14:00*)\n` +
        `   • Minggu (contoh: *Tutup* atau *09:00 - 12:00*)\n` +
        `4. Klik tombol **Simpan Pengaturan** di bawah.\n\n` +
        `ℹ️ *Manfaat:* Jam operasional ini otomatis dicantumkan di struk thermal dan pesan WhatsApp yang dikirimkan ke pelanggan saat cucian siap diambil!\n\n` +
        `[ACTION:NAVIGATE:settings]`
      );
    }

    if (lower.includes("rekening") || lower.includes("qris") || lower.includes("bank")) {
      if (role === "superadmin") {
        return (
          `💳 **Panduan Rekening Penampung & QRIS Saurus Platform (Super Admin):**\n\n` +
          `1. Buka menu **Setting Platform** di sidebar kiri.\n` +
          `2. Pada bagian rekening & pembayaran pusat, atur:\n` +
          `   • **Nama Bank, Nomor Rekening, & Atas Nama** penampung biaya langganan\n` +
          `   • **Gambar QR QRIS Saurus**: unggah QR statis resmi platform untuk validasi merchant dan pembuatan **QRIS Dinamis** per tagihan\n` +
          `   • **Midtrans**: aktif otomatis bila \`MIDTRANS_SERVER_KEY\` disetel di environment server (jika kosong, otomatis fallback ke QRIS Saurus & Transfer Bank)\n` +
          `3. Klik **Simpan Pengaturan Platform**.\n\n` +
          `[ACTION:NAVIGATE:settings_platform]`
        );
      }
      return (
        `💳 **Panduan Mengatur Rekening Bank & QRIS Outlet:**\n\n` +
        `1. Buka menu **Pengaturan**.\n` +
        `2. Di bagian **Rekening Bank & Pembayaran Outlet**, isi data:\n` +
        `   • **Nama Bank**: (BCA, Mandiri, BRI, BNI, BSI, dll.)\n` +
        `   • **Nomor Rekening**: nomor rekening toko\n` +
        `   • **Atas Nama**: nama pemilik rekening\n` +
        `   • **Info / Tautan QRIS**: petunjuk pembayaran QRIS toko untuk pelanggan\n` +
        `3. Klik **Simpan Pengaturan**.\n\n` +
        `ℹ️ *Manfaat:* Data rekening ini otomatis tercantum pada nota cetak dan pesan WhatsApp tagihan pelanggan.\n\n` +
        `[ACTION:NAVIGATE:settings]`
      );
    }

    if (lower.includes("tambah kasir") || lower.includes("tambah staf") || lower.includes("staf") || lower.includes("staff") || lower.includes("premium") || lower.includes("cabang")) {
      if (role === "superadmin") {
        return (
          `👥 **Panduan Manajemen Pengguna & Staf (Super Admin):**\n\n` +
          `1. Buka menu **Kelola Pengguna** di sidebar kiri.\n` +
          `2. Klik **+ Tambah Pengguna**, pilih peran (**Super Admin**, **Owner**, **Kasir/Staf**, atau **Marketing**), lalu simpan.\n` +
          `3. Catatan: Untuk pengguna **Paket Pro** saat ini, batasan cabang adalah 1 cabang dan 0 staf mandiri (fitur Multi-Cabang & Staf mandiri Owner masuk **Paket Premium — Segera Hadir**).\n\n` +
          `[ACTION:NAVIGATE:users]`
        );
      }
      return (
        `👥 **Manajemen Staf Kasir & Multi-Cabang (Status: Paket Premium Coming Soon):**\n\n` +
        `Menu **Pengaturan** sudah menyediakan sub-tab **Manajemen Staf** dan **Manajemen Cabang**, namun fitur ini saat ini dikunci khusus **Paket Premium (Segera Hadir / Coming Soon)**.\n\n` +
        `• **Paket Pro Aktif saat ini:** mencakup **1 Cabang Outlet** dengan operasional langsung oleh akun **Owner** (kuota staf mandiri: 0).\n` +
        `• **Jika butuh bantuan operasional cabang / aktivasi paket:** silakan cek menu **Pengaturan** atau **Status Langganan**.\n\n` +
        `[ACTION:NAVIGATE:settings]`
      );
    }

    if (lower.includes("printer") || lower.includes("struk") || lower.includes("thermal")) {
      return (
        `🖨️ **Panduan Cetak Struk Kasir & Status Printer Thermal:**\n\n` +
        `1. **Cetak Struk Standar (Tersedia pada Paket Pro & Trial):**\n` +
        `   • Buka menu **Kasir** ➔ klik **Cetak Struk** pada nota pesanan.\n` +
        `   • Pilih pratinjau ukuran kertas **58mm** atau **80mm**, lalu cetak melalui dialog printer sistem operasi / browser (Ctrl+P).\n\n` +
        `2. **Printer Thermal Bluetooth Langsung (Coming Soon):**\n` +
        `   • Sub-tab **Thermal Printer** di Pengaturan termasuk fitur **Paket Premium (Segera Hadir / Coming Soon)**.\n\n` +
        `[ACTION:NAVIGATE:orders]`
      );
    }

    // Panduan setting umum
    if (role === "superadmin") {
      return (
        `⚙️ **Pusat Konfigurasi Platform (Role: Super Admin):**\n\n` +
        `1. **Setting Platform:** Rekening bank penampung pusat, QRIS Saurus resmi, kuota trial & AI harian, dan kontak CS.\n` +
        `2. **Kelola Outlet:** Manajemen cabang laundry, blokir/arsip, serta perpanjangan masa aktif oleh admin.\n` +
        `3. **Kelola Pengguna:** Kontrol hak akses Super Admin, Owner, Kasir, dan Tim Marketing.\n\n` +
        `[ACTION:NAVIGATE:settings_platform]`
      );
    }

    return (
      `⚙️ **Pusat Pengaturan Outlet (Role: Pemilik Outlet):**\n\n` +
      `Di menu **Pengaturan**, Anda dapat mengelola:\n` +
      `1. **Informasi Cabang:** Nama cabang, no. WhatsApp, alamat, kota, & **Jam Operasional**.\n` +
      `2. **Rekening Bank & QRIS:** Info pembayaran non-tunai untuk nota pelanggan.\n` +
      `3. **Master Layanan (sub-tab):** Atur daftar paket cuci kiloan/satuan, harga, & durasi SLA.\n` +
      `4. **Shift Kasir:** Aktifkan/nonaktifkan kontrol shift laci kasir.\n` +
      `5. **Fitur Paket Premium (Segera Hadir):** Manajemen Staf, Manajemen Cabang, & Thermal Printer.\n\n` +
      `ℹ️ *Catatan:* Koneksi WhatsApp Gateway dibuka lewat menu **Pengaturan WhatsApp** di sidebar kiri.\n\n` +
      `[ACTION:NAVIGATE:settings]`
    );
  }

  // =========================================================================
  // 1B. PANDUAN PENGGUNAAN AWAL / ONBOARDING PEMULA (Owner)
  // =========================================================================
  if (
    lower.includes("pemula") ||
    lower.includes("baru mulai") ||
    lower.includes("free trial") ||
    lower.includes("penggunaan awal") ||
    lower.includes("langkah awal") ||
    lower.includes("cara mulai") ||
    lower.includes("onboarding") ||
    lower.includes("baru daftar")
  ) {
    return (
      `🚀 **Panduan Memulai Laundry Cleanique (Langkah Awal untuk Pemula):**\n\n` +
      `Selamat bergabung di masa *Free Trial* Cleanique! Berikut 5 langkah praktis untuk memulai operasional outlet Anda:\n\n` +
      `1. **Lengkapi Pengaturan Outlet (Settings):**\n` +
      `   • Masuk ke menu **Pengaturan**.\n` +
      `   • Atur nama cabang, alamat, dan jam buka toko (jadwal ini otomatis tercetak di struk nota).\n` +
      `   • Masukkan rekening bank & info QRIS untuk memudahkan pelanggan bayar non-tunai.\n\n` +
      `2. **Atur Tarif & Daftar Layanan:**\n` +
      `   • Buka menu **Pengaturan** ➔ pilih sub-tab **Master Layanan**.\n` +
      `   • Sesuaikan harga paket kiloan (Cuci Kering Setrika, Cuci Kering Lipat, dll.) dan satuan (Bedcover, Jas, Sepatu).\n\n` +
      `3. **Hubungkan WhatsApp Gateway (Baileys):**\n` +
      `   • Klik **Pengaturan WhatsApp** di bilah navigasi kiri.\n` +
      `   • Pilih Mode Otomatis (Baileys) lalu pindai QR Code dari Perangkat Tertaut WhatsApp outlet (tunggu maksimal 45 detik hingga muncul QR).\n\n` +
      `4. **Buka Shift Kasir & Buat Pesanan Pertama (POS):**\n` +
      `   • Masuk ke menu **Kasir** ➔ klik **Buka Shift** (masukkan uang modal awal di laci).\n` +
      `   • Klik **+ Order Baru** untuk mencatat pelanggan pertama Anda!\n\n` +
      `5. **Pantau Keuangan & Perpanjang Langganan:**\n` +
      `   • Pantau Buku Kas, Ekspor CSV/PDF, & Kesehatan Bisnis di menu **Keuangan & Laporan**.\n` +
      `   • Kelola perpanjangan Paket Pro lewat **Status Langganan** (QRIS Dinamis atau Transfer Bank).\n\n` +
      `[ACTION:NAVIGATE:settings]`
    );
  }

  // =========================================================================
  // 2. PANDUAN WHATSAPP GATEWAY & SCAN QR (Owner & Superadmin only)
  // =========================================================================
  if (
    lower.includes("whatsapp") ||
    /\bwa\b/i.test(message) ||
    lower.includes("baileys") ||
    lower.includes("scan qr")
  ) {
    return (
      `📲 **Panduan Menghubungkan WhatsApp Outlet (Baileys Gateway):**\n\n` +
      `Laundry Cleanique menyediakan gateway WhatsApp otomatis via Baileys multi-session:\n\n` +
      `1. Klik tombol **Hubungkan WhatsApp** di bawah atau klik ikon WhatsApp di pojok kanan atas dashboard.\n` +
      `2. Pilih mode **Otomatis (Baileys)**.\n` +
      `3. Klik tombol **Scan QR Baru**.\n` +
      `4. Buka aplikasi WhatsApp di HP outlet Anda ➔ Buka **Perangkat Tertaut (Linked Devices)** ➔ **Tautkan Perangkat**.\n` +
      `5. Pindai QR Code yang tampil di layar komputer.\n` +
      `6. Setelah status berubah hijau **"Terhubung"**, outlet Anda otomatis dapat mengirim struk digital dan notifikasi cucian siap diambil!\n\n` +
      `💡 *Mode Cadangan:* Jika tidak ingin scan QR, Anda bisa memilih mode **Manual (wa.me)** untuk mengirim chat via WhatsApp Web.\n\n` +
      `[ACTION:OPEN_MODAL:whatsapp]`
    );
  }

  // =========================================================================
  // 3. PANDUAN SHIFT KASIR & UANG LACI (Staff & Owner)
  // =========================================================================
  if (lower.includes("shift") || lower.includes("buka shift") || lower.includes("tutup shift") || lower.includes("selisih kas")) {
    return (
      `💵 **Panduan Manajemen Shift Kasir & Rekonsiliasi Kas Laci:**\n\n` +
      `Fitur shift kasir mencegah terjadinya selisih uang fisik kasir:\n\n` +
      `1. **Buka Shift (Awal Giliran Kerja):**\n` +
      `   • Klik menu Buka Shift Kasir.\n` +
      `   • Masukkan nominal **Uang Modal Awal Kasir** (kembalian di laci kasir).\n` +
      `   • Klik **Buka Shift Sekarang**.\n\n` +
      `2. **Selama Shift Berjalan:**\n` +
      `   • Setiap transaksi yang dibayar tunai (Cash) otomatis dicatat ke ID shift aktif kasir yang melayani.\n\n` +
      `3. **Tutup Shift (Akhir Giliran Kerja):**\n` +
      `   • Klik **Tutup Shift Kasir**.\n` +
      `   • Hitung seluruh uang tunai fisik yang ada di laci kasir.\n` +
      `   • Masukkan angka riil fisik ke kolom **Total Uang Fisik**.\n` +
      `   • Sistem otomatis menghitung: Modal Awal + Uang Masuk Tunai vs Uang Fisik.\n` +
      `   • Jika pas, selisih = Rp 0 (Seimbang) ✅.\n\n` +
      `[ACTION:OPEN_MODAL:open_shift]`
    );
  }

  // =========================================================================
  // 4. PANDUAN ALUR KASIR POS & STATUS ORDER (Staff & Owner)
  // =========================================================================
  if (
    lower.includes("kasir") ||
    lower.includes("order") ||
    lower.includes("pesanan") ||
    lower.includes("buat nota") ||
    lower.includes("status") ||
    lower.includes("ready") ||
    lower.includes("sla")
  ) {
    return (
      `🛒 **Panduan Meja Kasir POS & Siklus Cucian:**\n\n` +
      `**A. Membuat Pesanan Baru:**\n` +
      `1. Buka menu **Kasir** di navigasi kiri.\n` +
      `2. Klik tombol **+ Order Baru**.\n` +
      `3. Pilih pelanggan atau ketik nama & nomor WhatsApp pelanggan baru langsung di form.\n` +
      `4. Pilih paket layanan (Kiloan, Satuan, Express, dll.) dan masukkan berat/qty.\n` +
      `5. Pilih status bayar: **Lunas** (Tunai/QRIS/Transfer) atau **Belum Lunas**.\n` +
      `6. Simpan ➔ Struk digital langsung terkirim via WhatsApp pelanggan!\n\n` +
      `**B. 6 Tahap Status Cucian:**\n` +
      `• 🟡 **Antrian (process)**: Cucian baru masuk & menunggu antrian mesin.\n` +
      `• 🔵 **Sedang Dicuci (washing)**: Di dalam mesin cuci.\n` +
      `• 🟣 **Kering & Setrika (drying_ironing)**: Pengeringan dan setrika uap.\n` +
      `• 🟢 **Siap Diambil (ready)**: Pakaian bersih & rapi siap diambil. *(WhatsApp otomatis terkirim ke pelanggan)*.\n` +
      `• ⚪ **Selesai Diambil (completed)**: Pakaian telah diserahkan dan lunas.\n` +
      `• 🔴 **Dibatalkan (cancelled)**: Dibatalkan jika ada kendala.\n\n` +
      `[ACTION:NAVIGATE:orders]`
    );
  }

  // =========================================================================
  // 5. PANDUAN BUKU KAS, LAPORAN & KEUANGAN (Owner & Superadmin)
  // =========================================================================
  if (
    lower.includes("buku kas") ||
    lower.includes("arus kas") ||
    lower.includes("pengeluaran") ||
    lower.includes("laba") ||
    lower.includes("laporan") ||
    lower.includes("excel") ||
    lower.includes("pdf")
  ) {
    if (role === "superadmin") {
      return (
        `💰 **Arus Kas & Rekap Langganan Platform (Super Admin):**\n\n` +
        `Menu **Arus Kas & Rekap Langganan** terdiri dari 2 sub-tab:\n` +
        `1. **Verifikasi Tagihan (Approval):** Periksa bukti transfer, **Verifikasi**, **Tolak**, **Batalkan**, **Buka 24 Jam** (tagihan perlu review), **Proses Ulang** / **Tinjau Aktivasi** (tagihan lunas tertahan), **Catat Mutasi**, dan **Jurnal Refund**.\n` +
        `2. **Buku Kas & Pengeluaran Platform:** Pantau pemasukan langganan SaaS otomatis dan catat biaya operasional platform.\n\n` +
        `[ACTION:NAVIGATE:invoices]`
      );
    }
    if (lower.includes("laporan") || lower.includes("excel") || lower.includes("pdf")) {
      return (
        `📈 **Panduan Cetak Laporan Keuangan (PDF & Excel):**\n\n` +
        `1. Masuk ke menu **Keuangan & Laporan** di sidebar kiri.\n` +
        `2. Atur rentang tanggal (Hari Ini, 7 Hari Terakhir, Bulan Ini, atau Kustom) untuk melihat omset kotor, pengeluaran toko, & laba bersih.\n` +
        `3. Gunakan tombol **Ekspor CSV (Excel)** atau **Cetak PDF Resmi**, serta cek tab **Kesehatan Bisnis**.\n\n` +
        `[ACTION:NAVIGATE:finance]`
      );
    }
    return (
      `💰 **Panduan Menu Keuangan & Laporan (Buku Kas Toko):**\n\n` +
      `Buka menu **Keuangan & Laporan** untuk memantau arus uang toko:\n` +
      `1. **Uang Masuk:** Otomatis tercatat saat pesanan cucian berstatus *Lunas*.\n` +
      `2. **Pengeluaran Toko:** Klik **Catat Pengeluaran** untuk input belanja deterjen, parfum, gas, listrik/air, atau sewa.\n` +
      `3. **Laba Bersih & Laporan:** Sistem menghitung omset dikurangi pengeluaran beserta analisis **Kesehatan Bisnis** dan ekspor CSV/PDF.\n\n` +
      `[ACTION:NAVIGATE:finance]`
    );
  }

  // =========================================================================
  // 6. PANDUAN MASTER LAYANAN (Owner & Superadmin)
  // =========================================================================
  if (lower.includes("layanan") || lower.includes("tarif") || lower.includes("harga") || lower.includes("kiloan")) {
    if (role === "superadmin") {
      return (
        `🏷️ **Informasi Layanan & Tarif Cabang (Super Admin):**\n\n` +
        `Tarif dan paket cucian diatur secara mandiri oleh masing-masing pemilik outlet di menu **Pengaturan -> Master Layanan**.\n` +
        `Sebagai Super Admin, Anda dapat menginspeksi outlet terkait pada menu **Kelola Outlet**.\n\n` +
        `[ACTION:NAVIGATE:tenants]`
      );
    }
    return (
      `🏷️ **Panduan Master Layanan & Tarif Laundry:**\n\n` +
      `1. Masuk ke menu **Pengaturan** lalu pilih sub-tab **Master Layanan** (atau klik tombol di bawah).\n` +
      `2. Atur daftar tarif per **Kg**, **Pcs**, **Meter** (Karpet), atau **Pasang** (Sepatu).\n` +
      `3. Klik **+ Tambah Layanan** untuk membuat layanan baru dengan nama, harga satuan, minimal order, dan durasi SLA jam.\n\n` +
      `[ACTION:NAVIGATE:services]`
    );
  }

  // =========================================================================
  // 7. PANDUAN DATA PELANGGAN (Semua Role)
  // =========================================================================
  if (lower.includes("pelanggan") || lower.includes("customer")) {
    return (
      `👥 **Panduan Data Pelanggan:**\n\n` +
      `1. Buka menu **Pelanggan** di sidebar kiri.\n` +
      `2. Menyimpan nama, nomor WhatsApp, alamat, serta riwayat transaksi lengkap tiap pelanggan (termasuk tombol chat WhatsApp langsung).\n\n` +
      `[ACTION:NAVIGATE:customers]`
    );
  }

  // =========================================================================
  // 8. PANDUAN LANGGANAN & PEMBAYARAN PERPANJANGAN (Owner & Superadmin)
  // =========================================================================
  if (
    lower.includes("langganan") ||
    lower.includes("paket") ||
    lower.includes("perpanjang") ||
    lower.includes("invoice") ||
    lower.includes("tagihan") ||
    lower.includes("midtrans") ||
    lower.includes("qris saurus") ||
    lower.includes("saurus") ||
    lower.includes("batalkan") ||
    lower.includes("kedaluwarsa") ||
    lower.includes("menunggu aktivasi")
  ) {
    if (role === "superadmin") {
      return (
        `💳 **Panduan Verifikasi & Tindak Lanjut Tagihan (Super Admin):**\n\n` +
        `Buka menu **Arus Kas & Rekap Langganan** (sub-tab **Verifikasi Tagihan (Approval)**):\n` +
        `1. **Menunggu Verifikasi:** Cek nominal, bukti transfer, lalu klik **Verifikasi**, **Tolak**, atau **Batalkan**.\n` +
        `2. **Perlu Review / Kedaluwarsa:** Gunakan **Buka 24 Jam** agar Owner dapat membayar ulang dengan batas waktu 24 jam.\n` +
        `3. **Lunas · Perlu Review:** Klik **Proses Ulang** atau buka modal **Tinjau Aktivasi** untuk mengonfirmasi paket (**Pro**, sementara *Premium masih Segera Hadir*) beserta catatan pemeriksaan.\n` +
        `4. **Pengecualian & Pengembalian Dana:** Tersedia modal **Catat Mutasi** (dana masuk khusus/ganda) dan modal **Jurnal Refund**.\n\n` +
        `ℹ️ *Pengaturan metode pembayaran pusat (Rekening, QRIS Saurus, Midtrans status)* tersedia di menu **Setting Platform**.\n\n` +
        `[ACTION:NAVIGATE:invoices]`
      );
    }
    return (
      `⏰ **Panduan Lengkap Perpanjangan Langganan Outlet:**\n\n` +
      `• **Paket Aktif Saat Ini:** **Paket Pro** (Rp 60.000/periode 30 hari, 1 cabang). *(Paket Premium multi-cabang/staf/thermal printer berstatus Segera Hadir / Coming Soon).* \n\n` +
      `• **Langkah Perpanjangan:**\n` +
      `1. Buka menu **Status Langganan** di sidebar kiri.\n` +
      `2. Opsional: Klik **+ Terapkan / Ganti** di kartu *Diskon & Kode Promo* jika punya kode referral.\n` +
      `3. Klik **Perpanjang Langganan** ➔ pilih durasi **1 / 3 / 6 / 12 periode** (30 / 90 / 180 / 360 hari).\n` +
      `4. Sistem membuat **1 invoice aktif** dengan **batas pembayaran 24 jam WIB**.\n\n` +
      `• **Metode Pembayaran yang Tersedia:**\n` +
      `   • **QRIS Dinamis (QRIS Saurus):** QR otomatis sesuai total tagihan ➔ scan lalu klik **Saya sudah bayar, unggah bukti**.\n` +
      `   • **Transfer Bank:** Transfer sesuai nominal ke rekening platform lalu unggah bukti (` +
      `PNG/JPG/WEBP/PDF maks. 5 MB ke penyimpanan privat).\n` +
      `   • **Pembayaran Online Midtrans:** Hanya tampil bila diaktifkan server admin; jika tidak, sistem otomatis menggunakan QRIS Dinamis & Transfer Bank.\n\n` +
      `• **Setelah Unggah Bukti & Pembatalan:**\n` +
      `   • Status menjadi **Menunggu Verifikasi** (*estimasi pemeriksaan admin: maksimal 1×24 jam* — bisa tekan **Booster WA**).\n` +
      `   • Selama dana/mutasi belum dicatat admin, Anda dapat klik **Batalkan tagihan ini** (misal jika salah unggah bukti) lalu buat tagihan baru.\n` +
      `   • Jika invoice berstatus **Lunas · Menunggu Aktivasi**, pembayaran sudah masuk & menunggu review aktivasi admin (jangan bayar ulang).\n\n` +
      `[ACTION:NAVIGATE:subscription]`
    );
  }

  // =========================================================================
  // 9. KATALOG SELURUH MENU (Role-Aware Overview)
  // =========================================================================
  if (
    lower.includes("menu apa saja") ||
    lower.includes("daftar menu") ||
    lower.includes("panduan menu") ||
    lower.includes("semua menu") ||
    lower.includes("fitur")
  ) {
    if (role === "staff") {
      return (
        `📋 **Peta Menu Meja Kerja Kasir (Role: Kasir Staff):**\n\n` +
        `Sebagai kasir, menu Sidebar Anda fokus pada operasional harian:\n` +
        `1. 📊 **Dashboard:** Antrean cucian siap diambil, ringkasan kerja, & status shift.\n` +
        `2. 🛒 **Kasir (POS):** Input pesanan baru kiloan/satuan, ubah 6 tahap status cucian, pelunasan cepat, & cetak struk browser.\n` +
        `3. 👥 **Pelanggan:** Data kontak WhatsApp pelanggan & riwayat nota.\n` +
        `4. 💵 **Shift Kasir (pojok kanan atas):** Buka Shift modal awal & Tutup Shift rekonsiliasi laci.\n\n` +
        `[ACTION:NAVIGATE:orders]`
      );
    }

    if (role === "superadmin") {
      return (
        `👑 **Peta Menu Pusat (Role: Super Admin HQ):**\n\n` +
        `Sesuai Sidebar Admin Cleanique:\n` +
        `1. 📊 **Dashboard:** Metrik platform, omset SaaS, & daftar outlet terbaru.\n` +
        `2. 🏪 **Kelola Outlet:** Manajemen cabang, status aktif/blokir, & perpanjangan admin.\n` +
        `3. 🛡️ **Kelola Pengguna:** Manajemen akun Super Admin, Owner, Kasir, & Marketing.\n` +
        `4. 💳 **Arus Kas & Rekap Langganan:** Verifikasi tagihan, Buka 24 Jam, Tinjau Aktivasi, Catat Mutasi, Jurnal Refund, & Buku Kas Platform.\n` +
        `5. 👥 **Tim Marketing:** Data profil mitra marketing & pencairan komisi.\n` +
        `6. 🏷️ **Kode Referral:** Pengaturan kupon diskon & komisi.\n` +
        `7. ⚙️ **Setting Platform:** Rekening penampung, QRIS Saurus resmi, kuota trial/AI, & status gateway.\n` +
        `8. 📜 **Data Log:** Audit aktivitas & riwayat WhatsApp sistem.\n\n` +
        `[ACTION:NAVIGATE:tenants]`
      );
    }

    if (role === "marketing") {
      return (
        `💼 **Peta Menu Tim Marketing IndoTech (Role: Marketing):**\n\n` +
        `1. 🏷️ **Dashboard Marketing:** Pantau kode referral, total komisi, pencairan saldo, & rekening bank Anda.\n` +
        `2. 🏪 **Laundry Terdaftar:** Daftar outlet yang mendaftar menggunakan kode referral Anda.\n\n` +
        `[ACTION:NAVIGATE:marketing]`
      );
    }

    // Role Tenant Owner
    return (
      `🏪 **Peta Menu Lengkap Dashboard Outlet (Role: Pemilik Outlet):**\n\n` +
      `Sesuai Sidebar Laundry POS:\n` +
      `1. 📊 **Dashboard**: Ringkasan performa hari ini, omset, cucian diproses & siap diambil.\n` +
      `2. 🛒 **Kasir**: Buat pesanan kiloan/satuan, ubah 6 status cucian, pelunasan cepat, & cetak nota browser.\n` +
      `3. 👥 **Pelanggan**: Database pelanggan & riwayat cucian.\n` +
      `4. 💰 **Keuangan & Laporan**: Buku Kas Toko, Catat Pengeluaran, Ekspor CSV/PDF, & Kesehatan Bisnis.\n` +
      `5. ⚙️ **Pengaturan**: Profil Cabang, Jam Operasional, Rekening & QRIS Outlet, sub-tab **Master Layanan**, serta bagian Paket Premium (Coming Soon).\n` +
      `6. 💳 **Status Langganan**: Sisa masa aktif, kode referral, bayar tagihan (QRIS Dinamis / Transfer Bank), & riwayat invoice.\n` +
      `7. 📲 **Pengaturan WhatsApp**: Koneksi Baileys (Scan QR) atau Mode Manual wa.me.\n\n` +
      `[ACTION:NAVIGATE:overview]`
    );
  }

  // =========================================================================
  // 9B. ANALISA KESEHATAN BISNIS & EFISIENSI DETERJEN (Owner only)
  // =========================================================================
  if (
    !isStaff &&
    (lower.includes("kesehatan") ||
      lower.includes("deterjen") ||
      lower.includes("parfum") ||
      lower.includes("gas") ||
      lower.includes("bahan") ||
      lower.includes("boros") ||
      lower.includes("sewa") ||
      lower.includes("audit") ||
      lower.includes("keuangan"))
  ) {
    if (context.businessHealth) {
      const bh = context.businessHealth;
      const matLines = bh.materials
        .map(
          (m) =>
            `• **${m.name}**: Estimasi wajar **${m.estimatedQty} ${m.unitLabel}** (Rp ${m.estimatedCost.toLocaleString("id-ID")}) | Realisasi buku kas: **Rp ${m.actualCost.toLocaleString("id-ID")}** (${m.statusText})`
        )
        .join("\n");

      const recLines = bh.recommendations.map((r) => `💡 ${r}`).join("\n");

      return (
        `🩺 **Analisa Kesehatan Bisnis & Efisiensi Bahan — ${context.outletName}**\n\n` +
        `🏆 **Skor Kesehatan Bisnis:** **${bh.healthScore} / 100** (${bh.ratingText})\n\n` +
        `📊 **Ringkasan Finansial Berjalan:**\n` +
        `• Total Cucian Kiloan (Cuci): **${bh.totalWashKg} Kg**\n` +
        `• Omset Masuk Lunas: **Rp ${bh.monthlyRevenue.toLocaleString("id-ID")}**\n` +
        `• Beban Pengeluaran Efektif: **Rp ${bh.monthlyExpense.toLocaleString("id-ID")}**\n` +
        `• Estimasi Laba Bersih: **Rp ${bh.monthlyNetProfit.toLocaleString("id-ID")}** (Margin: **${bh.netMarginPct}%**)\n` +
        `• Rasio HPP Bahan Kimia vs Omset: **${bh.chemicalRatioPct}%** (Ideal: 12-18%)\n\n` +
        `🧺 **Audit Pemakaian Bahan (Estimasi SOP vs Belanja Riil):**\n` +
        `${matLines}\n\n` +
        `🏢 **Pelacakan Sewa Ruko:**\n` +
        `${
          bh.rent.hasRent
            ? `• Sisa Masa Sewa: **${bh.rent.remainingMonths} bulan** lagi (Jatuh tempo: ${bh.rent.endDate})\n• Beban Sewa Bulanan: Rp ${bh.rent.monthlyAmortization.toLocaleString("id-ID")}/bulan (terhitung di laba bulanan)`
            : `• Belum ada pencatatan sewa ruko berjangka.`
        }\n\n` +
        `📝 **Saran & Rekomendasi AI:**\n` +
        `${recLines}\n\n` +
        `[ACTION:NAVIGATE:reports]`
      );
    }

    return (
      `🩺 **Analisa Kesehatan Bisnis Outlet:**\n\n` +
      `Sistem menghitung otomatis kesehatan bisnis Anda dari perbandingan total kg cucian, realisasi belanja bahan kimia (deterjen/parfum/gas), dan beban operasional bulanan.\n\n` +
      `Buka menu **Laporan** lalu pilih tab **Kesehatan Bisnis** untuk melihat grafik skor dan audit efisiensi bahan secara visual!\n\n` +
      `[ACTION:NAVIGATE:reports]`
    );
  }

  // =========================================================================
  // 10. RINGKASAN OMSET & OPERASIONAL TOKO HARI INI
  // =========================================================================
  if (
    lower.includes("ringkasan") ||
    lower.includes("omset") ||
    lower.includes("performa") ||
    lower.includes("hari ini")
  ) {
    if (isStaff) {
      return (
        `📊 **Ringkasan Operasional Hari Ini (${context.todayStr})**\n\n` +
        `🏪 **Outlet:** ${context.outletName}\n` +
        `🧺 **Antrian Cucian:**\n` +
        `• Sedang Diproses: **${context.processCount}** nota\n` +
        `• Siap Diambil: **${context.readyCount}** nota\n` +
        `• Selesai Hari Ini: **${context.completedCount}** nota\n\n` +
        `💡 *Tips Kasir:* Segera hubungi pelanggan yang cuciannya siap diambil via WhatsApp agar tidak menumpuk di rak!\n\n` +
        `[ACTION:NAVIGATE:orders]`
      );
    }

    return (
      `📊 **Ringkasan Operasional Hari Ini (${context.todayStr})**\n\n` +
      `🏪 **Outlet:** ${context.outletName}\n` +
      `📦 **Pesanan Masuk Hari Ini:** ${context.ordersTodayCount} pesanan\n` +
      `💰 **Omset Tunai / Lunas Hari Ini:** Rp ${context.revenueToday.toLocaleString("id-ID")}\n\n` +
      `🧺 **Status Antrian Cucian:**\n` +
      `• Sedang Diproses (Cuci/Setrika): **${context.processCount}** nota\n` +
      `• Siap Diambil Pelanggan: **${context.readyCount}** nota\n` +
      `• Selesai Hari Ini: **${context.completedCount}** nota\n` +
      `• Tagihan Belum Lunas: **${context.unpaidCount}** nota\n\n` +
      `💡 *Tips:* Hubungi pelanggan cucian siap diambil via WhatsApp agar pakaian tidak menumpuk di outlet!\n\n` +
      `[ACTION:NAVIGATE:orders]`
    );
  }

  // =========================================================================
  // 11. PANDUAN NODA CUCIAN (Semua Role)
  // =========================================================================
  if (
    lower.includes("tinta") ||
    lower.includes("minyak") ||
    lower.includes("darah") ||
    lower.includes("luntur") ||
    lower.includes("noda") ||
    lower.includes("karat")
  ) {
    if (lower.includes("tinta")) {
      return (
        `🧼 **Panduan Penanganan Noda Tinta Pulpen:**\n\n` +
        `1. **Jangan Langsung Kucek / Cuci Air Panas**, karena akan mengunci pigmen tinta ke serat kain.\n` +
        `2. Berikan tetesan alkohol 70% atau cairan hand sanitizer langsung ke bagian noda.\n` +
        `3. Tepuk-tepuk perlahan menggunakan kain mikrofiber bersih dari belakang kain agar tinta terserap keluar.\n` +
        `4. Setelah noda memudar, oleskan sedikit deterjen cair konsentrat, diamkan 10 menit.\n` +
        `5. Cuci di mesin cuci seperti biasa dengan air bersuhu normal.`
      );
    }
    if (lower.includes("darah")) {
      return (
        `🩸 **Panduan Penanganan Noda Darah:**\n\n` +
        `1. **Wajib Air Dingin:** Jangan pernah memakai air hangat/panas karena darah mengandung protein yang akan menggumpal dan melekat permanen pada suhu tinggi.\n` +
        `2. Rendam pakaian dalam larutan air dingin + 1 sendok makan garam dapur selama 15-20 menit.\n` +
        `3. Jika noda membandel, teteskan sedikit hidrogen peroksida 3% (untuk pakaian putih/warna tahan luntur).\n` +
        `4. Kucek lembut hingga pudar, lalu cuci biasa.`
      );
    }
    if (lower.includes("minyak") || lower.includes("lemak")) {
      return (
        `🍳 **Panduan Penanganan Noda Minyak & Makanan:**\n\n` +
        `1. Taburkan bedak tabur atau tepung maizena pada noda untuk menyerap kelebihan minyak selama 15 menit, lalu kibaskan.\n` +
        `2. Teteskan sabun cuci piring cair (misal Sunlight/Mama Lemon) langsung ke bekas minyak karena formula ampuh memecah ikatan lemak.\n` +
        `3. Gosok lembut dengan sikat gigi berbulu halus dari arah luar ke dalam.\n` +
        `4. Cuci dengan air hangat suam kuku.`
      );
    }
    return (
      `🧼 **Aturan Emas Treatment Noda Laundry:**\n\n` +
      `1. Kenali jenis kain (katun, sifon, wol, sintetis).\n` +
      `2. Tes cairan pembersih di bagian tersembunyi (lipatan dalam baju).\n` +
      `3. Selalu tepuk (blotting) dari sisi luar noda ke tengah agar noda tidak melebar.\n` +
      `4. Bersihkan noda sebelum pakaian masuk proses setrika/panas.`
    );
  }

  // =========================================================================
  // 12. DRAF PROMO WHATSAPP (Owner & Superadmin)
  // =========================================================================
  if (lower.includes("promo") || lower.includes("diskon") || lower.includes("broadcast")) {
    return (
      `💡 **Draf Pesan Promosi WhatsApp Pelanggan:**\n\n` +
      `*Halo Kak [Nama Pelanggan]! 👋*\n\n` +
      `Musim hujan bikin jemuran susah kering dan bau apek? Jangan khawatir! 🌧️✨\n\n` +
      `*${context.outletName}* siap bikin pakaian keluarga kembali bersih, wangi segar, dan rapi siap pakai. Nikmati promo spesial:\n\n` +
      `🎉 *Diskon 10% Cuci Komplit Kiloan*\n` +
      `⏰ Berlaku hingga akhir minggu ini!\n\n` +
      `Yuk antar cucian Kakak sekarang ke outlet kami, atau balas pesan ini untuk info layanan. Terima kasih! 🌸`
    );
  }

  // Default Guidance Response disesuaikan dengan Role
  if (isStaff) {
    return (
      `Halo! Saya **Cleanique AI Copilot** untuk Staf Kasir **${context.outletName}** 🧺✨\n\n` +
      `Saya dapat memandu Anda menguasai meja kasir:\n\n` +
      `• 🛒 **Alur Kasir (POS)**: Cara buat nota baru, pilih paket kiloan/satuan, dan pelunasan.\n` +
      `• 🧺 **Status Cucian**: 6 tahapan cucian dari diterima sampai siap diambil.\n` +
      `• 🖨️ **Struk Thermal**: Format cetak struk 58mm & 80mm.\n` +
      `• 💵 **Shift Kasir**: Cara buka shift uang modal awal & tutup shift bebas selisih.\n` +
      `• 👥 **Pelanggan**: Cek data pelanggan & info resi mandiri.\n` +
      `• 🧼 **Tips Noda Pakaian**: Solusi praktis noda tinta, darah, minyak, dll.\n\n` +
      `Silakan tanyakan seputar operasional meja kasir!`
    );
  }

  return (
    `Halo! Saya **Cleanique AI Copilot** untuk **${context.outletName}** 🧺✨\n\n` +
    `Saya dapat memandu Anda menggunakan seluruh menu sesuai sistem Cleanique terbaru:\n\n` +
    `• 🧭 **Panduan Menu**: Dashboard, Kasir, Pelanggan, **Keuangan & Laporan**, **Pengaturan**, & **Status Langganan**.\n` +
    `• ⚙️ **Pengaturan**: Jam Buka Toko, Rekening Bank & QRIS Outlet, & sub-tab **Master Layanan**.\n` +
    `• 💳 **Perpanjangan Langganan**: Paket Pro (Rp 60.000/30 hari), bayar QRIS Dinamis / Transfer Bank, batas 24 jam, & pembatalan tagihan.\n` +
    `• 📲 **Pengaturan WhatsApp**: Scan QR Baileys (timeout 45 detik & auto-reconnect) atau Mode Manual.\n` +
    `• 📊 **Ringkasan & Keuangan**: Cek omset hari ini, Buku Kas, & **Kesehatan Bisnis**.\n` +
    `• 🧼 **Tips Noda Pakaian**: Solusi noda tinta, darah, minyak, luntur, dll.\n\n` +
    `Silakan tanyakan hal apa pun seputar operasional outlet Anda!`
  );
}
