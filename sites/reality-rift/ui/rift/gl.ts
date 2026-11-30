/**
 * Minimal WebGL2 helper: one full-screen triangle and one fragment shader. Both rift
 * canvases (the light overlay and the night scene) are built on it.
 */

const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/** float, vec2, vec4, or a vec3 array (Float32Array, length a multiple of 3). */
export type UniformValue = number | readonly [number, number] | readonly [number, number, number, number] | Float32Array;

/** A texture bound to a sampler uniform; repeats horizontally, mipmapped. */
export interface TextureInput {
  name: string;
  source: TexImageSource;
}

export interface FullscreenPass<N extends string> {
  draw(values: Record<N, UniformValue>): void;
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

/** Returns null when WebGL2 is unavailable or the shader fails; callers fall back to CSS. */
export function createFullscreenPass<N extends string>(
  canvas: HTMLCanvasElement,
  frag: string,
  uniforms: readonly N[],
  opts: { alpha: boolean; textures?: TextureInput[] },
): FullscreenPass<N> | null {
  const gl = canvas.getContext("webgl2", {
    premultipliedAlpha: true,
    alpha: opts.alpha,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;
  let program: WebGLProgram;
  try {
    const vs = compile(gl, gl.VERTEX_SHADER, VERT);
    const fs = compile(gl, gl.FRAGMENT_SHADER, frag);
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
  if (opts.alpha) {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  const textures = (opts.textures ?? []).map((t, unit) => {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t.source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.uniform1i(gl.getUniformLocation(program, t.name), unit);
    return tex;
  });

  const U = Object.fromEntries(uniforms.map((n) => [n, gl.getUniformLocation(program, n)])) as Record<
    N,
    WebGLUniformLocation | null
  >;

  return {
    resize(width, height, dpr) {
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    draw(values) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      for (const n of uniforms) {
        const v = values[n];
        if (typeof v === "number") gl.uniform1f(U[n], v);
        else if (v instanceof Float32Array) gl.uniform3fv(U[n], v);
        else if (v.length === 4) gl.uniform4f(U[n], v[0], v[1], v[2], v[3]);
        else gl.uniform2f(U[n], v[0], v[1]);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.deleteBuffer(buf);
      for (const t of textures) gl.deleteTexture(t);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
