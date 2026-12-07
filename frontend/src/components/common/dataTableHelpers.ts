export interface RangeBounds {
  min: string;
  max: string;
}

export interface TablePreferences {
  hiddenColumnIds: string[];
  columnOrder: string[];
  pageSize: number;
}

export const TABLE_PAGE_SIZE_OPTIONS = [5, 10, 20, 50] as const;

const STORAGE_PREFIX = "cleanique_table_prefs_";

export function normalizePageSize(size: unknown, fallback = 10): number {
  if (typeof size === "number" && (TABLE_PAGE_SIZE_OPTIONS as readonly number[]).includes(size)) {
    return size;
  }
  return (TABLE_PAGE_SIZE_OPTIONS as readonly number[]).includes(fallback) ? fallback : 10;
}

export function loadTablePreferences(
  tableId: string,
  allColumnIds: readonly string[],
  defaultHiddenIds: readonly string[] = [],
  defaultPageSize = 10
): TablePreferences {
  const safeDefaultSize = normalizePageSize(defaultPageSize, 10);
  const validSet = new Set(allColumnIds);
  const fallback: TablePreferences = {
    hiddenColumnIds: defaultHiddenIds.filter((id) => validSet.has(id)),
    columnOrder: [...allColumnIds],
    pageSize: safeDefaultSize,
  };

  if (!tableId || typeof localStorage === "undefined") {
    return fallback;
  }

  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${tableId}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TablePreferences> | null;
    if (!parsed || typeof parsed !== "object") return fallback;

    const savedOrder = Array.isArray(parsed.columnOrder)
      ? parsed.columnOrder.filter((id): id is string => typeof id === "string" && validSet.has(id))
      : [];
    const seen = new Set(savedOrder);
    const mergedOrder = [...savedOrder, ...allColumnIds.filter((id) => !seen.has(id))];

    const savedHidden = Array.isArray(parsed.hiddenColumnIds)
      ? parsed.hiddenColumnIds.filter((id): id is string => typeof id === "string" && validSet.has(id))
      : fallback.hiddenColumnIds;

    return {
      hiddenColumnIds: Array.from(new Set(savedHidden)),
      columnOrder: mergedOrder,
      pageSize: normalizePageSize(parsed.pageSize, safeDefaultSize),
    };
  } catch {
    return fallback;
  }
}

export function saveTablePreferences(tableId: string, prefs: TablePreferences): void {
  if (!tableId || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${tableId}`, JSON.stringify(prefs));
  } catch {
    // ignore quota / privacy mode errors
  }
}

export function matchesRangeBounds(
  value: string | number,
  bounds: RangeBounds,
  kind: "number" | "date"
): boolean {
  const min = bounds.min.trim();
  const max = bounds.max.trim();
  if (!min && !max) return true;

  if (kind === "number") {
    const numeric = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(numeric)) return false;
    if (min && numeric < Number(min)) return false;
    if (max && numeric > Number(max)) return false;
    return true;
  }

  const dateStr = String(value).slice(0, 10);
  if (!dateStr) return false;
  if (min && dateStr < min) return false;
  if (max && dateStr > max) return false;
  return true;
}

export function isRangeInvalid(bounds: RangeBounds, kind: "number" | "date"): boolean {
  const min = bounds.min.trim();
  const max = bounds.max.trim();
  if (!min || !max) return false;
  if (kind === "number") {
    const low = Number(min);
    const high = Number(max);
    return Number.isFinite(low) && Number.isFinite(high) && low > high;
  }
  return min > max;
}

export function moveArrayItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length ||
    from === to
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

export function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(
  headers: readonly string[],
  rows: readonly (readonly (string | number)[])[]
): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export function downloadCsvFile(
  filename: string,
  headers: readonly string[],
  rows: readonly (readonly (string | number)[])[]
): void {
  if (typeof document === "undefined") return;
  const csv = buildCsvContent(headers, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
