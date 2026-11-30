import { beforeAll, beforeEach, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { client as postgres, db } from "../db";
import { migrateOrderCash } from "../db/orderCashMigration";
import { customers, expenses, orderCashEntries, orderFinancialAudit, orders, services, shifts, tenants, users } from "../db/schema";
import { app, initializeApplication } from "../index";
import { createSession } from "./sessions";

if (process.env.PREMIUM_TEST_DATABASE !== "isolated" ||
    new URL(process.env.DATABASE_URL || "postgresql://127.0.0.1/unused").pathname !== "/cleanique_test") {
  throw new Error("Gunakan database cleanique_test yang terisolasi.");
}

const origin = "http://127.0.0.1:5000";
let branch: string, client: string, ownerId: string, staffA: string, staffB: string;
const headers = new Map<string, Record<string, string>>();
async function request(actor: string, path: string, method = "GET", body?: unknown) {
  return app.request(path, { method, headers: headers.get(actor), body: body ? JSON.stringify(body) : undefined });
}
const item = (pricePerUnit = 100000) => ({ serviceType: "Cuci QA", weightOrQty: 1, unit: "kg", pricePerUnit });
const reason = "Koreksi berdasarkan bukti transaksi QA";
async function createOrder(actor: string, values: Record<string, unknown> = {}) {
  const response = await request(actor, "/api/orders", "POST", { customerId: client, items: [item()], ...values });
  expect(response.status).toBe(200);
  return (await response.json()).data.id as string;
}
async function shiftFor(actor: string) {
  const response = await request(actor, "/api/shifts/open", "POST", { startingCash: 50000 });
  expect(response.status).toBe(200);
  return (await response.json()).data.id as string;
}
async function detail(actor: string, id: string) {
  const response = await request(actor, "/api/orders");
  expect(response.status).toBe(200);
  return (await response.json()).data.find((order: { id: string }) => order.id === id);
}
async function record(id: string, values: Record<string, unknown>, actor = ownerId) {
  return request(actor, "/api/orders/" + id + "/financial-actions", "POST", { reason, ...values });
}
async function collect(actor: string, id: string, paymentMethod = "cash") {
  return request(actor, "/api/orders/" + id + "/payment", "PATCH", { paymentStatus: "paid", paymentMethod });
}

beforeAll(() => initializeApplication(false));

beforeEach(async () => {
  headers.clear();
  branch = crypto.randomUUID();
  client = crypto.randomUUID();
  ownerId = crypto.randomUUID();
  staffA = crypto.randomUUID();
  staffB = crypto.randomUUID();
  for (const id of [ownerId, staffA, staffB]) {
    await db.insert(users).values({
      id, name: "QA " + id.slice(0, 5), email: id + "@test.invalid", passwordHash: "fixture",
      role: id === ownerId ? "tenant_owner" : "staff", tenantId: branch, tier: "premium", subscriptionUntil: "2099-12-31",
    });
  }
  await db.insert(tenants).values({
    id: branch, userId: ownerId, outletName: "Cabang QA", address: "QA", phone: "0800000000",
    tier: "premium", subscriptionUntil: "2099-12-31", enableCashierShift: "true",
  });
  await db.insert(customers).values({ id: client, tenantId: branch, name: "Pelanggan QA", phone: "" });
  await db.insert(services).values({ id: crypto.randomUUID(), tenantId: branch, name: "Cuci QA", unit: "kg", pricePerUnit: 100000 });
  for (const id of [ownerId, staffA, staffB]) {
    const session = await createSession(id);
    headers.set(id, {
      Cookie: "cleanique_session=" + session.token, "X-CSRF-Token": session.csrfToken,
      "Content-Type": "application/json", Origin: origin,
    });
  }
});

test("Kasir uses the catalog and own shift, and collection is serialized", async () => {
  const order = await createOrder(staffA);
  expect((await request(staffA, "/api/orders/" + order, "PUT", { items: [item(50000)] })).status).toBe(403);
  expect((await collect(staffA, order)).status).toBe(409);
  const drawerB = await shiftFor(staffB);
  expect((await collect(staffA, order)).status).toBe(409);
  const drawerA = await shiftFor(staffA);
  const outcomes = await Promise.all([collect(staffA, order), collect(staffA, order)]);
  expect(outcomes.map(result => result.status).sort()).toEqual([200, 409]);
  const [entry] = await db.select().from(orderCashEntries).where(eq(orderCashEntries.orderId, order));
  expect(entry).toMatchObject({ kind: "receipt", shiftId: drawerA, amount: 100000 });
  expect((await request(staffA, "/api/shifts/close", "POST", { shiftId: drawerB, actualCashTotal: 50000 })).status).toBe(403);
  const activeB = await request(staffB, "/api/shifts/active");
  expect((await activeB.json()).data.systemCashTotal).toBe(0);
  const result = await request(staffA, "/api/shifts/close", "POST", { shiftId: drawerA, actualCashTotal: 130000 });
  expect(result.status).toBe(200);
  const receivedAt = entry!.occurredAt;
  expect((await record(order, { action: "correct_receipt", amount: 80000, method: "cash", receivedAt }, staffA)).status).toBe(403);
  expect((await record(order, { action: "correct_receipt", amount: 80000, method: "cash", receivedAt })).status).toBe(200);
  const [closed] = await db.select().from(shifts).where(eq(shifts.id, drawerA));
  expect(closed).toMatchObject({ systemCashTotal: 80000, discrepancy: 0 });
  const movement = await db.select().from(orderCashEntries).where(eq(orderCashEntries.orderId, order));
  expect(movement).toHaveLength(1);
  expect(movement[0]).toMatchObject({ amount: 80000, occurredAt: receivedAt });
  const actions = await db.select().from(orderFinancialAudit).where(eq(orderFinancialAudit.orderId, order));
  expect(actions.map(action => action.action).sort()).toEqual(["correct_receipt", "payment_received"]);
  expect((await detail(staffA, order)).cashEntries).toBeUndefined();
});

test("Owner handover with credit stays unpaid until the Kasir collects", async () => {
  await shiftFor(staffB);
  const order = await createOrder(staffB);
  const route = "/api/orders/" + order + "/status";
  expect((await request(staffB, route, "PATCH", { status: "completed" })).status).toBe(403);
  expect((await request(ownerId, route, "PATCH", { status: "completed" })).status).toBe(400);
  expect((await request(ownerId, route, "PATCH", { status: "completed", reason })).status).toBe(200);
  expect(await detail(ownerId, order)).toMatchObject({ status: "completed", paymentStatus: "unpaid", cashEntries: [] });
  expect((await collect(staffB, order, "qris")).status).toBe(200);
  expect(await detail(ownerId, order)).toMatchObject({ status: "completed", paymentStatus: "paid" });
  const response = await request(staffB, "/api/shifts/active");
  expect((await response.json()).data.systemCashTotal).toBe(0);
});

test("paid cancellation preserves receipts, and full refunds affect the selected drawer", async () => {
  await shiftFor(staffB);
  const order = await createOrder(ownerId, { paymentStatus: "paid", paymentMethod: "transfer" });
  const route = "/api/orders/" + order + "/status";
  expect((await request(staffB, route, "PATCH", { status: "cancelled", reason })).status).toBe(403);
  expect((await request(ownerId, route, "PATCH", { status: "cancelled", reason })).status).toBe(200);
  expect(await detail(ownerId, order)).toMatchObject({ status: "cancelled", paymentStatus: "paid", paymentNeedsReview: false });
  const drawer = await request(staffB, "/api/shifts/active");
  const shiftId = (await drawer.json()).data.id;
  const returnedAt = new Date().toISOString();
  const input = { action: "refund", method: "cash", returnedAt, shiftId };
  expect((await record(order, input)).status).toBe(200);
  expect((await record(order, input)).status).toBe(409);
  const active = await request(staffB, "/api/shifts/active");
  expect((await active.json()).data.systemCashTotal).toBe(-100000);
  const changes = await db.select().from(orderCashEntries).where(eq(orderCashEntries.orderId, order));
  expect(changes.map(entry => entry.kind).sort()).toEqual(["receipt", "refund"]);
  expect((await request(ownerId, "/api/orders/" + order, "DELETE")).status).toBe(409);
  const replacement = await createOrder(ownerId, { replacesOrderId: order, items: [item(80000)] });
  expect((await request(ownerId, "/api/orders", "POST", { customerId: client, replacesOrderId: order, items: [item(80000)] })).status).toBe(409);
  expect(await detail(ownerId, replacement)).toMatchObject({ replacesOrderId: order, totalAmount: 80000, paymentStatus: "unpaid" });
});

test("legacy ambiguous payments go to review, and refunds and manual cash agree with statistics", async () => {
  const id = crypto.randomUUID();
  await db.insert(orders).values({
    id, tenantId: branch, customerId: client, invoiceNo: "QA-LEGACY-" + id, serviceType: "Cuci QA",
    weightOrQty: 1, pricePerUnit: 35000, totalAmount: 35000, status: "cancelled", paymentStatus: "paid",
    paymentMethod: "cash",
  });
  await migrateOrderCash(postgres);
  expect(await detail(ownerId, id)).toMatchObject({ paymentNeedsReview: true, cashEntries: [] });
  await createOrder(ownerId, { paymentStatus: "paid", paymentMethod: "transfer", items: [item(20000)] });
  const refunded = await createOrder(ownerId, { paymentStatus: "paid", paymentMethod: "transfer" });
  expect((await record(refunded, { action: "refund", method: "transfer", returnedAt: new Date().toISOString() })).status).toBe(200);
  await db.insert(expenses).values([
    { id: crypto.randomUUID(), tenantId: branch, type: "income", category: "Pemasukan", notes: "QA", amount: 100000 },
    { id: crypto.randomUUID(), tenantId: branch, type: "expense", category: "Biaya", notes: "QA", amount: 30000 },
  ]);
  const response = await request(ownerId, "/api/stats/cashflow");
  expect(response.status).toBe(200);
  expect((await response.json()).data).toMatchObject({
    totalIncome: 220000, totalExpense: 130000, netProfit: 90000, paymentReviewCount: 1, pendingPaymentAmount: 0,
  });
  expect((await record(id, { action: "confirm_unpaid" })).status).toBe(200);
  expect(await detail(ownerId, id)).toMatchObject({ paymentNeedsReview: false, paymentStatus: "unpaid", cashEntries: [] });
  const history = await db.select().from(orderFinancialAudit).where(and(eq(orderFinancialAudit.orderId, id), eq(orderFinancialAudit.actorId, ownerId)));
  expect(history).toHaveLength(1);
});
