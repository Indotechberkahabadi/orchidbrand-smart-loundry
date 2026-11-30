import { expect, test } from "bun:test";
import { businessDateKey, businessTimeInput, parseBusinessTimeInput } from "./businessDate";
import { cashReportRows } from "./orderCash";
import { generateTrendData } from "./dashboardPeriodUtils";
import type { Order } from "../types";

test("WIB handles midnight and round-trips a cashier input without device timezone", () => {
  expect(businessDateKey("2026-11-27T16:59:59Z")).toBe("2026-11-27");
  expect(businessDateKey("2026-11-27T17:00:00Z")).toBe("2026-11-28");
  expect(businessTimeInput("2026-11-27T17:00:00Z")).toBe("2026-11-28T00:00:00");
  expect(parseBusinessTimeInput("2026-11-28T00:00")).toBe("2026-11-27T17:00:00.000Z");
});

test("receipt and refund are represented on their own WIB dates even for a cancelled order", () => {
  const order: Order = {
    id: "qa", tenantId: "branch", invoiceNo: "QA-01", serviceType: "Cuci",
    totalAmount: 35000, weightOrQty: 1, unit: "kg", pricePerUnit: 35000,
    paymentStatus: "refunded", paymentMethod: "cash", status: "cancelled", createdAt: "2026-11-27T12:00:00Z",
    cashEntries: [
      { id: "r1", kind: "receipt", method: "cash", amount: 35000, occurredAt: "2026-11-27T16:59:59Z", shiftId: "first" },
      { id: "r2", kind: "refund", method: "transfer", amount: 35000, occurredAt: "2026-11-27T17:00:00Z", shiftId: null },
    ],
  };
  expect(cashReportRows([order], [])).toMatchObject([
    { type: "income", amount: 35000, date: "2026-11-27" },
    { type: "expense", amount: 35000, date: "2026-11-28" },
  ]);
});

test("dashboard groups orders on the correct month boundary in WIB", () => {
  const order: Order = {
    id: "period", tenantId: "branch", invoiceNo: "QA-02", serviceType: "Cuci", totalAmount: 20000,
    weightOrQty: 1, unit: "kg", pricePerUnit: 20000, paymentStatus: "unpaid", paymentMethod: "cash",
    status: "pending", createdAt: "2020-01-31T16:59:59Z",
  };
  const orders = [order, { ...order, id: "next", createdAt: "2020-01-31T17:00:00Z" }];
  const { chartData } = generateTrendData(orders, "all");
  expect(chartData.filter(slot => slot.value > 0)).toMatchObject([
    { dateKey: "2020-01", value: 20000 },
    { dateKey: "2020-02", value: 20000 },
  ]);
});
