import { TabType } from "../../types";

export interface ActionItem {
  type: "NAVIGATE" | "OPEN_MODAL" | "COPY_PROMO_WA" | "CREATE_PROMO_SERVICE";
  target: string;
  payload?: any;
}

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  cleanContent: string;
  actions?: ActionItem[];
  time: string;
  model?: string;
  isError?: boolean;
  retryPrompt?: string;
}

export interface ActionNotice {
  type: "success" | "error" | "info";
  text: string;
}

export interface AIAssistantWidgetProps {
  activeTab?: TabType;
  setActiveTab?: (tab: TabType) => void;
  currentUserRole?: string;
  desktopSidebarWidth?: number;
  onOpenWhatsAppModal?: () => void;
  onOpenOpenShiftModal?: () => void;
  onOpenCloseShiftModal?: () => void;
  onOpenExpenseModal?: (type?: "income" | "expense") => void;
  onOpenTutorialModal?: () => void;
}

export type PromptCategory =
  | "all"
  | "menus"
  | "settings"
  | "pos"
  | "shift"
  | "tips"
  | "platform"
  | "outlets"
  | "users"
  | "finance_admin"
  | "referral"
  | "commission"
  | "tenants_marketing"
  | "customers"
  | "biz"
  | "promo";

export interface QuickPrompt {
  id: string;
  category: PromptCategory;
  label: string;
  text: string;
  roles: string[];
}

export interface PromptCategoryDef {
  id: PromptCategory;
  label: string;
}

