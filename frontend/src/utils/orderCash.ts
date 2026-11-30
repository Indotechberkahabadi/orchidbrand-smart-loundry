import type { Expense, Order } from "../types";
import { businessDateKey } from "./businessDate";

export function orderCashRows(orders: Order[]) {
  return orders.flatMap(order => (order.cashEntries || []).map(entry => ({
    id: entry.id,
    tenantId: order.tenantId,
    orderId: order.id,
    date: businessDateKey(entry.occurredAt),
    amount: entry.amount,
    type: entry.kind === "receipt" ? "income" as const : "expense" as const,
    category: entry.kind === "receipt" ? "Pembayaran pesanan" : "Refund pesanan",
    notes: order.invoiceNo,
    method: entry.method,
  })));
}

export function cashReportRows(orders: Order[], expenses: Expense[]) {
  return [...orderCashRows(orders), ...expenses.map(entry => ({
    id: entry.id, tenantId: entry.tenantId, orderId: null, date: entry.expenseDate,
    amount: entry.amount, type: entry.type === "income" ? "income" as const : "expense" as const,
    category: entry.category, notes: entry.notes, method: null,
  }))].sort((left, right) => left.date.localeCompare(right.date));
}

export type CashReportRow = ReturnType<typeof cashReportRows>[number];

export function canReceiveOrderPayment(order: Pick<Order, "status" | "paymentStatus" | "paymentNeedsReview">) {
  return order.status !== "cancelled" && order.paymentStatus === "unpaid" && !order.paymentNeedsReview;
}

export function orderPaymentLabel(order: Pick<Order, "paymentStatus" | "paymentNeedsReview">) {
  if (order.paymentNeedsReview) return "Perlu rekonsiliasi";
  if (order.paymentStatus === "refunded") return "Refund";
  return order.paymentStatus === "paid" ? "Lunas" : "Belum lunas";
}
