import React, { useEffect, useId, useRef, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  clamp,
  DEFAULT_DOCK_POSITION,
  DockEdge,
  DockPlacement,
  DockPosition,
  FloatingPanelRect,
  getMascotCoords,
  moveDockByArrowKey,
  snapToNearestEdge,
  ViewportInsets,
} from "./aiDocking";
import "./cleaniqueMascot.css";

export const MASCOT_SIZE = 56;
const IDLE_BEFORE_TUCK_MS = 5000;
const TIP_PEEK_MS = 2200;

export type MascotMood = "hidden" | "idle" | "peek" | "open" | "thinking" | "dragging" | "error";

const MOUTH: Record<MascotMood, string> = {
  hidden: "M30 46Q32 48 34 46",
  idle: "M28 46Q32 50 36 46",
  peek: "M27 45Q32 49 37 45",
  open: "M27 45Q32 47 37 45Q36 52 32 52Q28 52 27 45Z",
  thinking: "M32 46a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  dragging: "M30 46Q32 44 34 46",
  error: "M28 48Q32 44 36 48",
};

interface CleaniqueMascotAvatarProps {
  size?: number;
  mood?: MascotMood;
  className?: string;
}

export const CleaniqueMascotAvatar: React.FC<CleaniqueMascotAvatarProps> = ({
  size = 48,
  mood = "idle",
  className = "",
}) => {
  const id = useId();
  const body = `cleanique-body-${id}`;
  const glaze = `cleanique-glaze-${id}`;
  const leaf = `cleanique-leaf-${id}`;
  const shadow = `cleanique-shadow-${id}`;
  const isThinking = mood === "thinking";
  const isOpen = mood === "open";
  const isError = mood === "error";

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={`cleanique-avatar ${className}`}
      data-mood={mood}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={body} cx="22" cy="23" r="39" gradientUnits="userSpaceOnUse">
          <stop stopColor="#baf5ff" />
          <stop offset=".44" stopColor="#55c9fa" />
          <stop offset=".78" stopColor="#268aea" />
          <stop offset="1" stopColor="#285bcb" />
        </radialGradient>
        <linearGradient id={glaze} x1="32" y1="27" x2="32" y2="52" gradientUnits="userSpaceOnUse">
          <stop stopColor="#f2feff" />
          <stop offset="1" stopColor="#93e0ff" />
        </linearGradient>
        <linearGradient id={leaf} x1="39" y1="7" x2="48" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor="#d0f76b" />
          <stop offset=".5" stopColor="#65c83b" />
          <stop offset="1" stopColor="#16a268" />
        </linearGradient>
        <radialGradient id={shadow}>
          <stop stopColor="#164e86" stopOpacity=".28" />
          <stop offset="1" stopColor="#164e86" stopOpacity="0" />
        </radialGradient>
      </defs>

      <ellipse cx="32" cy="58.5" rx="20" ry="4" fill={`url(#${shadow})`} />
      <g className="cleanique-avatar__foam" stroke="#5abdec" strokeWidth="1.15">
        <circle cx="11" cy="17" r="4.25" fill="#e4f9ff" />
        <circle cx="5.5" cy="25" r="2" fill="#f3fcff" />
        <path d="M9.1 16.7a2 2 0 0 1 1.7-1.7" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
      </g>

      <g className="cleanique-avatar__character">
        <g className="cleanique-avatar__leaf">
          <path d="M33 18C34 9 41 5.6 54 5C53.3 15 47 21.4 37 21.6Z" fill={`url(#${leaf})`} stroke="#087d50" strokeWidth="1.35" />
          <path d="M37 18C41.5 13.8 46.5 10.2 50.5 8.4" stroke="#e3ffbc" strokeWidth="1.4" strokeLinecap="round" />
        </g>

        <path d="M15 37C10 35 7 38 7.5 42C8 46 12 48 16 46" fill="#399fdc" stroke="#216abc" strokeWidth="1.35" />
        <path className="cleanique-avatar__hand" d="M48 38C52 36 55 36 56 39.5C57 44 52.8 47.5 48 45.8" fill="#63cff5" stroke="#216abc" strokeWidth="1.35" />

        <path
          d="M30.5 7.6C31.7 11.5 38.7 17 44.3 22.6C49.8 28.1 53 33.3 53 40.2C53 51.5 44.4 58.2 32 58.2C19.5 58.2 11 51.4 11 40.2C11 33.2 14.2 27.7 19.5 22.2C23.4 18.1 27.1 14.5 30.5 7.6Z"
          fill={`url(#${body})`}
          stroke="#2568c6"
          strokeWidth="1.45"
          strokeLinejoin="round"
        />
        <path d="M16.8 35.5C18.7 29.8 23.2 25.1 27.2 21.4M15.8 39.9v.4" stroke="#eaffff" strokeOpacity=".9" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M20 49.8C25.6 54.7 37.2 55.7 44 50.1" stroke="#72caff" strokeOpacity=".75" strokeWidth="1.8" strokeLinecap="round" />
        <path
          d="M17.8 41C17.8 33.8 24.4 28.9 32 28.9C40.6 28.9 47 34 47 41C47 48.1 40.3 52 32 52C23.8 52 17.8 48 17.8 41Z"
          fill={`url(#${glaze})`}
        />
        <path d="M21 44.1h3.5m15 0H43" stroke="#38a7e2" strokeOpacity=".65" strokeWidth="2.2" strokeLinecap="round" />
        {isError && <path d="m22.4 35.8 5-1.8m9.2 0 5 1.8" stroke="#163660" strokeWidth="1.8" strokeLinecap="round" />}
        <g className="cleanique-avatar__eyes">
          <ellipse cx="25" cy="39.5" rx="3.15" ry={isThinking ? 2.9 : 4} fill="#142d57" />
          <ellipse cx="39" cy="39.5" rx="3.15" ry={isThinking ? 4.15 : 4} fill="#142d57" />
          <circle cx="25.8" cy="38.2" r="1.05" fill="white" />
          <circle cx="39.8" cy="38.2" r="1.05" fill="white" />
        </g>
        <path d={MOUTH[mood]} fill={isOpen ? "#142d57" : "none"} stroke="#163660" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" />
        {isOpen && <path d="M30.5 49.7Q32 48.4 33.5 49.7" stroke="#fa8f9c" strokeWidth="1.55" strokeLinecap="round" />}
      </g>

      {isThinking && (
        <g className="cleanique-avatar__thought" fill="#e4f9ff" stroke="#2378c9" strokeWidth="1.3">
          <circle cx="53.5" cy="27" r="2.25" />
          <circle cx="58" cy="19.5" r="3.3" />
        </g>
      )}
    </svg>
  );
};