export const ROLE_QUICK_PROMPTS: QuickPrompt[] = [
  // 1. SUPER ADMIN (HQ PLATFORM)
  {
    id: "sa-overview",
    category: "platform",
    label: "Ringkasan Platform",
    text: "Tampilkan ringkasan status operasional seluruh cabang dan omset platform pusat",
    roles: ["superadmin"],
  },
  {
    id: "sa-tenants",
    category: "outlets",
    label: "Kelola Cabang",
    text: "Bagaimana cara menambah cabang baru atau memperpanjang masa aktif Langganan Owner?",
    roles: ["superadmin"],
  },
  {
    id: "sa-users",
    category: "users",
    label: "Pengguna & Peran",
    text: "Bagaimana cara mengatur hak akses pengguna, reset kata sandi, atau menonaktifkan akun?",
    roles: ["superadmin"],
  },
  {
    id: "sa-invoices",
    category: "finance_admin",
    label: "Invoice Langganan",
    text: "Bagaimana cara verifikasi bukti transfer, Aktivasi Langganan, Batas Pembayaran 24 jam, Pencatatan Mutasi Khusus, dan refund Invoice Langganan?",
    roles: ["superadmin"],
  },
  {
    id: "sa-marketing",
    category: "finance_admin",
    label: "Tim Marketing",
    text: "Bagaimana cara mendaftarkan tim marketing baru dan memantau komisi referral mereka?",
    roles: ["superadmin"],
  },
  {
    id: "sa-referral",
    category: "finance_admin",
    label: "Kode Referral",
    text: "Bagaimana cara membuat Kode Referral baru dan mengatur persentase diskonnya?",
    roles: ["superadmin"],
  },
  {
    id: "sa-settings",
    category: "settings",
    label: "Setting Platform & QRIS",
    text: "Bagaimana cara mengatur rekening Merchant Langganan, QRIS platform, kuota AI, dan WhatsApp Gateway HQ?",
    roles: ["superadmin"],
  },
  {
    id: "sa-logs",
    category: "settings",
    label: "Audit Log Sistem",
    text: "Bagaimana cara memeriksa log aktivitas sistem dan riwayat pengiriman notifikasi?",
    roles: ["superadmin"],
  },

  // 2. TIM MARKETING INDOTECH
  {
    id: "mkt-share",
    category: "referral",
    label: "Bagikan Kode",
    text: "Bagaimana cara membagikan link pendaftaran dengan Kode Referral saya ke calon Owner laundry?",
    roles: ["marketing"],
  },
  {
    id: "mkt-stats",
    category: "referral",
    label: "Performa Referral",
    text: "Bagaimana cara membaca statistik klik, pendaftar, dan konversi Kode Referral saya?",
    roles: ["marketing"],
  },
  {
    id: "mkt-calc",
    category: "commission",
    label: "Hitung Komisi",
    text: "Berapa persen komisi yang saya dapatkan dari setiap Owner yang berlangganan?",
    roles: ["marketing"],
  },
  {
    id: "mkt-bank",
    category: "commission",
    label: "Rekening Pencairan",
    text: "Bagaimana cara memastikan rekening bank saya sudah benar untuk pencairan komisi?",
    roles: ["marketing"],
  },
  {
    id: "mkt-tenants",
    category: "tenants_marketing",
    label: "Laundry Terdaftar",
    text: "Bagaimana cara melihat daftar cabang laundry yang sudah mendaftar lewat Kode Referral saya?",
    roles: ["marketing"],
  },
  {
    id: "mkt-script",
    category: "referral",
    label: "Skrip Penawaran",
    text: "Berikan contoh kalimat penawaran ke calon Owner laundry yang ragu mencoba aplikasi",
    roles: ["marketing"],
  },

  // 3. STAF KASIR (POS & SHIFT)
  {
    id: "staff-order",
    category: "pos",
    label: "Buat Order Kasir",
    text: "Bagaimana alur input pesanan kiloan dan satuan di meja kasir POS?",
    roles: ["staff", "kasir"],
  },
  {
    id: "staff-status",
    category: "pos",
    label: "6 Status Cucian",
    text: "Jelaskan 6 tahap status cucian laundry dari diterima sampai diambil pelanggan",
    roles: ["staff", "kasir"],
  },
  {
    id: "staff-receipt",
    category: "pos",
    label: "Cetak Struk Kasir",
    text: "Bagaimana cara mencetak nota struk kasir 58mm atau 80mm?",
    roles: ["staff", "kasir"],
  },
  {
    id: "staff-open-shift",
    category: "shift",
    label: "Cara Buka Shift",
    text: "Bagaimana cara membuka shift kasir dan mengisi modal awal di laci?",
    roles: ["staff", "kasir"],
  },
  {
    id: "staff-close-shift",
    category: "shift",
    label: "Cara Tutup Shift",
    text: "Bagaimana cara menutup shift kasir dan rekonsiliasi uang fisik kasir?",
    roles: ["staff", "kasir"],
  },
  {
    id: "staff-diff",
    category: "shift",
    label: "Jika Kas Selisih",
    text: "Apa yang harus dilakukan jika uang kas fisik di laci tidak seimbang dengan sistem?",
    roles: ["staff", "kasir"],
  },
  {
    id: "staff-customer",
    category: "customers",
    label: "Cari Pelanggan",
    text: "Bagaimana cara mencari kontak pelanggan dan memeriksa riwayat nota cuciannya?",
    roles: ["staff", "kasir"],
  },
  {
    id: "staff-ink",
    category: "tips",
    label: "Noda Tinta",
    text: "Bagaimana cara membersihkan noda tinta pulpen di baju pelanggan?",
    roles: ["staff", "kasir"],
  },
  {
    id: "staff-oil",
    category: "tips",
    label: "Noda Minyak",
    text: "Bagaimana cara mencuci pakaian yang terkena noda minyak makanan membandel?",
    roles: ["staff", "kasir"],
  },
  {
    id: "staff-blood",
    category: "tips",
    label: "Noda Darah",
    text: "Bagaimana cara menghilangkan noda darah yang aman pada pakaian?",
    roles: ["staff", "kasir"],
  },

  // 4. OWNER / PEMILIK OUTLET
  {
    id: "owner-summary",
    category: "menus",
    label: "Omset Hari Ini",
    text: "Berikan ringkasan operasional dan omset cabang hari ini",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-cashflow",
    category: "menus",
    label: "Keuangan & Buku Kas",
    text: "Apa fungsi menu Keuangan & Laporan dan bagaimana cara mencatat pengeluaran cabang?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-reports",
    category: "menus",
    label: "Ekspor Excel & PDF",
    text: "Bagaimana cara mencetak laporan keuangan ke PDF atau ekspor ke Excel di menu Keuangan & Laporan?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-sub",
    category: "menus",
    label: "Perpanjang Langganan",
    text: "Bagaimana cara perpanjang Paket Langganan lewat QRIS atau Transfer Bank, Batas Pembayaran 24 jam, dan pembatalan Invoice Aktif?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-hours",
    category: "settings",
    label: "Jam Buka Cabang",
    text: "Bagaimana cara mengubah jam operasional cabang saya agar muncul di nota digital?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-bank",
    category: "settings",
    label: "Rekening & QRIS",
    text: "Bagaimana cara mengatur rekening bank dan QRIS pembayaran cucian cabang?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-wa",
    category: "settings",
    label: "WhatsApp Otomatis",
    text: "Bagaimana cara menghubungkan WhatsApp agar nota terkirim otomatis ke pelanggan?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-staff",
    category: "settings",
    label: "Info Paket Langganan",
    text: "Apa saja cakupan Paket Langganan untuk staf kasir, multi-cabang, dan printer thermal?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-services",
    category: "pos",
    label: "Tarif Layanan",
    text: "Bagaimana cara menambah paket cuci kiloan baru atau mengubah harga satuan?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-health",
    category: "biz",
    label: "Kesehatan Bisnis",
    text: "Bagaimana analisa kesehatan bisnis dan efisiensi pengeluaran laundry saya bulan ini?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-detergent",
    category: "biz",
    label: "Takaran Deterjen",
    text: "Berapa estimasi pemakaian deterjen dan parfum saya dari total cucian yang masuk?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-rent",
    category: "biz",
    label: "Beban Sewa Ruko",
    text: "Berapa sisa masa sewa ruko saya dan berapa beban sewanya per bulan?",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-promo-quiet",
    category: "promo",
    label: "Promo Hari Sepi",
    text: "Rekomendasikan promo khusus untuk mendongkrak transaksi pada hari-hari sepi di cabang saya.",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-promo-reactivation",
    category: "promo",
    label: "Reaktivasi Pelanggan",
    text: "Buatkan ide promo dan draf pesan WhatsApp untuk mengajak pelanggan yang sudah lebih dari 30 hari tidak mencuci agar datang kembali.",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-promo-bundling",
    category: "promo",
    label: "Bundling Satuan",
    text: "Rekomendasikan promo bundling atau diskon untuk layanan satuan yang masih sepi (seperti Bedcover atau Sepatu).",
    roles: ["owner", "tenant_owner"],
  },
  {
    id: "owner-promo-safety",
    category: "promo",
    label: "Batas Diskon Aman",
    text: "Berapa batas diskon promo yang aman untuk cabang saya agar tidak rugi ditinjau dari margin laba dan biaya bahan?",
    roles: ["owner", "tenant_owner"],
  },
];

