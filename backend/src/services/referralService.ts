import { db } from "../db/index";
import {
  referralCodes,
  referralAssignments,
  tenants,
  referralCodeTenants,
  referralEvents,
  marketingProfiles,
  marketingCommissions,
} from "../db/schema";
import { eq, and, sql } from "drizzle-orm";
import { newId } from "../utils/id";
import { today } from "../utils/date";
import { applyDiscount, calculateCommission, roundRupiah } from "../utils/money";

export interface ReferralValidationResult {
  valid: boolean;
  message?: string;
  code?: typeof referralCodes.$inferSelect;
  discountType?: "percent" | "fixed";
  discountValue?: number;
  commissionType?: "percent" | "fixed";
  commissionValue?: number;
}

/**
 * Validasi kode referral secara ketat.
 * Mengecek: eksistensi, status aktif, tanggal berlaku, kuota penggunaan, dan aktivasi per tenant jika ada.
 */
export async function validateCode(
  rawCode: string,
  tenantId?: string | null,
  executor: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db
): Promise<ReferralValidationResult> {
  if (!rawCode || !rawCode.trim()) {
    return { valid: false, message: "Kode referral tidak boleh kosong" };
  }

  const cleanCode = rawCode.trim().toUpperCase();
  const matchedCodes = await executor
    .select()
    .from(referralCodes)
    .where(eq(sql`UPPER(${referralCodes.code})`, cleanCode));

  if (matchedCodes.length === 0) {
    return { valid: false, message: "Kode referral tidak ditemukan" };
  }

  const code = matchedCodes[0];

  if (code.isActive !== "true") {
    return { valid: false, message: "Kode referral sudah tidak aktif" };
  }

  const todayIso = today(); // YYYY-MM-DD WIB

  if (code.validFrom && todayIso < code.validFrom) {
    return { valid: false, message: `Kode referral baru berlaku mulai tanggal ${code.validFrom}` };
  }

  if (code.validUntil && todayIso > code.validUntil) {
    return { valid: false, message: `Kode referral telah kedaluwarsa pada ${code.validUntil}` };
  }

  let existingOwner = false;
  if (tenantId) {
    const [branch] = await executor.select({ ownerId: tenants.userId }).from(tenants).where(eq(tenants.id, tenantId));
    if (branch) {
      const assigned = await executor.select().from(referralAssignments).where(and(eq(referralAssignments.ownerId, branch.ownerId), eq(referralAssignments.referralCodeId, code.id)));
      existingOwner = assigned.length > 0;
    }
  }
  if (!existingOwner && code.maxUsage && code.maxUsage > 0 && code.currentUsage >= code.maxUsage) {
    return { valid: false, message: "Kuota penggunaan kode referral ini telah habis" };
  }

  // Jika kode berlaku spesifik hanya untuk outlet/tenant tertentu
  if (code.appliesToAllTenants !== "true" && !tenantId) return { valid: false, message: "Kode hanya berlaku untuk Owner yang ditentukan" };
  if (code.appliesToAllTenants !== "true" && tenantId && !existingOwner) {
    const tenantActivation = await executor
      .select()
      .from(referralCodeTenants)
      .where(
        and(
          eq(referralCodeTenants.referralCodeId, code.id),
          eq(referralCodeTenants.tenantId, tenantId)
        )
      );

    if (tenantActivation.length === 0 || tenantActivation[0].isEnabled !== "true") {
      return { valid: false, message: "Kode referral tidak berlaku untuk outlet ini" };
    }
  }

  return {
    valid: true,
    code,
    discountType: code.discountType as "percent" | "fixed",
    discountValue: code.discountValue,
    commissionType: code.commissionType as "percent" | "fixed",
    commissionValue: code.commissionValue,
  };
}

/**
 * Catat event klik / view referral link untuk analitik.
 */
