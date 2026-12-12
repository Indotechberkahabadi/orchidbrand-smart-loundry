import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  columnOrderingFeature,
  columnPinningFeature,
  columnVisibilityFeature,
  createPaginatedRowModel,
  createSortedRowModel,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type ColumnOrderState,
  type ColumnPinningState,
  type ColumnVisibilityState,
  type OnChangeFn,
  type PaginationState,
  type RowData,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Columns3,
  Download,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { FilterChoiceGroup, FilterPanel, toggleFilterValue } from "./FilterPanel";
import {
  TABLE_PAGE_SIZE_OPTIONS,
  downloadCsvFile,
  isRangeInvalid,
  loadTablePreferences,
  matchesRangeBounds,
  moveArrayItem,
  saveTablePreferences,
  type RangeBounds,
} from "./dataTableHelpers";
import { computeFloatingMenuPosition, type FloatingMenuPosition } from "./rowActionPosition";
import type { FilterChoiceOption } from "./FilterPanel";

const idCollator = new Intl.Collator("id-ID", { numeric: true, sensitivity: "base" });

const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  columnVisibilityFeature,
  columnOrderingFeature,
  columnPinningFeature,
  rowSelectionFeature,
  rowPaginationFeature,
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
});

export type DataTableColumnFilter =
  | { kind: "choices"; options: readonly FilterChoiceOption<string>[] }
  | { kind: "number" | "date" };

export interface DataTableColumn<T extends RowData> {
  id: string;
  header: string;
  accessorFn: (row: T) => string | number;
  cell?: (row: T) => React.ReactNode;
  align?: "left" | "center" | "right";
  className?: string;
  enableSorting?: boolean;
  enableHiding?: boolean;
  hiddenByDefault?: boolean;
  pin?: "left" | "right";
  filter?: DataTableColumnFilter;
  filterValues?: (row: T) => string[];
  exportValue?: (row: T) => string | number;
  excludeFromExport?: boolean;
}

export interface DataTableProps<T extends RowData> {
  tableId: string;
  label: string;
  data: T[];
  columns: DataTableColumn<T>[];
  keyExtractor: (row: T) => string;
  searchPlaceholder?: string;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  searchText?: (row: T) => string;
  initialSort?: SortingState;
  initialPageSize?: number;
  paginationResetKey?: string;
  extraFilters?: React.ReactNode;
  extraFilterPanel?: {
    content: React.ReactNode;
    activeCount: number;
    onReset: () => void;
  };
  exportFilename?: string;
  onFilteredRowsChange?: (rows: T[]) => void;
  emptyMessage?: string;
  emptyContent?: React.ReactNode;
  toolbarLeading?: React.ReactNode;
  // Server-side extensibility hooks (optional; client-side by default)
  manualPagination?: boolean;
  manualSorting?: boolean;
  manualFiltering?: boolean;
  pageCount?: number;
  rowCount?: number;
  onPaginationChange?: OnChangeFn<PaginationState>;
  onSortingChange?: OnChangeFn<SortingState>;
}

const toolbarBtnClass =
  "inline-flex min-h-10 sm:min-h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-45 cursor-pointer transition-colors";

const iconBtnClass =
  "inline-flex min-h-9 min-w-9 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white px-1.5 text-zinc-700 hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-40 cursor-pointer transition-colors";

function TablePopoverMenu({
  label,
  icon,
  count,
  countLabel,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  count?: number;
  countLabel?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<FloatingMenuPosition>({
    top: 0,
    left: 0,
    placement: "bottom",
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
      setOpen(false);
      return;
    }

    const fallbackWidth = Math.min(384, window.innerWidth - 16);
    const measuredWidth = panelRef.current?.offsetWidth || fallbackWidth;
    const measuredHeight = panelRef.current?.offsetHeight || Math.min(448, window.innerHeight * 0.65);
    const next = computeFloatingMenuPosition(
      rect,
      measuredWidth,
      measuredHeight,
      window.innerWidth,
      window.innerHeight
    );
    setPosition((prev) =>
      prev.top === next.top && prev.left === next.left && prev.placement === next.placement ? prev : next
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const close = () => setOpen(false);

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        close();
      }
    };

    const handleScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      updatePosition();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open, updatePosition]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={toolbarBtnClass}
      >
        {icon}
        <span>{label}</span>
        {Boolean(count) && (
          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-bold text-blue-900">
            {count}
            {countLabel && <span className="sr-only"> {countLabel}</span>}
          </span>
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            id={menuId}
            ref={panelRef}
            role="group"
            aria-label={label}
            style={{ top: position.top, left: position.left }}
            className="fixed z-[75] max-h-[min(65dvh,28rem)] w-[min(24rem,calc(100vw-1rem))] min-w-0 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-3 shadow-xl"
          >
            {children}
          </div>,
          document.body
        )}
    </div>
  );
}

