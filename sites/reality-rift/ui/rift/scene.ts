/**
 * The night side's world: a city seen through a rain-streaked window. Drawn on a fixed
 * canvas inside the night layer, behind the night text, so the layer's clip-path cuts it
 * along the seam together with the text. Everything is procedural (no image assets):
 *
 *   sky with sodium and magenta haze, two slow searchlights
 *   three skyline layers (far → near) with lit windows, setbacks, antennas, neon signs,
 *   drifting fog between them, parallax on time, scroll and pointer
 *   falling rain, out-of-focus neon bokeh, and drops on the glass that refract the city
 *
 * Scrolling the page pans the city sideways, like a view from a moving train.
 */

import { createFullscreenPass } from "./gl";

const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2  uRes;      // canvas size in CSS px
uniform float uDpr;      // canvas px per CSS px
uniform float uTime;     // seconds (frozen when motion is reduced)
uniform float uScroll;   // page scroll in px
uniform vec2  uParallax; // smoothed pointer, -0.5..0.5
uniform float uQuality;  // 1 full; < 0.5 drops glass drops, fog noise and bokeh

const vec3 SKY_TOP  = vec3(0.008, 0.010, 0.024);
const vec3 SKY_LOW  = vec3(0.040, 0.036, 0.080);
const vec3 HAZE_AMB = vec3(0.60, 0.26, 0.10);
const vec3 HAZE_MAG = vec3(0.42, 0.07, 0.30);
const vec3 CYAN  = vec3(0.22, 0.90, 1.00);
const vec3 MAG   = vec3(1.00, 0.25, 0.69);
const vec3 AMBER = vec3(1.00, 0.68, 0.26);

float hash(float n) { return fract(sin(n * 127.1 + 0.3) * 43758.5453); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
             mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Anti-aliased box from a to b on one axis, with an edge width of w.
float band(float x, float a, float b, float w) {
  return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x));
}

struct Layer { float cellW; float minH; float maxH; float seed; float winW; float winH; float density; float bright; vec3 body; float neonOdds; };

