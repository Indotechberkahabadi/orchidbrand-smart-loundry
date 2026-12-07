import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { orderCashEntries, orderFinancialAudit, orders, shifts, tenants, expenses } from "../db/schema";

export const orderPaymentMethod = z.enum(["cash", "qris", "transfer", "ewallet"]);
export const financialReason = z.string().trim().min(3).max(1000);
export const rupiahAmount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const recordedAt = z.iso.datetime({ offset: true });
export type OrderPaymentMethod = z.infer<typeof orderPaymentMethod>;
export type OrderTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type OrderRecord = typeof orders.$inferSelect;
export type OrderCashEntry = typeof orderCashEntries.$inferSelect;
type ShiftRecord = typeof shifts.$inferSelect;

interface OrderActor {
  userId: string;
  tenantId: string | null;
  role: string;
}

export class OrderError extends Error {
  constructor(message: string, readonly status: 400 | 403 | 404 | 409 = 409) {
    super(message);
  }
}

export function requireOrderOwner(actor: OrderActor) {
  if (actor.role !== "tenant_owner") throw new OrderError("Aksi ini hanya dapat dilakukan Owner Cabang.", 403);
}

export async function lockOrder(tx: OrderTransaction, id: string, actor: OrderActor) {
  const [order] = await tx.select().from(orders).where(and(
    eq(orders.id, id), actor.role === "superadmin" ? undefined : eq(orders.tenantId, actor.tenantId || ""),
  )).for("update");
  if (!order) throw new OrderError("Pesanan tidak ditemukan.", 404);
  return order;
}

export function legacyReceipt(order: OrderRecord): OrderCashEntry | undefined {
  if (order.paymentStatus !== "paid" || order.status === "cancelled" || !order.paidAt) return;
  const occurredAt = recordedAt.safeParse(order.paidAt);
  const method = orderPaymentMethod.safeParse(order.paymentMethod);
  if (!occurredAt.success || !method.success || !rupiahAmount.safeParse(order.totalAmount).success) return;
  return {
    id: order.id + ":receipt", orderId: order.id, tenantId: order.tenantId, kind: "receipt",
    amount: order.totalAmount, method: method.data, occurredAt: new Date(occurredAt.data).toISOString(),
    shiftId: order.paidShiftId,
  };
}

export function orderCashState(order: OrderRecord, entries: OrderCashEntry[]) {
  const receipt = entries.find(entry => entry.kind === "receipt") || legacyReceipt(order);
  const refund = entries.find(entry => entry.kind === "refund");
  return {
    receipt,
    refund,
    paymentNeedsReview: order.paymentStatus === "paid" && !receipt,
    cashEntries: [receipt, refund].filter((entry): entry is OrderCashEntry => !!entry),
  };
}

export async function cashEntriesByOrder(tenantId: string | null) {
  const rows = await db.select().from(orderCashEntries)
    .where(tenantId ? eq(orderCashEntries.tenantId, tenantId) : undefined);
  const entries = new Map<string, OrderCashEntry[]>();
  for (const row of rows) {
    const group = entries.get(row.orderId) || [];
    group.push(row);
    entries.set(row.orderId, group);
  }
  return entries;
}

export async function orderCashInTransaction(tx: OrderTransaction, order: OrderRecord) {
  const entries = await tx.select().from(orderCashEntries).where(eq(orderCashEntries.orderId, order.id));
  return orderCashState(order, entries);
}

export async function auditOrder(
  tx: OrderTransaction,
  order: Pick<OrderRecord, "id">,
  actor: OrderActor,
  action: string,
  reason: string,
  beforeState: unknown,
  afterState: unknown,
) {
  await tx.insert(orderFinancialAudit).values({
    id: crypto.randomUUID(), orderId: order.id, actorId: actor.userId, action, reason,
    beforeState, afterState, createdAt: new Date().toISOString(),
  });
}

export async function selectReceiptShift(tx: OrderTransaction, tenantId: string, actor: OrderActor) {
  const [shift] = await tx.select().from(shifts).where(and(
    eq(shifts.tenantId, tenantId), eq(shifts.userId, actor.userId), eq(shifts.status, "open"),
  )).orderBy(desc(shifts.openedAt)).limit(1).for("update");
  if (!shift && actor.role === "staff") {
    const [branch] = await tx.select({ required: tenants.enableCashierShift }).from(tenants)
      .where(eq(tenants.id, tenantId));
    if (branch?.required === "true") throw new OrderError("Buka shift Anda sebelum mencatat pembayaran.");
  }
  return shift?.id || null;
}

