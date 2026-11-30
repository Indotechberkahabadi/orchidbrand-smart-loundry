import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { Hono } from "hono";
import marketingRoutes from "./marketing";
import { db } from "../db/index";
import { marketingCommissions, referralCodes } from "../db/schema";
import { newId } from "../utils/id";
import { eq } from "drizzle-orm";
import { cleanupTestEntities, ensureTestBaseline, sessionHeaders } from "../test/testAuth";

describe("marketing routes integration tests", () => {
  const app = new Hono();
  app.route("/api/marketing", marketingRoutes);

  let adminHeaders: Record<string, string>;
  let marketingHeaders: Record<string, string>;
  let createdProfileId: string;
  let testCommissionId: string;

  beforeAll(async () => {
    await ensureTestBaseline();
  }, 30000);

  afterAll(async () => {
    if (testCommissionId) {
      await db.delete(marketingCommissions).where(eq(marketingCommissions.id, testCommissionId));
    }
    if (createdProfileId) {
      await cleanupTestEntities({ marketingProfileIds: [createdProfileId] });
    }
  });

  it("siapkan token admin dan marketing", async () => {
    adminHeaders = await sessionHeaders("user-admin-01");
    marketingHeaders = await sessionHeaders("user-marketing-01");

    expect(adminHeaders.Cookie).toBeDefined();
    expect(marketingHeaders.Cookie).toBeDefined();
  });

  it("GET /api/marketing/profiles - superadmin dapat melihat daftar mitra marketing", async () => {
    const res = await app.request("/api/marketing/profiles", {
      headers: adminHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
  });

  it("GET /api/marketing/profiles - ditolak jika bukan superadmin (403)", async () => {
    const res = await app.request("/api/marketing/profiles", {
      headers: marketingHeaders,
    });

    expect(res.status).toBe(403);
  });

  it("POST /api/marketing/profiles - superadmin dapat mendaftarkan mitra baru", async () => {
    const uniqueEmail = `affiliate_${Date.now()}@test.com`;

    const res = await app.request("/api/marketing/profiles", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        name: "Mitra Uji Coba",
        email: uniqueEmail,
        password: "password123",
        phone: "081299881122",
        bankName: "BCA",
        bankAccountNumber: "1234567890",
        bankAccountName: "MITRA UJI COBA",
        commissionRateDefault: 12,
        notes: "Uji otomatis",
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.profileId).toBeDefined();
    expect(body.data.referralCode).toBeDefined();
    expect(body.data.referralCode.length).toBe(6);
    createdProfileId = body.data.profileId;
  });

  it("PUT /api/marketing/profiles/:id - memperbarui informasi profil marketing", async () => {
    const res = await app.request(`/api/marketing/profiles/${createdProfileId}`, {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({
        bankName: "Bank Mandiri",
        bankAccountNumber: "9876543210",
        notes: "Catatan diperbarui",
        commissionRateDefault: 15,
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.bankName).toBe("Bank Mandiri");
    expect(body.data.commissionRateDefault).toBe(15);
  });

  it("GET /api/marketing/me - marketing user dapat melihat profil & ringkasan komisi", async () => {
    const res = await app.request("/api/marketing/me", {
      headers: marketingHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.profile).toBeDefined();
    expect(body.data.commissionsSummary).toBeDefined();
  });

  it("GET /api/marketing/commissions - mengambil daftar komisi transaksi", async () => {
    const res = await app.request("/api/marketing/commissions", {
      headers: adminHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
  });

  it("PUT /api/marketing/commissions/:id/status - menolak perubahan manual status komisi (409)", async () => {
    testCommissionId = newId("comm");
    const [refCode] = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.marketingProfileId, createdProfileId))
      .limit(1);

    expect(refCode).toBeDefined();

    await db.insert(marketingCommissions).values({
      id: testCommissionId,
      marketingProfileId: createdProfileId,
      referralCodeId: refCode.id,
      baseAmount: 150000,
      commissionAmount: 15000,
      status: "pending",
      createdAt: new Date().toISOString(),
    });

    const resApprove = await app.request(
      `/api/marketing/commissions/${testCommissionId}/status`,
      {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({
          status: "approved",
          notes: "Disetujui untuk dicairkan",
        }),
      }
    );

    expect(resApprove.status).toBe(409);
    const bodyApprove = await resApprove.json();
    expect(bodyApprove.success).toBe(false);
    expect(bodyApprove.message).toContain("pembayaran invoice");

    // Bersihkan data tes
    await db.delete(marketingCommissions).where(eq(marketingCommissions.id, testCommissionId));
    testCommissionId = "";
  });
});
