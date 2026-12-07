import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { BookOpen, BarChart2, Plus, TrendingUp } from "lucide-react";
import { CashflowTab } from "./CashflowTab";
import { ReportsTab } from "./ReportsTab";
import { PageToolbar } from "../common/PageToolbar";
import { CashflowStats, Expense, Order, Tenant, Customer, Role, User } from "../../types";

interface FinanceTabProps {
  stats: CashflowStats;
  expenses: Expense[];
  orders: Order[];
  tenants: Tenant[];
  currentTenantId: string;
  currentUserRole?: Role;
  tenantId?: string;
  enableCashierShift?: boolean;
  onOpenExpenseModal: (defaultType?: "income" | "expense") => void;
  onDeleteExpense: (id: string) => void;
  customers: Customer[];
  users?: User[];
  onUpdateTenant?: (id: string, data: { [key: string]: unknown }) => Promise<boolean>;
  onRefresh?: () => void;
}

type FinanceSubTab = "cashflow" | "reports";

export const FinanceTab: React.FC<FinanceTabProps> = ({
  stats,
  expenses,
  orders,
  tenants,
  currentTenantId,
  currentUserRole,
  tenantId,
  enableCashierShift,
  onOpenExpenseModal,
  onDeleteExpense,
  customers,
  users,
  onUpdateTenant,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<FinanceSubTab>("cashflow");

  const subTabs: { id: FinanceSubTab; label: string; icon: React.ElementType }[] = [
    { id: "cashflow", label: "Buku Kas", icon: BookOpen },
    { id: "reports", label: "Laporan", icon: BarChart2 },
  ];

  const isSuperAdmin = currentUserRole === "superadmin";

  return (
    <div className="space-y-3.5">
      <PageToolbar
        title="Keuangan & Laporan"
        tabs={
          <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-1">
            {subTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    isActive
                      ? "bg-white text-zinc-900 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        }
        actions={
          subTab === "cashflow" && !isSuperAdmin ? (
            <>
              <button
                type="button"
                onClick={() => onOpenExpenseModal("income")}
                className="min-h-9 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-3 rounded-lg text-xs inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Catat Pemasukan</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenExpenseModal("expense")}
                className="min-h-9 bg-zinc-900 hover:bg-zinc-800 text-white font-semibold px-3 rounded-lg text-xs inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Catat Pengeluaran</span>
              </button>
            </>
          ) : undefined
        }
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={subTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
        >
          {subTab === "cashflow" ? (
            <CashflowTab
              stats={stats}
              expenses={expenses}
              orders={orders}
              tenants={tenants}
              currentUserRole={currentUserRole}
              tenantId={tenantId}
              enableCashierShift={enableCashierShift}
              onOpenExpenseModal={onOpenExpenseModal}
              onDeleteExpense={onDeleteExpense}
              hidePageHeader
            />
          ) : (
            <ReportsTab
              orders={orders}
              expenses={expenses}
              tenants={tenants}
              currentTenantId={currentTenantId}
              customers={customers}
              currentUserRole={currentUserRole}
              users={users}
              onUpdateTenant={onUpdateTenant}
              onRefresh={onRefresh}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