export function getRoleQuickPrompts(role: string): {
  categories: PromptCategoryDef[];
  prompts: QuickPrompt[];
} {
  const normRole = (role || "staff").toLowerCase();
  const isSuperAdmin = normRole === "superadmin";
  const isMarketing = normRole === "marketing";
  const isStaff = normRole === "staff" || normRole === "kasir" || normRole === "cashier";

  if (isSuperAdmin) {
    return {
      categories: [
        { id: "all", label: "Semua" },
        { id: "platform", label: "Platform HQ" },
        { id: "outlets", label: "Kelola Cabang" },
        { id: "users", label: "Pengguna" },
        { id: "finance_admin", label: "Arus Kas" },
        { id: "settings", label: "Pengaturan & Log" },
      ],
      prompts: ROLE_QUICK_PROMPTS.filter((p) => p.roles.includes("superadmin")),
    };
  }

  if (isMarketing) {
    return {
      categories: [
        { id: "all", label: "Semua" },
        { id: "referral", label: "Kode & Link" },
        { id: "commission", label: "Komisi" },
        { id: "tenants_marketing", label: "Laundry Terdaftar" },
      ],
      prompts: ROLE_QUICK_PROMPTS.filter((p) => p.roles.includes("marketing")),
    };
  }

  if (isStaff) {
    return {
      categories: [
        { id: "all", label: "Semua" },
        { id: "pos", label: "Kasir POS" },
        { id: "shift", label: "Shift Kasir" },
        { id: "customers", label: "Pelanggan" },
        { id: "tips", label: "Tips Noda" },
      ],
      prompts: ROLE_QUICK_PROMPTS.filter((p) => p.roles.includes("staff") || p.roles.includes("kasir")),
    };
  }

  return {
    categories: [
      { id: "all", label: "Semua" },
      { id: "promo", label: "Promo" },
      { id: "menus", label: "Menu & Omset" },
      { id: "settings", label: "Pengaturan & WA" },
      { id: "pos", label: "Kasir & Tarif" },
      { id: "biz", label: "Kesehatan Bisnis" },
    ],
    prompts: ROLE_QUICK_PROMPTS.filter((p) => p.roles.includes("owner") || p.roles.includes("tenant_owner")),
  };
}

