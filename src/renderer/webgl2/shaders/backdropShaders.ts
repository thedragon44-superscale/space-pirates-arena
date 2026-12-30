// src/renderer/webgl2/shaders/backdropShaders.ts
// Deep-space backdrop (linear-space nebula wash + anti-aliased grid/border),
// GPU point-sprite parallax starfield, and mid-depth cosmic dust motes.

export const BACKDROP_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
out vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos * 2.0, 0.0, 1.0);
}
`;

export const BACKDROP_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_nebulaTex;
uniform vec2 u_viewSize;
uniform vec4 u_camera;     // x: camX, y: camY, z: zoom, w: timeSec
uniform vec3 u_bgColor;
uniform vec4 u_gridParams; // x: spacing, y: worldW, z: worldH, w: showGrid (1.0 or 2.0 or 0.0)
uniform vec4 u_gridColor;
uniform vec4 u_borderColor;
uniform float u_linearMode;

vec3 toWorkingSpace(vec3 c) {
  return u_linearMode > 0.5 ? pow(max(c, vec3(0.0)), vec3(2.2)) : c;
}

void main() {
  vec2 screenPx = vec2(v_uv.x, 1.0 - v_uv.y) * u_viewSize;
  vec2 camPos = u_camera.xy;
  float zoom = max(u_camera.z, 0.05);

  vec2 nebUv = (screenPx + camPos * 0.06) / 1180.0;
  vec4 neb = texture(u_nebulaTex, nebUv);
  vec3 color = toWorkingSpace(u_bgColor) + toWorkingSpace(neb.rgb) * neb.a;

  if (u_gridParams.w > 0.5) {
    float spacing = max(50.0, u_gridParams.x);
    float worldW = u_gridParams.y;
    float worldH = u_gridParams.z;
    vec2 worldPos = (screenPx - u_viewSize * 0.5) / zoom + camPos;

    bool drawGridHere =
      u_gridParams.w > 1.5 ||
      (worldPos.x >= 0.0 && worldPos.x <= worldW && worldPos.y >= 0.0 && worldPos.y <= worldH);
    if (drawGridHere) {
      vec2 g = abs(fract(worldPos / spacing - 0.5) - 0.5) * spacing * zoom;
      float lineDist = min(g.x, g.y);
      float gridMask = 1.0 - smoothstep(0.45, 1.25, lineDist);
      color += toWorkingSpace(u_gridColor.rgb) * (gridMask * u_gridColor.a);
    }

    if (u_borderColor.a > 0.001) {
      vec2 dMin = abs(worldPos);
      vec2 dMax = abs(worldPos - vec2(worldW, worldH));
      float pad = 14.0 / zoom;
      float borderPx = 9999.0;
      if (worldPos.y >= -pad && worldPos.y <= worldH + pad) {
        borderPx = min(borderPx, min(dMin.x, dMax.x) * zoom);
      }
      if (worldPos.x >= -pad && worldPos.x <= worldW + pad) {
        borderPx = min(borderPx, min(dMin.y, dMax.y) * zoom);
      }
      float coreBorder = 1.0 - smoothstep(1.2, 2.8, borderPx);
      float glowBorder = exp(-borderPx * 0.18) * 0.4 * u_borderColor.a;
      float hdrBoost = u_linearMode > 0.5 ? 1.35 : 1.0;
      color += toWorkingSpace(u_borderColor.rgb) * (coreBorder * u_borderColor.a * hdrBoost + glowBorder);
    }
  }

  outColor = vec4(color, 1.0);
}
`;

export const STARFIELD_VS = `#version 300 es
layout(location = 0) in vec4 a_posParallaxSize; // x: baseX [0..1], y: baseY [0..1], z: parallax, w: radiusPx
layout(location = 1) in vec4 a_colorPhase;      // rgb: spectral tint, w: phase (<0 means hero glint star)

uniform vec2 u_viewSize;
uniform vec4 u_camera; // x: camX, y: camY, z: dpr, w: timeSec

out vec3 v_color;
out float v_alpha;
out float v_isHero;

void main() {
  float parallax = a_posParallaxSize.z;
  float dpr = u_camera.z;
  float timeSec = u_camera.w;

  vec2 wrapped = fract(a_posParallaxSize.xy - (u_camera.xy * parallax) / max(u_viewSize, vec2(1.0)));
  vec2 ndc = vec2(wrapped.x * 2.0 - 1.0, 1.0 - wrapped.y * 2.0);
  gl_Position = vec4(ndc, 0.0, 1.0);

  float hero = a_colorPhase.w < 0.0 ? 1.0 : 0.0;
  float phase = abs(a_colorPhase.w);
  float twinkle = hero > 0.5 ? (0.76 + 0.24 * sin(timeSec * 2.1 + phase)) : 1.0;

  v_color = a_colorPhase.rgb;
  v_alpha = (0.34 + 0.58 * clamp(a_posParallaxSize.w / 2.1, 0.0, 1.0)) * twinkle;
  v_isHero = hero;

  float ptMult = hero > 0.5 ? 5.2 : 2.6;
  gl_PointSize = clamp(a_posParallaxSize.w * ptMult * dpr, 2.0, 26.0);
}
`;