// One skyline layer. Returns coverage in .a and the lit colour (windows, signs) in .rgb.
vec4 skyline(vec2 p, Layer L, float hz, float aa) {
  float id = floor(p.x / L.cellW);
  float lpx = p.x - id * L.cellW;
  float h = hash(id * 1.37 + L.seed);
  float lot = step(0.16, hash(id * 2.11 + L.seed + 5.0)); // some lots stay low
  float height = mix(L.minH, L.maxH, h * h) * (0.3 + 0.7 * lot);
  float top = hz - height;
  float m0 = L.cellW * (0.04 + 0.14 * hash(id + L.seed + 9.0));
  float m1 = L.cellW * (0.96 - 0.14 * hash(id + L.seed + 11.0));

  float crownH = height * 0.14 * step(0.55, hash(id + L.seed + 13.0));
  float body = band(lpx, m0, m1, aa) * smoothstep(top + crownH - aa, top + crownH + aa, p.y);
  float crown = band(lpx, mix(m0, m1, 0.28), mix(m0, m1, 0.72), aa) * smoothstep(top - aa, top + aa, p.y);
  float mast = step(0.72, hash(id + L.seed + 17.0)) * band(lpx, (m0 + m1) * 0.5 - 0.7, (m0 + m1) * 0.5 + 0.7, aa)
             * smoothstep(top - height * 0.2, top - height * 0.2 + aa, p.y);
  float cov = max(max(body, crown), mast);

  // Windows on a grid, starting one floor below the roof.
  vec2 g = vec2((lpx - m0) / L.winW, (p.y - top - crownH) / L.winH);
  vec2 gi = floor(g), gf = fract(g);
  float pane = band(gf.x, 0.25, 0.75, aa / L.winW) * band(gf.y, 0.3, 0.78, aa / L.winH)
             * step(1.0, gi.y) * step(0.0, gi.x) * step(lpx, m1 - L.winW * 0.25);
  float wh = hash2(gi + id * 17.0 + L.seed);
  float lit = step(1.0 - L.density, wh);
  // A few windows switch on and off on a slow cycle.
  lit *= 1.0 - step(0.96, hash2(gi + id * 5.0)) * step(0.5, fract(uTime * 0.04 + wh * 7.0));
  vec3 winCol = mix(vec3(1.0, 0.72, 0.42), vec3(0.62, 0.84, 1.0), step(0.7, hash2(gi + 3.1 + id)));
  vec3 light = winCol * pane * lit * body * L.bright * (0.55 + 0.45 * wh);

  // Neon sign: a vertical tube box hung near the roof, with glyph-like segments.
  float hs = hash(id * 5.3 + L.seed);
  if (hs > 1.0 - L.neonOdds && height > 70.0) {
    float cx = mix(m0, m1, 0.25 + 0.5 * hash(id + L.seed + 21.0));
    float w = 6.0 + 7.0 * hash(id + L.seed + 23.0);
    float y0 = top + crownH + 16.0 + 26.0 * hash(id + L.seed + 25.0);
    float len = min(40.0 + 120.0 * hash(id + L.seed + 27.0), height * 0.6);
    vec2 q = vec2(lpx - cx, p.y - (y0 + len * 0.5));
    vec2 dq = abs(q) - vec2(w * 0.5, len * 0.5);
    float dist = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0);
    // Outline tube plus glyph strokes: short bars at irregular heights, like stacked letters.
    float outline = smoothstep(1.3, 0.2, abs(dist));
    float row = floor((p.y - y0) / (w * 1.6));
    float rowY = fract((p.y - y0) / (w * 1.6));
    float gh = hash2(vec2(row, id));
    float stroke = band(rowY, 0.42, 0.58, 0.08) * band(q.x, -w * 0.5 + 2.0, mix(-w * 0.5 + 2.0, w * 0.5 - 2.0, 0.4 + 0.6 * gh), 0.6)
                 + band(q.x, -0.6, 0.6, 0.5) * step(0.55, gh);
    float tube = max(outline * 0.75, stroke * step(dist, 0.0));
    float glow = exp(-max(dist, 0.0) / 14.0) * 0.55 + exp(-max(dist, 0.0) / 40.0) * 0.25;
    vec3 c = hs > 1.0 - L.neonOdds * 0.45 ? MAG : (hs > 1.0 - L.neonOdds * 0.85 ? CYAN : AMBER);
    float blink = 1.0 - step(0.975, hash(floor(uTime * 9.0) + id)) * step(0.55, hash(id + 31.0));
    vec3 hot = mix(c, vec3(1.0), 0.35);
    light += (hot * tube * 1.4 + c * glow * 0.45) * blink;
  }
  return vec4(light, cov);
}

vec3 sky(vec2 p) {
  float y = p.y / uRes.y;
  vec3 col = mix(SKY_TOP, SKY_LOW, smoothstep(0.0, 1.0, y));
  float hazeBand = exp(-pow((y - 0.95) / 0.32, 2.0));
  float side = smoothstep(-0.2, 1.2, p.x / uRes.x + 0.15 * sin(uTime * 0.04));
  col += mix(HAZE_MAG, HAZE_AMB, side) * hazeBand * 0.32;
  // Two searchlights sweeping slowly from below the skyline.
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    vec2 o = vec2(uRes.x * (0.28 + 0.46 * fi), uRes.y * 1.05);
    float ang = sin(uTime * (0.09 + 0.04 * fi) + fi * 2.3) * 0.38 + (fi - 0.5) * 0.2;
    vec2 dir = vec2(sin(ang), -cos(ang));
    vec2 v = p - o;
    float along = dot(v, dir);
    float dist = abs(v.x * dir.y - v.y * dir.x);
    float width = 10.0 + along * 0.07;
    float beam = exp(-dist * dist / (width * width)) * step(0.0, along) * exp(-along / (uRes.y * 0.9));
    col += vec3(0.55, 0.7, 1.0) * beam * 0.05;
  }
  return col;
}

