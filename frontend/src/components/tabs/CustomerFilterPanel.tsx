import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { DateFilterPreset, Tenant } from "../../types";
import { businessDateKey } from "../../utils/businessDate";
import { FilterChoiceGroup, FilterPanel, toggleFilterValue } from "../common/FilterPanel";

const PERIODS = [
  { value: "today", label: "Hari ini" },
  { value: "this_week", label: "Minggu ini" },
  { value: "this_month", label: "Bulan ini" },
  { value: "this_year", label: "Tahun ini" },
  { value: "all", label: "Semua waktu" },
  { value: "custom_months", label: "Bulan tertentu" },
] as const;

export const CUSTOMER_MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
].map((label, index) => ({ value: String(index + 1).padStart(2, "0"), label }));

const SEGMENTS = [
  { value: "active_period", label: "Aktif di periode ini" },
  { value: "new_customer", label: "Pelanggan baru (< 30 hari)" },
  { value: "passive", label: "Perlu follow-up (> 30 hari)" },
  { value: "top_order", label: "Teraktif", ownerOnly: true },
  { value: "top_spender", label: "Belanja terbanyak", ownerOnly: true },
] as const;

const SORT_OPTIONS = [
  { value: "orders_period", label: "Order terbanyak per periode" },
  { value: "orders_all", label: "Total order terbanyak" },
  { value: "last_order", label: "Kunjungan terbaru" },
  { value: "name_asc", label: "Nama (A–Z)" },
  { value: "spent_period", label: "Belanja terbanyak per periode", ownerOnly: true },
  { value: "spent_all", label: "Total belanja terbanyak", ownerOnly: true },
] as const;

export type CustomerSegment = (typeof SEGMENTS)[number]["value"];

export interface CustomerFilters {
  period: DateFilterPreset | "custom_months";
  months: string[];
  year: string;
  segments: CustomerSegment[];
  tenantIds: string[];
  sort: (typeof SORT_OPTIONS)[number]["value"];
}

export function defaultCustomerFilters(): CustomerFilters {
  return {
    period: "this_month",
    months: [],
    year: businessDateKey().slice(0, 4),
    segments: [],
    tenantIds: [],
    sort: "orders_period",
  };
}

interface CustomerFilterPanelProps {
  filters: CustomerFilters;
  onChange: (filters: CustomerFilters) => void;
  availableYears: string[];
  tenants: Tenant[];
  showTenants: boolean;
  canSeeCustomerTotals: boolean;
}

export function countActiveCustomerFilters(filters: CustomerFilters, showTenants: boolean): number {
  const defaults = defaultCustomerFilters();
  return [
    filters.period !== defaults.period ||
      (filters.period === "custom_months" && (filters.months.length > 0 || filters.year !== defaults.year)),
    filters.segments.length > 0,
    showTenants && filters.tenantIds.length > 0,
    filters.sort !== defaults.sort,
  ].filter(Boolean).length;
}

export function CustomerFilterFields({
  filters,
  onChange,
  availableYears,
  tenants,
  showTenants,
  canSeeCustomerTotals,
}: CustomerFilterPanelProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <>
      <FilterChoiceGroup
        legend="Periode"
        type="radio"
        options={PERIODS}
        selected={[filters.period]}
        onChange={(period) => onChange({ ...filters, period })}
        columns="grid-cols-2 sm:grid-cols-3"
      />

      <AnimatePresence initial={false}>
        {filters.period === "custom_months" && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto" }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-4 border-t border-zinc-200 pt-4">
              <FilterChoiceGroup
                legend="Tahun"
                type="radio"
                options={availableYears.map((year) => ({ value: year, label: year }))}
                selected={[filters.year]}
                onChange={(year) => onChange({ ...filters, year })}
                columns="grid-cols-3 sm:grid-cols-4"
              />
              <FilterChoiceGroup
                legend="Bulan (opsional)"
                type="checkbox"
                options={CUSTOMER_MONTHS}
                selected={filters.months}
                onChange={(month, checked) =>
                  onChange({
                    ...filters,
                    months: toggleFilterValue(filters.months, month, checked),
                  })
                }
                columns="grid-cols-2 sm:grid-cols-4"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid gap-4 border-t border-zinc-200 pt-4 sm:grid-cols-2">
        <FilterChoiceGroup
          legend="Segmen"
          type="checkbox"
          options={SEGMENTS.filter((option) => !("ownerOnly" in option) || canSeeCustomerTotals)}
          selected={filters.segments}
          onChange={(segment, checked) =>
            onChange({
              ...filters,
              segments: toggleFilterValue(filters.segments, segment, checked),
            })
          }
        />
        <FilterChoiceGroup
          legend="Urutkan berdasarkan"
          type="radio"
          options={SORT_OPTIONS.filter((option) => !("ownerOnly" in option) || canSeeCustomerTotals)}
          selected={[filters.sort]}
          onChange={(sort) => onChange({ ...filters, sort })}
        />
      </div>

      {showTenants && tenants.length > 0 && (
        <div className="border-t border-zinc-200 pt-4">
          <FilterChoiceGroup
            legend="Cabang"
            type="checkbox"
            options={tenants.map((tenant) => ({ value: tenant.id, label: tenant.outletName }))}
            selected={filters.tenantIds}
            onChange={(tenantId, checked) =>
              onChange({
                ...filters,
                tenantIds: toggleFilterValue(filters.tenantIds, tenantId, checked),
              })
            }
            columns="grid-cols-1 sm:grid-cols-2"
          />
        </div>
      )}
    </>
  );
}

export function CustomerFilterPanel(props: CustomerFilterPanelProps) {
  const defaults = defaultCustomerFilters();
  const activeCount = countActiveCustomerFilters(props.filters, props.showTenants);

  return (
    <FilterPanel
      title="Filter pelanggan"
      activeCount={activeCount}
      onReset={() => props.onChange(defaults)}
    >
      <CustomerFilterFields {...props} />
    </FilterPanel>
  );
}
