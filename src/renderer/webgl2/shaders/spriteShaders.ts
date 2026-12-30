// src/renderer/webgl2/shaders/spriteShaders.ts
// World-space textured sprite shaders: unlit soft EnvObjects, normal-mapped Cook-Torrance GGX
// lit solid EnvObjects (32-light std140 UBO), and additive HDR thruster plumes.
import { LIGHTS_UBO_GLSL, PBR_GGX_COMMON_GLSL } from './pbrCommon';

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

${LIGHTS_UBO_GLSL}

${PBR_GGX_COMMON_GLSL}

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
  vec3 Lo = evalCookTorrance(worldN, viewDir, sunDir, sunRadiance, albedo, F0, roughness, metallic, 0.22, u_specStrength);

  vec3 fillDir = normalize(vec3(0.60, 0.52, 0.60));
  vec3 fillRadiance = vec3(0.46, 0.72, 1.15);
  Lo += evalCookTorrance(worldN, viewDir, fillDir, fillRadiance, albedo, F0, roughness, metallic, 0.25, u_specStrength);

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
    Lo += evalCookTorrance(worldN, viewDir, lDir, lRadiance, albedo, F0, roughness, metallic, 0.18, u_specStrength);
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
