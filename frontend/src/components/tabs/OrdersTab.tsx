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
  History,
  RefreshCw,
  X,
  BarChart3,
} from "lucide-react";
import WhatsAppIcon from "../common/WhatsAppIcon";
import { ModalWrapper } from "../common/ModalWrapper";
import { OrderFinancialModal } from "../modals/OrderFinancialModal";
import { canReceiveOrderPayment, orderPaymentLabel } from "../../utils/orderCash";
import { businessDateKey, WIB_TIME_ZONE } from "../../utils/businessDate";
import { Order, Role, Tenant } from "../../types";
import { DataTable, DataTableColumn } from "../common/DataTable";
import { RowActionMenu, RowActionItem } from "../common/RowActionMenu";
import { CompactMetricStrip, PageToolbar } from "../common/PageToolbar";
import { EmptyStateWalkthrough } from "../common/EmptyStateWalkthrough";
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
  const [quickPayOrder, setQuickPayOrder] = useState<Order | null>(null);
  const [financialOrder, setFinancialOrder] = useState<Order | null>(null);
  const [savingPayment, setSavingPayment] = useState(false);
  const [showAnalytics, setShowAnalytics] = useState(false);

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
      defaultColor: "#2563eb",
    });
  }, [orders, chartPeriod]);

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

  // Table column definitions
  const columns = useMemo<DataTableColumn<Order>[]>(() => [
    {
      id: "invoice",
      header: "No. Nota",
      enableHiding: false,
      accessorFn: (order) => order.invoiceNo,
      exportValue: (order) => order.invoiceNo,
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
    {
      id: "createdAt",
      header: "Tanggal",
      hiddenByDefault: true,
      accessorFn: (order) => businessDateKey(order.createdAt),
      filter: { kind: "date" },
      cell: (order) => (
        <span className="font-mono text-xs text-zinc-600 whitespace-nowrap">
          {businessDateKey(order.createdAt)}
        </span>
      ),
    },
    ...(isSuperAdmin
      ? [
          {
            id: "outlet",
            header: "Cabang",
            accessorFn: (order: Order) =>
              tenants.find((t) => t.id === order.tenantId)?.outletName || order.tenantId || "Outlet",
            filter:
              tenants.length > 0
                ? {
                    kind: "choices" as const,
                    options: tenants.map((t) => ({ value: t.id, label: t.outletName })),
                  }
                : undefined,
            filterValues: (order: Order) => [order.tenantId],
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
      accessorFn: (order) => order.customer?.name || "Pelanggan Umum",
      exportValue: (order) => `${order.customer?.name || "Pelanggan Umum"} (${order.customer?.phone || "-"})`,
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
      accessorFn: (order) => order.serviceType,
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
      align: "right",
      accessorFn: (order) => order.totalAmount,
      filter: { kind: "number" },
      cell: (order) => (
        <span className="font-bold text-zinc-900 text-xs whitespace-nowrap tabular-nums">
          Rp {order.totalAmount.toLocaleString("id-ID")}
        </span>
      ),
    },
    {
      id: "payment",
      header: "Pembayaran",
      className: "whitespace-nowrap min-w-[110px]",
      accessorFn: (order) => orderPaymentLabel(order),
      filter: {
        kind: "choices",
        options: [
          { value: "unpaid", label: "Belum lunas" },
          { value: "paid", label: "Lunas" },
          { value: "refunded", label: "Refund" },
          ...(currentUserRole === "tenant_owner"
            ? [{ value: "review", label: "Perlu rekonsiliasi" }]
            : []),
        ],
      },
      filterValues: (order) => {
        const vals: string[] = [order.paymentStatus];
        if (order.paymentNeedsReview) vals.push("review");
        return vals;
      },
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
      accessorFn: (order) => order.status,
      filter: {
        kind: "choices",
        options: [
          { value: "process", label: "Diproses" },
          { value: "ready", label: "Siap diambil" },
          { value: "completed", label: "Selesai" },
          { value: "cancelled", label: "Dibatalkan" },
          { value: "late_sla", label: "Telat SLA" },
          { value: "overdue", label: "Menginap (> 3 hari)" },
        ],
      },
      filterValues: (order) => {
        const vals: string[] = [
          ["process", "pending", "washing", "drying_ironing"].includes(order.status)
            ? "process"
            : order.status,
        ];
        if (isSlaLate(order)) vals.push("late_sla");
        if (isOrderOverdue(order)) vals.push("overdue");
        return vals;
      },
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
      pin: "right",
      className: "w-12",
      enableHiding: false,
      enableSorting: false,
      excludeFromExport: true,
      accessorFn: (order) => order.id,
      cell: (order) => {
        const canEdit =
          !isSuperAdmin &&
          order.status !== "completed" &&
          order.status !== "cancelled" &&
          order.paymentStatus === "unpaid";
        const canSendWa = order.status !== "completed" && order.status !== "cancelled";
        const hasWaLogs = Boolean(
          onOpenWaLogsModal && (order.waSent || (order.waLogsCount && order.waLogsCount > 0))
        );
        const canCancel =
          !isSuperAdmin &&
          order.status !== "cancelled" &&
          (currentUserRole === "tenant_owner" ||
            (order.paymentStatus === "unpaid" && order.status !== "completed"));
        const canDelete =
          currentUserRole === "tenant_owner" &&
          order.status === "cancelled" &&
          order.paymentStatus === "unpaid" &&
          !order.replacesOrderId;
        const canReplace =
          currentUserRole === "tenant_owner" &&
          order.paymentStatus === "refunded" &&
          !order.replacementOrderId;

        const items: RowActionItem[] = [
          {
            id: "receipt",
            label: "Lihat / Cetak Nota",
            icon: <Printer className="w-3.5 h-3.5" aria-hidden="true" />,
            tone: "primary",
            onSelect: () => onOpenReceiptModal(order),
          },
          ...(canEdit
            ? [
                {
                  id: "edit",
                  label: "Edit Pesanan",
                  icon: <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />,
                  onSelect: () => onOpenEditOrderModal(order),
                },
              ]
            : []),
          ...(canSendWa
            ? isWaConnected && onSendDirectWa
              ? [
                  {
                    id: "wa-direct",
                    label: sendingWaId === order.id ? "Mengirim WhatsApp..." : "Kirim WhatsApp Langsung",
                    hint: order.status === "ready" ? "Notifikasi siap diambil" : "Konfirmasi nota",
                    icon:
                      sendingWaId === order.id ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                      ),
                    tone: "success" as const,
                    disabled: sendingWaId === order.id,
                    onSelect: () => {
                      setSendingWaId(order.id);
                      void onSendDirectWa(order).finally(() => setSendingWaId(null));
                    },
                  },
                  {
                    id: "wa-web",
                    label: "Buka WhatsApp Web",
                    icon: <WhatsAppIcon className="w-3.5 h-3.5" />,
                    onSelect: () => {
                      window.open(getWaLink(order), "_blank");
                    },
                  },
                ]
              : [
                  {
                    id: "wa-web",
                    label: "Kirim via WhatsApp Web",
                    hint: order.status === "ready" ? "Notifikasi siap diambil" : "Konfirmasi nota",
                    icon: <WhatsAppIcon className="w-3.5 h-3.5" />,
                    tone: "success" as const,
                    onSelect: () => {
                      window.open(getWaLink(order), "_blank");
                    },
                  },
                ]
            : []),
          ...(hasWaLogs
            ? [
                {
                  id: "wa-logs",
                  label: "Riwayat Log WhatsApp",
                  icon: <History className="w-3.5 h-3.5" aria-hidden="true" />,
                  tone: "success" as const,
                  onSelect: () => onOpenWaLogsModal!(order),
                },
              ]
            : []),
          ...(canReplace
            ? [
                {
                  id: "replace",
                  label: "Buat Nota Pengganti",
                  icon: <Plus className="w-3.5 h-3.5" aria-hidden="true" />,
                  tone: "primary" as const,
                  onSelect: () => onReplaceOrder(order),
                },
              ]
            : []),
          ...(canCancel
            ? [
                {
                  id: "cancel",
                  label: "Batalkan Pesanan",
                  icon: <XCircle className="w-3.5 h-3.5" aria-hidden="true" />,
                  tone: "danger" as const,
                  dividerBefore: true,
                  onSelect: () => onCancelOrder(order),
                },
              ]
            : []),
          ...(canDelete
            ? [
                {
                  id: "delete",
                  label: "Hapus Pesanan",
                  icon: <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />,
                  tone: "danger" as const,
                  dividerBefore: !canCancel,
                  onSelect: () => onDeleteOrder(order.id),
                },
              ]
            : []),
        ];

        return <RowActionMenu label={`Aksi untuk nota ${order.invoiceNo}`} items={items} />;
      },
    },
  ], [isSuperAdmin, tenants, currentUserRole, sendingWaId, isWaConnected, onSendDirectWa, getWaLink, onOpenWaLogsModal, onUpdateStatus, onOpenReceiptModal, onOpenEditOrderModal, onCancelOrder, onDeleteOrder, onReplaceOrder]);

  // Metrik Ringkasan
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
  const lateSlaCount = orders.filter(isSlaLate).length;
  const unpaidCount = orders.filter((o) => o.paymentStatus === "unpaid" && o.status !== "cancelled").length;

  return (
    <div className="space-y-3.5">
      {!isSuperAdmin && (
        <PageToolbar
          sticky="always"
          className="w-full"
          badge={
            <span className="inline-flex items-center rounded-md bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 tabular-nums">
              {totalOrdersCount} nota
            </span>
          }
          actions={
            <>
              <button
                type="button"
                aria-pressed={showAnalytics}
                onClick={() => setShowAnalytics((prev) => !prev)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer ${
                  showAnalytics
                    ? "border-blue-200 bg-blue-50 text-blue-900"
                    : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Analitik</span>
              </button>
              <button
                id="tour-new-order-btn"
                type="button"
                onClick={onOpenOrderModal}
                className="min-h-9 bg-blue-700 hover:bg-blue-800 text-white font-semibold px-3 rounded-lg text-xs inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Order Baru</span>
              </button>
            </>
          }
        />
      )}

      <CompactMetricStrip
        items={
          isSuperAdmin
            ? [
                { id: "total", label: "Total Pesanan", value: `${totalOrdersCount}`, tone: "blue" },
                { id: "process", label: "Dalam Proses", value: `${inProgressCount}`, tone: "amber" },
                { id: "ready", label: "Siap Diambil", value: `${readyCount}`, tone: "indigo" },
                { id: "completed", label: "Pesanan Selesai", value: `${completedCount}`, tone: "emerald" },
              ]
            : [
                { id: "process", label: "Diproses", value: `${inProgressCount}`, tone: "amber" },
                { id: "ready", label: "Siap Diambil", value: `${readyCount}`, tone: "emerald" },
                { id: "late", label: "Telat SLA", value: `${lateSlaCount}`, tone: lateSlaCount > 0 ? "rose" : "neutral" },
                { id: "unpaid", label: "Belum Lunas", value: `${unpaidCount}`, tone: unpaidCount > 0 ? "blue" : "neutral" },
              ]
        }
      />

      {/* Toggleable Analytics Charts for Cashier / Owner */}
      {!isSuperAdmin && showAnalytics && (
        <div className="bg-white rounded-xl border border-zinc-200/90 p-3.5 sm:p-4 shadow-2xs space-y-3">
          <StatProgressBar
            title="Alur Antrian Cucian Aktif"
            items={cashierStatusData.length > 0 ? cashierStatusData : [{ label: "Kosong", value: 1, color: "#94a3b8" }]}
          />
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
        </div>
      )}

      {/* TanStack DataTable */}
      <DataTable
        tableId="orders"
        label="Daftar Pesanan"
        data={orders}
        columns={columns}
        keyExtractor={(item) => item.id}
        searchPlaceholder="Cari pesanan (no. nota, pelanggan, telepon, layanan)..."
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchText={(order) =>
          `${order.invoiceNo} ${order.customer?.name || ""} ${order.customer?.phone || ""} ${order.serviceType}`
        }
        exportFilename="pesanan-cleanique.csv"
        emptyMessage="Tidak ada pesanan yang sesuai."
        emptyContent={
          orders.length === 0 ? (
            <EmptyStateWalkthrough
              title="Belum Ada Pesanan Laundry Aktif"
              description="Pelanggan baru datang? Catat cucian kiloan atau satuan dengan cepat, pilih layanan, dan langsung cetak nota struk thermal."
              tips={[
                "Bisa langsung timbang kiloan atau input item satuan (bedcover, sepatu).",
                "Nota otomatis terkirim ke WhatsApp pelanggan jika nomor WA diisi.",
                "Pastikan kasir sudah melakukan Buka Shift di pojok kanan atas.",
              ]}
            />
          ) : undefined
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