export interface RoleAccessResult {
  allowed: boolean;
  reason?: string;
  mappedTarget?: TabType;
  noticeText?: string;
}

export function getActionNoticeText(target: string, role: string): string {
  const normRole = (role || "staff").toLowerCase();
  const isSuperAdmin = normRole === "superadmin";

  switch (target) {
    case "settings_platform":
      return "Membuka Setting Platform Pusat...";
    case "settings":
      return isSuperAdmin ? "Membuka Setting Platform Pusat..." : "Membuka Pengaturan Cabang...";
    case "orders":
      return "Membuka Meja Kasir (POS)...";
    case "finance":
    case "cashflow":
      return isSuperAdmin ? "Membuka Arus Kas & Rekap Langganan..." : "Membuka Keuangan & Laporan...";
    case "invoices":
      return "Membuka Arus Kas & Rekap Langganan...";
    case "tenants":
      return "Membuka Kelola Cabang...";
    case "users":
      return "Membuka Kelola Pengguna...";
    case "marketing":
      return "Membuka Dashboard Tim Marketing...";
    case "referral_codes":
      return "Membuka Kode Referral...";
    case "registered_tenants":
      return "Membuka Laundry Terdaftar...";
    case "services":
      return "Membuka Kelola Tarif Layanan...";
    case "customers":
      return "Membuka Data Pelanggan...";
    case "subscription":
      return isSuperAdmin ? "Membuka Arus Kas & Rekap Langganan..." : "Membuka Status Langganan Owner...";
    case "reports":
      return isSuperAdmin ? "Membuka Arus Kas & Rekap Langganan..." : "Membuka Laporan Finansial...";
    case "logs":
      return "Membuka Data Log Sistem...";
    case "overview":
      return isSuperAdmin ? "Membuka Dashboard Platform..." : "Membuka Dashboard...";
    default:
      return `Membuka menu ${target}...`;
  }
}