interface CleaniqueMascotTriggerProps {
  dock: DockPlacement;
  onDockChange: (next: DockPosition) => void;
  isOpen: boolean;
  onToggleOpen: () => void;
  viewportWidth: number;
  viewportHeight: number;
  insets: ViewportInsets;
  panelRect?: FloatingPanelRect;
  isThinking?: boolean;
  tipLabel?: string;
  triggerRef: React.RefObject<HTMLButtonElement>;
}

const EDGE_LABELS: Record<DockEdge, string> = {
  top: "tepi atas",
  right: "tepi kanan",
  bottom: "tepi bawah",
  left: "tepi kiri",
};

type DragState = {
  pointerId: number;
  startX: number;
  startY: number;
  origin: { x: number; y: number };
  moved: boolean;
};

export const CleaniqueMascotTrigger: React.FC<CleaniqueMascotTriggerProps> = ({
  dock,
  onDockChange,
  isOpen,
  onToggleOpen,
  viewportWidth,
  viewportHeight,
  insets,
  panelRect,
  isThinking = false,
  tipLabel,
  triggerRef,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);
  const [isPressing, setIsPressing] = useState(false);
  const [isKeyboardFocused, setIsKeyboardFocused] = useState(false);
  const [isTucked, setIsTucked] = useState(false);
  const [isTipPeeking, setIsTipPeeking] = useState(false);
  const [isPageVisible, setIsPageVisible] = useState(() => typeof document === "undefined" || !document.hidden);
  const [dragCoords, setDragCoords] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const suppressClickRef = useRef(false);
  const previousTipRef = useRef(tipLabel);

  const isDragging = dragCoords !== null;
  const isBusy = isOpen || isPressing || isDragging || isThinking;
  const isEngaged = isBusy || isHovered || isKeyboardFocused || isTipPeeking;
  const snappedCoords = getMascotCoords(dock, viewportWidth, viewportHeight, MASCOT_SIZE, insets);
  const currentCoords = dragCoords ?? snappedCoords;
  const isCovered = !isDragging && panelRect != null
    && currentCoords.x < panelRect.left + panelRect.width
    && currentCoords.x + MASCOT_SIZE > panelRect.left
    && currentCoords.y < panelRect.top + panelRect.height
    && currentCoords.y + MASCOT_SIZE > panelRect.top;
  const previewEdge = dragCoords
    ? snapToNearestEdge(dragCoords.x, dragCoords.y, viewportWidth, viewportHeight, MASCOT_SIZE, insets).edge
    : null;

  useEffect(() => {
    const handleVisibility = () => setIsPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  useEffect(() => {
    if (isEngaged) {
      setIsTucked(false);
      return;
    }
    if (!isPageVisible) return;
    const timer = window.setTimeout(() => setIsTucked(true), IDLE_BEFORE_TUCK_MS);
    return () => window.clearTimeout(timer);
  }, [dock, isEngaged, isPageVisible]);

  useEffect(() => {
    if (dock.expiresAt === null || !isPageVisible || isBusy) return;
    const timer = window.setTimeout(() => {
      setIsTucked(false);
      onDockChange(DEFAULT_DOCK_POSITION);
    }, Math.max(0, dock.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [dock.expiresAt, isBusy, isPageVisible, onDockChange]);

  useEffect(() => {
    const previousTip = previousTipRef.current;
    previousTipRef.current = tipLabel;
    if (!isPageVisible || isOpen || isDragging || prefersReducedMotion) {
      setIsTipPeeking(false);
    } else if (tipLabel && previousTip !== tipLabel) {
      setIsTipPeeking(true);
    }
  }, [tipLabel, isPageVisible, isOpen, isDragging, prefersReducedMotion]);

  useEffect(() => {
    if (!isTipPeeking) return;
    const timer = window.setTimeout(() => setIsTipPeeking(false), TIP_PEEK_MS);
    return () => window.clearTimeout(timer);
  }, [isTipPeeking, tipLabel]);

  const getDragCoords = (drag: DragState, dx: number, dy: number) => {
    return {
      x: clamp(drag.origin.x + dx, insets.left, viewportWidth - insets.right - MASCOT_SIZE),
      y: clamp(drag.origin.y + dy, insets.top, viewportHeight - insets.bottom - MASCOT_SIZE),
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0 || dragRef.current) return;
    suppressClickRef.current = false;
    setIsPressing(true);
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origin: snappedCoords,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) <= 6) return;
    drag.moved = true;
    setDragCoords(getDragCoords(drag, dx, dy));
  };

  const finishDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setIsPressing(false);
    if (!drag.moved) return;
    setDragCoords(null);
    if (event.type === "pointerup") {
      suppressClickRef.current = true;
      const drop = getDragCoords(drag, event.clientX - drag.startX, event.clientY - drag.startY);
      onDockChange(snapToNearestEdge(drop.x, drop.y, viewportWidth, viewportHeight, MASCOT_SIZE, insets));
    }
  };

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (suppressClickRef.current && event.detail > 0) {
      suppressClickRef.current = false;
      return;
    }
    onToggleOpen();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    const moved = moveDockByArrowKey(dock, event.key);
    if (!moved) return;
    event.preventDefault();
    setIsKeyboardFocused(true);
    if (moved !== dock) onDockChange(moved);
  };

  const isPeeking = isHovered || isKeyboardFocused || isTipPeeking;
  let mood: MascotMood = "idle";
  if (isDragging) mood = "dragging";
  else if (isThinking) mood = "thinking";
  else if (isOpen) mood = "open";
  else if (isPeeking) mood = "peek";
  else if (isTucked) mood = "hidden";

  const horizontalDock = dock.edge === "top" || dock.edge === "bottom";
  const tooltipCenter = clamp(
    currentCoords.x + MASCOT_SIZE / 2,
    96,
    viewportWidth - 96,
  );

  return (
    <>
      <AnimatePresence>
        {isDragging && previewEdge && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-x-0 top-16 z-40 flex justify-center pointer-events-none"
          >
            <div className="rounded-full border border-white/15 bg-slate-900/90 px-3 py-1 text-xs font-medium text-white shadow-lg">
              Lepas untuk menempel di {EDGE_LABELS[previewEdge]}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        id="tour-ai-widget"
        style={{
          left: currentCoords.x,
          top: currentCoords.y,
          width: MASCOT_SIZE,
          height: MASCOT_SIZE,
          visibility: isCovered ? "hidden" : undefined,
        }}
        className="fixed z-40 select-none"
      >
        <button
          ref={triggerRef}
          type="button"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          onPointerEnter={(event) => {
            if (event.pointerType === "mouse") setIsHovered(true);
          }}
          onPointerLeave={() => setIsHovered(false)}
          onFocus={(event) => setIsKeyboardFocused(event.currentTarget.matches(":focus-visible"))}
          onBlur={() => setIsKeyboardFocused(false)}
          aria-expanded={isOpen}
          aria-haspopup="dialog"
          aria-label={`${isOpen ? "Tutup" : "Buka"} Asisten AI Cleanique, menempel di ${EDGE_LABELS[dock.edge]}. Seret atau gunakan tombol panah untuk memindahkan posisi.`}
          aria-keyshortcuts="Control+k Meta+k"
          data-edge={dock.edge}
          data-mood={mood}
          data-paused={!isPageVisible}
          className={`cleanique-mascot relative h-full w-full rounded-xl touch-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 ${isDragging ? "cursor-grabbing" : "cursor-pointer"}`}
        >
          {(!isOpen && !isDragging && (isHovered || isKeyboardFocused)) && (
            <span
              aria-hidden="true"
              className="cleanique-mascot__tooltip"
              style={horizontalDock ? { left: tooltipCenter - currentCoords.x } : undefined}
            >
              {tipLabel ? `Tanya soal ${tipLabel}` : "Tanya Asisten AI"}
            </span>
          )}
          <span className="cleanique-mascot__visual" aria-hidden="true">
            <span className="cleanique-mascot__stage">
              <span className="cleanique-mascot__body">
                <CleaniqueMascotAvatar size={54} mood={mood} />
              </span>
            </span>
            <span className="cleanique-mascot__ledge" />
          </span>
        </button>
      </div>
    </>
  );
};
