# Laundry Cleanique

Istilah produk untuk operasional outlet laundry dan langganan platform SaaS.

## Outlet dan langganan

**Owner**:
Pengguna yang memiliki bisnis laundry dan satu atau lebih Cabang. Satu Langganan Owner mencakup hingga lima Cabang.
_Avoid_: Tenant Owner Account, akun cabang

**Cabang**:
Satu outlet laundry milik Owner dengan data operasionalnya sendiri.
_Avoid_: tenant (dalam percakapan produk), gerai akun

**Paket Langganan**:
Pilihan akses platform dan kuota yang berlaku pada Owner serta seluruh Cabang miliknya.
_Avoid_: plan, tier (dalam percakapan produk)

**Kuota Staf**:
Batas maksimum jumlah akun staf/kasir aktif yang dihitung secara agregat lintas seluruh Cabang milik satu Owner.
_Avoid_: kuota staf per cabang (kecuali dibedakan eksplisit di masa depan)

**Periode Langganan**:
Satuan masa aktif 30 hari per bulan kalender langganan (tersedia pilihan 1, 3, 6, atau 12 periode), dihitung terpisah dari kolom historis konfigurasi durasi paket.
_Avoid_: durasi acak

**Langganan Owner**:
Periode akses SaaS yang dibayar oleh Owner dan dibagikan ke seluruh Cabang yang dimilikinya, paling banyak lima Cabang pada Paket Premium.
_Avoid_: langganan per cabang

**Invoice Langganan**:
Tagihan untuk Paket Langganan dan durasi tertentu, dengan nilai serta rincian diskon yang dibekukan ketika invoice dibuat.
_Avoid_: tagihan cabang

## Pesanan dan arus kas Cabang

**Nota Pesanan**:
Catatan layanan laundry untuk satu pesanan pelanggan, beserta jumlah dan nilai tagihannya.
_Avoid_: Invoice Langganan (untuk transaksi cucian)

**Tarif Katalog**:
Harga satuan, satuan ukur, minimal order, dan estimasi durasi layanan yang ditetapkan per Cabang pada tabel `services`. Aturan layanan antar Cabang dapat berbeda; peran staf wajib mengikuti Tarif Katalog dan minimal order, sedangkan Owner serta superadmin dapat melakukan penyesuaian/override.
_Avoid_: harga manual (untuk harga standar layanan)

**Uang Masuk Pesanan**:
Penerimaan kas aktual yang tercatat di buku kas dari `Pembayaran Pesanan` pada tanggal pembayaran (WIB), dikurangi `Refund Pesanan`.
_Avoid_: nilai omset akrual, nota belum bayar

**Nilai Order Masuk**:
Total nilai `Nota Pesanan` yang tidak dibatalkan pada tanggal pembuatan pesanan (termasuk yang masih menjadi `Piutang Pesanan`), terpisah dari arus kas masuk riil.
_Avoid_: uang masuk, saldo kas

**Saldo Laci Shift**:
Uang tunai yang tercatat di laci kasir pada suatu Shift Kasir setelah penerimaan dan pengeluaran tunai.
_Avoid_: saldo rekening Cabang, total penjualan semua metode

**Pembayaran Pesanan**:
Dana yang diterima Cabang untuk melunasi satu Nota Pesanan dengan satu metode pembayaran.
_Avoid_: Pembayaran Langganan, serah terima (untuk penerimaan dana)

**Piutang Pesanan**:
Nominal Nota Pesanan yang masih harus dibayar pelanggan, termasuk ketika cucian sudah diserahkan dengan persetujuan Owner.
_Avoid_: pendapatan diterima (untuk tagihan belum dibayar)

**Refund Pesanan**:
Dana Pembayaran Pesanan yang sudah dikembalikan Cabang kepada pelanggan.
_Avoid_: batal nota (untuk pengembalian dana)

**Refund Penuh Pesanan**:
Refund Pesanan sebesar seluruh dana yang diterima untuk satu Pembayaran Pesanan.
_Avoid_: refund sebagian (untuk pengembalian seluruh dana)

**Total Belanja Pelanggan**:
Jumlah Pembayaran Pesanan pelanggan yang diterima Cabang, dikurangi Refund Pesanan yang sudah dibayarkan.
_Avoid_: total nilai nota, omset pelanggan

**Rekonsiliasi Pembayaran Pesanan**:
Pemeriksaan Owner atas catatan pembayaran yang meragukan dengan bukti penerimaan dan pengembalian dana.
_Avoid_: perubahan status otomatis

## Pembayaran langganan

**Invoice Aktif**:
Invoice Langganan yang masih menunggu pembayaran atau pemeriksaan bukti. Satu Owner hanya memiliki satu Invoice Aktif pada satu waktu.
_Avoid_: invoice baru (untuk tagihan lama yang dilanjutkan)

