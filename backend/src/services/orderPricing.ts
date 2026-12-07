import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { services } from "../db/schema";
import { OrderError, recordedAt, rupiahAmount, type OrderTransaction } from "./orderCash";

const qty = z.number().positive().max(10000);
const unit = z.string().trim().min(1).max(20);
const serviceType = z.string().trim().min(1).max(200);
const price = z.number().int().min(0).max(100000000);
const orderLine = z.object({
  id: z.string().max(120).optional(),
  serviceType,
  weightOrQty: qty,
  unit,
  pricePerUnit: price,
  notes: z.string().max(1000).optional(),
});

export const orderDetails = z.object({
  customerId: z.string().trim().min(1).max(100).optional(),
  items: z.array(orderLine).min(1).max(50).optional(),
  serviceType: serviceType.optional(),
  weightOrQty: qty.optional(),
  unit: unit.optional(),
  pricePerUnit: price.optional(),
  totalAmount: rupiahAmount.optional(),
  estimatedCompletionAt: recordedAt.nullable().optional(),
  notes: z.string().max(2000).optional(),
});

export async function priceOrder(tx: OrderTransaction, tenantId: string, role: string, details: z.infer<typeof orderDetails>) {
  let requested = details.items;
  if (!requested) {
    const line = orderLine.safeParse({
      serviceType: details.serviceType || "Cuci Komplit (Kg)",
      weightOrQty: details.weightOrQty, unit: details.unit || "kg", pricePerUnit: details.pricePerUnit,
    });
    if (!line.success) throw new OrderError("Rincian layanan tidak valid.", 400);
    requested = [line.data];
  }
  const lockToCatalog = role === "staff";
  const catalog = lockToCatalog ? await tx.select().from(services).where(and(
    eq(services.tenantId, tenantId), eq(services.status, "active"),
  )) : [];
  const items = requested.map(line => {
    if (lockToCatalog) {
      const match = catalog.find(service => service.name === line.serviceType && service.unit === line.unit &&
        service.pricePerUnit === line.pricePerUnit);
      if (!match) throw new OrderError("Tarif Kasir harus sesuai katalog aktif. Muat ulang layanan.", 403);
      if (match.minOrder && line.weightOrQty < match.minOrder) {
        throw new OrderError(`Jumlah layanan ${match.name} di bawah minimum (${match.minOrder} ${match.unit}).`, 400);
      }
    }
    return { ...line, id: line.id || crypto.randomUUID(), subtotal: Math.round(line.weightOrQty * line.pricePerUnit) };
  });
  const totalAmount = items.reduce((sum, line) => sum + line.subtotal, 0);
  if (!Number.isSafeInteger(totalAmount)) throw new OrderError("Total pesanan di luar batas yang diizinkan.", 400);
  const first = items[0]!;
  return {
    serviceType: items.map(line => line.serviceType).join(", "),
    totalAmount,
    pricePerUnit: first.pricePerUnit,
    weightOrQty: items.reduce((sum, line) => sum + line.weightOrQty, 0),
    unit: first.unit,
    items: JSON.stringify(items),
  };
}
