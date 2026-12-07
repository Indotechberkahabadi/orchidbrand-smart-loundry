import React, { useState, useEffect } from "react";
import { Order, Expense, Tenant, Customer, Role, BusinessHealthAnalysis } from "../../types";
import { api } from "../../utils/api";
import { useReportData } from "./reports/useReportData";
import { OfficialReportDocument } from "./reports/OfficialReportDocument";
import { ReportFilters } from "./reports/ReportFilters";
import { CashMovementTable } from "./reports/CashMovementTable";
import { ReportMetricsCards } from "./reports/ReportMetricsCards";
import { ReportAnalyticsPanels } from "./reports/ReportAnalyticsPanels";
import { ReportLedgerTable } from "./reports/ReportLedgerTable";
import { PrintPreviewModal } from "./reports/PrintPreviewModal";
import { SuperAdminPlatformReport } from "./reports/SuperAdminPlatformReport";
import { BusinessHealthSection } from "./reports/BusinessHealthSection";
import { computeFrontendBusinessHealth } from "../../utils/businessHealthUtils";
import { Activity, FileText } from "lucide-react";
import { User } from "../../types";

interface ReportsTabProps {
  orders: Order[];
  expenses: Expense[];
  tenants: Tenant[];
  currentTenantId: string;
  customers: Customer[];
  currentUserRole?: Role;
  users?: User[];
  onUpdateTenant?: (id: string, data: { [key: string]: unknown }) => Promise<boolean>;
  onRefresh?: () => void;
}

