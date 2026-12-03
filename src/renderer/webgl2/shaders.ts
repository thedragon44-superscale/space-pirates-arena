// src/renderer/webgl2/shaders.ts
// High-performance GLSL ES 3.00 shaders for Fleet's Mercy Ultra WebGL2 Renderer:
//  1. Ultra-Fast Backdrop Shader (1 repeating nebula texture sample + anti-aliased grid/border)
//  2. GPU Point-Sprite Parallax Starfield (1 draw call for 260 spectral stars + diffraction glints)
//  3. Unlit Textured Sprite Shader (zero lighting loop for soft nebulas/gas giants/rifts)
//  4. Normal-Mapped Dynamic Ship Lighting Shader (Sector Sun + Metallic Specular + Rim + 16 Point Lights)
//  5. Additive Textured Sprite Shader (tapered thruster plumes)
//  6. Instanced Analytic VFX Shader (1 single drawArraysInstanced call for ALL bolts, rings & glow sparks)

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
uniform vec4 u_gridParams; // x: spacing, y: worldW, z: worldH, w: showGrid (1.0 or 0.0)
uniform vec4 u_gridColor;
uniform vec4 u_borderColor;

void main() {
  vec2 screenPx = vec2(v_uv.x, 1.0 - v_uv.y) * u_viewSize;
  vec2 camPos = u_camera.xy;
  float zoom = max(u_camera.z, 0.05);

  // 1. Single repeating texture lookup for seamless deep-space cosmic nebula wash (~100x faster than per-pixel fBM)
  vec2 nebUv = (screenPx + camPos * 0.06) / 845.0;
  vec4 neb = texture(u_nebulaTex, nebUv);
  vec3 color = u_bgColor + neb.rgb * neb.a;

  // 2. Anti-aliased tactical sector grid + optional glowing arena boundary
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
      color += u_gridColor.rgb * (gridMask * u_gridColor.a);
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
      color += u_borderColor.rgb * (coreBorder * u_borderColor.a + glowBorder);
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

  // Wrap stars seamlessly across viewport in screen space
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

void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float d = length(p);
  if (d > 1.0) discard;

  if (v_isHero > 0.5) {
    float core = smoothstep(0.32, 0.04, d);
    float halo = exp(-d * 4.5) * 0.55;
    float spikeX = exp(-abs(p.y) * 11.0) * exp(-abs(p.x) * 2.6);
    float spikeY = exp(-abs(p.x) * 11.0) * exp(-abs(p.y) * 2.6);
    float intensity = core + halo + (spikeX + spikeY) * 0.48;
    outColor = vec4(v_color * intensity, v_alpha * clamp(intensity, 0.0, 1.0));
  } else {
    float core = smoothstep(0.95, 0.22, d);
    outColor = vec4(v_color, v_alpha * core);
  }
}
`;

export const LIT_SPRITE_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;

uniform vec2 u_viewSize;
uniform vec3 u_cam;       // xy: camPos, z: zoom
uniform vec2 u_spritePos; // world center
uniform vec2 u_spriteSize;// world width, height
uniform vec2 u_rot;       // x: cos(angle), y: sin(angle)

out vec2 v_uv;
out vec2 v_worldPos;

void main() {
  vec2 local = a_pos * u_spriteSize;
  vec2 rotated = vec2(
    local.x * u_rot.x - local.y * u_rot.y,
    local.x * u_rot.y + local.y * u_rot.x
  );
  vec2 world = u_spritePos + rotated;
  v_worldPos = world;
  v_uv = a_uv;

  vec2 screenPx = (world - u_cam.xy) * u_cam.z + u_viewSize * 0.5;
  vec2 ndc = vec2(
    (screenPx.x / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenPx.y / u_viewSize.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

export const UNLIT_SPRITE_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_diffuse;
uniform float u_alpha;

void main() {
  vec4 s = texture(u_diffuse, v_uv);
  float a = s.a * u_alpha;
  if (a < 0.01) discard;
  outColor = vec4(s.rgb, a);
}
`;

