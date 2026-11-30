/**
 * A Manhattan panorama, as seen across the East River at night, drawn once into two
 * textures with Canvas 2D (the scene shader adds haze, water, light and motion):
 *
 *   near  Lower Manhattan: One World Trade Center, 3 and 4 WTC, 7 WTC, Brookfield Place's
 *         pyramid tops, 200 West Street, 8 Spruce, the Woolworth Building, 70 Pine, and
 *         low blocks with rooftop water towers
 *   far   Midtown in the haze: Hudson Yards (with the Edge's wedge), the Empire State
 *         Building, One Vanderbilt, the Chrysler Building, 432 Park, 53W53, Central Park
 *         Tower, 111 West 57th, One57, 220 Central Park South
 *
 * Silhouettes are simplified and proportions approximate; the aim is a skyline people
 * recognise, kept quiet: dark bodies, sparse windows, few accents.
 *
 * Units: 1 unit ≈ 1 CSS px on a 1000 px tall viewport. Heights are measured up from the
 * waterline. Texture layout: alpha = silhouette coverage, rgb = light (a dim body tone per
 * building plus windows and crown lights). The panorama repeats horizontally.
 */

export const SKYLINE_WIDTH = 3000;
export const NEAR_HEIGHT = 470;
export const FAR_HEIGHT = 380;
const NEAR_TEX = 1; // texels per unit
const FAR_TEX = 0.8;

/** Where the shader centres the first view (units, panorama x). */
export const NEAR_FOCUS = 560; // One World Trade Center
export const FAR_FOCUS = 1448; // Empire State Building

export interface Skyline {
  near: HTMLCanvasElement;
  far: HTMLCanvasElement;
  /** Up to 8 aviation beacons: x, height, layer (0 near, 1 far), flattened. */
  beacons: Float32Array;
  /** The Empire State Building's floodlit crown in far units: x0, x1, h0, h1. */
  crown: [number, number, number, number];
}

type Pt = [number, number]; // [x, height]

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Shape helpers: polygons in (x, height) units ──────────────────────────────────────
const box = (x: number, w: number, h0: number, h1: number): Pt[] => [
  [x, h0],
  [x + w, h0],
  [x + w, h1],
  [x, h1],
];
const taper = (cx: number, w0: number, w1: number, h0: number, h1: number): Pt[] => [
  [cx - w0 / 2, h0],
  [cx + w0 / 2, h0],
  [cx + w1 / 2, h1],
  [cx - w1 / 2, h1],
];
const peak = (cx: number, w: number, h0: number, h1: number): Pt[] => [
  [cx - w / 2, h0],
  [cx + w / 2, h0],
  [cx, h1],
];
/** A half-ellipse dome sitting at h0 and reaching h1 (Chrysler's arches, One57's roof). */
const arch = (cx: number, w: number, h0: number, h1: number): Pt[] => {
  const pts: Pt[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI - (i / 16) * Math.PI; // left to right
    pts.push([cx + (Math.cos(a) * w) / 2, h0 + Math.sin(a) * (h1 - h0)]);
  }
  return pts;
};

interface WindowStyle {
  cellW: number;
  cellH: number;
  winW: number;
  winH: number;
  /** Share of floors with any light on, and how many windows a lit floor has. */
  floors: number;
  density: number;
  cool?: number; // share of cool fluorescent light
  glow?: number; // 0..1 overall intensity
}

class Painter {
  constructor(
    readonly ctx: CanvasRenderingContext2D,
    readonly H: number,
    readonly rnd: () => number,
  ) {}

  path(parts: Pt[][]): Path2D {
    const p = new Path2D();
    for (const poly of parts) {
      poly.forEach(([x, h], i) => (i ? p.lineTo(x, this.H - h) : p.moveTo(x, this.H - h)));
      p.closePath();
    }
    return p;
  }

