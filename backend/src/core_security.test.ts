import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import { app, initializeApplication } from "./index";
import { db } from "./db/index";
import { tenants, users } from "./db/schema";
import { cleanupTestEntities, ensureTestBaseline, sessionHeaders } from "./test/testAuth";

describe("Core API Security & Authentication Tests (P0 Hardening)", () => {
  let tenantOwnerHeadersA: Record<string, string>;
  let tenantOwnerHeadersB: Record<string, string>;
  let staffHeadersA: Record<string, string>;

  const testUserIds = [
    "user-superadmin-sec",
    "user-owner-a",
    "user-owner-b",
    "user-staff-a",
  ];
  const testTenantIds = ["tenant-sec-a", "tenant-sec-b"];

  beforeAll(async () => {
    await ensureTestBaseline();
    await initializeApplication(false);
    await cleanupTestEntities({ userIds: testUserIds, tenantIds: testTenantIds });

    const passHash = await Bun.password.hash("SecTest!2026", {
      algorithm: "bcrypt",
      cost: 4,
    });
    const futureDate = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);

    await db.insert(users).values([
      {
        id: "user-superadmin-sec",
        name: "Sec Admin",
        email: "sec-admin@test.com",
        passwordHash: passHash,
        role: "superadmin",
        status: "active",
        tier: "pro",
      },
      {
        id: "user-owner-a",
        name: "Sec Owner A",
        email: "sec-owner-a@test.com",
        passwordHash: passHash,
        role: "tenant_owner",
        status: "active",
        tenantId: "tenant-sec-a",
        tier: "premium",
        subscriptionUntil: futureDate,
      },
      {
        id: "user-owner-b",
        name: "Sec Owner B",
        email: "sec-owner-b@test.com",
        passwordHash: passHash,
        role: "tenant_owner",
        status: "active",
        tenantId: "tenant-sec-b",
        tier: "pro",
        subscriptionUntil: futureDate,
      },
      {
        id: "user-staff-a",
        name: "Sec Staff A",
        email: "sec-staff-a@test.com",
        passwordHash: passHash,
        role: "staff",
        status: "active",
        tenantId: "tenant-sec-a",
        tier: "premium",
        subscriptionUntil: futureDate,
      },
    ]);

    await db.insert(tenants).values([
      {
        id: "tenant-sec-a",
        userId: "user-owner-a",
        outletName: "Sec Laundry A",
        phone: "08120000001",
        address: "Jl. Sec A",
        status: "active",
        tier: "premium",
        subscriptionUntil: futureDate,
      },
      {
        id: "tenant-sec-b",
        userId: "user-owner-b",
        outletName: "Sec Laundry B",
        phone: "08120000002",
        address: "Jl. Sec B",
        status: "active",
        tier: "pro",
        subscriptionUntil: futureDate,
      },
    ]);

    tenantOwnerHeadersA = await sessionHeaders("user-owner-a");
    tenantOwnerHeadersB = await sessionHeaders("user-owner-b");
    staffHeadersA = await sessionHeaders("user-staff-a");
  }, 30000);

  afterAll(async () => {
    await cleanupTestEntities({ userIds: testUserIds, tenantIds: testTenantIds });
  });

  describe("1. Public vs Protected Endpoints (Zero Auth Prevention)", () => {
    it("Public: GET /api/health should return 200 without token", async () => {
      const res = await app.request("/api/health");
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.status).toBe("ok");
    });

    it("Protected: GET /api/orders without token must return 401", async () => {
      const res = await app.request("/api/orders");
      expect(res.status).toBe(401);
    });

    it("Protected: POST /api/orders without token must return 401", async () => {
      const res = await app.request("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId: "cust-1", totalAmount: 50000 }),
      });
      expect(res.status).toBe(401);
    });

    it("Protected: GET /api/customers without token must return 401", async () => {
      const res = await app.request("/api/customers");
      expect(res.status).toBe(401);
    });

    it("Protected: GET /api/tenants without token must return 401", async () => {
      const res = await app.request("/api/tenants");
      expect(res.status).toBe(401);
    });

    it("Protected: GET /api/users without token must return 401", async () => {
      const res = await app.request("/api/users");
      expect(res.status).toBe(401);
    });

    it("Protected: GET /api/expenses without token must return 401", async () => {
      const res = await app.request("/api/expenses");
      expect(res.status).toBe(401);
    });

    it("Protected: GET /api/stats/cashflow without token must return 401", async () => {
      const res = await app.request("/api/stats/cashflow");
      expect(res.status).toBe(401);
    });

    it("Protected: POST /api/users/some-id/reset-password without token must return 401", async () => {
      const res = await app.request("/api/users/some-id/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: "hacked" }),
      });
      expect(res.status).toBe(401);
    });

    it("Protected: POST /api/users/some-id/extend without token must return 401", async () => {
      const res = await app.request("/api/users/some-id/extend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ days: 365 }),
      });
      expect(res.status).toBe(401);
    });
  });

  describe("2. WhatsApp Gateway Hardening (Open Relay Prevention)", () => {
    it("Protected: POST /api/whatsapp/send without token must return 401", async () => {
      const res = await app.request("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: "08123456789",
          message: "spam message",
          tenantId: "tenant-sec-a",
        }),
      });
      expect(res.status).toBe(401);
    });

    it("Protected: POST /api/whatsapp/disconnect without token must return 401", async () => {
      const res = await app.request("/api/whatsapp/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantId: "tenant-sec-a" }),
      });
      expect(res.status).toBe(401);
    });

    it("BOLA / Cross-tenant: Tenant Owner B cannot send WA using Tenant A's session", async () => {
      const res = await app.request("/api/whatsapp/send", {
        method: "POST",
        headers: tenantOwnerHeadersB,
        body: JSON.stringify({
          phone: "08123456789",
          message: "test message",
          tenantId: "tenant-sec-a",
        }),
      });
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.success).toBe(false);
    });

    it("RBAC: Staff cannot alter WhatsApp mode (/mode)", async () => {
      const res = await app.request("/api/whatsapp/mode", {
        method: "PATCH",
        headers: staffHeadersA,
        body: JSON.stringify({
          tenantId: "tenant-sec-a",
          waMode: "baileys",
        }),
      });
      expect(res.status).toBe(403);
    });
  });

  describe("3. Role-Based Access Control (RBAC)", () => {
    it("Staff cannot access confidential expenses (GET /api/expenses)", async () => {
      const res = await app.request("/api/expenses", {
        headers: staffHeadersA,
      });
      expect(res.status).toBe(403);
    });

    it("Staff cannot access cashflow statistics (GET /api/stats/cashflow)", async () => {
      const res = await app.request("/api/stats/cashflow", {
        headers: staffHeadersA,
      });
      expect(res.status).toBe(403);
    });

    it("Staff cannot delete an order (DELETE /api/orders/:id)", async () => {
      const res = await app.request("/api/orders/ord-fake-id", {
        method: "DELETE",
        headers: staffHeadersA,
      });
      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.message).toContain("Staff");
    });

    it("Staff cannot access all tenants list (GET /api/tenants)", async () => {
      const res = await app.request("/api/tenants", {
        headers: staffHeadersA,
      });
      expect(res.status).toBe(403);
    });

    it("Tenant Owner cannot access all tenants list (GET /api/tenants)", async () => {
      const res = await app.request("/api/tenants", {
        headers: tenantOwnerHeadersA,
      });
      expect(res.status).toBe(403);
    });

    it("Tenant Owner cannot extend subscription (POST /api/users/:id/extend)", async () => {
      const res = await app.request("/api/users/user-owner-a/extend", {
        method: "POST",
        headers: tenantOwnerHeadersA,
        body: JSON.stringify({ days: 30 }),
      });
      expect(res.status).toBe(403);
    });
  });
});
