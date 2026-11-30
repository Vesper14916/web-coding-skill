/**
 * The night side's world: Manhattan across the East River, seen through a rain-streaked
 * window. Drawn on a fixed canvas inside the night layer, behind the night text, so the
 * layer's clip-path cuts it along the seam together with the text.
 *
 *   skyline.ts paints the panorama once (Lower Manhattan near, Midtown far) into textures
 *   this shader adds the sky glow, haze on Midtown, the Empire State's slowly changing
 *   floodlit crown, blinking aviation beacons, the river's rippling reflections, rain,
 *   a little out-of-focus light, and drops on the glass that refract the city
 *
 * Scrolling pans the city (near faster than far), like walking north along the river. The
 * skyline is kept low and dark so the text in front stays the subject.
 */

import { createFullscreenPass } from "./gl";
import { buildSkyline, FAR_FOCUS, FAR_HEIGHT, NEAR_FOCUS, NEAR_HEIGHT, SKYLINE_WIDTH } from "./skyline";

const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2  uRes;      // canvas size in CSS px
uniform float uDpr;      // canvas px per CSS px
uniform float uTime;     // seconds (frozen when motion is reduced)
uniform float uScroll;   // page scroll in px
uniform vec2  uParallax; // smoothed pointer, -0.5..0.5
uniform float uQuality;  // 1 full; < 0.5 drops glass drops, water ripples and bokeh
uniform sampler2D uNear; // Lower Manhattan: rgb light, a coverage
uniform sampler2D uFar;  // Midtown
uniform vec4  uCrown;    // Empire State crown in far units: x0, x1, h0, h1
uniform vec3  uBeacons[8]; // x, height, layer (0 near, 1 far)

const float SW = ${SKYLINE_WIDTH.toFixed(1)};
const float NEAR_H = ${NEAR_HEIGHT.toFixed(1)};
const float FAR_H = ${FAR_HEIGHT.toFixed(1)};
const float NEAR_FOCUS = ${NEAR_FOCUS.toFixed(1)};
const float FAR_FOCUS = ${FAR_FOCUS.toFixed(1)};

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

// One skyline layer at panorama x (units) and height above the waterline (units).
vec4 layerAt(sampler2D tex, float x, float h, float texH, float bias) {
  if (h < 0.0 || h > texH) return vec4(0.0);
  return texture(tex, vec2(x / SW, 1.0 - h / texH), bias);
}

// Night sky over a lit city: dark at the top, sodium and magenta glow toward the river,
// a few low clouds catching the light.
vec3 sky(vec2 p, float yW) {
  float y = p.y / yW; // 0 top … 1 waterline
  vec3 col = mix(SKY_TOP, SKY_LOW, smoothstep(0.0, 1.0, y));
  float glow = exp(-pow((1.0 - y) / 0.38, 2.0));
  float side = smoothstep(-0.3, 1.3, p.x / uRes.x + 0.1 * sin(uTime * 0.03));
  col += mix(HAZE_MAG, HAZE_AMB, side) * glow * 0.26;
  float cloud = noise(vec2(p.x * 0.0022 + uTime * 0.006, p.y * 0.006)) * noise(vec2(p.x * 0.006 - uTime * 0.004, p.y * 0.014));
  col += vec3(0.11, 0.06, 0.10) * smoothstep(0.25, 0.7, cloud) * smoothstep(0.15, 0.75, y) * 0.5;
  return col;
}

vec3 crownColor(float t) {
  // The Empire State's floodlights change colour slowly.
  float k = fract(t / 36.0) * 3.0;
  vec3 a = k < 1.0 ? MAG : (k < 2.0 ? CYAN : AMBER);
  vec3 b = k < 1.0 ? CYAN : (k < 2.0 ? AMBER : MAG);
  return mix(a, b, smoothstep(0.85, 1.0, fract(k)));
}

