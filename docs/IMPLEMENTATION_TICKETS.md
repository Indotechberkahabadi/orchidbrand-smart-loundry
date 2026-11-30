# Laundry Cleanique — Implementation Tickets

**Status:** Implementasi dua branch tersedia; validasi lingkungan live masih diperlukan
**Scope:** Rilis Coming Soon dan integrasi Midtrans untuk langganan SaaS
**Tanggal keputusan:** 12 November 2026

## Status implementasi — 13 November 2026

- CC-01 sampai CC-04: implementasi branch Coming Soon tersedia. Pengujian PostgreSQL terisolasi mencakup kuota bersamaan, pemilihan cabang, snapshot harga, dan aktivasi invoice idempotent.
- PUB-01: validasi secret production, origin HTTPS, dan header keamanan diterapkan. Audit dependency tidak lagi menemukan high/critical; advisory moderate dan penilaiannya ada di `DEPENDENCY_AUDIT.md`.
- PUB-02: image backend/frontend berhasil dibangun dan dijalankan bersama pada Docker lokal; health upstream dan frontend HTTP 200. Dump PostgreSQL berhasil dipulihkan ke database staging lokal. Backup SSH eksternal, TLS domain dan smoke test VPS masih memerlukan lingkungan deployment.
- PUB-03: workflow CI dan runbook tersedia. Build frontend dan typecheck backend lulus; 50 test terpilih lulus. Workflow remote, cetak pada printer fisik, dan latihan restore VPS belum dijalankan.
- MID-01 sampai MID-04: implementasi tersedia pada branch `feature/coming-soon-midtrans`, diturunkan dari snapshot Coming Soon `d80d8ef`. Snap redirect, percobaan pembayaran, verifikasi signature, idempotensi, rekonsiliasi, dan pemeriksaan admin tersedia.
- Pemeriksaan gabungan branch Midtrans: 57 test terpilih lulus, typecheck backend/build frontend lulus. HTTP notification pada image Docker lokal menerima signature valid, menerima ulang notifikasi dengan aman, dan menolak nominal yang diubah (403).
- Adapter gateway diuji dengan mock; belum ada kredensial merchant yang diberikan, sehingga transaksi sandbox merchant nyata dan transaksi production belum dijalankan. Gateway nonaktif secara default sampai environment dikonfigurasi.

## Keputusan dan ruang lingkup

- Paket Premium adalah langganan tingkat Owner yang berlaku untuk semua cabang milik Owner, maksimal **5 cabang termasuk cabang utama**.
- Harga normal Premium adalah **Rp200.000 per bulan**. Promo aktif memberikan potongan Rp50.000 sehingga menjadi Rp150.000 sebelum diskon referral.
- Promo dan satu kode referral yang valid **dapat ditumpuk**. Promo diterapkan terlebih dahulu; referral dihitung dari harga setelah promo.
- Printer memakai dialog cetak browser dan printer yang telah disiapkan di sistem operasi. Aplikasi tidak menjanjikan koneksi langsung Bluetooth/USB.
- Rilis awal menggunakan **satu VPS** dengan backup dan pemulihan. Ini bukan deployment HA.
- Cakupan stok bahan baku dikeluarkan. Arus kas yang sudah ada tetap dipakai.
- Midtrans hanya untuk pembayaran langganan SaaS, bukan pembayaran order laundry pelanggan.
- Harga dihitung dan diverifikasi di backend. Nilai di browser tidak menjadi sumber kebenaran transaksi.

## Branch dan milestone

```text
main
└── feature/coming-soon
    ├── CC-01 … CC-04
    └── PUB-01 … PUB-03  → validasi dan rilis awal
        └── feature/coming-soon-midtrans
            └── MID-01 … MID-04
```

Selesaikan dan validasi seluruh ticket branch pertama sebelum membuat branch Midtrans dari hasilnya. Branch Midtrans mewarisi perubahan Coming Soon; jangan mengimplementasikan ulang ticket bersama.

## Ringkasan jumlah

| Milestone | Ticket | Jumlah |
|---|---|---:|
| Coming Soon — fitur Premium | CC-01 sampai CC-04 | 4 |
| Rilis awal satu VPS | PUB-01 sampai PUB-03 | 3 |
| Midtrans langganan SaaS | MID-01 sampai MID-04 | 4 |
| **Rilis awal tanpa Midtrans** | CC + PUB | **7** |
| **Rilis setelah Midtrans** | CC + PUB + MID | **11** |

---

## Branch 1 — Coming Soon dan rilis awal

### CC-01 — Paket Premium, entitlement Owner, dan kalkulasi harga

**Prioritas:** P0 · **Depends on:** —

Tetapkan satu sumber entitlement untuk Owner dan semua cabangnya. Hentikan aturan tier yang bertentangan antara data `users`, `tenants`, registri frontend, dan `plans`. Migrasikan alur tagihan yang saat ini berjangkar ke satu tenant agar satu invoice memperpanjang langganan Owner dan mencakup seluruh cabang miliknya; pertahankan riwayat invoice lama.

**Logika harga bulanan**

```text
harga_normal       = Rp200.000
potongan_promo     = Rp50.000, jika promo aktif saat invoice dibuat
subtotal           = max(0, harga_normal - potongan_promo)
potongan_referral  = diskon referral valid yang dihitung atas subtotal
harga_akhir        = max(0, subtotal - potongan_referral)
total_invoice      = harga_akhir × jumlah_bulan
```

- Untuk referral persentase, hitung persentase atas subtotal setelah promo.
- Untuk referral nominal tetap, terapkan aturan nominal referral yang sudah berlaku saat ini per bulan, batasi agar tidak melebihi subtotal, lalu kalikan jumlah bulan.
- Batasi satu kode referral per invoice. Kode yang dimasukkan Owner mengikuti validasi referral yang ada; jangan menambahkan referral otomatis kedua.
- Promo harus memiliki status aktif dan jendela waktu yang dapat dikonfigurasi. Promo dinilai saat invoice dibuat; nilai dan rincian diskon yang tersimpan di invoice tidak berubah setelah itu.
- Seluruh nilai uang berupa Rupiah bulat; hasil akhir tidak boleh negatif.

**Kriteria penerimaan**

