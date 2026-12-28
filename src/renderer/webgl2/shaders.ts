// src/renderer/webgl2/shaders.ts
// High-performance GLSL ES 3.00 shaders for Fleet's Mercy Ultra WebGL2 Renderer:
//  1. Ultra-Fast Backdrop Shader (linear-space nebula wash + anti-aliased grid/border)
//  2. GPU Point-Sprite Parallax Starfield (1 draw call for 260 spectral stars + HDR hero glints)
//  3. Unlit Textured Sprite Shader (linear-space soft nebulas/gas giants/rifts)
//  4. Normal-Mapped Cook-Torrance GGX Lit Sprite Shader (solid EnvObjects + 32-light std140 UBO)
//  5. Instanced PBR Ship Shader (TEXTURE_2D_ARRAY diffuse/normal/ORM + 32-light UBO + HDR emissive + livery paint)
//  6. Additive Textured Sprite Shader (HDR thruster plumes)
//  7. Instanced Analytic VFX Shader (1 drawArraysInstanced call for all 11 HDR combat VFX modes)
//  8. Post-Processing: 13-tap Karis-average HDR Bloom Prefilter, Dual-Kawase Pyramid, AgX + FXAA 3.11 + Dither Composite

import { COSMETIC_KIT_LIVERY_GLSL } from './cosmeticKitLut';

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
uniform float u_linearMode;

