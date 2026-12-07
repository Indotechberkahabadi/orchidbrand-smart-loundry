import React, { useState, useEffect } from "react";
import {
  Store,
  Save,
  Calendar,
  User as UserIcon,
  Calculator,
  Check,
  Tag,
  CreditCard,
  CheckCheck,
  Copy,
  Printer,
  Building2,
  Crown,
  ChevronDown,
} from "lucide-react";
import { Tenant, User, AccountTier, ACCOUNT_TIERS, isFeatureAccessible } from "../../types";
import { useToast } from "../common/ToastContext";
import WhatsAppIcon from "../common/WhatsAppIcon";
import { StaffManagementSection } from "./StaffManagementSection";
import { ServicesTab } from "./ServicesTab";
import { ThermalPrinterSettingsSection } from "./ThermalPrinterSettingsSection";
import { BranchManagementSection } from "./BranchManagementSection";
import { PremiumFeatureLock } from "../common/PremiumFeatureLock";
import { PageToolbar } from "../common/PageToolbar";
import { formatOutletOpeningHours, parseOpeningHours } from "../../utils/openingHours";
import { checkUserActiveStatus } from "../../utils/subscriptionUtils";

interface SettingsTabProps {
  onSelectBranch?: (id: string) => void;
  tenant?: Tenant | null;
  currentUser?: User | null;
  currentUserRole?: string;
  tenantId?: string;
  tenants?: Tenant[];
  onUpdateTenant: (
    id: string,
    data: {
      outletName?: string;
      phone?: string;
      address?: string;
      city?: string;
      ownerName?: string;
      enableCashierShift?: string;
      bankName?: string;
      bankAccountNumber?: string;
      bankAccountName?: string;
      qrisInfo?: string;
      openingHours?: string;
      [key: string]: unknown;
    }
  ) => Promise<boolean>;
  onUpdateUser?: (id: string, userData: { name?: string; password?: string }) => Promise<boolean>;
  onOpenWhatsAppModal?: () => void;
  waStatus?: "disconnected" | "connecting" | "qrcode" | "connected";
  setActiveTab?: (tab: any) => void;
}

const settingsFieldClass =
  "min-h-10 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-500 hover:bg-white focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600";

const SubTabSkeleton: React.FC = () => (
  <div className="space-y-4 opacity-75">
    <div className="h-6 bg-zinc-200/80 rounded-lg w-48 mb-3" />
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <div className="h-20 bg-zinc-100 rounded-xl border border-zinc-200/60 p-3 space-y-2">
        <div className="h-4 bg-zinc-200 rounded w-20" />
        <div className="h-5 bg-zinc-200 rounded w-28" />
      </div>
      <div className="h-20 bg-zinc-100 rounded-xl border border-zinc-200/60 p-3 space-y-2">
        <div className="h-4 bg-zinc-200 rounded w-20" />
        <div className="h-5 bg-zinc-200 rounded w-28" />
      </div>
      <div className="h-20 bg-zinc-100 rounded-xl border border-zinc-200/60 p-3 space-y-2">
        <div className="h-4 bg-zinc-200 rounded w-20" />
        <div className="h-5 bg-zinc-200 rounded w-28" />
      </div>
    </div>
    <div className="h-48 bg-zinc-100 rounded-2xl border border-zinc-200/60" />
  </div>
);

