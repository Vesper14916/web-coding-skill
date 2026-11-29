/**
 * Seam geometry for the rift: pure functions, shared in spirit with the fragment shader
 * (ui/rift/shader.ts implements the same formula in GLSL; keep them in sync).
 *
 * Coordinates are CSS pixels in the viewport. For a vertical rift, `along` is y and the
 * returned value is x. For a horizontal rift, `along` is x and the result is y.
 */

export type Orientation = "vertical" | "horizontal";

export interface SeamState {
  /** Base position of the seam on the cross axis, in px. */
  base: number;
  /** Time in seconds (frozen when motion is reduced). */
  time: number;
  /** Idle wobble amplitude in px. */
  amp: number;
  /** Cursor position on the along axis, in px. */
  pointerAlong: number;
  /** Signed pull of the seam toward the cursor on the cross axis, in px. */
  pull: number;
  /** Width of the gravity well along the seam, in px. */
  wellWidth: number;
}

/** Offset of the seam from its base at a point along it. */
export function seamOffset(along: number, s: SeamState): number {
  const wobble =
    0.62 * Math.sin(along * 0.0105 + s.time * 0.9) +
    0.38 * Math.sin(along * 0.0262 - s.time * 1.65);
  const d = along - s.pointerAlong;
  const gravity = s.pull * Math.exp(-(d * d) / (2 * s.wellWidth * s.wellWidth));
  return s.amp * wobble + gravity;
}

/**
 * Pull toward the cursor: strongest when the cursor is close to the seam, zero beyond
 * `reach` px. Capped so the seam never jumps to the cursor.
 */
export function gravityPull(pointerCross: number, base: number, reach: number, max: number): number {
  const delta = pointerCross - base;
  const dist = Math.abs(delta);
  if (dist >= reach) return 0;
  const strength = 1 - dist / reach;
  return Math.sign(delta) * Math.min(max, dist * 0.55) * strength * strength;
}

/**
 * Clip polygon (CSS `polygon(...)`) for the night layer, in the layer's own coordinates.
 * The night side is the side after the seam (right of it, or below it).
 *
 * `layer` gives the layer's top-left corner in viewport px and its size. For a vertical
 * rift the seam runs along y (which scrolls) and sits at x = base; for a horizontal rift it
 * runs along x and sits at y = base in the viewport, so it moves through the layer as the
 * page scrolls.
 */
export function clipPolygon(
  orientation: Orientation,
  s: SeamState,
  viewport: { width: number; height: number },
  layer: { left: number; top: number; width: number; height: number },
  steps = 36,
): string {
  const vertical = orientation === "vertical";
  const alongOffset = vertical ? layer.top : layer.left; // layer origin in viewport, along axis
  const crossOffset = vertical ? layer.left : layer.top; // layer origin in viewport, cross axis
  const extent = vertical ? layer.height : layer.width; // layer size along the seam
  const cross = vertical ? layer.width : layer.height; // layer size across the seam
  const viewAlong = vertical ? viewport.height : viewport.width;

  const pt = (along: number, c: number) => {
    const a = along.toFixed(1);
    const b = c.toFixed(1);
    return vertical ? `${b}px ${a}px` : `${a}px ${b}px`;
  };
  const seamAt = (layerAlong: number) => s.base - crossOffset + seamOffset(layerAlong + alongOffset, s);
  const straight = s.base - crossOffset;

  // Wobble only where the visitor can see it; elsewhere the seam continues straight.
  const from = Math.max(0, -alongOffset - 40);
  const to = Math.min(extent, -alongOffset + viewAlong + 40);

  const pts: string[] = [pt(0, straight)];
  if (to > from) {
    for (let i = 0; i <= steps; i++) {
      const layerAlong = from + ((to - from) * i) / steps;
      pts.push(pt(layerAlong, seamAt(layerAlong)));
    }
  }
  pts.push(pt(extent, straight), pt(extent, cross), pt(0, cross));
  return `polygon(${pts.join(", ")})`;
}

/** Clamp a seam fraction so a sliver of each side always stays reachable. */
export function clampFraction(f: number): number {
  return Math.min(0.985, Math.max(0.015, f));
}
