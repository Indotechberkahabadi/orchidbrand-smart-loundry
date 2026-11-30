import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { Hono } from "hono";
import subscriptionRoutes from "./subscription";
import { registerNewTenant } from "../services/signupService";
import { db } from "../db/index";
import { storedFiles, subscriptionInvoices } from "../db/schema";
import { MARKETING_SEEDS } from "../db/seedMarketingUsers";
import { cleanupTestEntities, ensureTestBaseline, sessionHeaders } from "../test/testAuth";

describe("subscription routes integration tests", () => {
  const app = new Hono();
  app.route("/api/subscription", subscriptionRoutes);

  let adminHeaders: Record<string, string>;
  let ownerHeaders: Record<string, string>;
  let testTenantId: string;
  let testUserId: string;
  let createdInvoiceId: string;
  const extraInvoiceIds: string[] = [];

  beforeAll(async () => {
    await ensureTestBaseline();
  }, 30000);

  afterAll(async () => {
    await cleanupTestEntities({
      tenantIds: testTenantId ? [testTenantId] : [],
      userIds: testUserId ? [testUserId] : [],
      invoiceIds: [createdInvoiceId, ...extraInvoiceIds].filter(Boolean),
    });
  });

  it("siapkan data tenant dan token untuk pengujian", async () => {
    const signup = await registerNewTenant({
      outletName: "Sub Route Test Laundry",
      ownerName: "Sub Route Owner",
      phone: `0819${Date.now().toString().slice(-8)}`,
      email: `subroute_${Date.now()}@test.com`,
      password: "password123",
      referralCode: MARKETING_SEEDS[0].code,
    });

    testTenantId = signup.data!.tenantId;
    testUserId = signup.data!.userId;

    adminHeaders = await sessionHeaders("user-admin-01");
    ownerHeaders = await sessionHeaders(testUserId);

    expect(adminHeaders.Cookie).toBeDefined();
    expect(ownerHeaders.Cookie).toBeDefined();
  });

  it("GET /api/subscription/summary - tenant owner dapat melihat ringkasan langganannya", async () => {
    const res = await app.request("/api/subscription/summary", {
      headers: ownerHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.tenantId).toBe(testTenantId);
    expect(body.data.isTrial).toBe(true);
    expect(body.data.daysRemaining).toBeGreaterThanOrEqual(6);
  });

  it("GET /api/subscription/pricing - menghitung harga paket", async () => {
    const res = await app.request("/api/subscription/pricing", {
      headers: ownerHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.basePrice).toBeGreaterThan(0);
    expect(body.data.discountAmount).toBeGreaterThan(0);
  });

  it("POST /api/subscription/invoices - membuat invoice perpanjangan", async () => {
    const res = await app.request("/api/subscription/invoices", {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        durationMonths: 1,
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.invoice).toBeDefined();
    createdInvoiceId = body.data.invoice.id;
  });

  it("POST /api/subscription/invoices/:id/proof - unggah bukti transfer", async () => {
    const proofPath = `/uploads/payments/test-route-${Date.now()}.png`;
    await db.insert(storedFiles).values({
      path: proofPath,
      ownerId: testUserId,
      category: "payments",
      mimeType: "image/png",
    });

    const res = await app.request(`/api/subscription/invoices/${createdInvoiceId}/proof`, {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        proofUrl: proofPath,
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("pending_verification");
  });

  it("GET /api/subscription/invoices - mengambil daftar invoice", async () => {
    const res = await app.request("/api/subscription/invoices", {
      headers: ownerHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data.length).toBeGreaterThan(0);
  });

  it("PUT /api/subscription/invoices/:id/verify - superadmin memverifikasi invoice", async () => {
    const res = await app.request(`/api/subscription/invoices/${createdInvoiceId}/verify`, {
      method: "PUT",
      headers: adminHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.invoice.status).toBe("paid");
    expect(body.data.tenant.isTrial).toBe(false);
  });

  it("POST /api/subscription/check-trial-reminders - superadmin memicu reminder check", async () => {
    const res = await app.request("/api/subscription/check-trial-reminders", {
      method: "POST",
      headers: adminHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.totalChecked).toBeDefined();
  });

  it("POST /api/subscription/apply-referral - menolak kode referral yang tidak valid", async () => {
    const res = await app.request("/api/subscription/apply-referral", {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        referralCode: "KODE_PALSU_TIDAK_ADA",
      }),
    });

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("POST /api/subscription/remove-referral - berhasil mencopot kode referral", async () => {
    const res = await app.request("/api/subscription/remove-referral", {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        tenantId: testTenantId,
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);

    // Cek ringkasan langganan sudah tidak memiliki kode referral
    const sumRes = await app.request("/api/subscription/summary", {
      headers: ownerHeaders,
    });
    const sumBody = await sumRes.json();
    expect(sumBody.data.referralCodeUsed).toBeNull();
  });

  it("POST /api/subscription/apply-referral - berhasil menerapkan kembali kode referral valid", async () => {
    const res = await app.request("/api/subscription/apply-referral", {
      method: "POST",
      headers: ownerHeaders,
      body: JSON.stringify({
        tenantId: testTenantId,
        referralCode: MARKETING_SEEDS[0].code,
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.code).toBe(MARKETING_SEEDS[0].code);

    // Cek ringkasan langganan sekarang memiliki kode referral kembali
    const sumRes = await app.request("/api/subscription/summary", {
      headers: ownerHeaders,
    });
    const sumBody = await sumRes.json();
    expect(sumBody.data.referralCodeUsed).toBe(MARKETING_SEEDS[0].code);
  });

  it("GET /api/subscription/invoices?status=review_required - menyertakan invoice paid dengan activationStatus pending_review", async () => {
    const legacyId = `inv-rev-${Date.now()}`;
    extraInvoiceIds.push(legacyId);
    await db.insert(subscriptionInvoices).values({
      id: legacyId,
      invoiceNo: `INV-REV-${Date.now()}`,
      tenantId: testTenantId,
      userId: testUserId,
      durationMonths: 1,
      originalAmount: 60000,
      discountAmount: 0,
      finalAmount: 60000,
      status: "paid",
      activationStatus: "pending_review",
      activationReason: "expired_or_legacy_invoice",
      entitlementTier: "pro",
    });

    const res = await app.request("/api/subscription/invoices?status=review_required", {
      headers: adminHeaders,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    const foundPending = body.data.find((inv: any) => inv.id === legacyId);
    const foundActive = body.data.find((inv: any) => inv.id === createdInvoiceId);
    expect(foundPending).toBeDefined();
    expect(foundPending.entitlementTier).toBe("pro");
    expect(foundPending.activationStatus).toBe("pending_review");
    expect(foundActive).toBeUndefined();
  });
});