**Invoice Kedaluwarsa**:
Invoice Langganan yang batas bayarnya telah terlewati. Dana yang tetap diterima sesudahnya ditangani melalui peninjauan admin.
_Avoid_: uang tidak valid

**Penerimaan Tidak Sesuai**:
Dana yang benar-benar diterima tetapi nominalnya berbeda dari Invoice Langganan, sehingga memerlukan peninjauan atau pengembalian dana.
_Avoid_: pembayaran hilang, saldo gagal

**Referensi Pembayaran Manual**:
Identitas transaksi pada riwayat bank atau merchant yang diperiksa admin untuk mencatat penerimaan dana.
_Avoid_: nama berkas bukti, referensi QR lokal

**Merchant Langganan**:
Akun penerima pembayaran milik platform yang dikhususkan untuk Langganan Owner. Akun ini terpisah dari penerimaan pembayaran cucian milik Cabang.
_Avoid_: QRIS cabang (untuk pembayaran langganan)

**Penerimaan Pembayaran Langganan**:
Dana yang telah diterima Merchant Langganan untuk pembayaran Invoice Langganan. Penerimaan dana tetap merupakan kejadian keuangan meskipun Aktivasi Langganan memerlukan peninjauan.
_Avoid_: aktivasi pembayaran

**Konfirmasi Pembayaran Langganan**:
Penetapan bahwa Penerimaan Pembayaran Langganan telah terbukti melalui catatan resmi penyedia pembayaran atau verifikasi admin atas penerimaan transfer manual.
_Avoid_: bukti screenshot (sebagai konfirmasi otomatis)

**Batas Pembayaran**:
Batas waktu 24 jam sejak Invoice Langganan diterbitkan bagi Owner untuk menyelesaikan pembayaran atau mengunggah bukti. Melewati Batas Pembayaran mengubah tagihan yang belum dibayar menjadi Invoice Kedaluwarsa.
_Avoid_: batas verifikasi admin

**Estimasi Pemeriksaan Admin**:
Target waktu penanganan oleh admin (1×24 jam) setelah Owner mengunggah bukti pembayaran. Melewati estimasi ini tidak otomatis membatalkan Invoice Langganan atau menghapus bukti yang telah dikirim.
_Avoid_: kedaluwarsa otomatis bukti

**Pencatatan Mutasi Khusus**:
Pencatatan penerimaan dana oleh admin berdasarkan mutasi bank atau merchant untuk kasus pengecualian (seperti dana masuk pada Invoice Kedaluwarsa, tagihan dibatalkan, selisih nominal, atau pembayaran ganda), terpisah dari verifikasi rutin bukti transfer yang menunggu persetujuan.
_Avoid_: verifikasi rutin (untuk mutasi pengecualian)

**Aktivasi Langganan**:
Pemberian periode akses Paket Langganan kepada Owner dan Cabang yang tercakup setelah pembayaran dikonfirmasi dan ketentuan langganan terpenuhi.
_Avoid_: settlement (untuk pemberian akses)

**Pencairan Dana Merchant**:
Pemindahan saldo penerimaan Merchant Langganan ke rekening atau tujuan pencairan yang disepakati dengan penyedia pembayaran.
_Avoid_: pembayaran invoice, payout komisi marketing

## Harga

**Harga Normal Premium**:
Harga daftar Premium sebesar Rp200.000 per bulan sebelum potongan.
_Avoid_: harga asli (tanpa konteks)

**Promo Langganan**:
Potongan sementara Rp50.000 per bulan dari Harga Normal Premium. Promo diterapkan sebelum diskon referral dan dapat ditumpuk dengan satu diskon referral yang valid.
_Avoid_: diskon paket (jika merujuk ke promo ini)

**Kode Referral**:
Kode yang memberikan diskon referral yang memenuhi aturan kelayakan. Jika Promo Langganan dan kode referral berlaku, diskon referral dihitung atas harga setelah promo.
_Avoid_: kupon referral (dalam dokumentasi fitur)

## Asisten AI

**Asisten AI Cleanique**:
Panel percakapan mengambang non-pemblokir di dalam aplikasi yang memandu operasional outlet dan langganan sesuai peran pengguna tanpa menutupi layar kerja.
_Avoid_: modal chat, slideover AI, chatbot popup

**Maskot Asisten**:
Pemicu interaktif bergaya tetesan air Cleanique yang menempel di tepi layar dan dapat mengintip atau muncul penuh untuk membuka Asisten AI Cleanique.
_Avoid_: tombol bot, tab samping, ikon chatbot generic