export function DataTable<T extends RowData>({
  tableId,
  label,
  data,
  columns,
  keyExtractor,
  searchPlaceholder = "Cari data...",
  searchQuery: controlledSearch,
  onSearchChange,
  searchText,
  initialSort = [],
  initialPageSize = 10,
  paginationResetKey,
  extraFilters,
  extraFilterPanel,
  exportFilename,
  onFilteredRowsChange,
  emptyMessage = "Tidak ada data yang ditemukan",
  emptyContent,
  toolbarLeading,
  manualPagination = false,
  manualSorting = false,
  manualFiltering = false,
  pageCount,
  rowCount,
  onPaginationChange: externalOnPaginationChange,
  onSortingChange: externalOnSortingChange,
}: DataTableProps<T>) {
  const allColumnIds = useMemo(() => columns.map((c) => c.id), [columns]);
  const defaultHiddenIds = useMemo(
    () => columns.filter((c) => c.hiddenByDefault && c.enableHiding !== false).map((c) => c.id),
    [columns]
  );
  const initialPinning = useMemo<ColumnPinningState>(
    () => ({
      start: columns.filter((c) => c.pin === "left").map((c) => c.id).slice(0, 1),
      end: columns.filter((c) => c.pin === "right").map((c) => c.id).slice(0, 1),
    }),
    [columns]
  );

  const initialPrefs = useMemo(
    () => loadTablePreferences(tableId, allColumnIds, defaultHiddenIds, initialPageSize),
    // Load persisted layout preferences only on initial mount or tableId switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tableId]
  );

  const [internalSearch, setInternalSearch] = useState("");
  const query = controlledSearch !== undefined ? controlledSearch : internalSearch;

  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [bounds, setBounds] = useState<Record<string, RangeBounds>>({});
  const [combine, setCombine] = useState<"all" | "any">("all");
  const [onlySelected, setOnlySelected] = useState(false);

  const [sorting, setSorting] = useState<SortingState>(initialSort);
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>(() => {
    const vis: ColumnVisibilityState = {};
    for (const id of initialPrefs.hiddenColumnIds) {
      const col = columns.find((c) => c.id === id);
      if (col && col.enableHiding !== false) vis[id] = false;
    }
    return vis;
  });
  const [columnOrder, setColumnOrder] = useState<ColumnOrderState>(initialPrefs.columnOrder);
  const [columnPinning, setColumnPinning] = useState<ColumnPinningState>(initialPinning);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: initialPrefs.pageSize,
  });

  const selectAllRef = useRef<HTMLInputElement>(null);
  const columnsRef = useRef(columns);
  columnsRef.current = columns;

  // Keep columnOrder reconciled if dynamic columns (like Super Admin outlet column) toggle.
  useEffect(() => {
    setColumnOrder((prev) => {
      const valid = new Set(allColumnIds);
      const kept = prev.filter((id) => valid.has(id));
      const seen = new Set(kept);
      const next = [...kept, ...allColumnIds.filter((id) => !seen.has(id))];
      return next.length === prev.length && next.every((id, i) => id === prev[i]) ? prev : next;
    });
  }, [allColumnIds]);

  // Persist user layout preferences (visibility, order, pageSize) per tableId.
  useEffect(() => {
    const hiddenColumnIds = Object.entries(columnVisibility)
      .filter(([, visible]) => visible === false)
      .map(([id]) => id);
    saveTablePreferences(tableId, {
      hiddenColumnIds,
      columnOrder,
      pageSize: pagination.pageSize,
    });
  }, [tableId, columnVisibility, columnOrder, pagination.pageSize]);

  const setSearch = (next: string) => {
    if (controlledSearch === undefined) setInternalSearch(next);
    onSearchChange?.(next);
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
  };

  const resetFilters = () => {
    setChoices({});
    setBounds({});
    setCombine("all");
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    extraFilterPanel?.onReset();
  };

  const filterableColumns = useMemo(
    () => columns.filter((col) => Boolean(col.filter)),
    [columns]
  );

  const activeBuiltinFilterColumns = useMemo(
    () =>
      filterableColumns.filter(({ id }) => {
        const hasChoice = (choices[id]?.length ?? 0) > 0;
        const hasMin = Boolean(bounds[id]?.min?.trim());
        const hasMax = Boolean(bounds[id]?.max?.trim());
        return hasChoice || hasMin || hasMax;
      }),
    [filterableColumns, choices, bounds]
  );

  const filteredData = useMemo(() => {
    if (manualFiltering) return data;
    const term = query.trim().toLocaleLowerCase("id-ID");

    return data.filter((row) => {
      if (term) {
        const haystack = searchText
          ? searchText(row)
          : columnsRef.current
              .map((col) => String(col.accessorFn(row) ?? ""))
              .join(" ");
        if (!haystack.toLocaleLowerCase("id-ID").includes(term)) {
          return false;
        }
      }

      if (activeBuiltinFilterColumns.length === 0) return true;

      const testColumn = (col: DataTableColumn<T>) => {
        if (!col.filter) return true;
        if (col.filter.kind === "choices") {
          const selected = choices[col.id] ?? [];
          if (selected.length === 0) return true;
          const rowVals = col.filterValues
            ? col.filterValues(row)
            : [String(col.accessorFn(row))];
          return rowVals.some((v) => selected.includes(v));
        }
        const range = bounds[col.id] ?? { min: "", max: "" };
        return matchesRangeBounds(col.accessorFn(row), range, col.filter.kind);
      };

      return combine === "all"
        ? activeBuiltinFilterColumns.every(testColumn)
        : activeBuiltinFilterColumns.some(testColumn);
    });
  }, [data, manualFiltering, query, searchText, activeBuiltinFilterColumns, choices, bounds, combine]);

  useEffect(() => {
    onFilteredRowsChange?.(filteredData);
  }, [filteredData, onFilteredRowsChange]);

  const selectedIdsSet = useMemo(() => {
    const set = new Set<string>();
    for (const [id, checked] of Object.entries(rowSelection)) {
      if (checked) set.add(id);
    }
    return set;
  }, [rowSelection]);

  const selectedInFiltered = useMemo(
    () => filteredData.filter((row) => selectedIdsSet.has(keyExtractor(row))),
    [filteredData, selectedIdsSet, keyExtractor]
  );

  const tableData = useMemo(
    () => (onlySelected ? selectedInFiltered : filteredData),
    [onlySelected, selectedInFiltered, filteredData]
  );

  useEffect(() => {
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  }, [paginationResetKey, query, data.length, onlySelected]);

  const tanStackColumns = useMemo<ColumnDef<typeof dataTableFeatures, T, unknown>[]>(
    () =>
      columns.map((col) => ({
        id: col.id,
        accessorFn: (row: T) => col.accessorFn(row),
        header: () => col.header,
        cell: (ctx) => (col.cell ? col.cell(ctx.row.original) : ctx.getValue()),
        enableSorting: col.enableSorting !== false,
        enableHiding: col.enableHiding !== false,
        enablePinning: true,
        sortFn: (rowA, rowB, columnId) => {
          const first = rowA.getValue(columnId);
          const second = rowB.getValue(columnId);
          if (typeof first === "number" && typeof second === "number") {
            return first - second;
          }
          return idCollator.compare(String(first ?? ""), String(second ?? ""));
        },
      })),
    [columns]
  );

  const handleSortingChange: OnChangeFn<SortingState> = (updater) => {
    setSorting(updater);
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    externalOnSortingChange?.(updater);
  };

  const handlePaginationChange: OnChangeFn<PaginationState> = (updater) => {
    setPagination(updater);
    externalOnPaginationChange?.(updater);
  };

  const table = useTable({
    features: dataTableFeatures,
    data: tableData,
    columns: tanStackColumns,
    getRowId: (row) => keyExtractor(row),
    manualPagination,
    manualSorting,
    pageCount,
    rowCount,
    autoResetPageIndex: false,
    state: {
      sorting,
      columnVisibility,
      columnOrder,
      columnPinning,
      rowSelection,
      pagination,
    },
    onSortingChange: handleSortingChange,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnOrderChange: setColumnOrder,
    onColumnPinningChange: setColumnPinning,
    onRowSelectionChange: setRowSelection,
    onPaginationChange: handlePaginationChange,
  });

  const rows = table.getRowModel().rows;
  const headerGroups = table.getHeaderGroups();
  const totalFilteredRows = manualPagination ? rowCount ?? tableData.length : tableData.length;
  const currentPageCount = Math.max(1, table.getPageCount());
  const currentPageIndex = Math.min(table.state.pagination.pageIndex, currentPageCount - 1);
  const currentPageSize = table.state.pagination.pageSize;
  const rangeStart = totalFilteredRows === 0 ? 0 : currentPageIndex * currentPageSize + 1;
  const rangeEnd = Math.min(totalFilteredRows, (currentPageIndex + 1) * currentPageSize);

  const allOnPageSelected = table.getIsAllPageRowsSelected();
  const someOnPageSelected = table.getIsSomePageRowsSelected();

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someOnPageSelected && !allOnPageSelected;
    }
  }, [someOnPageSelected, allOnPageSelected]);

  const columnsById = useMemo(
    () => new Map(columns.map((c) => [c.id, c])),
    [columns]
  );

  const startPinId = columnPinning.start[0];
  const endPinId = columnPinning.end[columnPinning.end.length - 1];
  const isVisiblePin = (id: string | undefined) =>
    id !== undefined && columnsById.has(id) && columnVisibility[id] !== false;
  const hasStartPin = isVisiblePin(startPinId);
  const pinnedColumnCount = Number(hasStartPin) + Number(isVisiblePin(endPinId));

  const orderedColumnDefs = useMemo(
    () =>
      columnOrder.flatMap((id) => {
        const col = columnsById.get(id);
        return col ? [col] : [];
      }),
    [columnOrder, columnsById]
  );

  const exportRowsToCsv = (targetRows: T[], suffix = "") => {
    if (!exportFilename) return;
    const exportCols = orderedColumnDefs.filter(
      (col) => !col.excludeFromExport && columnVisibility[col.id] !== false
    );
    const headers = exportCols.map((c) => c.header);
    const body = targetRows.map((row) =>
      exportCols.map((col) => (col.exportValue ? col.exportValue(row) : col.accessorFn(row)))
    );
    const filename = suffix
      ? exportFilename.replace(/(\.csv)?$/i, `-${suffix}.csv`)
      : exportFilename;
    downloadCsvFile(filename, headers, body);
  };

  const setSingleColumnPin = (colId: string, side: "start" | "end" | false) => {
    setColumnPinning((prev) => {
      const nextStart = prev.start.filter((id) => id !== colId);
      const nextEnd = prev.end.filter((id) => id !== colId);
      if (side === "start") return { start: [colId], end: nextEnd };
      if (side === "end") return { start: nextStart, end: [colId] };
      return { start: nextStart, end: nextEnd };
    });
  };

  const resetColumnsLayout = () => {
    const vis: ColumnVisibilityState = {};
    for (const id of defaultHiddenIds) vis[id] = false;
    setColumnVisibility(vis);
    setColumnOrder(allColumnIds);
    setColumnPinning(initialPinning);
  };

  const activeFilterCount = activeBuiltinFilterColumns.length + (extraFilterPanel?.activeCount ?? 0);
  const totalSelectedCount = selectedIdsSet.size;
  const visibleColumnCount = table.getVisibleLeafColumns().length;

  return (
    <div className="rounded-xl border border-zinc-200 bg-white shadow-2xs min-w-0">
      {/* Table Toolbar */}
      <div className="px-3 py-3 sm:px-4">
        {toolbarLeading}

        <div className="flex flex-wrap items-center gap-2">
          {/* Search Input */}
          <label className="relative min-w-[min(100%,13rem)] flex-1">
            <span className="sr-only">{searchPlaceholder}</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              className="min-h-10 sm:min-h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50/70 pl-9 pr-8 py-1.5 text-xs font-medium text-zinc-900 placeholder:text-zinc-400 hover:bg-white focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 transition"
            />
            {query && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            {extraFilters}

            {(filterableColumns.length > 0 || Boolean(extraFilterPanel)) && (
              <FilterPanel
                title={`Filter ${label.toLocaleLowerCase("id-ID")}`}
                activeCount={activeFilterCount}
                showActiveBadge={false}
                onReset={resetFilters}
              >
                {extraFilterPanel?.content}

                {extraFilterPanel && filterableColumns.length > 0 && (
                  <div className="border-t border-zinc-200 pt-4" />
                )}

                {filterableColumns.map((col) => {
                  const filter = col.filter!;
                  if (filter.kind === "choices") {
                    return (
                      <FilterChoiceGroup
                        key={col.id}
                        type="checkbox"
                        legend={col.header}
                        columns="grid-cols-2"
                        options={filter.options}
                        selected={choices[col.id] ?? []}
                        onChange={(value, checked) => {
                          setChoices((prev) => ({
                            ...prev,
                            [col.id]: toggleFilterValue(prev[col.id] ?? [], value, checked),
                          }));
                          setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                        }}
                      />
                    );
                  }

                  const range = bounds[col.id] ?? { min: "", max: "" };
                  const invalid = isRangeInvalid(range, filter.kind);
                  return (
                    <fieldset key={col.id} className="space-y-2 border-t border-zinc-100 pt-3 first:border-t-0 first:pt-0">
                      <legend className="text-sm font-semibold text-zinc-900">{col.header}</legend>
                      <div className="grid grid-cols-2 gap-2">
                        {(["min", "max"] as const).map((edge) => (
                          <label key={edge} className="grid gap-1 text-[11px] font-semibold text-zinc-600">
                            <span>{edge === "min" ? "Dari" : "Sampai"}</span>
                            <input
                              type={filter.kind}
                              value={range[edge]}
                              aria-invalid={invalid || undefined}
                              onChange={(e) => {
                                setBounds((prev) => ({
                                  ...prev,
                                  [col.id]: { ...range, [edge]: e.target.value },
                                }));
                                setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                              }}
                              className="min-h-10 w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          </label>
                        ))}
                      </div>
                      {invalid && (
                        <p role="alert" className="text-xs font-medium text-rose-700">
                          Batas awal harus lebih kecil atau sama dengan batas akhir.
                        </p>
                      )}
                    </fieldset>
                  );
                })}

                {filterableColumns.length > 1 && (
                  <div className="border-t border-zinc-200 pt-3">
                    <FilterChoiceGroup
                      type="radio"
                      legend="Gabungkan filter"
                      options={[
                        { value: "all", label: "Cocokkan semua filter (DAN)" },
                        { value: "any", label: "Cocokkan salah satu filter (ATAU)" },
                      ]}
                      selected={[combine]}
                      onChange={(value) => {
                        setCombine(value);
                        setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                      }}
                    />
                  </div>
                )}
              </FilterPanel>
            )}

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className={toolbarBtnClass}
              >
                <RotateCcw className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                <span>Reset filter</span>
              </button>
            )}

            {/* Multi-Column Sort Menu */}
            <TablePopoverMenu
              label="Urutkan"
              icon={<ArrowDownUp className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />}
              count={sorting.length}
            >
              <div className="space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Urutan Kolom
                </div>

                {sorting.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Belum ada urutan aktif. Pilih kolom di bawah atau klik header tabel (Shift+Klik untuk multi-urutan).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {sorting.map((rule, index) => {
                      const col = columnsById.get(rule.id);
                      if (!col) return null;
                      return (
                        <div
                          key={rule.id}
                          className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-2"
                        >
                          <span className="text-xs font-semibold text-zinc-800">
                            {index + 1}. {col.header}
                          </span>
                          <div className="flex items-center gap-1">
                            <select
                              aria-label={`Arah urutan ${col.header}`}
                              value={rule.desc ? "desc" : "asc"}
                              onChange={(e) => {
                                const desc = e.target.value === "desc";
                                handleSortingChange((prev) =>
                                  prev.map((item) => (item.id === rule.id ? { ...item, desc } : item))
                                );
                              }}
                              className="min-h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-800"
                            >
                              <option value="asc">Naik</option>
                              <option value="desc">Turun</option>
                            </select>
                            <button
                              type="button"
                              disabled={index === 0}
                              aria-label={`Naikkan prioritas ${col.header}`}
                              onClick={() => handleSortingChange((prev) => moveArrayItem(prev, index, index - 1))}
                              className={iconBtnClass}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={index === sorting.length - 1}
                              aria-label={`Turunkan prioritas ${col.header}`}
                              onClick={() => handleSortingChange((prev) => moveArrayItem(prev, index, index + 1))}
                              className={iconBtnClass}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Hapus urutan ${col.header}`}
                              onClick={() =>
                                handleSortingChange((prev) => prev.filter((item) => item.id !== rule.id))
                              }
                              className={iconBtnClass}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
                    <Plus className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                    <span className="sr-only">Tambah urutan</span>
                    <select
                      value=""
                      disabled={
                        columns.filter((c) => c.enableSorting !== false && !sorting.some((r) => r.id === c.id))
                          .length === 0
                      }
                      onChange={(e) => {
                        if (!e.target.value) return;
                        const id = e.target.value;
                        handleSortingChange((prev) => [...prev, { id, desc: false }]);
                      }}
                      className="min-h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-800"
                    >
                      <option value="" disabled>
                        Tambah urutan...
                      </option>
                      {columns
                        .filter((c) => c.enableSorting !== false && !sorting.some((r) => r.id === c.id))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.header}
                          </option>
                        ))}
                    </select>
                  </label>

                  <button
                    type="button"
                    disabled={sorting.length === 0}
                    onClick={() => handleSortingChange([])}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                  >
                    Hapus urutan
                  </button>
                </div>
              </div>
            </TablePopoverMenu>

            {/* Columns Visibility, Order & Pinning Menu */}
            <TablePopoverMenu
              label="Kolom"
              icon={<Columns3 className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />}
              count={pinnedColumnCount}
              countLabel="kolom disematkan"
            >
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Tampilan, Urutan & Sematkan
                </div>

                <div className="space-y-1">
                  {orderedColumnDefs.map((col, index) => {
                    const isVisible = columnVisibility[col.id] !== false;
                    const canHide = col.enableHiding !== false;
                    const isPinnedStart = columnPinning.start.includes(col.id);
                    const isPinnedEnd = columnPinning.end.includes(col.id);

                    return (
                      <div
                        key={col.id}
                        className="flex items-center justify-between gap-2 border-b border-zinc-100 py-1.5"
                      >
                        <label
                          className={`flex min-w-0 flex-1 items-center gap-2 text-xs font-medium ${
                            canHide ? "cursor-pointer text-zinc-800" : "text-zinc-500"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isVisible}
                            disabled={!canHide}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setColumnVisibility((prev) => ({
                                ...prev,
                                [col.id]: checked,
                              }));
                            }}
                            className="h-4 w-4 shrink-0 rounded accent-blue-700"
                          />
                          <span className="truncate">{col.header}</span>
                        </label>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSingleColumnPin(col.id, isPinnedStart ? false : "start")}
                            title={isPinnedStart ? "Lepas semat kiri" : "Sematkan di kiri"}
                            aria-label={isPinnedStart ? `Lepas semat kiri ${col.header}` : `Sematkan ${col.header} di kiri`}
                            className={`inline-flex h-7 items-center gap-0.5 rounded-md border px-1.5 text-[10px] font-semibold cursor-pointer ${
                              isPinnedStart
                                ? "border-blue-200 bg-blue-50 text-blue-800"
                                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                            }`}
                          >
                            {isPinnedStart ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                            <span>Kiri</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setSingleColumnPin(col.id, isPinnedEnd ? false : "end")}
                            title={isPinnedEnd ? "Lepas semat kanan" : "Sematkan di kanan"}
                            aria-label={isPinnedEnd ? `Lepas semat kanan ${col.header}` : `Sematkan ${col.header} di kanan`}
                            className={`inline-flex h-7 items-center gap-0.5 rounded-md border px-1.5 text-[10px] font-semibold cursor-pointer ${
                              isPinnedEnd
                                ? "border-blue-200 bg-blue-50 text-blue-800"
                                : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                            }`}
                          >
                            {isPinnedEnd ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                            <span>Kanan</span>
                          </button>
                          <button
                            type="button"
                            disabled={index === 0}
                            aria-label={`Geser ${col.header} ke atas`}
                            onClick={() => setColumnOrder((prev) => moveArrayItem(prev, index, index - 1))}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            disabled={index === orderedColumnDefs.length - 1}
                            aria-label={`Geser ${col.header} ke bawah`}
                            onClick={() => setColumnOrder((prev) => moveArrayItem(prev, index, index + 1))}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 disabled:opacity-40 cursor-pointer"
                          >
                            <ArrowDown className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={resetColumnsLayout}
                    className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                  >
                    Reset kolom
                  </button>
                </div>
              </div>
            </TablePopoverMenu>

            {/* Export CSV Button */}
            {exportFilename && (
              <button
                type="button"
                disabled={filteredData.length === 0}
                onClick={() => exportRowsToCsv(table.getSortedRowModel().rows.map((r) => r.original))}
                className={toolbarBtnClass}
              >
                <Download className="h-3.5 w-3.5 text-zinc-500" aria-hidden="true" />
                <span>Ekspor CSV</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Safe Multi-Row Selection Bar (Read / Export Only) */}
      {(totalSelectedCount > 0 || onlySelected) && (
        <div className="flex flex-wrap items-center gap-2 border-y border-blue-100 bg-blue-50/90 px-3 py-2 text-xs text-blue-950 sm:px-4">
          <span aria-live="polite" className="mr-auto font-semibold tabular-nums">
            {selectedInFiltered.length} baris dipilih
            {totalSelectedCount > selectedInFiltered.length &&
              ` · ${totalSelectedCount - selectedInFiltered.length} di luar hasil`}
          </span>

          <button
            type="button"
            aria-pressed={onlySelected}
            disabled={!onlySelected && selectedInFiltered.length === 0}
            onClick={() => setOnlySelected((prev) => !prev)}
            className="inline-flex min-h-8 items-center rounded-lg border border-blue-200 bg-white px-2.5 text-xs font-semibold text-blue-900 hover:bg-blue-100/60 disabled:opacity-45 cursor-pointer"
          >
            {onlySelected ? "Lihat semua hasil" : "Lihat pilihan"}
          </button>

          {exportFilename && (
            <button
              type="button"
              disabled={selectedInFiltered.length === 0}
              onClick={() => exportRowsToCsv(selectedInFiltered, "pilihan")}
              className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 text-xs font-semibold text-blue-900 hover:bg-blue-100/60 disabled:opacity-45 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ekspor pilihan</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setRowSelection({});
              setOnlySelected(false);
            }}
            className="inline-flex min-h-8 items-center rounded-lg px-2.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
          >
            Batal pilih
          </button>
        </div>
      )}

      {/* Scrollable Table Region */}
      <div
        tabIndex={0}
        role="region"
        aria-label={`Area tabel ${label}`}
        className="isolate overflow-x-auto border-y border-zinc-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700"
      >
        <table aria-label={label} className="w-full text-left text-xs text-zinc-800">
          <thead className="bg-zinc-50 text-zinc-700 border-b border-zinc-200">
            {headerGroups.map((group) => (
              <tr key={group.id}>
                <th
                  scope="col"
                  className={`w-10 p-0 bg-zinc-50 ${
                    hasStartPin ? "md:sticky md:left-0 md:z-10" : ""
                  }`}
                >
                  <label className="flex min-h-10 min-w-10 cursor-pointer items-center justify-center">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      aria-label="Pilih semua baris di halaman ini"
                      disabled={rows.length === 0}
                      checked={allOnPageSelected}
                      onChange={table.getToggleAllPageRowsSelectedHandler()}
                      className="h-4 w-4 rounded accent-blue-700 cursor-pointer"
                    />
                  </label>
                </th>

                {group.headers.map((header) => {
                  const colDef = columnsById.get(header.column.id);
                  const canSort = header.column.getCanSort();
                  const sortDir = header.column.getIsSorted();
                  const sortIndex = header.column.getSortIndex();
                  const isPinnedStartEdge = header.column.id === startPinId;
                  const isPinnedEndEdge = header.column.id === endPinId;
                  const pinStickyClass = isPinnedStartEdge
                    ? "md:sticky md:left-10 md:z-10 md:bg-zinc-50 md:shadow-[1px_0_0_0_#e4e4e7]"
                    : isPinnedEndEdge
                    ? colDef?.id === "actions"
                      ? "sticky right-0 z-10 bg-zinc-50 shadow-[-1px_0_0_0_#e4e4e7]"
                      : "md:sticky md:right-0 md:z-10 md:bg-zinc-50 md:shadow-[-1px_0_0_0_#e4e4e7]"
                    : "";

                  const alignClass =
                    colDef?.align === "right"
                      ? "text-right"
                      : colDef?.align === "center"
                      ? "text-center"
                      : "";

                  const SortIcon =
                    sortDir === "asc" ? ArrowUp : sortDir === "desc" ? ArrowDown : ArrowDownUp;

                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={
                        sortIndex === 0 && sortDir
                          ? sortDir === "asc"
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                      className={`whitespace-nowrap px-2.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-600 ${alignClass} ${pinStickyClass} ${
                        colDef?.className || ""
                      }`}
                    >
                      {canSort ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            const handler = header.column.getToggleSortingHandler();
                            handler?.(e);
                          }}
                          className={`inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-zinc-200/60 hover:text-zinc-900 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${
                            colDef?.align === "right" ? "ml-auto flex-row-reverse" : ""
                          }`}
                          title="Klik untuk urutkan (Shift+Klik untuk multi-urutan)"
                        >
                          <span>{colDef?.header ?? header.column.id}</span>
                          <SortIcon
                            aria-hidden="true"
                            className={`h-3 w-3 shrink-0 ${
                              sortDir ? "text-blue-700" : "text-zinc-400"
                            }`}
                          />
                          {sortDir && sorting.length > 1 && (
                            <span className="rounded bg-blue-100 px-1 text-[9px] font-bold text-blue-900">
                              {sortIndex + 1}
                            </span>
                          )}
                        </button>
                      ) : (
                        <span>{colDef?.header ?? header.column.id}</span>
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>

          <tbody className="divide-y divide-zinc-100">
            {rows.length > 0 ? (
              rows.map((row) => {
                const isSelected = row.getIsSelected();
                const rowBg = isSelected ? "bg-blue-50/80" : "bg-white hover:bg-zinc-50";
                const stickyBg = isSelected ? "bg-blue-50" : "bg-white group-hover:bg-zinc-50";

                return (
                  <tr key={row.id} className={`group transition-colors ${rowBg}`}>
                    <td
                      className={`w-10 p-0 ${
                        hasStartPin ? `md:sticky md:left-0 md:z-10 ${stickyBg}` : ""
                      }`}
                    >
                      <label className="flex min-h-11 min-w-10 cursor-pointer items-center justify-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih baris ${row.id}`}
                          checked={isSelected}
                          onChange={row.getToggleSelectedHandler()}
                          className="h-4 w-4 rounded accent-blue-700 cursor-pointer"
                        />
                      </label>
                    </td>

                    {row.getVisibleCells().map((cell) => {
                      const colDef = columnsById.get(cell.column.id);
                      const isPinnedStartEdge = cell.column.id === startPinId;
                      const isPinnedEndEdge = cell.column.id === endPinId;
                      const pinStickyClass = isPinnedStartEdge
                        ? `md:sticky md:left-10 md:z-10 ${stickyBg} md:shadow-[1px_0_0_0_#e4e4e7]`
                        : isPinnedEndEdge
                        ? colDef?.id === "actions"
                          ? `sticky right-0 z-10 ${stickyBg} shadow-[-1px_0_0_0_#e4e4e7]`
                          : `md:sticky md:right-0 md:z-10 ${stickyBg} md:shadow-[-1px_0_0_0_#e4e4e7]`
                        : "";

                      const alignClass =
                        colDef?.align === "right"
                          ? "text-right tabular-nums"
                          : colDef?.align === "center"
                          ? "text-center"
                          : "";

                      return (
                        <td
                          key={cell.id}
                          className={`px-2.5 py-2.5 align-middle ${alignClass} ${pinStickyClass} ${
                            colDef?.className || ""
                          }`}
                        >
                          <table.FlexRender cell={cell} />
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={visibleColumnCount + 1} className="px-4 py-10 text-center">
                  {onlySelected ? (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-zinc-700">
                        Tidak ada baris terpilih yang cocok dengan filter saat ini.
                      </p>
                      <button
                        type="button"
                        onClick={() => setOnlySelected(false)}
                        className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                      >
                        Lihat semua hasil
                      </button>
                    </div>
                  ) : emptyContent ? (
                    emptyContent
                  ) : (
                    <div className="space-y-2">
                      <p className="text-xs text-zinc-500">{emptyMessage}</p>
                      {query && (
                        <button
                          type="button"
                          onClick={() => setSearch("")}
                          className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
                        >
                          Hapus pencarian
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2.5 text-xs text-zinc-600 sm:px-4">
        <span aria-live="polite" className="tabular-nums font-medium">
          {totalFilteredRows > 0
            ? `${rangeStart}–${rangeEnd} dari ${totalFilteredRows} baris`
            : "0 baris"}
        </span>

        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <label className="inline-flex items-center gap-2 text-xs text-zinc-600">
            <span>Baris per halaman</span>
            <select
              value={currentPageSize}
              onChange={(e) => {
                const nextSize = Number(e.target.value);
                table.setPageSize(nextSize);
                table.setPageIndex(0);
              }}
              className="min-h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs font-semibold text-zinc-800 focus:outline-none focus:ring-2 focus:ring-blue-600 cursor-pointer"
            >
              {TABLE_PAGE_SIZE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          <nav aria-label={`Paginasi ${label}`} className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Halaman pertama"
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.firstPage()}
              className={iconBtnClass}
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Halaman sebelumnya"
              disabled={!table.getCanPreviousPage()}
              onClick={() => table.previousPage()}
              className={iconBtnClass}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span
              className="min-w-14 text-center font-semibold text-zinc-800 tabular-nums"
              aria-label={`Halaman ${currentPageIndex + 1} dari ${currentPageCount}`}
            >
              {currentPageIndex + 1} / {currentPageCount}
            </span>
            <button
              type="button"
              aria-label="Halaman berikutnya"
              disabled={!table.getCanNextPage()}
              onClick={() => table.nextPage()}
              className={iconBtnClass}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Halaman terakhir"
              disabled={!table.getCanNextPage()}
              onClick={() => table.lastPage()}
              className={iconBtnClass}
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </button>
          </nav>
        </div>
      </div>
    </div>
  );
}
