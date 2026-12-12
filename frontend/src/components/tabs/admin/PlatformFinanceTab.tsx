import { businessDateKey } from "../../../utils/businessDate";
import React, { useState, useEffect } from "react";
import { motion } from "framer-motion";
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Plus,
  Trash2,
  Calendar,
  Building,
  Tag,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  FileText,
  X,
  ShieldCheck,
} from "lucide-react";
import { api } from "../../../utils/api";
import { useToast } from "../../common/ToastContext";
import { useConfirm } from "../../common/ConfirmContext";
import { SubscriptionInvoicesTab } from "./SubscriptionInvoicesTab";
import { ModalWrapper } from "../../common/ModalWrapper";
import { FilterChoiceGroup, FilterPanel } from "../../common/FilterPanel";
import { RowActionMenu } from "../../common/RowActionMenu";

interface PlatformCashflowRecord {
  id: string;
  type: "income" | "expense";
  category: string;
  amount: number;
  date: string;
  tenantId?: string | null;
  outletName?: string | null;
  referralCode?: string | null;
  durationMonths?: number | null;
  description: string;
  proofUrl?: string | null;
  notes?: string | null;
  createdAt: string;
}

interface CashflowSummary {
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  totalTransactions: number;
}

export const PlatformFinanceTab: React.FC = () => {
  const toast = useToast();
  const confirm = useConfirm();
  const [records, setRecords] = useState<PlatformCashflowRecord[]>([]);
  const [summary, setSummary] = useState<CashflowSummary>({
    totalIncome: 0,
    totalExpense: 0,
    netProfit: 0,
    totalTransactions: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filterType, setFilterType] = useState<"all" | "income" | "expense">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Sub-Tab Switcher: 'invoices' (Approval) vs 'cashflow' (Arus Kas Platform)
  type SubTabType = "invoices" | "cashflow";
  const [activeSubTab, setActiveSubTab] = useState<SubTabType>("invoices");

  // Modal Expense
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [expenseForm, setExpenseForm] = useState({
    category: "server",
    amount: "",
    description: "",
    date: businessDateKey(new Date()),
    notes: "",
  });
  const [submitting, setSubmitting] = useState(false);

  const fetchCashflow = async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const json = await api.get<{ success: boolean; data?: { records: PlatformCashflowRecord[]; summary: CashflowSummary }; message?: string }>("/api/platform/cashflow", { signal });
      if (signal?.aborted) return;
      if (!json.success || !json.data || !Array.isArray(json.data.records) || !json.data.summary) {
        throw new Error(json.message || "Data arus kas tidak dapat dimuat.");
      }
      setRecords(json.data.records);
      setSummary(json.data.summary);
    } catch (err: unknown) {
      if (!signal?.aborted) setLoadError(err instanceof Error ? err.message : "Gagal menghubungi server.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    fetchCashflow(controller.signal);
    return () => controller.abort();
  }, []);

  const handleCreateExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(expenseForm.amount);
    if (!numAmount || numAmount <= 0) {
      toast.error("Validasi Gagal", "Nominal pengeluaran harus lebih dari 0");
      return;
    }
    if (!expenseForm.description.trim()) {
      toast.error("Validasi Gagal", "Keterangan pengeluaran wajib diisi");
      return;
    }

    setSubmitting(true);
    try {
      const json = await api.post<{ success: boolean; message?: string }>("/api/platform/cashflow", {
          type: "expense",
          category: expenseForm.category,
          amount: numAmount,
          description: expenseForm.description,
          date: expenseForm.date,
          notes: expenseForm.notes,
      });
      if (json.success) {
        toast.success("Pengeluaran Dicatat", "Pengeluaran platform berhasil ditambahkan ke arus kas.");
        setIsModalOpen(false);
        setExpenseForm({
          category: "server",
          amount: "",
          description: "",
          date: businessDateKey(new Date()),
          notes: "",
        });
        fetchCashflow();
      } else {
        toast.error("Gagal Menyimpan", json.message);
      }
    } catch (err: any) {
      toast.error("Kesalahan Jaringan", err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (rec: PlatformCashflowRecord) => {
    const confirmed = await confirm({
      title: "Hapus Catatan Kas?",
      description: `Apakah Anda yakin ingin menghapus catatan "${rec.description}" sebesar Rp ${rec.amount.toLocaleString("id-ID")}?`,
      confirmText: "Hapus",
      cancelText: "Batal",
      variant: "danger",
    });
    if (!confirmed) return;

    try {
      const json = await api.delete<{ success: boolean; message?: string }>(`/api/platform/cashflow/${encodeURIComponent(rec.id)}`);
      if (json.success) {
        toast.success("Catatan Dihapus", "Data kas berhasil dihapus");
        fetchCashflow();
      } else {
        toast.error("Gagal Menghapus", json.message || "Catatan tidak dapat dihapus.");
      }
    } catch (err: unknown) {
      toast.error("Gagal Menghapus", err instanceof Error ? err.message : "Gagal menghubungi server.");
    }
  };

  const filteredRecords = records.filter((r) => {
    if (filterType !== "all" && r.type !== filterType) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchDesc = r.description?.toLowerCase().includes(q);
      const matchOutlet = r.outletName?.toLowerCase().includes(q);
      const matchRef = r.referralCode?.toLowerCase().includes(q);
      return matchDesc || matchOutlet || matchRef;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Top Header & Sub-Tab Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-zinc-200/80">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 tracking-tight">Arus Kas &amp; Rekap Langganan</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Pusat verifikasi/approval tagihan langganan outlet serta pembukuan arus kas platform.
          </p>
        </div>

        {/* Sub-tab Pill Switcher */}
        <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xl shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setActiveSubTab("invoices")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === "invoices"
                ? "bg-white text-zinc-900 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
            <span>Verifikasi Tagihan (Approval)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab("cashflow")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === "cashflow"
                ? "bg-white text-zinc-900 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            <span>Buku Kas &amp; Pengeluaran Platform</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <p className="font-semibold">Gagal Memuat Arus Kas</p>
          <p>{loadError}</p>
          <button type="button" onClick={() => fetchCashflow()} className="mt-2 underline font-semibold">Coba lagi</button>
        </div>
      )}

      {activeSubTab === "invoices" ? (
        <SubscriptionInvoicesTab onVerifySuccess={fetchCashflow} />
      ) : (
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-zinc-900">Buku Kas Platform</h3>
              <p className="text-xs text-zinc-500">Pemasukan perpanjangan outlet dan biaya operasional platform.</p>
            </div>
            <button
              onClick={() => setIsModalOpen(true)}
              className="bg-blue-700 hover:bg-blue-800 text-white font-semibold px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 self-start transition cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              Catat Pengeluaran
            </button>
          </div>

          {/* 3 Ringkasan Kartu Metrik */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* Pemasukan Langganan */}
            <div className="bg-gradient-to-br from-emerald-50/90 via-teal-50/40 to-white p-4 sm:p-5 rounded-2xl border border-emerald-200/90 shadow-sm relative overflow-hidden group hover:border-emerald-300 transition">
              <div className="flex items-center justify-between text-xs text-emerald-800 font-semibold">
                <span>Total Pemasukan Langganan</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                  <TrendingUp className="w-4 h-4" />
                </div>
              </div>
              <div className="text-xl sm:text-2xl font-bold text-emerald-950 mt-2.5 tracking-tight">
                {loading || loadError ? "—" : `Rp ${summary.totalIncome.toLocaleString("id-ID")}`}
              </div>
              <p className="text-[11px] text-emerald-700/90 font-medium mt-1 truncate">
                Dari perpanjangan masa aktif outlet
              </p>
            </div>

            {/* Pengeluaran Platform */}
            <div className="bg-gradient-to-br from-rose-50/90 via-pink-50/40 to-white p-4 sm:p-5 rounded-2xl border border-rose-200/90 shadow-sm relative overflow-hidden group hover:border-rose-300 transition">
              <div className="flex items-center justify-between text-xs text-rose-800 font-semibold">
                <span>Total Pengeluaran Platform</span>
                <div className="w-8 h-8 rounded-xl bg-rose-500 text-white flex items-center justify-center shadow-xs">
                  <TrendingDown className="w-4 h-4" />
                </div>
              </div>
              <div className="text-xl sm:text-2xl font-bold text-rose-950 mt-2.5 tracking-tight">
                {loading || loadError ? "—" : `Rp ${summary.totalExpense.toLocaleString("id-ID")}`}
              </div>
              <p className="text-[11px] text-rose-700/90 font-medium mt-1 truncate">
                Server, komisi referral, kuota WA, dll.
              </p>
            </div>

            {/* Saldo Bersih - Highlighted Card */}
            <div className="bg-blue-50/70 p-4 sm:p-5 rounded-2xl border border-blue-200 shadow-xs relative overflow-hidden group hover:border-blue-300 transition">
              <div className="flex items-center justify-between text-xs text-blue-800 font-bold">
                <span>Laba Bersih Kas Platform</span>
                <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
                  <DollarSign className="w-4 h-4" />
                </div>
              </div>
              <div className={`text-xl sm:text-2xl font-bold tracking-tight mt-2.5 ${summary.netProfit >= 0 ? "text-zinc-900" : "text-rose-700"}`}>
                {loading || loadError ? "—" : `Rp ${summary.netProfit.toLocaleString("id-ID")}`}
              </div>
              <p className="text-[11px] text-blue-700 font-medium mt-1 truncate">
                Saldo kas platform saat ini
              </p>
            </div>
          </div>

          {/* Filter & Search */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-2xl border border-zinc-200/80 shadow-2xs">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            placeholder="Cari outlet / keterangan..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-[44px] sm:min-h-[36px] pl-9 pr-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
          <span className="text-[11px] font-medium text-zinc-500">
            {filterType === "all"
              ? `Semua (${records.length})`
              : filterType === "income"
              ? `Pemasukan (${records.filter((r) => r.type === "income").length})`
              : `Pengeluaran (${records.filter((r) => r.type === "expense").length})`}
          </span>

          <FilterPanel
            title="Filter arus kas platform"
            activeCount={filterType !== "all" ? 1 : 0}
            onReset={() => setFilterType("all")}
          >
            <FilterChoiceGroup
              legend="Jenis transaksi"
              type="radio"
              options={[
                { value: "all", label: `Semua (${records.length})` },
                {
                  value: "income",
                  label: `Pemasukan (${records.filter((r) => r.type === "income").length})`,
                },
                {
                  value: "expense",
                  label: `Pengeluaran (${records.filter((r) => r.type === "expense").length})`,
                },
              ]}
              selected={[filterType]}
              onChange={(val) => setFilterType(val as "all" | "income" | "expense")}
            />
          </FilterPanel>
        </div>
      </div>

      {/* Tabel Arus Kas */}
      <div className="bg-white rounded-2xl border border-zinc-200/90 shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-semibold">
              <tr>
                <th className="py-3.5 px-4">Tanggal</th>
                <th className="py-3.5 px-3">Tipe</th>
                <th className="py-3.5 px-3">Kategori</th>
                <th className="py-3.5 px-4">Keterangan & Outlet</th>
                <th className="py-3.5 px-3">Kode Referral</th>
                <th className="py-3.5 px-4 text-right">Nominal</th>
                <th className="py-3.5 px-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="opacity-60">
                    <td className="py-4 px-4"><div className="h-4 bg-zinc-200 rounded w-24" /></td>
                    <td className="py-4 px-3"><div className="h-4 bg-zinc-200 rounded w-16" /></td>
                    <td className="py-4 px-3"><div className="h-4 bg-zinc-200 rounded w-20" /></td>
                    <td className="py-4 px-4"><div className="h-4 bg-zinc-200 rounded w-48" /></td>
                    <td className="py-4 px-3"><div className="h-4 bg-zinc-200 rounded w-20" /></td>
                    <td className="py-4 px-4 text-right"><div className="h-4 bg-zinc-200 rounded w-24 ml-auto" /></td>
                    <td className="py-4 px-3 text-right"><div className="h-4 bg-zinc-200 rounded w-8 ml-auto" /></td>
                  </tr>
                ))
              ) : loadError ? (
                <tr><td colSpan={7} className="py-12 text-center text-rose-700">Data arus kas belum tersedia. Gunakan tombol Coba lagi.</td></tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-400">
                    <FileText className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
                    Belum ada riwayat transaksi arus kas platform.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-zinc-50/60 transition">
                    <td className="py-3.5 px-4 text-zinc-600 font-mono text-[11px]">
                      {r.date}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold whitespace-nowrap shrink-0 ${
                          r.type === "income"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {r.type === "income" ? "+ Masuk" : "- Keluar"}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 font-semibold text-zinc-700 capitalize text-[11px] whitespace-nowrap">
                      {r.category === "subscription"
                        ? "Langganan"
                        : r.category === "marketing_commission"
                        ? "Komisi Referral"
                        : r.category === "server"
                        ? "Server / Hosting"
                        : r.category === "wa_quota"
                        ? "Kuota WhatsApp"
                        : r.category}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-zinc-900">{r.description}</div>
                      {r.outletName && (
                        <div className="text-[11px] text-zinc-500 flex items-center gap-1">
                          <Building className="w-3 h-3 text-zinc-400 shrink-0" />
                          <span className="truncate">{r.outletName}</span>
                        </div>
                      )}
                      {r.notes && <div className="text-[10px] text-zinc-400 italic mt-0.5">{r.notes}</div>}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      {r.referralCode ? (
                        <span className="inline-flex items-center text-[11px] font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-200 whitespace-nowrap shrink-0">
                          {r.referralCode}
                        </span>
                      ) : (
                        <span className="text-zinc-400 text-[11px]">-</span>
                      )}
                    </td>
                    <td
                      className={`py-3.5 px-4 text-right font-black text-sm ${
                        r.type === "income" ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {r.type === "income" ? "+" : "-"} Rp {r.amount.toLocaleString("id-ID")}
                    </td>
                    <td className="py-3.5 px-3 text-right">
                      <RowActionMenu
                        label={`Aksi untuk ${r.description}`}
                        items={[
                          {
                            id: "delete",
                            label: "Hapus Catatan",
                            icon: <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />,
                            tone: "danger",
                            onSelect: () => {
                              void handleDelete(r);
                            },
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )}

      {/* Modal Tambah Pengeluaran Platform */}
      <ModalWrapper isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} maxWidth="max-w-md">
        <div className="bg-white rounded-2xl w-full p-6 shadow-2xl border border-zinc-200 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <h3 className="font-bold text-zinc-900 text-sm flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-rose-600" />
                Catat Pengeluaran Platform
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 transition cursor-pointer"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateExpense} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Kategori Pengeluaran
                </label>
                <select
                  value={expenseForm.category}
                  onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })}
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="server">Server VPS & Cloud Hosting</option>
                  <option value="marketing_commission">Insentif Tim Marketing (Ilham, dll)</option>
                  <option value="wa_quota">Kuota API / WhatsApp Gateway</option>
                  <option value="domain">Domain & Sertifikat SSL</option>
                  <option value="other">Operasional Lainnya</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Nominal (Rp) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Contoh: 50000"
                  value={expenseForm.amount}
                  onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })}
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Keterangan Pengeluaran *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Misal: Bayar komisi Ilham Marketing bulan September"
                  value={expenseForm.description}
                  onChange={(e) => setExpenseForm({ ...expenseForm, description: e.target.value })}
                  className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    value={expenseForm.date}
                    onChange={(e) => setExpenseForm({ ...expenseForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    placeholder="Catatan tambahan"
                    value={expenseForm.notes}
                    onChange={(e) => setExpenseForm({ ...expenseForm, notes: e.target.value })}
                    className="w-full px-3 py-2 bg-zinc-50 border border-zinc-200 rounded-xl text-xs outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-zinc-600 hover:bg-zinc-100 transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition cursor-pointer shadow-xs disabled:opacity-50"
                >
                  {submitting ? "Menyimpan..." : "Simpan Pengeluaran"}
                </button>
              </div>
            </form>
        </div>
      </ModalWrapper>
    </div>
  );
};
