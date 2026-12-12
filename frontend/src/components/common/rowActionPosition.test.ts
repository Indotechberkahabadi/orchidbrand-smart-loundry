import { describe, expect, it } from "bun:test";
import { computeFloatingMenuPosition } from "./rowActionPosition";

describe("computeFloatingMenuPosition", () => {
  it("aligns below and right-aligned on standard desktop viewports", () => {
    const pos = computeFloatingMenuPosition(
      { top: 180, bottom: 212, left: 1120, right: 1152 },
      208,
      190,
      1280,
      720
    );

    expect(pos).toEqual({
      top: 218,
      left: 944,
      placement: "bottom",
    });
  });

  it("clamps horizontally within narrow mobile viewports", () => {
    const nearLeft = computeFloatingMenuPosition(
      { top: 100, bottom: 136, left: 12, right: 48 },
      344,
      200,
      360,
      740
    );
    expect(nearLeft.left).toBe(8);
    expect(nearLeft.left + 344).toBeLessThanOrEqual(352);

    const nearRight = computeFloatingMenuPosition(
      { top: 100, bottom: 136, left: 312, right: 356 },
      220,
      180,
      360,
      740
    );
    expect(nearRight.left).toBe(132);
    expect(nearRight.left + 220).toBe(352);
  });

  it("flips upward when triggered near the bottom edge of the viewport", () => {
    const pos = computeFloatingMenuPosition(
      { top: 640, bottom: 676, left: 300, right: 340 },
      210,
      180,
      360,
      720
    );

    expect(pos.placement).toBe("top");
    expect(pos.top).toBe(454);
  });

  it("clamps safely inside tiny viewports without negative coordinates", () => {
    const pos = computeFloatingMenuPosition(
      { top: 40, bottom: 72, left: 20, right: 52 },
      260,
      320,
      240,
      280
    );

    expect(pos.left).toBe(8);
    expect(pos.top).toBe(8);
  });
});