// Skyline above the waterline: far layer in haze, then near layer, then beacons.
vec3 skyline(vec2 frag, float scale, float yW, float panN, float panF, vec3 bg) {
  float h = (yW - frag.y) / scale;
  float xN = frag.x / scale + panN;
  float xF = frag.x / scale + panF;
  vec3 col = bg;

  vec4 f = layerAt(uFar, xF, h, FAR_H, 0.0);
  vec3 farLight = f.rgb;
  float fx = mod(xF, SW);
  if (fx > uCrown.x && fx < uCrown.y && h > uCrown.z && h < uCrown.w) {
    float up = (h - uCrown.z) / (uCrown.w - uCrown.z);
    farLight += crownColor(uTime) * f.a * (0.5 - 0.3 * up);
  }
  vec3 haze = mix(HAZE_MAG, HAZE_AMB, 0.5) * 0.16 + SKY_LOW;
  vec3 farCol = mix(farLight + vec3(0.02, 0.02, 0.04) * f.a, haze * f.a, 0.42 * (1.0 - 0.4 * h / FAR_H));
  col = col * (1.0 - f.a) + farCol;

  vec4 n = layerAt(uNear, xN, h, NEAR_H, 0.0);
  // Street light from below on the lower floors.
  vec3 under = vec3(0.10, 0.06, 0.05) * exp(-h / 40.0) * n.a;
  col = col * (1.0 - n.a) + n.rgb + under;

  // Aviation beacons: small red points on the tallest spires, blinking out of step.
  for (int i = 0; i < 8; i++) {
    vec3 b = uBeacons[i];
    if (b.y <= 0.0) continue;
    float x = b.z < 0.5 ? xN : xF;
    float dx = mod(x - b.x + SW * 0.5, SW) - SW * 0.5;
    float d = length(vec2(dx, h - b.y - 1.5)) * scale;
    float on = step(fract(uTime * 0.45 + float(i) * 0.37), 0.3);
    float k = b.z < 0.5 ? 1.0 : 0.7;
    col += vec3(1.0, 0.14, 0.08) * (exp(-d * d / 3.0) * 1.2 + exp(-d / 7.0) * 0.12) * on * k;
  }
  return col;
}

vec3 city(vec2 frag) {
  // Fit by height on wide screens, by width on narrow ones (phones see the whole skyline).
  float scale = min(uRes.y / 1000.0, uRes.x / 760.0);
  float yW = uRes.y * 0.88;
  float vpU = uRes.x / scale;
  vec2 par = uParallax * vec2(14.0, 0.0);
  float panN = NEAR_FOCUS - 0.5 * vpU + uScroll * 0.16 / scale + par.x;
  float panF = FAR_FOCUS - 0.84 * vpU + uScroll * 0.07 / scale + par.x * 0.4;

  if (frag.y <= yW) return skyline(frag, scale, yW, panN, panF, sky(frag, yW));

  // The East River: the skyline mirrored, stretched, broken by ripples.
  float d = frag.y - yW;
  float rip = uQuality >= 0.5
    ? sin(frag.y * 0.55 - uTime * 1.8 + noise(vec2(frag.x * 0.03, frag.y * 0.15 - uTime * 0.4)) * 5.0) * (1.0 + d * 0.06)
    : 0.0;
  vec2 m = vec2(frag.x + rip * 1.4, yW - d * 1.25);
  vec3 refl = skyline(m, scale, yW, panN, panF, sky(m, yW));
  // Reflected lights break into horizontal dashes.
  float dash = smoothstep(0.35, 0.75, noise(vec2(frag.x * 0.06 + rip * 0.2, frag.y * 0.5 - uTime * 0.6)));
  vec3 water = vec3(0.006, 0.008, 0.016) + sky(vec2(frag.x, yW - d * 2.0), yW) * 0.3;
  return water + refl * (0.3 + 0.7 * dash) * exp(-d / (uRes.y * 0.3));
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
      acc += tint * disc * (layer == 0 ? 0.05 : 0.035);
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
  col += vec3(0.62, 0.78, 1.0) * r * 0.12;
  if (uQuality >= 0.5) col += bokeh(frag);

  // Keep the top calm for the text: the sky darkens toward the masthead.
  float y = frag.y / uRes.y;
  col *= mix(0.7, 0.95, smoothstep(0.0, 0.55, y));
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

const NAMES = ["uRes", "uDpr", "uTime", "uScroll", "uParallax", "uQuality", "uCrown", "uBeacons"] as const;

/** Returns null when WebGL2 is unavailable; the night layer keeps its CSS gradient. */
export function createSceneRenderer(canvas: HTMLCanvasElement): SceneRenderer | null {
  let sky;
  try {
    sky = buildSkyline();
  } catch {
    return null;
  }
  const pass = createFullscreenPass(canvas, FRAG, NAMES, {
    alpha: false,
    textures: [
      { name: "uNear", source: sky.near },
      { name: "uFar", source: sky.far },
    ],
  });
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
        uCrown: sky.crown,
        uBeacons: sky.beacons,
      });
    },
  };
}