export const SettingsTab: React.FC<SettingsTabProps> = ({
  tenant,
  currentUser,
  currentUserRole = "tenant_owner",
  tenantId,
  tenants = [],
  onUpdateTenant,
  onUpdateUser,
  onOpenWhatsAppModal,
  waStatus = "disconnected",
  setActiveTab,
  onSelectBranch,
}) => {
  const toast = useToast();
  type SettingsSubTab = "profil" | "layanan" | "staf" | "printer" | "cabang";
  const [settingsTab, setSettingsTab] = useState<SettingsSubTab>("profil");

  // Resolve active tenant safely for both Tenant Owner & Super Admin preview
  const resolvedTenant =
    tenant ||
    (tenants && tenants.find((t) => t.id === tenantId)) ||
    (tenants && tenants[0]);

  const effectiveTenantId =
    tenantId && tenantId !== "all"
      ? tenantId
      : resolvedTenant?.id || (tenants && tenants[0]?.id) || currentUser?.tenantId || "tenant-01";

  // Tier-based feature access
  const effectiveTier = (currentUser?.tier || resolvedTenant?.tier || tenant?.tier || "pro") as AccountTier;
  const premiumComingSoon = currentUser?.premiumComingSoon ?? ACCOUNT_TIERS.premium.isComingSoon;
  const isStaffLocked = !isFeatureAccessible(effectiveTier, "employee_management", premiumComingSoon);
  const isPrinterLocked = !isFeatureAccessible(effectiveTier, "thermal_printer", premiumComingSoon);
  const isBranchLocked = !isFeatureAccessible(effectiveTier, "branch_management", premiumComingSoon);
  const learnMoreSubscription = premiumComingSoon ? undefined : () => setActiveTab && setActiveTab("subscription");

  const [ownerName, setOwnerName] = useState(currentUser?.name || "");
  const [outletName, setOutletName] = useState(tenant?.outletName || resolvedTenant?.outletName || "");
  const [phone, setPhone] = useState(tenant?.phone || resolvedTenant?.phone || "");
  const [address, setAddress] = useState(tenant?.address || resolvedTenant?.address || "");
  const [savingProfile, setSavingProfile] = useState(false);

  // Cashier shift enable/disable state
  const activeTenantObj = tenant || resolvedTenant;
  const [enableShift, setEnableShift] = useState<boolean>(
    activeTenantObj?.enableCashierShift !== "false" && activeTenantObj?.enableCashierShift !== false
  );
  const [updatingShift, setUpdatingShift] = useState(false);

  // Preview WhatsApp notification states
  const [previewMessageType, setPreviewMessageType] = useState<"nota_masuk" | "siap_ambil">("nota_masuk");
  const [copiedPreview, setCopiedPreview] = useState(false);

  const displayOutletName = outletName.trim() || tenant?.outletName || currentUser?.tenantName || "Outlet Laundry";
  const displayAddress = address.trim() || tenant?.address || "-";
  const displayPhone = phone.trim() || tenant?.phone || "-";
  const openingHoursInfo = parseOpeningHours(activeTenantObj?.openingHours);
  const openingHoursSummary = formatOutletOpeningHours(activeTenantObj?.openingHours);
  const openingHoursInline = openingHoursInfo.lines.join(" | ");

  const handleCopyPreviewText = async () => {
    const textToCopy =
      previewMessageType === "nota_masuk"
        ? `Halo Kak Sarah Wijaya! 👋 Terima kasih telah mencuci di *${displayOutletName}*.\n\nPesanan cucian Anda telah kami terima dengan rincian nota digital:\n\n📄 *No. Nota:* #ORD-20260925-001\n📅 *Waktu Masuk:* 25 Sep 2026, 14:15 WIB\n🧺 *Paket:* Cuci Kering Setrika (3.5 Kg)\n💵 *Total Biaya:* Rp 28.000\n💰 *Status Bayar:* LUNAS (QRIS / Tunai)\n⏱️ *Estimasi Selesai:* Besok, 17:00 WIB\n\n⏰ *Jam Operasional:*\n${openingHoursSummary}\n\n📍 *Lokasi:* ${displayAddress}\n📞 *Telp/WA:* ${displayPhone}\n\nKami akan mengabari Anda kembali via WhatsApp begitu cucian selesai dan siap diambil. Terima kasih! 🙏`
        : `Halo Kak Sarah Wijaya! 👋\n\nKabar gembira, cucian Anda di *${displayOutletName}* sudah *SELESAI & SIAP DIAMBIL* 🧺✨\n\n📄 *No. Nota:* #ORD-20260925-001\n🧺 *Paket:* Cuci Kering Setrika (3.5 Kg) - Bersih, Wangi & Rapi\n💰 *Status:* LUNAS\n\n📍 *Alamat Ambil:* ${displayAddress}\n⏰ *Jam Operasional:* ${openingHoursInline}\n📞 *Kontak Toko:* ${displayPhone}\n\nTerima kasih telah mempercayakan pakaian Anda kepada kami! 🙏`;

    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedPreview(true);
      window.setTimeout(() => setCopiedPreview(false), 2000);
      toast.success("Teks Disalin", "Contoh format pesan notifikasi WhatsApp disalin ke clipboard.");
    } catch {
      toast.error("Teks Gagal Disalin", "Coba salin pesan secara manual dari pratinjau.");
    }
  };

  useEffect(() => {
    const t = tenant || resolvedTenant;
    if (t) {
      setOutletName(t.outletName || "");
      setPhone(t.phone || "");
      setAddress(t.address || "");
      setEnableShift(t.enableCashierShift !== "false" && t.enableCashierShift !== false);
    }
  }, [tenant, resolvedTenant]);

  useEffect(() => {
    if (currentUser?.name) {
      setOwnerName(currentUser.name);
    }
  }, [currentUser]);

  // Handle Save Profile
  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = tenant?.id || resolvedTenant?.id || effectiveTenantId;
    if (!targetId) return;
    setSavingProfile(true);
    try {
      const ok = await onUpdateTenant(targetId, {
        outletName,
        phone,
        address,
        ownerName: ownerName.trim(),
      });

      if (currentUser && ownerName.trim() && ownerName.trim() !== currentUser.name && onUpdateUser) {
        await onUpdateUser(currentUser.id, { name: ownerName.trim() });
      }

      if (ok) {
        toast.success("Profil Disimpan", "Informasi cabang dan nama pemilik berhasil diperbarui.");
      }
    } finally {
      setSavingProfile(false);
    }
  };

  // Handle Toggle Cashier Shift Feature
  const handleToggleShift = async () => {
    const targetId = tenant?.id || resolvedTenant?.id || effectiveTenantId;
    if (!targetId || updatingShift) return;
    const nextVal = !enableShift;
    setUpdatingShift(true);
    try {
      const ok = await onUpdateTenant(targetId, {
        enableCashierShift: String(nextVal),
      });
      if (ok) {
        setEnableShift(nextVal);
        if (nextVal) {
          toast.success(
            "Sistem Shift Diaktifkan",
            "Kasir kini wajib input kas awal dan rekonsiliasi laci saat tutup shift."
          );
        } else {
          toast.info(
            "Sistem Shift Dinonaktifkan",
            "Kasir dapat langsung memproses transaksi tanpa perlu buka/tutup shift laci."
          );
        }
      }
    } catch (err: any) {
      toast.error("Gagal Mengubah Pengaturan", err.message);
    } finally {
      setUpdatingShift(false);
    }
  };

  const ownerSubStatus = checkUserActiveStatus(
    currentUser ||
      ({
        id: "owner",
        name: ownerName || "Owner",
        email: "",
        role: "tenant_owner",
        tier: activeTenantObj?.tier || "free",
        subscriptionUntil: activeTenantObj?.subscriptionUntil || null,
        status: activeTenantObj?.status || "active",
      } as User)
  );
  const diffDays = ownerSubStatus.daysRemaining;
  const isExpired = ownerSubStatus.isExpired;

  return (
    <div className="mx-auto max-w-6xl space-y-3 pb-8 sm:space-y-4">
      <PageToolbar
        title="Pengaturan"
        tabs={
          <nav aria-label="Bagian pengaturan" className="grid grid-cols-5 items-center gap-0.5 sm:flex sm:flex-wrap sm:gap-1">
            {([
              { id: "profil", label: "Profil Outlet", shortLabel: "Profil", icon: Store },
              { id: "layanan", label: "Layanan", shortLabel: "Layanan", icon: Tag },
              { id: "staf", label: "Staf", shortLabel: "Staf", icon: UserIcon, premium: true },
              { id: "printer", label: "Printer & Struk", shortLabel: "Printer", icon: Printer, premium: true },
              { id: "cabang", label: "Cabang", shortLabel: "Cabang", icon: Building2, premium: true },
            ] as const).map((tab) => {
              const Icon = tab.icon;
              const isActive = settingsTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={isActive}
                  aria-label={"premium" in tab ? `${tab.label} (Premium)` : tab.label}
                  onClick={() => setSettingsTab(tab.id)}
                  className={`relative inline-flex min-h-10 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 text-[11px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 sm:min-h-9 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                    isActive ? "bg-blue-50 text-blue-800" : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                  }`}
                >
                  <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline whitespace-nowrap">{tab.label}</span>
                  {"premium" in tab && (
                    <Crown aria-hidden="true" className="absolute right-0.5 top-0.5 size-3 shrink-0 text-amber-700 sm:static" />
                  )}
                </button>
              );
            })}
          </nav>
        }
      />

      {settingsTab === "profil" && (
        <div className="grid items-start gap-3 sm:gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))]">
          <form onSubmit={handleProfileSubmit} className="min-w-0 rounded-xl border border-zinc-200 bg-white">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-b border-zinc-100 px-3.5 py-3 sm:px-4">
              <h2 className="text-sm font-bold text-zinc-900">Informasi Cabang</h2>
              {resolvedTenant?.id && (
                <span title={resolvedTenant.id} className="max-w-full truncate text-xs text-zinc-500">
                  ID: {resolvedTenant.id}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-x-3 gap-y-3 p-3.5 min-[380px]:grid-cols-2 sm:px-4">
              <label className="grid min-w-0 content-start gap-1 text-xs font-semibold text-zinc-700">
                Nama Pemilik Cabang
                <input
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  required
                  placeholder="Contoh: Budi Santoso"
                  className={settingsFieldClass}
                />
              </label>
              <label className="grid min-w-0 content-start gap-1 text-xs font-semibold text-zinc-700">
                Nomor Telepon
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  placeholder="Contoh: 081234567890"
                  className={settingsFieldClass}
                />
              </label>
              <label className="grid min-w-0 content-start gap-1 text-xs font-semibold text-zinc-700 min-[380px]:col-span-2">
                Nama Cabang
                <input
                  type="text"
                  value={outletName}
                  onChange={(e) => setOutletName(e.target.value)}
                  required
                  placeholder="Contoh: Laundry Cleanique Cabang Melati"
                  className={settingsFieldClass}
                />
              </label>
              <label className="grid min-w-0 content-start gap-1 text-xs font-semibold text-zinc-700 min-[380px]:col-span-2">
                Alamat Outlet
                <textarea
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  required
                  rows={2}
                  placeholder="Contoh: Jl. Melati Raya No. 45"
                  className={`${settingsFieldClass} resize-y`}
                />
              </label>
            </div>

            <div className="flex justify-end border-t border-zinc-100 px-3.5 py-2.5 sm:px-4">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50"
              >
                <Save aria-hidden="true" className="size-4" />
                {savingProfile ? "Menyimpan..." : "Simpan Profil Cabang"}
              </button>
            </div>
          </form>

          <div className="min-w-0 space-y-3 sm:space-y-4">
            <section className="rounded-xl border border-zinc-200 bg-white p-3.5 sm:px-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-zinc-900">
                  <Calendar aria-hidden="true" className="size-4 text-zinc-500" />
                  Status Langganan
                </h2>
                <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                  isExpired ? "bg-rose-50 text-rose-700" : diffDays <= 7 ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"
                }`}>
                  {isExpired ? "Habis" : diffDays <= 7 ? "Kritis" : "Aktif"}
                </span>
              </div>

              <dl className="mt-2.5 space-y-1.5 text-xs">
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <dt className="text-zinc-600">Berlaku hingga</dt>
                  <dd className="font-semibold tabular-nums text-zinc-900">{ownerSubStatus.formattedExpiry}</dd>
                </div>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                  <dt className="text-zinc-600">Sisa waktu</dt>
                  <dd className={`font-semibold tabular-nums ${
                    isExpired ? "text-rose-700" : diffDays <= 7 ? "text-amber-800" : "text-zinc-900"
                  }`}>
                    {isExpired ? "Sudah berakhir" : diffDays === 0 ? "Berakhir hari ini" : `${diffDays} hari lagi`}
                  </dd>
                </div>
              </dl>

              {setActiveTab ? (
                <button
                  type="button"
                  onClick={() => setActiveTab("subscription")}
                  className={`mt-3 inline-flex w-full min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                    isExpired || diffDays <= 7
                      ? "bg-blue-700 text-white hover:bg-blue-800"
                      : "border border-zinc-200 text-blue-800 hover:bg-blue-50"
                  }`}
                >
                  <CreditCard aria-hidden="true" className="size-4" />
                  Kelola & Perpanjang Langganan
                </button>
              ) : (
                <p className="mt-2.5 text-xs text-zinc-600">Hubungi Super Admin Laundry Cleanique untuk memperpanjang langganan.</p>
              )}
            </section>

            <section className="min-w-0 rounded-xl border border-zinc-200 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3.5 py-2.5 sm:px-4">
                <div className="flex min-w-0 items-center gap-2">
                  <WhatsAppIcon className="size-4 shrink-0 text-emerald-700" />
                  <div>
                    <h2 className="text-sm font-bold text-zinc-900">WhatsApp</h2>
                    <p className={`mt-0.5 text-xs ${waStatus === "connected" ? "text-emerald-700" : "text-zinc-600"}`}>
                      {waStatus === "connected" ? "Terhubung" : waStatus === "connecting" ? "Menghubungkan" : waStatus === "qrcode" ? "Menunggu pemindaian QR" : "Belum terhubung"}
                    </p>
                  </div>
                </div>
                {onOpenWhatsAppModal && (
                  <button
                    type="button"
                    onClick={onOpenWhatsAppModal}
                    className="inline-flex min-h-10 cursor-pointer items-center rounded-lg px-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700"
                  >
                    Atur WhatsApp
                  </button>
                )}
              </div>

              <details className="group border-t border-zinc-100">
                <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 sm:px-4 [&::-webkit-details-marker]:hidden">
                  Pratinjau notifikasi
                  <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-zinc-500 group-open:rotate-180" />
                </summary>
                <div className="space-y-2.5 px-3.5 pb-3.5 sm:px-4">
                  <div className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-100 p-1" role="group" aria-label="Jenis notifikasi WhatsApp">
                    {([
                      { id: "nota_masuk", label: "Nota Masuk" },
                      { id: "siap_ambil", label: "Siap Diambil" },
                    ] as const).map((message) => (
                      <button
                        key={message.id}
                        type="button"
                        onClick={() => setPreviewMessageType(message.id)}
                        aria-pressed={previewMessageType === message.id}
                        className={`min-h-9 cursor-pointer rounded-md px-2.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${
                          previewMessageType === message.id ? "bg-white text-zinc-900" : "text-zinc-600 hover:text-zinc-900"
                        }`}
                      >
                        {message.label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2 break-words rounded-lg bg-zinc-50 p-2.5 text-xs leading-relaxed text-zinc-800">
                    {previewMessageType === "nota_masuk" ? (
                      <>
                        <p>
                          Halo Kak <strong>Sarah Wijaya</strong>! 👋 Terima kasih telah mempercayakan pakaian Anda di <strong>{displayOutletName}</strong>.
                        </p>
                        <p className="text-zinc-600">
                          Pesanan cucian Anda telah kami terima dengan rincian nota digital:
                        </p>
                        <div className="space-y-1 border-y border-zinc-100 py-2 text-xs tabular-nums">
                          <div>📄 <strong>No. Nota:</strong> #ORD-20260925-001</div>
                          <div>📅 <strong>Waktu Masuk:</strong> 25 Sep 2026, 14:15 WIB</div>
                          <div>🧺 <strong>Paket:</strong> Cuci Kering Setrika (3.5 Kg)</div>
                          <div>💵 <strong>Total Biaya:</strong> Rp 28.000</div>
                          <div>💰 <strong>Status Bayar:</strong> <span className="text-emerald-700 font-bold">LUNAS (QRIS / Tunai)</span></div>
                          <div>⏱️ <strong>Estimasi Selesai:</strong> Besok, 17:00 WIB</div>
                        </div>
                        <div className="pt-1.5 border-t border-zinc-100 text-xs text-zinc-600 space-y-0.5 leading-snug">
                          <div>⏰ <strong>Jam Operasional:</strong> {openingHoursInline}</div>
                          <div>📍 <strong>Lokasi:</strong> {displayAddress}</div>
                          <div>📞 <strong>Telp/WA:</strong> {displayPhone}</div>
                        </div>
                      </>
                    ) : (
                      <>
                        <p>
                          Halo Kak <strong>Sarah Wijaya</strong>! 👋
                        </p>
                        <p className="font-semibold text-emerald-800">
                          Kabar gembira, cucian Anda di <strong>{displayOutletName}</strong> sudah SELESAI & SIAP DIAMBIL 🧺✨
                        </p>
                        <div className="space-y-1 border-y border-zinc-100 py-2 text-xs tabular-nums">
                          <div>📄 <strong>No. Nota:</strong> #ORD-20260925-001</div>
                          <div>🧺 <strong>Paket:</strong> Cuci Kering Setrika (3.5 Kg) - Bersih & Rapi</div>
                          <div>💰 <strong>Status:</strong> <span className="text-emerald-700 font-bold">LUNAS</span></div>
                        </div>
                        <div className="pt-1.5 border-t border-zinc-100 text-xs text-zinc-600 space-y-0.5 leading-snug">
                          <div>📍 <strong>Alamat Ambil:</strong> {displayAddress}</div>
                          <div>⏰ <strong>Jam Operasional:</strong> {openingHoursInline}</div>
                          <div>📞 <strong>Kontak Toko:</strong> {displayPhone}</div>
                        </div>
                      </>
                    )}

                    {/* Bubble Timestamp & Status */}
                    <div className="flex items-center justify-end gap-1 text-[11px] text-zinc-500 font-mono pt-1">
                      <span>14:20</span>
                      <CheckCheck className="w-3.5 h-3.5 text-sky-500" />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyPreviewText}
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"
                  >
                    {copiedPreview ? <Check aria-hidden="true" className="size-4 text-emerald-700" /> : <Copy aria-hidden="true" className="size-4" />}
                    <span aria-live="polite">{copiedPreview ? "Teks disalin" : "Salin format pesan"}</span>
                  </button>
                </div>
              </details>
            </section>
          </div>
        </div>
      )}

      {/* === TAB: MASTER LAYANAN === */}
      {settingsTab === "layanan" && (
        effectiveTenantId ? (
          <ServicesTab
            tenantId={effectiveTenantId}
            tenants={tenants.length > 0 ? tenants : resolvedTenant ? [resolvedTenant] : []}
            currentUserRole={currentUserRole || "tenant_owner"}
          />
        ) : (
          <SubTabSkeleton />
        )
      )}

      {/* === TAB: MANAJEMEN STAF & SHIFT KASIR === */}
      {settingsTab === "staf" && (
        effectiveTenantId ? (
          <PremiumFeatureLock
            feature="employee_management"
            isLocked={isStaffLocked}
            isComingSoon={premiumComingSoon}
            onLearnMore={learnMoreSubscription}
          >
            <div className="space-y-3">
              {/* Pengaturan Shift Kasir */}
              <div className="space-y-2.5 rounded-xl border border-zinc-200 bg-white p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-100 shadow-2xs shrink-0">
                      <Calculator className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="font-bold text-zinc-900 text-sm">Fitur Shift Kerja Kasir</h3>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            enableShift
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              : "bg-zinc-100 text-zinc-600 border border-zinc-200"
                          }`}
                        >
                          {enableShift ? "Shift Aktif" : "Shift Nonaktif"}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Kontrol kewajiban buka/tutup kas laci, modal awal kembalian, dan rekonsiliasi pergantian tugas kasir.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleToggleShift}
                    disabled={updatingShift}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-2 cursor-pointer shadow-2xs shrink-0 ${
                      enableShift
                        ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                        : "bg-emerald-600 hover:bg-emerald-700 text-white"
                    }`}
                  >
                    <span>{updatingShift ? "Menyimpan..." : enableShift ? "Nonaktifkan Shift" : "Aktifkan Shift"}</span>
                  </button>
                </div>

                <p className="border-t border-zinc-100 pt-2 text-xs leading-relaxed text-zinc-600">
                  {enableShift
                    ? "Kasir mencatat modal awal sebelum menerima order dan menghitung uang fisik saat menutup shift."
                    : "Kasir dapat memproses order tanpa membuka atau menutup shift."}
                </p>
              </div>

              {/* Komponen Manajemen Akun Staf Cabang */}
              <StaffManagementSection
                tenantId={effectiveTenantId}
                tenantName={resolvedTenant?.outletName || "Outlet"}
              />
            </div>
          </PremiumFeatureLock>
        ) : (
          <SubTabSkeleton />
        )
      )}

      {/* === TAB: PRINTER & STRUK === */}
      {settingsTab === "printer" && (
        <PremiumFeatureLock
          feature="thermal_printer"
          isLocked={isPrinterLocked}
          isComingSoon={premiumComingSoon}
          onLearnMore={learnMoreSubscription}
        >
          <ThermalPrinterSettingsSection
            outletName={displayOutletName}
            phone={displayPhone}
            address={displayAddress}
          />
        </PremiumFeatureLock>
      )}

      {/* === TAB: MANAJEMEN CABANG === */}
      {settingsTab === "cabang" && (
        <BranchManagementSection
          onSelectBranch={onSelectBranch}
          currentTenant={resolvedTenant || tenant}
          isLocked={isBranchLocked}
          isComingSoon={premiumComingSoon}
          onLearnMore={learnMoreSubscription}
        />
      )}

    </div>
  );
};