export async function insertOrderReceipt(
  tx: OrderTransaction, order: Pick<OrderRecord, "id" | "tenantId" | "totalAmount">,
  method: OrderPaymentMethod, occurredAt: string, shiftId: string | null,
) {
  const entry: OrderCashEntry = {
    id: order.id + ":receipt", orderId: order.id, tenantId: order.tenantId,
    kind: "receipt", method, amount: order.totalAmount, occurredAt, shiftId,
  };
  await tx.insert(orderCashEntries).values(entry);
  return entry;
}

export async function collectOrderPayment(tx: OrderTransaction, order: OrderRecord, actor: OrderActor, method: OrderPaymentMethod) {
  const state = await orderCashInTransaction(tx, order);
  if (order.status === "cancelled" || state.refund) throw new OrderError("Nota ini tidak dapat dibayar.");
  if (state.receipt || state.paymentNeedsReview || order.paymentStatus !== "unpaid") {
    throw new OrderError("Nota sudah dibayar atau perlu rekonsiliasi.");
  }
  const shiftId = await selectReceiptShift(tx, order.tenantId, actor);
  const occurredAt = new Date().toISOString();
  const entry = await insertOrderReceipt(tx, order, method, occurredAt, shiftId);
  await tx.update(orders).set({ paymentStatus: "paid", paymentMethod: method, paidAt: occurredAt, paidShiftId: shiftId })
    .where(eq(orders.id, order.id));
  await auditOrder(tx, order, actor, "payment_received", "Pelunasan pesanan", { paymentStatus: order.paymentStatus }, entry);
}

async function lockBranchShift(tx: OrderTransaction, id: string, tenantId: string) {
  const [shift] = await tx.select().from(shifts).where(and(eq(shifts.id, id), eq(shifts.tenantId, tenantId))).for("update");
  return shift;
}

export async function preserveReceipt(tx: OrderTransaction, receipt: OrderCashEntry) {
  const [shift] = receipt.shiftId ? await tx.select({ id: shifts.id }).from(shifts).where(and(
    eq(shifts.id, receipt.shiftId), eq(shifts.tenantId, receipt.tenantId),
  )) : [];
  await tx.insert(orderCashEntries).values({ ...receipt, shiftId: shift?.id || null }).onConflictDoNothing();
}

export async function shiftCashTotals(executor: OrderTransaction | typeof db, shift: Pick<ShiftRecord, "id" | "tenantId">) {
  const entries = await executor.select().from(orderCashEntries)
    .where(and(eq(orderCashEntries.tenantId, shift.tenantId), eq(orderCashEntries.shiftId, shift.id)));
  const legacy = await executor.select().from(orders)
    .where(and(eq(orders.tenantId, shift.tenantId), eq(orders.paidShiftId, shift.id)));
  const drawerExpenses = await executor.select().from(expenses)
    .where(and(eq(expenses.tenantId, shift.tenantId), eq(expenses.shiftId, shift.id)));
  const persisted = new Set(entries.filter(entry => entry.kind === "receipt").map(entry => entry.orderId));
  const movements = entries.concat(legacy.flatMap(order => {
    const entry = persisted.has(order.id) ? undefined : legacyReceipt(order);
    return entry ? [entry] : [];
  }));
  const orderCashNet = movements.reduce((sum, entry) =>
    entry.method !== "cash" ? sum : sum + (entry.kind === "receipt" ? entry.amount : -entry.amount), 0);
  const expenseCashNet = drawerExpenses.reduce((sum, exp) =>
    exp.paymentMethod !== "cash" ? sum : sum + (exp.type === "income" ? exp.amount : -exp.amount), 0);
  return {
    systemCashTotal: orderCashNet + expenseCashNet,
    ordersCount: movements.filter(entry => entry.kind === "receipt" && entry.method === "cash").length,
  };
}

export const orderCorrectionInput = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("correct_receipt"), reason: financialReason, amount: rupiahAmount,
    method: orderPaymentMethod, receivedAt: recordedAt,
  }),
  z.object({ action: z.literal("confirm_unpaid"), reason: financialReason }),
  z.object({
    action: z.literal("refund"), reason: financialReason, method: z.enum(["cash", "transfer"]),
    returnedAt: recordedAt, shiftId: z.string().trim().min(1).max(100).optional(),
  }),
]);

