// src/renderer/webgl2/shaders/pbrCommon.ts
// Shared GLSL ES 3.00 Cook-Torrance GGX BRDF & 32-light std140 UBO blocks for lit sprites and instanced PBR ships.

export const LIGHTS_UBO_GLSL = `layout(std140) uniform LightsBlock {
  vec4 u_lightMeta;       // x: float(lightCount)
  vec4 u_lightPosRad[32]; // xy: worldPos, z: radius, w: heightZ
  vec4 u_lightColor[32];  // rgb: linear color * intensity, w: unused
};`;

export const PBR_GGX_COMMON_GLSL = `const float PI = 3.14159265359;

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
  float wrap,
  float specStrength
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

  return (diff * NdotL + spec * specNdotL * specStrength) * radiance;
}`;
