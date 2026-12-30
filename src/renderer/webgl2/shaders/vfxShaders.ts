// src/renderer/webgl2/shaders/vfxShaders.ts
// Single GPU-instanced additive VFX shader for all 25 analytic HDR combat VFX modes (0..24):
// projectiles, beams, AOE fields, shockwave rings, muzzle flashes, sparks, flak, and proximity mines.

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
uniform float u_linearMode;

out vec4 outColor;

void main() {
  vec2 p = v_uv * 2.0 - 1.0;
  float mode = v_paramMode.y;
  bool isLin = u_linearMode > 0.5;
  vec3 primary = isLin ? pow(max(v_colorAlpha.rgb, vec3(0.0)), vec3(2.2)) : v_colorAlpha.rgb;
  vec3 accent = isLin ? pow(max(v_accentPhase.rgb, vec3(0.0)), vec3(2.2)) : v_accentPhase.rgb;
  float phase = v_accentPhase.a;
  float baseAlpha = v_colorAlpha.a;
  float hdrCore = isLin ? 2.45 : 1.0;
  float hdrHalo = isLin ? 0.82 : 1.0;

  // Mode 0: Tapered plasma / laser / rotary / artillery bolt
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
    vec3 col = primary * (halo * 1.15 * hdrHalo + body * 0.82) * ripple
             + hotCore * (spine * 0.95 + tipFlash * 0.68) * hdrCore;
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
    vec3 col = primary * (glow * 1.12 * hdrHalo + core * 0.95 * mix(1.0, 1.65, isLin ? 1.0 : 0.0))
             + rimHighlight * core * 0.48 * hdrCore;
    float a = clamp(core + glow, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.92, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 2: Soft radial additive glow orb
  if (mode < 2.5) {
    float d = length(p);
    if (d > 1.0) discard;
    float halo = exp(-d * 3.5);
    float core = smoothstep(0.32, 0.0, d);
    vec3 hotCore = mix(accent, vec3(1.0), 0.38);
    vec3 col = primary * halo * 1.12 * hdrHalo + hotCore * core * 0.78 * hdrCore;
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

    vec2 q = vec2(max(abs(p.x) - halfSeg, 0.0), p.y * 1.55);
    float lanceDist = length(q);
    float needle = smoothstep(0.36, 0.04, lanceDist) * (0.45 + 0.55 * headMask);
    float spine = smoothstep(0.14, 0.0, lanceDist) * headMask;
    float sheath = exp(-lanceDist * 3.0) * (0.35 + 0.65 * headMask);

    float wakeX = 0.72 - p.x;
    float cone = wakeX - abs(p.y) * 1.18;
    float chev1 = exp(-abs(cone - 0.10) * 14.0) * smoothstep(0.0, 0.08, wakeX) * smoothstep(1.35, 0.15, wakeX);
    float chev2 = exp(-abs(cone - 0.58) * 12.0) * smoothstep(0.25, 0.45, wakeX) * smoothstep(1.65, 0.55, wakeX) * 0.72;
    float chevMask = (chev1 + chev2) * smoothstep(1.0, 0.65, abs(p.y));

    vec3 hotCore = mix(accent, vec3(1.0), 0.45);
    vec3 col = primary * (sheath * 1.05 * hdrHalo + needle * 0.85 + chevMask * 1.35)
             + hotCore * (spine * 1.12 + chev1 * 0.45) * hdrCore;
    float a = clamp(sheath * 0.8 + needle * 0.85 + chevMask * 0.9, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.82, max(abs(p.x), abs(p.y)));
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 4: Explosive torpedo ordnance
  if (mode < 4.5) {
    float wx = (p.x - 0.38) / 0.44;
    float noseTaper = clamp(1.0 - max(0.0, wx) * 0.78, 0.14, 1.0);
    float bodyDist = length(vec2(max(abs(wx) - 0.35, 0.0), p.y / (0.36 * noseTaper)));
    float warheadBody = smoothstep(1.0, 0.25, bodyDist) * step(-0.08, p.x);
    float collar = exp(-abs(p.x - 0.26) * 16.0) * smoothstep(0.45, 0.05, abs(p.y));
    float noseBeacon = exp(-length(vec2((p.x - 0.62) * 2.2, p.y * 2.6)) * 4.5);

    float tailT = clamp((0.08 - p.x) / 1.05, 0.0, 1.0);
    float flicker = 0.82 + 0.18 * sin(u_time * 42.0 + phase * 13.0 + p.x * 14.0);
    float plumeHalfW = mix(0.26, 0.04, tailT) * (0.9 + 0.15 * flicker);
    float plumeMask = smoothstep(plumeHalfW * 2.2, 0.0, abs(p.y)) * (1.0 - tailT) * smoothstep(0.14, -0.04, p.x);
    float plumeCore = smoothstep(plumeHalfW * 0.9, 0.0, abs(p.y)) * pow(1.0 - tailT, 1.4) * smoothstep(0.10, -0.02, p.x);

    float aura = exp(-length(vec2(p.x * 0.85, p.y * 1.35)) * 2.8) * 0.72;

    vec3 hotExhaust = mix(accent, vec3(1.0), 0.35);
    vec3 col = primary * (aura * 1.05 * hdrHalo + warheadBody * 0.95 + collar * 1.1 + plumeMask * 0.55)
             + hotExhaust * (plumeCore * 1.12 * flicker + noseBeacon * 0.95) * hdrCore;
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

    float arc1 = sin(ang * 5.0 + u_time * 16.0 + phase * 6.2831 + sin(r * 14.0 - u_time * 24.0) * 1.4);
    float arc2 = cos(ang * 7.0 - u_time * 21.0 + phase * 11.0 + cos(r * 11.0) * 1.2);
    float bolts = pow(max(0.0, abs(arc1) * 0.6 + abs(arc2) * 0.4), 5.0) * smoothstep(0.96, 0.25, r) * smoothstep(0.08, 0.24, r);
    float empRing = exp(-abs(r - (0.68 + 0.08 * sin(u_time * 12.0 + phase * 6.0))) * 16.0) * (0.5 + 0.5 * sin(ang * 4.0 + u_time * 9.0));

    vec3 hotArc = mix(accent, vec3(1.0), 0.42);
    vec3 col = primary * (halo * 1.05 * hdrHalo + orb * 0.8 + empRing * 1.1)
             + hotArc * (bolts * 1.25 + smoothstep(0.2, 0.0, r) * 0.85) * hdrCore;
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

    vec2 ap = abs(rp);
    float hexD = max(ap.x * 0.866025 + ap.y * 0.5, ap.y);
    float crystal = smoothstep(0.56, 0.14, hexD);
    float facetRim = exp(-abs(hexD - 0.50) * 18.0);
    float ang = atan(rp.y, rp.x);
    float spikes = pow(max(0.0, cos(ang * 3.0) * cos(ang * 3.0)), 6.0) * smoothstep(0.92, 0.18, r);
    float factionHalo = exp(-r * 2.8);

    vec3 iceCore = mix(accent, vec3(1.0), 0.38);
    vec3 col = primary * (factionHalo * 1.08 * hdrHalo + facetRim * 0.95)
             + iceCore * (crystal * 0.78 + spikes * 1.05) * mix(1.0, 1.75, isLin ? 1.0 : 0.0);
    float a = clamp(factionHalo * 0.82 + crystal * 0.85 + spikes * 0.75, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.76, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 7: Sabotage stealth phase-dart
  if (mode < 7.5) {
    float chevron = abs(p.y) - (0.68 - p.x) * 0.52;
    float edge = exp(-abs(chevron) * 13.0) * smoothstep(-0.85, 0.65, p.x) * smoothstep(0.88, 0.52, p.x);
    float shimmer = 0.7 + 0.3 * sin(p.x * 24.0 - u_time * 30.0 + phase * 6.0);
    float rimGlow = exp(-abs(chevron) * 4.5) * 0.55 * smoothstep(-0.95, 0.72, p.x);
    vec3 col = primary * (rimGlow * 1.1 * hdrHalo + edge * 1.25) * shimmer
             + accent * edge * 0.72 * mix(1.0, 1.8, isLin ? 1.0 : 0.0);
    float a = clamp((rimGlow + edge) * shimmer, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.75, max(abs(p.x), abs(p.y)));
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 8: Continuous Capital / Flagship Beam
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
    vec3 col = primary * (halo * 1.05 * hdrHalo + body * 0.85) * pulse
             + hotCore * (spine * 1.05 + (strand1 + strand2) * 0.62) * hdrCore;
    float a = clamp(halo * 0.88 + body * 0.7 + (strand1 + strand2) * 0.4, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.72, dist);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 9: Volumetric Cryo Flak Cloud AOE
  if (mode < 9.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);
    float t = u_time;

    float swirlA = sin(ang * 3.0 + r * 5.5 - t * 1.6 + phase * 6.2831);
    float swirlB = cos(ang * 5.0 - r * 7.2 + t * 1.15 + phase * 3.7);
    float mist = 0.5 + 0.28 * swirlA + 0.22 * swirlB;
    float vaporBody = smoothstep(0.96, 0.12, r) * (0.34 + 0.48 * mist);

    float rotAng = ang + t * 0.35 + phase;
    float hexVeins = pow(max(0.0, abs(cos(rotAng * 3.0))), 8.0) * smoothstep(0.88, 0.22, r) * smoothstep(0.08, 0.28, r);
    float innerRing = exp(-abs(r - 0.52 - 0.04 * swirlA) * 18.0) * (0.45 + 0.55 * mist);

    float rimDist = abs(r - 0.90);
    float rimCore = exp(-rimDist * 26.0);
    float rimHalo = exp(-rimDist * 9.0) * 0.55;
    float arcSegs = 0.58 + 0.42 * smoothstep(-0.15, 0.25, sin(ang * 6.0 - t * 1.4 + phase * 6.2831));

    vec3 frostCol = mix(accent, primary, 0.36);
    vec3 col = frostCol * (vaporBody * 0.62 + hexVeins * 0.55 + innerRing * 0.42) * hdrHalo
             + primary * (rimCore * 1.35 * arcSegs * mix(1.0, 1.55, isLin ? 1.0 : 0.0) + rimHalo * 0.8 * hdrHalo)
             + mix(accent, vec3(1.0), 0.4) * hexVeins * 0.45;
    float a = clamp(vaporBody * 0.62 + innerRing * 0.4 + hexVeins * 0.4 + rimCore * 0.95 * arcSegs + rimHalo * 0.55, 0.0, 1.0)
            * baseAlpha * smoothstep(1.0, 0.94, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 10: Swirling Graviton Vortex / Wormhole Event Horizon AOE
  if (mode < 10.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);
    float t = u_time;

    float spiralWave = 0.5 + 0.5 * sin(ang * 3.0 + 7.2 * log(max(r, 0.045)) + t * 4.8 + phase * 6.2831);
    float arms = pow(spiralWave, 2.4) * smoothstep(0.95, 0.28, r) * smoothstep(0.14, 0.30, r);
    float photonRing = exp(-abs(r - 0.24) * 20.0);
    float outerHorizon = exp(-abs(r - 0.88) * 18.0) * (0.65 + 0.35 * sin(ang * 4.0 - t * 2.5 + phase * 6.0));
    float centerVoid = smoothstep(0.12, 0.22, r);

    vec3 col = primary * (arms * 0.92 * hdrHalo + outerHorizon * 1.25)
             + accent * (arms * 0.55 * hdrHalo + photonRing * 1.25 * hdrCore)
             + vec3(1.0) * photonRing * 0.36 * hdrCore;
    float a = clamp((arms * 0.72 + photonRing * 0.9 + outerHorizon * 0.95) * centerVoid + photonRing * 0.5, 0.0, 1.0)
            * baseAlpha * smoothstep(1.0, 0.92, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 11: Kit ProjStyle 1 — HyperLance (razor needle + twin swept Mach fins)
  if (mode < 11.5) {
    float aspect = max(1.6, v_paramMode.x);
    float halfSeg = max(0.0, 1.0 - (1.0 / aspect));
    float headMask = smoothstep(-0.98, 0.82, p.x);
    vec2 q = vec2(max(abs(p.x) - halfSeg, 0.0), p.y * 2.15);
    float dist = length(q);
    float needle = smoothstep(0.32, 0.02, dist) * (0.4 + 0.6 * headMask);
    float spine = smoothstep(0.11, 0.0, dist) * headMask;
    float sheath = exp(-dist * 3.4) * (0.35 + 0.65 * headMask);
    float fin = exp(-abs(abs(p.y) - (0.62 - p.x) * 0.42) * 16.0) * smoothstep(0.70, 0.15, p.x) * smoothstep(-0.65, 0.25, p.x);
    vec3 hotCore = mix(accent, vec3(1.0), 0.5);
    vec3 col = primary * (sheath * 1.15 * hdrHalo + needle * 0.95 + fin * 1.25)
             + hotCore * (spine * 1.25 + fin * 0.45) * hdrCore;
    float a = clamp(sheath * 0.82 + needle * 0.9 + fin * 0.85, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.80, max(abs(p.x), abs(p.y)));
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 12: Kit ProjStyle 2 — PlasmaOrb (turbulent swirling superheated plasma sphere)
  if (mode < 12.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);
    float swirl = 0.5 + 0.5 * sin(ang * 4.0 + r * 9.0 - u_time * 16.0 + phase * 6.2831);
    float corona = exp(-r * 2.6) * (0.72 + 0.42 * swirl);
    float body = smoothstep(0.56, 0.12, r);
    float core = smoothstep(0.28, 0.0, r);
    vec3 hotCore = mix(accent, vec3(1.0), 0.46);
    vec3 col = primary * (corona * 1.15 * hdrHalo + body * 0.85) + hotCore * (core * 1.2 + swirl * body * 0.35) * hdrCore;
    float a = clamp(corona * 0.85 + body * 0.82 + core * 0.65, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.72, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 13: Kit ProjStyle 3 — ArcLightning (crackling jagged lightning dart)
  if (mode < 13.5) {
    float tStep = floor(u_time * 30.0);
    float seg = floor((p.x + 1.0) * 6.0);
    float j0 = fract(sin(dot(vec2(seg, tStep + phase * 13.0), vec2(127.1, 311.7))) * 43758.5453) - 0.5;
    float j1 = fract(sin(dot(vec2(seg + 1.0, tStep + phase * 13.0), vec2(127.1, 311.7))) * 43758.5453) - 0.5;
    float offset = mix(j0, j1, fract((p.x + 1.0) * 6.0)) * 0.52 * (1.0 - abs(p.x) * 0.45);
    float d = abs(p.y - offset);
    float bolt = exp(-d * 14.0);
    float halo = exp(-d * 3.8);
    float endMask = smoothstep(1.0, 0.72, abs(p.x));
    vec3 hotArc = mix(accent, vec3(1.0), 0.55);
    vec3 col = primary * halo * 1.15 * hdrHalo + hotArc * bolt * 1.35 * hdrCore;
    float a = clamp(halo * 0.8 + bolt * 0.95, 0.0, 1.0) * endMask * baseAlpha;
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 14: Kit ProjStyle 4 — PhaseBlade (sweeping energy crescent arc)
  if (mode < 14.5) {
    vec2 bp = vec2(p.x + 0.18, p.y);
    float r = length(bp);
    float outerArc = exp(-abs(r - 0.72) * 14.0) * smoothstep(-0.12, 0.35, bp.x);
    float innerFade = exp(-abs(r - 0.62) * 5.2) * smoothstep(-0.22, 0.45, bp.x) * 0.68;
    float tipTaper = smoothstep(1.0, 0.65, abs(p.y));
    vec3 hotEdge = mix(accent, vec3(1.0), 0.42);
    vec3 col = primary * (innerFade * 1.15 * hdrHalo + outerArc * 0.95) + hotEdge * outerArc * 1.05 * hdrCore;
    float a = clamp((outerArc + innerFade) * tipTaper, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.82, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 15: Kit ProjStyle 5 — GlitchBolt (quantized digital pixel bolt)
  if (mode < 15.5) {
    vec2 cell = floor((p * vec2(5.5, 3.2)) + 0.5);
    float tStep = floor(u_time * 18.0);
    float rnd = fract(sin(dot(cell + vec2(tStep, phase * 17.0), vec2(127.1, 311.7))) * 43758.5453);
    float tear = (rnd - 0.5) * 0.24 * step(0.58, rnd);
    vec2 qp = vec2(p.x, p.y + tear);
    float box = smoothstep(0.95, 0.35, abs(qp.x)) * smoothstep(0.55, 0.08, abs(qp.y));
    float core = step(abs(qp.y), 0.20) * smoothstep(0.9, -0.5, qp.x) * (0.65 + 0.35 * step(0.35, rnd));
    vec3 hotGlitch = mix(accent, vec3(1.0), 0.38);
    vec3 col = primary * box * 1.15 * hdrHalo + hotGlitch * core * 1.2 * hdrCore;
    float a = clamp(box * 0.85 + core * 0.65, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.8, max(abs(p.x), abs(p.y)));
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 16: Kit MuzzleStyle 1 — Starburst (6-point crisp muzzle cross-star)
  if (mode < 16.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);
    float rays = pow(abs(cos(ang * 3.0)), 8.0) * smoothstep(1.0, 0.08, r);
    float rays2 = pow(abs(sin(ang * 3.0)), 14.0) * smoothstep(0.75, 0.05, r) * 0.65;
    float core = smoothstep(0.34, 0.0, r);
    float halo = exp(-r * 3.8) * 0.72;
    vec3 hotCore = mix(accent, vec3(1.0), 0.52);
    vec3 col = primary * (halo * 1.1 * hdrHalo + (rays + rays2) * 1.15) + hotCore * (core * 1.1 + rays * 0.55) * hdrCore;
    float a = clamp(halo + core * 0.85 + (rays + rays2) * 0.9, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.78, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 17: Kit MuzzleStyle 2 — RingPulse (muzzle shock-ring + core flash)
  if (mode < 17.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float ring = exp(-abs(r - 0.68) * 16.0);
    float core = smoothstep(0.34, 0.0, r);
    float halo = exp(-r * 3.4) * 0.55;
    vec3 hotCore = mix(accent, vec3(1.0), 0.45);
    vec3 col = primary * (ring * 1.25 + halo * hdrHalo) + hotCore * (core * 1.15 + ring * 0.35) * hdrCore;
    float a = clamp(ring * 0.92 + core * 0.85 + halo * 0.6, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.85, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 18: Kit MuzzleStyle 3 — PlasmaFlare (directional forward plasma cone flare)
  if (mode < 18.5) {
    float coneX = (p.x + 0.55) * 0.65;
    float coneWidth = max(0.08, 0.14 + max(0.0, coneX) * 0.75);
    float cone = smoothstep(coneWidth, 0.0, abs(p.y)) * smoothstep(-0.65, -0.15, p.x) * smoothstep(1.0, -0.1, p.x);
    float core = exp(-length(vec2(p.x + 0.25, p.y * 1.4)) * 4.2);
    vec3 hotCore = mix(accent, vec3(1.0), 0.48);
    vec3 col = primary * cone * 1.25 * hdrHalo + hotCore * (core * 1.2 + cone * 0.35) * hdrCore;
    float a = clamp(cone * 0.9 + core * 0.85, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.78, max(abs(p.x), abs(p.y)));
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 19: Flak 8-spike radial airburst flash (param = age 0..1)
  if (mode < 19.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float age = clamp(v_paramMode.x, 0.0, 1.0);
    float ang = atan(p.y, p.x) + phase * 6.2831;
    float spike8 = pow(abs(cos(ang * 4.0)), 6.0);
    float spikeSub = pow(abs(sin(ang * 4.0)), 10.0) * 0.55;
    float reach = mix(0.28, 0.98, age);
    float spikeMask = (spike8 + spikeSub) * smoothstep(reach + 0.15, 0.05, r) * smoothstep(0.04, 0.18, r);
    float flashCore = exp(-r * mix(2.6, 5.5, age)) * (1.0 - age * 0.65);
    float blastRing = exp(-abs(r - reach * 0.86) * 16.0) * (1.0 - age * 0.5);
    vec3 hotCol = mix(accent, vec3(1.0), 0.52);
    vec3 col = primary * (spikeMask * 1.25 + blastRing * 1.15) * hdrHalo
             + hotCol * (flashCore * 1.25 + spikeMask * 0.45) * hdrCore;
    float a = clamp(spikeMask * 0.9 + flashCore * 0.85 + blastRing * 0.8, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.82, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 20: Jagged 1D-noise EMP / chain lightning filament (phase = time seed)
  if (mode < 20.5) {
    float tStep = floor(u_time * 28.0);
    float seg = floor((p.x + 1.0) * 8.0);
    float fracX = fract((p.x + 1.0) * 8.0);
    float n0 = fract(sin(dot(vec2(seg, tStep + phase * 31.0), vec2(127.1, 311.7))) * 43758.5453) - 0.5;
    float n1 = fract(sin(dot(vec2(seg + 1.0, tStep + phase * 31.0), vec2(127.1, 311.7))) * 43758.5453) - 0.5;
    float env = 1.0 - p.x * p.x;
    float yOff = mix(n0, n1, fracX) * 0.68 * env;
    float dMain = abs(p.y - yOff);
    float dBranch = abs(p.y + yOff * 0.65 - 0.12 * sin(p.x * 14.0 + u_time * 30.0));
    float bolt = exp(-dMain * 18.0) + exp(-dBranch * 22.0) * 0.45;
    float halo = exp(-dMain * 4.2) * 0.72;
    float endFade = smoothstep(1.0, 0.75, abs(p.x));
    vec3 hotArc = mix(accent, vec3(1.0), 0.58);
    vec3 col = primary * halo * 1.15 * hdrHalo + hotArc * bolt * 1.35 * hdrCore;
    float a = clamp(bolt * 0.95 + halo * 0.75, 0.0, 1.0) * endFade * baseAlpha;
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 21: Plasma / corrosive dual-frequency scrolling caustic pool
  if (mode < 21.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float t = u_time;
    vec2 uv1 = p * 4.2 + vec2(t * 0.65, -t * 0.48) + phase * 5.0;
    vec2 uv2 = p * 7.5 + vec2(-t * 0.85, t * 0.62) - phase * 3.1;
    float c1 = sin(uv1.x + sin(uv1.y * 1.3)) * cos(uv1.y + cos(uv1.x * 1.1));
    float c2 = sin(uv2.x * 1.2 - cos(uv2.y)) * cos(uv2.y * 1.1 + sin(uv2.x));
    float caustic = pow(clamp(0.5 + 0.32 * c1 + 0.28 * c2, 0.0, 1.0), 2.2);
    float pool = smoothstep(0.96, 0.18, r) * (0.32 + 0.68 * caustic);
    float rim = exp(-abs(r - 0.88) * 18.0) * (0.65 + 0.35 * caustic);
    vec3 hotCaustic = mix(accent, vec3(1.0), 0.32);
    vec3 col = primary * (pool * 0.85 * hdrHalo + rim * 1.15)
             + hotCaustic * (caustic * pool * 0.95 + rim * 0.45) * hdrCore;
    float a = clamp(pool * 0.78 + rim * 0.85, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.92, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 22: EMP static interference disc with concentric scan rings
  if (mode < 22.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float ang = atan(p.y, p.x);
    float t = u_time;
    float scanWave = fract(r * 3.5 - t * 1.15 + phase);
    float rings = exp(-abs(scanWave - 0.5) * 16.0) * smoothstep(0.95, 0.12, r);
    float scanline = 0.65 + 0.35 * sin(p.y * 38.0 + t * 24.0);
    float staticNoise = fract(sin(dot(floor(p * 18.0) + floor(t * 20.0), vec2(12.9898, 78.233))) * 43758.5453);
    float glitch = step(0.84, staticNoise) * smoothstep(0.92, 0.15, r) * 0.55;
    float sweep = pow(max(0.0, cos(ang * 2.0 - t * 2.4 + phase * 6.2831)), 6.0) * smoothstep(0.95, 0.2, r) * 0.45;
    float body = smoothstep(0.96, 0.15, r) * 0.24 * scanline;
    vec3 col = primary * (body + rings * 0.92 + sweep) * hdrHalo
             + mix(accent, vec3(1.0), 0.35) * (rings * 0.55 + glitch * 1.1) * hdrCore;
    float a = clamp(body + rings * 0.72 + glitch * 0.6 + sweep * 0.5, 0.0, 1.0) * baseAlpha * smoothstep(1.0, 0.92, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 23: Nanite repair cloud with rising procedural micro-crosses/hexes
  if (mode < 23.5) {
    float r = length(p);
    if (r > 1.0) discard;
    float t = u_time;
    vec2 gridP = p * 5.5 + vec2(0.0, t * 0.85 + phase * 4.0);
    vec2 cellId = floor(gridP);
    vec2 cellUv = fract(gridP) - 0.5;
    float cellRnd = fract(sin(dot(cellId, vec2(127.1, 311.7))) * 43758.5453);
    float crossH = smoothstep(0.09, 0.03, abs(cellUv.y)) * smoothstep(0.26, 0.18, abs(cellUv.x));
    float crossV = smoothstep(0.09, 0.03, abs(cellUv.x)) * smoothstep(0.26, 0.18, abs(cellUv.y));
    float microCross = max(crossH, crossV) * step(0.42, cellRnd) * (0.55 + 0.45 * sin(t * 5.0 + cellRnd * 12.0));
    float mist = smoothstep(0.95, 0.12, r) * (0.30 + 0.18 * sin(r * 7.0 - t * 2.2 + phase * 6.0));
    float innerRim = exp(-abs(r - 0.84) * 16.0) * 0.65;
    vec3 col = primary * (mist * 0.88 + innerRim) * hdrHalo
             + mix(accent, vec3(1.0), 0.35) * microCross * smoothstep(0.92, 0.15, r) * 1.25 * hdrCore;
    float a = clamp(mist * 0.65 + microCross * 0.85 * smoothstep(0.92, 0.15, r) + innerRim * 0.5, 0.0, 1.0)
            * baseAlpha * smoothstep(1.0, 0.92, r);
    if (a < 0.004) discard;
    outColor = vec4(col, a);
    return;
  }

  // Mode 24: Proximity mine core + rotating segmented trigger-radius ring (param >= 0.5 = armed)
  float r = length(p);
  if (r > 1.0) discard;
  float armed = step(0.5, v_paramMode.x);
  float ang = atan(p.y, p.x);
  float t = u_time;
  float rot = ang + t * mix(0.6, 1.8, armed) + phase * 6.2831;
  float segs = smoothstep(-0.1, 0.15, sin(rot * 6.0));
  float trigRing = exp(-abs(r - 0.88) * 22.0) * segs;
  float blink = 0.55 + 0.45 * sin(t * mix(4.0, 12.0, armed) + phase * 6.2831);
  float mineCore = smoothstep(0.18, 0.04, r);
  float mineHalo = exp(-r * 6.5) * blink;
  float sweepGlow = smoothstep(0.88, 0.15, r) * 0.14 * armed;
  vec3 coreCol = mix(primary, accent, armed);
  vec3 col = primary * (trigRing * 1.05 + sweepGlow) * hdrHalo
           + coreCol * (mineHalo * 1.1 + mineCore * 1.35 * blink) * hdrCore;
  float a = clamp(trigRing * 0.88 + mineCore * 0.95 + mineHalo * 0.75 + sweepGlow, 0.0, 1.0)
          * baseAlpha * smoothstep(1.0, 0.93, r);
  if (a < 0.004) discard;
  outColor = vec4(col, a);
}
`;