export async function correctOrderCash(
  tx: OrderTransaction, order: OrderRecord, actor: OrderActor, input: z.infer<typeof orderCorrectionInput>,
) {
  requireOrderOwner(actor);
  const { receipt, refund, paymentNeedsReview } = await orderCashInTransaction(tx, order);
  if (refund) throw new OrderError("Refund sudah tercatat untuk nota ini.");
  if (input.action === "confirm_unpaid") {
    if (!paymentNeedsReview) throw new OrderError("Hanya pembayaran lama yang perlu ditinjau dapat dikonfirmasi belum lunas.");
    await tx.update(orders).set({ paymentStatus: "unpaid", paidAt: null, paidShiftId: null }).where(eq(orders.id, order.id));
    await auditOrder(tx, order, actor, input.action, input.reason,
      { paymentStatus: order.paymentStatus, paidAt: order.paidAt, amount: order.totalAmount }, { paymentStatus: "unpaid" });
    return;
  }
  if (input.action === "refund") {
    if (!receipt || receipt.amount <= 0) throw new OrderError("Pastikan penerimaan dana tercatat sebelum refund.");
    const occurredAt = new Date(input.returnedAt).toISOString();
    if (occurredAt < receipt.occurredAt || Date.parse(occurredAt) > Date.now()) {
      throw new OrderError("Waktu refund harus setelah pembayaran dan tidak boleh di masa depan.", 400);
    }
    if (input.method !== "cash" && input.shiftId) throw new OrderError("Refund transfer tidak memakai laci shift.", 400);
    if (input.method === "cash" && !input.shiftId) {
      const [branch] = await tx.select({ enableCashierShift: tenants.enableCashierShift }).from(tenants).where(eq(tenants.id, order.tenantId));
      if (branch?.enableCashierShift !== "false") {
        throw new OrderError("Pilih shift aktif saat pengembalian dana tunai ditarik dari laci.", 409);
      }
    }
    await preserveReceipt(tx, receipt);
    const drawer = input.shiftId ? await lockBranchShift(tx, input.shiftId, order.tenantId) : undefined;
    if (input.shiftId && (!drawer || drawer.status !== "open" || occurredAt < drawer.openedAt)) {
      throw new OrderError("Pilih shift aktif saat dana ditarik dari laci.");
    }
    const entry: OrderCashEntry = {
      id: order.id + ":refund", orderId: order.id, tenantId: order.tenantId, kind: "refund",
      amount: receipt.amount, method: input.method, occurredAt, shiftId: drawer?.id || null,
    };
    await tx.insert(orderCashEntries).values(entry);
    await tx.update(orders).set({ paymentStatus: "refunded", status: "cancelled" }).where(eq(orders.id, order.id));
    await auditOrder(tx, order, actor, input.action, input.reason, receipt, entry);
    return;
  }

  if (!receipt && !paymentNeedsReview) throw new OrderError("Nota belum memiliki catatan pembayaran untuk dikoreksi.");
  const occurredAt = new Date(input.receivedAt).toISOString();
  if (Date.parse(occurredAt) > Date.now()) throw new OrderError("Waktu bayar tidak boleh di masa depan.", 400);
  const originalShiftId = receipt?.shiftId || order.paidShiftId;
  const originalShift = originalShiftId ? await lockBranchShift(tx, originalShiftId, order.tenantId) : undefined;
  const matchedShift = originalShift && occurredAt >= originalShift.openedAt &&
    (!originalShift.closedAt || occurredAt <= originalShift.closedAt) ? originalShift : undefined;
  const entry: OrderCashEntry = {
    id: order.id + ":receipt", orderId: order.id, tenantId: order.tenantId, kind: "receipt",
    amount: input.amount, method: input.method, occurredAt, shiftId: matchedShift?.id || null,
  };
  await tx.insert(orderCashEntries).values(entry).onConflictDoUpdate({
    target: orderCashEntries.id, set: { amount: entry.amount, method: entry.method, occurredAt, shiftId: entry.shiftId },
  });
  await tx.update(orders).set({
    paymentStatus: "paid", paymentMethod: entry.method, paidAt: occurredAt, paidShiftId: entry.shiftId,
  }).where(eq(orders.id, order.id));
  await auditOrder(tx, order, actor, input.action, input.reason,
    receipt || { paymentStatus: order.paymentStatus, paidAt: order.paidAt, amount: order.totalAmount }, entry);
  if (originalShift?.status === "closed") {
    const totals = await shiftCashTotals(tx, originalShift);
    await tx.update(shifts).set({
      systemCashTotal: totals.systemCashTotal,
      discrepancy: originalShift.actualCashTotal === null ? null :
        originalShift.actualCashTotal - originalShift.startingCash - totals.systemCashTotal,
    }).where(eq(shifts.id, originalShift.id));
  }
}
