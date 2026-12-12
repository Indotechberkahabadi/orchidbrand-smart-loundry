import React from "react";

export interface PageToolbarProps {
  title?: React.ReactNode;
  badge?: React.ReactNode;
  tabs?: React.ReactNode;
  actions?: React.ReactNode;
  sticky?: boolean | "always";
  className?: string;
}

export const PageToolbar: React.FC<PageToolbarProps> = ({
  title,
  badge,
  tabs,
  actions,
  sticky = true,
  className = "",
}) => {
  const stickyClass = sticky === "always"
    ? "sticky top-[var(--app-header-height,52px)] z-10"
    : sticky
    ? "lg:sticky lg:top-[calc(var(--app-header-height,52px)+8px)] lg:z-10"
    : "";

  return (
    <div
      className={`rounded-xl border border-zinc-200/90 bg-white/95 backdrop-blur-sm px-3 py-2 shadow-2xs flex flex-wrap items-center justify-between gap-2 ${stickyClass} ${className}`}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
        {title && (
          <h1 className="text-sm sm:text-base font-bold tracking-tight text-zinc-900 truncate">
            {title}
          </h1>
        )}
        {badge}
        {tabs && (
          <div className="min-w-0 max-w-full overflow-x-auto no-scrollbar">
            {tabs}
          </div>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
          {actions}
        </div>
      )}
    </div>
  );
};

export type MetricStripTone = "neutral" | "blue" | "emerald" | "amber" | "rose" | "indigo";

export interface CompactMetricItem {
  id: string;
  label: string;
  value: string;
  hint?: string;
  tone?: MetricStripTone;
}

const VALUE_TONE_CLASSES: Record<MetricStripTone, string> = {
  neutral: "text-zinc-900",
  blue: "text-blue-800",
  emerald: "text-emerald-700",
  amber: "text-amber-800",
  rose: "text-rose-700",
  indigo: "text-indigo-800",
};

const LABEL_TONE_CLASSES: Record<MetricStripTone, string> = {
  neutral: "text-zinc-500",
  blue: "text-blue-700",
  emerald: "text-emerald-700",
  amber: "text-amber-800",
  rose: "text-rose-700",
  indigo: "text-indigo-700",
};

export const CompactMetricStrip: React.FC<{
  items: CompactMetricItem[];
  className?: string;
}> = ({ items, className = "" }) => {
  if (items.length === 0) return null;

  const gridCols =
    items.length === 2
      ? "grid-cols-2"
      : items.length === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : "grid-cols-2 lg:grid-cols-4";

  const divideClass =
    items.length === 3
      ? "divide-y sm:divide-y-0 sm:divide-x divide-zinc-100"
      : "divide-x divide-y lg:divide-y-0 divide-zinc-100";

  return (
    <div
      className={`rounded-xl border border-zinc-200 bg-white shadow-2xs grid ${gridCols} ${divideClass} overflow-hidden ${className}`}
    >
      {items.map((item) => {
        const tone = item.tone ?? "neutral";
        return (
          <div key={item.id} className="min-w-0 px-3.5 py-2.5">
            <div className={`text-[11px] font-semibold truncate ${LABEL_TONE_CLASSES[tone]}`}>
              {item.label}
            </div>
            <div
              className={`mt-0.5 text-sm sm:text-base font-bold tabular-nums tracking-tight truncate ${VALUE_TONE_CLASSES[tone]}`}
              title={item.value}
            >
              {item.value}
            </div>
            {item.hint && (
              <div className="mt-0.5 text-[11px] text-zinc-500 truncate" title={item.hint}>
                {item.hint}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
