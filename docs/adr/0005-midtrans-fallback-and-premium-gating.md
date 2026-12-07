# Fallback Midtrans Otomatis dan Penahanan Paket Premium di Main

**Status:** accepted, 25 November 2026.

## Konteks

`codex/fix-admin-cashflow` menggabungkan empat perubahan berurutan di atas `main`:
1. `feature/coming-soon`: pembukaan Paket Premium (Rp200.000/bln, promo Rp150.000/bln), multi-cabang, staf, dan cetak browser.
2. `feature/coming-soon-midtrans`: checkout dan webhook Midtrans Snap.
3. `production-v1`: hardening sesi cookie, berkas privat, retensi/arsip data, outbox WA, dan penyaringan PII AI.
4. `codex/fix-admin-cashflow`: penguncian satu Invoice Aktif per Owner, perbaikan arus kas/rekap admin, dan generator QRIS Saurus lokal.

Saat menggabungkan ke `main`, persetujuan merchant payment gateway belum tersedia dan Paket Premium dengan harga lebih tinggi belum ingin dibuka ke publik, sementara data database yang sudah ada harus tetap utuh.

## Keputusan

1. **Merge penuh ke `main` dengan gating konfigurasi (`PREMIUM_COMING_SOON`)**: tidak melakukan cherry-pick parsial yang memisahkan migrasi skema dan logika billing. Penjualan Paket Premium serta fitur multi-cabang/staf/printer dikunci kembali sebagai *Coming Soon* lewat konfigurasi aplikasi (`PREMIUM_COMING_SOON !== "false"`) dan status UI, tanpa migrasi destruktif yang mengubah baris data lama. Database lama yang masih memakai kode paket `standard`/`monthly` tetap ditangani sebagai fallback paket dasar Rp60.000.
2. **Auto-fallback Midtrans berdasarkan `MIDTRANS_SERVER_KEY`**: startup backend tidak lagi melempar error ketika `MIDTRANS_SERVER_KEY` kosong. Jika key belum diisi (atau `MIDTRANS_ENABLED=false`), Midtrans otomatis nonaktif dan checkout Owner jatuh kembali ke QRIS Saurus serta transfer bank (jika dikonfigurasi admin) dengan unggah bukti privat dan verifikasi admin. Ketika key valid diisi, tombol pembayaran online Midtrans aktif otomatis.
