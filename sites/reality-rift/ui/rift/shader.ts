/**
 * WebGL2 overlay for the rift: the luminous seam with chromatic fringes, a gravity lens
 * near the cursor, sparks, and film grain on the night side. Draws over the DOM with
 * premultiplied alpha and never receives pointer events; the DOM keeps all text. The city,
 * rain and bokeh behind the night text live in scene.ts.
 *
 * The seam formula mirrors core/rift/seam.ts (seamOffset); keep the constants in sync.
 */

import { createFullscreenPass } from "./gl";

const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;

uniform vec2  uRes;       // canvas size in CSS px
uniform float uDpr;
uniform float uTime;
uniform float uBase;      // seam base on the cross axis, CSS px
uniform float uVertical;  // 1 vertical seam, 0 horizontal
uniform float uAmp;
uniform float uPointerAlong;
uniform vec2  uPointer;   // CSS px, viewport
uniform float uPull;
uniform float uWell;
uniform float uEnergy;    // 0..1, rises while dragging
uniform float uReveal;    // 0..1 intro
uniform float uQuality;   // 1 full; < 0.5 drops grain; < 0.25 drops sparks

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float seamOffset(float along) {
  float w = 0.62 * sin(along * 0.0105 + uTime * 0.9) + 0.38 * sin(along * 0.0262 - uTime * 1.65);
  float d = along - uPointerAlong;
  float g = uPull * exp(-(d * d) / (2.0 * uWell * uWell));
  return uAmp * w + g;
}

