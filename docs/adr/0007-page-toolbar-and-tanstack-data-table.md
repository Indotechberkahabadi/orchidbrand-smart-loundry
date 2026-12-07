# 0007. Three-Layer Page Toolbar and TanStack DataTable Standard

- **Status:** Accepted
- **Date:** 2026-12-05

## Context

Pages in the operational POS and Owner workspace previously stacked multiple vertical chrome blocks before showing primary data: the sticky global `Header`, a tall page header block (`<h2>`, description, CTA button), standalone sub-tab bars, oversized KPI gradient cards, and table filter/search bars. Meanwhile, `ShadcnDataTable` only supported search, column visibility, and pagination, while `scratch/tenant-v2` explored a `tablecn.com`-inspired data table with multi-column sorting, column reordering, multi-select + range column filters, safe row selection, and CSV export.

## Decision

1. **Three-Layer Toolbar Separation:**
   - **Global Topbar (`Header`):** Remains global and minimal (breadcrumb, active Cashier Shift indicator, Refresh, and Subscription/Trial banner), exposing `--app-header-height` dynamically via `ResizeObserver`.
   - **Page Toolbar (`PageToolbar`):** A single-row compact bar for page title, sub-tabs, context toggles, and primary page CTAs. Sticky directly beneath the Topbar on `lg:` desktop viewports and non-sticky on `< lg` screens so mobile cashiers keep full vertical workspace.
   - **Table Toolbar (`DataTable`):** Lives inside the data table card and owns table-scoped controls (search, multi-select & range `FilterPanel`, multi-sort, column visibility/ordering/pinning, CSV export, and safe selection bar).
   - **Compact Summary Strips (`CompactMetricStrip`):** Replace oversized multi-row KPI card grids above operational tables with a dense single-strip summary.

2. **Standardize `DataTable` on `@tanstack/react-table@9.3.1`:**
   - Adopt `@tanstack/react-table@9.3.1` (using v9's tree-shakeable `useTable` + `tableFeatures()` architecture) instead of promoting the dependency-free `PreviewDataTable` from `scratch/` or maintaining custom table mechanics in `ShadcnDataTable`.
   - Security check: Supply-chain incident **CVE-2026-45321** (2026-05-11) was isolated to `TanStack/router` packages; `@tanstack/react-table` and `@tanstack/table-core` were unaffected.
   - Run sorting, filtering, selection, and pagination **client-side** first to match existing data-loading hooks, while keeping `manual*` / `pageCount` / `onStateChange` hooks ready for future server-side pagination.

3. **Persistence, Safe Selection, and Phased Rollout:**
   - Persist column visibility, column order, and `pageSize` in `localStorage` per `tableId`, while keeping search queries, active filters, and row selections ephemeral across reloads so cashiers never mistake a stale filter for missing orders.
   - Restrict the multi-row selection bar to safe read/export actions (`Lihat pilihan`, `Ekspor pilihan`, `Batal pilih`) — no destructive or financial bulk mutations.
   - Roll out in Phase 1 to `OrdersTab`, `CustomersTab`, and `CashflowTab` (plus `PageToolbar` on `FinanceTab` and `SettingsTab`), leaving `ShadcnDataTable` intact for untouched tabs until Phase 2.
