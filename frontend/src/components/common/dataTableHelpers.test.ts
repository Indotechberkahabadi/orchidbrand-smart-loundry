import { describe, it, expect, beforeEach } from "bun:test";
import {
  buildCsvContent,
  escapeCsvCell,
  isRangeInvalid,
  loadTablePreferences,
  matchesRangeBounds,
  moveArrayItem,
  saveTablePreferences,
} from "./dataTableHelpers";

describe("dataTableHelpers", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => {
        store.set(key, val);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => store.clear(),
      key: (idx: number) => Array.from(store.keys())[idx] ?? null,
      get length() {
        return store.size;
      },
    };
  });

  it("loads fallback preferences and reconciles added or removed columns", () => {
    const initial = loadTablePreferences("orders", ["invoice", "customer", "total"], ["total"], 10);
    expect(initial).toEqual({
      hiddenColumnIds: ["total"],
      columnOrder: ["invoice", "customer", "total"],
      pageSize: 10,
    });

    saveTablePreferences("orders", {
      hiddenColumnIds: ["customer", "removed_col"],
      columnOrder: ["total", "removed_col", "invoice"],
      pageSize: 20,
    });

    const reconciled = loadTablePreferences("orders", ["invoice", "customer", "total", "status"], [], 10);
    expect(reconciled).toEqual({
      hiddenColumnIds: ["customer"],
      columnOrder: ["total", "invoice", "customer", "status"],
      pageSize: 20,
    });
  });

  it("validates numeric and date range bounds inclusively", () => {
    expect(matchesRangeBounds(50000, { min: "25000", max: "50000" }, "number")).toBe(true);
    expect(matchesRangeBounds(24999, { min: "25000", max: "" }, "number")).toBe(false);
    expect(matchesRangeBounds("2026-12-05T09:00:00Z", { min: "2026-12-01", max: "2026-12-05" }, "date")).toBe(true);
    expect(matchesRangeBounds("2026-12-06", { min: "2026-12-01", max: "2026-12-05" }, "date")).toBe(false);

    expect(isRangeInvalid({ min: "100", max: "50" }, "number")).toBe(true);
    expect(isRangeInvalid({ min: "50", max: "100" }, "number")).toBe(false);
    expect(isRangeInvalid({ min: "2026-12-10", max: "2026-12-01" }, "date")).toBe(true);
    expect(isRangeInvalid({ min: "", max: "2026-12-01" }, "date")).toBe(false);
  });

  it("moves array items safely without mutating the source array", () => {
    const items = ["a", "b", "c", "d"];
    expect(moveArrayItem(items, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveArrayItem(items, 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(moveArrayItem(items, -1, 2)).toEqual(items);
    expect(items).toEqual(["a", "b", "c", "d"]);
  });

  it("builds RFC-4180 CSV with UTF-8 BOM and proper escaping", () => {
    expect(escapeCsvCell('Jl. "Melati", No. 5')).toBe('"Jl. ""Melati"", No. 5"');
    const csv = buildCsvContent(["Nota", "Catatan"], [["CLQ-01", "Cuci, lipat"], ["CLQ-02", 'Pakai "Pewangi"']]);
    expect(csv).toBe('\uFEFFNota,Catatan\r\nCLQ-01,"Cuci, lipat"\r\nCLQ-02,"Pakai ""Pewangi"""');
  });
});
