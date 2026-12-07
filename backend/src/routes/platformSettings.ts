import { Hono } from "hono";
import { db } from "../db/index";
import { platformSettings } from "../db/schema";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { authMiddleware } from "../middleware/auth";
import { requireRole } from "../middleware/rbac";
import { loadPlatformQris } from "../services/subscriptionQris";
import { QrisCheckoutError, validateStaticQris } from "../services/qrisPayload";

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const platformSettingsUpdateSchema = z.object({
  platformName: z.string().trim().min(1).max(120).optional(),
  platformLogo: optionalText(500),
  bankName: optionalText(60),
  bankAccountNumber: optionalText(60),
  bankAccountName: optionalText(120),
  qrisInfo: optionalText(2000),
  ewalletName: optionalText(60),
  ewalletNumber: optionalText(60),
  ewalletAccountName: optionalText(120),
  defaultTrialDays: z.coerce.number().int().min(0).max(90).optional(),
  defaultAiDailyQuota: z.coerce.number().int().min(0).max(10000).optional(),
  supportPhone: optionalText(40),
  supportEmail: optionalText(120),
  termsUrl: optionalText(500),
  privacyUrl: optionalText(500),
});

async function inspectPlatformQris(qrisInfo: string | null | undefined) {
  if (!qrisInfo) return { valid: false as const, error: "QRIS belum dikonfigurasi." };
  try {
    const payload = await loadPlatformQris(qrisInfo);
    const merchant = validateStaticQris(payload);
    return { valid: true as const, currency: "IDR" as const, ...merchant };
  } catch (error) {
    return { valid: false as const, error: error instanceof Error ? error.message : "QRIS belum valid." };
  }
}

const platformSettingsRoutes = new Hono();

/**
 * 1. GET /api/platform-settings/public
 * Informasi umum platform untuk publik & form pembayaran
 */
platformSettingsRoutes.get("/public", async (c) => {
  try {
    const [settings] = await db.select().from(platformSettings).limit(1);

    if (!settings) {
      return c.json({
        success: true,
        data: {
          platformName: "Laundry Cleanique",
          defaultTrialDays: 7,
        },
      });
    }

    return c.json({
      success: true,
      data: {
        platformName: settings.platformName,
        platformLogo: settings.platformLogo,
        bankName: settings.bankName,
        bankAccountNumber: settings.bankAccountNumber,
        bankAccountName: settings.bankAccountName,
        qrisInfo: settings.qrisInfo,
        ewalletName: settings.ewalletName,
        ewalletNumber: settings.ewalletNumber,
        ewalletAccountName: settings.ewalletAccountName,
        defaultTrialDays: settings.defaultTrialDays,
        supportPhone: settings.supportPhone,
        supportEmail: settings.supportEmail,
        termsUrl: settings.termsUrl,
        privacyUrl: settings.privacyUrl,
      },
    });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

// ---------------------------------------------------------------------------
// Rute Manajerial Superadmin
// ---------------------------------------------------------------------------
platformSettingsRoutes.use("*", authMiddleware);

/**
 * 2. GET /api/platform-settings
 * Mengambil semua setting platform (Superadmin)
 */
platformSettingsRoutes.get("/", requireRole(["superadmin"]), async (c) => {
  try {
    let [settings] = await db.select().from(platformSettings).limit(1);

    if (!settings) {
      // Inisialisasi jika belum ada
      const [created] = await db
        .insert(platformSettings)
        .values({
          id: "default",
          platformName: "Laundry Cleanique",
          defaultTrialDays: 7,
          defaultAiDailyQuota: 50,
          updatedAt: new Date().toISOString(),
        })
        .returning();
      settings = created;
    }


    return c.json({ success: true, data: settings, qrisStatus: await inspectPlatformQris(settings.qrisInfo) });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

/**
 * 3. PUT /api/platform-settings
 * Mengubah setting platform (Superadmin)
 */
platformSettingsRoutes.put("/", requireRole(["superadmin"]), async (c) => {
  try {
    const rawBody = await c.req.json();
    const parsed = platformSettingsUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({
        success: false,
        message: "Pengaturan platform tidak valid (durasi trial 0-90 hari, kuota AI 0-10000).",
      }, 400);
    }
    const body = parsed.data;
    let [existing] = await db.select().from(platformSettings).limit(1);

    const nowIso = new Date().toISOString();
    if (body.qrisInfo && body.qrisInfo !== existing?.qrisInfo) {
      try { await loadPlatformQris(body.qrisInfo); }
      catch (error) {
        if (error instanceof QrisCheckoutError) return c.json({ success: false, message: error.message }, error.status);
        throw error;
      }
    }

    const updates: Partial<typeof platformSettings.$inferInsert> = {
      platformName: body.platformName !== undefined ? body.platformName : existing?.platformName,
      platformLogo: body.platformLogo !== undefined ? body.platformLogo : existing?.platformLogo,
      bankName: body.bankName !== undefined ? body.bankName : existing?.bankName,
      bankAccountNumber:
        body.bankAccountNumber !== undefined ? body.bankAccountNumber : existing?.bankAccountNumber,
      bankAccountName:
        body.bankAccountName !== undefined ? body.bankAccountName : existing?.bankAccountName,
      qrisInfo: body.qrisInfo !== undefined ? body.qrisInfo : existing?.qrisInfo,
      ewalletName: body.ewalletName !== undefined ? body.ewalletName : existing?.ewalletName,
      ewalletNumber: body.ewalletNumber !== undefined ? body.ewalletNumber : existing?.ewalletNumber,
      ewalletAccountName:
        body.ewalletAccountName !== undefined ? body.ewalletAccountName : existing?.ewalletAccountName,
      defaultTrialDays:
        body.defaultTrialDays !== undefined ? body.defaultTrialDays : existing?.defaultTrialDays,
      defaultAiDailyQuota:
        body.defaultAiDailyQuota !== undefined
          ? body.defaultAiDailyQuota
          : existing?.defaultAiDailyQuota,
      supportPhone: body.supportPhone !== undefined ? body.supportPhone : existing?.supportPhone,
      supportEmail: body.supportEmail !== undefined ? body.supportEmail : existing?.supportEmail,
      termsUrl: body.termsUrl !== undefined ? body.termsUrl : existing?.termsUrl,
      privacyUrl: body.privacyUrl !== undefined ? body.privacyUrl : existing?.privacyUrl,
      updatedAt: nowIso,
    };

    let result;
    if (!existing) {
      const [created] = await db
        .insert(platformSettings)
        .values({
          id: "default",
          ...updates,
          platformName: updates.platformName || "Laundry Cleanique",
        })
        .returning();
      result = created;
    } else {
      const [updated] = await db
        .update(platformSettings)
        .set(updates)
        .where(eq(platformSettings.id, existing.id))
        .returning();
      result = updated;
    }

    return c.json({
      success: true,
      message: "Pengaturan platform berhasil diperbarui",
      data: result,
      qrisStatus: await inspectPlatformQris(result.qrisInfo),
    });
  } catch (err: any) {
    return c.json({ success: false, message: err.message }, 500);
  }
});

export default platformSettingsRoutes;
