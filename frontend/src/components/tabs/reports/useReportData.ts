import { businessDateKey, WIB_TIME_ZONE } from "../../../utils/businessDate";
import { cashReportRows, orderPaymentLabel } from "../../../utils/orderCash";
import { useState, useMemo, useEffect } from "react";
import * as XLSX from "xlsx";
import { Order, Expense, Tenant } from "../../../types";
import { useToast } from "../../common/ToastContext";

export interface ReportMetrics {
  totalRevenue: number;
  pendingRevenue: number;
  totalExpense: number;
  netProfit: number;
  profitMargin: string;
  totalKg: number;
  totalPcs: number;
  paidCount: number;
  unpaidCount: number;
  totalOrders: number;
}

export interface ServiceBreakdownItem {
  name: string;
  count: number;
  total: number;
  qty: number;
  unit: string;
  pct: number;
}

export interface ExpenseBreakdownItem {
  category: string;
  amount: number;
  pct: number;
}

export interface PaymentMethodBreakdownItem {
  method: string;
  count: number;
  amount: number;
}

interface UseReportDataProps {
  orders: Order[];
  expenses: Expense[];
  tenants: Tenant[];
  currentTenantId: string;
  currentUserRole?: string;
}

export function useReportData({
  orders,
  expenses,
  tenants,
  currentTenantId,
  currentUserRole,
}: UseReportDataProps) {
  const toast = useToast();

  // Tenant Selection Filter (Dukungan Audit Super Admin & Sinkronisasi Outlet Aktif)
  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    currentTenantId === "all" ? "all" : currentTenantId
  );
  useEffect(() => {
    setSelectedTenantId(currentTenantId === "all" ? "all" : currentTenantId);
  }, [currentTenantId]);

  // Filters: Rentang Waktu (Date Range)
  const [startDate, setStartDate] = useState(
    businessDateKey().slice(0, 7) + "-01"
  );
  const [endDate, setEndDate] = useState(businessDateKey(new Date()));
  const [paymentFilter, setPaymentFilter] = useState<"all" | "paid" | "unpaid">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Ledger Table Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Active Tenant Info (Dukungan Konsolidasi Seluruh Cabang)
  const activeTenant: Tenant = useMemo(() => {
    if (selectedTenantId === "all" || currentTenantId === "all") {
      if (selectedTenantId !== "all") {
        const found = tenants.find((t) => t.id === selectedTenantId);
        if (found) return found;
      }
      return {
        id: "all",
        outletName: "Konsolidasi Seluruh Cabang",
        phone: tenants[0]?.phone || "-",
        address: "Jaringan Multi-Cabang Laundry Cleanique",
        status: "active",
        totalOrders: orders.length,
        totalOmset: orders
          .filter((o) => o.paymentStatus === "paid")
          .reduce((sum, o) => sum + o.totalAmount, 0),
        customSopRatios: tenants[0]?.customSopRatios,
      };
    }
    return (
      tenants.find((t) => t.id === selectedTenantId) ||
      tenants.find((t) => t.id === currentTenantId) ||
      tenants[0] || {
        id: selectedTenantId || currentTenantId || "tenant-active",
        outletName: "Outlet Laundry",
        phone: "-",
        address: "-",
        status: "active",
        totalOrders: 0,
        totalOmset: 0,
      }
    );
  }, [selectedTenantId, currentTenantId, tenants, orders]);

  // Date range filter helper
  const dateRange = useMemo(() => {
    const start = startDate;
    const end = endDate;

    const formatDateIndo = (dateStr: string) => {
      if (!dateStr) return "";
      const [y, m, d] = dateStr.split("-");
      const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
      return `${parseInt(d, 10)} ${months[parseInt(m, 10) - 1]} ${y}`;
    };

    let label = "Semua Waktu";
    if (startDate && endDate) {
      if (startDate === endDate) {
        label = formatDateIndo(startDate);
      } else {
        label = `${formatDateIndo(startDate)} s/d ${formatDateIndo(endDate)}`;
      }
    } else if (startDate) {
      label = `Mulai ${formatDateIndo(startDate)}`;
    } else if (endDate) {
      label = `Sampai ${formatDateIndo(endDate)}`;
    }

    return { start, end, label };
  }, [startDate, endDate]);

  // Filtered Orders (disaring berdasarkan cabang jika dipilih)
  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchTenant = selectedTenantId === "all" || o.tenantId === selectedTenantId;
      const orderDate = businessDateKey(o.createdAt);
      const matchDate = (!dateRange.start || orderDate >= dateRange.start) && (!dateRange.end || orderDate <= dateRange.end);
      const matchPayment = paymentFilter === "all" || o.paymentStatus === paymentFilter;
      const matchSearch =
        o.invoiceNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        o.serviceType.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (o.customer?.name && o.customer.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
        (o.customer?.phone && o.customer.phone.includes(searchQuery));
      return matchTenant && matchDate && matchPayment && matchSearch;
    });
  }, [orders, selectedTenantId, dateRange, paymentFilter, searchQuery]);

  const cashMovements = useMemo(() => {
    const branchOrders = orders.filter(order => selectedTenantId === "all" || order.tenantId === selectedTenantId);
    const branchExpenses = expenses.filter(entry => selectedTenantId === "all" || entry.tenantId === selectedTenantId);
    return cashReportRows(branchOrders, branchExpenses).filter(entry =>
      (!startDate || entry.date >= startDate) && (!endDate || entry.date <= endDate));
  }, [orders, expenses, selectedTenantId, startDate, endDate]);

  const filteredExpenses = useMemo(() => expenses.filter(entry =>
    entry.type !== "income" && (selectedTenantId === "all" || entry.tenantId === selectedTenantId) &&
    (!startDate || entry.expenseDate >= startDate) && (!endDate || entry.expenseDate <= endDate),
  ), [expenses, selectedTenantId, startDate, endDate]);

  const metrics: ReportMetrics = useMemo(() => {
    const totalRevenue = cashMovements.filter(entry => entry.type === "income").reduce((sum, entry) => sum + entry.amount, 0);
    const totalExpense = cashMovements.filter(entry => entry.type === "expense").reduce((sum, entry) => sum + entry.amount, 0);
    const outstanding = orders.filter(order => order.paymentStatus === "unpaid" && order.status !== "cancelled" &&
      (selectedTenantId === "all" || order.tenantId === selectedTenantId));
    const pendingRevenue = outstanding.reduce((sum, order) => sum + order.totalAmount, 0);
    const netProfit = totalRevenue - totalExpense;
    const profitMargin = totalRevenue > 0 ? ((netProfit / totalRevenue) * 100).toFixed(1) : "0";

    const effectiveOrders = filteredOrders.filter(order => order.status !== "cancelled");
    const parsedOrderItems = effectiveOrders.flatMap((o) => {
      if (Array.isArray(o.items) && o.items.length > 0) {
        return o.items;
      }
      return [{ serviceType: o.serviceType, weightOrQty: o.weightOrQty, unit: o.unit, pricePerUnit: o.pricePerUnit, subtotal: o.totalAmount }];
    });
    const totalKg = parsedOrderItems
      .filter((it) => (it.unit || "").toLowerCase() === "kg")
      .reduce((sum, it) => sum + (Number(it.weightOrQty) || 0), 0);

    const totalPcs = parsedOrderItems
      .filter((it) => (it.unit || "").toLowerCase() === "pcs")
      .reduce((sum, it) => sum + (Number(it.weightOrQty) || 0), 0);

    const paidCount = cashMovements.filter(entry => entry.orderId && entry.type === "income").length;
    const unpaidCount = outstanding.length;

    return {
      totalRevenue,
      pendingRevenue,
      totalExpense,
      netProfit,
      profitMargin,
      totalKg,
      totalPcs,
      paidCount,
      unpaidCount,
      totalOrders: effectiveOrders.length,
    };
  }, [filteredOrders, cashMovements, orders, selectedTenantId, endDate]);

  // Breakdown by Service Type (per item layanan agar order multi-layanan akurat)
  const serviceBreakdown: ServiceBreakdownItem[] = useMemo(() => {
    const map: Record<string, { count: number; total: number; qty: number; unit: string }> = {};
    filteredOrders.filter(order => order.status !== "cancelled").forEach((o) => {
      const lines = Array.isArray(o.items) && o.items.length > 0
        ? o.items
        : [{ serviceType: o.serviceType, weightOrQty: o.weightOrQty, unit: o.unit, pricePerUnit: o.pricePerUnit, subtotal: o.totalAmount }];
      const seenInOrder = new Set<string>();
      for (const line of lines) {
        const key = line.serviceType || o.serviceType;
        if (!map[key]) {
          map[key] = { count: 0, total: 0, qty: 0, unit: line.unit || o.unit };
        }
        if (!seenInOrder.has(key)) {
          map[key].count += 1;
          seenInOrder.add(key);
        }
        const subtotal = Number(line.subtotal) || Math.round((Number(line.weightOrQty) || 0) * (Number(line.pricePerUnit) || 0));
        map[key].total += subtotal;
        map[key].qty += Number(line.weightOrQty) || 0;
      }
    });
    const totalSalesAllServices = Object.values(map).reduce((sum, item) => sum + item.total, 0);
    return Object.entries(map)
      .map(([name, val]) => ({
        name,
        ...val,
        pct: totalSalesAllServices > 0 ? Math.round((val.total / totalSalesAllServices) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [filteredOrders]);

  // Breakdown by Expense Category
  const expenseBreakdown: ExpenseBreakdownItem[] = useMemo(() => {
    const map: Record<string, number> = {};
    cashMovements.filter(entry => entry.type === "expense").forEach((e) => {
      map[e.category] = (map[e.category] || 0) + e.amount;
    });
    return Object.entries(map)
      .map(([category, amount]) => ({
        category,
        amount,
        pct: metrics.totalExpense > 0 ? Math.round((amount / metrics.totalExpense) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [cashMovements, metrics.totalExpense]);

  // Breakdown by Payment Method
  const paymentMethodBreakdown: PaymentMethodBreakdownItem[] = useMemo(() => {
    const map: Record<string, { count: number; amount: number }> = {};
    for (const entry of cashMovements) {
      if (entry.type !== "income" || !entry.orderId || !entry.method) continue;
      const method = entry.method;
      if (!map[method]) map[method] = { count: 0, amount: 0 };
      map[method].count += 1;
      map[method].amount += entry.amount;
    }
    const labels: Record<string, string> = { cash: "Tunai", qris: "QRIS", transfer: "Transfer Bank", ewallet: "E-Wallet" };
    return Object.entries(map).map(([method, totals]) => ({ method: labels[method] || method, ...totals }));
  }, [cashMovements]);

  // Pagination for Ledger Table
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const paginatedOrders = filteredOrders.slice((page - 1) * pageSize, page * pageSize);

  // 1. Export Excel (.xlsx) Function with Multi-Sheet & Professional Styling
  const downloadExcel = () => {
    try {
      const wb = XLSX.utils.book_new();
      const isMultiTenant = activeTenant.id === "all";

      // SHEET 1: Ringkasan Eksekutif & Profil Outlet
      const summaryAoa: any[][] = [
        ["Laundry Cleanique - SMART LAUNDRY MANAGEMENT SYSTEM"],
        [isMultiTenant ? "LAPORAN KEUANGAN KONSOLIDASI SELURUH CABANG" : `LAPORAN KEUANGAN & OPERASIONAL - ${activeTenant.outletName.toUpperCase()}`],
        [],
        ["PROFIL OUTLET / CABANG", ""],
        ["Nama Outlet / Cabang", activeTenant.outletName],
        ["ID Cabang", activeTenant.id],
        ["Pemilik / Penanggung Jawab", activeTenant.owner?.name || "Budi Santoso"],
        ["Alamat", activeTenant.address],
        ["Nomor Telepon", activeTenant.phone],
        ["Periode Laporan", dateRange.label],
        ["Tanggal Unduh Dokumen", new Date().toLocaleString("id-ID", { timeZone: WIB_TIME_ZONE })],
        [],
        ["REKAPITULASI KEUANGAN & LABA RUGI", "", ""],
        ["Indikator Keuangan", "Nilai (Rp / Satuan)", "Keterangan"],
        ["Uang Masuk", metrics.totalRevenue, `${metrics.paidCount} transaksi lunas`],
        ["Piutang Pelanggan (Belum Lunas)", metrics.pendingRevenue, `${metrics.unpaidCount} pesanan belum lunas`],
        ["Uang Keluar", metrics.totalExpense, `${filteredExpenses.length} catatan beban operasional`],
        ["Arus Kas Bersih", metrics.netProfit, `Margin Keuntungan ${metrics.profitMargin}%`],
        ["Total Volume Cucian Kiloan", `${metrics.totalKg.toFixed(1)} Kg`, "Total berat"],
        ["Total Volume Cucian Satuan", `${metrics.totalPcs} Pcs`, "Total satuan"],
        ["Total Transaksi Pesanan", metrics.totalOrders, "Pesanan"],
        [],
        ["KONTRIBUSI PENDAPATAN PER LAYANAN", "", "", "", ""],
        ["Jenis Layanan", "Jumlah Pesanan", "Total Volume", "Total Omset (Rp)", "Kontribusi (%)"],
        ...serviceBreakdown.map((s) => [
          s.name,
          s.count,
          `${s.qty} ${s.unit}`,
          s.total,
          `${s.pct}%`,
        ]),
        [],
        ["RINCIAN BEBAN PENGELUARAN OPERASIONAL", "", ""],
        ["Kategori Beban", "Total Biaya (Rp)", "Kontribusi Beban (%)"],
        ...expenseBreakdown.map((e) => [
          e.category,
          e.amount,
          `${e.pct}%`,
        ]),
      ];

      const wsSummary = XLSX.utils.aoa_to_sheet(summaryAoa);
      wsSummary["!cols"] = [
        { wch: 36 },
        { wch: 28 },
        { wch: 32 },
        { wch: 20 },
        { wch: 16 },
      ];
      XLSX.utils.book_append_sheet(wb, wsSummary, "Ringkasan Eksekutif");

      // SHEET 2: Buku Besar Transaksi Rinci (All Filtered Orders)
      const ledgerHeaders = [
        "No",
        "No. Nota",
        "Tanggal",
        ...(isMultiTenant ? ["Cabang / Outlet"] : []),
        "Nama Pelanggan",
        "No. WhatsApp",
        "Jenis Layanan",
        "Qty / Berat",
        "Satuan",
        "Status Pesanan",
        "Status Pembayaran",
        "Metode Bayar",
        "Total Biaya (Rp)",
      ];

      const ledgerRows = filteredOrders.map((ord, idx) => {
        const tenantName =
          tenants.find((t) => t.id === ord.tenantId)?.outletName ||
          ord.tenantId ||
          activeTenant.outletName;
        const statusLabel =
          ord.status === "completed"
            ? "Selesai"
            : ord.status === "ready"
            ? "Siap Diambil"
            : ord.status === "cancelled"
            ? "Dibatalkan"
            : "Diproses";
        const paymentLabel = orderPaymentLabel(ord);
        return [
          idx + 1,
          ord.invoiceNo,
          new Date(ord.createdAt).toLocaleDateString("id-ID", { timeZone: WIB_TIME_ZONE }),
          ...(isMultiTenant ? [tenantName] : []),
          ord.customer?.name || "Pelanggan Langsung",
          ord.customer?.phone || "-",
          ord.serviceType,
          ord.weightOrQty,
          ord.unit,
          statusLabel,
          paymentLabel,
          ord.paymentMethod || "Tunai",
          ord.totalAmount,
        ];
      });

      const wsLedger = XLSX.utils.aoa_to_sheet([
        [`BUKU BESAR TRANSAKSI - ${activeTenant.outletName.toUpperCase()}`],
        [`Periode Laporan: ${dateRange.label} | Total: ${filteredOrders.length} Transaksi`],
        [],
        ledgerHeaders,
        ...ledgerRows,
        [],
        [
          "TOTAL",
          "",
          "",
          ...(isMultiTenant ? [""] : []),
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "TOTAL NILAI TRANSAKSI",
          filteredOrders.reduce((sum, o) => sum + o.totalAmount, 0),
        ],
      ]);

      wsLedger["!cols"] = [
        { wch: 6 },
        { wch: 18 },
        { wch: 14 },
        ...(isMultiTenant ? [{ wch: 28 }] : []),
        { wch: 24 },
        { wch: 16 },
        { wch: 20 },
        { wch: 14 },
        { wch: 10 },
        { wch: 14 },
        { wch: 18 },
        { wch: 16 },
        { wch: 20 },
      ];
      XLSX.utils.book_append_sheet(wb, wsLedger, "Buku Besar Transaksi");

      // SHEET 3: Beban Pengeluaran Operasional
      const expenseHeaders = [
        "No",
        "Tanggal",
        ...(isMultiTenant ? ["Cabang"] : []),
        "Kategori Beban",
        "Keterangan",
        "Jumlah Biaya (Rp)",
      ];
      const expenseRows = filteredExpenses.map((exp, idx) => {
        const tenantName =
          tenants.find((t) => t.id === exp.tenantId)?.outletName ||
          exp.tenantId ||
          activeTenant.outletName;
        return [
          idx + 1,
          exp.expenseDate,
          ...(isMultiTenant ? [tenantName] : []),
          exp.category,
          exp.notes || "-",
          exp.amount,
        ];
      });

      const wsExpense = XLSX.utils.aoa_to_sheet([
        [`RINCIAN BEBAN PENGELUARAN OPERASIONAL - ${activeTenant.outletName.toUpperCase()}`],
        [`Periode Laporan: ${dateRange.label}`],
        [],
        expenseHeaders,
        ...expenseRows,
        [],
        [
          "TOTAL",
          "",
          ...(isMultiTenant ? [""] : []),
          "",
          "TOTAL BEBAN PENGELUARAN",
          metrics.totalExpense,
        ],
      ]);

      wsExpense["!cols"] = [
        { wch: 6 },
        { wch: 14 },
        ...(isMultiTenant ? [{ wch: 28 }] : []),
        { wch: 22 },
        { wch: 36 },
        { wch: 20 },
      ];
      XLSX.utils.book_append_sheet(wb, wsExpense, "Beban Operasional");

      const outletSlug = activeTenant.outletName.replace(/[^a-zA-Z0-9]/g, "_");
      const dateSlug = businessDateKey(new Date());
      const filename = `Laporan_Keuangan_${outletSlug}_${dateSlug}.xlsx`;

      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ["Tanggal WIB", "Kategori", "Catatan", "Uang Masuk", "Uang Keluar"],
        ...cashMovements.map(entry => [entry.date, entry.category, entry.notes,
          entry.type === "income" ? entry.amount : 0, entry.type === "expense" ? entry.amount : 0]),
      ]), "Detail Arus Kas");
      XLSX.writeFile(wb, filename);

      toast.success(
        "Laporan Excel (.xlsx) Berhasil Diunduh",
        `File ${filename} memuat 3 lembar kerja lengkap untuk ${activeTenant.outletName}.`
      );
    } catch (err: any) {
      console.error("Excel download error:", err);
      toast.error("Gagal Download Excel", err.message || "Terjadi kesalahan saat memproses file Excel");
    }
  };

  // 2. Export CSV Function
  const downloadCSV = () => {
    const isMultiTenant = activeTenant.id === "all";
    const outletName = activeTenant.outletName.replace(/[^a-zA-Z0-9]/g, "_");
    const dateStr = businessDateKey(new Date());
    const filename = `Laporan_Keuangan_${outletName}_${dateStr}.csv`;

    let csvContent = "\uFEFF"; // UTF-8 BOM for Microsoft Excel

    // Metadata Header
    csvContent += `LAPORAN KEUANGAN & OPERASIONAL LAUNDRY\n`;
    csvContent += `Outlet / Cabang,${activeTenant.outletName}\n`;
    csvContent += `ID Cabang,${activeTenant.id}\n`;
    csvContent += `Pemilik,${activeTenant.owner?.name || "Budi Santoso"}\n`;
    csvContent += `Alamat,"${activeTenant.address}"\n`;
    csvContent += `Telepon,${activeTenant.phone}\n`;
    csvContent += `Periode Laporan,"${dateRange.label}"\n`;
    csvContent += `Tanggal Cetak,${new Date().toLocaleString("id-ID", { timeZone: WIB_TIME_ZONE })}\n\n`;

    // Ringkasan Eksekutif
    csvContent += `RINGKASAN KEUANGAN EKSEKUTIF\n`;
    csvContent += `Uang Masuk,Rp ${metrics.totalRevenue}\n`;
    csvContent += `Piutang (Belum Lunas),Rp ${metrics.pendingRevenue}\n`;
    csvContent += `Uang Keluar,Rp ${metrics.totalExpense}\n`;
    csvContent += `Arus Kas Bersih,Rp ${metrics.netProfit}\n`;
    csvContent += `Margin Laba,${metrics.profitMargin}%\n`;
    csvContent += `Total Transaksi,${metrics.totalOrders}\n`;
    csvContent += `Total Berat Cucian (Kg),${metrics.totalKg}\n`;
    csvContent += `Total Satuan Cucian (Pcs),${metrics.totalPcs}\n\n`;

    // Rincian Layanan
    csvContent += `RINGKASAN PER LAYANAN\n`;
    csvContent += `Jenis Layanan,Jumlah Pesanan,Total Qty / Berat,Total Omset,Kontribusi (%)\n`;
    serviceBreakdown.forEach((s) => {
      csvContent += `"${s.name}",${s.count},"${s.qty} ${s.unit}",Rp ${s.total},${s.pct}%\n`;
    });
    csvContent += `\n`;

    // Rincian Pengeluaran
    csvContent += `RINCIAN BEBAN PENGELUARAN\n`;
    csvContent += `Kategori Pengeluaran,Total Beban,Kontribusi (%)\n`;
    expenseBreakdown.forEach((e) => {
      csvContent += `"${e.category}",Rp ${e.amount},${e.pct}%\n`;
    });
    csvContent += `\n`;

    // Buku Besar Transaksi Rinci
    csvContent += `BUKU BESAR TRANSAKSI\n`;
    csvContent += `No Nota,Tanggal,${isMultiTenant ? "Cabang," : ""}Pelanggan,No WA,Layanan,Berat / Qty,Status Cucian,Pembayaran,Metode Bayar,Total Biaya\n`;
    filteredOrders.filter(order => order.status !== "cancelled").forEach((o) => {
      const custName = o.customer?.name || "Pelanggan Langsung";
      const custPhone = o.customer?.phone || "-";
      const tgl = new Date(o.createdAt).toLocaleDateString("id-ID", { timeZone: WIB_TIME_ZONE });
      const tenantCol = isMultiTenant
        ? `"${tenants.find((t) => t.id === o.tenantId)?.outletName || o.tenantId}",`
        : "";
      csvContent += `"${o.invoiceNo}","${tgl}",${tenantCol}"${custName}","${custPhone}","${o.serviceType}","${o.weightOrQty} ${o.unit}","${o.status}","${o.paymentStatus === "paid" ? "Lunas" : "Belum Lunas"}","${o.paymentMethod || "Tunai"}",Rp ${o.totalAmount}\n`;
    });

    // Trigger Download
    const csvField = (value: string | number) => {
      const text = String(value);
      const printable = typeof value === "string" && /^[\s]*[=+\-@]/.test(text) ? "'" + text : text;
      return '"' + printable.replace(/"/g, '""') + '"';
    };
    csvContent += "\nDETAIL ARUS KAS\nTanggal WIB,Kategori,Catatan,Uang Masuk,Uang Keluar\n";
    for (const entry of cashMovements) {
      csvContent += [entry.date, entry.category, entry.notes, entry.type === "income" ? entry.amount : 0,
        entry.type === "expense" ? entry.amount : 0].map(csvField).join(",") + "\n";
    }
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

    toast.success(
      "Laporan CSV Berhasil Diunduh",
      `File ${filename} telah disimpan ke perangkat Anda.`
    );
  };

  // 3. Trigger Print PDF Dialog
  const handlePrintPDF = () => {
    toast.info("Mempersiapkan Dokumen Cetak", "Membuka dialog pencetakan browser...");
    window.print();
  };

  return {
    activeTenant,
    selectedTenantId,
    setSelectedTenantId,
    startDate,
    setStartDate,
    endDate,
    setEndDate,
    paymentFilter,
    setPaymentFilter,
    searchQuery,
    setSearchQuery,
    page,
    setPage,
    pageSize,
    setPageSize,
    dateRange,
    filteredOrders,
    filteredExpenses,
    cashMovements,
    metrics,
    serviceBreakdown,
    expenseBreakdown,
    paymentMethodBreakdown,
    totalPages,
    paginatedOrders,
    downloadExcel,
    downloadCSV,
    handlePrintPDF,
  };
}