export const LIT_SPRITE_FS = `#version 300 es
precision highp float;

in vec2 v_uv;
in vec2 v_worldPos;
out vec4 outColor;

uniform sampler2D u_diffuse;
uniform sampler2D u_normal;
uniform vec2 u_rot;            // x: cos(rot), y: sin(rot)
uniform float u_alpha;
uniform float u_unlitMix;      // 0.0 = full normal-mapped ship, 0.45 = solid env object
uniform vec3 u_rimColor;       // subtle faction/atmosphere rim tint
uniform float u_rimStrength;
uniform float u_specStrength;

uniform int u_lightCount;
uniform vec4 u_lightPosRad[16]; // xy: worldPos, z: radius, w: heightZ
uniform vec3 u_lightColor[16];  // rgb * intensity

void main() {
  vec4 diffSample = texture(u_diffuse, v_uv);
  float alpha = diffSample.a * u_alpha;
  if (alpha < 0.01) discard;

  vec3 albedo = diffSample.rgb;

  // Sample tangent-space normal map and rotate into world space
  vec3 localN = texture(u_normal, v_uv).rgb * 2.0 - 1.0;
  vec3 worldN = normalize(vec3(
    localN.x * u_rot.x - localN.y * u_rot.y,
    localN.x * u_rot.y + localN.y * u_rot.x,
    max(0.08, localN.z)
  ));

  float lum = dot(albedo, vec3(0.299, 0.587, 0.114));
  float specMask = smoothstep(0.14, 0.78, lum) * u_specStrength;
  vec3 viewDir = vec3(0.0, 0.0, 1.0);

  // 1. Directional Sector Sun + cool space hemisphere fill
  vec3 sunDir = normalize(vec3(-0.55, -0.48, 0.68));
  float sunWrap = max(0.0, (dot(worldN, sunDir) + 0.30) / 1.30);
  vec3 sunH = normalize(sunDir + viewDir);
  float sunSpec = pow(max(dot(worldN, sunH), 0.0), 26.0) * specMask;

  vec3 fillDir = normalize(vec3(0.60, 0.52, 0.60));
  float fillDiff = max(0.0, dot(worldN, fillDir));

  vec3 lighting = vec3(0.26, 0.31, 0.40)
                + vec3(1.06, 1.01, 0.94) * sunWrap * 0.95
                + vec3(0.18, 0.28, 0.42) * fillDiff * 0.45;
  vec3 specular = vec3(1.0, 0.97, 0.92) * sunSpec * 0.72;

  // 2. Real-time dynamic point lights
  for (int i = 0; i < 16; i++) {
    if (i >= u_lightCount) break;
    vec4 lp = u_lightPosRad[i];
    vec2 toL = lp.xy - v_worldPos;
    float distSq = dot(toL, toL);
    float rad = lp.z;
    if (distSq >= rad * rad) continue;

    float dist = sqrt(distSq);
    float att = 1.0 - (dist / rad);
    att = att * att;

    vec3 lDir = normalize(vec3(toL, lp.w));
    float ndl = max(0.0, (dot(worldN, lDir) + 0.18) / 1.18);
    vec3 lH = normalize(lDir + viewDir);
    float lSpec = pow(max(dot(worldN, lH), 0.0), 22.0) * specMask;

    vec3 lCol = u_lightColor[i] * att;
    lighting += lCol * ndl * 1.15;
    specular += lCol * lSpec * 0.95;
  }

  // 3. Fresnel edge rim light
  float fresnel = pow(1.0 - clamp(worldN.z, 0.0, 1.0), 2.1);
  vec3 rim = u_rimColor * fresnel * u_rimStrength;

  vec3 litColor = albedo * lighting + specular + rim;
  vec3 finalRgb = mix(litColor, albedo, u_unlitMix);

  outColor = vec4(finalRgb, alpha);
}
`;

export const ADDITIVE_SPRITE_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec4 u_tint;

