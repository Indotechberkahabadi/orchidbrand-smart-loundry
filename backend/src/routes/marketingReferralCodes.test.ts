import { describe, it, expect, beforeAll } from "bun:test";
import { Hono } from "hono";
import { db } from "../db/index";
import { users, marketingProfiles, referralCodes, tenants } from "../db/schema";
import { eq } from "drizzle-orm";
import marketingRoutes from "./marketing";
import referralRoutes from "./referralCodes";
import { MARKETING_SEEDS } from "../db/seedMarketingUsers";
import { ensureTestBaseline, sessionHeaders } from "../test/testAuth";

describe("Marketing Users & Referral Codes Requirements", () => {
  const app = new Hono();
  app.route("/api/marketing", marketingRoutes);
  app.route("/api/referral-codes", referralRoutes);

  beforeAll(async () => {
    await ensureTestBaseline();
  }, 30000);

  it("harus memiliki 17 kode referral dan profil marketing terkait", async () => {
    const requiredCodes = MARKETING_SEEDS.map((s) => s.code);

    for (const codeStr of requiredCodes) {
      const [foundCode] = await db
        .select()
        .from(referralCodes)
        .where(eq(referralCodes.code, codeStr));

      expect(foundCode).toBeDefined();
      expect(foundCode.code).toBe(codeStr);
      expect(foundCode.marketingProfileId).toBeTruthy();

      // Check marketing profile
      const [profile] = await db
        .select()
        .from(marketingProfiles)
        .where(eq(marketingProfiles.id, foundCode.marketingProfileId!));

      expect(profile).toBeDefined();
      expect(profile.phone).toBeTruthy();

      // Check user
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, profile.userId));

      expect(user).toBeDefined();
      expect(user.role).toBe("marketing");
    }
  });

  it("marketing user dapat melihat jumlah tenant dan daftar tenant yang menggunakan kodenya di /api/marketing/me", async () => {
    const testMkt = MARKETING_SEEDS[0];
    const [sampleUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, testMkt.email));

    expect(sampleUser).toBeDefined();

    const headers = await sessionHeaders(sampleUser.id);

    // 2. Fetch /api/marketing/me
    const meRes = await app.request("/api/marketing/me", {
      headers,
    });

    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();
    expect(meJson.success).toBe(true);
    expect(meJson.data.profile).toBeDefined();
    expect(meJson.data.codes).toBeDefined();
    expect(meJson.data.codes.length).toBeGreaterThan(0);
    expect(typeof meJson.data.totalTenantsCount).toBe("number");
    expect(Array.isArray(meJson.data.tenants)).toBe(true);

    const mktCode = meJson.data.codes.find((c: any) => c.code === testMkt.code);
    expect(mktCode).toBeDefined();
    expect(typeof mktCode.tenantCount).toBe("number");
    expect(Array.isArray(mktCode.tenants)).toBe(true);
  });

  it("marketing user dapat mengakses /api/referral-codes/track dan hanya melihat kodenya sendiri", async () => {
    const testMkt = MARKETING_SEEDS[0];
    const [sampleUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, testMkt.email));

    const headers = await sessionHeaders(sampleUser.id);

    const trackRes = await app.request("/api/referral-codes/track", {
      headers,
    });

    expect(trackRes.status).toBe(200);
    const trackJson = await trackRes.json();
    expect(trackJson.success).toBe(true);
    expect(Array.isArray(trackJson.data)).toBe(true);
    for (const item of trackJson.data) {
      expect(item.code).toBe(testMkt.code);
      expect(typeof item.totalTenants).toBe("number");
      expect(Array.isArray(item.tenants)).toBe(true);
    }
  });

  it("ketika tenant menerapkan kode referral, marketing user melihat penambahan tenant di dashboardnya", async () => {
    const testMkt = MARKETING_SEEDS[1];
    // 1. Ambil tenant uji coba dan kode marketing
    const [tenant] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.id, "tenant-01"));
    expect(tenant).toBeDefined();

    const prevReferralCodeId = tenant.referralCodeId;
    const prevSource = tenant.source;

    const [mktUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, testMkt.email));
    expect(mktUser).toBeDefined();

    // 2. Hubungkan tenant ini ke kode marketing
    const [mktCode] = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.code, testMkt.code));
    expect(mktCode).toBeDefined();

    try {
      await db
        .update(tenants)
        .set({ referralCodeId: mktCode.id, source: "referral" })
        .where(eq(tenants.id, tenant.id));

      // 3. Login / query me untuk marketing user
      const mktHeaders = await sessionHeaders(mktUser.id);

      const meRes = await app.request("/api/marketing/me", {
        headers: mktHeaders,
      });

      expect(meRes.status).toBe(200);
      const meJson = await meRes.json();
      expect(meJson.success).toBe(true);

      // Total tenants count harus minimal 1
      expect(meJson.data.totalTenantsCount).toBeGreaterThanOrEqual(1);

      // Daftar tenant harus memuat tenant tersebut
      const foundTenant = meJson.data.tenants.find((t: any) => t.id === tenant.id);
      expect(foundTenant).toBeDefined();
      expect(foundTenant.outletName).toBe(tenant.outletName);
      expect(foundTenant.referralCode).toBe(testMkt.code);

      // Di dalam codes[0].tenants juga ada
      const codeObj = meJson.data.codes.find((c: any) => c.code === testMkt.code);
      expect(codeObj).toBeDefined();
      expect(codeObj.tenantCount).toBeGreaterThanOrEqual(1);
      expect(codeObj.tenants.some((t: any) => t.id === tenant.id)).toBe(true);
    } finally {
      await db
        .update(tenants)
        .set({ referralCodeId: prevReferralCodeId, source: prevSource })
        .where(eq(tenants.id, tenant.id));
    }
  });
});
