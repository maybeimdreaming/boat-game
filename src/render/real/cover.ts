// Shared by the clouds and the shadows they throw. In a file of its own so that both can ask for it.
/** Where clouds stand over the place. Shared by the marcher and the shadows they throw. Needs uNoise and uT. uMurk closes the gaps between them. */
export const COVER_GLSL = `uniform float uMurk; float cloudCover(vec2 x) { x += uT * vec2(5.5, 0.8); float n = textureLod(uNoise, x / 24000.0 + 0.13, 2.0).r * 0.56 + textureLod(uNoise, x / 7300.0, 2.6).r * 0.44; return smoothstep(0.44 - 0.36 * uMurk, 0.72 - 0.30 * uMurk, n); }\n`;