void main() {
  vec4 s = texture(u_tex, v_uv);
  float a = s.a * u_tint.a;
  if (a < 0.004) discard;
  outColor = vec4(s.rgb * u_tint.rgb, a);
}
`;

// Single GPU-instanced additive VFX shader for ALL projectiles, beams, AOE fields, shockwave rings, muzzle flashes & sparks
export const INSTANCED_VFX_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec4 a_instPosSize;     // xy: worldCenter, zw: width, height
layout(location = 3) in vec4 a_instRotParam;    // x: cos, y: sin, z: aspect/ringWidth/ratio, w: mode (0..10)
layout(location = 4) in vec4 a_instColorAlpha;  // rgb: faction primary color, a: alpha
layout(location = 5) in vec4 a_instAccentPhase; // rgb: payload accent color, a: phase seed / overdrive flag

uniform vec2 u_viewSize;
uniform vec3 u_cam; // xy: camPos, z: zoom

out vec2 v_uv;
out vec4 v_colorAlpha;
out vec2 v_paramMode;
out vec4 v_accentPhase;

void main() {
  vec2 local = a_pos * a_instPosSize.zw;
  vec2 rotated = vec2(
    local.x * a_instRotParam.x - local.y * a_instRotParam.y,
    local.x * a_instRotParam.y + local.y * a_instRotParam.x
  );
  vec2 world = a_instPosSize.xy + rotated;

  vec2 screenPx = (world - u_cam.xy) * u_cam.z + u_viewSize * 0.5;
  vec2 ndc = vec2(
    (screenPx.x / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenPx.y / u_viewSize.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);
  v_uv = a_uv;
  v_colorAlpha = a_instColorAlpha;
  v_paramMode = a_instRotParam.zw;
  v_accentPhase = a_instAccentPhase;
}
`;

export const INSTANCED_VFX_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
in vec4 v_colorAlpha;
in vec2 v_paramMode;   // x: aspect/ringWidth/ratio, y: mode (0..10)
in vec4 v_accentPhase; // rgb: payload accent, a: phase seed

uniform float u_time;

out vec4 outColor;

