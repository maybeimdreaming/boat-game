// Finds out what a machine can draw before the game builds anything: asks what the graphics are called, and where that says
// nothing useful, times a small test picture. Takes a few thousandths of a second on most machines, and is done once.
import type { Machine } from './level.ts';

const SIDE = 512, PICTURES = 11, STEPS = 64; // about six billion sums altogether
const VS = '#version 300 es\nin vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
const FS = `#version 300 es\nprecision highp float; uniform float k; out vec4 o; void main() { vec4 v = vec4(gl_FragCoord.xy * 0.013, k, 1.0); for (int i = 0; i < ${STEPS}; i++) v = sin(v * 1.7 + v.yzwx) + v.zwxy * 0.3; o = v * 0.5 + 0.5; }`;

/** Milliseconds the test picture takes, or 0 if it can't be drawn. */
function time(gl: WebGL2RenderingContext): number {
  const make = (kind: number, src: string) => { const s = gl.createShader(kind)!; gl.shaderSource(s, src); gl.compileShader(s); return s; }, prog = gl.createProgram()!; gl.attachShader(prog, make(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return 0;
  gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const at = gl.getAttribLocation(prog, 'p'), k = gl.getUniformLocation(prog, 'k'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0); gl.viewport(0, 0, SIDE, SIDE);
  const px = new Uint8Array(4), run = (n: number) => { const t = performance.now(); for (let i = 0; i < n; i++) { gl.uniform1f(k, i * 0.37 + t % 1); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); /* waits for the picture */ return performance.now() - t; };
  run(1); const one = run(1); if (one > 60) return one * PICTURES; /* slow enough to know already */ return Math.min(run(PICTURES), run(PICTURES), run(PICTURES));
}

/** Looks at this machine. `test` leaves out the timed picture when false, for when the answer is already known. */
export function probe(test = true): Machine {
  const nav = navigator as Navigator & { deviceMemory?: number }, m: Machine = { gpu: '', touch: matchMedia('(pointer: coarse)').matches, cores: nav.hardwareConcurrency ?? 0, memory: nav.deviceMemory ?? 0 };
  try {
    const c = document.createElement('canvas'); c.width = c.height = SIDE; const how = { antialias: false, depth: false, alpha: false, powerPreference: 'high-performance' } as const;
    // The browser itself says when there is no real graphics card behind it.
    const gl = c.getContext('webgl2', { ...how, failIfMajorPerformanceCaveat: true }); if (!gl) return { ...m, gpu: 'software' };
    const info = gl.getExtension('WEBGL_debug_renderer_info'); m.gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''); m.tex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0; if (test) m.ms = time(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* goes by the rest */ }
  return m;
}