export async function recordClick(
  referralCodeId: string,
  tenantId?: string | null,
  metadata?: Record<string, any>
) {
  try {
    await db.insert(referralEvents).values({
      id: newId("refevt"),
      referralCodeId,
      tenantId: tenantId ?? null,
      eventType: "click",
      metadata: metadata ? JSON.stringify(metadata) : null,
      createdAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.warn("⚠️ Gagal mencatat referral click event:", err.message);
  }
}

/**
 * Catat event signup yang menggunakan kode referral & inkremen pemakaian kuota.
 */
export async function recordSignup(
  referralCodeId: string,
  tenantId?: string | null,
  metadata?: Record<string, any>
) {
  try {
    await db.insert(referralEvents).values({
      id: newId("refevt"),
      referralCodeId,
      tenantId: tenantId ?? null,
      eventType: "signup",
      metadata: metadata ? JSON.stringify(metadata) : null,
      createdAt: new Date().toISOString(),
    });

    // Inkremen current_usage
    await db
      .update(referralCodes)
      .set({
        currentUsage: sql`${referralCodes.currentUsage} + 1`,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(referralCodes.id, referralCodeId));
  } catch (err: any) {
    console.warn("⚠️ Gagal mencatat referral signup event:", err.message);
  }
}

/**
 * Hitung diskon yang didapat pengguna dari kode referral.
 */
export function computeDiscount(
  baseAmount: number,
  code: { discountType: string; discountValue: number }
) {
  return applyDiscount(baseAmount, code.discountType as "percent" | "fixed", code.discountValue);
}

/**
 * Catat komisi untuk profil marketing ketika tagihan/langganan berhasil dibayar.
 * Untuk tipe komisi 'fixed' (misal Rp 5.000/bulan), dikalikan jumlah bulan durasi langganan.
 */
export async function recordCommission(params: {
  referralCodeId: string;
  subscriptionInvoiceId?: string | null;
  baseAmount: number;
  tenantId?: string | null;
  durationMonths?: number;
  snapshot?: { type: string; value: number; marketingProfileId: string | null };
}, executor: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db) {
  const {
    referralCodeId,
    subscriptionInvoiceId,
    baseAmount,
    tenantId,
    durationMonths = 1,
  } = params;

  const foundCodes = await executor
    .select()
    .from(referralCodes)
    .where(eq(referralCodes.id, referralCodeId));

  if (foundCodes.length === 0) return null;
  const code = { ...foundCodes[0],
    ...(params.snapshot ? { commissionType: params.snapshot.type, commissionValue: params.snapshot.value, marketingProfileId: params.snapshot.marketingProfileId } : {}),
  };

  if (!code.marketingProfileId) return null;

  const months = Math.max(1, Number(durationMonths) || 1);
  let commissionAmount = 0;

  if (code.commissionType === "fixed") {
    commissionAmount = roundRupiah(code.commissionValue * months);
  } else {
    commissionAmount = calculateCommission(
      baseAmount,
      code.commissionType as "percent" | "fixed",
      code.commissionValue
    );
  }

  commissionAmount = Math.min(roundRupiah(baseAmount), commissionAmount);
  if (commissionAmount <= 0) return null;

  if (subscriptionInvoiceId) {
    const [existingComm] = await executor
      .select({ id: marketingCommissions.id, commissionAmount: marketingCommissions.commissionAmount })
      .from(marketingCommissions)
      .where(eq(marketingCommissions.subscriptionInvoiceId, subscriptionInvoiceId))
      .limit(1);
    if (existingComm) {
      return {
        commissionId: existingComm.id,
        commissionAmount: existingComm.commissionAmount,
      };
    }
  }

  const commissionId = newId("comm");
  await executor.insert(marketingCommissions).values({
    id: commissionId,
    marketingProfileId: code.marketingProfileId,
    referralCodeId: code.id,
    subscriptionInvoiceId: subscriptionInvoiceId ?? null,
    tenantId: tenantId ?? null,
    baseAmount,
    commissionAmount,
    status: "approved",
    createdAt: new Date().toISOString(),
  });

  // Perbarui totalEarned pada profil marketing agar saldo siap ditarik bertambah
  await executor
    .update(marketingProfiles)
    .set({
      totalEarned: sql`${marketingProfiles.totalEarned} + ${commissionAmount}`,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(marketingProfiles.id, code.marketingProfileId));

  // Catat event pembayaran referral
  await executor.insert(referralEvents).values({
    id: newId("refevt"),
    referralCodeId: code.id,
    tenantId: tenantId ?? null,
    eventType: "subscription_payment",
    metadata: JSON.stringify({
      invoiceId: subscriptionInvoiceId,
      baseAmount,
      durationMonths: months,
      commissionAmount,
    }),
    createdAt: new Date().toISOString(),
  });

  return {
    commissionId,
    commissionAmount,
  };
}