void main() {
  vec2 p = v_uv * 2.0 - 1.0;
  float mode = v_paramMode.y;
  vec3 primary = v_colorAlpha.rgb;
  vec3 accent = v_accentPhase.rgb;
  float phase = v_accentPhase.a;
  float baseAlpha = v_colorAlpha.a;

  // Mode 0: Tapered plasma / laser / rotary / artillery bolt (saturated faction aura + narrow hot spine)
  if (mode < 0.5) {
    float aspect = max(1.0, v_paramMode.x);
    float halfSeg = max(0.0, 1.0 - (1.0 / aspect));
    float headMask = smoothstep(-1.0, 0.72, p.x);
    float taper = mix(0.42, 1.04, headMask);
    vec2 q = vec2(max(abs(p.x) - halfSeg, 0.0), p.y / max(0.24, taper));
    float dist = length(q);
    if (dist > 1.0) discard;

    float ripple = 0.88 + 0.12 * sin(p.x * 10.0 - u_time * 22.0 + phase * 6.2831);
    float halo = exp(-dist * 3.3) * (0.42 + 0.68 * headMask);
    float body = smoothstep(0.54, 0.12, dist) * (0.52 + 0.48 * headMask);
    float spine = smoothstep(0.19, 0.0, dist) * smoothstep(-0.55, 0.78, p.x);
    float tipFlash = exp(-length(vec2((p.x - halfSeg) * 1.4, p.y * 1.5)) * 4.5) * 0.55;

    vec3 hotCore = mix(mix(primary, accent, 0.42), vec3(1.0), 0.38);
    vec3 col = primary * (halo * 1.18 + body * 0.74) * ripple + hotCore * (spine * 0.72 + tipFlash * 0.55);
    float a = clamp(halo * 0.88 + body * 0.65 + spine * 0.45, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.68, dist);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 1: Expanding shockwave / shield impact / detonation ring
  if (mode < 1.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float rw = max(0.025, v_paramMode.x);
    float d = abs(r - 0.84);
    float core = smoothstep(rw, 0.0, d);
    float glow = exp(-d * (7.5 / rw)) * 0.62;
    vec3 rimHighlight = mix(accent, vec3(1.0), 0.32);
    vec3 col = primary * (glow * 1.15 + core * 0.88) + rimHighlight * core * 0.36;
    float a = clamp(core + glow, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.92, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 2: Soft radial additive glow orb (particles, muzzle bursts, plasma flares)
  if (mode < 2.5) {
    float d = length(p);
    if (d > 1.0) discard;
    float halo = exp(-d * 3.5);
    float core = smoothstep(0.32, 0.0, d);
    vec3 hotCore = mix(accent, vec3(1.0), 0.38);
    vec3 col = primary * halo * 1.18 + hotCore * core * 0.58;
    float a = clamp(halo * 0.88 + core * 0.62, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.70, d);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 3: Railgun hypervelocity lance + swept-back Mach shockwave chevrons
  if (mode < 3.5) {
    float aspect = max(1.5, v_paramMode.x);
    float halfSeg = max(0.0, 1.0 - (1.0 / aspect));
    float headMask = smoothstep(-0.98, 0.78, p.x);

    // Narrow razor kinetic needle along axis
    vec2 q = vec2(max(abs(p.x) - halfSeg, 0.0), p.y * 1.55);
    float lanceDist = length(q);
    float needle = smoothstep(0.36, 0.04, lanceDist) * (0.45 + 0.55 * headMask);
    float spine = smoothstep(0.14, 0.0, lanceDist) * headMask;
    float sheath = exp(-lanceDist * 3.0) * (0.35 + 0.65 * headMask);

    // Leading sonic bow shock + swept V-shaped Mach chevrons trailing behind tip
    float wakeX = 0.72 - p.x;
    float cone = wakeX - abs(p.y) * 1.18;
    float chev1 = exp(-abs(cone - 0.10) * 14.0) * smoothstep(0.0, 0.08, wakeX) * smoothstep(1.35, 0.15, wakeX);
    float chev2 = exp(-abs(cone - 0.58) * 12.0) * smoothstep(0.25, 0.45, wakeX) * smoothstep(1.65, 0.55, wakeX) * 0.72;
    float chevMask = (chev1 + chev2) * smoothstep(1.0, 0.65, abs(p.y));

    vec3 hotCore = mix(accent, vec3(1.0), 0.45);
    vec3 col = primary * (sheath * 1.1 + needle * 0.75 + chevMask * 1.35) + hotCore * (spine * 0.92 + chev1 * 0.35);
    float a = clamp(sheath * 0.8 + needle * 0.85 + chevMask * 0.9, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.82, max(abs(p.x), abs(p.y)));
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 4: Explosive torpedo ordnance (pointed armored warhead + flickering thruster exhaust)
  if (mode < 4.5) {
    // Front warhead body (p.x in [-0.05, 0.82])
    float wx = (p.x - 0.38) / 0.44;
    float noseTaper = clamp(1.0 - max(0.0, wx) * 0.78, 0.14, 1.0);
    float bodyDist = length(vec2(max(abs(wx) - 0.35, 0.0), p.y / (0.36 * noseTaper)));
    float warheadBody = smoothstep(1.0, 0.25, bodyDist) * step(-0.08, p.x);
    float collar = exp(-abs(p.x - 0.26) * 16.0) * smoothstep(0.45, 0.05, abs(p.y));
    float noseBeacon = exp(-length(vec2((p.x - 0.62) * 2.2, p.y * 2.6)) * 4.5);

    // Rear flickering rocket thruster plume (p.x < 0.08)
    float tailT = clamp((0.08 - p.x) / 1.05, 0.0, 1.0);
    float flicker = 0.82 + 0.18 * sin(u_time * 42.0 + phase * 13.0 + p.x * 14.0);
    float plumeHalfW = mix(0.26, 0.04, tailT) * (0.9 + 0.15 * flicker);
    float plumeMask = smoothstep(plumeHalfW * 2.2, 0.0, abs(p.y)) * (1.0 - tailT) * smoothstep(0.14, -0.04, p.x);
    float plumeCore = smoothstep(plumeHalfW * 0.9, 0.0, abs(p.y)) * pow(1.0 - tailT, 1.4) * smoothstep(0.10, -0.02, p.x);

    // Outer faction aura enveloping ordnance + exhaust
    float aura = exp(-length(vec2(p.x * 0.85, p.y * 1.35)) * 2.8) * 0.72;

    vec3 hotExhaust = mix(accent, vec3(1.0), 0.35);
    vec3 col = primary * (aura * 1.15 + warheadBody * 0.95 + collar * 1.1 + plumeMask * 0.55)
             + hotExhaust * (plumeCore * 1.15 * flicker + noseBeacon * 0.95);
    float a = clamp(aura * 0.75 + warheadBody * 0.95 + plumeMask * 0.85 + noseBeacon * 0.8, 0.0, 1.0)
            * baseAlpha * smoothstep(1.0, 0.80, max(abs(p.x), abs(p.y)));
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 5: Ion EMP crackling arc-orb
  if (mode < 5.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);
    float orb = smoothstep(0.42, 0.06, r);
    float halo = exp(-r * 3.1);

    // Animated jagged electric filaments
    float arc1 = sin(ang * 5.0 + u_time * 16.0 + phase * 6.2831 + sin(r * 14.0 - u_time * 24.0) * 1.4);
    float arc2 = cos(ang * 7.0 - u_time * 21.0 + phase * 11.0 + cos(r * 11.0) * 1.2);
    float bolts = pow(max(0.0, abs(arc1) * 0.6 + abs(arc2) * 0.4), 5.0) * smoothstep(0.96, 0.25, r) * smoothstep(0.08, 0.24, r);
    float empRing = exp(-abs(r - (0.68 + 0.08 * sin(u_time * 12.0 + phase * 6.0))) * 16.0) * (0.5 + 0.5 * sin(ang * 4.0 + u_time * 9.0));

    vec3 hotArc = mix(accent, vec3(1.0), 0.42);
    vec3 col = primary * (halo * 1.15 + orb * 0.8 + empRing * 1.1) + hotArc * (bolts * 1.35 + smoothstep(0.2, 0.0, r) * 0.75);
    float a = clamp(halo * 0.85 + orb * 0.8 + bolts * 0.9 + empRing * 0.7, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.78, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 6: Cryo Flak rotating 6-point crystalline frost canister
  if (mode < 6.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float spin = u_time * 3.2 + phase * 6.2831;
    float cs = cos(spin);
    float sn = sin(spin);
    vec2 rp = vec2(p.x * cs - p.y * sn, p.x * sn + p.y * cs);

    // 6-fold hexagonal crystal SDF + star facets
    vec2 ap = abs(rp);
    float hexD = max(ap.x * 0.866025 + ap.y * 0.5, ap.y);
    float crystal = smoothstep(0.56, 0.14, hexD);
    float facetRim = exp(-abs(hexD - 0.50) * 18.0);
    float ang = atan(rp.y, rp.x);
    float spikes = pow(max(0.0, cos(ang * 3.0) * cos(ang * 3.0)), 6.0) * smoothstep(0.92, 0.18, r);
    float factionHalo = exp(-r * 2.8);

    vec3 iceCore = mix(accent, vec3(1.0), 0.38);
    vec3 col = primary * (factionHalo * 1.2 + facetRim * 0.85) + iceCore * (crystal * 0.72 + spikes * 0.95);
    float a = clamp(factionHalo * 0.82 + crystal * 0.85 + spikes * 0.75, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.76, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 7: Sabotage stealth phase-dart (hollow dark-core chevron + interference shimmer)
  if (mode < 7.5) {
    float chevron = abs(p.y) - (0.68 - p.x) * 0.52;
    float edge = exp(-abs(chevron) * 13.0) * smoothstep(-0.85, 0.65, p.x) * smoothstep(0.88, 0.52, p.x);
    float shimmer = 0.7 + 0.3 * sin(p.x * 24.0 - u_time * 30.0 + phase * 6.0);
    float rimGlow = exp(-abs(chevron) * 4.5) * 0.55 * smoothstep(-0.95, 0.72, p.x);
    vec3 col = primary * (rimGlow * 1.2 + edge * 1.1) * shimmer + accent * edge * 0.6;
    float a = clamp((rimGlow + edge) * shimmer, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.75, max(abs(p.x), abs(p.y)));
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 8: Continuous Capital / Flagship Beam (scrolling dual-helix harmonic plasma)
  if (mode < 8.5) {
    float aspect = max(2.0, v_paramMode.x);
    float halfSeg = max(0.0, 1.0 - (1.0 / aspect));
    float endDist = max(abs(p.x) - halfSeg, 0.0);
    float dist = length(vec2(endDist, p.y));
    if (dist > 1.0) discard;

    float isPiercing = step(50.0, phase);
    float coord = p.x * min(aspect, 40.0);
    float waveSpeed = u_time * (22.0 + isPiercing * 10.0);
    float h1 = sin(coord * 1.15 - waveSpeed + phase);
    float h2 = cos(coord * 1.65 - waveSpeed * 1.35 + phase * 2.0);
    float strand1 = exp(-abs(p.y - h1 * 0.28) * 11.0);
    float strand2 = exp(-abs(p.y - h2 * 0.22) * 12.0) * (0.6 + 0.4 * isPiercing);

    float pulse = 0.86 + 0.14 * sin(coord * 0.8 - waveSpeed * 0.7);
    float halo = exp(-dist * 3.0);
    float body = smoothstep(0.52, 0.10, dist);
    float spine = smoothstep(0.16, 0.0, dist);

    vec3 hotCore = mix(accent, vec3(1.0), 0.42);
    vec3 col = primary * (halo * 1.12 + body * 0.82) * pulse
             + hotCore * (spine * 0.72 + (strand1 + strand2) * 0.52);
    float a = clamp(halo * 0.88 + body * 0.7 + (strand1 + strand2) * 0.4, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.72, dist);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 9: Volumetric Cryo Flak Cloud AOE (swirling frost vapor + crystalline hex lattice + faction containment rim)
  if (mode < 9.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);
    float t = u_time;

    // Counter-rotating swirling cryogenic mist layers
    float swirlA = sin(ang * 3.0 + r * 5.5 - t * 1.6 + phase * 6.2831);
    float swirlB = cos(ang * 5.0 - r * 7.2 + t * 1.15 + phase * 3.7);
    float mist = 0.5 + 0.28 * swirlA + 0.22 * swirlB;
    float vaporBody = smoothstep(0.96, 0.12, r) * (0.34 + 0.48 * mist);

    // Rotating 6-fold crystalline frost veins inside cloud
    float rotAng = ang + t * 0.35 + phase;
    float hexVeins = pow(max(0.0, abs(cos(rotAng * 3.0))), 8.0) * smoothstep(0.88, 0.22, r) * smoothstep(0.08, 0.28, r);
    float innerRing = exp(-abs(r - 0.52 - 0.04 * swirlA) * 18.0) * (0.45 + 0.55 * mist);

    // Crisp faction-colored containment energy perimeter + rotating segmented arcs
    float rimDist = abs(r - 0.90);
    float rimCore = exp(-rimDist * 26.0);
    float rimHalo = exp(-rimDist * 9.0) * 0.55;
    float arcSegs = 0.58 + 0.42 * smoothstep(-0.15, 0.25, sin(ang * 6.0 - t * 1.4 + phase * 6.2831));

    vec3 frostCol = mix(accent, primary, 0.36);
    vec3 col = frostCol * (vaporBody * 0.68 + hexVeins * 0.55 + innerRing * 0.42)
             + primary * (rimCore * 1.25 * arcSegs + rimHalo * 0.85)
             + mix(accent, vec3(1.0), 0.4) * hexVeins * 0.35;
    float a = clamp(vaporBody * 0.62 + innerRing * 0.4 + hexVeins * 0.4 + rimCore * 0.95 * arcSegs + rimHalo * 0.55, 0.0, 1.0)
            * baseAlpha * smoothstep(1.0, 0.94, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 10: Swirling Graviton Vortex / Wormhole Event Horizon AOE
  float r = length(p);
  if (r > 1.0) discard;
  float ang = atan(p.y, p.x);
  float t = u_time;

  float spiralWave = 0.5 + 0.5 * sin(ang * 3.0 + 7.2 * log(max(r, 0.045)) + t * 4.8 + phase * 6.2831);
  float arms = pow(spiralWave, 2.4) * smoothstep(0.95, 0.28, r) * smoothstep(0.14, 0.30, r);
  float photonRing = exp(-abs(r - 0.24) * 20.0);
  float outerHorizon = exp(-abs(r - 0.88) * 18.0) * (0.65 + 0.35 * sin(ang * 4.0 - t * 2.5 + phase * 6.0));
  float centerVoid = smoothstep(0.12, 0.22, r);

  vec3 col = primary * (arms * 0.95 + outerHorizon * 1.25)
           + accent * (arms * 0.55 + photonRing * 1.15)
           + vec3(1.0) * photonRing * 0.28;
  float a = clamp((arms * 0.72 + photonRing * 0.9 + outerHorizon * 0.95) * centerVoid + photonRing * 0.5, 0.0, 1.0)
          * baseAlpha * smoothstep(1.0, 0.92, r);
  if (a < 0.004) discard;
  outColor = vec4(col, a);
}
`;

// --- POST-PROCESSING SHADERS (DUAL-KAWASE HDR BLOOM + GRAVITATIONAL LENSING & SHOCKWAVE DISTORTION) ---

export const BLOOM_PREFILTER_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec2 u_halfPixel;

void main() {
  // 4-tap Kawase downsample + soft luminance knee threshold so only luminous energy blooms
  vec3 c = texture(u_tex, v_uv - u_halfPixel).rgb
         + texture(u_tex, v_uv + u_halfPixel).rgb
         + texture(u_tex, v_uv + vec2(u_halfPixel.x, -u_halfPixel.y)).rgb
         + texture(u_tex, v_uv + vec2(-u_halfPixel.x, u_halfPixel.y)).rgb;
  c *= 0.25;

  float brightness = max(c.r, max(c.g, c.b));
  float threshold = 0.62;
  float knee = 0.28;
  float soft = clamp(brightness - threshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 0.0001);
  float contrib = max(soft, brightness - threshold) / max(brightness, 0.0001);

  outColor = vec4(c * max(0.0, contrib), 1.0);
}
`;

export const BLOOM_DOWNSAMPLE_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec2 u_halfPixel;

void main() {
  vec3 sum = texture(u_tex, v_uv).rgb * 4.0;
  sum += texture(u_tex, v_uv - u_halfPixel).rgb;
  sum += texture(u_tex, v_uv + u_halfPixel).rgb;
  sum += texture(u_tex, v_uv + vec2(u_halfPixel.x, -u_halfPixel.y)).rgb;
  sum += texture(u_tex, v_uv + vec2(-u_halfPixel.x, u_halfPixel.y)).rgb;
  outColor = vec4(sum * 0.125, 1.0);
}
`;

export const BLOOM_UPSAMPLE_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec2 u_halfPixel;

void main() {
  // 8-tap Dual-Kawase tent upsample for wide, silky halo with zero boxy artifacts
  vec3 sum = texture(u_tex, v_uv + vec2(-u_halfPixel.x * 2.0, 0.0)).rgb;
  sum += texture(u_tex, v_uv + vec2(u_halfPixel.x * 2.0, 0.0)).rgb;
  sum += texture(u_tex, v_uv + vec2(0.0, -u_halfPixel.y * 2.0)).rgb;
  sum += texture(u_tex, v_uv + vec2(0.0, u_halfPixel.y * 2.0)).rgb;
  sum += texture(u_tex, v_uv + vec2(-u_halfPixel.x, -u_halfPixel.y)).rgb * 2.0;
  sum += texture(u_tex, v_uv + vec2(u_halfPixel.x, -u_halfPixel.y)).rgb * 2.0;
  sum += texture(u_tex, v_uv + vec2(-u_halfPixel.x, u_halfPixel.y)).rgb * 2.0;
  sum += texture(u_tex, v_uv + vec2(u_halfPixel.x, u_halfPixel.y)).rgb * 2.0;
  outColor = vec4(sum / 12.0, 1.0);
}
`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_sceneTex;
uniform sampler2D u_bloomTex;
uniform float u_bloomIntensity;
uniform float u_aspect; // viewWidth / viewHeight

uniform int u_distortCount;
uniform vec4 u_distortPosRad[8]; // x: u, y: v, z: radiusU (in aspect-corrected space), w: unused
uniform vec4 u_distortParams[8]; // x: strength, y: mode (0=rift lensing, 1=explosion shockwave), z: progress

vec3 softFilmicToneMap(vec3 c) {
  // Preserves crisp 1:1 midtones while softly rolling off intense HDR additive overlap to white-hot
  vec3 x = max(vec3(0.0), c);
  vec3 aces = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
  float peak = max(x.r, max(x.g, x.b));
  float blend = smoothstep(0.75, 1.45, peak);
  return mix(x, aces, blend);
}

void main() {
  vec2 uv = v_uv;
  vec2 totalOffset = vec2(0.0);
  float chromaticAmt = 0.0;
  vec3 lensingGlow = vec3(0.0);

  for (int i = 0; i < 8; i++) {
    if (i >= u_distortCount) break;
    vec4 pr = u_distortPosRad[i];
    vec4 pm = u_distortParams[i];

    vec2 delta = uv - pr.xy;
    vec2 aspectDelta = vec2(delta.x * u_aspect, delta.y);
    float dist = length(aspectDelta);
    float rad = max(0.001, pr.z);
    if (dist >= rad || dist < 0.0001) continue;

    vec2 dir = aspectDelta / dist;
    float normD = dist / rad;

    if (pm.y < 0.5) {
      // Mode 0: Singularity Rift Gravitational Lensing (bends light around event horizon + cyan photon ring)
      float falloff = (1.0 - normD);
      float lens = falloff * falloff * pm.x;
      // Pull/twist UVs around the singularity core
      vec2 tang = vec2(-dir.y, dir.x);
      vec2 disp = (-dir * lens * 1.15 + tang * lens * 0.25);
      totalOffset += vec2(disp.x / u_aspect, disp.y);

      float einsteinRing = exp(-abs(normD - 0.34) * 18.0) * falloff;
      lensingGlow += vec3(0.28, 0.78, 1.0) * einsteinRing * 0.32;
    } else {
      // Mode 1: Expanding Explosion Shockwave Ripple (translucent blast wave + subtle edge dispersion)
      float wavePos = max(0.05, pm.z * 0.92);
      float band = abs(normD - wavePos);
      float wave = exp(-band * band * 115.0) * (1.0 - normD * 0.5);
      float dispMag = wave * pm.x;
      totalOffset += vec2((dir.x * dispMag) / u_aspect, dir.y * dispMag);
      chromaticAmt += wave * pm.x * 0.45;
    }
  }

  vec2 warpedUv = clamp(uv + totalOffset, vec2(0.001), vec2(0.999));

  vec3 sceneCol;
  if (chromaticAmt > 0.0004) {
    vec2 cShift = normalize(totalOffset + vec2(0.0001)) * min(0.0045, chromaticAmt);
    float r = texture(u_sceneTex, clamp(warpedUv + cShift, vec2(0.001), vec2(0.999))).r;
    float g = texture(u_sceneTex, warpedUv).g;
    float b = texture(u_sceneTex, clamp(warpedUv - cShift, vec2(0.001), vec2(0.999))).b;
    sceneCol = vec3(r, g, b);
  } else {
    sceneCol = texture(u_sceneTex, warpedUv).rgb;
  }

  vec3 color = sceneCol + lensingGlow;
  if (u_bloomIntensity > 0.005) {
    vec3 bloom = texture(u_bloomTex, warpedUv).rgb;
    color += bloom * u_bloomIntensity;
  }

  color = softFilmicToneMap(color);

  // Very subtle deep-space framing vignette
  vec2 vig = v_uv * 2.0 - 1.0;
  float vigMask = 1.0 - dot(vig, vig) * 0.07;
  color *= clamp(vigMask, 0.84, 1.0);

  outColor = vec4(color, 1.0);
}
`;