export function canRoleAccessAction(role: string, action: ActionItem): RoleAccessResult {
  const normRole = (role || "staff").toLowerCase();
  const isSuperAdmin = normRole === "superadmin";
  const isMarketing = normRole === "marketing";
  const isStaff = normRole === "staff" || normRole === "kasir" || normRole === "cashier";
  const isOwner = normRole === "tenant_owner" || normRole === "owner";

  if (action.type === "NAVIGATE") {
    const target = action.target as string;

    if (isSuperAdmin) {
      if (target === "settings") {
        return {
          allowed: true,
          mappedTarget: "settings_platform",
          noticeText: "Membuka Setting Platform Pusat...",
        };
      }
      if (target === "cashflow" || target === "finance" || target === "reports" || target === "subscription") {
        return {
          allowed: true,
          mappedTarget: "invoices",
          noticeText: "Membuka Arus Kas & Rekap Langganan Platform...",
        };
      }
      const allowedAdminTabs: TabType[] = [
        "overview",
        "tenants",
        "users",
        "invoices",
        "marketing",
        "referral_codes",
        "settings_platform",
        "logs",
        "plans",
        "signups",
        "orders",
        "customers",
      ];
      if (allowedAdminTabs.includes(target as TabType)) {
        return {
          allowed: true,
          mappedTarget: target as TabType,
          noticeText: getActionNoticeText(target, normRole),
        };
      }
      return {
        allowed: false,
        reason: `Menu '${target}' tidak tersedia untuk Super Admin.`,
      };
    }

    if (isMarketing) {
      if (target === "marketing" || target === "overview") {
        return {
          allowed: true,
          mappedTarget: "marketing",
          noticeText: "Membuka Dashboard Marketing...",
        };
      }
      if (target === "registered_tenants") {
        return {
          allowed: true,
          mappedTarget: "registered_tenants",
          noticeText: "Membuka Laundry Terdaftar...",
        };
      }
      return {
        allowed: false,
        reason: "Akses ditolak: Menu ini di luar ranah tugas Tim Marketing.",
      };
    }

    if (isStaff) {
      const allowedStaffTabs: TabType[] = ["overview", "orders", "customers", "create-order", "edit-order"];
      if (allowedStaffTabs.includes(target as TabType)) {
        return {
          allowed: true,
          mappedTarget: target as TabType,
          noticeText: getActionNoticeText(target, normRole),
        };
      }
      return {
        allowed: false,
        reason: "Akses ditolak: Menu ini memerlukan hak akses Pemilik Outlet atau Super Admin.",
      };
    }

    if (isOwner) {
      if (target === "cashflow" || target === "reports") {
        return {
          allowed: true,
          mappedTarget: "finance",
          noticeText: "Membuka Keuangan & Laporan...",
        };
      }
      const allowedOwnerTabs: TabType[] = [
        "overview",
        "orders",
        "customers",
        "finance",
        "settings",
        "services",
        "subscription",
        "create-order",
        "edit-order",
      ];
      if (allowedOwnerTabs.includes(target as TabType)) {
        return {
          allowed: true,
          mappedTarget: target as TabType,
          noticeText: getActionNoticeText(target, normRole),
        };
      }
      return {
        allowed: false,
        reason: "Akses ditolak: Menu ini merupakan wewenang khusus Super Admin Cleanique Pusat.",
      };
    }

    return { allowed: false, reason: "Peran pengguna tidak dikenali." };
  }

  if (action.type === "OPEN_MODAL") {
    const target = action.target;

    if (isSuperAdmin) {
      if (target === "tutorial") return { allowed: true, noticeText: "Membuka Panduan & Tutorial Platform..." };
      if (target === "whatsapp") return { allowed: true, noticeText: "Membuka Pengaturan WhatsApp Gateway..." };
      if (target === "open_shift" || target === "close_shift") {
        return { allowed: false, reason: "Fitur Shift Kasir dikhususkan untuk operasional kasir cabang." };
      }
      return { allowed: false, reason: "Aksi modal tidak tersedia untuk Super Admin." };
    }

    if (isMarketing) {
      if (target === "tutorial") return { allowed: true, noticeText: "Membuka Panduan & Tutorial Marketing..." };
      return { allowed: false, reason: "Akses ditolak: Fitur ini tidak tersedia untuk Tim Marketing." };
    }

    if (isStaff) {
      if (target === "open_shift") return { allowed: true, noticeText: "Membuka jendela Buka Shift Kasir..." };
      if (target === "close_shift") return { allowed: true, noticeText: "Membuka jendela Tutup Shift Kasir..." };
      if (target === "tutorial") return { allowed: true, noticeText: "Membuka Panduan Kasir..." };
      return { allowed: false, reason: "Akses ditolak: Fitur ini hanya untuk Pemilik Outlet." };
    }

    if (isOwner) {
      if (target === "whatsapp") return { allowed: true, noticeText: "Membuka pengaturan WhatsApp Gateway..." };
      if (target === "open_shift") return { allowed: true, noticeText: "Membuka jendela Buka Shift Kasir..." };
      if (target === "close_shift") return { allowed: true, noticeText: "Membuka jendela Tutup Shift Kasir..." };
      if (target === "expense") return { allowed: true, noticeText: "Membuka form Pengeluaran Cabang..." };
      if (target === "tutorial") return { allowed: true, noticeText: "Membuka Panduan Tutorial Sistem..." };
      return { allowed: false, reason: `Modal '${target}' tidak dikenali.` };
    }
  }

  if (action.type === "COPY_PROMO_WA") {
    if (isStaff || isMarketing) {
      return { allowed: false, reason: "Akses ditolak: Fitur promo hanya dapat diakses oleh Pemilik Outlet." };
    }
    return { allowed: true, noticeText: "Menyalin draf pesan promosi WhatsApp..." };
  }

  if (action.type === "CREATE_PROMO_SERVICE") {
    if (isStaff || isMarketing) {
      return { allowed: false, reason: "Akses ditolak: Inisiasi promo ke Master Layanan hanya dapat dilakukan oleh Pemilik Outlet." };
    }
    return { allowed: true, noticeText: "Menginisiasi layanan promo ke sistem..." };
  }

  return { allowed: false, reason: "Tipe aksi tidak didukung." };
}

