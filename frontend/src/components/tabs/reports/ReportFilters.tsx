import { addBusinessDays, businessDateKey } from "../../../utils/businessDate";
import React, { useId } from "react";
import {
  FileSpreadsheet,
  Printer,
  Calendar,
  Eye,
  Store,
  MapPin,
  CheckCircle2,
  FileText,
} from "lucide-react";
import { Tenant } from "../../../types";
import { FilterChoiceGroup, FilterPanel } from "../../common/FilterPanel";

interface ReportFiltersProps {
  activeTenant: Tenant;
  onOpenPrintPreview: () => void;
  onDownloadExcel: () => void;
  onDownloadCSV: () => void;
  onPrintPDF: () => void;
  startDate: string;
  setStartDate: (val: string) => void;
  endDate: string;
  setEndDate: (val: string) => void;
  paymentFilter: "all" | "paid" | "unpaid";
  setPaymentFilter: (val: "all" | "paid" | "unpaid") => void;
  tenants?: Tenant[];
  selectedTenantId?: string;
  onSelectTenant?: (id: string) => void;
  isSuperAdmin?: boolean;
}

type ReportPeriodPreset =
  | "today"
  | "this_month"
  | "last_month"
  | "this_year"
  | "all"
  | "custom";

function formatShortDate(dateStr: string): string {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const monthLabel = months[parseInt(m, 10) - 1] || m;
  return `${parseInt(d, 10)} ${monthLabel} ${y}`;
}

