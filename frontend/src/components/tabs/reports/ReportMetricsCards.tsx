import type { ReportMetrics } from "./useReportData";
import { formatCurrency } from "../../../utils/formatUtils";

export function ReportMetricsCards({ metrics }: { metrics: ReportMetrics }) {
  const totals = [
    { label: "Uang Masuk", amount: metrics.totalRevenue },
    { label: "Uang Keluar", amount: metrics.totalExpense },
    { label: "Arus Kas Bersih", amount: metrics.netProfit },
  ];
  return (
    <section aria-label="Ringkasan arus kas" className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-3">
        {totals.map(({ label, amount }) => (
          <div key={label} className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
            <dt className="text-sm font-medium text-zinc-600">{label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums text-zinc-900">{formatCurrency(amount)}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-zinc-600">Piutang saat ini <strong className="tabular-nums text-zinc-900">{formatCurrency(metrics.pendingRevenue)}</strong></p>
    </section>
  );
}
