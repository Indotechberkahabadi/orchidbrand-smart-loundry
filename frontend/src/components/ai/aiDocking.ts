export type DockEdge = "top" | "right" | "bottom" | "left";

export interface DockPosition {
  edge: DockEdge;
  /** Normalized 0..1 position along the snapped edge (x-axis for top/bottom, y-axis for left/right). */
  ratio: number;
}

export interface DockPlacement extends DockPosition {
  expiresAt: number | null;
}

export interface ViewportInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface FloatingPanelRect {
  left: number;
  top: number;
  width: number;
  height: number;
  transformOrigin: string;
}

const STORAGE_KEY = "cleanique_ai_mascot_dock";
const DOCK_RESET_MS = 60_000;
export const DEFAULT_DOCK_POSITION: DockPosition = { edge: "right", ratio: 0.78 };

export function createDockPlacement(dock: DockPosition, now = Date.now()): DockPlacement {
  const isDefault = dock.edge === DEFAULT_DOCK_POSITION.edge && dock.ratio === DEFAULT_DOCK_POSITION.ratio;
  return { ...dock, expiresAt: isDefault ? null : now + DOCK_RESET_MS };
}

export function clamp(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(val, min), max);
}

export function getDockInsets(desktopSidebarWidth = 0): ViewportInsets {
  // The desktop sidebar resize handle extends 6 px into the workspace.
  return {
    top: 64,
    right: 0,
    bottom: 8,
    left: desktopSidebarWidth > 0 ? desktopSidebarWidth + 8 : 0,
  };
}

/**
 * Snaps pointer drop coordinates (mascot top-left) to the nearest viewport edge
 * (`top`, `right`, `bottom`, `left`) respecting safe insets.
 */
export function snapToNearestEdge(
  x: number,
  y: number,
  viewportWidth: number,
  viewportHeight: number,
  mascotSize: number,
  insets: ViewportInsets = getDockInsets()
): DockPosition {
  const minX = insets.left;
  const maxX = Math.max(minX, viewportWidth - insets.right - mascotSize);
  const minY = insets.top;
  const maxY = Math.max(minY, viewportHeight - insets.bottom - mascotSize);

  const clampedX = clamp(x, minX, maxX);
  const clampedY = clamp(y, minY, maxY);

  const distLeft = clampedX - minX;
  const distRight = maxX - clampedX;
  const distTop = clampedY - minY;
  const distBottom = maxY - clampedY;

  const minDist = Math.min(distLeft, distRight, distTop, distBottom);

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);

  if (minDist === distRight) {
    return { edge: "right", ratio: clamp((clampedY - minY) / spanY, 0.05, 0.95) };
  }
  if (minDist === distLeft) {
    return { edge: "left", ratio: clamp((clampedY - minY) / spanY, 0.05, 0.95) };
  }
  if (minDist === distTop) {
    return { edge: "top", ratio: clamp((clampedX - minX) / spanX, 0.05, 0.95) };
  }
  return { edge: "bottom", ratio: clamp((clampedX - minX) / spanX, 0.05, 0.95) };
}

/** Converts a DockPosition into clamped fixed viewport coordinates { x, y }. */
export function getMascotCoords(
  dock: DockPosition,
  viewportWidth: number,
  viewportHeight: number,
  mascotSize: number,
  insets: ViewportInsets = getDockInsets()
): { x: number; y: number } {
  const minX = insets.left;
  const maxX = Math.max(minX, viewportWidth - insets.right - mascotSize);
  const minY = insets.top;
  const maxY = Math.max(minY, viewportHeight - insets.bottom - mascotSize);

  const safeRatio = clamp(dock.ratio, 0.02, 0.98);

  switch (dock.edge) {
    case "left":
      return { x: minX, y: Math.round(minY + safeRatio * (maxY - minY)) };
    case "right":
      return { x: maxX, y: Math.round(minY + safeRatio * (maxY - minY)) };
    case "top":
      return { x: Math.round(minX + safeRatio * (maxX - minX)), y: minY };
    case "bottom":
      return { x: Math.round(minX + safeRatio * (maxX - minX)), y: maxY };
  }
}

/** Keyboard navigation handler so users can move the mascot across edges without a pointer. */
export function moveDockByArrowKey(
  dock: DockPosition,
  key: string,
  stepRatio = 0.1
): DockPosition | null {
  switch (key) {
    case "ArrowUp":
      if (dock.edge === "left" || dock.edge === "right") {
        if (dock.ratio <= 0.08) return { edge: "top", ratio: dock.edge === "left" ? 0.12 : 0.88 };
        return { edge: dock.edge, ratio: clamp(dock.ratio - stepRatio, 0.05, 0.95) };
      }
      if (dock.edge === "bottom") {
        return { edge: dock.ratio < 0.5 ? "left" : "right", ratio: 0.85 };
      }
      return dock;
    case "ArrowDown":
      if (dock.edge === "left" || dock.edge === "right") {
        if (dock.ratio >= 0.92) return { edge: "bottom", ratio: dock.edge === "left" ? 0.12 : 0.88 };
        return { edge: dock.edge, ratio: clamp(dock.ratio + stepRatio, 0.05, 0.95) };
      }
      if (dock.edge === "top") {
        return { edge: dock.ratio < 0.5 ? "left" : "right", ratio: 0.15 };
      }
      return dock;
    case "ArrowLeft":
      if (dock.edge === "top" || dock.edge === "bottom") {
        if (dock.ratio <= 0.08) return { edge: "left", ratio: dock.edge === "top" ? 0.12 : 0.88 };
        return { edge: dock.edge, ratio: clamp(dock.ratio - stepRatio, 0.05, 0.95) };
      }
      if (dock.edge === "right") {
        return { edge: "bottom", ratio: 0.85 };
      }
      return dock;
    case "ArrowRight":
      if (dock.edge === "top" || dock.edge === "bottom") {
        if (dock.ratio >= 0.92) return { edge: "right", ratio: dock.edge === "top" ? 0.12 : 0.88 };
        return { edge: dock.edge, ratio: clamp(dock.ratio + stepRatio, 0.05, 0.95) };
      }
      if (dock.edge === "left") {
        return { edge: "bottom", ratio: 0.15 };
      }
      return dock;
    default:
      return null;
  }
}

