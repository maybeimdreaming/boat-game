// The sock shares a single skinned draw with the outfit. Add the light caught
// by the loops here, keeping the original scene lights and paint colours.
export const SOCK_KNIT = 16;
export function yarn(s: { fragmentShader: string }) {
  s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', /* glsl */ `#include <normal_fragment_begin>
    if (kind == ${SOCK_KNIT}) {
      vec2 footprint = fwidth(vT);
      float visibility = 1.0 - smoothstep(0.24, 0.80, max(footprint.x, footprint.y));
      // Two curved legs meet at the bottom of each stitch. Shadow the channel
      // between columns and brighten the raised shoulder where one loop crosses.
      float column = abs(fract(vT.y) - 0.5) * 2.0;
      float row = fract(vT.x - column * (0.42 + 0.18 * column));
      float arch = 4.0 * row * (1.0 - row);
      float roundness = 4.0 * column * (1.0 - column);
      float loft = arch * roundness;
      float strand = 0.66 + 0.66 * loft + 0.13 * arch;
      diffuseColor.rgb *= mix(1.0, strand, visibility);
      float grazing = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      float fuzz = grazing * grazing * (0.19 + 0.17 * loft * visibility);
      diffuseColor.rgb += fuzz * (vec3(0.33, 0.30, 0.27) + diffuseColor.rgb * 0.60);
    }`);
}
