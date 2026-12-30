// src/renderer/webgl2/shaders/postProcessShaders.ts
// Post-processing shaders: 13-tap Karis-average HDR Bloom Prefilter, Dual-Kawase Pyramid,
// and AgX + FXAA 3.11 + Gravitational Lensing / Shockwave Distortion + Triangular Dither Composite.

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