  /** Fill a building: body tone, then windows clipped to its outline. */
  building(parts: Pt[][], win: WindowStyle | null, tone = 0.5): Path2D {
    const { ctx } = this;
    const p = this.path(parts);
    const v = Math.round(6 + tone * 9);
    ctx.fillStyle = `rgb(${v},${v},${v + 7})`;
    ctx.fill(p);
    if (win) {
      const xs = parts.flat().map((q) => q[0]);
      const hs = parts.flat().map((q) => q[1]);
      ctx.save();
      ctx.clip(p);
      this.windows(Math.min(...xs), Math.max(...xs), 4, Math.max(...hs), win);
      ctx.restore();
    }
    return p;
  }

  windows(x0: number, x1: number, h0: number, h1: number, s: WindowStyle) {
    const { ctx, rnd } = this;
    const glow = s.glow ?? 1;
    for (let h = h0; h < h1 - s.cellH; h += s.cellH) {
      if (rnd() > s.floors) continue;
      const d = s.density * (0.4 + rnd() * 1.2);
      for (let x = x0 + (s.cellW - s.winW) / 2; x < x1 - s.winW; x += s.cellW) {
        if (rnd() > d) continue;
        const k = (0.35 + 0.65 * rnd()) * glow;
        const cool = rnd() < (s.cool ?? 0.2);
        const [r, g, b] = cool ? [180, 212, 255] : [255, 190, 120];
        ctx.fillStyle = `rgb(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)})`;
        ctx.fillRect(x, this.H - h - s.winH, s.winW, s.winH);
      }
    }
  }

  /** Emissive wash over a region (floodlit crowns), clipped to a path. */
  wash(clip: Path2D, x0: number, x1: number, h0: number, h1: number, rgb: [number, number, number], a: number) {
    const { ctx } = this;
    ctx.save();
    ctx.clip(clip);
    const g = ctx.createLinearGradient(0, this.H - h0, 0, this.H - h1);
    g.addColorStop(0, `rgba(${rgb.join(",")},${a})`);
    g.addColorStop(1, `rgba(${rgb.join(",")},${a * 0.35})`);
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = g;
    ctx.fillRect(x0, this.H - h1, x1 - x0, h1 - h0);
    ctx.restore();
  }

  waterTower(cx: number, h: number) {
    const { ctx } = this;
    ctx.fillStyle = "rgb(9,9,15)";
    const y = this.H - h;
    ctx.fillRect(cx - 3, y - 4, 1, 4);
    ctx.fillRect(cx + 2, y - 4, 1, 4);
    ctx.fillRect(cx - 3.5, y - 10, 7, 6);
    ctx.beginPath();
    ctx.moveTo(cx - 3.8, y - 10);
    ctx.lineTo(cx, y - 13);
    ctx.lineTo(cx + 3.8, y - 10);
    ctx.fill();
  }

  /** Low and mid-rise blocks between landmarks; sparse, with gaps and water towers. */
  fillers(x0: number, x1: number, hMin: number, hMax: number, opts: { towers?: boolean; gap?: number } = {}) {
    const { rnd } = this;
    let x = x0;
    while (x < x1) {
      const w = 22 + rnd() * 46;
      if (rnd() < (opts.gap ?? 0.12)) {
        x += w * 0.6;
        continue;
      }
      const h = hMin + Math.pow(rnd(), 1.8) * (hMax - hMin);
      const parts = [box(x, Math.min(w, x1 - x), 0, h)];
      if (rnd() < 0.3 && h > 60) parts.push(box(x + w * 0.2, w * 0.6, h, h + 6 + rnd() * 10)); // setback
      this.building(parts, { cellW: 4, cellH: 5, winW: 1.6, winH: 2, floors: 0.4, density: 0.14, glow: 0.7 }, rnd());
      if (opts.towers && h < 150 && rnd() < 0.35) this.waterTower(x + w * (0.25 + rnd() * 0.5), h);
      x += w + rnd() * 3;
    }
  }
}

function canvas(widthUnits: number, heightUnits: number, tex: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(widthUnits * tex);
  c.height = Math.round(heightUnits * tex);
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("2d context unavailable");
  ctx.setTransform(tex, 0, 0, tex, 0, 0);
  return { c, ctx };
}