void main() {
  vec4 s = texture(u_diffuse, v_uv);
  float a = s.a * u_alpha;
  if (a < 0.01) discard;
  vec3 rgb = u_linearMode > 0.5 ? pow(max(s.rgb, vec3(0.0)), vec3(2.2)) : s.rgb;
  outColor = vec4(rgb, a);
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
uniform float u_unlitMix;      // 0.0 = full normal-mapped, 0.55 = solid env object
uniform vec3 u_rimColor;       // sRGB faction/atmosphere rim tint
uniform float u_rimStrength;
uniform float u_specStrength;
uniform float u_linearMode;

layout(std140) uniform LightsBlock {
  vec4 u_lightMeta;       // x: float(lightCount)
  vec4 u_lightPosRad[32]; // xy: worldPos, z: radius, w: heightZ
  vec4 u_lightColor[32];  // rgb: linear color * intensity, w: unused
};

const float PI = 3.14159265359;

float distributionGGX(float NdotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

float geometrySchlickGGX(float NdotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) * 0.125;
  return NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
}

float geometrySmith(float NdotV, float NdotL, float roughness) {
  return geometrySchlickGGX(NdotV, roughness) * geometrySchlickGGX(NdotL, roughness);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 evalCookTorrance(
  vec3 N,
  vec3 V,
  vec3 L,
  vec3 radiance,
  vec3 albedo,
  vec3 F0,
  float roughness,
  float metallic,
  float wrap
) {
  float rawNdotL = dot(N, L);
  float NdotL = max(0.0, (rawNdotL + wrap) / (1.0 + wrap));
  if (NdotL <= 0.0001) return vec3(0.0);

  vec3 H = normalize(V + L);
  float NdotV = max(dot(N, V), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float HdotV = max(dot(H, V), 0.0);
  float specNdotL = max(rawNdotL, 0.0);

  float D = distributionGGX(NdotH, roughness);
  float G = geometrySmith(NdotV, max(specNdotL, 0.001), roughness);
  vec3 F = fresnelSchlick(HdotV, F0);

  vec3 spec = (D * G * F) / max(4.0 * NdotV * max(specNdotL, 0.05), 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
  vec3 diff = kD * albedo / PI;

  return (diff * NdotL + spec * specNdotL * u_specStrength) * radiance;
}

void main() {
  vec4 diffSample = texture(u_diffuse, v_uv);
  float alpha = diffSample.a * u_alpha;
  if (alpha < 0.01) discard;

  vec3 albedo = pow(max(diffSample.rgb, vec3(0.0)), vec3(2.2));

  vec3 localN = texture(u_normal, v_uv).rgb * 2.0 - 1.0;
  vec3 worldN = normalize(vec3(
    localN.x * u_rot.x - localN.y * u_rot.y,
    localN.x * u_rot.y + localN.y * u_rot.x,
    max(0.12, localN.z)
  ));

  float lum = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
  float specMask = smoothstep(0.04, 0.58, lum);
  float metallic = mix(0.22, 0.78, specMask) * clamp(u_specStrength, 0.0, 1.0);
  float roughness = clamp(mix(0.68, 0.26, specMask), 0.16, 0.92);
  vec3 F0 = mix(vec3(0.04), albedo, metallic);

  vec3 viewDir = vec3(0.0, 0.0, 1.0);

  vec3 sunDir = normalize(vec3(-0.55, -0.48, 0.68));
  vec3 sunRadiance = vec3(2.85, 2.68, 2.42);
  vec3 Lo = evalCookTorrance(worldN, viewDir, sunDir, sunRadiance, albedo, F0, roughness, metallic, 0.22);

  vec3 fillDir = normalize(vec3(0.60, 0.52, 0.60));
  vec3 fillRadiance = vec3(0.46, 0.72, 1.15);
  Lo += evalCookTorrance(worldN, viewDir, fillDir, fillRadiance, albedo, F0, roughness, metallic, 0.25);

  float hemiT = clamp(worldN.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 hemiAmbient = mix(vec3(0.055, 0.075, 0.12), vec3(0.16, 0.20, 0.28), hemiT);
  vec3 ambient = albedo * hemiAmbient * (1.0 - metallic * 0.45) + F0 * hemiAmbient * 0.55;

  int lightCount = int(u_lightMeta.x + 0.5);
  for (int i = 0; i < 32; i++) {
    if (i >= lightCount) break;
    vec4 lp = u_lightPosRad[i];
    vec2 toL = lp.xy - v_worldPos;
    float distSq = dot(toL, toL);
    float rad = lp.z;
    if (distSq >= rad * rad) continue;

    float dist = sqrt(distSq);
    float att = 1.0 - (dist / rad);
    att = att * att;

    vec3 lDir = normalize(vec3(toL, lp.w));
    vec3 lRadiance = u_lightColor[i].rgb * (att * 3.1);
    Lo += evalCookTorrance(worldN, viewDir, lDir, lRadiance, albedo, F0, roughness, metallic, 0.18);
  }

  float fresnel = pow(1.0 - clamp(worldN.z, 0.0, 1.0), 2.4);
  vec3 rimLin = pow(max(u_rimColor, vec3(0.0)), vec3(2.2));
  vec3 rim = rimLin * fresnel * u_rimStrength * 0.85;

  vec3 litColor = ambient + Lo + rim;
  vec3 finalRgb = mix(litColor, albedo, u_unlitMix);

  if (u_linearMode < 0.5) {
    finalRgb = finalRgb / (finalRgb + vec3(1.0));
    finalRgb = pow(clamp(finalRgb, 0.0, 1.0), vec3(1.0 / 2.2));
  }

  outColor = vec4(finalRgb, alpha);
}
`;

// --- SINGLE-DRAW-CALL INSTANCED PBR SHIP SHADER (TEXTURE_2D_ARRAY + 32-LIGHT UBO) ---

export const INSTANCED_SHIP_VS = `#version 300 es
layout(location = 0) in vec2 a_pos;
layout(location = 1) in vec2 a_uv;
layout(location = 2) in vec4 a_posSize;            // xy: worldPos, z: size, w: layerIndex (0..18)
layout(location = 3) in vec4 a_rotBankFlashDamage; // x: cosR, y: sinR, z: bankRad, w: hitFlash (+char packed)
layout(location = 4) in vec4 a_factionPrimary;     // rgb: sRGB faction/livery primary, a: alpha
layout(location = 5) in vec4 a_emissiveOverride;   // rgb: sRGB emissive override (0 = use albedo), a: cloakAmount

uniform vec2 u_viewSize;
uniform vec3 u_cam; // xy: camPos, z: zoom

out vec2 v_uv;
out vec2 v_worldPos;
out float v_layer;
flat out float v_orient;
out vec4 v_rotBankFlashDamage;
out vec4 v_factionPrimary;
out vec4 v_emissiveOverride;

void main() {
  float size = a_posSize.z;
  float packedLayer = a_posSize.w;
  float orientIdx = floor(packedLayer / 256.0 + 0.001);
  float layer = packedLayer - orientIdx * 256.0;
  float cosR = a_rotBankFlashDamage.x;
  float sinR = a_rotBankFlashDamage.y;
  float bankRad = a_rotBankFlashDamage.z;

  // 2.5D roll foreshortening along ship's true heading-local wing axis (+X = nose, +Y = wing)
  vec2 local = vec2(a_pos.x * size, a_pos.y * size * cos(bankRad));
  vec2 rotated = vec2(
    local.x * cosR - local.y * sinR,
    local.x * sinR + local.y * cosR
  );
  vec2 world = a_posSize.xy + rotated;

  vec2 screenPx = (world - u_cam.xy) * u_cam.z + u_viewSize * 0.5;
  vec2 ndc = vec2(
    (screenPx.x / u_viewSize.x) * 2.0 - 1.0,
    1.0 - (screenPx.y / u_viewSize.y) * 2.0
  );
  gl_Position = vec4(ndc, 0.0, 1.0);

  vec2 uv = a_uv;
  if (orientIdx > 2.5) {
    uv = vec2(1.0 - a_uv.y, a_uv.x);
  } else if (orientIdx > 1.5) {
    uv = vec2(1.0 - a_uv.x, 1.0 - a_uv.y);
  } else if (orientIdx > 0.5) {
    uv = vec2(a_uv.y, 1.0 - a_uv.x);
  }
  v_uv = uv;
  v_worldPos = world;
  v_layer = layer;
  v_orient = orientIdx;
  v_rotBankFlashDamage = a_rotBankFlashDamage;
  v_factionPrimary = a_factionPrimary;
  v_emissiveOverride = a_emissiveOverride;
}
`;

export const INSTANCED_SHIP_FS = `#version 300 es
precision highp float;
precision highp sampler2DArray;

in vec2 v_uv;
in vec2 v_worldPos;
in float v_layer;
flat in float v_orient;
in vec4 v_rotBankFlashDamage;
in vec4 v_factionPrimary;
in vec4 v_emissiveOverride;

out vec4 outColor;

uniform sampler2DArray u_diffuseArr;
uniform sampler2DArray u_normalArr;
uniform sampler2DArray u_ormArr;
uniform sampler2D u_cosmeticLut;
uniform sampler2DArray u_patternAtlas;
uniform float u_time;
uniform float u_linearMode;
uniform int uPbrQuality; // 0 = albedo only, 1 = albedo + normal + ORM livery, 2 = full PBR + ORM

layout(std140) uniform LightsBlock {
  vec4 u_lightMeta;       // x: float(lightCount)
  vec4 u_lightPosRad[32]; // xy: worldPos, z: radius, w: heightZ
  vec4 u_lightColor[32];  // rgb: linear color * intensity, w: unused
};

${COSMETIC_KIT_LIVERY_GLSL}

const float PI = 3.14159265359;

float distributionGGX(float NdotH, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

float geometrySchlickGGX(float NdotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) * 0.125;
  return NdotV / max(NdotV * (1.0 - k) + k, 0.0001);
}

float geometrySmith(float NdotV, float NdotL, float roughness) {
  return geometrySchlickGGX(NdotV, roughness) * geometrySchlickGGX(NdotL, roughness);
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 evalCookTorrance(
  vec3 N,
  vec3 V,
  vec3 L,
  vec3 radiance,
  vec3 albedo,
  vec3 F0,
  float roughness,
  float metallic,
  float wrap
) {
  float rawNdotL = dot(N, L);
  float NdotL = max(0.0, (rawNdotL + wrap) / (1.0 + wrap));
  if (NdotL <= 0.0001) return vec3(0.0);

  vec3 H = normalize(V + L);
  float NdotV = max(dot(N, V), 0.001);
  float NdotH = max(dot(N, H), 0.0);
  float HdotV = max(dot(H, V), 0.0);
  float specNdotL = max(rawNdotL, 0.0);

  float D = distributionGGX(NdotH, roughness);
  float G = geometrySmith(NdotV, max(specNdotL, 0.001), roughness);
  vec3 F = fresnelSchlick(HdotV, F0);

  vec3 spec = (D * G * F) / max(4.0 * NdotV * max(specNdotL, 0.05), 0.001);
  vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
  vec3 diff = kD * albedo / PI;

  return (diff * NdotL + spec * specNdotL) * radiance;
}

void main() {
  vec3 uvw = vec3(v_uv, v_layer);
  vec4 diffSample = texture(u_diffuseArr, uvw);
  float alpha = diffSample.a * v_factionPrimary.a;
  if (alpha < 0.01) discard;

  // Unpack progressive hull damage char (integer 0..15) and 45ms hit-flash (fractional 0..0.99)
  float packedDmgFlash = max(v_rotBankFlashDamage.w, 0.0);
  float hullDamage = clamp(floor(packedDmgFlash) / 15.0, 0.0, 1.0);
  float hitFlash = clamp(fract(packedDmgFlash) / 0.99, 0.0, 1.0);

  // Decode sRGB albedo + faction primary into linear space
  vec3 baseAlbedo = pow(max(diffSample.rgb, vec3(0.0)), vec3(2.2));
  vec3 factionLin = pow(max(v_factionPrimary.rgb, vec3(0.0)), vec3(2.2));

  // Low PBR tier (uPbrQuality == 0): albedo-only fast path (skips ORM, normal map & GGX loops)
  if (uPbrQuality <= 0) {
    vec3 albedoLow = baseAlbedo;
    if (hullDamage > 0.01) {
      albedoLow *= (1.0 - hullDamage * 0.45);
    }
    vec3 flashLow = mix(vec3(1.0), factionLin, 0.25) * (hitFlash * (u_linearMode > 0.5 ? 1.8 : 0.85));
    vec3 finalLow = albedoLow * vec3(1.05, 1.04, 1.06) + factionLin * 0.08 + flashLow;
    if (u_linearMode < 0.5) {
      finalLow = finalLow / (finalLow + vec3(1.0));
      finalLow = pow(clamp(finalLow, 0.0, 1.0), vec3(1.0 / 2.2));
    }
    outColor = vec4(finalLow, alpha);
    return;
  }

  float roughness = 0.55;
  float metallic = 0.35;
  float emissiveMask = 0.0;
  float teamPaintMask = 0.0;
  // Sample ORM at uPbrQuality >= 1 so Medium graphics retain full dual-tone liveries and emissives
  if (uPbrQuality >= 1) {
    vec4 orm = texture(u_ormArr, uvw);
    roughness = clamp(orm.r, 0.16, 0.92);
    metallic = clamp(orm.g, 0.0, 0.95);
    emissiveMask = orm.b;
    teamPaintMask = orm.a;
  }

  // Sample tangent-space 3D hull-dome + micro-panel normal, align to ship-heading space, apply 2.5D bank tilt, then rotate to world
  vec3 rawN = texture(u_normalArr, uvw).rgb * 2.0 - 1.0;
  vec3 localN = rawN;
  if (v_orient > 2.5) {
    localN = vec3(rawN.y, -rawN.x, rawN.z);
  } else if (v_orient > 1.5) {
    localN = vec3(-rawN.x, -rawN.y, rawN.z);
  } else if (v_orient > 0.5) {
    localN = vec3(-rawN.y, rawN.x, rawN.z);
  }
  float bankRad = v_rotBankFlashDamage.z;
  if (abs(bankRad) > 0.001) {
    float cb = cos(bankRad);
    float sb = sin(bankRad);
    localN = vec3(localN.x, localN.y * cb - localN.z * sb, localN.y * sb + localN.z * cb);
  }
  float cosR = v_rotBankFlashDamage.x;
  float sinR = v_rotBankFlashDamage.y;
  vec3 worldN = normalize(vec3(
    localN.x * cosR - localN.y * sinR,
    localN.x * sinR + localN.y * cosR,
    max(0.12, localN.z)
  ));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);

  // Unified Pilot Cosmetic Kit LUT evaluation (kitLutRow packed in a_emissiveOverride.a)
  float baseLuma = dot(baseAlbedo, vec3(0.2126, 0.7152, 0.0722));
  int kitLutRow = int(floor(max(v_emissiveOverride.a, 0.0) + 0.5));
  CosmeticKitEval kitEval = evalCosmeticKitHull(
    u_cosmeticLut,
    u_patternAtlas,
    kitLutRow,
    v_uv,
    baseAlbedo,
    baseLuma,
    factionLin,
    teamPaintMask,
    roughness,
    metallic,
    worldN,
    viewDir,
    u_time
  );
  vec3 albedo = kitEval.albedo;
  roughness = kitEval.roughness;
  metallic = kitEval.metallic;
  alpha *= kitEval.alphaMult;

  // Progressive scorched metallic darkening under 40% HP
  if (hullDamage > 0.01) {
    float scorchNoise = 0.5 + 0.5 * sin(v_uv.x * 23.0 + v_uv.y * 17.0) * cos(v_uv.x * 13.0 - v_uv.y * 29.0);
    float charMask = clamp(hullDamage * (0.55 + 0.65 * scorchNoise), 0.0, 0.88);
    albedo *= (1.0 - charMask * 0.62);
    roughness = mix(roughness, 0.92, charMask);
    metallic = mix(metallic, 0.15, charMask * 0.65);
  }

  vec3 F0 = mix(vec3(0.04), albedo, metallic);

  // 1. Directional Sector Sun + cool space fill + hemisphere ambient
  vec3 sunDir = normalize(vec3(-0.55, -0.48, 0.68));
  vec3 Lo = evalCookTorrance(worldN, viewDir, sunDir, vec3(2.85, 2.68, 2.42), albedo, F0, roughness, metallic, 0.22);

  vec3 fillDir = normalize(vec3(0.60, 0.52, 0.60));
  Lo += evalCookTorrance(worldN, viewDir, fillDir, vec3(0.46, 0.72, 1.15), albedo, F0, roughness, metallic, 0.25);

  float hemiT = clamp(worldN.z * 0.5 + 0.5, 0.0, 1.0);
  vec3 hemiAmbient = mix(vec3(0.055, 0.075, 0.12), vec3(0.16, 0.20, 0.28), hemiT);
  vec3 ambient = albedo * hemiAmbient * (1.0 - metallic * 0.45) + F0 * hemiAmbient * 0.55;

  // 2. Real-time dynamic point lights from 32-light std140 UBO
  int lightCount = int(u_lightMeta.x + 0.5);
  for (int i = 0; i < 32; i++) {
    if (i >= lightCount) break;
    vec4 lp = u_lightPosRad[i];
    vec2 toL = lp.xy - v_worldPos;
    float distSq = dot(toL, toL);
    float rad = lp.z;
    if (distSq >= rad * rad) continue;

    float dist = sqrt(distSq);
    float att = 1.0 - (dist / rad);
    att = att * att;

    vec3 lDir = normalize(vec3(toL, lp.w));
    vec3 lRadiance = u_lightColor[i].rgb * (att * 3.1);
    Lo += evalCookTorrance(worldN, viewDir, lDir, lRadiance, albedo, F0, roughness, metallic, 0.18);
  }

  // 3. Fresnel faction rim (IFF silhouette stays locked to factionLin) + HDR reactor/vent emissives
  float fresnel = pow(1.0 - clamp(worldN.z, 0.0, 1.0), 2.4);
  vec3 rim = factionLin * fresnel * 0.42;

  vec3 emOverride = v_emissiveOverride.rgb;
  float hasLegacyOverride = step(0.001, dot(emOverride, emOverride));
  vec3 legacyEmColor = mix(baseAlbedo, pow(max(emOverride, vec3(0.0)), vec3(2.2)), hasLegacyOverride);
  vec3 emColor = kitEval.hasKit > 0.5
    ? mix(baseAlbedo, kitEval.emissiveColor, max(kitEval.hasEmissiveColor, 0.65))
    : legacyEmColor;
  float emGain = (u_linearMode > 0.5 ? 3.0 : 1.35) * kitEval.emissiveGain;
  float emStrength = emissiveMask * emGain + kitEval.patternEmissiveAdd * (u_linearMode > 0.5 ? 2.2 : 1.0) * max(teamPaintMask, 0.35);
  vec3 emissive = emColor * emStrength;

  // 45ms emissive hit-flash (unpacked above)
  vec3 flashCol = mix(vec3(1.0), factionLin, 0.25) * (hitFlash * (u_linearMode > 0.5 ? 2.2 : 0.9));

  vec3 finalRgb = ambient + Lo + rim + emissive + flashCol;

  if (u_linearMode < 0.5) {
    finalRgb = finalRgb / (finalRgb + vec3(1.0));
    finalRgb = pow(clamp(finalRgb, 0.0, 1.0), vec3(1.0 / 2.2));
  }

  outColor = vec4(finalRgb, alpha);
}
`;

export const ADDITIVE_SPRITE_FS = `#version 300 es
precision mediump float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec4 u_tint;
uniform float u_linearMode;

void main() {
  vec4 s = texture(u_tex, v_uv);
  float a = s.a * u_tint.a;
  if (a < 0.004) discard;
  vec3 col = u_linearMode > 0.5
    ? pow(max(s.rgb, vec3(0.0)), vec3(2.2)) * u_tint.rgb * 1.65
    : s.rgb * u_tint.rgb;
  outColor = vec4(col, a);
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

// --- POST-PROCESSING SHADERS (13-TAP KARIS HDR BLOOM + DUAL-KAWASE + AGX + FXAA 3.11 + DITHER) ---

export const BLOOM_PREFILTER_FS = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_tex;
uniform vec2 u_halfPixel;
uniform float u_bloomThreshold;
uniform float u_bloomKnee;

vec3 softThreshold(vec3 c) {
  c = min(max(c, vec3(0.0)), vec3(14.0));
  float brightness = max(c.r, max(c.g, c.b));
  float knee = max(u_bloomKnee, 0.0001);
  float soft = clamp(brightness - u_bloomThreshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee);
  float contrib = max(soft, brightness - u_bloomThreshold) / max(brightness, 0.0001);
  return c * max(0.0, contrib);
}

float karisWeight(vec3 c) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return 1.0 / (1.0 + luma);
}

void main() {
  vec2 t = u_halfPixel * 2.0;

  vec3 a = texture(u_tex, v_uv + vec2(-2.0 * t.x,  2.0 * t.y)).rgb;
  vec3 b = texture(u_tex, v_uv + vec2( 0.0,        2.0 * t.y)).rgb;
  vec3 c = texture(u_tex, v_uv + vec2( 2.0 * t.x,  2.0 * t.y)).rgb;

  vec3 d = texture(u_tex, v_uv + vec2(-2.0 * t.x,  0.0)).rgb;
  vec3 e = texture(u_tex, v_uv).rgb;
  vec3 f = texture(u_tex, v_uv + vec2( 2.0 * t.x,  0.0)).rgb;

  vec3 g = texture(u_tex, v_uv + vec2(-2.0 * t.x, -2.0 * t.y)).rgb;
  vec3 h = texture(u_tex, v_uv + vec2( 0.0,       -2.0 * t.y)).rgb;
  vec3 i = texture(u_tex, v_uv + vec2( 2.0 * t.x, -2.0 * t.y)).rgb;

  vec3 j = texture(u_tex, v_uv + vec2(-t.x,  t.y)).rgb;
  vec3 k = texture(u_tex, v_uv + vec2( t.x,  t.y)).rgb;
  vec3 l = texture(u_tex, v_uv + vec2(-t.x, -t.y)).rgb;
  vec3 m = texture(u_tex, v_uv + vec2( t.x, -t.y)).rgb;

  vec3 g0 = softThreshold((j + k + l + m) * 0.25);
  vec3 g1 = softThreshold((a + b + d + e) * 0.25);
  vec3 g2 = softThreshold((b + c + e + f) * 0.25);
  vec3 g3 = softThreshold((d + e + g + h) * 0.25);
  vec3 g4 = softThreshold((e + f + h + i) * 0.25);

  float w0 = karisWeight(g0) * 0.5;
  float w1 = karisWeight(g1) * 0.125;
  float w2 = karisWeight(g2) * 0.125;
  float w3 = karisWeight(g3) * 0.125;
  float w4 = karisWeight(g4) * 0.125;

  vec3 result = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / max(w0 + w1 + w2 + w3 + w4, 0.0001);
  outColor = vec4(result, 1.0);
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
uniform float u_aspect;     // viewWidth / viewHeight
uniform vec2 u_texelSize;   // 1.0 / pixelW, 1.0 / pixelH
uniform float u_fxaaEnabled;

uniform int u_distortCount;
uniform vec4 u_distortPosRad[8]; // x: u, y: v, z: radiusU (in aspect-corrected space), w: unused
uniform vec4 u_distortParams[8]; // x: strength, y: mode (0=rift lensing, 1=explosion shockwave), z: progress

float fxaaLuma(vec3 rgb) {
  vec3 c = max(rgb, vec3(0.0));
  vec3 mapped = sqrt(c / (c + vec3(1.0)));
  return dot(mapped, vec3(0.299, 0.587, 0.114));
}

vec3 sampleSceneFXAA(sampler2D tex, vec2 uv, vec2 rcpFrame) {
  vec3 rgbM = texture(tex, uv).rgb;
  vec3 rgbNW = texture(tex, uv + vec2(-1.0, -1.0) * rcpFrame).rgb;
  vec3 rgbNE = texture(tex, uv + vec2( 1.0, -1.0) * rcpFrame).rgb;
  vec3 rgbSW = texture(tex, uv + vec2(-1.0,  1.0) * rcpFrame).rgb;
  vec3 rgbSE = texture(tex, uv + vec2( 1.0,  1.0) * rcpFrame).rgb;

  float lumaM  = fxaaLuma(rgbM);
  float lumaNW = fxaaLuma(rgbNW);
  float lumaNE = fxaaLuma(rgbNE);
  float lumaSW = fxaaLuma(rgbSW);
  float lumaSE = fxaaLuma(rgbSE);

  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
  float lumaRange = lumaMax - lumaMin;

  if (lumaRange < max(0.0312, lumaMax * 0.125)) {
    return rgbM;
  }

  vec2 dir;
  dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
  dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));

  float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 0.0078125);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-6.0), vec2(6.0)) * rcpFrame;

  vec3 rgbA = 0.5 * (
    texture(tex, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
    texture(tex, uv + dir * (2.0 / 3.0 - 0.5)).rgb
  );
  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture(tex, uv + dir * -0.5).rgb +
    texture(tex, uv + dir *  0.5).rgb
  );

  float lumaB = fxaaLuma(rgbB);
  return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
}

vec3 agxDefaultContrastApprox(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return + 15.5     * x4 * x2
         - 40.14    * x4 * x
         + 31.96    * x4
         - 6.868    * x2 * x
         + 0.4298   * x2
         + 0.1191   * x
         - 0.00232;
}

vec3 agxToneMapToSRGB(vec3 val) {
  const mat3 agx_mat = mat3(
    0.842479062253094,  0.0423282422610123, 0.0423756549057051,
    0.0784335999999992, 0.878468636469772,  0.0784336,
    0.0792237451477643, 0.0791661274605434, 0.879142973793104
  );
  const mat3 agx_mat_inv = mat3(
     1.19687900512017,   -0.0528968517574562, -0.0529716355144438,
    -0.0980208811401368,  1.15190312990417,   -0.0980434501171241,
    -0.0990297440797205, -0.0989611768448433,  1.15107367264116
  );

  const float minEv = -12.47393;
  const float maxEv = 4.026069;

  vec3 v = agx_mat * max(val, vec3(0.0));
  v = clamp(log2(max(v, vec3(1e-10))), minEv, maxEv);
  v = (v - minEv) / (maxEv - minEv);
  v = agxDefaultContrastApprox(v);

  float luma = dot(v, vec3(0.2126, 0.7152, 0.0722));
  v = pow(max(v, vec3(0.0)), vec3(1.10));
  v = vec3(luma) + 1.12 * (v - vec3(luma));

  return clamp(agx_mat_inv * v, 0.0, 1.0);
}

float interleavedGradientNoise(vec2 fragCoord) {
  return fract(52.9829189 * fract(dot(fragCoord, vec2(0.06711056, 0.00583715))));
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
      float falloff = (1.0 - normD);
      float lens = falloff * falloff * pm.x;
      vec2 tang = vec2(-dir.y, dir.x);
      vec2 disp = (-dir * lens * 1.15 + tang * lens * 0.25);
      totalOffset += vec2(disp.x / u_aspect, disp.y);

      float einsteinRing = exp(-abs(normD - 0.34) * 18.0) * falloff;
      lensingGlow += vec3(0.07, 0.56, 1.0) * einsteinRing * 0.42;
    } else {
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
  } else if (u_fxaaEnabled > 0.5) {
    sceneCol = sampleSceneFXAA(u_sceneTex, warpedUv, u_texelSize);
  } else {
    sceneCol = texture(u_sceneTex, warpedUv).rgb;
  }

  vec3 color = max(sceneCol, vec3(0.0)) + lensingGlow;
  if (u_bloomIntensity > 0.005) {
    vec3 bloom = max(texture(u_bloomTex, warpedUv).rgb, vec3(0.0));
    color += bloom * u_bloomIntensity;
  }

  vec2 vig = v_uv * 2.0 - 1.0;
  float vigMask = 1.0 - dot(vig, vig) * 0.09;
  color *= clamp(vigMask, 0.80, 1.0);

  vec3 srgb = agxToneMapToSRGB(color);

  float n1 = interleavedGradientNoise(gl_FragCoord.xy);
  float n2 = interleavedGradientNoise(gl_FragCoord.xy + vec2(17.0, 31.0));
  float triNoise = (n1 + n2 - 1.0) / 255.0;
  srgb = clamp(srgb + vec3(triNoise), 0.0, 1.0);

  outColor = vec4(srgb, 1.0);
}
`;
