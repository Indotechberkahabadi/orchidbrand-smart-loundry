import { WIB_TIME_ZONE } from "../../../utils/businessDate";
import React, { useState, useMemo } from "react";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  Waves,
  CheckCircle2,
  ArrowRight,
  Plus,
  Store,
  Calculator,
  Clock,
  AlertTriangle,
  Settings,
  ShieldCheck,
  Calendar,
  RefreshCw,
  BarChart3,
} from "lucide-react";
import WhatsAppIcon from "../../common/WhatsAppIcon";
import { FilterChoiceGroup, FilterPanel } from "../../common/FilterPanel";
import { CashflowStats, Order, TabType, Tenant, Role, User, CashierShift } from "../../../types";
import { useConfirm } from "../../common/ConfirmContext";
import { formatCurrency } from "../../../utils/formatUtils";
import { WAStatusData } from "../../../hooks/useWhatsAppGateway";
import { DonutChart, BarChart, AreaLineChart } from "../../common/Charts";
import {
  DashboardPeriod,
  PERIOD_OPTIONS,
  generateTrendData,
  generateVolumeData,
} from "../../../utils/dashboardPeriodUtils";

interface TenantOverviewTabProps {
  stats: CashflowStats;
  orders: Order[];
  tenants: Tenant[];
  tenantId: string;
  currentUserRole: Role;
  currentUser?: User | null;
  currentShift?: CashierShift | null;
  enableCashierShift?: boolean;
  onOpenShiftModal?: () => void;
  onCloseShiftModal?: () => void;
  onOpenOrderModal: () => void;
  onOpenExpenseModal: () => void;
  onUpdateStatus: (orderId: string, status: string) => void;
  getWaLink: (order: Order) => string;
  setActiveTab: (tab: TabType) => void;
  waData?: WAStatusData;
  onSendDirectWa?: (order: Order) => Promise<{ success: boolean; error?: string }>;
}