- Harga 1 bulan tanpa referral selama promo aktif adalah Rp150.000; di luar masa promo Rp200.000.
- Promo + referral persentase 10% menghasilkan Rp135.000 per bulan. Promo + referral nominal Rp10.000 menghasilkan Rp140.000 per bulan.
- Invoice 3 bulan saat promo aktif menyimpan harga normal Rp600.000, promo Rp150.000, referral terpisah, dan total yang dapat direkonsiliasi.
- UI menampilkan harga normal, potongan promo, potongan referral, total, dan durasi dengan rincian yang sama dengan backend.
- Backend menghitung ulang harga dari paket dan kode yang valid; nominal yang dikirim client diabaikan.
- Status langganan dan entitlement premium Owner berlaku konsisten untuk semua cabang miliknya.
- Maksimum cabang terdefinisi sebagai 5 termasuk cabang utama; aturan tier dan kuota tidak lagi berbeda antara UI dan backend.

**Catatan audit:** invoice saat ini menyimpan total potongan agregat dan `tenantId`; perlu snapshot terpisah untuk promo/referral serta cakupan Owner agar audit pembayaran tetap jelas.

### CC-02 — Manajemen multi-cabang dan konteks cabang aktif

**Prioritas:** P0 · **Depends on:** CC-01

Selesaikan pembuatan dan pengelolaan cabang untuk Owner Premium serta pemilihan cabang aktif. Pembuatan harus mematuhi kuota lima cabang dan menjaga data operasional tetap terisolasi per cabang.

**Kriteria penerimaan**

- Owner dapat melihat daftar cabang yang dimilikinya, membuat cabang sampai batas paket, mengubah profil, dan memilih cabang aktif.
- Cabang keenam ditolak backend dengan pesan batas paket yang jelas; pemeriksaan kuota tetap benar untuk dua permintaan bersamaan.
- Perpindahan cabang memperbarui konteks order, pelanggan, layanan, WhatsApp, kas, laporan, staf, dan pengaturan ke cabang terpilih.
- Owner hanya dapat mengakses cabang dengan relasi kepemilikan yang sah. Staff tetap terbatas pada cabang tempat akun staff terdaftar.
- Endpoint yang menerima `tenantId` memverifikasi hak akses pada server; manipulasi nilai dari client tidak membuka data cabang lain.
- Cabang baru memiliki konfigurasi awal yang aman dan tidak menyalin transaksi, pelanggan, atau kredensial WhatsApp cabang lain.
- Superadmin tetap dapat mengelola semua cabang melalui jalur administrasi yang sudah ada.

### CC-03 — Rilis manajemen staff sesuai entitlement Premium

**Prioritas:** P1 · **Depends on:** CC-01, CC-02

Sebagian besar CRUD staff dan shift sudah ada. Ticket ini membuka fitur sesuai paket, menerapkan kuota dari definisi plan di backend, dan memastikan pengelolaan staff bekerja dalam konteks cabang.

**Kriteria penerimaan**

- Tab staff tidak lagi menampilkan overlay Coming Soon bagi Owner dengan entitlement Premium aktif.
- Owner Premium dapat mengelola staff hanya pada cabang yang dimilikinya; UI, login, serta seluruh operasi staff konsisten dengan konteks cabang.
- Backend menolak penambahan staff yang melampaui `maxStaff` plan dan menolak perubahan hak akses lintas cabang.
- Batas staff di UI berasal dari konfigurasi plan yang sama dengan backend; nilai hardcoded yang berbeda dihapus.
- Reset password, pembekuan akun, shift kasir, dan riwayat rekonsiliasi yang sudah tersedia tetap berfungsi.
- Paket di luar Premium tidak memperoleh kemampuan staff Premium hanya dengan memanggil endpoint secara langsung.

### CC-04 — Cetak struk thermal melalui browser

**Prioritas:** P1 · **Depends on:** CC-01

Ganti klaim koneksi hardware yang disimulasikan dengan alur cetak browser standar. Browser/OS memilih printer; konfigurasi aplikasi mengatur tata letak struk.

**Kriteria penerimaan**

- Tombol cetak membuka dialog cetak browser dan mengirim layout nota yang sudah ada.
- Ukuran 58 mm dan 80 mm menghasilkan lebar serta pemenggalan konten yang benar melalui CSS print.
- Aplikasi tidak mengklaim printer terhubung ketika tidak memegang koneksi hardware; kontrol Bluetooth/USB yang tidak didukung dihapus atau diberi status yang akurat.
- Pembatalan dialog, printer tidak tersedia, dan hasil tanpa printer tetap memberi alur yang dapat dipahami pengguna.
- Nota mencetak informasi transaksi dan QR tracking dengan layout yang konsisten, tanpa elemen dashboard.
- Kriteria perangkat didokumentasikan sebagai printer yang dapat dipilih melalui dialog cetak browser/OS.

### PUB-01 — Hilangkan fallback rahasia dan validasi konfigurasi production

**Prioritas:** P0 · **Depends on:** —

Amankan konfigurasi VPS sebelum deployment: hapus nilai fallback kredensial dan JWT dari Compose production, validasi environment wajib saat startup, dan pastikan secret diberikan di luar repository.

**Kriteria penerimaan**

- Backend menolak startup production jika JWT secret atau konfigurasi database wajib kosong/lemah.
- Compose production tidak menyediakan password database atau JWT secret default yang dapat dipakai di internet.
- `.env.example` hanya berisi nama variabel dan nilai contoh yang tidak dapat dipakai sebagai kredensial.
- Log startup menunjukkan konfigurasi non-rahasia dan tidak pernah mencetak key/token/password.
- Prosedur rotasi secret dan pengaturan secret pada VPS terdokumentasi.

### PUB-02 — Operasi rilis awal pada satu VPS

**Prioritas:** P0 · **Depends on:** PUB-01

Siapkan deployment awal pada satu VPS sesuai keputusan rilis. **Satu VPS adalah single point of failure dan bukan HA**; mitigasi rilis ini berupa backup eksternal, pemantauan, dan prosedur pemulihan.

**Kriteria penerimaan**

- Deployment melalui Docker Compose production memiliki TLS melalui reverse proxy, pembatasan port, restart policy, dan health/readiness check untuk backend, frontend, serta PostgreSQL.
- Backup database dan data persisten (termasuk upload dan sesi yang memang perlu dipertahankan) dikirim ke lokasi di luar VPS dengan retensi yang ditetapkan.
- Prosedur pemulihan diuji di lingkungan non-production dan menghasilkan waktu serta langkah pemulihan yang terdokumentasi.
- Ada pemeriksaan uptime/health dan prosedur respons ketika disk, database, atau container gagal.
- Runbook mencatat bahwa satu node tidak memenuhi HA dan menjelaskan pemulihan dari kehilangan VPS.

