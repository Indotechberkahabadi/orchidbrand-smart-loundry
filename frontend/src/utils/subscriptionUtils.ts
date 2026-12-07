import { User } from "../types";
import { addBusinessDays, businessDateKey, WIB_TIME_ZONE } from "./businessDate";

export interface UserActiveStatus {
  isActive: boolean;
  isExpired: boolean;
  isInactiveStatus: boolean;
  daysRemaining: number;
  formattedExpiry: string;
  statusBadge: {
    label: string;
    className: string;
    dotColor: string;
    description: string;
  };
}

/**
 * Memeriksa apakah akun pengguna aktif atau kedaluwarsa/nonaktif
 */
export function checkUserActiveStatus(user: User | null | undefined): UserActiveStatus {
  if (!user) {
    return {
      isActive: false,
      isExpired: false,
      isInactiveStatus: true,
      daysRemaining: 0,
      formattedExpiry: "-",
      statusBadge: {
        label: "Belum Login",
        className: "bg-zinc-100 text-zinc-600 border-zinc-200",
        dotColor: "bg-zinc-400",
        description: "Silakan login terlebih dahulu",
      },
    };
  }

  // Super Admin selalu aktif dan permanen
  if (user.role === "superadmin") {
    return {
      isActive: true,
      isExpired: false,
      isInactiveStatus: false,
      daysRemaining: 99999,
      formattedExpiry: "Permanen",
      statusBadge: {
        label: "Permanen",
        className: "bg-blue-900 text-white border-blue-900",
        dotColor: "bg-sky-400",
        description: "Akses Super Admin selalu aktif tanpa batasan waktu",
      },
    };
  }

  // Tim Marketing IndoTech (tidak memerlukan subscription outlet, status ditentukan oleh user.status)
  if (user.role === "marketing") {
    const isInactive = user.status === "inactive";
    return {
      isActive: !isInactive,
      isExpired: false,
      isInactiveStatus: isInactive,
      daysRemaining: 99999,
      formattedExpiry: "Tim Internal",
      statusBadge: {
        label: isInactive ? "Nonaktif" : "Aktif",
        className: isInactive
          ? "bg-rose-50 text-rose-800 border-rose-200"
          : "bg-indigo-50 text-indigo-800 border-indigo-200",
        dotColor: isInactive ? "bg-rose-500" : "bg-indigo-500",
        description: isInactive
          ? "Akun tim marketing dinonaktifkan"
          : "Akun Tim Marketing IndoTech aktif",
      },
    };
  }

  // Pegawai / Staff Kasir Outlet (mengikuti status akun + masa aktif Owner/cabang)
  if (user.role === "staff") {
    const isInactive = user.status === "inactive";
    const staffExpired = user.isExpired === true;
    let staffDays = 99999;
    let staffExpiry = "Pegawai Outlet";
    if (user.subscriptionUntil) {
      const expKey = businessDateKey(user.subscriptionUntil);
      const todayKey = businessDateKey(new Date());
      if (expKey && /^\d{4}-\d{2}-\d{2}$/.test(expKey)) {
        staffDays = Math.round((Date.parse(`${expKey}T00:00:00Z`) - Date.parse(`${todayKey}T00:00:00Z`)) / 86400000);
        staffExpiry = new Intl.DateTimeFormat("id-ID", { timeZone: WIB_TIME_ZONE, day: "numeric", month: "long", year: "numeric" }).format(new Date(`${expKey}T00:00:00+07:00`));
      }
    }
    const staffActive = !isInactive && !staffExpired;
    return {
      isActive: staffActive,
      isExpired: staffExpired,
      isInactiveStatus: isInactive,
      daysRemaining: staffDays,
      formattedExpiry: staffExpiry,
      statusBadge: {
        label: isInactive ? "Nonaktif" : staffExpired ? "Kedaluwarsa" : "Aktif",
        className: isInactive || staffExpired
          ? "bg-rose-50 text-rose-800 border-rose-200"
          : "bg-emerald-50 text-emerald-800 border-emerald-200",
        dotColor: isInactive || staffExpired ? "bg-rose-500" : "bg-emerald-500",
        description: isInactive
          ? "Akun kasir/staf dinonaktifkan oleh owner"
          : staffExpired
            ? "Langganan Owner berakhir; hubungi Owner untuk perpanjangan"
            : "Akun operasional staf kasir aktif",
      },
    };
  }

  const isInactiveStatus = user.status === "inactive";
  let isExpired = user.isExpired === true || user.tier === "free";
  let daysRemaining = 0;
  let formattedExpiry = user.tier === "free" ? "Akun Free (Belum Berlangganan)" : "Tidak Ditentukan";

  if (user.subscriptionUntil) {
    const expKey = businessDateKey(user.subscriptionUntil);
    const todayKey = businessDateKey(new Date());
    if (expKey && /^\d{4}-\d{2}-\d{2}$/.test(expKey)) {
      const diffMs = Date.parse(`${expKey}T00:00:00Z`) - Date.parse(`${todayKey}T00:00:00Z`);
      daysRemaining = Math.round(diffMs / 86400000);
      if (daysRemaining < 0) {
        isExpired = true;
      }

      formattedExpiry = new Intl.DateTimeFormat("id-ID", {
        timeZone: WIB_TIME_ZONE,
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(`${expKey}T00:00:00+07:00`));
    }
  } else {
    // Tanpa masa aktif langganan -> terhitung free / belum aktif
    isExpired = true;
  }

  // Pengguna aktif jika tidak berstatus nonaktif DAN masa aktif belum expired
  const isActive = !isInactiveStatus && !isExpired;

  let badge = {
    label: "Aktif",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dotColor: "bg-emerald-500",
    description: `Masa aktif berlaku hingga ${formattedExpiry}`,
  };

  if (isInactiveStatus) {
    badge = {
      label: "Nonaktif",
      className: "bg-rose-50 text-rose-800 border-rose-200",
      dotColor: "bg-rose-500",
      description: "Akun dinonaktifkan oleh Administrator",
    };
  } else if (user.tier === "free") {
    badge = {
      label: "Free User",
      className: "bg-zinc-100 text-zinc-700 border-zinc-200",
      dotColor: "bg-zinc-500",
      description: "Akun Free. Silakan aktifkan langganan Pro atau Premium.",
    };
  } else if (isExpired) {
    badge = {
      label: "Kedaluwarsa",
      className: "bg-rose-50 text-rose-700 border-rose-300",
      dotColor: "bg-rose-600",
      description: `Masa aktif telah berakhir pada ${formattedExpiry}`,
    };
  } else if (daysRemaining <= 7) {
    badge = {
      label: `Sisa ${daysRemaining} Hari`,
      className: "bg-amber-50 text-amber-800 border-amber-300",
      dotColor: "bg-amber-500",
      description: `Masa aktif segera berakhir dalam ${daysRemaining} hari`,
    };
  } else {
    badge = {
      label: "Aktif",
      className: "bg-emerald-50 text-emerald-800 border-emerald-200",
      dotColor: "bg-emerald-500",
      description: `Aktif ${daysRemaining} hari ke depan hingga ${formattedExpiry}`,
    };
  }

  return {
    isActive,
    isExpired,
    isInactiveStatus,
    daysRemaining,
    formattedExpiry,
    statusBadge: badge,
  };
}

/**
 * Menghitung preview tanggal perpanjangan masa aktif
 */
export function calculateExtendedDate(
  currentSubscriptionUntil: string | null | undefined,
  daysToAdd: number
): {
  newDateStr: string;
  isFromCurrent: boolean;
  formattedNewDate: string;
} {
  const days = Number(daysToAdd) || 0;
  const todayKey = businessDateKey(new Date());
  const currentKey = currentSubscriptionUntil ? businessDateKey(currentSubscriptionUntil) : "";
  const isFromCurrent = Boolean(currentKey && /^\d{4}-\d{2}-\d{2}$/.test(currentKey) && currentKey >= todayKey);
  const newDateStr = addBusinessDays(isFromCurrent ? currentKey : todayKey, days);

  const formattedNewDate = new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIME_ZONE,
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(`${newDateStr}T00:00:00+07:00`));

  return {
    newDateStr,
    isFromCurrent,
    formattedNewDate,
  };
}