const office: WindowStyle = { cellW: 3.6, cellH: 4.4, winW: 1.8, winH: 2.2, floors: 0.45, density: 0.16 };
const glass: WindowStyle = { cellW: 3, cellH: 4, winW: 2.2, winH: 2.4, floors: 0.35, density: 0.12, cool: 0.7, glow: 0.8 };
const stone: WindowStyle = { cellW: 4.2, cellH: 5, winW: 1.6, winH: 2.4, floors: 0.5, density: 0.18, cool: 0.05 };

function drawNear(): { c: HTMLCanvasElement; beacons: number[][] } {
  const { c, ctx } = canvas(SKYLINE_WIDTH, NEAR_HEIGHT, NEAR_TEX);
  const p = new Painter(ctx, NEAR_HEIGHT, mulberry32(1903));
  const beacons: number[][] = [];

  p.fillers(0, 320, 20, 120, { towers: true, gap: 0.2 });

  // Brookfield Place: towers with pyramid tops.
  p.building([box(322, 46, 0, 160), peak(345, 46, 160, 182)], office, 0.4);
  // 200 West Street.
  p.building([box(372, 62, 0, 192)], glass, 0.6);
  // 3 WTC (behind 1 WTC on the left).
  p.building([box(438, 52, 0, 286), box(446, 36, 286, 292)], glass, 0.3);
  beacons.push([464, 293, 0]);
  // One World Trade Center: podium, tapering prism, parapet, spire with lit rings.
  const owtc = p.building([box(518, 84, 0, 58), taper(560, 78, 44, 58, 345), box(537, 46, 345, 351)], glass, 0.7);
  p.wash(owtc, 518, 602, 300, 351, [150, 190, 235], 0.16);
  ctx.fillStyle = "rgb(200,214,235)";
  ctx.fillRect(558.6, NEAR_HEIGHT - 438, 2.8, 87);
  for (const h of [362, 384, 406]) ctx.fillRect(556.5, NEAR_HEIGHT - h, 7, 1.2);
  beacons.push([560, 440, 0]);
  // 4 WTC and 7 WTC.
  p.building([box(608, 54, 0, 252)], glass, 0.5);
  p.building([box(668, 48, 0, 206)], glass, 0.45);
  // 8 Spruce Street (Gehry): slender, a rippled crest.
  p.building([box(724, 36, 0, 258), box(728, 28, 258, 266)], office, 0.6);
  // Woolworth Building: base, tower, copper pyramid, lantern; warm floodlit top.
  const wool = p.building([box(768, 60, 0, 148), box(783, 30, 148, 204), peak(798, 30, 204, 232), box(796.5, 3, 232, 244)], stone, 0.7);
  p.wash(wool, 768, 828, 150, 244, [255, 196, 130], 0.22);
  // 70 Pine: Art Deco setbacks and spire.
  p.building([box(834, 42, 0, 188), box(840, 30, 188, 222), box(846, 18, 222, 242), peak(855, 10, 242, 270)], stone, 0.5);

  p.fillers(882, 1100, 60, 175, { towers: false, gap: 0.08 });
  p.fillers(1100, 3000, 18, 125, { towers: true, gap: 0.22 });
  return { c, beacons };
}