### PUB-03 — CI, validasi staging, dan checklist publikasi

**Prioritas:** P0 · **Depends on:** CC-01 sampai CC-04, PUB-01, PUB-02

Tambahkan pemeriksaan otomatis monorepo dan jalur validasi sebelum rilis VPS. Backend sudah memiliki beberapa test; frontend dan coverage alur bisnis perlu dipetakan saat ticket dikerjakan.

**Kriteria penerimaan**

- CI menjalankan install terkunci dan build backend/frontend pada setiap pull request ke branch rilis.
- Test suite yang relevan berjalan di CI; kegagalan build/test memblokir merge.
- Staging memverifikasi signup/login, langganan Owner, 5 cabang, akses staff, kas/arus kas, cetak browser, backup, dan pemulihan.
- Checklist publikasi memiliki pemilik, urutan deployment, verifikasi pascadeploy, rollback, dan kriteria go/no-go.
- Tidak ada kredensial production di CI log, artefak publik, atau repository.

---

## Branch 2 — Midtrans untuk langganan SaaS

### MID-01 — Model transaksi dan status pembayaran Midtrans

**Prioritas:** P0 · **Depends on:** CC-01

Tambahkan pencatatan percobaan pembayaran yang menghubungkan invoice Owner dengan transaksi provider, tanpa mengubah status langganan hanya karena browser kembali dari halaman checkout.

**Kriteria penerimaan**

- Setiap percobaan memiliki `order_id` unik, invoice Owner, provider, status, nominal/currency snapshot, waktu kedaluwarsa, dan referensi transaksi provider.
- Riwayat invoice manual tetap terbaca; status manual dan status provider tidak saling menimpa tanpa aturan transisi.
- Nominal transaksi selalu sama dengan `finalAmount` invoice yang tersimpan.
- Data kunci Midtrans tidak pernah disimpan dalam record pembayaran atau dikirim ke frontend.
- Migrasi database mempertahankan data invoice lama.

### MID-02 — Pembuatan transaksi Snap dari backend

**Prioritas:** P0 · **Depends on:** MID-01

Backend membuat Snap transaction token untuk invoice yang dimiliki Owner. Browser menerima token/client key untuk checkout; Server Key hanya digunakan di backend.

**Kriteria penerimaan**

- Endpoint hanya membuat transaksi untuk invoice milik Owner yang terautentikasi dan belum lunas/kedaluwarsa.
- `order_id` unik dan `gross_amount` bersumber dari invoice yang tersimpan, bukan nilai request client.
- Server Key disimpan sebagai secret VPS; hanya Client Key yang digunakan untuk memuat Snap JS.
- Mode sandbox dan production dipisahkan dengan konfigurasi eksplisit dan aman secara default.
- Kegagalan provider tidak mengubah status invoice menjadi lunas dan dapat dicoba kembali tanpa invoice ganda yang tak terlacak.

### MID-03 — Webhook aman, idempotent, dan aktivasi langganan

**Prioritas:** P0 · **Depends on:** MID-01, MID-02

Proses notifikasi pembayaran provider sebagai sumber status transaksi; aktivasi hanya terjadi setelah pembayaran valid dan sukses.

**Kriteria penerimaan**

- Endpoint callback hanya menerima HTTPS di production, memvalidasi `signature_key` SHA-512 sesuai format resmi Midtrans, serta mencocokkan `order_id`, nominal, currency, dan invoice.
- Notifikasi duplikat aman diproses berulang kali tanpa memperpanjang masa aktif, mencatat biaya, atau komisi dua kali.
- Status pending, settlement, capture/fraud, deny, cancel, expire, refund, dan status tak dikenal dipetakan secara eksplisit; hanya status sukses yang tervalidasi mengaktifkan/perpanjang langganan.
- Callback browser `onSuccess` tidak mengaktifkan langganan.
- Status yang tidak konsisten dapat direkonsiliasi melalui Get Status API Midtrans dan ditulis ke audit log tanpa membocorkan secret.
- Langganan owner diperpanjang satu kali dan berlaku pada seluruh cabang owner sesuai CC-01.

### MID-04 — Checkout langganan dan rekonsiliasi UI

**Prioritas:** P1 · **Depends on:** MID-02, MID-03

Tambahkan pilihan pembayaran Midtrans di alur langganan yang sudah ada, tampilkan rincian harga bertumpuk, dan pulihkan status dari backend setelah pengguna menutup/meninggalkan Snap.

**Kriteria penerimaan**

- Checkout menampilkan harga normal, promo, referral, dan total yang sama dengan invoice backend.
- User dapat membuka Snap, membatalkan, kembali, dan memeriksa ulang status tanpa menganggap callback browser sebagai bukti pembayaran.
- UI membedakan belum membayar, menunggu, sukses, gagal/ditolak, kedaluwarsa, dan pembayaran manual yang menunggu verifikasi.
- Retry menghasilkan percobaan yang dapat diaudit dan tidak mengaktifkan invoice lama yang sudah digantikan.
- Alur diuji pada sandbox untuk promo saja, referral saja, promo+referral, pembayaran sukses, pending, gagal, kedaluwarsa, callback duplikat, dan callback dengan nominal tidak cocok.
- Ada langkah dashboard Midtrans untuk mendaftarkan notification URL dan mengganti kredensial sandbox dengan production saat go-live.

## Referensi teknis Midtrans