export function getActionLabel(action: ActionItem, role?: string): string {
  const normRole = (role || "staff").toLowerCase();
  const isSuperAdmin = normRole === "superadmin";
  const isMarketing = normRole === "marketing";

  if (action.type === "COPY_PROMO_WA") {
    return "Salin Draf Pesan WA";
  }

  if (action.type === "CREATE_PROMO_SERVICE") {
    const sName = action.payload?.name || "Layanan Promo";
    const sPrice = action.payload?.price ? ` (Rp ${Number(action.payload.price).toLocaleString("id-ID")})` : "";
    return `Inisiasi ke Master Layanan: ${sName}${sPrice}`;
  }

  if (action.type === "NAVIGATE") {
    switch (action.target) {
      case "settings":
        return isSuperAdmin ? "Buka Setting Platform" : "Buka Menu Pengaturan";
      case "settings_platform":
        return "Buka Setting Platform";
      case "orders":
        return "Buka Meja Kasir (POS)";
      case "cashflow":
      case "finance":
        return isSuperAdmin ? "Buka Arus Kas Langganan" : "Buka Keuangan & Laporan";
      case "invoices":
        return "Buka Arus Kas Langganan";
      case "services":
        return "Kelola Tarif Layanan";
      case "customers":
        return "Buka Data Pelanggan";
      case "subscription":
        return isSuperAdmin ? "Buka Rekap Langganan" : "Buka Menu Langganan";
      case "reports":
        return isSuperAdmin ? "Buka Laporan Platform" : "Buka Laporan Finansial";
      case "tenants":
        return "Buka Kelola Cabang";
      case "users":
        return "Buka Kelola Pengguna";
      case "marketing":
        return isMarketing ? "Buka Dashboard Marketing" : "Buka Tim Marketing";
      case "referral_codes":
        return "Buka Kode Referral";
      case "registered_tenants":
        return "Buka Laundry Terdaftar";
      case "logs":
        return "Buka Data Log Sistem";
      case "overview":
        return isSuperAdmin
          ? "Buka Dashboard Platform"
          : isMarketing
          ? "Buka Dashboard Marketing"
          : "Buka Dashboard Utama";
      default:
        return `Ke Halaman ${action.target}`;
    }
  }

  switch (action.target) {
    case "whatsapp":
      return "Hubungkan WhatsApp Gateway";
    case "open_shift":
      return "Buka Shift Kasir Sekarang";
    case "close_shift":
      return "Tutup & Rekonsiliasi Shift";
    case "expense":
      return "Catat Pengeluaran Cabang";
    case "tutorial":
      return "Buka Panduan Tutorial";
    default:
      return `Buka ${action.target}`;
  }
}

