import type { CashReportRow } from "../../../utils/orderCash";
import { formatCurrency } from "../../../utils/formatUtils";

export function CashMovementTable({ rows }: { rows: CashReportRow[] }) {
  if (!rows.length) return <p className="py-3 text-sm text-zinc-600">Belum ada arus kas pada periode ini.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-96 text-left text-xs">
        <thead className="border-b border-zinc-200">
          <tr>{["Tanggal WIB", "Catatan", "Uang Masuk", "Uang Keluar"].map(label => <th key={label} className="p-2" scope="col">{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map(row => (
            <tr key={(row.orderId ? "order-" : "manual-") + row.id}>
              <td className="p-2 whitespace-nowrap">{row.date}</td>
              <td className="p-2"><div>{row.category}</div><div className="break-all text-zinc-600">{row.notes}</div></td>
              <td className="p-2 whitespace-nowrap">{row.type === "income" ? formatCurrency(row.amount) : "—"}</td>
              <td className="p-2 whitespace-nowrap">{row.type === "expense" ? formatCurrency(row.amount) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