export const TenantOverviewTab: React.FC<TenantOverviewTabProps> = ({
  stats,
  orders,
  tenants,
  tenantId,
  currentUserRole,
  currentUser,
  currentShift,
  enableCashierShift = true,
  onOpenShiftModal,
  onCloseShiftModal,
  onOpenOrderModal,
  onOpenExpenseModal,
  onUpdateStatus,
  getWaLink,
  setActiveTab,
  waData,
  onSendDirectWa,
}) => {
  const confirm = useConfirm();
  const [sendingWaId, setSendingWaId] = useState<string | null>(null);

  // Period filter state (no longer limited to weekly!)
  const [selectedPeriod, setSelectedPeriod] = useState<DashboardPeriod>("7d");

  const activeTenant =
    tenants.find((t) => t.id === tenantId) ||
    tenants[0] || {
      id: tenantId || "tenant-active",
      outletName: currentUser?.tenantName || "Outlet Laundry",
      phone: "-",
      address: "-",
      status: "active" as const,
      totalOrders: 0,
      totalOmset: 0,
    };

  const readyOrders = orders.filter((o) => o.status === "ready");

  const now = Date.now();
  const isSlaLate = (order: Order) =>
    Boolean(
      order.estimatedCompletionAt &&
        new Date(order.estimatedCompletionAt).getTime() < now &&
        order.status !== "ready" &&
        order.status !== "completed" &&
        order.status !== "cancelled"
    );

  const lateSlaOrders = orders.filter(isSlaLate);

  // Deteksi cucian menginap lama di rak (> 3 hari)
  const overduePickupOrders = readyOrders.filter(
    (o) => now - new Date(o.createdAt).getTime() > 3 * 24 * 60 * 60 * 1000
  );

  const handleCompleteOrder = async (order: Order) => {
    const confirmed = await confirm({
      title: "Tandai Cucian Selesai?",
      description: (
        <span>
          Tandai pesanan <strong>{order.invoiceNo}</strong> untuk pelanggan{" "}
          <strong>{order.customer?.name || "Pelanggan"}</strong> sebagai selesai / sudah diambil?
        </span>
      ),
      confirmText: "Ya, Tandai Selesai",
      cancelText: "Batal",
      variant: "info",
    });

    if (confirmed) {
      onUpdateStatus(order.id, "completed");
    }
  };

  const isShiftActive = Boolean(currentShift && currentShift.status === "open");

  // 1. Tren Nilai Pesanan (Dynamic Period)
  const ownerTrend = useMemo(() => {
    return generateTrendData(orders, selectedPeriod, {
      tenantId: activeTenant.id,
    });
  }, [orders, selectedPeriod, activeTenant.id]);

  // 2. Komposisi Status Pesanan Cucian (DonutChart)
  const orderStatusDonutData = useMemo(() => {
    let pending = 0;
    let washing = 0;
    let dryingIroning = 0;
    let ready = 0;
    let completed = 0;

    orders.forEach((o) => {
      if (o.status === "pending") pending++;
      else if (o.status === "washing") washing++;
      else if (o.status === "drying_ironing" || o.status === "process") dryingIroning++;
      else if (o.status === "ready") ready++;
      else if (o.status === "completed") completed++;
    });

    const items = [
      { label: "Antrian / Baru", value: pending, color: "#f59e0b" },
      { label: "Proses Cuci", value: washing, color: "#0ea5e9" },
      { label: "Kering & Setrika", value: dryingIroning, color: "#8b5cf6" },
      { label: "Siap Diambil", value: ready, color: "#10b981" },
      { label: "Selesai", value: completed, color: "#3b82f6" },
    ].filter((item) => item.value > 0);

    return items.length > 0 ? items : [{ label: "Belum Ada Pesanan", value: 1, color: "#94a3b8" }];
  }, [orders]);

  // 3. Volume Order Harian (Dynamic Period)
  const ownerVolume = useMemo(() => {
    return generateVolumeData(orders, selectedPeriod, {
      tenantId: activeTenant.id,
      defaultColor: "#10b981",
    });
  }, [orders, selectedPeriod, activeTenant.id]);

  // Format subscription info
  const subscriptionText = activeTenant.subscriptionUntil
    ? new Date(activeTenant.subscriptionUntil).toLocaleDateString("id-ID", { timeZone: WIB_TIME_ZONE,
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Aktif";

  return (
    <div className="space-y-6">
      {/* Header Dashboard Tenant Owner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 tracking-tight">
              {activeTenant.outletName}
            </h1>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0">
              <Store className="w-3 h-3 text-sky-600 shrink-0" />
              <span>Owner Cabang</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full whitespace-nowrap shrink-0">
              <ShieldCheck className="w-3 h-3 text-emerald-600 shrink-0" />
              <span>Lisensi s.d {subscriptionText}</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
            {activeTenant.address} {activeTenant.phone && `· Telp: ${activeTenant.phone}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={onOpenOrderModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Order Baru</span>
          </button>
          <button
            onClick={onOpenExpenseModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <DollarSign className="w-3.5 h-3.5 text-zinc-500" />
            <span>Catat Biaya</span>
          </button>
        </div>
      </div>

      {/* Modern Dashboard Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-zinc-200/90 p-3 sm:p-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-50 border border-zinc-200 px-2.5 py-1 font-semibold text-zinc-800">
            <Calendar className="w-3.5 h-3.5 text-zinc-500" aria-hidden="true" />
            <span>{ownerTrend.periodLabel}</span>
          </span>
          <span className="text-[11px] font-medium text-zinc-500">
            {ownerTrend.dateRangeText}
          </span>
        </div>

        <div className="flex items-center justify-end shrink-0">
          <FilterPanel
            title="Filter dashboard"
            activeCount={selectedPeriod !== "7d" ? 1 : 0}
            onReset={() => setSelectedPeriod("7d")}
          >
            <FilterChoiceGroup
              legend="Periode"
              type="radio"
              options={PERIOD_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
              selected={[selectedPeriod]}
              onChange={(val) => setSelectedPeriod(val as DashboardPeriod)}
              columns="grid-cols-2 sm:grid-cols-3"
            />
          </FilterPanel>
        </div>
      </div>

      {/* 4 Financial & Operational KPI Cards (Polished & Harmonious) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* Pemasukan */}
        <div className="rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/80 via-white to-white p-4 sm:p-5 shadow-2xs hover:shadow-xs hover:border-emerald-300 transition">
          <div className="flex items-center justify-between text-xs text-emerald-900 font-bold">
            <span>Pemasukan Toko</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-black text-zinc-900 tracking-tight font-mono">
            Rp {stats.totalIncome.toLocaleString("id-ID")}
          </div>
          <p className="text-[11px] text-emerald-700 font-medium mt-1 truncate">
            Belum lunas: Rp {stats.pendingPaymentAmount.toLocaleString("id-ID")}
          </p>
        </div>

        {/* Pengeluaran */}
        <div className="rounded-2xl border border-rose-200/90 bg-gradient-to-br from-rose-50/80 via-white to-white p-4 sm:p-5 shadow-2xs hover:shadow-xs hover:border-rose-300 transition">
          <div className="flex items-center justify-between text-xs text-rose-900 font-bold">
            <span>Pengeluaran Toko</span>
            <div className="w-8 h-8 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-xs">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-black text-zinc-900 tracking-tight font-mono">
            Rp {stats.totalExpense.toLocaleString("id-ID")}
          </div>
          <p className="text-[11px] text-rose-700 font-medium mt-1 truncate">
            Biaya operasional outlet
          </p>
        </div>

        {/* Laba Bersih */}
        <div className="rounded-2xl border border-blue-200/90 bg-gradient-to-br from-blue-50/80 via-white to-white p-4 sm:p-5 shadow-2xs hover:shadow-xs hover:border-blue-300 transition">
          <div className="flex items-center justify-between text-xs text-blue-900 font-bold">
            <span>Laba Bersih</span>
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div
            className={`mt-2.5 text-xl sm:text-2xl font-black tracking-tight font-mono ${
              stats.netProfit >= 0 ? "text-zinc-900" : "text-rose-700"
            }`}
          >
            {formatCurrency(stats.netProfit)}
          </div>
          <p className="text-[11px] text-blue-700 font-medium mt-1 truncate">
            Pemasukan − Pengeluaran
          </p>
        </div>

        {/* Cucian Aktif */}
        <div className="rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/80 via-white to-white p-4 sm:p-5 shadow-2xs hover:shadow-xs hover:border-amber-300 transition">
          <div className="flex items-center justify-between text-xs text-amber-900 font-bold">
            <span>Dalam Proses</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
              <Waves className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-black text-zinc-900 tracking-tight font-mono">
            {stats.activeOrdersCount} <span className="text-xs font-semibold text-amber-700 font-sans">Order</span>
          </div>
          <p className="text-[11px] text-amber-700 font-medium mt-1 truncate">
            {stats.readyOrdersCount} pesanan siap diambil
          </p>
        </div>
      </div>

      {/* SaaS Analytics Visual Charts Grid */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-zinc-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-emerald-600" />
              <span>Analitik & Performa Toko</span>
            </h2>
            <p className="text-xs text-zinc-500">
              Tren nilai pesanan ({ownerTrend.periodLabel}), komposisi status antrian cucian, dan volume pesanan
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Chart 1: Tren Omset (AreaLineChart) */}
          <div className="lg:col-span-2">
            <AreaLineChart
              title={`Tren Nilai Pesanan (${ownerTrend.periodLabel})`}
              subtitle="Pergerakan omset cucian laundry masuk"
              data={ownerTrend.chartData}
              height={230}
              currencyPrefix="Rp "
              color="#059669"
              summaryMetrics={{
                totalLabel: `Total Nilai Pesanan (${ownerTrend.periodLabel})`,
                totalValue: ownerTrend.totalOmset,
                avgLabel: "Rata-rata",
                avgValue: ownerTrend.averageOmset,
                peakLabel: ownerTrend.peakPoint ? `Puncak (${ownerTrend.peakPoint.label})` : "Puncak",
                peakValue: ownerTrend.peakPoint ? ownerTrend.peakPoint.value : 0,
              }}
            />
          </div>

          {/* Chart 2: Komposisi Status Pesanan (DonutChart) */}
          <div className="lg:col-span-1">
            <DonutChart
              title="Status Antrian Cucian"
              subtitle="Sebaran tahapan operasional pakaian"
              data={orderStatusDonutData}
              centerTitle={`${orders.length}`}
              centerSubtitle="Total Order"
              size={140}
            />
          </div>
        </div>

        {/* Chart 3: Volume Order (BarChart) */}
        <div className="w-full">
          <BarChart
            title={`Volume Pesanan (${ownerTrend.periodLabel})`}
            subtitle={`Jumlah transaksi nota laundry yang dibuat per waktu (${ownerVolume.totalOrders} total nota)`}
            data={ownerVolume.chartData}
            height={190}
            barColor="#10b981"
            valueUnit=" Nota"
          />
        </div>
      </div>

      {/* Monitoring Shift Kasir & Pengawasan Kas Laci Real-Time */}
      {enableCashierShift !== false && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-zinc-200/80 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3.5 border-b border-zinc-100 gap-2">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shadow-xs ${
                  isShiftActive ? "bg-emerald-600 text-white" : "bg-zinc-100 text-zinc-500"
                }`}
              >
                <Calculator className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-zinc-900 text-sm">
                    Pengawasan Kas Laci & Shift Kasir
                  </h3>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.2 rounded-md ${
                      isShiftActive
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                        : "bg-zinc-100 text-zinc-600 border border-zinc-200"
                    }`}
                  >
                    {isShiftActive ? "Kasir Bertugas" : "Shift Belum Buka"}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Monitoring modal awal kembalian dan uang fisik kas laci saat ini
                </p>
              </div>
            </div>

            <button
              onClick={() => setActiveTab("cashflow")}
              className="text-xs font-medium text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 transition cursor-pointer self-start sm:self-center"
            >
              <span>Audit Riwayat Shift</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {isShiftActive ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-3.5 text-xs">
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-100">
                <span className="text-zinc-500 block text-[11px]">Kasir Bertugas</span>
                <span className="font-bold text-zinc-900 text-sm truncate block mt-0.5">
                  {currentShift?.cashierName || "Kasir"}
                </span>
                <span className="text-[10px] text-zinc-400 block mt-0.5">
                  Buka:{" "}
                  {new Date(currentShift!.openedAt).toLocaleTimeString("id-ID", { timeZone: WIB_TIME_ZONE,
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>

              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-100">
                <span className="text-zinc-500 block text-[11px]">Modal Awal Kas</span>
                <span className="font-bold text-zinc-900 text-sm font-mono block mt-0.5">
                  {formatCurrency(currentShift!.startingCash)}
                </span>
                <span className="text-[10px] text-zinc-400 block mt-0.5">
                  Kembalian awal laci
                </span>
              </div>

              <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-100">
                <span className="text-emerald-800 block text-[11px]">Tunai Masuk Shift</span>
                <span className="font-bold text-emerald-800 text-sm font-mono block mt-0.5">
                  {formatCurrency(currentShift!.systemCashTotal)}
                </span>
                <span className="text-[10px] text-emerald-700/80 block mt-0.5">
                  Dari order tunai shift ini
                </span>
              </div>

              <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-100">
                <span className="text-blue-800 block text-[11px]">Estimasi Total Kas</span>
                <span className="font-bold text-blue-900 text-sm font-mono block mt-0.5">
                  {formatCurrency(currentShift!.startingCash + currentShift!.systemCashTotal)}
                </span>
                <span className="text-[10px] text-blue-700/80 block mt-0.5">
                  Fisik uang di laci kasir
                </span>
              </div>
            </div>
          ) : (
            <div className="py-5 text-center text-zinc-500 text-xs">
              Belum ada kasir yang membuka shift untuk sesi kerja hari ini. Kas laci dalam kondisi aman/tutup.
            </div>
          )}
        </div>
      )}

      {/* SLA & Alert Cucian Menginap */}
      {(lateSlaOrders.length > 0 || overduePickupOrders.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {lateSlaOrders.length > 0 && (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold text-rose-950">
                  {lateSlaOrders.length} Pesanan Melewati Batas SLA
                </h4>
                <p className="text-xs text-rose-800 mt-0.5">
                  Harap instruksikan staf cuci untuk memprioritaskan penyelesaian agar tidak terjadi komplain pelanggan.
                </p>
                <button
                  onClick={() => setActiveTab("orders")}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-rose-900 underline cursor-pointer"
                >
                  <span>Lihat Pesanan Telat SLA</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {overduePickupOrders.length > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
              <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-xs font-bold text-amber-950">
                  {overduePickupOrders.length} Cucian Menginap {">"} 3 Hari
                </h4>
                <p className="text-xs text-amber-800 mt-0.5">
                  Cucian sudah siap diambil di rak tetapi belum diambil pelanggan. Hubungi pelanggan via WhatsApp.
                </p>
                <button
                  onClick={() => setActiveTab("orders")}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-amber-900 underline cursor-pointer"
                >
                  <span>Lihat Cucian Menginap</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2-Column Section: Ready for Pickup & Store Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Siap Diambil (2 cols) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-zinc-200/80 p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3.5">
            <div>
              <h3 className="font-bold text-zinc-900 text-sm">Cucian Siap Diambil</h3>
              <p className="text-xs text-zinc-400">Hubungi pelanggan atau konfirmasi serah terima</p>
            </div>
            <button
              onClick={() => setActiveTab("orders")}
              className="text-xs text-blue-700 hover:text-blue-900 font-medium flex items-center gap-1 transition cursor-pointer"
            >
              Lihat Semua <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {readyOrders.length === 0 ? (
            <div className="text-center py-10 border border-dashed border-zinc-200 rounded-xl text-zinc-400 text-xs">
              Tidak ada cucian yang sedang menunggu pengambilan saat ini
            </div>
          ) : (
            <div className="space-y-2.5">
              {readyOrders.slice(0, 5).map((order) => (
                <div
                  key={order.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl bg-zinc-50/80 border border-zinc-200/80 gap-3 hover:border-zinc-300 transition"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-zinc-900 text-xs">
                        {order.customer?.name || "Pelanggan Umum"}
                      </span>
                      <span className="font-mono text-zinc-500 text-xs">
                        {order.invoiceNo}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1">
                      {order.serviceType} ({order.weightOrQty} {order.unit})
                      {" · "}
                      <span className="font-bold text-zinc-900 font-mono">
                        Rp {order.totalAmount.toLocaleString("id-ID")}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                    <button
                      type="button"
                      disabled={sendingWaId === order.id}
                      onClick={async (e) => {
                        if (waData?.status === "connected" && onSendDirectWa && !e.shiftKey) {
                          setSendingWaId(order.id);
                          try {
                            await onSendDirectWa(order);
                          } finally {
                            setSendingWaId(null);
                          }
                        } else {
                          window.open(getWaLink(order), "_blank");
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs flex items-center gap-1.5 transition shadow-xs cursor-pointer disabled:opacity-50"
                      title={
                        waData?.status === "connected"
                          ? "Kirim Langsung Notifikasi via WhatsApp Toko"
                          : "Buka WhatsApp Web"
                      }
                    >
                      {sendingWaId === order.id ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                      )}
                      <span>WA</span>
                    </button>
                    <button
                      onClick={() => handleCompleteOrder(order)}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-zinc-100 text-zinc-700 font-medium text-xs flex items-center gap-1.5 transition border border-zinc-200 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Selesai
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Financial & Store Snapshot (1 col) */}
        <div className="bg-white rounded-2xl border border-zinc-200/80 p-4 sm:p-5 shadow-xs flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-zinc-900 text-sm mb-3">Ringkasan Keuangan</h3>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between items-center py-2 border-b border-zinc-100">
                <span className="text-zinc-500">Total Transaksi</span>
                <span className="font-bold text-zinc-900">{stats.totalOrdersCount} Order</span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-zinc-100">
                <span className="text-zinc-500">Pemasukan Lunas</span>
                <span className="font-bold text-emerald-700 font-mono">
                  Rp {stats.totalIncome.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex justify-between items-center py-2 border-b border-zinc-100">
                <span className="text-zinc-500">Pengeluaran Toko</span>
                <span className="font-bold text-rose-700 font-mono">
                  Rp {stats.totalExpense.toLocaleString("id-ID")}
                </span>
              </div>
              <div className="flex justify-between items-center py-2.5">
                <span className="font-semibold text-zinc-900">Laba Bersih</span>
                <span
                  className={`font-bold text-sm font-mono ${
                    stats.netProfit >= 0 ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  Rp {stats.netProfit.toLocaleString("id-ID")}
                </span>
              </div>
            </div>

            {/* Gateway Status */}
            <div className="mt-4 p-3 rounded-xl bg-zinc-50 border border-zinc-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <WhatsAppIcon className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-medium text-zinc-700">WhatsApp Gateway</span>
              </div>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 inline-flex items-center ${
                  waData?.status === "connected"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-zinc-200 text-zinc-600"
                }`}
              >
                {waData?.status === "connected" ? "Terhubung" : "Mode Manual / Putus"}
              </span>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center gap-2">
            <button
              onClick={() => setActiveTab("cashflow")}
              className="flex-1 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-medium text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs"
            >
              <span>Buku Kas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setActiveTab("services")}
              className="p-2 rounded-xl border border-zinc-200 hover:bg-zinc-100 text-zinc-700 transition cursor-pointer"
              title="Kelola Tarif Layanan"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
