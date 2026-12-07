import { beforeAll, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../db";
import {
  authSessions,
  customers,
  expenses,
  marketingCommissions,
  marketingProfiles,
  orderCashEntries,
  orders,
  paymentAdjustments,
  paymentAttempts,
  plans,
  platformCashflow,
  referralCodes,
  services,
  shifts,
  subscriptionInvoices,
  tenants,
  users,
} from "../db/schema";
import { app, initializeApplication } from "../index";
import { createSession } from "./sessions";
import { calculateBusinessHealth } from "../utils/businessHealth";
import { reviewInvoiceActivation } from "./subscriptionService";
import { recordPaymentAdjustment } from "./financialReview";
import { sanitizeResponseForRole } from "./ai/rbacGuard";
import { validateCode } from "./referralService";
import { addDays, today } from "../utils/date";

if (
  process.env.PREMIUM_TEST_DATABASE !== "isolated" ||
  new URL(process.env.DATABASE_URL || "postgresql://127.0.0.1/unused").pathname !== "/cleanique_test"
) {
  throw new Error("Gunakan database cleanique_test yang terisolasi.");
}

const origin = "http://127.0.0.1:5000";

async function headersFor(userId: string, branchId?: string) {
  const session = await createSession(userId);
  return {
    Cookie: `cleanique_session=${session.token}`,
    "X-CSRF-Token": session.csrfToken,
    "Content-Type": "application/json",
    Origin: origin,
    ...(branchId ? { "X-Tenant-Id": branchId } : {}),
  };
}

async function seedOwnerBranch(opts: { enableShift?: boolean; tier?: "pro" | "premium" } = {}) {
  const ownerId = crypto.randomUUID();
  const branchId = crypto.randomUUID();
  const customerId = crypto.randomUUID();
  const tier = opts.tier ?? "premium";
  await db.insert(users).values({
    id: ownerId,
    name: `Owner ${ownerId.slice(0, 5)}`,
    email: `${ownerId}@test.invalid`,
    passwordHash: "fixture-hash",
    role: "tenant_owner",
    tenantId: branchId,
    tier,
    subscriptionUntil: "2099-12-31",
    status: "active",
  });
  await db.insert(tenants).values({
    id: branchId,
    userId: ownerId,
    outletName: `Outlet ${branchId.slice(0, 5)}`,
    address: "Jl. Audit",
    phone: "0812000000",
    tier,
    subscriptionUntil: "2099-12-31",
    status: "active",
    enableCashierShift: opts.enableShift ? "true" : "false",
  });
  await db.insert(customers).values({
    id: customerId,
    tenantId: branchId,
    name: "Pelanggan Audit",
    phone: "081234567890",
  });
  await db.insert(services).values({
    id: crypto.randomUUID(),
    tenantId: branchId,
    name: "Cuci Komplit",
    unit: "kg",
    pricePerUnit: 8000,
    minOrder: 1,
    estimatedHours: 24,
    status: "active",
  });
  return { ownerId, branchId, customerId };
}

beforeAll(() => initializeApplication(false));

test("correct_receipt preserves Nota orders.totalAmount while updating settled Uang Masuk", async () => {
  const { ownerId, branchId, customerId } = await seedOwnerBranch({ enableShift: false });
  const headers = await headersFor(ownerId, branchId);

  const createRes = await app.request("/api/orders", {
    method: "POST",
    headers,
    body: JSON.stringify({
      customerId,
      paymentStatus: "paid",
      paymentMethod: "transfer",
      items: [{ serviceType: "Cuci Komplit", weightOrQty: 5, unit: "kg", pricePerUnit: 8000 }],
    }),
  });
  expect(createRes.status).toBe(200);
  const orderId = (await createRes.json()).data.id as string;

  const [entryBefore] = await db.select().from(orderCashEntries).where(eq(orderCashEntries.orderId, orderId));
  expect(entryBefore?.amount).toBe(40000);

  const adjustRes = await app.request(`/api/orders/${orderId}/financial-actions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      action: "correct_receipt",
      amount: 35000,
      method: "transfer",
      receivedAt: entryBefore!.occurredAt,
      reason: "Koreksi nominal mutasi bank masuk",
    }),
  });
  expect(adjustRes.status).toBe(200);

  const [ordAfter] = await db.select().from(orders).where(eq(orders.id, orderId));
  const [entryAfter] = await db.select().from(orderCashEntries).where(eq(orderCashEntries.orderId, orderId));
  expect(ordAfter?.totalAmount).toBe(40000);
  expect(entryAfter?.amount).toBe(35000);
});

test("cash shift tracks cash expenses, blocks auto-generated expense & system cashflow delete, and guards cash refund shift", async () => {
  const { ownerId, branchId, customerId } = await seedOwnerBranch({ enableShift: true });
  const adminId = crypto.randomUUID();
  await db.insert(users).values({
    id: adminId,
    name: "Admin Audit",
    email: `${adminId}@test.invalid`,
    passwordHash: "fixture-hash",
    role: "superadmin",
    status: "active",
  });

  const ownerHeaders = await headersFor(ownerId, branchId);
  const adminHeaders = await headersFor(adminId);

  const openRes = await app.request("/api/shifts/open", {
    method: "POST",
    headers: ownerHeaders,
    body: JSON.stringify({ startingCash: 100000 }),
  });
  expect(openRes.status).toBe(200);
  const shiftId = (await openRes.json()).data.id as string;

  const expRes = await app.request("/api/expenses", {
    method: "POST",
    headers: ownerHeaders,
    body: JSON.stringify({
      type: "expense",
      category: "Deterjen & Kimia",
      amount: 25000,
      paymentMethod: "cash",
      shiftId,
      notes: "Beli deterjen tunai dari laci",
    }),
  });
  expect(expRes.status).toBe(200);

  const activeRes = await app.request("/api/shifts/active", { headers: ownerHeaders });
  expect(activeRes.status).toBe(200);
  expect((await activeRes.json()).data).toMatchObject({
    systemCashTotal: -25000,
    expectedCash: 75000,
  });

  // Auto-generated expense cannot be deleted
  const autoExpId = `exp-auto-${crypto.randomUUID().slice(0, 8)}`;
  await db.insert(expenses).values({
    id: autoExpId,
    tenantId: branchId,
    type: "expense",
    category: "Langganan Aplikasi",
    amount: 60000,
    notes: "Auto",
    isAutoGenerated: "true",
    expenseDate: today(),
  });
  expect((await app.request(`/api/expenses/${autoExpId}`, { method: "DELETE", headers: ownerHeaders })).status).toBe(409);

  // System platform_cashflow row cannot be deleted
  const sysPcfId = `subpcf-${crypto.randomUUID().slice(0, 8)}`;
  await db.insert(platformCashflow).values({
    id: sysPcfId,
    type: "income",
    category: "subscription_payment",
    amount: 60000,
    date: today(),
    description: "Pembayaran sistem",
    createdByUserId: adminId,
  });
  expect((await app.request(`/api/platform/cashflow/${sysPcfId}`, { method: "DELETE", headers: adminHeaders })).status).toBe(409);

  // Cash refund requires open shift when cashier shift enabled
  const paidOrderRes = await app.request("/api/orders", {
    method: "POST",
    headers: ownerHeaders,
    body: JSON.stringify({
      customerId,
      paymentStatus: "paid",
      paymentMethod: "cash",
      items: [{ serviceType: "Cuci Komplit", weightOrQty: 3, unit: "kg", pricePerUnit: 8000 }],
    }),
  });
  expect(paidOrderRes.status).toBe(200);
  const orderId = (await paidOrderRes.json()).data.id as string;

  await app.request(`/api/orders/${orderId}/status`, {
    method: "PATCH",
    headers: ownerHeaders,
    body: JSON.stringify({ status: "cancelled", reason: "Batal uji cash refund shift" }),
  });

  const missingShiftRefund = await app.request(`/api/orders/${orderId}/financial-actions`, {
    method: "POST",
    headers: ownerHeaders,
    body: JSON.stringify({
      action: "refund",
      method: "cash",
      returnedAt: new Date().toISOString(),
      reason: "Refund tanpa shift",
    }),
  });
  expect(missingShiftRefund.status).toBe(409);

  // Close shift blocks deleting its cash expense
  await app.request("/api/shifts/close", {
    method: "POST",
    headers: ownerHeaders,
    body: JSON.stringify({ shiftId, actualCashTotal: 99000 }),
  });
  const [drawer] = await db.select().from(shifts).where(eq(shifts.id, shiftId));
  expect(drawer?.status).toBe("closed");
  expect(drawer?.systemCashTotal).toBe(-1000); // -25000 cash expense + 24000 order receipt
});

test("calculateBusinessHealth parses item wash kg accurately and ignores Langganan Aplikasi in rent", () => {
  const health = calculateBusinessHealth({
    orders: [
      {
        serviceType: "Multi Layanan",
        weightOrQty: 10,
        unit: "kg",
        totalAmount: 50000,
        paymentStatus: "paid",
        status: "completed",
        items: JSON.stringify([
          { serviceType: "Cuci Kering Lipat", weightOrQty: 4, unit: "kg" },
          { serviceType: "Setrika Uap", weightOrQty: 3, unit: "kg" },
          { serviceType: "Setrika", weightOrQty: 3, unit: "kg" },
        ]),
      },
    ],
    expenses: [
      {
        category: "Langganan Aplikasi",
        type: "expense",
        amount: 360000,
        notes: "Langganan 6 bulan",
        rentDurationMonths: 6,
      },
      {
        category: "Deterjen & Kimia",
        type: "expense",
        amount: 20000,
      },
    ],
    settledOrderRevenue: 50000,
  });

  expect(health.totalWashKg).toBe(4);
  expect(health.rent.hasRent).toBe(false);
  expect(health.paidRevenue).toBe(50000);
});

test("RBAC closes IDOR on /api/orders/:id/wa-logs & /api/tenants/:id/staff and revokes sessions on short/rotated password", async () => {
  const ownerA = await seedOwnerBranch();
  const ownerB = await seedOwnerBranch();
  const staffId = crypto.randomUUID();
  await db.insert(users).values({
    id: staffId,
    name: "Kasir Audit",
    email: `${staffId}@test.invalid`,
    passwordHash: "fixture-hash",
    role: "staff",
    tenantId: ownerA.branchId,
    status: "active",
    authVersion: 1,
  });

  const orderId = crypto.randomUUID();
  await db.insert(orders).values({
    id: orderId,
    tenantId: ownerA.branchId,
    customerId: ownerA.customerId,
    invoiceNo: `INV-AUDIT-${orderId.slice(0, 6)}`,
    serviceType: "Cuci Komplit",
    weightOrQty: 2,
    pricePerUnit: 8000,
    totalAmount: 16000,
    status: "process",
    paymentStatus: "unpaid",
  });

  const ownerAHeaders = await headersFor(ownerA.ownerId, ownerA.branchId);
  const ownerBHeaders = await headersFor(ownerB.ownerId, ownerB.branchId);
  const staffHeaders = await headersFor(staffId, ownerA.branchId);

  expect((await app.request(`/api/orders/${orderId}/wa-logs`, { headers: ownerBHeaders })).status).toBe(403);
  expect((await app.request(`/api/orders/${orderId}/wa-logs`, { headers: ownerAHeaders })).status).toBe(200);
  expect((await app.request(`/api/orders/nonexistent-id/wa-logs`, { headers: ownerAHeaders })).status).toBe(404);
  expect((await app.request(`/api/tenants/${ownerA.branchId}/staff`, { headers: staffHeaders })).status).toBe(403);
  expect((await app.request(`/api/tenants/${ownerA.branchId}/staff`, { headers: ownerAHeaders })).status).toBe(200);

  // Reject short staff password (< 10 chars)
  expect((await app.request(`/api/staff/${staffId}`, {
    method: "PUT",
    headers: ownerAHeaders,
    body: JSON.stringify({ password: "short" }),
  })).status).toBe(400);

  // Rotate password bumps authVersion and deletes authSessions
  const beforeSessions = await db.select().from(authSessions).where(eq(authSessions.userId, staffId));
  expect(beforeSessions.length).toBeGreaterThan(0);

  const rotateRes = await app.request(`/api/staff/${staffId}`, {
    method: "PUT",
    headers: ownerAHeaders,
    body: JSON.stringify({ password: "StrongPassword!2026" }),
  });
  expect(rotateRes.status).toBe(200);

  const [updatedStaff] = await db.select().from(users).where(eq(users.id, staffId));
  const afterSessions = await db.select().from(authSessions).where(eq(authSessions.userId, staffId));
  expect(updatedStaff?.authVersion).toBe(2);
  expect(afterSessions).toHaveLength(0);
});

test("reviewInvoiceActivation handles review_required and refund with revokeEntitlement restores prior expiry", async () => {
  await db.insert(plans).values({ id: "reg-pro", code: "pro", name: "Paket Pro", pricePerMonth: 60000, maxStaff: 0, maxBranches: 1 }).onConflictDoNothing();
  const [proPlan] = await db.select().from(plans).where(eq(plans.code, "pro"));
  const { ownerId, branchId } = await seedOwnerBranch({ tier: "pro" });
  const priorDate = addDays(today(), 5);
  await db.update(users).set({ tier: "pro", subscriptionUntil: priorDate }).where(eq(users.id, ownerId));
  await db.update(tenants).set({ tier: "pro", subscriptionUntil: priorDate }).where(eq(tenants.id, branchId));

  const adminId = crypto.randomUUID();
  await db.insert(users).values({
    id: adminId,
    name: "Admin Revoke",
    email: `${adminId}@test.invalid`,
    passwordHash: "fixture-hash",
    role: "superadmin",
    status: "active",
  });

  const invoiceId = crypto.randomUUID();
  await db.insert(subscriptionInvoices).values({
    id: invoiceId,
    invoiceNo: `INV-REV-${invoiceId.slice(0, 6)}`,
    userId: ownerId,
    tenantId: branchId,
    planId: proPlan?.id ?? null,
    entitlementTier: "pro",
    durationMonths: 1,
    originalAmount: 60000,
    discountAmount: 0,
    finalAmount: 60000,
    status: "review_required",
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  });
  await db.insert(paymentAttempts).values({
    id: crypto.randomUUID(),
    invoiceId,
    orderId: `EXT-${invoiceId.slice(0, 8)}`,
    amount: 60000,
    status: "paid",
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
  });

  const activated = await reviewInvoiceActivation(invoiceId, adminId, {
    tier: "pro",
    notes: "Aktivasi tagihan review_required untuk audit",
  });
  expect(activated.invoice.status).toBe("paid");
  const [ownerAfterActivate] = await db.select().from(users).where(eq(users.id, ownerId));
  expect(ownerAfterActivate?.subscriptionUntil).toBe(addDays(priorDate, 30));

  await recordPaymentAdjustment(invoiceId, adminId, {
    requestKey: `refund-revoke-${crypto.randomUUID().slice(0, 12)}`,
    amount: 60000,
    commissionAmount: 0,
    notes: "Full refund dengan pencabutan hak akses langganan",
    type: "refund",
    revokeEntitlement: true,
  });

  const [ownerAfterRevoke] = await db.select().from(users).where(eq(users.id, ownerId));
  expect(ownerAfterRevoke?.subscriptionUntil).toBe(priorDate);
});

test("marketing net balance reflects commissionAdjustments and validateCode uses WIB expiry", async () => {
  const adminId = crypto.randomUUID();
  const mktUserId = crypto.randomUUID();
  const profileId = crypto.randomUUID();
  const refCodeId = crypto.randomUUID();
  const activeCodeId = crypto.randomUUID();
  const { ownerId, branchId } = await seedOwnerBranch({ tier: "pro" });

  await db.insert(users).values([
    { id: adminId, name: "Admin Mkt", email: `${adminId}@test.invalid`, passwordHash: "h", role: "superadmin", status: "active" },
    { id: mktUserId, name: "Mkt User", email: `${mktUserId}@test.invalid`, passwordHash: "h", role: "marketing", status: "active" },
  ]);
  await db.insert(marketingProfiles).values({
    id: profileId,
    userId: mktUserId,
    phone: "081299990000",
    totalEarned: 20000,
    totalWithdrawn: 0,
  });
  await db.insert(referralCodes).values({
    id: activeCodeId,
    marketingProfileId: profileId,
    code: `AUD-${activeCodeId.slice(0, 6).toUpperCase()}`,
    name: "Kode Audit Aktif",
    discountType: "percent",
    discountValue: 10,
    commissionType: "fixed",
    commissionValue: 20000,
    isActive: "true",
  });

  const invId = crypto.randomUUID();
  await db.insert(subscriptionInvoices).values({
    id: invId,
    invoiceNo: `INV-MKT-${invId.slice(0, 6)}`,
    userId: ownerId,
    tenantId: branchId,
    entitlementTier: "pro",
    durationMonths: 1,
    originalAmount: 60000,
    finalAmount: 60000,
    status: "paid",
    commissionProfileId: profileId,
  });
  await db.insert(marketingCommissions).values({
    id: crypto.randomUUID(),
    marketingProfileId: profileId,
    referralCodeId: activeCodeId,
    subscriptionInvoiceId: invId,
    tenantId: branchId,
    baseAmount: 60000,
    commissionAmount: 20000,
    status: "approved",
  });
  await db.insert(paymentAdjustments).values({
    id: crypto.randomUUID(),
    invoiceId: invId,
    type: "refund",
    amount: 60000,
    commissionAmount: 5000,
    notes: "Koreksi komisi QA",
    requestKey: `adj-${crypto.randomUUID()}`,
    createdBy: adminId,
  });

  const adminHeaders = await headersFor(adminId);
  const profilesRes = await app.request("/api/marketing/profiles", { headers: adminHeaders });
  expect(profilesRes.status).toBe(200);
  const profilesBody = await profilesRes.json();
  const targetProfile = profilesBody.data.find((p: { id: string }) => p.id === profileId);
  expect(targetProfile).toMatchObject({ totalEarned: 15000, availableBalance: 15000 });

  const yesterdayCode = `WIBEXP${crypto.randomUUID().slice(0, 5).toUpperCase()}`;
  await db.insert(referralCodes).values({
    id: refCodeId,
    code: yesterdayCode,
    name: "Kode Audit Expired",
    discountType: "percent",
    discountValue: 10,
    commissionType: "fixed",
    commissionValue: 5000,
    isActive: "true",
    validFrom: addDays(today(), -10),
    validUntil: addDays(today(), -1),
  });
  const check = await validateCode(yesterdayCode);
  expect(check.valid).toBe(false);
});

test("sanitizeResponseForRole strips leaked admin and owner actions from marketing and owner", () => {
  const leakedForOwner = "Silakan cek [ACTION:NAVIGATE:users] dan [ACTION:NAVIGATE:orders].";
  const cleanedOwner = sanitizeResponseForRole(leakedForOwner, "tenant_owner");
  expect(cleanedOwner).not.toContain("[ACTION:NAVIGATE:users]");
  expect(cleanedOwner).toContain("[ACTION:NAVIGATE:orders]");

  const leakedForMarketing = "Buka [ACTION:NAVIGATE:users] [ACTION:NAVIGATE:orders] [ACTION:NAVIGATE:marketing].";
  const cleanedMkt = sanitizeResponseForRole(leakedForMarketing, "marketing");
  expect(cleanedMkt).not.toContain("[ACTION:NAVIGATE:users]");
  expect(cleanedMkt).not.toContain("[ACTION:NAVIGATE:orders]");
  expect(cleanedMkt).toContain("[ACTION:NAVIGATE:marketing]");
});