vec3 city(vec2 frag) {
  float aa = 0.9 / uDpr;
  float hz = uRes.y + 6.0;
  float pan = uTime * 1.0 + uScroll * 0.12;
  vec2 par = uParallax * vec2(28.0, 10.0);
  vec3 col = sky(frag);

  // depth: 0 far … 1 near
  Layer far  = Layer(44.0,  uRes.y * 0.10, uRes.y * 0.52, 3.0,  3.0, 5.0,  0.30, 0.34, vec3(0.055, 0.058, 0.115), 0.0);
  Layer mid  = Layer(76.0,  uRes.y * 0.07, uRes.y * 0.40, 41.0, 5.0, 8.0,  0.26, 0.62, vec3(0.024, 0.026, 0.058), 0.22);
  Layer near = Layer(128.0, uRes.y * 0.04, uRes.y * 0.30, 77.0, 7.0, 11.0, 0.16, 0.85, vec3(0.007, 0.008, 0.018), 0.30);

  vec2 pf = vec2(frag.x + pan * 0.25 + par.x * 0.2, frag.y + par.y * 0.2);
  vec4 f = skyline(pf, far, hz, aa);
  col = mix(col, far.body + f.rgb, f.a);

  // Fog between far and mid, lit from below by the haze.
  float fogY = smoothstep(uRes.y * 0.45, uRes.y, frag.y);
  float fogN = uQuality >= 0.5 ? noise(vec2(frag.x * 0.004 + uTime * 0.02, frag.y * 0.012)) : 0.5;
  col = mix(col, vec3(0.10, 0.07, 0.12), fogY * (0.25 + 0.35 * fogN));

  vec2 pm = vec2(frag.x + pan * 0.55 + par.x * 0.5, frag.y + par.y * 0.5);
  vec4 m = skyline(pm, mid, hz, aa);
  col = mix(col, mid.body, m.a) + m.rgb;

  col = mix(col, vec3(0.06, 0.035, 0.07), fogY * 0.22);

  vec2 pn = vec2(frag.x + pan * 1.0 + par.x, frag.y + par.y);
  vec4 n = skyline(pn, near, hz, aa);
  col = mix(col, near.body, n.a) + n.rgb;
  return col;
}

// Falling rain in hashed columns, two depths; scroll moves it a little (parallax).
float rainLayer(vec2 p, float colW, float density, float speedBase, float period, float seed) {
  float col = floor(p.x / colW);
  float h = hash2(vec2(col, seed));
  if (h > density) return 0.0;
  float speed = speedBase * (0.7 + 0.6 * hash2(vec2(col, seed + 1.0)));
  float y = p.y + uScroll * 0.35 + uTime * speed + h * 977.0;
  float len = period * (0.12 + 0.18 * hash2(vec2(col, seed + 2.0)));
  float seg = mod(y, period);
  float streak = smoothstep(len, 0.0, seg) * smoothstep(0.0, 3.0, seg);
  float x = abs(fract(p.x / colW) - 0.5) * colW;
  return streak * smoothstep(1.0, 0.0, x);
}

// Out-of-focus neon in front of the city.
vec3 bokeh(vec2 p) {
  vec3 acc = vec3(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float cell = layer == 0 ? 190.0 : 280.0;
    vec2 q = p + vec2(uTime * (5.0 + float(layer) * 4.0) + uScroll * 0.3, -uScroll * (0.1 + 0.08 * float(layer)));
    vec2 id = floor(q / cell);
    vec2 f = fract(q / cell) - 0.5;
    float h = hash2(id + float(layer) * 17.0);
    if (h > 0.64) {
      vec2 c = vec2(hash2(id + 1.3), hash2(id + 2.7)) - 0.5;
      float r = 0.06 + 0.09 * hash2(id + 5.1);
      float d = length(f - c * 0.6);
      // A lens disc: brighter rim, softer centre.
      float disc = smoothstep(r, r * 0.8, d) * (0.55 + 0.45 * smoothstep(r * 0.4, r, d));
      disc *= 0.6 + 0.4 * sin(uTime * 0.7 + h * 30.0);
      vec3 tint = h > 0.88 ? MAG : (h > 0.76 ? CYAN : AMBER);
      acc += tint * disc * (layer == 0 ? 0.09 : 0.06);
    }
  }
  return acc;
}

