import React, { useState, useMemo } from "react";
import {
  Plus,
  Printer,
  Phone,
  Edit3,
  Trash2,
  XCircle,
  Store,
  CheckCircle,
  Lock,
  Clock,
  CheckCircle2,
  ShoppingBag,
  History,
  RefreshCw,
  X,
  BarChart3,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import WhatsAppIcon from "../common/WhatsAppIcon";
import { ModalWrapper } from "../common/ModalWrapper";
import { OrderFinancialModal } from "../modals/OrderFinancialModal";
import { canReceiveOrderPayment, orderPaymentLabel } from "../../utils/orderCash";
import { WIB_TIME_ZONE } from "../../utils/businessDate";
import { Order, OrderStatus, DateFilterPreset, Role, Tenant } from "../../types";
import {
  ShadcnDataTable,
  ColumnDef,
  filterByDatePreset,
} from "../common/ShadcnDataTable";
import { EmptyStateWalkthrough } from "../common/EmptyStateWalkthrough";
import { FilterChoiceGroup, FilterPanel } from "../common/FilterPanel";
import { DonutChart, BarChart, StatProgressBar } from "../common/Charts";
import { DashboardPeriod, generateVolumeData } from "../../utils/dashboardPeriodUtils";

interface OrdersTabProps {
  orders: Order[];
  tenants?: Tenant[];
  currentUserRole?: Role;
  onOpenOrderModal: () => void;
  onUpdateStatus: (orderId: string, status: string) => void;
  onUpdatePayment: (orderId: string, paymentStatus: string, paymentMethod?: string) => Promise<boolean>;
  onRefreshOrders: () => Promise<unknown>;
  onReplaceOrder: (order: Order) => void;
  getWaLink: (order: Order) => string;
  onOpenReceiptModal: (order: Order) => void;
  onOpenEditOrderModal: (order: Order) => void;
  onCancelOrder: (order: Order) => void;
  onDeleteOrder: (orderId: string) => void;
  onOpenWaLogsModal?: (order: Order) => void;
  onSendDirectWa?: (order: Order) => Promise<{ success: boolean; error?: string }>;
  isWaConnected?: boolean;
}

const statusBadgeStyles: Record<string, string> = {
  process: "bg-amber-50 text-amber-800 border-amber-200",
  ready: "bg-emerald-50 text-emerald-800 border-emerald-200",
  completed: "bg-blue-900 text-white border-blue-900",
  cancelled: "bg-rose-50 text-rose-700 border-rose-200",
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  washing: "bg-amber-50 text-amber-800 border-amber-200",
  drying_ironing: "bg-amber-50 text-amber-800 border-amber-200",
};

export const OrdersTab: React.FC<OrdersTabProps> = ({
  orders,
  tenants = [],
  currentUserRole = "staff",
  onOpenOrderModal,
  onUpdateStatus,
  onUpdatePayment,
  onRefreshOrders,
  onReplaceOrder,
  getWaLink,
  onOpenReceiptModal,
  onOpenEditOrderModal,
  onCancelOrder,
  onDeleteOrder,
  onOpenWaLogsModal,
  onSendDirectWa,
  isWaConnected = false,
}) => {
  const isSuperAdmin = currentUserRole === "superadmin";

  const [sendingWaId, setSendingWaId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [datePreset, setDatePreset] = useState<DateFilterPreset>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [tenantFilter, setTenantFilter] = useState<string>("all");
  const [quickPayOrder, setQuickPayOrder] = useState<Order | null>(null);
  const [financialOrder, setFinancialOrder] = useState<Order | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(true);

  // Status distribution for cashier
  const cashierStatusData = useMemo(() => {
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

    return [
      { label: "Antrian Baru", value: pending, color: "#f59e0b" },
      { label: "Sedang Dicuci", value: washing, color: "#0ea5e9" },
      { label: "Kering & Setrika", value: dryingIroning, color: "#8b5cf6" },
      { label: "Siap Diambil", value: ready, color: "#10b981" },
      { label: "Sudah Diambil", value: completed, color: "#3b82f6" },
    ].filter((item) => item.value > 0);
  }, [orders]);

  const [chartPeriod, setChartPeriod] = useState<DashboardPeriod>("7d");

  // Dynamic order volume based on selected period
  const cashierVolume = useMemo(() => {
    return generateVolumeData(orders, chartPeriod, {
      tenantId: tenantFilter !== "all" ? tenantFilter : undefined,
      defaultColor: "#2563eb",
    });
  }, [orders, chartPeriod, tenantFilter]);

  const isOrderOverdue = (order: Order) =>
    order.status === "ready" &&
    Date.now() - new Date(order.createdAt).getTime() > 3 * 24 * 60 * 60 * 1000;

  const isSlaLate = (order: Order) =>
    Boolean(
      order.estimatedCompletionAt &&
        new Date(order.estimatedCompletionAt).getTime() < Date.now() &&
        order.status !== "ready" &&
        order.status !== "completed" &&
        order.status !== "cancelled"
    );

  // Filtering data
  const filteredOrders = orders.filter((order) => {
    const matchSearch =
      order.invoiceNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (order.customer?.name &&
        order.customer.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (order.customer?.phone && order.customer.phone.includes(searchQuery)) ||
      order.serviceType.toLowerCase().includes(searchQuery.toLowerCase());

    const matchStatus =
      statusFilter === "all"
        ? true
        : statusFilter === "late_sla"
        ? isSlaLate(order)
        : statusFilter === "overdue"
        ? isOrderOverdue(order)
        : statusFilter === "process"
        ? ["process", "pending", "washing", "drying_ironing"].includes(order.status)
        : order.status === statusFilter;

    const matchPayment = paymentFilter === "all" || (paymentFilter === "review" ? !!order.paymentNeedsReview : order.paymentStatus === paymentFilter);
    const matchDate = filterByDatePreset(order.createdAt, datePreset);
    const matchTenant = tenantFilter === "all" || order.tenantId === tenantFilter;

    return matchSearch && matchStatus && matchPayment && matchDate && matchTenant;
  });

  // Table column definitions (max 2 kata per header)
  const columns: ColumnDef<Order>[] = [
    {
      id: "invoice",
      header: "No. Nota",
      cell: (order) => {
        const late = isSlaLate(order);
        return (
          <div className="whitespace-nowrap">
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-bold text-zinc-900 text-xs">{order.invoiceNo}</span>
              {late && (
                <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap shrink-0">
                  Telat SLA
                </span>
              )}
            </div>
            <div className="text-[10px] text-zinc-400 mt-0.5">
              {new Date(order.createdAt).toLocaleDateString("id-ID", { timeZone: WIB_TIME_ZONE,
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </div>
            {order.estimatedCompletionAt && (
              <div
                className={`text-[9.5px] mt-0.5 flex items-center gap-1 font-medium ${
                  late ? "text-rose-600 font-semibold" : "text-zinc-500"
                }`}
                title="Target Selesai Layanan"
              >
                <Clock className="w-2.5 h-2.5 shrink-0" />
                <span>
                  SLA: {new Date(order.estimatedCompletionAt).toLocaleDateString("id-ID", { timeZone: WIB_TIME_ZONE,
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            )}
            {order.waSent && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenWaLogsModal && onOpenWaLogsModal(order);
                }}
                className="inline-flex items-center gap-1 font-semibold text-[9.5px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded mt-1 cursor-pointer hover:bg-emerald-100 transition shadow-2xs"
                title="Notifikasi WA terkirim. Klik untuk lihat riwayat pengiriman"
              >
                <WhatsAppIcon className="w-2.5 h-2.5 text-emerald-600" />
                <span>WA Terkirim</span>
              </button>
            )}
          </div>
        );
      },
    },
    ...(isSuperAdmin
      ? [
          {
            id: "outlet",
            header: "Cabang",
            cell: (order: Order) => {
              const outlet = tenants.find((t) => t.id === order.tenantId);
              return (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium bg-blue-50 text-blue-900 border border-blue-200/80 px-2 py-0.5 rounded-md whitespace-nowrap">
                  <Store className="w-3 h-3 text-blue-700 shrink-0" />
                  <span>
                    {outlet?.outletName || order.tenantId || "Outlet"}
                  </span>
                </span>
              );
            },
          },
        ]
      : []),
    {
      id: "customer",
      header: "Pelanggan",
      cell: (order) => (
        <div>
          <div className="font-semibold text-zinc-900 text-xs whitespace-nowrap">
            {order.customer?.name || "Pelanggan Umum"}
          </div>
          <div className="text-[10px] text-zinc-400 flex items-center gap-1 mt-0.5 whitespace-nowrap">
            <Phone className="w-2.5 h-2.5 text-zinc-400" />
            <span className="font-mono">{order.customer?.phone || "-"}</span>
          </div>
        </div>
      ),
    },
    {
      id: "service",
      header: "Layanan",
      cell: (order) => (
        <div>
          <div className="text-zinc-800 text-xs font-medium truncate max-w-[200px]" title={order.serviceType}>
            {order.serviceType}
          </div>
          <div className="text-[10px] text-zinc-400 mt-0.5 whitespace-nowrap">
            {order.items && order.items.length > 1
              ? `${order.items.length} item • Total ${order.weightOrQty} ${order.unit}`
              : `${order.weightOrQty} ${order.unit} @ Rp ${order.pricePerUnit.toLocaleString("id-ID")}`}
          </div>
        </div>
      ),
    },
    {
      id: "total",
      header: "Total",
      cell: (order) => (
        <span className="font-bold text-zinc-900 text-xs whitespace-nowrap">
          Rp {order.totalAmount.toLocaleString("id-ID")}
        </span>
      ),
    },
    {
      id: "payment",
      header: "Pembayaran",
      className: "whitespace-nowrap min-w-[110px]",
      cell: (order) => {
        const canPay = !isSuperAdmin && canReceiveOrderPayment(order);
        const canReview = currentUserRole === "tenant_owner" && (order.paymentStatus !== "unpaid" || order.paymentNeedsReview);
        return (
          <div className="flex flex-col items-start gap-1">
            <span className="text-xs font-semibold text-zinc-700">{orderPaymentLabel(order)}</span>
            {canPay && <button type="button" onClick={() => setQuickPayOrder(order)}
              className="min-h-9 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-semibold text-blue-900 hover:bg-blue-100 focus-visible:ring-2 focus-visible:ring-blue-600">
              Catat Bayar
            </button>}
            {canReview && <button type="button" onClick={() => setFinancialOrder(order)}
              className="min-h-8 rounded-lg px-2 text-xs font-semibold text-blue-800 hover:bg-blue-50">
              {order.paymentNeedsReview ? "Rekonsiliasi" : "Lihat transaksi"}
            </button>}
          </div>
        );
      },
    },
    {
      id: "status",
      header: "Status",
      className: "whitespace-nowrap min-w-[125px]",
      cell: (order) => {
        if (isSuperAdmin) {
          const statusLabels: Record<string, string> = {
            process: "Diproses",
            ready: "Siap Diambil",
            completed: "Selesai",
            cancelled: "Dibatalkan",
            pending: "Diproses",
            washing: "Diproses",
            drying_ironing: "Diproses",
          };
          return (
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span
                className={`inline-flex items-center justify-center text-[11px] font-semibold px-2.5 py-1 rounded-lg border select-none whitespace-nowrap shrink-0 ${
                  statusBadgeStyles[order.status] || "bg-zinc-100 text-zinc-700 border-zinc-200"
                }`}
              >
                {statusLabels[order.status] || order.status}
              </span>
              {isOrderOverdue(order) && (
                <span
                  className="text-[9.5px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md flex items-center gap-1 whitespace-nowrap shrink-0"
                  title="Cucian belum diambil"
                >
                  Menginap {Math.floor((Date.now() - new Date(order.createdAt).getTime()) / 86400000)}h
                </span>
              )}
            </div>
          );
        }

        return (
          <div className="flex items-center gap-1.5 whitespace-nowrap min-w-[115px]">
            {order.status === "cancelled" ? <span className="text-xs text-zinc-600">Dibatalkan</span> : order.status === "completed" ? (
              <div
                className="inline-flex items-center justify-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-300 select-none whitespace-nowrap shrink-0"
                title="Pesanan Selesai (Terkunci)"
              >
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>Selesai</span>
                <Lock className="w-3 h-3 text-emerald-700 ml-0.5 opacity-60 shrink-0" />
              </div>
            ) : (
              <select
                value={
                  ["pending", "washing", "drying_ironing"].includes(order.status)
                    ? "process"
                    : order.status
                }
                onChange={(e) => onUpdateStatus(order.id, e.target.value)}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border cursor-pointer outline-none transition whitespace-nowrap shrink-0 ${
                  statusBadgeStyles[order.status] || "bg-zinc-100 text-zinc-700 border-zinc-200"
                }`}
              >
                <option value="process">Diproses</option>
                <option value="ready">Siap Diambil</option>
                <option value="completed">Selesai</option>
              </select>
            )}
            {isOrderOverdue(order) && (
              <span
                className="text-[9.5px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md flex items-center gap-1 whitespace-nowrap shrink-0"
                title="Cucian belum diambil"
              >
                Menginap {Math.floor((Date.now() - new Date(order.createdAt).getTime()) / 86400000)}h
              </span>
            )}
          </div>
        );
      },
    },
    {
      id: "actions",
      header: "Aksi",
      align: "right",
      cell: (order) => (
        <div className="flex items-center justify-end gap-1.5">
          <button type="button" onClick={() => onOpenReceiptModal(order)} title="Lihat / Cetak Nota" aria-label={`Lihat / Cetak Nota ${order.invoiceNo}`} className="p-1.5 rounded-lg text-zinc-600 hover:text-blue-700 hover:bg-blue-50 border border-zinc-200 transition"><Printer className="w-3.5 h-3.5" /></button>
          {/* Edit Data Pesanan (Khusus Operasional Kasir) */}
          {!isSuperAdmin && order.status !== "completed" && order.status !== "cancelled" && order.paymentStatus === "unpaid" && (
            <button type="button" onClick={() => onOpenEditOrderModal(order)}
              className="rounded-lg border border-zinc-200 p-1.5 text-zinc-600 hover:bg-amber-50" title="Edit Pesanan">
              <Edit3 className="h-4 w-4" />
            </button>
          )}

          {/* WhatsApp Notification: Siap Diambil / Konfirmasi Pesanan */}
          {order.status !== "completed" && order.status !== "cancelled" && (
            <button
              type="button"
              disabled={sendingWaId === order.id}
              onClick={async (e) => {
                if (isWaConnected && onSendDirectWa && !e.shiftKey) {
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
              className={`p-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-50 ${
                order.status === "ready"
                  ? isOrderOverdue(order)
                    ? "bg-amber-600 hover:bg-amber-700 text-white shadow-xs"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                  : "bg-sky-600 hover:bg-sky-700 text-white shadow-xs"
              }`}
              title={
                isWaConnected
                  ? order.status === "ready"
                    ? "Kirim Langsung Notifikasi Siap Diambil via WhatsApp Toko (Owner)"
                    : "Kirim Langsung Konfirmasi Nota via WhatsApp Toko (Owner)"
                  : order.status === "ready"
                    ? "Buka WhatsApp Web (Kirim Notifikasi Siap Diambil)"
                    : "Buka WhatsApp Web (Kirim Konfirmasi Nota)"
              }
            >
              {sendingWaId === order.id ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <WhatsAppIcon className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {/* WhatsApp Logs Audit Button */}
          {onOpenWaLogsModal && (order.waSent || (order.waLogsCount && order.waLogsCount > 0)) && (
            <button
              type="button"
              onClick={() => onOpenWaLogsModal(order)}
              className="p-1.5 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition cursor-pointer"
              title="Riwayat Log WhatsApp"
            >
              <History className="w-3.5 h-3.5 text-emerald-700" />
            </button>
          )}

          {!isSuperAdmin && order.status !== "cancelled" &&
            (currentUserRole === "tenant_owner" || (order.paymentStatus === "unpaid" && order.status !== "completed")) && (
              <button type="button" onClick={() => onCancelOrder(order)}
                className="rounded-lg border border-zinc-200 p-1.5 text-rose-700 hover:bg-rose-50" title="Batalkan Pesanan">
                <XCircle className="h-4 w-4" />
              </button>
            )}
          {currentUserRole === "tenant_owner" && order.status === "cancelled" &&
            order.paymentStatus === "unpaid" && !order.replacesOrderId && (
              <button type="button" onClick={() => onDeleteOrder(order.id)}
                className="rounded-lg border border-zinc-200 p-1.5 text-rose-700 hover:bg-rose-50" title="Hapus Pesanan">
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          {currentUserRole === "tenant_owner" && order.paymentStatus === "refunded" && !order.replacementOrderId && (
            <button type="button" onClick={() => onReplaceOrder(order)}
              className="min-h-8 rounded-lg border border-zinc-200 px-2 text-xs font-semibold hover:bg-zinc-50">
              Nota Pengganti
            </button>
          )}
        </div>
      ),
    },
  ];

  // Metrik Ringkasan Khusus Super Admin
  const totalOrdersCount = orders.length;
  const inProgressCount = orders.filter(
    (o) =>
      o.status === "process" ||
      o.status === "pending" ||
      o.status === "washing" ||
      o.status === "drying_ironing"
  ).length;
  const readyCount = orders.filter((o) => o.status === "ready").length;
  const completedCount = orders.filter((o) => o.status === "completed").length;

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {isSuperAdmin ? (
          <div>
            <h2 className="text-lg font-bold text-zinc-900 tracking-tight">Data Pesanan</h2>
            <p className="text-xs text-zinc-500 mt-0.5">Rekapitulasi pesanan seluruh cabang.</p>
          </div>
        ) : (
          <div>
            <h2 className="text-lg font-bold text-zinc-900 tracking-tight">Pesanan</h2>
            <p className="text-xs text-zinc-500">Daftar pesanan aktif dan riwayat kasir.</p>
          </div>
        )}

        {!isSuperAdmin && (
          <button
            id="tour-new-order-btn"
            onClick={onOpenOrderModal}
            className="bg-gradient-to-r from-blue-900 to-blue-700 hover:from-blue-800 hover:to-blue-600 text-white font-medium px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 self-start shadow-sm transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Order Baru
          </button>
        )}
      </div>

      {/* 4 Metric Cards Ringkasan Jaringan untuk Super Admin */}
      {isSuperAdmin && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
          {/* Total Pesanan - Highlighted Blue Card */}
          <div className="bg-blue-50/70 border border-blue-200 p-4 sm:p-5 rounded-2xl shadow-xs relative overflow-hidden group hover:border-blue-300 transition">
            <div className="flex items-center justify-between text-xs text-blue-800 font-bold">
              <span>Total Pesanan</span>
              <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
                <ShoppingBag className="w-4 h-4" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-zinc-900 mt-2.5 tracking-tight">
              {totalOrdersCount} <span className="text-xs font-semibold text-blue-700">Order</span>
            </div>
            <p className="text-[11px] text-blue-700 font-medium mt-1 truncate">Seluruh pesanan jaringan</p>
          </div>

          {/* Dalam Proses - Sunset Amber */}
          <div className="rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/90 via-orange-50/40 to-white p-4 sm:p-5 shadow-sm relative overflow-hidden group hover:border-amber-300 transition">
            <div className="flex items-center justify-between text-xs text-amber-800 font-semibold">
              <span>Dalam Proses</span>
              <div className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-amber-950 mt-2.5 tracking-tight">
              {inProgressCount} <span className="text-xs font-semibold text-amber-700">Order</span>
            </div>
            <p className="text-[11px] text-amber-700/90 font-medium mt-1 truncate">Sedang diproses laundry</p>
          </div>

          {/* Siap Diambil - Teal */}
          <div className="rounded-2xl border border-teal-200/90 bg-gradient-to-br from-teal-50/90 via-cyan-50/40 to-white p-4 sm:p-5 shadow-sm relative overflow-hidden group hover:border-teal-300 transition">
            <div className="flex items-center justify-between text-xs text-teal-800 font-semibold">
              <span>Siap Diambil</span>
              <div className="w-8 h-8 rounded-xl bg-teal-500 text-white flex items-center justify-center shadow-xs">
                <CheckCircle className="w-4 h-4" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-teal-950 mt-2.5 tracking-tight">
              {readyCount} <span className="text-xs font-semibold text-teal-700">Order</span>
            </div>
            <p className="text-[11px] text-teal-700/90 font-medium mt-1 truncate">Menunggu penyerahan</p>
          </div>

          {/* Pesanan Selesai - Mint Emerald */}
          <div className="rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 via-teal-50/40 to-white p-4 sm:p-5 shadow-sm relative overflow-hidden group hover:border-emerald-300 transition">
            <div className="flex items-center justify-between text-xs text-emerald-800 font-semibold">
              <span>Pesanan Selesai</span>
              <div className="w-8 h-8 rounded-xl bg-emerald-500 text-white flex items-center justify-center shadow-xs">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-xl sm:text-2xl font-bold text-emerald-950 mt-2.5 tracking-tight">
              {completedCount} <span className="text-xs font-semibold text-emerald-700">Order</span>
            </div>
            <p className="text-[11px] text-emerald-700/90 font-medium mt-1 truncate">Tuntas & terverifikasi</p>
          </div>
        </div>
      )}

      {/* Visual Analytics Queue Status & Volume for Cashier */}
      {!isSuperAdmin && (
        <div className="bg-white rounded-2xl border border-zinc-200/90 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-zinc-900 text-xs sm:text-sm">
                  Distribusi Antrian & Volume Layanan Kasir
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Pantauan visual progress cucian toko dan statistik order 7 hari terakhir
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAnalytics(!showAnalytics)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 transition cursor-pointer"
            >
              <span>{showAnalytics ? "Ringkas" : "Lihat Chart"}</span>
              {showAnalytics ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Quick Stat Progress Bar (Always visible) */}
          <StatProgressBar
            title="Alur Antrian Cucian Aktif"
            items={cashierStatusData.length > 0 ? cashierStatusData : [{ label: "Kosong", value: 1, color: "#94a3b8" }]}
          />

          {/* Expandable Charts */}
          {showAnalytics && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-zinc-100">
              <DonutChart
                title="Sebaran Status Cucian"
                subtitle="Komposisi cucian di meja kerja"
                data={cashierStatusData.length > 0 ? cashierStatusData : [{ label: "Belum Ada Pesanan", value: 1, color: "#94a3b8" }]}
                centerTitle={`${orders.length}`}
                centerSubtitle="Total Nota"
                size={140}
              />
              <BarChart
                title={`Penerimaan Nota (${chartPeriod === "7d" ? "7 Hari" : chartPeriod === "30d" ? "30 Hari" : "Bulan Ini"})`}
                subtitle={`Aktivitas nota masuk (${cashierVolume.totalOrders} total transaksi)`}
                data={cashierVolume.chartData}
                height={170}
                barColor="#2563eb"
                valueUnit=" Nota"
                actionSlot={
                  <div className="flex items-center gap-1 bg-zinc-100 p-0.5 rounded-lg text-[10px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setChartPeriod("7d")}
                      className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                        chartPeriod === "7d"
                          ? "bg-white text-zinc-900 shadow-2xs font-bold"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      7 Hari
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartPeriod("30d")}
                      className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                        chartPeriod === "30d"
                          ? "bg-white text-zinc-900 shadow-2xs font-bold"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      30 Hari
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartPeriod("this_month")}
                      className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                        chartPeriod === "this_month"
                          ? "bg-white text-zinc-900 shadow-2xs font-bold"
                          : "text-zinc-600 hover:text-zinc-900"
                      }`}
                    >
                      Bulan Ini
                    </button>
                  </div>
                }
              />
            </div>
          )}
        </div>
      )}

      {/* Reusable Data Table */}
      <ShadcnDataTable
        data={filteredOrders}
        columns={columns}
        keyExtractor={(item) => item.id}
        searchPlaceholder="Cari pesanan..."
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        paginationResetKey={JSON.stringify({
          datePreset,
          statusFilter,
          paymentFilter,
          tenantFilter,
        })}
        customFilters={
          <FilterPanel
            title="Filter pesanan"
            activeCount={
              [
                datePreset !== "all",
                statusFilter !== "all",
                paymentFilter !== "all",
                isSuperAdmin && tenants.length > 0 && tenantFilter !== "all",
              ].filter(Boolean).length
            }
            onReset={() => {
              setDatePreset("all");
              setStatusFilter("all");
              setPaymentFilter("all");
              setTenantFilter("all");
            }}
          >
            <FilterChoiceGroup
              legend="Periode"
              type="radio"
              options={[
                { value: "all", label: "Semua waktu" },
                { value: "today", label: "Hari ini" },
                { value: "this_week", label: "Minggu ini" },
                { value: "this_month", label: "Bulan ini" },
                { value: "this_year", label: "Tahun ini" },
              ]}
              selected={[datePreset]}
              onChange={(val) => setDatePreset(val as DateFilterPreset)}
              columns="grid-cols-2 sm:grid-cols-3"
            />

            <div className="grid gap-4 border-t border-zinc-200 pt-4 sm:grid-cols-2">
              <FilterChoiceGroup
                legend="Status pesanan"
                type="radio"
                options={[
                  { value: "all", label: "Semua status" },
                  { value: "late_sla", label: "Telat SLA" },
                  { value: "overdue", label: "Menginap (> 3 hari)" },
                  { value: "process", label: "Diproses" },
                  { value: "ready", label: "Siap diambil" },
                  { value: "completed", label: "Selesai" },
                  { value: "cancelled", label: "Dibatalkan" },
                ]}
                selected={[statusFilter]}
                onChange={(val) => setStatusFilter(val)}
              />

              <FilterChoiceGroup
                legend="Status pembayaran"
                type="radio"
                options={[
                  { value: "all", label: "Semua pembayaran" },
                  { value: "unpaid", label: "Belum lunas" },
                  { value: "paid", label: "Lunas" },
                  { value: "refunded", label: "Refund" },
                  ...(currentUserRole === "tenant_owner"
                    ? [{ value: "review", label: "Perlu rekonsiliasi" }]
                    : []),
                ]}
                selected={[paymentFilter]}
                onChange={(val) => setPaymentFilter(val)}
              />
            </div>

            {isSuperAdmin && tenants.length > 0 && (
              <div className="border-t border-zinc-200 pt-4">
                <FilterChoiceGroup
                  legend="Cabang"
                  type="radio"
                  options={[
                    { value: "all", label: "Semua cabang" },
                    ...tenants.map((t) => ({ value: t.id, label: t.outletName })),
                  ]}
                  selected={[tenantFilter]}
                  onChange={(val) => setTenantFilter(val)}
                  columns="grid-cols-1 sm:grid-cols-2"
                />
              </div>
            )}
          </FilterPanel>
        }
        emptyMessage="Tidak ada pesanan yang sesuai."
        emptyContent={
          <EmptyStateWalkthrough
            title="Belum Ada Pesanan Laundry Aktif"
            description="Pelanggan baru datang? Catat cucian kiloan atau satuan dengan cepat, pilih layanan, dan langsung cetak nota struk thermal."
            tips={[
              "Bisa langsung timbang kiloan atau input item satuan (bedcover, sepatu).",
              "Nota otomatis terkirim ke WhatsApp pelanggan jika nomor WA diisi.",
              "Pastikan kasir sudah melakukan Buka Shift di pojok kanan atas.",
            ]}
          />
        }
        initialPageSize={10}
      />

      <ModalWrapper isOpen={!!quickPayOrder} onClose={() => !savingPayment && setQuickPayOrder(null)} maxWidth="max-w-sm">
        {quickPayOrder && (
          <div role="dialog" aria-modal="true" aria-label="Catat pembayaran" className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold">Catat pembayaran</h4>
              <button type="button" aria-label="Tutup" disabled={savingPayment} onClick={() => setQuickPayOrder(null)}
                className="min-h-9 rounded-lg p-2 hover:bg-zinc-100"><X className="h-4 w-4" /></button>
            </div>
            <p className="break-all text-xs text-zinc-600">{quickPayOrder.invoiceNo}</p>
            <p className="text-lg font-semibold">Rp {quickPayOrder.totalAmount.toLocaleString("id-ID")}</p>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries({ cash: "Tunai", qris: "QRIS", transfer: "Transfer", ewallet: "E-Wallet" }).map(([method, label]) => (
                <button type="button" key={method} disabled={savingPayment} onClick={async () => {
                  setSavingPayment(true);
                  try {
                    if (await onUpdatePayment(quickPayOrder.id, "paid", method)) setQuickPayOrder(null);
                  } finally { setSavingPayment(false); }
                }} className="min-h-10 rounded-lg border border-blue-200 px-3 text-sm font-semibold text-blue-900 hover:bg-blue-50 disabled:opacity-60">{label}</button>
              ))}
            </div>
            {savingPayment && <p role="status" className="text-sm text-zinc-600">Mencatat pembayaran…</p>}
          </div>
        )}
      </ModalWrapper>
      {financialOrder && <OrderFinancialModal key={financialOrder.id} order={financialOrder}
        onSaved={onRefreshOrders} onClose={() => setFinancialOrder(null)} />}
    </div>
  );
};