/**
 * Aligns the panel to the docked edge, allowing it to cover the mascot.
 */
export function getFloatingPanelRect(
  dock: DockPosition,
  viewportWidth: number,
  viewportHeight: number,
  isExpanded: boolean,
  mascotSize = 56,
  insets: ViewportInsets = getDockInsets()
): FloatingPanelRect {
  if (isExpanded) {
    return {
      left: 0,
      top: 0,
      width: Math.max(0, viewportWidth),
      height: Math.max(0, viewportHeight),
      transformOrigin: "center",
    };
  }

  const isMobile = viewportWidth < 640;
  const margin = isMobile ? 12 : 16;
  const topSafe = isMobile ? margin : insets.top + 4;
  const leftMargin = insets.left + margin;
  const rightMargin = insets.right + margin;
  const availableWidth = Math.max(0, viewportWidth - leftMargin - rightMargin);
  const availableHeight = Math.max(0, viewportHeight - topSafe - margin);

  const targetWidth = isMobile ? availableWidth : Math.min(392, availableWidth);
  const targetHeight = Math.min(isMobile ? Math.round(viewportHeight * 0.78) : 540, availableHeight);

  const mascot = getMascotCoords(dock, viewportWidth, viewportHeight, mascotSize, insets);

  let left = viewportWidth - targetWidth - rightMargin;
  let top = viewportHeight - targetHeight - margin;
  let transformOrigin = "bottom right";

  if (isMobile) {
    // On mobile, anchor near bottom or top depending on mascot edge for comfortable thumb reach
    left = leftMargin;
    top = dock.edge === "top"
      ? clamp(mascot.y + margin, margin, viewportHeight - targetHeight - margin)
      : Math.max(margin, viewportHeight - targetHeight - margin);
    transformOrigin = dock.edge === "top" ? "top center" : "bottom center";
  } else {
    switch (dock.edge) {
      case "right":
        top = dock.ratio < 0.45
          ? mascot.y
          : mascot.y + mascotSize - targetHeight;
        transformOrigin = dock.ratio < 0.45 ? "top right" : "bottom right";
        break;
      case "left":
        left = leftMargin;
        top = dock.ratio < 0.45
          ? mascot.y
          : mascot.y + mascotSize - targetHeight;
        transformOrigin = dock.ratio < 0.45 ? "top left" : "bottom left";
        break;
      case "top":
        left = dock.ratio < 0.5
          ? mascot.x
          : mascot.x + mascotSize - targetWidth;
        top = topSafe;
        transformOrigin = dock.ratio < 0.5 ? "top left" : "top right";
        break;
      case "bottom":
        left = dock.ratio < 0.5
          ? mascot.x
          : mascot.x + mascotSize - targetWidth;
        transformOrigin = dock.ratio < 0.5 ? "bottom left" : "bottom right";
        break;
    }
  }

  return {
    left: Math.round(clamp(left, leftMargin, viewportWidth - targetWidth - rightMargin)),
    top: Math.round(clamp(top, topSafe, Math.max(topSafe, viewportHeight - targetHeight - margin))),
    width: Math.round(targetWidth),
    height: Math.round(targetHeight),
    transformOrigin,
  };
}

export function loadSavedDockPlacement(): DockPlacement {
  const now = Date.now();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDockPlacement(DEFAULT_DOCK_POSITION, now);
    const parsed = JSON.parse(raw);
    const validEdges: DockEdge[] = ["top", "right", "bottom", "left"];
    if (
      parsed &&
      validEdges.includes(parsed.edge) &&
      typeof parsed.ratio === "number" &&
      Number.isFinite(parsed.ratio)
    ) {
      const placement = createDockPlacement({ edge: parsed.edge, ratio: clamp(parsed.ratio, 0.02, 0.98) }, now);
      if (placement.expiresAt === null || !Number.isFinite(parsed.expiresAt)) return placement;
      if (parsed.expiresAt > now) {
        return { ...placement, expiresAt: Math.min(parsed.expiresAt, placement.expiresAt) };
      }
    }
  } catch {
    // ignore storage errors
  }
  return createDockPlacement(DEFAULT_DOCK_POSITION, now);
}

export function saveDockPlacement(dock: DockPlacement): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dock));
  } catch {
    // ignore storage errors
  }
}
