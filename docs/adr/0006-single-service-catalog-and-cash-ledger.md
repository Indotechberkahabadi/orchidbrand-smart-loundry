# 0006. Single Per-Branch Service Catalog and Cash-vs-Accrual Order Accounting

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

Operational data had drifted across multiple representations:

1. Services existed in the relational `services` table (`services.tenant_id`), a legacy `tenants.services` JSON text blob, and hardcoded frontend presets (`OrderFormTab`, `EditOrderModal`).
2. Order revenue metrics mixed accrual `orders.totalAmount` (sometimes including unpaid or un-reconciled records) with settled cash flows in `order_cash_entries`, and `correct_receipt` mutated `orders.totalAmount` without touching `orders.items`.
3. `expenses` lacked optional cash-drawer linkage (`shift_id`, `payment_method`), causing `Saldo Laci Shift` to omit cash expenses while `recordSubscriptionPaymentTx` populated `rentDurationMonths` on SaaS subscription expenses (causing store-rent amortization to misclassify them).

## Decision

1. **Single Per-Branch Catalog (`services` SQL table):** Treat `services` (scoped by `tenant_id`) as the single source of truth so each branch keeps independent services, units, pricing, `minOrder`, and `durationHours`. Stop reading/falling back to `tenants.services` JSON or hardcoded UI presets in application code without dropping legacy DB columns. Only `staff` is strictly locked to catalog pricing and `minOrder`; `tenant_owner` and `superadmin` may override.
2. **Explicit Cash (`Uang Masuk Pesanan`) vs Accrual (`Nilai Order Masuk`):** Derive settled cash receipts, refunds, and business-health/report/AI revenue from `order_cash_entries` and `expenses` on `Asia/Jakarta` payment dates. Keep `orders.items` and `Nota Pesanan` line totals untouched during `correct_receipt` and label accrual order-creation charts explicitly.
3. **Additive-Only Shift Expense Linkage & No Destructive DB Changes:** Add nullable `shift_id` and `payment_method` columns to `expenses` and non-destructive indexes (`CREATE INDEX IF NOT EXISTS`) only; never drop legacy columns or rewrite existing rows in production databases.
