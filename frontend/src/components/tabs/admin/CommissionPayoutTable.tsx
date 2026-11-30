import React, { useState } from "react";
import {
  DollarSign,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowUpRight,
  CreditCard,
} from "lucide-react";
import { MarketingCommission } from "../../../types";
import { FilterChoiceGroup, FilterPanel } from "../../common/FilterPanel";

interface CommissionPayoutTableProps {
  commissions: MarketingCommission[];
  isSuperadmin?: boolean;
}

export const CommissionPayoutTable: React.FC<CommissionPayoutTableProps> = ({
  commissions,
  isSuperadmin = false,
}) => {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const filtered = commissions.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    const q = search.toLowerCase();
    return (
      (c.codeName && c.codeName.toLowerCase().includes(q)) ||
      (c.marketingName && c.marketingName.toLowerCase().includes(q)) ||
      (c.notes && c.notes.toLowerCase().includes(q))
    );
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "paid":
        return (
          <span className="inline-flex items-center text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200 whitespace-nowrap shrink-0">
            Sudah Ditransfer
          </span>
        );
      case "approved":
        return (
          <span className="inline-flex items-center text-[11px] font-semibold text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200 whitespace-nowrap shrink-0">
            Disetujui (Siap Cair)
          </span>
        );
      case "rejected":
        return (
          <span className="inline-flex items-center text-[11px] font-semibold text-rose-700 bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200 whitespace-nowrap shrink-0">
            Ditolak
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200 whitespace-nowrap shrink-0">
            Menunggu Review
          </span>
        );
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-100 shadow-xs">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari tim marketing atau kode referral..."
            className="w-full min-h-[44px] sm:min-h-[36px] bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-3.5 py-2 text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
          <span className="text-[11px] font-medium text-slate-500">
            {filtered.length} riwayat
          </span>

          <FilterPanel
            title="Filter insentif"
            activeCount={statusFilter !== "all" ? 1 : 0}
            onReset={() => setStatusFilter("all")}
          >
            <FilterChoiceGroup
              legend="Status insentif"
              type="radio"
              options={[
                { value: "all", label: "Semua status" },
                { value: "pending", label: "Menunggu review" },
                { value: "approved", label: "Disetujui (Siap cair)" },
                { value: "paid", label: "Sudah ditransfer" },
                { value: "rejected", label: "Ditolak" },
              ]}
              selected={[statusFilter]}
              onChange={(val) => setStatusFilter(val)}
            />
          </FilterPanel>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-100 text-slate-500 font-bold uppercase tracking-wider text-[10.5px]">
                <th className="py-3.5 px-4">Tanggal & Ref Code</th>
                <th className="py-3.5 px-4">Tim Marketing</th>
                <th className="py-3.5 px-4">Nilai Transaksi Dasar</th>
                <th className="py-3.5 px-4">Jumlah Insentif</th>
                <th className="py-3.5 px-4">Status Pencairan</th>
                {isSuperadmin && <th className="py-3.5 px-4 text-right">Aksi Admin</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isSuperadmin ? 6 : 5} className="py-12 text-center">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-2">
                        <Clock className="w-5 h-5" />
                      </div>
                      <p className="text-xs font-semibold text-slate-700">Belum Ada Riwayat Insentif</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Catatan insentif dari perpanjangan paket langganan outlet akan muncul di sini secara otomatis.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filtered.map((comm) => {
                  const dateStr = comm.createdAt
                    ? new Date(comm.createdAt).toLocaleDateString("id-ID", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })
                    : "-";

                  return (
                    <tr key={comm.id} className="hover:bg-slate-50/50 transition">
                      {/* Tanggal & Kode */}
                      <td className="py-3.5 px-4">
                        <span className="font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded text-[11px]">
                          {comm.codeName || "KODE"}
                        </span>
                        <div className="text-[11px] text-slate-400 mt-1">{dateStr}</div>
                      </td>

                      {/* Tim Marketing IndoTech */}
                      <td className="py-3.5 px-4 font-semibold text-slate-800">
                        {comm.marketingName || "Tim Marketing"}
                      </td>

                      {/* Nilai Transaksi */}
                      <td className="py-3.5 px-4 font-mono text-slate-600">
                        Rp {comm.baseAmount.toLocaleString("id-ID")}
                      </td>

                      {/* Jumlah Insentif */}
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-emerald-600 font-mono text-xs">
                          Rp {comm.commissionAmount.toLocaleString("id-ID")}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4">
                        {getStatusBadge(comm.status)}
                        {comm.paidAt && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Cair: {new Date(comm.paidAt).toLocaleDateString("id-ID")}
                          </div>
                        )}
                        {comm.notes && (
                          <div className="text-[10.5px] text-slate-500 italic mt-0.5">
                            {comm.notes}
                          </div>
                        )}
                      </td>

                      {/* Aksi Superadmin */}
                      {isSuperadmin && (
                        <td className="py-3.5 px-4 text-right">
                          <p className="text-[11px] text-zinc-500">{comm.status === "pending" ? "Review pembayaran pada invoice asal" : "Pencairan melalui permohonan penarikan; koreksi melalui jurnal invoice"}</p>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