export function parseActionTags(rawContent: string): { cleanContent: string; actions: ActionItem[] } {
  const actions: ActionItem[] = [];

  const actionRegex = /\[ACTION:(NAVIGATE|OPEN_MODAL):([a-zA-Z0-9_\-]+)\]/g;
  let match;
  while ((match = actionRegex.exec(rawContent)) !== null) {
    actions.push({
      type: match[1] as "NAVIGATE" | "OPEN_MODAL",
      target: match[2],
    });
  }

  const copyPromoRegex = /\[ACTION:COPY_PROMO_WA:(.*?)\]/g;
  while ((match = copyPromoRegex.exec(rawContent)) !== null) {
    let text = match[1];
    try {
      text = decodeURIComponent(match[1]);
    } catch {
      // fallback raw text
    }
    actions.push({
      type: "COPY_PROMO_WA",
      target: "promo_wa",
      payload: { text },
    });
  }

  const createPromoRegex = /\[ACTION:CREATE_PROMO_SERVICE:(.*?)\]/g;
  while ((match = createPromoRegex.exec(rawContent)) !== null) {
    const params = new URLSearchParams(match[1]);
    actions.push({
      type: "CREATE_PROMO_SERVICE",
      target: "services",
      payload: {
        name: params.get("name") || "Paket Promo",
        price: Number(params.get("price")) || 0,
        unit: params.get("unit") || "kg",
        durationHours: Number(params.get("duration")) || 48,
      },
    });
  }

  const cleanContent = rawContent
    .replace(actionRegex, "")
    .replace(copyPromoRegex, "")
    .replace(createPromoRegex, "")
    .trim();

  return { cleanContent, actions };
}

export function getActiveTabContextTip(
  role: string,
  activeTab?: TabType
): { label: string; query: string } | null {
  const normRole = (role || "staff").toLowerCase();
  const isSuperAdmin = normRole === "superadmin";
  const isMarketing = normRole === "marketing";
  const isStaff = normRole === "staff" || normRole === "kasir" || normRole === "cashier";

  if (isSuperAdmin) {
    switch (activeTab) {
      case "settings_platform":
        return {
          label: "Setting Platform HQ",
          query: "Panduan konfigurasi global platform Cleanique pusat dan integrasi gateway?",
        };
      case "tenants":
        return {
          label: "Kelola Cabang",
          query: "Bagaimana cara audit status cabang laundry, aktivasi cabang, dan verifikasi Langganan Owner?",
        };
      case "users":
        return {
          label: "Kelola Pengguna",
          query: "Bagaimana cara memverifikasi akun pengguna dan mengatur hak akses admin atau Owner?",
        };
      case "invoices":
        return {
          label: "Invoice Langganan",
          query: "Bagaimana cara memantau mutasi Invoice Langganan platform dari seluruh cabang?",
        };
      case "logs":
        return {
          label: "Data Log Sistem",
          query: "Bagaimana cara membaca log aktivitas sistem, audit error, dan event penting platform?",
        };
      default:
        return null;
    }
  }

  if (isMarketing) {
    switch (activeTab) {
      case "marketing":
        return {
          label: "Dashboard Marketing",
          query: "Bagaimana cara memaksimalkan konversi Kode Referral dan memantau komisi saya?",
        };
      case "registered_tenants":
        return {
          label: "Laundry Terdaftar",
          query: "Bagaimana cara melihat daftar cabang laundry yang mendaftar melalui Kode Referral saya?",
        };
      default:
        return null;
    }
  }

  if (isStaff) {
    switch (activeTab) {
      case "orders":
      case "create-order":
        return {
          label: "Meja Kasir POS",
          query: "Panduan cepat input pesanan baru, cetak nota pesanan, dan update status cucian?",
        };
      case "customers":
        return {
          label: "Data Pelanggan",
          query: "Bagaimana cara mencari kontak pelanggan dan memeriksa riwayat nota cuciannya?",
        };
      default:
        return null;
    }
  }

  switch (activeTab) {
    case "settings":
      return {
        label: "Pengaturan Cabang",
        query: "Panduan lengkap apa saja yang bisa diatur di menu Pengaturan ini?",
      };
    case "orders":
    case "create-order":
      return {
        label: "Meja Kasir POS",
        query: "Panduan cepat input pesanan baru, cetak nota pesanan, dan update status cucian?",
      };
    case "finance":
    case "cashflow":
      return {
        label: "Buku Kas & Keuangan",
        query: "Bagaimana cara mencatat pengeluaran cabang dan memantau laba bersih?",
      };
    case "reports":
      return {
        label: "Laporan Finansial",
        query: "Bagaimana cara cetak laporan PDF resmi dan ekspor data ke Excel?",
      };
    case "services":
      return {
        label: "Tarif Layanan",
        query: "Bagaimana cara menambah tarif cucian baru dan mengatur durasi SLA?",
      };
    case "subscription":
      return {
        label: "Menu Langganan",
        query: "Bagaimana cara perpanjang Paket Langganan Owner dan konfirmasi pembayaran?",
      };
    default:
      return null;
  }
}