export const ReportFilters: React.FC<ReportFiltersProps> = ({
  activeTenant,
  onOpenPrintPreview,
  onDownloadExcel,
  onDownloadCSV,
  onPrintPDF,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  paymentFilter,
  setPaymentFilter,
  tenants = [],
  selectedTenantId = "all",
  onSelectTenant,
  isSuperAdmin = false,
}) => {
  const startInputId = useId();
  const endInputId = useId();

  const today = businessDateKey();
  const monthStart = today.slice(0, 7) + "-01";
  const nextMonth = new Date(monthStart + "T00:00:00Z");
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const monthEnd = addBusinessDays(nextMonth.toISOString().slice(0, 10), -1);
  const lastMonthEnd = addBusinessDays(monthStart, -1);
  const lastMonthStart = lastMonthEnd.slice(0, 7) + "-01";
  const yearStart = today.slice(0, 4) + "-01-01";
  const yearEnd = today.slice(0, 4) + "-12-31";

  const isToday = startDate === today && endDate === today;
  const isThisMonth = startDate === monthStart && (endDate === monthEnd || endDate === today);
  const isLastMonth = startDate === lastMonthStart && endDate === lastMonthEnd;
  const isThisYear = startDate === yearStart && endDate === yearEnd;
  const isAllTime = !startDate && !endDate;

  const activePreset: ReportPeriodPreset = isToday
    ? "today"
    : isThisMonth
    ? "this_month"
    : isLastMonth
    ? "last_month"
    : isThisYear
    ? "this_year"
    : isAllTime
    ? "all"
    : "custom";

  const applyPreset = (preset: ReportPeriodPreset) => {
    switch (preset) {
      case "today":
        setStartDate(today);
        setEndDate(today);
        break;
      case "this_month":
        setStartDate(monthStart);
        setEndDate(monthEnd);
        break;
      case "last_month":
        setStartDate(lastMonthStart);
        setEndDate(lastMonthEnd);
        break;
      case "this_year":
        setStartDate(yearStart);
        setEndDate(yearEnd);
        break;
      case "all":
        setStartDate("");
        setEndDate("");
        break;
      case "custom":
        if (!startDate && !endDate) {
          setStartDate(monthStart);
          setEndDate(today);
        }
        break;
    }
  };

  const activePeriodSummary = isToday
    ? "Hari Ini"
    : isThisMonth
    ? "Bulan Ini"
    : isLastMonth
    ? "Bulan Lalu"
    : isThisYear
    ? "Tahun Ini"
    : isAllTime
    ? "Semua Waktu"
    : startDate && endDate
    ? `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`
    : startDate
    ? `Mulai ${formatShortDate(startDate)}`
    : `Sampai ${formatShortDate(endDate)}`;

  const paymentSummary =
    paymentFilter === "paid"
      ? "Hanya Lunas"
      : paymentFilter === "unpaid"
      ? "Belum Lunas (Piutang)"
      : "Semua Pembayaran";

  const activeCount = [
    !isThisMonth,
    paymentFilter !== "all",
    isSuperAdmin && tenants.length > 0 && selectedTenantId !== "all",
  ].filter(Boolean).length;

  return (
    <div className="space-y-3.5">
      {/* 1. Page Header & Responsive Export Action Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-zinc-900 tracking-tight">
            Laporan Keuangan & Operasional
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Pantau arus kas, piutang, dan aktivitas outlet.
          </p>
        </div>

        {/* Action Buttons: 2x2 grid on mobile, inline on desktop */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={onPrintPDF}
            className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
            title="Cetak langsung atau simpan dokumen ke file PDF"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Cetak PDF</span>
          </button>

          <button
            type="button"
            onClick={onDownloadExcel}
            className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
            title="Download laporan lengkap dalam format Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download Excel</span>
          </button>

          <button
            type="button"
            onClick={onDownloadCSV}
            className="min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer"
            title="Download data mentah dalam format CSV"
          >
            <FileText className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
            <span>Ekspor CSV</span>
          </button>

          <button
            type="button"
            onClick={onOpenPrintPreview}
            className="min-h-[44px] sm:min-h-[36px] px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-semibold flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer"
            title="Pratinjau lembar cetak dokumen resmi sebelum dicetak"
          >
            <Eye className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
            <span>Pratinjau</span>
          </button>
        </div>
      </div>

      {/* 2. Outlet Context & Filter Panel Bar */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-3 sm:p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0 shadow-2xs">
            <Store className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-zinc-900 text-sm tracking-tight">
                {activeTenant.outletName}
              </span>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200">
                {activeTenant.id === "all" ? "Konsolidasi Multi-Cabang" : `ID: ${activeTenant.id}`}
              </span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1">
                <CheckCircle2 className="w-2.5 h-2.5" aria-hidden="true" />
                Aktif
              </span>
            </div>
            {activeTenant.address && activeTenant.address !== "-" && (
              <div className="flex items-center gap-1 text-[11px] text-zinc-500 mt-0.5">
                <MapPin className="w-3 h-3 text-zinc-400 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[240px] sm:max-w-md">{activeTenant.address}</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2.5 pt-2 md:pt-0 border-t border-zinc-100 md:border-t-0">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-600">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-50 border border-zinc-200 px-2.5 py-1 font-medium text-zinc-700">
              <Calendar className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
              <span>{activePeriodSummary}</span>
            </span>
            {paymentFilter !== "all" && (
              <span className="inline-flex items-center rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 font-semibold text-blue-900">
                {paymentSummary}
              </span>
            )}
          </div>

          <FilterPanel
            title="Filter laporan"
            activeCount={activeCount}
            onReset={() => {
              setStartDate(monthStart);
              setEndDate(today);
              setPaymentFilter("all");
              onSelectTenant?.("all");
            }}
          >
            <FilterChoiceGroup
              legend="Periode cepat"
              type="radio"
              options={[
                { value: "today", label: "Hari ini" },
                { value: "this_month", label: "Bulan ini" },
                { value: "last_month", label: "Bulan lalu" },
                { value: "this_year", label: "Tahun ini" },
                { value: "all", label: "Semua waktu" },
                { value: "custom", label: "Rentang kustom" },
              ]}
              selected={[activePreset]}
              onChange={(val) => applyPreset(val as ReportPeriodPreset)}
              columns="grid-cols-2 sm:grid-cols-3"
            />

            <div className="border-t border-zinc-200 pt-4">
              <fieldset className="min-w-0">
                <legend className="mb-2 text-sm font-semibold text-zinc-900">
                  Rentang tanggal
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor={startInputId}
                      className="mb-1 block text-xs font-medium text-zinc-600"
                    >
                      Dari tanggal
                    </label>
                    <input
                      id={startInputId}
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-800 outline-none focus:border-blue-700 focus:bg-white focus:ring-1 focus:ring-blue-700"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={endInputId}
                      className="mb-1 block text-xs font-medium text-zinc-600"
                    >
                      Sampai tanggal
                    </label>
                    <input
                      id={endInputId}
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-800 outline-none focus:border-blue-700 focus:bg-white focus:ring-1 focus:ring-blue-700"
                    />
                  </div>
                </div>
              </fieldset>
            </div>

            <div className="border-t border-zinc-200 pt-4">
              <FilterChoiceGroup
                legend="Status pembayaran"
                type="radio"
                options={[
                  { value: "all", label: "Semua pembayaran" },
                  { value: "paid", label: "Hanya lunas" },
                  { value: "unpaid", label: "Belum lunas (Piutang)" },
                ]}
                selected={[paymentFilter]}
                onChange={(val) => setPaymentFilter(val as "all" | "paid" | "unpaid")}
              />
            </div>

            {isSuperAdmin && tenants && tenants.length > 0 && onSelectTenant && (
              <div className="border-t border-zinc-200 pt-4">
                <FilterChoiceGroup
                  legend="Cabang"
                  type="radio"
                  options={[
                    { value: "all", label: "Semua cabang (Konsolidasi)" },
                    ...tenants.map((t) => ({ value: t.id, label: t.outletName })),
                  ]}
                  selected={[selectedTenantId]}
                  onChange={(val) => onSelectTenant(val)}
                  columns="grid-cols-1 sm:grid-cols-2"
                />
              </div>
            )}
          </FilterPanel>
        </div>
      </div>
    </div>
  );
};
