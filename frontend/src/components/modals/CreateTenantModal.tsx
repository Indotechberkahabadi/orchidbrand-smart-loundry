import React, { useState } from "react";
import { X, Building2, CreditCard, Clock, Upload, Loader2, Image as ImageIcon } from "lucide-react";
import { useToast } from "../common/ToastContext";
import { ModalWrapper } from "../common/ModalWrapper";
import { uploadFile } from "../../utils/api";
import { generateSecurePassword } from "../../utils/password";

const BANK_OPTIONS = ["BCA", "Mandiri", "BRI", "BNI", "BSI", "CIMB Niaga", "Permata", "Danamon", "Mega", "BTN", "Lainnya"];

interface CreateTenantModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (tenantData: {
    outletName: string;
    phone: string;
    address: string;
    city?: string;
    ownerName: string;
    ownerEmail: string;
    password?: string;
    bankName?: string;
    bankAccountNumber?: string;
    bankAccountName?: string;
    qrisInfo?: string;
    ewalletName?: string;
    ewalletNumber?: string;
    ewalletAccountName?: string;
    openingHours?: string;
  }) => Promise<void>;
}

export const CreateTenantModal: React.FC<CreateTenantModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
}) => {
  const toast = useToast();
  const [outletName, setOutletName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [password, setPassword] = useState(() => generateSecurePassword(12));
  // Bank fields
  const [bankName, setBankName] = useState("");
  const [bankAccountNumber, setBankAccountNumber] = useState("");
  const [bankAccountName, setBankAccountName] = useState("");
  const [qrisInfo, setQrisInfo] = useState("");
  const [ewalletName, setEwalletName] = useState("DANA");
  const [ewalletNumber, setEwalletNumber] = useState("");
  const [ewalletAccountName, setEwalletAccountName] = useState("");
  // Opening hours
  const [hoursWeekdays, setHoursWeekdays] = useState("08:00 - 16:00");
  const [hoursSaturday, setHoursSaturday] = useState("08:00 - 13:00");
  const [hoursSunday, setHoursSunday] = useState("Tutup");
  const [submitting, setSubmitting] = useState(false);
  const [uploadingQris, setUploadingQris] = useState(false);

  const handleQrisUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast.error("Ukuran gambar QRIS maksimal 5 MB.");
      return;
    }

    setUploadingQris(true);
    try {
      const res = await uploadFile(file, "qris");
      if (res.success && res.data?.url) {
        setQrisInfo(res.data.url);
        toast.success("Gambar QRIS berhasil diunggah.");
      } else {
        toast.error(res.message || "Gagal mengunggah gambar QRIS.");
      }
    } catch (err: any) {
      toast.error(err.message || "Terjadi kesalahan saat mengunggah QRIS.");
    } finally {
      setUploadingQris(false);
    }
  };

  const resetForm = () => {
    setOutletName(""); setPhone(""); setAddress(""); setCity("");
    setOwnerName(""); setOwnerEmail(""); setPassword(generateSecurePassword(12));
    setBankName(""); setBankAccountNumber(""); setBankAccountName(""); setQrisInfo("");
    setEwalletName("DANA"); setEwalletNumber(""); setEwalletAccountName("");
    setHoursWeekdays("08:00 - 16:00"); setHoursSaturday("08:00 - 13:00"); setHoursSunday("Tutup");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outletName.trim() || !ownerName.trim() || !ownerEmail.trim() || !city.trim()) {
      toast.warning("Form Belum Lengkap", "Nama outlet, kota, nama pemilik, dan email wajib diisi.");
      return;
    }
    if (phone.trim().length < 6) {
      toast.warning("Nomor Telepon Tidak Valid", "Nomor telepon outlet minimal 6 digit.");
      return;
    }
    const cleanPassword = password.trim();
    if (cleanPassword.length < 10 || cleanPassword.length > 128) {
      toast.warning("Kata Sandi Tidak Valid", "Kata sandi pemilik minimal 10 karakter (maks. 128).");
      return;
    }
    try {
      setSubmitting(true);
      const openingHoursObj = {
        weekdays: hoursWeekdays.trim() || "08:00 - 16:00",
        saturday: hoursSaturday.trim() || "08:00 - 13:00",
        sunday: hoursSunday.trim() || "Tutup",
      };
      await onSubmit({
        outletName,
        phone,
        address,
        city: city.trim(),
        ownerName,
        ownerEmail,
        password: cleanPassword,
        bankName: bankName || undefined,
        bankAccountNumber: bankAccountNumber || undefined,
        bankAccountName: bankAccountName || undefined,
        qrisInfo: qrisInfo || undefined,
        ewalletName: ewalletName.trim() || undefined,
        ewalletNumber: ewalletNumber.trim() || undefined,
        ewalletAccountName: ewalletAccountName.trim() || undefined,
        openingHours: JSON.stringify(openingHoursObj),
      });
      resetForm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = "w-full text-xs sm:text-sm border border-slate-200 rounded-xl px-3 py-2 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600 outline-none font-medium transition";

  return (
    <ModalWrapper isOpen={isOpen} onClose={onClose} maxWidth="max-w-lg">
      <div className="bg-white rounded-3xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-100 text-blue-950 flex items-center justify-center border border-sky-200">
              <Building2 className="w-5 h-5 text-sky-700" />
            </div>
            <div>
              <h3 className="font-extrabold text-base sm:text-lg text-slate-950">
                Tambah Cabang
              </h3>
              <p className="text-xs text-slate-500">
                Daftarkan cabang dan akun pemilik baru.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          {/* === Informasi Cabang === */}
          <div className="space-y-3">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Informasi Cabang</p>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Nama Cabang <span className="text-sky-600">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Contoh: Laundry Cleanique - Cabang Mawar"
                value={outletName}
                onChange={(e) => setOutletName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Nomor Telepon <span className="text-sky-600">*</span>
                </label>
                <input
                  type="tel"
                  required
                  placeholder="08123456789"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">
                  Kota / Kecamatan <span className="text-sky-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Bandung Selatan"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Alamat Lengkap</label>
              <input
                type="text"
                required
                placeholder="Jl. Mawar Raya No. 10"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* === Informasi Pemilik === */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Akun Pemilik</p>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Nama Pemilik <span className="text-sky-600">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Nama Lengkap Pemilik"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Email Pemilik <span className="text-sky-600">*</span>
              </label>
              <input
                type="email"
                required
                placeholder="owner@laundry.com"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-800">
                  Kata Sandi (min. 10 karakter) <span className="text-sky-600">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setPassword(generateSecurePassword(12))}
                  className="text-[11px] font-medium text-sky-700 hover:text-sky-900 underline cursor-pointer"
                >
                  Buat Acak
                </button>
              </div>
              <input
                type="password"
                required
                minLength={10}
                maxLength={128}
                placeholder="Minimal 10 karakter"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {/* === Informasi Rekening Bank === */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <CreditCard className="w-3.5 h-3.5 text-sky-600" />
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Rekening Bank & Pembayaran</p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Nama Bank</label>
                <select
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className={inputClass}
                >
                  <option value="">Pilih Bank</option>
                  {BANK_OPTIONS.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1">Nomor Rekening</label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="1234567890"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value.replace(/\D/g, ""))}
                  className={`${inputClass} font-mono tracking-widest`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Atas Nama Rekening</label>
              <input
                type="text"
                placeholder="Nama sesuai buku tabungan"
                value={bankAccountName}
                onChange={(e) => setBankAccountName(e.target.value)}
                className={`${inputClass} uppercase`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-800">
                  Info / Gambar QRIS <span className="text-slate-400 font-normal">(opsional)</span>
                </label>
                <label className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 flex items-center gap-1 cursor-pointer">
                  {uploadingQris ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Mengunggah...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3 h-3" />
                      <span>Upload Foto QRIS</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleQrisUpload}
                    disabled={uploadingQris}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex gap-2 items-center">
                <input
                  type="text"
                  placeholder="Nomor QRIS, tautan gambar, atau upload foto QRIS"
                  value={qrisInfo}
                  onChange={(e) => setQrisInfo(e.target.value)}
                  className={inputClass}
                />
                {qrisInfo && (qrisInfo.startsWith("/uploads/") || qrisInfo.startsWith("http")) && (
                  <a
                    href={qrisInfo}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition"
                    title="Pratinjau QRIS"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </a>
                )}
              </div>
            </div>

            {/* E-Wallet Info */}
            <div className="pt-2 border-t border-slate-100">
              <label className="block text-xs font-bold text-slate-800 mb-1">
                E-Wallet Outlet <span className="text-slate-400 font-normal">(DANA / GoPay / OVO / ShopeePay)</span>
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Penyedia</label>
                  <select
                    value={ewalletName}
                    onChange={(e) => setEwalletName(e.target.value)}
                    className={inputClass}
                  >
                    <option value="DANA">DANA</option>
                    <option value="GoPay">GoPay</option>
                    <option value="OVO">OVO</option>
                    <option value="ShopeePay">ShopeePay</option>
                    <option value="LinkAja">LinkAja</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nomor Akun / HP</label>
                  <input
                    type="text"
                    placeholder="Contoh: 081234567890"
                    value={ewalletNumber}
                    onChange={(e) => setEwalletNumber(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Atas Nama (A/N)</label>
                  <input
                    type="text"
                    placeholder="Nama akun e-wallet"
                    value={ewalletAccountName}
                    onChange={(e) => setEwalletAccountName(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* === Jam Operasional === */}
          <div className="space-y-3 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-sky-600" />
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Jam Operasional</p>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Senin – Jumat</label>
                <input
                  type="text"
                  placeholder="08:00 - 16:00"
                  value={hoursWeekdays}
                  onChange={(e) => setHoursWeekdays(e.target.value)}
                  className={`${inputClass} text-center font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Sabtu</label>
                <input
                  type="text"
                  placeholder="08:00 - 13:00"
                  value={hoursSaturday}
                  onChange={(e) => setHoursSaturday(e.target.value)}
                  className={`${inputClass} text-center font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Minggu</label>
                <input
                  type="text"
                  placeholder="Tutup"
                  value={hoursSunday}
                  onChange={(e) => setHoursSunday(e.target.value)}
                  className={`${inputClass} text-center font-mono`}
                />
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2.5 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="w-1/2 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs sm:text-sm hover:bg-slate-50 transition"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-1/2 py-2.5 rounded-xl bg-blue-900 hover:bg-black text-white font-bold text-xs sm:text-sm shadow-md transition disabled:opacity-50"
            >
              {submitting ? "Mendaftarkan..." : "Daftarkan Tenant"}
            </button>
          </div>
        </form>
      </div>
    </ModalWrapper>
  );
};
