import React, { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Filter, RotateCcw, X } from "lucide-react";

export interface FilterChoiceOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

export function toggleFilterValue<T>(selected: readonly T[], value: T, checked: boolean): T[] {
  if (checked) {
    return selected.includes(value) ? [...selected] : [...selected, value];
  }
  return selected.filter((item) => item !== value);
}

interface FilterChoiceGroupProps<T extends string> {
  legend: string;
  type: "radio" | "checkbox";
  options: readonly FilterChoiceOption<T>[];
  selected: readonly T[];
  onChange: (value: T, checked: boolean) => void;
  columns?: string;
}

export function FilterChoiceGroup<T extends string>({
  legend,
  type,
  options,
  selected,
  onChange,
  columns = "grid-cols-1",
}: FilterChoiceGroupProps<T>) {
  const name = useId();

  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-semibold text-zinc-900">{legend}</legend>
      <div className={`grid gap-2 ${columns}`}>
        {options.map(({ value, label, description }) => (
          <label
            key={value}
            className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-zinc-50/80 px-3 py-2 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-100/80 has-[:checked]:border-blue-300 has-[:checked]:bg-blue-50/90 has-[:checked]:font-semibold has-[:checked]:text-blue-950"
          >
            <input
              type={type}
              name={name}
              value={value}
              checked={selected.includes(value)}
              onChange={(event) => onChange(value, event.target.checked)}
              className="h-4 w-4 shrink-0 cursor-pointer accent-blue-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            />
            <span className="min-w-0 flex-1 break-words leading-snug">
              <span className="block">{label}</span>
              {description && (
                <span className="mt-0.5 block text-[11px] font-normal text-zinc-500">
                  {description}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface FilterPanelProps {
  title: string;
  subtitle?: string;
  activeCount: number;
  showActiveBadge?: boolean;
  onReset?: () => void;
  resetDisabled?: boolean;
  buttonLabel?: string;
  buttonTitle?: string;
  buttonClassName?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: React.ReactNode;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const FilterPanel: React.FC<FilterPanelProps> = ({
  title,
  subtitle,
  activeCount,
  showActiveBadge = true,
  onReset,
  resetDisabled,
  buttonLabel = "Filter",
  buttonTitle,
  buttonClassName = "",
  open: controlledOpen,
  onOpenChange,
  children,
}) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isDesktopLayout, setIsDesktopLayout] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 640px)").matches
      : true
  );

  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;
  const prefersReducedMotion = useReducedMotion();

  const dialogId = useId();
  const titleId = `${dialogId}-title`;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);

  const setOpen = (next: boolean) => {
    if (!isControlled) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia("(min-width: 640px)");
    const sync = () => setIsDesktopLayout(mql.matches);
    sync();
    mql.addEventListener("change", sync);
    return () => mql.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        requestAnimationFrame(() => {
          triggerRef.current?.focus({ preventScroll: true });
        });
      }
      return;
    }

    wasOpenRef.current = true;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = requestAnimationFrame(() => {
      panelRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }

      if (event.key === "Tab" && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(focusTimer);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  const isResetDisabled = resetDisabled ?? activeCount === 0;
  const hasActiveBadge = showActiveBadge && activeCount > 0;

  const panelVariants = prefersReducedMotion
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
      }
    : isDesktopLayout
    ? {
        initial: { x: "100%", opacity: 0.92 },
        animate: { x: 0, opacity: 1 },
        exit: { x: "100%", opacity: 0.92 },
      }
    : {
        initial: { y: "100%", opacity: 0.96 },
        animate: { y: 0, opacity: 1 },
        exit: { y: "100%", opacity: 0.96 },
      };

  const drawerTransition = prefersReducedMotion
    ? { duration: 0.12 }
    : { duration: 0.28, ease: [0.16, 1, 0.3, 1] as const };

  const backdropTransition = prefersReducedMotion
    ? { duration: 0.1 }
    : { duration: 0.22, ease: "easeOut" as const };

  const portalContent = (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[90] no-print">
          <motion.div
            key="filter-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={backdropTransition}
            onClick={() => setOpen(false)}
            aria-hidden="true"
            className="fixed inset-0 bg-zinc-950/45 backdrop-blur-[2px]"
          />

          <motion.div
            key={isDesktopLayout ? "filter-drawer-desktop" : "filter-drawer-mobile"}
            ref={panelRef}
            id={dialogId}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            initial={panelVariants.initial}
            animate={panelVariants.animate}
            exit={panelVariants.exit}
            transition={drawerTransition}
            onClick={(event) => event.stopPropagation()}
            className="fixed left-0 right-0 bottom-0 flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-b-0 border-zinc-200/90 bg-white text-zinc-900 shadow-[0_-12px_40px_rgba(24,24,27,0.18)] outline-none sm:left-auto sm:top-0 sm:right-0 sm:bottom-0 sm:h-[100dvh] sm:max-h-none sm:w-[min(30rem,calc(100vw-3rem))] sm:rounded-t-none sm:rounded-l-2xl sm:border-b sm:border-r-0 sm:shadow-[-12px_0_40px_rgba(24,24,27,0.18)]"
          >
            {/* Mobile Sheet Handle */}
            <div className="flex justify-center pt-2.5 pb-1 sm:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-zinc-300" />
            </div>

            {/* Sticky Header */}
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 id={titleId} className="truncate text-base font-semibold text-zinc-900">
                    {title}
                  </h2>
                  {hasActiveBadge && (
                    <span className="inline-flex shrink-0 items-center rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-900 border border-blue-200">
                      {activeCount} aktif
                    </span>
                  )}
                </div>
                {subtitle && (
                  <p className="mt-0.5 truncate text-xs text-zinc-500">{subtitle}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={`Tutup ${title}`}
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </header>

            {/* Scrollable Body */}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
              {children}
            </div>

            {/* Sticky Footer */}
            <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-zinc-200 bg-zinc-50/70 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5">
              {onReset ? (
                <button
                  type="button"
                  onClick={onReset}
                  disabled={isResetDisabled}
                  className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-200/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:text-zinc-400 disabled:hover:bg-transparent"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset filter</span>
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl bg-blue-900 px-5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Selesai
              </button>
            </footer>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-controls={dialogId}
        aria-haspopup="dialog"
        title={buttonTitle || title}
        className={`inline-flex min-h-[44px] sm:min-h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
          hasActiveBadge
            ? "border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100"
            : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100"
        } ${buttonClassName}`}
      >
        <Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{buttonLabel}</span>
        {hasActiveBadge && (
          <span className="rounded bg-blue-200/80 px-1.5 py-0.2 text-[11px] font-bold text-blue-950">
            <span className="sr-only">aktif </span>
            {activeCount}
          </span>
        )}
      </button>

      {mounted && typeof document !== "undefined" ? createPortal(portalContent, document.body) : null}
    </>
  );
};
