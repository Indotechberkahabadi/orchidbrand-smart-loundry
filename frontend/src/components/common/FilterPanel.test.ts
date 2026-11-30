import { describe, expect, it } from "bun:test";
import { toggleFilterValue } from "./FilterPanel";
import { defaultCustomerFilters } from "../tabs/CustomerFilterPanel";

describe("FilterPanel helpers", () => {
  it("adds a value when checked without duplicating existing entries", () => {
    expect(toggleFilterValue(["active_period"], "new_customer", true)).toEqual([
      "active_period",
      "new_customer",
    ]);
    expect(toggleFilterValue(["active_period"], "active_period", true)).toEqual([
      "active_period",
    ]);
  });

  it("removes a value when unchecked", () => {
    expect(toggleFilterValue(["active_period", "passive"], "active_period", false)).toEqual([
      "passive",
    ]);
    expect(toggleFilterValue(["active_period"], "missing", false)).toEqual(["active_period"]);
  });

  it("returns fresh default customer filters each time", () => {
    const first = defaultCustomerFilters();
    first.segments.push("passive");
    const second = defaultCustomerFilters();
    expect(second.period).toBe("this_month");
    expect(second.sort).toBe("orders_period");
    expect(second.segments).toEqual([]);
    expect(second.months).toEqual([]);
    expect(second.tenantIds).toEqual([]);
  });
});