function drawFar(): { c: HTMLCanvasElement; beacons: number[][]; crown: Skyline["crown"] } {
  const { c, ctx } = canvas(SKYLINE_WIDTH, FAR_HEIGHT, FAR_TEX);
  const p = new Painter(ctx, FAR_HEIGHT, mulberry32(1931));
  const beacons: number[][] = [];
  const far = (s: WindowStyle): WindowStyle => ({ ...s, glow: (s.glow ?? 1) * 0.7, density: s.density * 0.8 });

  p.fillers(0, 990, 30, 150, { gap: 0.3 });

  // Hudson Yards: 30 HY with a slanted roof and the Edge's wedge, 35 HY, 15 HY.
  p.building([[[1000, 0], [1050, 0], [1050, 272], [1000, 300]], [[1050, 262], [1068, 268], [1050, 274]]], far(glass), 0.5);
  beacons.push([1004, 300, 1]);
  p.building([box(1058, 36, 0, 246), box(1064, 24, 246, 254)], far(glass), 0.4);
  p.building([box(1100, 32, 0, 232)], far(office), 0.4);

  p.fillers(1136, 1396, 50, 150, { gap: 0.15 });

  // Empire State Building: base, shaft, setbacks, crown, mooring mast, antenna.
  p.building(
    [box(1400, 96, 0, 54), box(1408, 80, 54, 70), box(1419, 58, 70, 240), box(1425, 46, 240, 252), box(1431, 34, 252, 262), box(1436, 24, 262, 282), taper(1448, 10, 5, 282, 312), box(1447, 2, 312, 335)],
    far(stone),
    0.6,
  );
  beacons.push([1448, 335, 1]);
  const crown: Skyline["crown"] = [1419, 1477, 238, 314];

  p.fillers(1500, 1556, 70, 140);
  // One Vanderbilt: tapering glass with a notched crown.
  p.building([taper(1584, 52, 32, 0, 296), peak(1576, 10, 296, 312), peak(1592, 10, 296, 306)], far(glass), 0.5);
  // Chrysler Building: shaft, setbacks, five arches, needle; lit chevrons.
  const chrysler = p.building(
    [box(1616, 52, 0, 80), box(1623, 38, 80, 210), box(1625, 34, 210, 222), arch(1642, 30, 222, 236), arch(1642, 24, 236, 247), arch(1642, 18, 247, 256), arch(1642, 12, 256, 264), arch(1642, 6, 264, 270), box(1641.3, 1.4, 270, 304)],
    far(office),
    0.7,
  );
  ctx.save();
  ctx.clip(chrysler);
  ctx.fillStyle = "rgb(255,236,205)";
  for (const [w, h0] of [[30, 222], [24, 236], [18, 247], [12, 256]] as const) {
    for (let i = 0; i < w / 4; i++) {
      const x = 1642 - w / 2 + 2 + i * 4;
      ctx.beginPath();
      ctx.moveTo(x - 1, FAR_HEIGHT - h0 - 2);
      ctx.lineTo(x + 1, FAR_HEIGHT - h0 - 2);
      ctx.lineTo(x, FAR_HEIGHT - h0 - 6);
      ctx.fill();
    }
  }
  ctx.restore();

  p.fillers(1672, 1816, 80, 170, { gap: 0.1 });
  // 432 Park Avenue: a plain slender grid.
  p.building([box(1820, 22, 0, 330)], { cellW: 4.4, cellH: 4.4, winW: 3, winH: 3, floors: 0.4, density: 0.16, glow: 0.55 }, 0.5);
  beacons.push([1831, 331, 1]);
  // 53W53: a tapering spike.
  p.building([[[1858, 0], [1892, 0], [1880, 250], [1876, 286], [1870, 250]]], far(glass), 0.4);
  // Central Park Tower.
  p.building([box(1912, 32, 0, 348)], far(glass), 0.45);
  beacons.push([1928, 349, 1]);
  // 111 West 57th: the slenderest, with a feathered top.
  p.building([box(1956, 14, 0, 318), box(1957.5, 11, 318, 330), box(1959.5, 7, 330, 340), box(1961.5, 3, 340, 346)], far(stone), 0.6);
  // One57: a curved roof.
  p.building([box(1984, 36, 0, 262), arch(2002, 36, 262, 290)], far(glass), 0.4);
  // 220 Central Park South.
  p.building([box(2030, 26, 0, 282), box(2034, 18, 282, 292)], far(stone), 0.5);

  p.fillers(2064, 3000, 30, 160, { gap: 0.25 });
  return { c, beacons, crown };
}

export function buildSkyline(): Skyline {
  const near = drawNear();
  const far = drawFar();
  const beacons = new Float32Array(8 * 3);
  [...near.beacons, ...far.beacons].slice(0, 8).forEach((b, i) => beacons.set(b, i * 3));
  return { near: near.c, far: far.c, beacons, crown: far.crown };
}

export const SKYLINE_TEX = { near: NEAR_TEX, far: FAR_TEX };
