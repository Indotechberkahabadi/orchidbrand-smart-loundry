import { describe, it, expect } from "bun:test";
import {
  createDockPlacement,
  DEFAULT_DOCK_POSITION,
  getDockInsets,
  snapToNearestEdge,
  getMascotCoords,
  moveDockByArrowKey,
  getFloatingPanelRect,
} from "./aiDocking";

describe("aiDocking edge-snapping & floating panel geometry", () => {
  const vw = 1280;
  const vh = 800;
  const size = 56;

  it("snaps pointer drop coordinates to the nearest viewport edge", () => {
    expect(snapToNearestEdge(1220, 400, vw, vh, size).edge).toBe("right");
    expect(snapToNearestEdge(10, 400, vw, vh, size).edge).toBe("left");
    expect(snapToNearestEdge(600, 70, vw, vh, size).edge).toBe("top");
    expect(snapToNearestEdge(600, 760, vw, vh, size).edge).toBe("bottom");
  });

  it("clamps mascot coordinates within safe viewport bounds", () => {
    const rightCoords = getMascotCoords({ edge: "right", ratio: 0.8 }, vw, vh, size);
    expect(rightCoords.x).toBe(vw - size);
    expect(rightCoords.y).toBeGreaterThanOrEqual(64);
    expect(rightCoords.y).toBeLessThanOrEqual(vh - 8 - size);

    const topCoords = getMascotCoords({ edge: "top", ratio: 0.5 }, vw, vh, size);
    expect(topCoords.y).toBe(64);
    expect(topCoords.x).toBeGreaterThanOrEqual(0);
    expect(topCoords.x).toBeLessThanOrEqual(vw - size);
  });

  it("keeps the left dock and its panel outside collapsed and expanded sidebars", () => {
    for (const sidebarWidth of [68, 256, 420]) {
      const insets = getDockInsets(sidebarWidth);
      const dock = snapToNearestEdge(0, 400, vw, vh, size, insets);
      expect(dock.edge).toBe("left");
      expect(getMascotCoords(dock, vw, vh, size, insets).x).toBe(sidebarWidth + 8);
      expect(getFloatingPanelRect(dock, vw, vh, false, size, insets).left).toBe(sidebarWidth + 24);
      expect(getFloatingPanelRect(dock, vw, vh, true, size, insets)).toEqual({
        left: 0,
        top: 0,
        width: vw,
        height: vh,
        transformOrigin: "center",
      });
    }
  });

  it("fills the entire viewport when expanded regardless of the docked edge", () => {
    const insets = getDockInsets(256);
    for (const edge of ["top", "right", "bottom", "left"] as const) {
      expect(getFloatingPanelRect({ edge, ratio: 0.8 }, vw, vh, true, size, insets)).toEqual({
        left: 0,
        top: 0,
        width: vw,
        height: vh,
        transformOrigin: "center",
      });
    }
  });

  it("fills the visible mobile viewport when expanded on a short screen", () => {
    expect(getFloatingPanelRect(DEFAULT_DOCK_POSITION, 390, 320, true, size)).toEqual({
      left: 0,
      top: 0,
      width: 390,
      height: 320,
      transformOrigin: "center",
    });
  });

  it("expires custom placements after one minute and keeps the default in place", () => {
    const now = 10_000;
    expect(createDockPlacement({ edge: "left", ratio: 0.5 }, now).expiresAt).toBe(now + 60_000);
    expect(createDockPlacement({ edge: "right", ratio: 0.5 }, now).expiresAt).toBe(now + 60_000);
    expect(createDockPlacement(DEFAULT_DOCK_POSITION, now).expiresAt).toBeNull();
  });

  it("supports keyboard arrow movement along edges and wrapping across corners", () => {
    const movedDown = moveDockByArrowKey({ edge: "right", ratio: 0.5 }, "ArrowDown", 0.1);
    expect(movedDown).toEqual({ edge: "right", ratio: 0.6 });

    const wrapBottom = moveDockByArrowKey({ edge: "right", ratio: 0.95 }, "ArrowDown", 0.1);
    expect(wrapBottom?.edge).toBe("bottom");

    const wrapTop = moveDockByArrowKey({ edge: "left", ratio: 0.05 }, "ArrowUp", 0.1);
    expect(wrapTop?.edge).toBe("top");
  });

  it("keeps floating panel clamped inside desktop and mobile viewports from every edge", () => {
    const edges = ["top", "right", "bottom", "left"] as const;
    for (const edge of edges) {
      const desktopRect = getFloatingPanelRect({ edge, ratio: 0.5 }, 1280, 800, false, size);
      expect(desktopRect.left).toBeGreaterThanOrEqual(16);
      expect(desktopRect.top).toBeGreaterThanOrEqual(68);
      expect(desktopRect.left + desktopRect.width).toBeLessThanOrEqual(1280 - 16);
      expect(desktopRect.top + desktopRect.height).toBeLessThanOrEqual(800 - 16);

      const mobileRect = getFloatingPanelRect({ edge, ratio: 0.5 }, 390, 844, false, size);
      expect(mobileRect.left).toBeGreaterThanOrEqual(12);
      expect(mobileRect.left + mobileRect.width).toBeLessThanOrEqual(390 - 12);
      expect(mobileRect.top + mobileRect.height).toBeLessThanOrEqual(844 - 12);

      const expandedMobileRect = getFloatingPanelRect({ edge, ratio: 0.5 }, 390, 844, true, size);
      expect(expandedMobileRect).toEqual({
        left: 0,
        top: 0,
        width: 390,
        height: 844,
        transformOrigin: "center",
      });
    }
  });

  it("uses the expected edge margin when the panel overlaps the mascot", () => {
    for (const [width, height, margin] of [[1280, 800, 16], [390, 844, 12]]) {
      const dock = { edge: "right", ratio: 0.78 } as const;
      const mascot = getMascotCoords(dock, width, height, size);
      for (const expanded of [false, true]) {
        const panel = getFloatingPanelRect(dock, width, height, expanded, size);
        expect(width - (panel.left + panel.width)).toBe(expanded ? 0 : margin);
        expect(panel.left + panel.width).toBeGreaterThan(mascot.x);
        expect(panel.top).toBeLessThan(mascot.y + size);
        expect(panel.top + panel.height).toBeGreaterThan(mascot.y);
      }
    }
  });
});
