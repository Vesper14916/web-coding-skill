/**
 * WebGL2 renderer for the rift: the luminous seam with chromatic fringes, a gravity lens
 * near the cursor, and the night side's rain and neon bokeh. Draws over the DOM with
 * premultiplied alpha and never receives pointer events; the DOM keeps all text.
 *
 * The seam formula mirrors core/rift/seam.ts (seamOffset); keep the constants in sync.
 */

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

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
uniform float uScroll;    // page scroll in px (parallax for the rain)

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float seamOffset(float along) {
  float w = 0.62 * sin(along * 0.0105 + uTime * 0.9) + 0.38 * sin(along * 0.0262 - uTime * 1.65);
  float d = along - uPointerAlong;
  float g = uPull * exp(-(d * d) / (2.0 * uWell * uWell));
  return uAmp * w + g;
}

// Rain: thin falling streaks in hashed columns, refracting a little light.
float rain(vec2 p) {
  float col = floor(p.x / 9.0);
  float h = hash(vec2(col, 7.0));
  if (h < 0.55) return 0.0;
  float speed = 380.0 + 520.0 * h;
  float y = p.y + uScroll * 0.35 + uTime * speed + h * 1000.0;
  float len = 26.0 + 60.0 * hash(vec2(col, 3.0));
  float seg = mod(y, 900.0 + 700.0 * h);
  float streak = smoothstep(len, 0.0, seg) * smoothstep(0.0, 4.0, seg);
  float x = abs(fract(p.x / 9.0) - 0.5) * 9.0;
  return streak * smoothstep(1.1, 0.0, x) * (0.35 + 0.65 * h);
}

// Neon bokeh: soft discs on a coarse grid, slowly drifting.
vec3 bokeh(vec2 p) {
  vec3 acc = vec3(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float cell = layer == 0 ? 170.0 : 260.0;
    vec2 q = p + vec2(uTime * (6.0 + float(layer) * 4.0), -uScroll * (0.12 + 0.1 * float(layer)));
    vec2 id = floor(q / cell);
    vec2 f = fract(q / cell) - 0.5;
    float h = hash(id + float(layer) * 17.0);
    if (h > 0.42) {
      vec2 c = vec2(hash(id + 1.3), hash(id + 2.7)) - 0.5;
      float r = 0.12 + 0.18 * hash(id + 5.1);
      float d = length(f - c * 0.6);
      float disc = smoothstep(r, r * 0.55, d) * (0.6 + 0.4 * sin(uTime * 0.8 + h * 30.0));
      vec3 tint = h > 0.8 ? vec3(1.0, 0.25, 0.75) : (h > 0.62 ? vec3(0.15, 0.85, 1.0) : vec3(1.0, 0.62, 0.2));
      acc += tint * disc * (layer == 0 ? 0.55 : 0.32);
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
  float heat = 0.55 + 0.45 * uEnergy + 0.9 * lens * clamp(abs(uPull) / 30.0, 0.0, 1.0);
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

  // Night side atmosphere, fading in away from the seam.
  float night = smoothstep(0.0, 18.0, d);
  if (night > 0.0) {
    float r = rain(frag);
    vec3 b = bokeh(frag);
    vec3 atm = vec3(0.7, 0.85, 1.0) * r * 0.22 + b * 0.16;
    float atmA = clamp(r * 0.22 + (b.r + b.g + b.b) * 0.06, 0.0, 0.5) * night;
    col += atm * night;
    a = max(a, atmA);
  }

  // Paper side: a soft shadow where the page lifts at the tear.
  float paper = smoothstep(0.0, -2.0, d) * exp(d / 26.0);
  col = mix(col, vec3(0.16, 0.12, 0.08), paper * 0.12 * (1.0 - a));
  a = max(a, paper * 0.12);

  a *= uReveal;
  outColor = vec4(col * uReveal, a);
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
  scroll: number;
}

export interface RiftRenderer {
  render(u: RiftUniforms): void;
  resize(width: number, height: number, dpr: number): void;
  dispose(): void;
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("createShader failed");
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`shader compile failed: ${log}`);
  }
  return sh;
}

/** Returns null when WebGL2 is unavailable or the shader fails; the caller falls back to CSS. */
export function createRiftRenderer(canvas: HTMLCanvasElement): RiftRenderer | null {
  const gl = canvas.getContext("webgl2", {
    premultipliedAlpha: true,
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;
  let program: WebGLProgram;
  try {
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    const p = gl.createProgram();
    if (!p) return null;
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
    program = p;
  } catch {
    return null;
  }

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const names = [
    "uRes", "uDpr", "uTime", "uBase", "uVertical", "uAmp", "uPointerAlong", "uPointer",
    "uPull", "uWell", "uEnergy", "uReveal", "uScroll",
  ] as const;
  const U = Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)])) as Record<
    (typeof names)[number],
    WebGLUniformLocation | null
  >;

  return {
    resize(width, height, dpr) {
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    render(u) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(U.uRes, u.width, u.height);
      gl.uniform1f(U.uDpr, u.dpr);
      gl.uniform1f(U.uTime, u.time);
      gl.uniform1f(U.uBase, u.base);
      gl.uniform1f(U.uVertical, u.vertical ? 1 : 0);
      gl.uniform1f(U.uAmp, u.amp);
      gl.uniform1f(U.uPointerAlong, u.pointerAlong);
      gl.uniform2f(U.uPointer, u.pointer[0], u.pointer[1]);
      gl.uniform1f(U.uPull, u.pull);
      gl.uniform1f(U.uWell, u.well);
      gl.uniform1f(U.uEnergy, u.energy);
      gl.uniform1f(U.uReveal, u.reveal);
      gl.uniform1f(U.uScroll, u.scroll);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