export function getWelcomeConfig(role: string): { text: string; actions: ActionItem[] } {
  const normRole = (role || "staff").toLowerCase();
  if (normRole === "superadmin") {
    return {
      text:
        "Halo! Saya **Asisten AI Cleanique** untuk Super Admin Cleanique Pusat.\n\n" +
        "Saya siap membantu Anda memantau seluruh cabang laundry, manajemen Paket Langganan & Invoice Langganan, verifikasi pengguna, serta pengaturan platform.\n\n" +
        "Pilih topik cepat di bawah atau ketik pertanyaan Anda.",
      actions: [
        { type: "NAVIGATE", target: "tenants" },
        { type: "NAVIGATE", target: "invoices" },
      ],
    };
  }
  if (normRole === "marketing") {
    return {
      text:
        "Halo! Saya **Asisten AI Cleanique** untuk Tim Marketing Cleanique.\n\n" +
        "Saya siap membantu Anda memantau Kode Referral, konversi pendaftaran cabang baru, dan penghitungan komisi marketing.\n\n" +
        "Silakan tanyakan seputar program referral dan komisi.",
      actions: [
        { type: "NAVIGATE", target: "marketing" },
        { type: "NAVIGATE", target: "registered_tenants" },
      ],
    };
  }
  if (normRole === "staff" || normRole === "kasir" || normRole === "cashier") {
    return {
      text:
        "Halo! Saya **Asisten AI Cleanique** untuk Staf Kasir.\n\n" +
        "Saya siap memandu Anda menguasai meja kasir POS, alur pesanan cucian, shift kasir, dan tips penanganan noda pakaian.\n\n" +
        "Pilih topik cepat di bawah atau ketik pertanyaan Anda.",
      actions: [
        { type: "NAVIGATE", target: "orders" },
        { type: "OPEN_MODAL", target: "open_shift" },
      ],
    };
  }
  return {
    text:
      "Halo! Saya **Asisten AI Cleanique** untuk Owner.\n\n" +
      "Saya siap memandu Anda memantau omset cabang, keuangan buku kas, pengaturan cabang & WhatsApp, tarif layanan, dan efisiensi operasional.\n\n" +
      "Pilih topik cepat di bawah atau ketik pertanyaan Anda.",
    actions: [
      { type: "NAVIGATE", target: "overview" },
      { type: "NAVIGATE", target: "settings" },
    ],
  };
}
