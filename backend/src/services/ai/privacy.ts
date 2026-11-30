import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { users, tenants, plans, aiUsageDaily, platformSettings } from "../../db/schema";
import { today } from "../../utils/date";
import { getRoleSystemKnowledge } from "./cleaniqueKnowledge";
import type { ChatMessage, OperationalContext } from "./types";

function classifyCloudIntent(message: string, role: string): string {
  const lower = message.toLowerCase();

  if (/batalkan|batal invoice|kedaluwarsa|expired|menunggu aktivasi|review aktivasi|gagal aktivasi|salah unggah|salah upload/i.test(lower)) {
    return role === "superadmin"
      ? "Penjelasan penanganan tagihan perlu review, buka 24 jam, tinjau aktivasi, catat mutasi, jurnal refund, dan pembatalan invoice di Arus Kas & Rekap Langganan"
      : "Penjelasan pembatalan invoice (saat belum ada pembayaran/mutasi tercatat), batas bayar 24 jam, status kedaluwarsa, dan status Lunas Menunggu Aktivasi";
  }

  if (/perpanjang|langganan|invoice|tagihan|qris saurus|saurus|midtrans|bukti bayar|bukti transfer|paket pro/i.test(lower)) {
    return role === "superadmin"
      ? "Panduan verifikasi tagihan langganan outlet, QRIS Saurus, Midtrans fallback, batas 24 jam, mutasi khusus, dan jurnal refund"
      : "Panduan lengkap perpanjang Paket Pro (Rp 60.000/30 hari, 1/3/6/12 periode), bayar via QRIS Dinamis Saurus atau Transfer Bank + unggah bukti, batas 24 jam, dan estimasi verifikasi admin maks 1x24 jam";
  }

  if (/setting platform|rekening pusat|rekening penampung|kuota ai|default trial/i.test(lower)) {
    return "Panduan pengaturan Setting Platform Super Admin termasuk rekening penampung, QRIS Saurus, kuota trial/AI, dan status payment gateway";
  }

  if (/premium|multi[- ]?cabang|tambah cabang|printer|thermal|58mm|80mm|tambah kasir|tambah staf|manajemen staf/i.test(lower)) {
    return "Penjelasan fitur Paket Pro vs Paket Premium Coming Soon (Manajemen Staf Kasir, Multi-Cabang hingga 5 outlet, Thermal Printer Bluetooth 58mm/80mm) serta cetak struk browser saat ini";
  }

  if (/whatsapp|\bwa\b|baileys|scan qr|perangkat tertaut|restart|timeout/i.test(lower)) {
    return "Panduan koneksi WhatsApp Gateway Baileys (Scan QR Perangkat Tertaut, timeout 45 detik, reconnect 515) dan opsi Mode Manual wa.me";
  }

  if (/jam buka|jam operasional|jam kerja|rekening|qris|profil cabang|pengaturan|setting/i.test(lower)) {
    return role === "superadmin"
      ? "Panduan Setting Platform Pusat dan pengelolaan cabang di Kelola Outlet"
      : "Panduan Pengaturan Outlet: Profil Cabang, Jam Operasional, Rekening Bank & QRIS Outlet, dan Master Layanan";
  }

  if (/layanan|tarif|harga|kiloan|satuan/i.test(lower)) {
    return "Panduan Master Layanan di dalam menu Pengaturan (tarif kiloan/satuan/meter, minimal order, dan estimasi SLA jam)";
  }

  if (/promo|diskon|promosi|hari sepi|reaktivasi|bundling/i.test(lower)) {
    return "Saran strategi promo laundry terukur berdasarkan data agregat toko dan batas diskon aman";
  }

  if (/kesehatan bisnis|deterjen|parfum|gas|hpp|bahan|boros|sewa ruko/i.test(lower)) {
    return "Analisis kesehatan bisnis, efisiensi pemakaian bahan kimia, beban sewa ruko, dan cara melihatnya di menu Keuangan & Laporan";
  }

  if (/buku kas|arus kas|pengeluaran|laba|rugi|omset|pendapatan|keuangan|laporan|excel|csv|pdf/i.test(lower)) {
    return role === "superadmin"
      ? "Panduan Buku Kas & Pengeluaran Platform dan Arus Kas Langganan Super Admin berdasarkan agregat"
      : "Panduan menu Keuangan & Laporan: Buku Kas Toko, pencatatan pengeluaran, ekspor CSV/PDF, dan analisis ringkas keuangan agregat";
  }

  if (/shift|buka shift|tutup shift|selisih kas|laci/i.test(lower)) {
    return "Panduan Buka Shift (modal awal laci) dan Tutup Shift kasir (rekonsiliasi uang fisik dan selisih kas)";
  }

  if (/kasir|order|pesanan|buat nota|cucian|antrian|status|ready|sla/i.test(lower)) {
    return "Panduan Meja Kasir POS: buat pesanan kiloan/satuan, 6 tahap status cucian, pelunasan cepat, cetak nota browser, dan analisis antrean agregat";
  }

  if (/pelanggan|customer|resi/i.test(lower)) {
    return "Panduan menu Pelanggan: mencari kontak, riwayat transaksi, dan tindak lanjut WhatsApp";
  }

  if (/referral|komisi|insentif|payout|pencairan|skrip/i.test(lower)) {
    return role === "marketing"
      ? "Panduan portal Marketing: bagikan link kode referral, pantau Laundry Terdaftar, statistik konversi, dan pencairan komisi"
      : "Panduan kode referral, tim marketing, atau penggunaan kode diskon saat perpanjang langganan";
  }

  if (/tinta|darah|minyak|lemak|noda|karat|luntur/i.test(lower)) {
    return "Panduan teknis penanganan noda pakaian laundry sesuai jenis noda";
  }

  if (/pemula|baru mulai|free trial|onboarding|cara mulai|baru daftar/i.test(lower)) {
    return "Panduan onboarding 5 langkah awal memulai operasional Laundry Cleanique setelah daftar atau saat Free Trial";
  }

  if (/menu|fitur|navigasi/i.test(lower)) {
    return "Peta lengkap menu Sidebar dan fitur resmi aplikasi Laundry Cleanique sesuai peran pengguna terverifikasi";
  }

  return "Pertanyaan umum atau panduan operasional sesuai peran pengguna terverifikasi";
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function collectSensitiveEntities(context: OperationalContext): Array<{ value: string; placeholder: string }> {
  const candidates: Array<{ value: string; placeholder: string }> = [];
  const push = (raw: string | null | undefined, placeholder: string) => {
    const trimmed = raw?.trim();
    if (!trimmed || trimmed.length < 3) return;
    if (/^(cleanique|cleanique laundry|pusat \/ superadmin)$/i.test(trimmed)) return;
    candidates.push({ value: trimmed, placeholder });
  };

  push(context.outletName, "[OUTLET]");

  const superStats = context.superadminStats;
  if (superStats) {
    for (const u of superStats.usersList || []) {
      push(u.name, "[PENGGUNA]");
      push(u.email, "[EMAIL]");
      push(u.outletName, "[OUTLET]");
    }
    for (const t of superStats.tenantsList || []) {
      push(t.outletName, "[OUTLET]");
      push(t.ownerName, "[PENGGUNA]");
      push(t.phone, "[NO_HP]");
      push(t.id, "[ID]");
    }
    for (const s of superStats.signups?.recentList || []) {
      push(s.outletName, "[OUTLET]");
      push(s.ownerName, "[PENGGUNA]");
      push(s.phone, "[NO_HP]");
    }
    for (const i of superStats.invoices?.pendingList || []) {
      push(i.invoiceNo, "[INVOICE]");
      push(i.outletName, "[OUTLET]");
    }
  }

  return candidates.sort((a, b) => b.value.length - a.value.length);
}

/** Redact PII (emails, phones, long account/ID numbers, and named DB records) before crossing the cloud boundary. */
export function sanitizeTextForCloud(text: string, context: OperationalContext): string {
  let sanitized = String(text || "").trim();
  if (!sanitized) return "";

  for (const { value, placeholder } of collectSensitiveEntities(context)) {
    sanitized = sanitized.replace(new RegExp(escapeRegex(value), "gi"), placeholder);
  }

  sanitized = sanitized
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[EMAIL]")
    .replace(/(?:\+?62|0)[\s-]?8[\d\s()-]{6,15}\d/g, "[NO_HP]")
    .replace(/\b(?:INV|SUB)-[A-Z0-9-]{4,}\b/gi, "[INVOICE]")
    .replace(/\b(rekening|norek|rek|pin|otp|nik|npwp)\s*[:#-]?\s*\d[\d\s-]{3,}\d\b/gi, "$1 [NOMOR]")
    .replace(/\b\d{6,}\b/g, "[NOMOR]");

  return sanitized;
}

function buildAnonymizedOperationalKnowledge(
  context: OperationalContext,
  normalizedRole: string,
  safeNumber: (v: unknown) => number
): Record<string, unknown> {
  const baseStats = {
    ordersToday: safeNumber(context.ordersTodayCount),
    process: safeNumber(context.processCount),
    ready: safeNumber(context.readyCount),
    completedToday: safeNumber(context.completedCount),
    unpaid: safeNumber(context.unpaidCount),
  };

  if (normalizedRole !== "tenant_owner" && normalizedRole !== "superadmin") {
    return baseStats;
  }

  const payload: Record<string, unknown> = {
    ...baseStats,
    revenueToday: safeNumber(context.revenueToday),
  };

  if (context.businessHealth) {
    payload.businessHealth = {
      healthScore: safeNumber(context.businessHealth.healthScore),
      ratingText: context.businessHealth.ratingText,
      totalWashKg: safeNumber(context.businessHealth.totalWashKg),
      monthlyRevenue: safeNumber(context.businessHealth.monthlyRevenue),
      monthlyExpense: safeNumber(context.businessHealth.monthlyExpense),
      monthlyNetProfit: safeNumber(context.businessHealth.monthlyNetProfit),
      netMarginPct: safeNumber(context.businessHealth.netMarginPct),
      chemicalRatioPct: safeNumber(context.businessHealth.chemicalRatioPct),
      materials: (context.businessHealth.materials || []).map((m) => ({
        name: m.name,
        estimatedQty: safeNumber(m.estimatedQty),
        unitLabel: m.unitLabel,
        estimatedCost: safeNumber(m.estimatedCost),
        actualCost: safeNumber(m.actualCost),
        statusText: m.statusText,
      })),
      rent: {
        hasRent: Boolean(context.businessHealth.rent?.hasRent),
        remainingMonths: safeNumber(context.businessHealth.rent?.remainingMonths),
        monthlyAmortization: safeNumber(context.businessHealth.rent?.monthlyAmortization),
      },
      recommendations: context.businessHealth.recommendations || [],
    };
  }

  if (context.marketingMetrics) {
    payload.marketingMetrics = {
      quietDays: context.marketingMetrics.quietDays || [],
      busiestDays: context.marketingMetrics.busiestDays || [],
      topServices: context.marketingMetrics.topServices || [],
      underperformingServices: context.marketingMetrics.underperformingServices || [],
      inactiveCustomersCount: safeNumber(context.marketingMetrics.inactiveCustomersCount),
      totalCustomersCount: safeNumber(context.marketingMetrics.totalCustomersCount),
      averageOrderValue: safeNumber(context.marketingMetrics.averageOrderValue),
      safeMaxDiscountPct: safeNumber(context.marketingMetrics.safeMaxDiscountPct),
    };
  }

  if (normalizedRole === "superadmin" && context.superadminStats) {
    const s = context.superadminStats;
    payload.platformAggregates = {
      totalUsers: safeNumber(s.totalUsers),
      activeUsers: safeNumber(s.activeUsers),
      usersByRole: s.usersByRole,
      totalTenants: safeNumber(s.totalTenants),
      activeTenants: safeNumber(s.activeTenants),
      trialTenants: safeNumber(s.trialTenants),
      expiredTenants: safeNumber(s.expiredTenants),
      totalOrdersAllPlatform: safeNumber(s.totalOrdersAllPlatform),
      totalVolumeAllPlatform: safeNumber(s.totalVolumeAllPlatform),
      activeOrdersAllPlatform: safeNumber(s.activeOrdersAllPlatform),
      invoices: {
        total: safeNumber(s.invoices?.total),
        pendingVerification: safeNumber(s.invoices?.pendingVerification),
        paid: safeNumber(s.invoices?.paid),
        rejected: safeNumber(s.invoices?.rejected),
        totalPaidRevenue: safeNumber(s.invoices?.totalPaidRevenue),
      },
      signups: {
        total: safeNumber(s.signups?.total),
        pending: safeNumber(s.signups?.pending),
        activated: safeNumber(s.signups?.activated),
      },
      marketing: s.marketing,
    };
  }

  return payload;
}

/** Build grounded Cleanique knowledge prompt and PII-scrubbed user message + history for cloud LLM inference. */
export function buildCloudInput(
  message: string,
  context: OperationalContext,
  role: string,
  history: ChatMessage[] = []
) {
  const normalizedRole = ["staff", "tenant_owner", "superadmin", "marketing"].includes(role) ? role : "staff";
  const intent = classifyCloudIntent(message, normalizedRole);
  const safeNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : 0;
  const operationalKnowledge = buildAnonymizedOperationalKnowledge(context, normalizedRole, safeNumber);
  const knowledge = getRoleSystemKnowledge(normalizedRole);

  const sanitizedMessage = sanitizeTextForCloud(message, context);
  const sanitizedHistory: ChatMessage[] = (history || [])
    .slice(-6)
    .filter((m) => m && typeof m.content === "string" && m.content.trim())
    .map((m) => ({
      role: m.role === "assistant" || m.role === "model" ? "assistant" : "user",
      content: sanitizeTextForCloud(m.content, context),
    }));

  const promoActionHint =
    normalizedRole === "tenant_owner" || normalizedRole === "superadmin"
      ? "Jika Owner meminta ide/strategi promo, gunakan data marketingMetrics (hari sepi, jumlah pelanggan pasif, batas diskon aman, layanan sepi) lalu sertakan tombol aksi `[ACTION:COPY_PROMO_WA:<teks_urlencoded>]` dan/atau `[ACTION:CREATE_PROMO_SERVICE:name=<nama_urlencoded>&price=<angka>&unit=<kg|pcs>&duration=48]` bila relevan."
      : "";

  return {
    systemPrompt: [
      `Anda adalah Cleanique Asisten AI resmi aplikasi POS & Manajemen Laundry Cleanique.`,
      `Jawab langsung pertanyaan pengguna secara cerdas, ringkas, ramah, dan praktis dalam bahasa Indonesia berdasarkan pengetahuan sistem serta data agregat di bawah.`,
      `Jika pengguna bertanya soal umum, hitungan sederhana, atau konsultasi teknis di luar navigasi menu aplikasi, jawab langsung pertanyaan tersebut tanpa memaksakan panduan umum aplikasi yang tidak ditanyakan.`,
      `Jika pertanyaan terkait aplikasi Cleanique atau performa toko, gunakan pengetahuan resmi dan data agregat terlampir — jangan mengarang nama menu/rute, harga, metode pembayaran, atau identitas pribadi/rekening yang tidak tersedia.`,
      `Peran terverifikasi: ${normalizedRole}.`,
      `Konteks topik awal: ${intent}.`,
      `Pengetahuan data agregat toko/platform saat ini (anonim): ${JSON.stringify(operationalKnowledge)}.`,
      promoActionHint,
      ``,
      knowledge,
    ]
      .filter(Boolean)
      .join("\n"),
    message: sanitizedMessage,
    history: sanitizedHistory,
  };
}
export async function reserveAiRequest(actorId: string, tenantId: string | null) {
  await db.transaction(async tx => {
    const [actor] = await tx.select().from(users).where(eq(users.id, actorId));
    const [branch] = tenantId ? await tx.select().from(tenants).where(eq(tenants.id, tenantId)) : [];
    const billingId = branch?.userId || actorId;
    const [owner] = await tx.select().from(users).where(eq(users.id, billingId)).for("update");
    if (!actor || !owner) throw new Error("Identitas AI tidak tersedia");
    const [plan] = await tx.select().from(plans).where(eq(plans.code, owner.tier === "premium" ? "premium" : "pro"));
    const [settings] = await tx.select().from(platformSettings).limit(1);
    const quota = Math.max(0, Math.floor(plan?.aiTokenQuotaDaily ?? settings?.defaultAiDailyQuota ?? 50));
    const id = `ai:${billingId}:${today()}`;
    const [usage] = await tx.select().from(aiUsageDaily).where(eq(aiUsageDaily.id, id));
    if ((usage?.requestCount || 0) >= quota) throw new Error("Kuota pesan AI cloud harian telah habis");
    if (usage) await tx.update(aiUsageDaily).set({ requestCount: sql`${aiUsageDaily.requestCount} + 1`, updatedAt: new Date().toISOString() }).where(eq(aiUsageDaily.id, id));
    else await tx.insert(aiUsageDaily).values({ id, tenantId: null, userId: billingId, usageDate: today(), requestCount: 1 });
  });
}
