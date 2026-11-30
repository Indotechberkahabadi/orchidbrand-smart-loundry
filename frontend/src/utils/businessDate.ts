export const WIB_TIME_ZONE = "Asia/Jakarta";

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: WIB_TIME_ZONE });
const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: WIB_TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

/** Calendar dates follow WIB, independent of the browser or server timezone. */
export function businessDateKey(value: Date | string = new Date()): string {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isFinite(date.getTime()) ? dateKeyFormatter.format(date) : "";
}

export function businessTimeInput(value: Date | string = new Date()): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isFinite(date.getTime()) ? businessDateKey(date) + "T" + timeFormatter.format(date) : "";
}

export function parseBusinessTimeInput(value: string): string {
  return new Date(value + "+07:00").toISOString();
}

export function addBusinessDays(key: string, days: number): string {
  const date = new Date(key + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