// Sparks: embers that leave the seam toward the night side, more of them while dragging.
vec3 sparks(float along, float d) {
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float cell = k == 0 ? 46.0 : 73.0;
    float id = floor(along / cell);
    for (int j = -1; j <= 1; j++) {
      float cid = id + float(j);
      float h = hash(vec2(cid, float(k) * 13.0 + 3.0));
      float rate = 0.35 + 0.9 * h;
      float phase = fract(uTime * rate * (0.25 + 0.75 * uEnergy) + h * 7.0);
      float alive = step(0.55 - 0.45 * uEnergy, hash(vec2(cid, floor(uTime * rate + h * 7.0))));
      float sAlong = (cid + 0.5) * cell + (h - 0.5) * cell * 0.8 + sin(phase * 6.0 + h * 20.0) * 6.0;
      float sCross = phase * (60.0 + 140.0 * uEnergy) * (0.6 + 0.8 * h);
      vec2 dv = vec2(along - sAlong, d - sCross);
      float r = 1.1 + 1.4 * (1.0 - phase);
      float glow = exp(-dot(dv, dv) / (r * r)) * (1.0 - phase) * alive;
      vec3 tint = h > 0.5 ? vec3(1.0, 0.7, 0.35) : vec3(1.0, 0.35, 0.8);
      acc += tint * glow;
    }
  }
  return acc;
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr; // CSS px, y down
  float along = mix(frag.x, frag.y, uVertical);
  float crossPos = mix(frag.y, frag.x, uVertical);
  float seam = uBase + seamOffset(along);
  float d = crossPos - seam; // > 0: night side

  // Gravity lens: the seam glows hotter and splits wider where the cursor pulls it.
  vec2 toPointer = frag - uPointer;
  float lens = exp(-dot(toPointer, toPointer) / (2.0 * 140.0 * 140.0));
  float breathe = 0.86 + 0.14 * sin(uTime * 1.3) + 0.06 * sin(uTime * 7.1) * sin(uTime * 0.37);
  // Ignition: a bright pulse runs down the seam once when the page opens.
  float viewAlong = mix(uRes.x, uRes.y, uVertical);
  float ignite = exp(-pow((along - uReveal * viewAlong * 1.25) / 90.0, 2.0)) * (1.0 - uReveal) * 2.5;
  float heat = (0.75 + 0.45 * uEnergy + 0.9 * lens * clamp(abs(uPull) / 30.0, 0.0, 1.0)) * breathe + ignite;
  float ca = 2.0 + 5.0 * uEnergy + 7.0 * lens;

  float core = exp(-abs(d) / 0.9) * 1.2;
  float halo = exp(-abs(d) / (10.0 + 10.0 * uEnergy));
  vec3 fringe = vec3(
    exp(-abs(d - ca) / 4.0),
    exp(-abs(d) / 4.5),
    exp(-abs(d + ca) / 4.0)
  );
  vec3 seamCol = vec3(1.0, 0.97, 0.92) * core
               + vec3(1.0, 0.2, 0.62) * fringe.r * 0.9
               + vec3(0.2, 0.95, 1.0) * fringe.b * 0.9
               + vec3(1.0, 0.75, 0.45) * fringe.g * 0.35
               + vec3(0.45, 0.6, 1.0) * halo * 0.35;
  seamCol *= heat;
  float seamA = clamp(core + max(max(fringe.r, fringe.b), fringe.g) * 0.75 + halo * 0.25, 0.0, 1.0) * heat;

  vec3 col = seamCol;
  float a = seamA;

  vec3 sp = uQuality > 0.25 ? sparks(along, d) * step(0.0, d) : vec3(0.0);
  col += sp;
  a = max(a, clamp(max(max(sp.r, sp.g), sp.b), 0.0, 1.0));

  // Night side: film grain and a vignette over the scene (scene.ts draws the city).
  float night = smoothstep(0.0, 18.0, d);
  if (night > 0.0 && uQuality >= 0.5) {
    float grain = hash(frag + fract(uTime * 13.0) * 100.0) - 0.5;
    col += vec3(grain) * 0.05 * night;
    vec2 uv = frag / uRes - 0.5;
    float vig = smoothstep(0.35, 0.85, length(uv * vec2(1.0, 1.25)));
    a = max(a, vig * 0.35 * night);
  }

  // Paper side: a soft shadow where the page lifts at the tear, and warm light leaking
  // through it near the cursor.
  float paper = smoothstep(0.0, -2.0, d) * exp(d / 26.0);
  col = mix(col, vec3(0.16, 0.12, 0.08), paper * 0.12 * (1.0 - a));
  a = max(a, paper * 0.12);
  float leak = smoothstep(0.0, -1.0, d) * exp(d / 60.0) * lens * 0.35;
  col += vec3(1.0, 0.55, 0.25) * leak * 0.6;
  a = max(a, leak * 0.5);

  float fadeIn = smoothstep(0.0, 0.12, uReveal);
  outColor = vec4(col * fadeIn, a * fadeIn);
}
`;

export interface RiftUniforms {
  width: number;
  height: number;
  dpr: number;
  time: number;
  base: number;
  vertical: boolean;
  amp: number;
  pointerAlong: number;
  pointer: [number, number];
  pull: number;
  well: number;
  energy: number;
  reveal: number;
  quality: number;
}

export interface RiftRenderer {
  render(u: RiftUniforms): void;
  resize(width: number, height: number, dpr: number): void;
  dispose(): void;
}

const NAMES = [
  "uRes", "uDpr", "uTime", "uBase", "uVertical", "uAmp", "uPointerAlong", "uPointer",
  "uPull", "uWell", "uEnergy", "uReveal", "uQuality",
] as const;

/** Returns null when WebGL2 is unavailable or the shader fails; the caller falls back to CSS. */
export function createRiftRenderer(canvas: HTMLCanvasElement): RiftRenderer | null {
  const pass = createFullscreenPass(canvas, FRAG, NAMES, { alpha: true });
  if (!pass) return null;
  return {
    resize: pass.resize,
    dispose: pass.dispose,
    render(u) {
      pass.draw({
        uRes: [u.width, u.height],
        uDpr: u.dpr,
        uTime: u.time,
        uBase: u.base,
        uVertical: u.vertical ? 1 : 0,
        uAmp: u.amp,
        uPointerAlong: u.pointerAlong,
        uPointer: u.pointer,
        uPull: u.pull,
        uWell: u.well,
        uEnergy: u.energy,
        uReveal: u.reveal,
        uQuality: u.quality,
      });
    },
  };
}