// Drops on the glass: returns the refraction offset in .xy and the drop mask in .z,
// highlight in .w. Static beads plus a few that run down the pane.
vec4 drops(vec2 p) {
  vec4 best = vec4(0.0);
  // Beads.
  for (int k = 0; k < 2; k++) {
    float cell = k == 0 ? 34.0 : 58.0;
    vec2 id = floor(p / cell);
    vec2 c = (id + 0.2 + 0.6 * vec2(hash2(id + float(k) * 7.0), hash2(id + float(k) * 7.0 + 3.0))) * cell;
    float h = hash2(id + 11.0 + float(k));
    if (h < 0.45) continue;
    float r = (k == 0 ? 1.8 : 3.2) + (k == 0 ? 2.6 : 5.0) * h * h;
    // Beads come and go slowly.
    float life = sin(uTime * 0.15 + h * 40.0) * 0.5 + 0.5;
    r *= smoothstep(0.1, 0.6, life);
    vec2 v = p - c;
    float d = length(v);
    if (r > 0.5 && d < r) {
      vec2 nrm = v / r;
      float m = smoothstep(r, r - 1.0, d);
      best = vec4(-nrm * r * 2.4, m, smoothstep(0.6, 0.0, length(nrm + vec2(0.35, 0.45))));
    }
  }
  // Runners: one per wide column, sliding down with a short trail.
  float colW = 90.0;
  float cid = floor(p.x / colW);
  float h = hash(cid * 3.1 + 5.0);
  if (h > 0.55) {
    float speed = 30.0 + 60.0 * hash(cid + 8.0);
    float span = uRes.y + 300.0;
    float y = mod(uTime * speed + h * 900.0, span) - 150.0;
    float x = (cid + 0.3 + 0.4 * hash(cid + 2.0)) * colW + sin(y * 0.03 + h * 9.0) * 3.0;
    vec2 v = p - vec2(x, y);
    float r = 4.5;
    float d = length(v * vec2(1.0, 0.8));
    if (d < r) {
      best = vec4(-v / r * r * 2.6, smoothstep(r, r - 1.0, d), smoothstep(0.6, 0.0, length(v / r + vec2(0.35, 0.45))));
    } else if (p.y < y && p.y > y - 120.0 && abs(p.x - x) < 1.6) {
      float trail = (1.0 - (y - p.y) / 120.0) * 0.6;
      best = max(best, vec4(vec2(1.5, 0.0), trail * smoothstep(1.6, 0.4, abs(p.x - x)), 0.0));
    }
  }
  return best;
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr; // CSS px, y down

  vec4 dr = uQuality >= 0.5 ? drops(frag) : vec4(0.0);
  vec2 sp = frag + dr.xy * dr.z;
  vec3 col = city(sp);
  // A drop shows the city upside down and a little brighter; its lower edge catches light
  // and a small glint sits near the top. No grey wash: dark drops stay dark.
  col = mix(col, col * 1.6, dr.z);
  col += vec3(0.85, 0.92, 1.0) * pow(dr.w, 3.0) * dr.z * 0.55;

  float r = rainLayer(frag, 7.0, 0.30, 520.0, 260.0, 7.0) * 0.5
          + rainLayer(frag + vec2(3.5, 0.0), 13.0, 0.16, 820.0, 420.0, 31.0);
  col += vec3(0.62, 0.78, 1.0) * r * 0.16;
  if (uQuality >= 0.5) col += bokeh(frag);

  // Keep the top calm for the text: the sky darkens toward the masthead.
  float y = frag.y / uRes.y;
  col *= mix(0.6, 0.88, smoothstep(0.0, 0.55, y));
  outColor = vec4(col, 1.0);
}
`;

export interface SceneUniforms {
  width: number;
  height: number;
  dpr: number;
  time: number;
  scroll: number;
  parallax: [number, number];
  quality: number;
}

export interface SceneRenderer {
  render(u: SceneUniforms): void;
  resize(width: number, height: number, dpr: number): void;
  dispose(): void;
}

const NAMES = ["uRes", "uDpr", "uTime", "uScroll", "uParallax", "uQuality"] as const;

/** Returns null when WebGL2 is unavailable; the night layer keeps its CSS gradient. */
export function createSceneRenderer(canvas: HTMLCanvasElement): SceneRenderer | null {
  const pass = createFullscreenPass(canvas, FRAG, NAMES, { alpha: false });
  if (!pass) return null;
  return {
    resize: pass.resize,
    dispose: pass.dispose,
    render(u) {
      pass.draw({
        uRes: [u.width, u.height],
        uDpr: u.dpr,
        uTime: u.time,
        uScroll: u.scroll,
        uParallax: u.parallax,
        uQuality: u.quality,
      });
    },
  };
}