/**
 * Nomor kontak WhatsApp Admin Pusat Laundry Cleanique
 */
export const DEFAULT_ADMIN_PHONE = "081234567890";

/**
 * Menghasilkan link WhatsApp langsung ke Admin untuk permohonan perpanjangan akun
 */
export function getAdminWhatsAppUrl(
  user: {
    name?: string;
    email?: string;
    tenantName?: string | null;
    subscriptionUntil?: string | null;
  },
  adminPhone: string = DEFAULT_ADMIN_PHONE
): string {
  const cleanPhone = adminPhone.replace(/[^0-9]/g, "").replace(/^0/, "62");
  const userName = user.name || "Pengguna Laundry";
  const userEmail = user.email || "-";
  const outletName = user.tenantName || "Cabang Laundry";
  const expKey = user.subscriptionUntil ? businessDateKey(user.subscriptionUntil) : "";
  const expDateStr = expKey && /^\d{4}-\d{2}-\d{2}$/.test(expKey)
    ? new Intl.DateTimeFormat("id-ID", {
        timeZone: WIB_TIME_ZONE,
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(`${expKey}T00:00:00+07:00`))
    : "Sudah Berakhir";

  const message =
    `Halo Admin Laundry Cleanique 👋\n\n` +
    `Saya ingin mengajukan permohonan *Perpanjangan Masa Aktif* untuk akun sistem kasir kami:\n\n` +
    `👤 *Nama Pengguna:* ${userName}\n` +
    `🏪 *Outlet / Cabang:* ${outletName}\n` +
    `📧 *Email Akun:* ${userEmail}\n` +
    `⏳ *Batas Masa Aktif:* ${expDateStr}\n\n` +
    `Mohon bantuan Bapak/Ibu Admin untuk memperpanjang masa aktif akun ini agar operasional kasir laundry kami dapat terus berjalan lancar. Terima kasih banyak! 🙏✨`;

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}
