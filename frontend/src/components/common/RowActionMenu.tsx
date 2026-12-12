import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";
import { computeFloatingMenuPosition, type FloatingMenuPosition } from "./rowActionPosition";

export type RowActionTone = "default" | "primary" | "success" | "warning" | "danger";

export interface RowActionItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  tone?: RowActionTone;
  disabled?: boolean;
  dividerBefore?: boolean;
  hint?: string;
}

export interface RowActionMenuProps {
  items: RowActionItem[];
  label: string;
  emptyFallback?: React.ReactNode;
}

const toneClasses: Record<RowActionTone, string> = {
  default: "text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900",
  primary: "text-blue-800 hover:bg-blue-50 hover:text-blue-950",
  success: "text-emerald-800 hover:bg-emerald-50 hover:text-emerald-950",
  warning: "text-amber-800 hover:bg-amber-50 hover:text-amber-950",
  danger: "text-rose-700 hover:bg-rose-50 hover:text-rose-900",
};

export const RowActionMenu: React.FC<RowActionMenuProps> = ({
  items,
  label,
  emptyFallback = null,
}) => {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<FloatingMenuPosition>({
    top: 0,
    left: 0,
    placement: "bottom",
  });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const menuEl = menuRef.current;
    const measuredWidth = menuEl?.offsetWidth || Math.min(224, window.innerWidth - 16);
    const measuredHeight =
      menuEl?.offsetHeight || Math.min(320, Math.max(48, items.length * 42 + 16));
    setPosition(
      computeFloatingMenuPosition(
        rect,
        measuredWidth,
        measuredHeight,
        window.innerWidth,
        window.innerHeight
      )
    );
  }, [items.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const close = () => setOpen(false);

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        close();
      }
    };

    const handleScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && menuRef.current?.contains(target)) return;
      close();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        triggerRef.current?.focus();
        return;
      }

      if (!menuRef.current) return;
      const enabledItems = Array.from(
        menuRef.current.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])')
      );
      if (enabledItems.length === 0) return;

      const currentIndex = enabledItems.findIndex((el) => el === document.activeElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        const nextIndex = currentIndex < enabledItems.length - 1 ? currentIndex + 1 : 0;
        enabledItems[nextIndex]?.focus();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        const prevIndex = currentIndex > 0 ? currentIndex - 1 : enabledItems.length - 1;
        enabledItems[prevIndex]?.focus();
      } else if (event.key === "Home") {
        event.preventDefault();
        enabledItems[0]?.focus();
      } else if (event.key === "End") {
        event.preventDefault();
        enabledItems[enabledItems.length - 1]?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", close);

    const rafId = requestAnimationFrame(() => {
      const firstEnabled = menuRef.current?.querySelector<HTMLButtonElement>(
        '[role="menuitem"]:not([disabled])'
      );
      firstEnabled?.focus();
    });

    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  if (items.length === 0) {
    return <>{emptyFallback}</>;
  }

  return (
    <div
      className="inline-flex items-center justify-end"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title={label}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="inline-flex h-9 w-9 sm:h-8 sm:w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 cursor-pointer transition-colors"
      >
        <MoreVertical className="h-4 w-4" aria-hidden="true" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            style={{ top: position.top, left: position.left }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-[80] min-w-[12rem] max-w-[min(17rem,calc(100vw-1rem))] max-h-[min(70dvh,24rem)] overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl"
          >
            {items.map((item) => {
              const toneClass = toneClasses[item.tone || "default"];
              return (
                <React.Fragment key={item.id}>
                  {item.dividerBefore && (
                    <div role="separator" className="my-1 border-t border-zinc-100" />
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    onClick={() => {
                      setOpen(false);
                      item.onSelect();
                    }}
                    className={`flex w-full min-h-10 sm:min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${toneClass}`}
                  >
                    {item.icon && (
                      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
                        {item.icon}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{item.label}</span>
                      {item.hint && (
                        <span className="block truncate text-[10px] font-normal text-zinc-500">
                          {item.hint}
                        </span>
                      )}
                    </span>
                  </button>
                </React.Fragment>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
};
