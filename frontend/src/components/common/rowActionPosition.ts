export interface FloatingRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface FloatingMenuPosition {
  top: number;
  left: number;
  placement: "bottom" | "top";
}

export function computeFloatingMenuPosition(
  triggerRect: FloatingRect,
  menuWidth: number,
  estimatedHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  gap = 6,
  margin = 8
): FloatingMenuPosition {
  const maxLeft = Math.max(margin, viewportWidth - menuWidth - margin);
  const left = Math.min(Math.max(margin, triggerRect.right - menuWidth), maxLeft);

  const spaceBelow = viewportHeight - triggerRect.bottom - gap - margin;
  const spaceAbove = triggerRect.top - gap - margin;
  const shouldFlipUp =
    estimatedHeight > spaceBelow && (spaceAbove >= estimatedHeight || spaceAbove > spaceBelow);

  if (shouldFlipUp) {
    const top = Math.max(margin, triggerRect.top - gap - estimatedHeight);
    return { top, left, placement: "top" };
  }

  const maxTop = Math.max(margin, viewportHeight - estimatedHeight - margin);
  const top = Math.min(Math.max(margin, triggerRect.bottom + gap), maxTop);
  return { top, left, placement: "bottom" };
}