- [Snap integration guide](https://docs.midtrans.com/docs/snap-snap-integration-guide): token transaksi dibuat oleh backend; frontend memakai token dan Client Key.
- [Handling notifications](https://docs.midtrans.com/reference/handle-notifications): verifikasi signature, HTTPS, dan pemrosesan idempotent.
- [Access keys](https://docs.midtrans.com/docs/access-keys): Server Key bersifat rahasia dan digunakan untuk operasi server-side.

## Tindak lanjut catatan rapat — 27 November 2026

Backlog disetujui pada 27 November 2026. Temuan audit mengacu pada `main` di `9092e69` dan perubahan Asisten AI yang ada di working tree saat audit. Pengujian menggunakan Vite, backend Bun, PostgreSQL 16 terisolasi, dan akun demo pada loopback. Checkout memakai rekening fiktif, WhatsApp Gateway diperiksa tanpa pairing perangkat, dan AI berjalan dengan mesin pengetahuan lokal.

### Keputusan produk yang disetujui

| No. | Keputusan | Tiket |
|---|---|---|
| 1 | Pilihan langganan tetap **Kirim GoPay**, **QRIS**, dan **Transfer Bank** sesuai konfirmasi pengguna. Perbaikan checkout berfokus pada alur dan teks. | MTG-01 |
| 2 | Bukti valid yang berhasil dikaitkan ke invoice langsung masuk antrean admin. **Hubungi Admin** bersifat opsional. | MTG-02 |
| 3 | Jika fitur shift aktif, Kasir mencatat semua jenis pembayaran melalui shift miliknya sendiri yang masih terbuka. Hanya pembayaran tunai menambah saldo laci. | AND-05 |
| 4 | Kasir menyelesaikan serah terima setelah nota lunas. Owner dapat mengizinkan serah terima dengan piutang melalui persetujuan beralasan. Status **Selesai** tidak mengubah status **Belum Lunas**. | AND-05, MTG-04 |
| 5 | Kasir boleh mencatat pembayaran dan membatalkan nota yang belum dibayar. Perubahan nominal setelah bayar, pembatalan nota berbayar, dan refund memerlukan persetujuan Owner beralasan. Refund dilakukan manual, lalu dicatat saat dana benar-benar dikembalikan. Riwayat nota dan pembayaran tetap tersedia. | AND-05, MTG-04 |
| 6 | Seluruh Cabang memakai **WIB (Asia/Jakarta)** untuk tampilan dan batas periode bisnis. Waktu kejadian tetap tersimpan sebagai UTC. | AND-02 |
| 7 | Laporan ringkas menampilkan **Uang Masuk**, **Uang Keluar**, dan **Arus Kas Bersih** per Cabang dan periode. Piutang tampil terpisah. Detail transaksi dan ekspor tersedia. | MTG-04 |
| 8 | *Tools able* mencakup UI yang mudah diuji otomatis dan Asisten AI yang bisa membuka menu atau menyiapkan draf. Aksi AI yang mengubah data memerlukan konfirmasi dan izin backend. | MTG-06, MTG-07 |

### Keputusan ronde 1 — Pembayaran pesanan dan laporan

Disepakati 28 November 2026.

| No. | Keputusan | Tiket |
|---|---|---|
| 1 | Satu Nota Pesanan dibayar penuh dengan satu metode. Cicilan, DP, dan pembayaran gabungan berada di luar cakupan rilis ini. | AND-05 |
| 2 | Owner menjalankan koreksi nominal setelah bayar, pembatalan nota berbayar, refund, dan izin serah terima dengan piutang langsung dari akun Owner, dengan alasan tercatat. | AND-05 |
| 3 | Pertahankan histori pembayaran lama yang konsisten. Nota batal berstatus Lunas dan pembayaran tanpa tanggal ditandai untuk Rekonsiliasi Pembayaran Pesanan oleh Owner. | MTG-04 |
| 4 | Total Belanja Pelanggan dihitung dari pembayaran yang benar-benar diterima dikurangi refund yang benar-benar dibayarkan. Laporan arus kas mencatat tiap kejadian pada tanggal masing-masing. | MTG-04 |
| 5 | Kasir dapat melihat nama, kontak, riwayat nota, nominal per nota, dan status pembayaran. Total Belanja Pelanggan dan peringkat pelanggan tersedia untuk Owner. | AND-04, MTG-04 |

### Keputusan ronde 2 — Refund, shift, dan tarif

Disepakati 28 November 2026.

| No. | Keputusan | Tiket |
|---|---|---|
| 6 | Rilis ini mendukung Refund Penuh Pesanan. Owner mencatatnya setelah seluruh dana pembayaran dikembalikan. | AND-05, MTG-04 |
| 7 | Refund dari laci dicatat sebagai arus keluar pada shift aktif saat dana dikembalikan. Refund melalui transfer dicatat di Buku Kas Cabang. | AND-05, MTG-04 |
| 8 | Sebelum pembayaran, Kasir boleh membetulkan layanan, berat, atau jumlah. Tarif mengikuti katalog. Hanya Owner dapat mengubah tarif secara manual atau memberi diskon di luar katalog. | AND-05, AND-03 |
| 9 | Jika pembayaran hanya salah dicatat, Owner membetulkan catatan berdasarkan penerimaan aktual dan menyimpan alasan. Perubahan harga setelah dana benar-benar diterima ditangani dengan refund penuh dan nota pengganti yang terkait bila pesanan dilanjutkan. | AND-05, MTG-04 |

### Urutan implementasi dan verifikasi

| Tahap | Tiket dan hasil yang harus dibuktikan secara lokal |
|---|---|
| 1. Transaksi dan laporan | **AND-05, AND-02, MTG-04.** Terapkan izin Kasir, persetujuan Owner, atribusi shift, dan batas periode WIB. Rekonsiliasi angka Pesanan, Pelanggan, Shift, Buku Kas, Laporan, dan ekspor dengan fixture yang sama. |
| 2. Langganan | **MTG-01, MTG-02, MTG-03.** Ringkas checkout dan uji GoPay, QRIS, serta transfer bank pada versi checkout yang dipakai. Uji unggah bukti, antrean admin, dan pratinjau privat sebagai regresi. |
| 3. UI operasional | **AND-01, AND-03, AND-04.** Selesaikan tugas utama pengguna di layar 390 px. Uji loading, kegagalan simpan, percobaan ulang, dan umpan balik sesuai hasil. |
| 4. QA lintas peran | **MTG-05, MTG-06, MTG-07.** Uji skenario browser Owner, Kasir, dan Admin. Cakup aksesibilitas modal, koneksi WhatsApp lokal, batas izin aksi AI, dan regresi tiap tahap. |

### Peta aplikasi

| Area | Implementasi dan pintu masuk |
|---|---|
| Operasional Cabang | React/Vite SPA untuk dashboard, order kasir, pelanggan, tarif, shift, struk melalui browser, pelacakan nota publik, dan pengaturan outlet. `frontend/src/App.tsx` menyusun halaman menurut peran. |
| Platform | Super Admin mengelola outlet, pengguna, paket, setting platform, verifikasi tagihan, dan kas platform. Marketing memiliki halaman referral, komisi, dan pencairan. |
| API dan data | `backend/src/index.ts` memasang REST API Hono. Drizzle/PostgreSQL menyimpan data. Sesi cookie, CSRF, peran pengguna, dan konteks Cabang mengendalikan akses. Berkas bukti memakai penyimpanan lokal privat dan rute akses terautentikasi. |
| Langganan | Tagihan terkunci per Owner dengan batas pembayaran 24 jam. Bukti yang dikirim masuk antrean verifikasi. Penerimaan dana dan aktivasi memiliki status tersendiri. Pada `main`, Premium bergantung pada `PREMIUM_COMING_SOON` dan Midtrans pada konfigurasi gateway. |
| Integrasi | WhatsApp mendukung Baileys dan tautan manual. Asisten AI memakai konteks aplikasi, pembatasan peran, jalur lokal, dan adaptor cloud opsional. |

### Status hasil pemeriksaan

| Catatan rapat | Hasil | Tiket |
|---|---|---|
| Koneksi WhatsApp lama | `b3a3043` membawa reconnect khusus 515, timeout koneksi 45 detik pada sesi, dan aksi pemulihan. Tes klasifikasi disconnect lulus dan layar pengaturan terbuka di browser. Latensi penerbitan QR dan hasil setelah scan masih perlu pengukuran. | MTG-05 |
| Langkah bayar dan konfirmasi admin | Dari browser, Owner membuat tagihan, mengunggah PNG, lalu melihat **Menunggu Verifikasi**. Admin menguji aksi verifikasi dan tagihan berubah menjadi **Lunas & Aktif**. Tautan Booster muncul sebelum bukti dikirim dan menyatakan bukti sudah diunggah. | MTG-02 |
| Upload bukti dan modal | Unggah PNG dan pratinjau sebelum kirim lulus. Di layar 320 × 568, tombol kirim bisa dipakai, tetapi fokus awal tetap di luar form dan dialog unggah tidak punya peran dialog. Pratinjau admin gagal lewat Vite karena `/uploads/...` menyajikan HTML. Backend langsung menyajikan PNG dengan HTTP 200 untuk sesi admin. | MTG-03, MTG-07 |
| Pilihan pembayaran langganan | Pengguna mengonfirmasi checkout yang digunakan sudah menawarkan GoPay, QRIS, dan transfer bank. Panel aktif pada snapshot audit lokal `9092e69` belum menampilkan GoPay. Verifikasi tampilan pada checkout yang memuat ketiga pilihan. | MTG-01 |
| Laporan keuangan sederhana | Buku Kas memberi arus bersih **Rp70.000** untuk pemasukan manual Rp100.000 dan biaya Rp30.000. Laporan pada periode yang sama menampilkan pemasukan **Rp0**, biaya **Rp130.000**, dan laba **−Rp130.000**. Kode laporan juga menyaring order menurut tanggal pembuatan. | MTG-04 |
| Chat AI web app | Owner dapat bertanya dari browser 320 × 568. Jawaban lokal muncul dan aksi **Buka Keuangan & Laporan** berhasil. Panduan bayar masih mengikuti opsi checkout lama. Unit test mencakup pembatasan aksi dan posisi panel. | MTG-06 |
| UI simpel dan tools able | Navigasi AI terbukti bisa dipakai untuk satu skenario Owner. Modal dan QA lintas peran/perangkat masih memerlukan kriteria penerimaan. | MTG-07 |

### MTG-01 — Ringkas pilihan pembayaran langganan

**P1 · Perbaikan UI/UX.** Alur menggunakan pilihan GoPay, QRIS, dan transfer bank yang sudah ada pada checkout pengguna.

- Tampilkan total dan batas bayar sekali, lalu pilihan **Kirim GoPay**, **QRIS**, dan **Transfer Bank**.
- Setelah metode dipilih, tampilkan detailnya saja. GoPay dan transfer bank menampilkan tujuan, nama penerima, dan tombol salin. QRIS menampilkan kode dan aksi pindai atau unduh.
- Gunakan satu tombol utama **Unggah Bukti**. Letakkan nomor invoice dan riwayat sebagai informasi sekunder.
- Uji tiap pilihan di browser lokal pada checkout yang dipakai pengguna. Perbaikan UI memakai tujuan pembayaran, status tagihan, dan alur verifikasi yang sudah berlaku.

### MTG-02 — Langkah pembayaran dan konfirmasi admin

**P1 · Masalah teramati.** Rujukan `SubscriptionPaymentPanel.tsx`, `UploadPaymentProofModal.tsx`, dan `SubscriptionTab.tsx`.

- Setelah invoice dibuat, alur memakai tiga langkah **Pilih metode → Bayar → Unggah bukti**, dengan satu aksi utama pada tiap langkah.
- Setelah bukti berhasil dikaitkan dengan invoice, status **Menunggu Verifikasi** tampil bagi Owner dan invoice langsung masuk antrean admin. Tautan **Hubungi Admin** bersifat opsional dan memakai nomor invoice serta kontak resmi platform. Bantuan sebelum unggah memakai pesan yang sesuai status.
- Ringkas status setelah unggah menjadi **Menunggu verifikasi** dan satu baris estimasi **1×24 jam**. Gunakan label **Hubungi Admin** dan hapus pengulangan pesan serta promosi Booster. Tampilkan alasan dan aksi unggah ulang jika bukti ditolak.
- Uji tiap metode sampai tagihan tampil di antrean admin, lalu uji status terverifikasi dan ditolak. Pastikan Owner dapat menyelesaikan alur tanpa membuka chat.

### MTG-03 — Pratinjau dan ketahanan unggah bukti pembayaran

**P1 · Pratinjau lokal terverifikasi gagal.** `frontend/vite.config.ts` meneruskan `/api`, sementara URL berkas privat memakai `/uploads`. Nginx frontend sudah memiliki rute `/uploads/`. Batas request perlu diuji lewat seluruh lapisan proxy karena contoh Nginx host menetapkan `6m`, sementara `frontend/nginx.conf` belum menetapkan batas eksplisit.

- Pratinjau admin dan unduhan PDF berfungsi pada stack Vite dan stack container lokal. Berkas privat tetap membutuhkan sesi dan otorisasi yang sesuai.
- JPG, PNG, WEBP, dan PDF valid hingga 5 MB dapat dikirim lewat proxy. Format yang tidak didukung, ukuran berlebih, dan kegagalan jaringan memberi pesan yang memungkinkan pengguna melanjutkan atau mencoba lagi.
- Uji unggah dan penyimpanan bukti ke invoice sebagai dua tahap, termasuk kegagalan tahap kedua, retry, dan pemuatan ulang. Gunakan hasil browser, status invoice, dan `Content-Type` berkas sebagai bukti QA.

### MTG-04 — Rekonsiliasi dan ringkasan laporan kas Cabang

**P1 · Selisih angka terverifikasi.** `useReportData.ts` memasukkan seluruh catatan kas ke biaya dan hanya memakai order lunas sebagai pemasukan. Selesaikan perhitungan sebelum merapikan tampilan.

- Ringkasan periode menampilkan **Uang Masuk**, **Uang Keluar**, dan **Arus Kas Bersih** per Cabang. Piutang tampil terpisah dari uang yang sudah diterima.
- Pemasukan manual diperlakukan sebagai pemasukan dan pengeluaran dihitung sesuai jenisnya. Penerimaan order memakai tanggal pembayaran untuk laporan arus kas, dengan aturan eksplisit untuk histori tanpa `paidAt`.
- Buku Kas, ringkasan laporan, dan ekspor memakai definisi angka dan periode yang konsisten. Uji Rp100.000 masuk manual dan Rp30.000 keluar, pembayaran order lintas periode WIB, serta order belum dibayar dan dibatalkan.
- Detail transaksi dan ekspor dapat dibuka dari ringkasan. Cakupan laporan adalah arus kas Cabang, sesuai keputusan sebelumnya.

### MTG-05 — Verifikasi latensi pairing WhatsApp

**P2 · Perbaikan 515 tersedia.** Kaitkan tindak lanjut ke `b3a3043` dan `PROD-07`. Uji yang lulus saat audit mencakup klasifikasi disconnect di `whatsapp.test.ts`.

- Ukur waktu dari klik **Hubungkan** sampai QR muncul dan dari scan sampai **Terhubung**, dengan koneksi lokal dan nomor uji bila tersedia. Catat konfigurasi lingkungan dan kondisi jaringan.
- Dengan socket tiruan, uji alur `connecting → QR → 515 → reconnect → connected`, timeout dan pemulihan, serta sesi tetap terpakai setelah restart. Cakup fase persiapan sebelum watchdog sesi dimulai.
- Buka perbaikan kode lanjutan bila hasil uji menunjukkan jeda yang berulang atau transisi macet. Catat baseline dan target waktu untuk reproduksi tersebut.

### MTG-06 — Validasi Asisten AI dalam aplikasi

**P2 · Widget dan aksi dasar berfungsi lokal.** Tindak lanjut ditempel pada perubahan AI yang sedang dikerjakan. Aksi yang tersedia mencakup navigasi, membuka panel, menyalin promo, dan membuat layanan promo dengan konfirmasi.

- Uji pertanyaan inti untuk Owner, Kasir, Marketing, dan Super Admin. Periksa tujuan aksi, respons saat akses ditolak, dan pergeseran panel di layar sempit.
- Panduan langganan dan laporan sesuai alur yang disetujui di MTG-01, MTG-02, dan MTG-04, termasuk saat engine lokal dipakai.
- Asisten dapat membuka menu dan menyiapkan draf sesuai peran. Validasi bahwa setiap aksi yang menulis data memerlukan konfirmasi dan mengikuti izin backend. Jalur cloud, jika masuk cakupan rilis, memerlukan pengujian terpisah dengan data sintetis dan konfigurasi uji.

### MTG-07 — UI responsif, aksesibel, dan mudah diuji

**P2 · Ada celah pada modal unggah.** *Tools able* mencakup kontrol yang bisa diuji otomatis lewat browser dan aksi AI yang bisa dijalankan sesuai MTG-06.

- QA mencakup layar 320 × 568, 390 × 844, dan desktop untuk langkah bayar, unggah, pratinjau admin, verifikasi, dan riwayat. Kontrol utama terlihat atau bisa dicapai lewat scroll, termasuk dengan gambar tinggi dan pesan galat.
- Modal fungsional punya nama aksesibel, fokus masuk dan kembali ke pemicu saat tutup, navigasi keyboard terjaga, dan aksi Escape mengikuti dialog aktif. Tombol ikon punya nama dan picker bisa dipakai dari keyboard.
- Smoke test browser memakai peran dan nama kontrol yang stabil. Sediakan fixture lokal yang dapat diulang untuk alur Owner/Admin. Masukkan tes AI yang relevan ke perintah CI dan selaraskan tes lama dengan bootstrap serta sesi aplikasi sebelum menjadikan seluruh `bun test` sebagai gerbang rilis.

### Bukti uji dan batas verifikasi

- Backend typecheck dan build serta frontend build lulus. Vite memberi peringatan ukuran chunk utama.
- Tes terfokus untuk upload, lifecycle tagihan, QRIS, klasifikasi WhatsApp, API frontend, dan AI menghasilkan **75 lulus, 0 gagal**.
- `bun test` menyeluruh pada PostgreSQL terisolasi yang dimulai kosong menghasilkan **213 lulus, 96 gagal**. Keluaran mencakup suite lama yang membaca aplikasi sebelum inisialisasi (HTTP 503), serta kasus yang mengharapkan akun atau referral seed. Hasil ini mencakup kesiapan fixture yang belum seragam.
- Browser menguji akun demo Owner dan Super Admin, penyimpanan satu PNG sintetis, preview admin, aksi verifikasi, laporan dengan dua catatan kas, serta chat lokal dan satu aksi navigasi. Pemeriksaan gateway memakai unit test dan inspeksi UI. Pembayaran riil, pairing WhatsApp, provider AI cloud, proxy container, dan VPS berada di luar hasil verifikasi ini.

## Tindak lanjut catatan Andry — 27 November 2026

Tiket tambahan berdasarkan checkout yang sama dengan audit rapat. Pengujian ulang memakai akun Owner dan Kasir pada PostgreSQL terisolasi. Kasir memakai fixture Cabang Premium agar layar staf bisa diperiksa dalam kondisi yang didukung.

| Catatan Andry | Hasil pemeriksaan | Tindak lanjut |
|---|---|---|
| Perjelas login dan register | Registrasi outlet sintetis berhasil pada lebar 390 px. Login memakai email dan kata sandi. Register punya enam kolom wajib, satu alamat opsional, kupon, dan rincian paket di layar yang sama. | AND-01 |
| Jam Indonesia | Aplikasi sudah punya helper WIB. Tanggal tampilan beberapa layar dan batas filter Laporan masih mengikuti zona perangkat. Waktu 27 November pukul 00.15 WIB dibaca sebagai 26 November oleh logika berbasis zona UTC. | AND-02 |
| Efek loading | Indikator sudah ada pada login, register, simpan order, dan tombol muat ulang. Pembayaran cepat menutup modal saat metode ditekan. Simulasi respons simpan gagal membuat form order berpindah ke daftar dan hanya menyisakan toast galat. | AND-03 |
| Dashboard Kasir sederhana | Dashboard Kasir terpisah dari Owner. Masih ada beberapa kartu, pintasan menuju tabel kasir yang berulang, dan rincian pada daftar siap diambil. | AND-04 |
| Sel pembayaran terlihat bisa diklik | Tombol sudah ada. Chip **Belum Lunas** memakai gaya yang mirip label status. UI juga masih menawarkan aksi pembayaran pada order dibatalkan. | AND-03, AND-05 |
| Pop-up setelah proses selesai | Aksi **Selesai / Diambil** membuka konfirmasi. Setelah disetujui, browser menampilkan toast **Status Cucian Diperbarui** dengan nomor nota dan status **Selesai**. | AND-03 |
| Notifikasi memutus WhatsApp | Dialog **Putuskan Koneksi WhatsApp?** dan toast **WhatsApp Diputuskan** muncul dalam uji UI lokal. Status awal terhubung disimulasikan, lalu aksi putus dijalankan ke backend lokal. | Perluas MTG-05 |
| Cegah penyalahgunaan oleh Kasir | Ada pembatasan Cabang dan peran untuk hapus order serta akses Buku Kas. Perubahan pembayaran, koreksi nominal, dan penutupan shift masih perlu pembatasan per tindakan dan jejak audit. | AND-05 |
| Sinkron pelanggan dengan pesanan | Untuk pelanggan dengan Rp20.000 lunas dan nota dibatalkan Rp35.000 yang masih tercatat lunas, halaman Pelanggan dan Laporan menampilkan Rp55.000. Buku Kas menampilkan Rp20.000. | Perluas MTG-04 |
| Pembenahan laporan | Dua selisih sudah terverifikasi. Pemasukan manual ikut dihitung sebagai biaya pada audit pertama. Nota dibatalkan tetap masuk total dan aktivitas pelanggan pada audit ini. | Perluas MTG-04 |

### AND-01 — Sederhanakan alur masuk dan pendaftaran

**P2 · Perbaikan UX.** Pisahkan aksi **Masuk** dan **Daftar Outlet** secara jelas. Dahulukan kolom dan petunjuk yang diperlukan untuk menyelesaikan registrasi. Rincian paket dan referral dapat dibuka saat dibutuhkan.

- Pada lebar 390 px, pengguna bisa membedakan form masuk dan form daftar, mengetahui kolom wajib, dan kembali ke login dengan satu aksi.
- Pertahankan validasi akun dan Cabang. Sebelum mengurangi kolom wajib, cocokkan dengan kebutuhan data operasional dan aturan backend.
- Galat muncul dekat kontrol yang relevan, isian sah tetap tersedia untuk dikoreksi, tombol menunjukkan proses, dan hasil pendaftaran menjelaskan langkah berikutnya.

### AND-02 — Samakan jam tampilan dan periode laporan ke WIB

**P1 · Perbedaan tanggal direproduksi lokal.** Gunakan WIB (Asia/Jakarta) sebagai zona operasional seluruh Cabang, termasuk saat server atau perangkat memakai zona lain. Tampilkan label WIB pada momen penting dan pertahankan waktu kejadian sebagai ISO UTC di penyimpanan. Rujukan businessDate.ts, backend/src/utils/date.ts, dan useReportData.ts.

- Nota, estimasi selesai, shift, dashboard, pelanggan, laporan, ekspor, dan pesan WhatsApp menggunakan pemformatan waktu yang konsisten.
- Pilihan **Hari Ini**, rentang laporan, dan input tanggal/jam mengikuti WIB. Angka dan tanggal sama saat browser disetel ke UTC atau zona lain.
- Uji batas 23.59 dan 00.00 WIB, pergantian bulan, order dibuat dan dibayar pada hari berbeda, serta input dari perangkat dengan zona berbeda.

### AND-03 — Perjelas aksi pembayaran dan status pemrosesan order

**P1 · Form keluar saat simpan gagal terverifikasi dengan respons simulasi.** Rujukan OrderFormTab.tsx, OrdersTab.tsx, dan useLaundryData.tsx.

- Tombol sel pembayaran menyatakan tindakannya dengan label atau ikon yang jelas, misalnya **Catat Bayar** untuk nota terbuka. Status yang hanya dapat dilihat memakai label biasa. Kontrol mudah ditemukan lewat sentuhan dan keyboard.
- Pembayaran cepat, simpan, edit, dan pembatalan menampilkan status sedang diproses dan mencegah pengiriman ganda. Form ditutup setelah berhasil. Saat gagal, pertahankan isian dan tampilkan pesan yang bisa ditindaklanjuti.
- Bedakan data sedang dimuat, kosong, dan gagal. Indikator mengikuti status operasi dan mendukung reduced motion.
- Gunakan toast yang sudah ada untuk aksi sukses biasa. Pastikan isinya sesuai hasil aktual, termasuk koreksi dari Lunas ke Belum Lunas. Gunakan dialog konfirmasi untuk aksi yang memerlukan keputusan.

### AND-04 — Ringkas dashboard Kasir

**P2 · Perbaikan UX.** Dahulukan status shift, **Order Baru**, **Tabel Kasir**, dan ringkasan cucian siap diambil. Detail nota, kontak, dan riwayat transaksi bisa dibuka dari daftar atau layar detail terkait.

- Satu pintasan utama menuju tabel dan satu kontrol shift terlihat pada layar utama mobile.
- Kasir dapat membuat order baru, menemukan nota siap diambil, dan menyelesaikan serah terima melalui tampilan 390 px.
- Kasir dapat melihat nama, kontak, riwayat nota, nominal per nota, dan status pembayaran. Batasi Total Belanja Pelanggan dan peringkat pelanggan untuk Owner. Terapkan aturan visibilitas di layar dan API.

### AND-05 — Batasi perubahan finansial Kasir dan catat audit transaksi

**P1 · Tinjauan kode dan kontrol UI.** Perubahan pembayaran untuk nota yang belum selesai dan pembatalan dapat ditawarkan ke Kasir. Perubahan rincian order belum menerapkan aturan finansial yang konsisten dengan pembuatan order. Status selesai dapat menandai pembayaran sebagai lunas. Penutupan shift pada saat audit memeriksa Cabang dan status shift. Terapkan batas kewenangan Kasir pada shift miliknya sendiri. Rujukan backend/src/index.ts, OrdersTab.tsx, dan StaffOverviewTab.tsx.

- Susun matriks tindakan Kasir dan Owner untuk buat order, edit sebelum bayar, perubahan tarif atau nominal, koreksi pembayaran, pembatalan, refund jika dana sudah masuk, perubahan pelanggan, dan tutup shift.
- Kasir boleh menerima order, mencatat pembayaran, membatalkan nota yang belum dibayar, dan menjalankan shift sendiri. Satu Nota Pesanan menerima satu pembayaran penuh dengan satu metode. Jika fitur shift aktif, pembayaran Kasir harus terkait dengan shift miliknya yang terbuka. Hanya tunai yang menambah saldo laci.
- Owner menjalankan perubahan nominal setelah bayar, pembalikan pembayaran, pembatalan order berbayar, dan koreksi shift langsung dari akunnya dan mengisi alasan. Owner mencatat Refund Penuh Pesanan setelah dana benar-benar keluar. Riwayat nota dan pembayaran dapat ditelusuri.
- Serah terima oleh Kasir mensyaratkan nota lunas. Untuk serah terima dengan piutang, Owner memberi persetujuan beralasan langsung dari akunnya. Order menjadi **Selesai** dan pembayaran tetap **Belum Lunas**.
- Sebelum bayar, Kasir boleh mengubah layanan, berat, dan jumlah dengan Tarif Katalog. Owner mengendalikan tarif manual dan diskon di luar katalog. Backend memvalidasi kewenangan, memakai tarif yang diizinkan untuk menghitung ulang nominal, dan mencatat aktor, Cabang, shift, waktu, alasan, serta nilai sebelum dan sesudah koreksi.
- Uji kebijakan untuk pembayaran tanpa shift ketika shift diwajibkan, klik ulang pembayaran, dua Kasir memperbarui nota yang sama, pembayaran saat shift sedang ditutup, pembatalan sebelum dan sesudah bayar, serah terima dengan tagihan belum lunas, dan koreksi shift yang sudah ditutup.
- Kaitkan dengan MTG-04. Pembayaran yang sudah diterima tetap tercatat pada tanggal penerimaan. Kewajiban refund ditampilkan sebagai status terpisah. Arus keluar dicatat pada tanggal dana benar-benar dikembalikan. Refund dari laci mengurangi Saldo Laci Shift yang aktif saat pengembalian. Refund transfer masuk Buku Kas Cabang tanpa mengurangi laci.

### Perluasan MTG-04 — Sinkronkan pelanggan, pesanan, shift, dan laporan

Pertahankan riwayat perubahan dan pembatalan. Total Belanja Pelanggan adalah jumlah pembayaran yang diterima dikurangi refund yang sudah dibayarkan. Arus kas mengikuti tanggal penerimaan dan pengembalian masing-masing. Status **Dibatalkan** saja belum menjelaskan apakah uang sudah diterima atau dikembalikan.

- Rekonsiliasi subtotal untuk edit sebelum bayar, pembayaran lintas hari, batal sebelum bayar, batal setelah bayar, refund, dan perubahan pelanggan yang sah.
- Pertahankan pembayaran lama yang konsisten. Tandai nota batal yang masih berstatus Lunas dan pembayaran lama tanpa tanggal untuk ditinjau Owner. Tanggal penerimaan ditetapkan berdasarkan bukti transaksi.
- Samakan definisi pada jumlah order efektif, frekuensi kunjungan, total belanja pelanggan, Buku Kas, shift, Laporan, dan ekspor. Pembatalan tidak menaikkan jumlah order efektif atau peringkat pelanggan.
- Jadikan Rp20.000 lunas dan nota dibatalkan Rp35.000 yang masih tercatat lunas sebagai skenario regresi. Jika pembayaran Rp35.000 memang diterima, penerimaan tetap tercatat. Setelah refund Rp35.000 dilakukan dan dicatat, arus bersih lintas kedua kejadian menjadi Rp20.000. Jika penerimaan historis belum bisa dipastikan, tandai untuk rekonsiliasi Owner.

### Perluasan MTG-05 dan MTG-07

- **MTG-05:** Pertahankan konfirmasi sebelum putus dan toast setelah berhasil. Uji status aktual, kegagalan membersihkan sesi, dan aksi reset ketika sedang menghubungkan. Status tiruan lokal memverifikasi UI. Pairing nomor uji memverifikasi koneksi.
- **MTG-07:** Tambahkan login/register, dashboard Kasir, pembayaran cepat, penyimpanan order gagal, dan konfirmasi perubahan status ke checklist browser lokal.

### Bukti QA tambahan

- Browser lokal menyelesaikan registrasi outlet sintetis pada 390 × 844, masuk sebagai Owner dan Kasir, membuka modal pembayaran dari tabel, menyelesaikan serah terima, memeriksa toast, menguji simpan order dengan respons galat simulasi, serta memeriksa Pelanggan, Buku Kas, dan Laporan.
- WhatsApp diuji dengan status terhubung tiruan dan backend lokal untuk aksi putus. Perangkat nyata, pengiriman WhatsApp, dan VPS berada di luar hasil verifikasi.
- Uji utilitas tanggal menghasilkan **11 lulus, 0 gagal**. Uji batas hari pada proses berzona UTC menggunakan **2026-11-26T17:15:00Z**, yang masuk **27 November WIB**.


### Hasil tahap 1 di Docker lokal

- Validasi API Kasir dan Owner mencakup tarif katalog, pelunasan satu kali, shift sendiri, serah terima dengan piutang, koreksi pembayaran dengan audit, refund penuh, dan nota pengganti. Migrasi aditif dijalankan ulang pada PostgreSQL lokal.
- Browser memverifikasi buka shift, simpan pesanan, Catat Bayar, koreksi Owner, dan refund transfer. Form pesanan Kasir dan dialog refund Owner diuji pada lebar 390 px.
- Fixture browser menghasilkan Rp22.000 uang masuk, Rp22.000 uang keluar, arus kas bersih Rp0, dan Rp24.000 piutang dari nota lain. Pratinjau cetak memakai angka yang sama. Isi CSV diperiksa dari data yang dihasilkan browser.
- Hasil otomatis mencakup 55 tes lulus pada enam berkas, termasuk regresi langganan, QRIS, unggah bukti, tengah malam WIB, dan batas bulan WIB.
