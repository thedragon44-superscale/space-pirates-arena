// src/renderer/webgl2/shaders/shipShaders.ts
// Single-draw-call instanced PBR ship shader (TEXTURE_2D_ARRAY diffuse/normal/ORM + 32-light UBO
// + HDR emissive + Pilot Cosmetic Kit LUT livery paint + progressive hull damage char).
import { COSMETIC_KIT_LIVERY_GLSL } from '../cosmeticKitLut';
import { LIGHTS_UBO_GLSL, PBR_GGX_COMMON_GLSL } from './pbrCommon';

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

${LIGHTS_UBO_GLSL}

${COSMETIC_KIT_LIVERY_GLSL}

${PBR_GGX_COMMON_GLSL}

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
  vec3 Lo = evalCookTorrance(worldN, viewDir, sunDir, vec3(2.85, 2.68, 2.42), albedo, F0, roughness, metallic, 0.22, 1.0);

  vec3 fillDir = normalize(vec3(0.60, 0.52, 0.60));
  Lo += evalCookTorrance(worldN, viewDir, fillDir, vec3(0.46, 0.72, 1.15), albedo, F0, roughness, metallic, 0.25, 1.0);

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
    Lo += evalCookTorrance(worldN, viewDir, lDir, lRadiance, albedo, F0, roughness, metallic, 0.18, 1.0);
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