export const STARFIELD_FS = `#version 300 es
precision mediump float;

in vec3 v_color;
in float v_alpha;
in float v_isHero;
out vec4 outColor;

uniform float u_linearMode;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  if (d > 1.0) discard;

  vec3 col = u_linearMode > 0.5 ? pow(max(v_color, vec3(0.0)), vec3(2.2)) : v_color;

  if (v_isHero > 0.5) {
    float core = smoothstep(0.32, 0.04, d);
    float halo = exp(-d * 4.5) * 0.55;
    float spikeX = exp(-abs(p.y) * 11.0) * exp(-abs(p.x) * 2.6);
    float spikeY = exp(-abs(p.x) * 11.0) * exp(-abs(p.y) * 2.6);
    float hdrHero = u_linearMode > 0.5 ? 1.45 : 1.0;
    float intensity = core * hdrHero + halo + (spikeX + spikeY) * 0.48;
    outColor = vec4(col * intensity, v_alpha * clamp(core + halo + (spikeX + spikeY) * 0.48, 0.0, 1.0));
  } else {
    float core = smoothstep(0.95, 0.22, d);
    outColor = vec4(col, v_alpha * core);
  }
}
`;

// Mid-depth parallax cosmic dust motes (Pass 1c: 140 soft-drifting depth motes between stars & arena plane)
export const DUST_VS = `#version 300 es
layout(location = 0) in vec4 a_posParallaxSize; // x: baseX [0..1], y: baseY [0..1], z: parallax [0.55..0.78], w: radiusPx
layout(location = 1) in vec4 a_colorDrift;      // rgb: sRGB dust tint, w: driftPhase

uniform vec2 u_viewSize;
uniform vec4 u_camera; // x: camX, y: camY, z: dpr, w: timeSec

out vec3 v_color;
out float v_alpha;

void main() {
  float parallax = a_posParallaxSize.z;
  float dpr = u_camera.z;
  float t = u_camera.w;
  float phase = a_colorDrift.w;

  // Gentle organic cosmic drift combined with mid-depth camera parallax
  vec2 driftPx = vec2(
    t * (6.5 + 4.0 * sin(phase)),
    t * (2.5 * cos(phase * 1.3))
  );
  vec2 wrapped = fract(a_posParallaxSize.xy - (u_camera.xy * parallax + driftPx) / max(u_viewSize, vec2(1.0)));
  vec2 ndc = vec2(wrapped.x * 2.0 - 1.0, 1.0 - wrapped.y * 2.0);
  gl_Position = vec4(ndc, 0.0, 1.0);

  float breathe = 0.80 + 0.20 * sin(t * 0.85 + phase * 2.0);
  float sizeNorm = clamp((a_posParallaxSize.w - 1.6) / 2.8, 0.0, 1.0);
  v_color = a_colorDrift.rgb;
  // Keep alpha deliberately subtle (0.06..0.16) to preserve competitive silhouette clarity
  v_alpha = mix(0.065, 0.155, sizeNorm) * breathe;

  gl_PointSize = clamp(a_posParallaxSize.w * 4.2 * dpr, 3.0, 26.0);
}
`;

export const DUST_FS = `#version 300 es
precision mediump float;

in vec3 v_color;
in float v_alpha;
out vec4 outColor;

uniform float u_linearMode;

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  if (d > 1.0) discard;

  float soft = exp(-d * 3.2) * smoothstep(1.0, 0.15, d);
  vec3 col = u_linearMode > 0.5 ? pow(max(v_color, vec3(0.0)), vec3(2.2)) : v_color;
  float a = v_alpha * soft;
  if (a < 0.002) discard;
  outColor = vec4(col, a);
}
`;
