import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { Hono } from "hono";
import platformSettingsRoutes from "./platformSettings";
import { db } from "../db/index";
import { platformSettings } from "../db/schema";
import { eq } from "drizzle-orm";
import { ensureTestBaseline, sessionHeaders } from "../test/testAuth";

describe("platformSettings routes integration tests", () => {
  const app = new Hono();
  app.route("/api/platform-settings", platformSettingsRoutes);

  let adminHeaders: Record<string, string>;
  let originalSettings: typeof platformSettings.$inferSelect | undefined;

  beforeAll(async () => {
    await ensureTestBaseline();
    const [existing] = await db
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, "default"));
    originalSettings = existing;
  }, 30000);

  afterAll(async () => {
    if (originalSettings) {
      await db
        .update(platformSettings)
        .set(originalSettings)
        .where(eq(platformSettings.id, "default"));
    }
  });

  it("siapkan token admin", async () => {
    adminHeaders = await sessionHeaders("user-admin-01");
    expect(adminHeaders.Cookie).toBeDefined();
  });

  it("GET /api/platform-settings/public - publik dapat melihat info platform dan rekening", async () => {
    const res = await app.request("/api/platform-settings/public");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.platformName).toBeDefined();
  });

  it("GET /api/platform-settings - superadmin dapat melihat seluruh setting", async () => {
    const res = await app.request("/api/platform-settings", {
      headers: adminHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.id).toBeDefined();
  });

  it("PUT /api/platform-settings - superadmin dapat mengubah setting", async () => {
    const res = await app.request("/api/platform-settings", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({
        bankName: "BCA",
        bankAccountNumber: "8888999900",
        bankAccountName: "PT CLEANIQUE DIGITAL INDONESIA",
        defaultTrialDays: 7,
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.bankName).toBe("BCA");
    expect(body.data.bankAccountNumber).toBe("8888999900");
  });
});
