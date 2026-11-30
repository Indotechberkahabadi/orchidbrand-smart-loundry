import type { Sql } from "postgres";

/** Keep legacy orders intact. Records without reliable payment data are reviewed by the Owner. */
export async function migrateOrderCash(client: Sql) {
  await client.begin(async tx => {
    await tx`SELECT pg_advisory_xact_lock(hashtext('cleanique-order-cash-v1'))`;
    await tx`CREATE TABLE IF NOT EXISTS order_cash_entries (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      tenant_id TEXT NOT NULL REFERENCES tenants(id),
      kind TEXT NOT NULL CHECK (kind IN ('receipt', 'refund')),
      amount DOUBLE PRECISION NOT NULL CHECK (amount >= 0 AND amount <= 9007199254740991 AND amount = trunc(amount)),
      method TEXT NOT NULL CHECK (method IN ('cash', 'qris', 'transfer', 'ewallet')),
      occurred_at TEXT NOT NULL,
      shift_id TEXT REFERENCES shifts(id),
      UNIQUE (order_id, kind)
    )`;
    await tx`CREATE INDEX IF NOT EXISTS order_cash_entries_tenant_date ON order_cash_entries(tenant_id, occurred_at)`;
    await tx`CREATE INDEX IF NOT EXISTS order_cash_entries_shift ON order_cash_entries(shift_id)`;
    await tx`CREATE TABLE IF NOT EXISTS order_financial_audit (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL REFERENCES orders(id),
      actor_id TEXT NOT NULL REFERENCES users(id),
      action TEXT NOT NULL,
      reason TEXT NOT NULL,
      before_state JSONB NOT NULL,
      after_state JSONB NOT NULL,
      created_at TEXT NOT NULL
    )`;
    await tx`CREATE INDEX IF NOT EXISTS order_financial_audit_order ON order_financial_audit(order_id, created_at)`;
    await tx`ALTER TABLE orders ADD COLUMN IF NOT EXISTS replaces_order_id TEXT REFERENCES orders(id)`;
    await tx`CREATE UNIQUE INDEX IF NOT EXISTS orders_one_replacement ON orders(replaces_order_id) WHERE replaces_order_id IS NOT NULL`;
  });
}
