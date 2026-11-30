import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { Hono } from "hono";
import { authMiddleware } from "./auth";
import { requireRole, requireTenantAccess } from "./rbac";
import { db } from "../db/index";
import { tenants, users } from "../db/schema";
import { cleanupTestEntities, ensureTestBaseline, sessionHeaders } from "../test/testAuth";

describe("rbac middleware (requireRole & requireTenantAccess)", () => {
  const testUserIds = ["rbac-admin", "rbac-owner", "rbac-staff"];
  const testTenantIds = ["rbac-tenant-01"];
  let adminHeaders: Record<string, string>;
  let staffHeaders: Record<string, string>;
  let ownerHeaders: Record<string, string>;

  beforeAll(async () => {
    await ensureTestBaseline();
    await cleanupTestEntities({ userIds: testUserIds, tenantIds: testTenantIds });

    const passHash = await Bun.password.hash("RbacTest!2026", {
      algorithm: "bcrypt",
      cost: 4,
    });
    const futureDate = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);

    await db.insert(users).values([
      {
        id: "rbac-admin",
        name: "RBAC Admin",
        email: "rbac-admin@test.com",
        passwordHash: passHash,
        role: "superadmin",
        status: "active",
        tier: "pro",
      },
      {
        id: "rbac-owner",
        name: "RBAC Owner",
        email: "rbac-owner@test.com",
        passwordHash: passHash,
        role: "tenant_owner",
        status: "active",
        tenantId: "rbac-tenant-01",
        tier: "premium",
        subscriptionUntil: futureDate,
      },
      {
        id: "rbac-staff",
        name: "RBAC Staff",
        email: "rbac-staff@test.com",
        passwordHash: passHash,
        role: "staff",
        status: "active",
        tenantId: "rbac-tenant-01",
        tier: "premium",
        subscriptionUntil: futureDate,
      },
    ]);

    await db.insert(tenants).values({
      id: "rbac-tenant-01",
      userId: "rbac-owner",
      outletName: "RBAC Laundry",
      phone: "08120000099",
      address: "Jl. RBAC",
      status: "active",
      tier: "premium",
      subscriptionUntil: futureDate,
    });

    adminHeaders = await sessionHeaders("rbac-admin");
    staffHeaders = await sessionHeaders("rbac-staff");
    ownerHeaders = await sessionHeaders("rbac-owner");
  }, 30000);

  afterAll(async () => {
    await cleanupTestEntities({ userIds: testUserIds, tenantIds: testTenantIds });
  });

  it("requireRole mengizinkan role yang sesuai", async () => {
    const app = new Hono();
    app.use("*", authMiddleware);
    app.get("/admin-only", requireRole(["superadmin"]), (c) => c.json({ ok: true }));

    const res = await app.request("/admin-only", {
      headers: adminHeaders,
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
  });

  it("requireRole menolak role yang tidak diizinkan dengan 403", async () => {
    const app = new Hono();
    app.use("*", authMiddleware);
    app.get("/admin-only", requireRole(["superadmin"]), (c) => c.json({ ok: true }));

    const res = await app.request("/admin-only", {
      headers: staffHeaders,
    });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("requireTenantAccess mengizinkan superadmin ke tenant mana pun", async () => {
    const app = new Hono();
    app.use("*", authMiddleware);
    app.get("/outlet/:tenantId", requireTenantAccess(), (c) => c.json({ ok: true }));

    const res = await app.request("/outlet/tenant-999", {
      headers: adminHeaders,
    });

    expect(res.status).toBe(200);
  });

  it("requireTenantAccess mengizinkan tenant_owner jika tenantId cocok", async () => {
    const app = new Hono();
    app.use("*", authMiddleware);
    app.get("/outlet/:tenantId", requireTenantAccess(), (c) => c.json({ ok: true }));

    const res = await app.request("/outlet/rbac-tenant-01", {
      headers: ownerHeaders,
    });

    expect(res.status).toBe(200);
  });

  it("requireTenantAccess menolak jika tenantId berbeda (cross-tenant isolation)", async () => {
    const app = new Hono();
    app.use("*", authMiddleware);
    app.get("/outlet/:tenantId", requireTenantAccess(), (c) => c.json({ ok: true }));

    const res = await app.request("/outlet/rbac-tenant-02", {
      headers: ownerHeaders,
    });

    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.success).toBe(false);
  });
});