const TenantStoreReport: React.FC<ReportsTabProps> = ({
  orders,
  expenses,
  tenants,
  currentTenantId,
  currentUserRole = "staff",
  onUpdateTenant,
  onRefresh,
}) => {
  const isSuperAdmin = currentUserRole === "superadmin";
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<"recap" | "health">("recap");

  const {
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
  } = useReportData({
    orders,
    expenses,
    tenants,
    currentTenantId,
    currentUserRole,
  });

  const [serverHealth, setServerHealth] = useState<BusinessHealthAnalysis | null>(null);
  useEffect(() => {
    if (activeSubTab !== "health") return;
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (selectedTenantId) params.set("tenantId", selectedTenantId);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    api.get<{ success: boolean; data?: BusinessHealthAnalysis }>(
      `/api/reports/business-health?${params.toString()}`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!controller.signal.aborted && res.success && res.data) {
          setServerHealth(res.data);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [activeSubTab, selectedTenantId, startDate, endDate, orders.length, expenses.length]);

  const fallbackHealth = React.useMemo(() => {
    let customRatios = null;
    if (activeTenant?.customSopRatios) {
      try {
        customRatios =
          typeof activeTenant.customSopRatios === "string"
            ? JSON.parse(activeTenant.customSopRatios)
            : activeTenant.customSopRatios;
      } catch {}
    }
    const settledOrderCash = cashMovements
      .filter((entry) => entry.orderId)
      .reduce((sum, entry) => sum + (entry.type === "income" ? entry.amount : -entry.amount), 0);
    return computeFrontendBusinessHealth(filteredOrders, filteredExpenses, customRatios, settledOrderCash);
  }, [filteredOrders, filteredExpenses, cashMovements, activeTenant]);

  const businessHealth = serverHealth || fallbackHealth;

  return (
    <div>
      {/* Printable Style Sheet Injection for Clean PDF Print */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 12mm 15mm;
          }

          /* Hide all screen interface elements */
          .no-print,
          aside,
          header,
          nav {
            display: none !important;
          }

          /* Reset body and html */
          html, body {
            background: #ffffff !important;
            color: #000000 !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            min-height: 100% !important;
            font-size: 11pt !important;
          }

          /* Reset layout wrappers */
          body > div,
          body > div > div,
          body > div > div > main {
            display: block !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            max-width: none !important;
          }

          /* Show dedicated printable report */
          #official-report-printable {
            display: block !important;
            visibility: visible !important;
            position: static !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #000000 !important;
          }

          #official-report-printable * {
            visibility: visible !important;
            color: inherit;
          }

          /* Prevent unwanted table and signature breaks */
          table, tr, td, th {
            page-break-inside: avoid;
          }
        }
      `}</style>

      {/* Screen Interface (Hidden when printing) */}
      <div className="no-print space-y-6">
        {/* Top Header, Filters & Action Controls */}
        <ReportFilters
          activeTenant={activeTenant}
          onOpenPrintPreview={() => setShowPrintModal(true)}
          onDownloadExcel={downloadExcel}
          onDownloadCSV={downloadCSV}
          onPrintPDF={handlePrintPDF}
          startDate={startDate}
          setStartDate={setStartDate}
          endDate={endDate}
          setEndDate={setEndDate}
          paymentFilter={paymentFilter}
          setPaymentFilter={setPaymentFilter}
          tenants={tenants}
          selectedTenantId={selectedTenantId}
          onSelectTenant={setSelectedTenantId}
          isSuperAdmin={isSuperAdmin}
        />

        {/* Sub-tab Navigation: Rekap Keuangan vs Kesehatan Bisnis */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-zinc-100 border border-zinc-200/80 w-fit max-w-full overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveSubTab("recap")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeSubTab === "recap"
                ? "bg-white text-zinc-900 shadow-2xs border border-zinc-200/60"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Rekap Finansial & Buku Besar</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveSubTab("health")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
              activeSubTab === "health"
                ? "bg-white text-emerald-800 shadow-2xs border border-zinc-200/60 font-bold"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-emerald-600" />
            <span>Kesehatan Bisnis & SOP</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-bold border border-emerald-200">
              {businessHealth.healthScore}
            </span>
          </button>
        </div>

        {activeSubTab === "health" ? (
          <BusinessHealthSection
            health={businessHealth}
            tenantId={selectedTenantId}
            activeTenant={activeTenant}
            onUpdateTenant={onUpdateTenant}
            onRefresh={onRefresh}
          />
        ) : (
          <>
            {/* Executive Financial Metrics (5 Cards) */}
            <ReportMetricsCards metrics={metrics} />
            <details className="rounded-xl border border-zinc-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold">Detail arus kas</summary>
              <CashMovementTable rows={cashMovements} />
            </details>

            {/* Two Column Analytic Panels: Services & Expenses */}
            <ReportAnalyticsPanels
              serviceBreakdown={serviceBreakdown}
              expenseBreakdown={expenseBreakdown}
              paymentMethodBreakdown={paymentMethodBreakdown}
              totalExpense={metrics.totalExpense}
              paidCount={metrics.paidCount}
            />

            {/* Buku Besar Transaksi Rinci (Ledger Table with Search & Pagination) */}
            <ReportLedgerTable
              searchQuery={searchQuery}
              onSearchChange={(q) => {
                setSearchQuery(q);
                setPage(1);
              }}
              paginatedOrders={paginatedOrders}
              totalOrdersCount={filteredOrders.length}
              page={page}
              pageSize={pageSize}
              totalPages={totalPages}
              onPageChange={setPage}
              onPageSizeChange={(newSize) => {
                setPageSize(newSize);
                setPage(1);
              }}
              isMultiTenant={activeTenant.id === "all" || isSuperAdmin}
              tenants={tenants}
            />
          </>
        )}
      </div>

      {/* Modal Preview Lembar Cetak Dokumen Resmi PDF */}
      <PrintPreviewModal
        isOpen={showPrintModal}
        onClose={() => setShowPrintModal(false)}
        onPrint={handlePrintPDF}
        onDownloadExcel={downloadExcel}
      >
        <OfficialReportDocument
          activeTenant={activeTenant}
          dateRangeLabel={dateRange.label}
          metrics={metrics}
          serviceBreakdown={serviceBreakdown}
          filteredOrders={filteredOrders}
          cashMovements={cashMovements}
          tenants={tenants}
        />
      </PrintPreviewModal>

      {/* Dedicated Printable Area for window.print() (Always mounted in DOM) */}
      <div id="official-report-printable" className="hidden print:block font-sans">
        <OfficialReportDocument
          activeTenant={activeTenant}
          dateRangeLabel={dateRange.label}
          metrics={metrics}
          serviceBreakdown={serviceBreakdown}
          filteredOrders={filteredOrders}
          cashMovements={cashMovements}
          tenants={tenants}
        />
      </div>
    </div>
  );
};

export const ReportsTab: React.FC<ReportsTabProps> = (props) => {
  if (props.currentUserRole === "superadmin") {
    return (
      <SuperAdminPlatformReport
        tenants={props.tenants}
        users={props.users || []}
        orders={props.orders}
      />
    );
  }
  return <TenantStoreReport {...props} />;
};

