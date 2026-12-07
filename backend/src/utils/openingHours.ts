export interface OpeningHoursInfo {
  weekdays: string;
  saturday: string;
  sunday: string;
  lines: string[];
  summaryText: string;
}

const DEFAULT_HOURS = {
  weekdays: "Senin - Jumat : 08.00 - 16.00",
  saturday: "Sabtu : 08.00 - 13.00",
  sunday: "Minggu / Tanggal Merah : Tutup",
};

function withDayLabel(value: string | undefined, dayPrefix: string, fallback: string): string {
  const trimmed = value?.trim();
  if (!trimmed) return fallback;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("senin") ||
    lower.includes("sabtu") ||
    lower.includes("minggu") ||
    lower.includes("hari")
  ) {
    return trimmed;
  }
  return `${dayPrefix} : ${trimmed}`;
}

/** Parse tenant.openingHours consistently across tracking API and WhatsApp templates. */
export function parseOpeningHours(raw: string | null | undefined): OpeningHoursInfo {
  if (!raw || !raw.trim()) {
    const lines = [DEFAULT_HOURS.weekdays, DEFAULT_HOURS.saturday];
    return {
      ...DEFAULT_HOURS,
      lines,
      summaryText: lines.map((line) => `• ${line}`).join("\n"),
    };
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<typeof DEFAULT_HOURS>;
      const weekdays = withDayLabel(parsed.weekdays, "Senin - Jumat", DEFAULT_HOURS.weekdays);
      const saturday = withDayLabel(parsed.saturday, "Sabtu", DEFAULT_HOURS.saturday);
      const sunday = withDayLabel(parsed.sunday, "Minggu / Tanggal Merah", DEFAULT_HOURS.sunday);
      const lines = [weekdays, saturday, sunday].filter(Boolean);
      return {
        weekdays,
        saturday,
        sunday,
        lines,
        summaryText: lines.map((line) => `• ${line}`).join("\n"),
      };
    } catch {}
  }
  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return {
    weekdays: lines[0] || trimmed,
    saturday: lines[1] || "",
    sunday: lines[2] || "",
    lines,
    summaryText: lines.map((line) => (line.startsWith("•") ? line : `• ${line}`)).join("\n"),
  };
}
