// src/renderer/webgl2/cosmeticKit/cosmeticKitLiveryGlsl.ts
// Shared GLSL ES 3.00 Hull Livery, 36 Procedural + 25 Atlas Patterns, 11 PBR Finishes, 9 Decals & 3-Channel Weathering.
// Used identically by INSTANCED_SHIP_FS (Arena), MESH_3D_FS (.glb), HANGAR_SHIP_FS (Studio), and ShipThumbnailBaker.

export const COSMETIC_KIT_LIVERY_GLSL = /* glsl */ `
struct CosmeticKitEval {
  vec3 albedo;
  float roughness;
  float metallic;
  vec3 emissiveColor;
  float emissiveGain;
  float patternEmissiveAdd;
  float hasKit;
  float hasEmissiveColor;
  float alphaMult;
};

float _ckHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float _ckNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(_ckHash21(i), _ckHash21(i + vec2(1.0, 0.0)), u.x),
    mix(_ckHash21(i + vec2(0.0, 1.0)), _ckHash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float _ckHexDist(vec2 p) {
  p = abs(p);
  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}

float _ckHexGridMask(vec2 uv) {
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 a = mod(uv, r) - h;
  vec2 b = mod(uv - h, r) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  float edge = 0.5 - _ckHexDist(gv);
  return smoothstep(0.03, 0.09, edge);
}

float _ckSdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
  return length(pa - ba * h);
}

float _ckEvalDecal(int decalType, vec2 p) {
  if (decalType <= 0) return 0.0;
  if (decalType == 1) {
    // 1: Ace 5-point Star
    float a = atan(p.y, p.x) + 1.5707963;
    float seg = 6.2831853 / 5.0;
    float r = length(p);
    float ha = abs(mod(a + seg * 0.5, seg) - seg * 0.5);
    float starR = mix(0.18, 0.44, pow(max(0.0, cos(ha * 2.5)), 2.2));
    return 1.0 - smoothstep(starR - 0.025, starR + 0.025, r);
  }
  if (decalType == 2) {
    // 2: Twin Tactical Chevrons
    vec2 ap = vec2(abs(p.x), p.y);
    float d1 = abs((ap.y + 0.08) + ap.x * 0.85);
    float d2 = abs((ap.y - 0.14) + ap.x * 0.85);
    float b = step(ap.x, 0.40);
    return b * clamp((1.0 - smoothstep(0.04, 0.065, d1)) + (1.0 - smoothstep(0.04, 0.065, d2)), 0.0, 1.0);
  }
  if (decalType == 3) {
    // 3: Stylized Corsair Skull
    float cranium = 1.0 - smoothstep(0.28, 0.31, length(p - vec2(0.0, -0.05)));
    float jaw = (1.0 - smoothstep(0.16, 0.19, abs(p.x))) * (1.0 - smoothstep(0.14, 0.17, abs(p.y - 0.22)));
    float eyes = 1.0 - smoothstep(0.065, 0.085, length(vec2(abs(p.x) - 0.11, p.y + 0.04)));
    float nose = 1.0 - smoothstep(0.04, 0.055, length(p - vec2(0.0, 0.08)));
    return clamp(max(cranium, jaw) - eyes - nose, 0.0, 1.0);
  }
  if (decalType == 4) {
    // 4: Lightning Bolt
    float d1 = _ckSdSegment(p, vec2(0.14, -0.42), vec2(-0.14, 0.02));
    float d2 = _ckSdSegment(p, vec2(-0.14, 0.02), vec2(0.12, 0.02));
    float d3 = _ckSdSegment(p, vec2(0.12, 0.02), vec2(-0.14, 0.42));
    return 1.0 - smoothstep(0.045, 0.07, min(d1, min(d2, d3)));
  }
  if (decalType == 5) {
    // 5: Symmetric Triple Wing Stripes
    float ax = abs(p.x);
    float inSpan = smoothstep(0.10, 0.13, ax) * (1.0 - smoothstep(0.46, 0.49, ax));
    float s1 = 1.0 - smoothstep(0.032, 0.05, abs(p.y + 0.14));
    float s2 = 1.0 - smoothstep(0.032, 0.05, abs(p.y));
    float s3 = 1.0 - smoothstep(0.032, 0.05, abs(p.y - 0.14));
    return inSpan * clamp(s1 + s2 + s3, 0.0, 1.0);
  }
  if (decalType == 6) {
    // 6: Nose Shark / War-Paint Jaws
    float ax = abs(p.x);
    float arch = p.y - (ax * ax * 1.4 - 0.16);
    float mouth = smoothstep(-0.02, 0.02, arch) * (1.0 - smoothstep(0.16, 0.20, arch)) * (1.0 - smoothstep(0.38, 0.42, ax));
    float teeth = step(0.45, fract(ax * 14.0)) * (1.0 - smoothstep(0.07, 0.09, abs(arch - 0.08)));
    return clamp(mouth * (0.45 + 0.55 * teeth), 0.0, 1.0);
  }
  if (decalType == 7) {
    // 7: Tactical Reticle
    float r = length(p);
    float ring = 1.0 - smoothstep(0.028, 0.048, abs(r - 0.30));
    float ticks = (1.0 - smoothstep(0.02, 0.035, min(abs(p.x), abs(p.y)))) * smoothstep(0.16, 0.19, r) * (1.0 - smoothstep(0.42, 0.45, r));
    float dotC = 1.0 - smoothstep(0.05, 0.07, r);
    return clamp(ring + ticks + dotC, 0.0, 1.0);
  }
  // 8: Royal Crown
  vec2 ap = vec2(abs(p.x), p.y);
  float base = (1.0 - smoothstep(0.32, 0.35, ap.x)) * (1.0 - smoothstep(0.06, 0.08, abs(ap.y - 0.18)));
  float p1 = 1.0 - smoothstep(0.05, 0.075, _ckSdSegment(ap, vec2(0.0, -0.26), vec2(0.14, 0.16)));
  float p2 = 1.0 - smoothstep(0.05, 0.075, _ckSdSegment(ap, vec2(0.32, -0.18), vec2(0.28, 0.16)));
  float p3 = 1.0 - smoothstep(0.05, 0.075, _ckSdSegment(ap, vec2(0.14, 0.16), vec2(0.32, -0.18)));
  return clamp(max(base, max(p1, max(p2, p3))), 0.0, 1.0);
}

CosmeticKitEval evalCosmeticKitHull(
  sampler2D lutTex,
  sampler2DArray patternAtlasTex,
  int lutRow,
  vec2 uv,
  vec3 baseAlbedo,
  float baseLuma,
  vec3 factionLin,
  float teamPaintMask,
  float inRoughness,
  float inMetallic,
  vec3 worldN,
  vec3 viewDir,
  float timeSec
) {
  CosmeticKitEval res;
  res.albedo = baseAlbedo;
  res.roughness = inRoughness;
  res.metallic = inMetallic;
  res.emissiveColor = baseAlbedo;
  res.emissiveGain = 1.0;
  res.patternEmissiveAdd = 0.0;
  res.hasKit = 0.0;
  res.hasEmissiveColor = 0.0;
  res.alphaMult = 1.0;

  if (lutRow <= 0) {
    vec3 paintedPanel = factionLin * (0.35 + 1.35 * baseLuma);
    res.albedo = mix(baseAlbedo, paintedPanel, clamp(teamPaintMask * 0.55, 0.0, 0.88));
    return res;
  }

  vec4 t0 = texelFetch(lutTex, ivec2(0, lutRow), 0); // primary.rgb, roughness_bias
  vec4 t1 = texelFetch(lutTex, ivec2(1, lutRow), 0); // secondary.rgb, metallic_bias
  vec4 t2 = texelFetch(lutTex, ivec2(2, lutRow), 0); // emissive.rgb, emissive_gain
  vec4 t3 = texelFetch(lutTex, ivec2(3, lutRow), 0); // finish_mode, pattern_type, pattern_scale, anim_speed
  vec4 t4 = texelFetch(lutTex, ivec2(4, lutRow), 0); // wear_amount, grime_amount, scorch_amount, paint_opacity
  vec4 t5 = texelFetch(lutTex, ivec2(5, lutRow), 0); // tertiary.rgb, pattern_angle_rad
  vec4 t6 = texelFetch(lutTex, ivec2(6, lutRow), 0); // pattern_offset_x, pattern_offset_y, pattern_contrast, pattern_invert
  vec4 t7 = texelFetch(lutTex, ivec2(7, lutRow), 0); // decal_type, decal_scale, decal_offset_y, clearcoat_strength
  vec4 t8 = texelFetch(lutTex, ivec2(8, lutRow), 0); // decal_color.rgb, wear_tint_mode

  res.hasKit = 1.0;

  bool hasPrimary = t0.r >= -0.5;
  bool hasSecondary = t1.r >= -0.5;
  bool hasEmissive = t2.r >= -0.5;
  bool hasTertiary = t5.r >= -0.5;
  bool hasDecalColor = t8.r >= -0.5;

  vec3 primaryLin = hasPrimary ? pow(max(t0.rgb, vec3(0.0)), vec3(2.2)) : factionLin;
  vec3 secondaryLin = hasSecondary ? pow(max(t1.rgb, vec3(0.0)), vec3(2.2)) : (primaryLin * 0.34);
  vec3 tertiaryLin = hasTertiary ? pow(max(t5.rgb, vec3(0.0)), vec3(2.2)) : mix(primaryLin, vec3(1.0), 0.38);

  int finishMode = int(floor(t3.x + 0.5));
  int patternType = int(floor(t3.y + 0.5));
  float patternScale = max(0.05, t3.z);
  float animSpeed = max(0.0, t3.w);
  float wearAmount = clamp(t4.x, 0.0, 1.0);
  float grimeAmount = clamp(t4.y, 0.0, 1.0);
  float scorchAmount = clamp(t4.z, 0.0, 1.0);
  float paintOpacity = clamp(t4.w, 0.0, 1.0);

  // Pattern UV transform (offset + rotation)
  vec2 centeredUv = uv - vec2(0.5) - t6.xy;
  float ca = cos(t5.w);
  float sa = sin(t5.w);
  vec2 pUv = vec2(centeredUv.x * ca - centeredUv.y * sa, centeredUv.x * sa + centeredUv.y * ca) + vec2(0.5);

  float patMask = 0.0;
  float trimMask = 0.0;
  float weaveRelief = 0.5;
  float patternGlow = 0.0;

  if (patternType == 0) {
    patMask = smoothstep(0.32, 0.58, baseLuma);
  } else if (patternType == 1) {
    float ax = abs(pUv.x - 0.5) * patternScale;
    float centerStripe = 1.0 - smoothstep(0.04, 0.068, ax);
    float twinStripe = 1.0 - smoothstep(0.015, 0.032, abs(ax - 0.135));
    patMask = clamp(max(centerStripe, twinStripe), 0.0, 1.0);
  } else if (patternType == 2) {
    float chev = fract((pUv.y * 4.5 + abs(pUv.x - 0.5) * 4.5) * patternScale);
    patMask = smoothstep(0.45, 0.52, chev) * (1.0 - smoothstep(0.92, 0.98, chev));
  } else if (patternType == 3) {
    vec2 cell = floor(pUv * (6.0 * patternScale));
    float h = _ckHash21(cell + floor(pUv * (3.0 * patternScale)) * 0.37);
    patMask = step(0.52, h);
  } else if (patternType == 4) {
    patMask = 1.0 - _ckHexGridMask(pUv * (9.0 * patternScale));
  } else if (patternType == 5) {
    patMask = smoothstep(0.15, 0.85, clamp((pUv.y - 0.5) * patternScale + 0.5, 0.0, 1.0));
  } else if (patternType == 6) {
    float flow = timeSec * max(animSpeed, 0.45);
    float waveA = sin((pUv.x * 10.0 + pUv.y * 6.0) * patternScale - flow * 2.4);
    float waveB = cos((pUv.x * 7.0 - pUv.y * 11.0) * patternScale + flow * 1.7);
    float vein = pow(clamp(1.0 - abs(waveA + waveB) * 0.55, 0.0, 1.0), 5.0);
    patMask = vein;
    patternGlow = vein * 0.85;
  } else if (patternType == 7) {
    float flow = timeSec * max(animSpeed, 0.6);
    float scan = 0.5 + 0.5 * sin(pUv.y * 38.0 * patternScale - flow * 4.5);
    float sweep = pow(0.5 + 0.5 * sin((pUv.x + pUv.y) * 5.0 * patternScale - flow * 1.8), 3.0);
    patMask = clamp(scan * 0.45 + sweep * 0.65, 0.0, 1.0);
    patternGlow = sweep * 0.35;
  } else if (patternType == 8) {
    // 8: Digital Tigerstripe
    vec2 q = floor(vec2(pUv.x * 14.0, pUv.y * 7.0) * patternScale);
    float wave = sin(q.x * 0.55 + _ckHash21(vec2(q.y, 3.1)) * 6.2831);
    patMask = smoothstep(0.15, 0.45, wave * 0.5 + 0.5) * step(0.32, _ckHash21(q));
  } else if (patternType == 9) {
    // 9: Dazzle Naval Camo (high-contrast intersecting geometric wedges)
    float s1 = step(0.5, fract((pUv.x * 2.4 + pUv.y * 3.8) * patternScale));
    float s2 = step(0.5, fract((pUv.x * 3.6 - pUv.y * 2.1) * patternScale));
    patMask = abs(s1 - s2);
  } else if (patternType == 10) {
    // 10: Animated Circuit Traces
    vec2 grid = pUv * (10.0 * patternScale);
    vec2 gId = floor(grid);
    vec2 gUv = fract(grid);
    float dir = step(0.5, _ckHash21(gId));
    float line = 1.0 - smoothstep(0.06, 0.11, dir > 0.5 ? abs(gUv.x - 0.5) : abs(gUv.y - 0.5));
    float node = 1.0 - smoothstep(0.12, 0.17, length(gUv - 0.5));
    float pulse = 0.5 + 0.5 * sin((gId.x + gId.y) * 1.4 - timeSec * max(animSpeed, 0.8) * 3.2);
    patMask = clamp(max(line, node), 0.0, 1.0);
    patternGlow = patMask * pow(pulse, 2.5) * 0.78;
  } else if (patternType == 11) {
    // 11: Carbon Twill Weave
    vec2 w = pUv * (28.0 * patternScale);
    float diag = fract((w.x + w.y) * 0.5);
    float cell = step(0.5, fract(w.x)) * step(0.5, diag) + (1.0 - step(0.5, fract(w.x))) * (1.0 - step(0.5, diag));
    patMask = clamp(cell * 0.65 + 0.2 * sin(w.x * 6.2831) * sin(w.y * 6.2831), 0.0, 1.0);
  } else if (patternType == 12) {
    // 12: Damascus / Liquid Metal Swirls
    vec2 q = pUv * (5.5 * patternScale);
    float n = _ckNoise2D(q + vec2(_ckNoise2D(q * 1.7), _ckNoise2D(q * 2.1 + 4.3)));
    patMask = 0.5 + 0.5 * sin(n * 18.0 + (pUv.x + pUv.y) * 6.0);
  } else if (patternType == 13) {
    // 13: Galaxy / Starfield Portal (Anim)
    float flow = timeSec * max(animSpeed, 0.25);
    vec2 sp = pUv * (6.0 * patternScale) + vec2(flow * 0.12, -flow * 0.08);
    float neb = _ckNoise2D(sp) * 0.65 + _ckNoise2D(sp * 2.3 + 5.1) * 0.35;
    vec2 starCell = floor(pUv * (24.0 * patternScale));
    float starRnd = _ckHash21(starCell);
    float star = step(0.955, starRnd) * (0.65 + 0.35 * sin(timeSec * 4.5 + starRnd * 50.0));
    patMask = clamp(neb, 0.0, 1.0);
    patternGlow = star * 1.35 + smoothstep(0.65, 0.92, neb) * 0.28;
  } else if (patternType == 14) {
    // 14: Industrial Stencil Bands
    float bandA = (1.0 - smoothstep(0.06, 0.08, abs(pUv.y - 0.28))) * step(0.18, fract(pUv.x * 6.0 * patternScale));
    float bandB = (1.0 - smoothstep(0.03, 0.045, abs(pUv.y - 0.72)));
    patMask = clamp(max(bandA, bandB), 0.0, 1.0);
  } else if (patternType == 15) {
    // 15: Plasma Cracks (Anim)
    float flow = timeSec * max(animSpeed, 0.55);
    vec2 q = pUv * (7.5 * patternScale);
    float n1 = abs(_ckNoise2D(q + flow * 0.18) - 0.5);
    float n2 = abs(_ckNoise2D(q * 1.9 - flow * 0.24 + 7.2) - 0.5);
    float crack = pow(clamp(1.0 - min(n1, n2) * 8.5, 0.0, 1.0), 3.0);
    patMask = crack;
    patternGlow = crack * 1.15;
  } else if (patternType == 16) {
    // 16: Gingham Check (3-value woven check)
    vec2 g = fract(pUv * (8.0 * patternScale));
    float bx = step(0.5, g.x);
    float by = step(0.5, g.y);
    patMask = (bx + by) * 0.5;
    trimMask = (bx * by) * (1.0 - smoothstep(0.0, 0.08, min(abs(g.x - 0.5), abs(g.y - 0.5)))) * 0.45;
    weaveRelief = 0.44 + 0.12 * step(0.5, fract((pUv.x + pUv.y) * 64.0 * patternScale));
  } else if (patternType == 17) {
    // 17: Windowpane Grid
    vec2 g = abs(fract(pUv * (5.0 * patternScale)) - 0.5);
    float lx = 1.0 - smoothstep(0.022, 0.042, g.x);
    float ly = 1.0 - smoothstep(0.022, 0.042, g.y);
    patMask = clamp(max(lx, ly), 0.0, 1.0);
    trimMask = clamp(lx * ly, 0.0, 1.0) * 0.9;
    weaveRelief = 0.46 + 0.08 * sin((pUv.x + pUv.y) * 180.0 * patternScale);
  } else if (patternType == 18) {
    // 18: Houndstooth (classic notched 4-subcell twill)
    vec2 cell = fract(pUv * (6.0 * patternScale));
    float qx = step(0.5, cell.x);
    float qy = step(0.5, cell.y);
    vec2 sub = fract(cell * 2.0);
    float diag = step(sub.x + sub.y, 1.0);
    float toothA = (1.0 - qx) * (1.0 - qy);
    float toothB = qx * (1.0 - qy) * diag;
    float toothC = (1.0 - qx) * qy * (1.0 - diag);
    float notch = qx * qy * step(abs(sub.x - sub.y), 0.24) * step(sub.x + sub.y, 0.92);
    patMask = clamp(toothA + toothB + toothC + notch, 0.0, 1.0);
    trimMask = clamp(notch * 0.7, 0.0, 1.0);
    weaveRelief = 0.44 + 0.12 * step(0.5, fract((cell.x + cell.y) * 8.0));
  } else if (patternType == 19) {
    // 19: Linear Stripes — Hairline Pinstripes
    float u = fract(pUv.x * (18.0 * patternScale));
    float pin = 1.0 - smoothstep(0.05, 0.09, abs(u - 0.5));
    float alt = step(0.5, fract(pUv.x * (9.0 * patternScale)));
    patMask = pin * (1.0 - alt * 0.35);
    trimMask = pin * alt * 0.85;
  } else if (patternType == 20) {
    // 20: Linear Stripes — Candy Stripes
    float u = fract(pUv.x * (10.0 * patternScale));
    patMask = smoothstep(0.46, 0.54, u);
    trimMask = (1.0 - smoothstep(0.0, 0.05, abs(u - 0.5))) * 0.75;
  } else if (patternType == 21) {
    // 21: Linear Stripes — Awning / Regatta Stripes
    float u = fract(pUv.x * (4.0 * patternScale));
    patMask = smoothstep(0.47, 0.53, u);
    trimMask = 1.0 - smoothstep(0.03, 0.055, abs(u - 0.25));
  } else if (patternType == 22) {
    // 22: Linear Stripes — Broken / Ticking Stripes
    vec2 g = pUv * vec2(12.0, 6.0) * patternScale;
    float stripe = 1.0 - smoothstep(0.16, 0.22, abs(fract(g.x) - 0.5));
    float dash = step(0.24, fract(g.y + floor(g.x) * 0.37));
    patMask = stripe * dash;
    trimMask = stripe * (1.0 - dash) * step(0.06, fract(g.y + floor(g.x) * 0.37)) * 0.85;
  } else if (patternType == 23) {
    // 23: Chevron Zigzag Bands
    vec2 g = pUv * (6.0 * patternScale);
    float zig = abs(fract(g.x) - 0.5) * 2.0;
    float w = fract(g.y + zig * 0.75);
    patMask = smoothstep(0.45, 0.55, w);
    trimMask = (1.0 - smoothstep(0.0, 0.08, abs(w - 0.5))) * 0.8;
  } else if (patternType == 24) {
    // 24: Herringbone Weave
    vec2 g = pUv * vec2(10.0, 14.0) * patternScale;
    float col = floor(g.x);
    float parity = mod(col, 2.0);
    float localX = fract(g.x);
    float slope = parity > 0.5 ? (1.0 - localX) : localX;
    float w = fract(g.y + slope * 1.0);
    patMask = smoothstep(0.42, 0.58, w);
    trimMask = (1.0 - smoothstep(0.0, 0.09, abs(localX - 0.5))) * 0.25;
    weaveRelief = 0.38 + 0.24 * sin(w * 6.2831853);
  } else if (patternType == 25) {
    // 25: Bargello Flame Stitch
    vec2 g = pUv * vec2(18.0, 4.5) * patternScale;
    float col = floor(g.x);
    float flame = sin(col * 0.65) * 0.38 + sin(col * 1.3 + 1.2) * 0.16;
    float band = fract(g.y + flame);
    patMask = smoothstep(0.28, 0.36, band) * (1.0 - smoothstep(0.72, 0.80, band));
    trimMask = (1.0 - smoothstep(0.0, 0.11, abs(band - 0.54))) * 0.92;
    weaveRelief = 0.42 + 0.16 * step(0.5, fract(g.x));
  } else if (patternType == 26) {
    // 26: Greek Key / Meander Fretwork
    vec2 cell = floor(fract(pUv * (4.0 * patternScale)) * 8.0);
    int cx = int(cell.x);
    int cy = int(cell.y);
    bool key =
      (cy == 0) ||
      (cx == 0 && cy <= 6) ||
      (cy == 6 && cx <= 6) ||
      (cx == 6 && cy >= 2 && cy <= 6) ||
      (cy == 2 && cx >= 2 && cx <= 6) ||
      (cx == 2 && cy >= 2 && cy <= 4) ||
      (cy == 4 && cx >= 2 && cx <= 4);
    patMask = key ? 1.0 : 0.0;
    trimMask = (cy == 0 || cy == 7) ? 0.55 : 0.0;
  } else if (patternType == 27) {
    // 27: Honeycomb Hex
    vec2 uvH = pUv * (8.5 * patternScale);
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(uvH, r) - h;
    vec2 b = mod(uvH - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    float d = 0.5 - _ckHexDist(gv);
    patMask = 1.0 - smoothstep(0.05, 0.10, d);
    trimMask = (1.0 - smoothstep(0.0, 0.045, abs(d - 0.15))) * 0.8;
    weaveRelief = 0.40 + 0.22 * smoothstep(0.05, 0.42, d);
  } else if (patternType == 28) {
    // 28: Trellis / Lattice
    vec2 g = pUv * (6.0 * patternScale);
    float d1 = abs(fract(g.x + g.y) - 0.5);
    float d2 = abs(fract(g.x - g.y) - 0.5);
    float bars = max(1.0 - smoothstep(0.055, 0.085, d1), 1.0 - smoothstep(0.055, 0.085, d2));
    float knot = 1.0 - smoothstep(0.09, 0.13, length(vec2(d1, d2)));
    patMask = clamp(bars, 0.0, 1.0);
    trimMask = clamp(knot, 0.0, 1.0);
  } else if (patternType == 29) {
    // 29: Polka Dot (half-drop stagger)
    vec2 g = pUv * (7.5 * patternScale);
    float row = floor(g.y);
    vec2 cell = fract(vec2(g.x + mod(row, 2.0) * 0.5, g.y)) - 0.5;
    float d = length(cell);
    patMask = 1.0 - smoothstep(0.24, 0.28, d);
    trimMask = (1.0 - smoothstep(0.0, 0.045, abs(d - 0.27))) * 0.75;
  } else if (patternType == 30) {
    // 30: Ombré Multi-Stop Silk Fade
    float t = clamp((pUv.y - 0.5) * patternScale + 0.5, 0.0, 1.0);
    float smoothT = smoothstep(0.05, 0.95, t);
    patMask = smoothT;
    trimMask = pow(smoothstep(0.55, 1.0, t), 1.4) * 0.72;
    weaveRelief = 0.46 + 0.08 * _ckNoise2D(pUv * 40.0);
  } else if (patternType == 31) {
    // 31: Moiré Optical Watered-Silk Interference
    float phase = timeSec * animSpeed * 1.4;
    vec2 c1 = (pUv - vec2(0.38, 0.45)) * (26.0 * patternScale);
    vec2 c2 = (pUv - vec2(0.62, 0.55)) * (27.4 * patternScale);
    float w1 = sin(length(c1) - phase);
    float w2 = sin(length(c2) + phase * 0.7);
    float inter = 0.5 + 0.5 * (w1 * w2);
    patMask = smoothstep(0.25, 0.80, inter);
    trimMask = pow(smoothstep(0.65, 1.0, inter), 2.0) * 0.65;
    weaveRelief = 0.36 + 0.28 * inter;
  } else if (patternType == 32) {
    // 32: Organic Woodland / Corsair Camouflage
    vec2 q = pUv * (5.2 * patternScale);
    float nA = _ckNoise2D(q + vec2(_ckNoise2D(q * 1.6), _ckNoise2D(q * 1.4 + 3.1)));
    float nB = _ckNoise2D(q * 1.45 + vec2(5.7, 2.3) + vec2(_ckNoise2D(q * 2.1)));
    patMask = smoothstep(0.44, 0.52, nA);
    trimMask = smoothstep(0.60, 0.68, nB) * 0.92;
  } else if (patternType == 33) {
    // 33: Animal Print — Leopard / Cheetah Rosette Spots
    vec2 q = pUv * (7.5 * patternScale);
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    vec2 jitter = vec2(_ckHash21(id) - 0.5, _ckHash21(id + 17.3) - 0.5) * 0.42;
    vec2 dVec = f - jitter;
    float ang = atan(dVec.y, dVec.x);
    float r = length(dVec) + 0.055 * sin(ang * 3.0 + _ckHash21(id + 5.1) * 6.2831);
    float ring = (1.0 - smoothstep(0.18, 0.24, r)) * smoothstep(0.08, 0.13, r);
    float core = 1.0 - smoothstep(0.11, 0.16, r);
    patMask = clamp(ring, 0.0, 1.0);
    trimMask = clamp(core * 0.85, 0.0, 1.0);
  } else if (patternType == 34) {
    // 34: Animal Print — Tiger / Zebra Stripes
    vec2 q = pUv * vec2(3.5, 11.0) * patternScale;
    float warp = _ckNoise2D(vec2(q.x * 1.4, q.y * 0.5)) * 1.85;
    float s = sin((q.y + warp) * 3.14159);
    float width = 0.25 + 0.35 * _ckNoise2D(q * 0.9 + 4.2);
    patMask = smoothstep(width - 0.12, width + 0.12, s);
    trimMask = (1.0 - smoothstep(0.0, 0.14, abs(s - width))) * 0.45;
  } else if (patternType == 35) {
    // 35: Animal Print — Overlapping Reptile / Dragon Scales
    vec2 g = pUv * vec2(8.0, 10.0) * patternScale;
    float row = floor(g.y);
    vec2 cell = fract(vec2(g.x + mod(row, 2.0) * 0.5, g.y));
    float d0 = length(vec2(cell.x - 0.5, cell.y));
    float d1 = length(vec2(cell.x, cell.y - 0.5));
    float d2 = length(vec2(cell.x - 1.0, cell.y - 0.5));
    float scaleD = min(d0, min(d1, d2));
    patMask = smoothstep(0.32, 0.54, scaleD);
    trimMask = (1.0 - smoothstep(0.0, 0.065, abs(scaleD - 0.48))) * 0.9;
    weaveRelief = 0.26 + 0.48 * clamp(1.0 - scaleD * 1.4, 0.0, 1.0);
  } else if (patternType >= 40) {
    // 40..64: Atlas-backed Ornate Textile / Print (single TEXTURE_2D_ARRAY fetch)
    float layer = clamp(float(patternType - 40), 0.0, 24.0);
    vec3 atlasS = texture(patternAtlasTex, vec3(pUv * patternScale, layer)).rgb;
    patMask = atlasS.r;
    trimMask = atlasS.g;
    weaveRelief = atlasS.b;
  }

  // Pattern contrast & invert
  patMask = clamp((patMask - 0.5) * max(0.25, t6.z) + 0.5, 0.0, 1.0);
  if (t6.w > 0.5) {
    patMask = 1.0 - patMask;
  }

  vec3 liveryCol = mix(primaryLin, secondaryLin, patMask);

  // 3rd Trim / Piping Zone (explicit textile trimMask + panel highlights/seam trim)
  if (trimMask > 0.01) {
    liveryCol = mix(liveryCol, tertiaryLin, clamp(trimMask * 0.92, 0.0, 0.92));
  } else if (hasTertiary) {
    float seamTrim = (1.0 - smoothstep(0.0, 0.12, abs(patMask - 0.5))) * 0.45;
    float hiBevel = smoothstep(0.66, 0.90, baseLuma) * 0.65;
    liveryCol = mix(liveryCol, tertiaryLin, clamp(max(seamTrim, hiBevel), 0.0, 0.85));
  }

  // Subtle tactile woven textile relief shading (neutral at 0.5)
  if (abs(weaveRelief - 0.5) > 0.01) {
    liveryCol *= clamp(0.84 + 0.32 * weaveRelief, 0.72, 1.18);
  }

  // PBR finish modes (0..10) + roughness/metallic bias
  float rough = clamp(inRoughness + t0.a, 0.06, 0.96);
  float metal = clamp(inMetallic + t1.a, 0.0, 0.98);
  float ndotv = clamp(dot(normalize(worldN), normalize(viewDir)), 0.0, 1.0);
  float clearcoat = clamp(t7.w, 0.0, 1.0);

  if (finishMode == 1) {
    // Matte
    rough = clamp(max(rough, 0.78), 0.06, 0.96);
    metal = clamp(metal * 0.35, 0.0, 0.98);
  } else if (finishMode == 2) {
    // Anodized
    rough = clamp(min(rough, 0.34), 0.08, 0.96);
    metal = clamp(max(metal, 0.78), 0.0, 0.98);
  } else if (finishMode == 3) {
    // Chrome
    rough = clamp(min(rough, 0.14), 0.06, 0.96);
    metal = clamp(max(metal, 0.95), 0.0, 0.98);
  } else if (finishMode == 4) {
    // Iridescent
    float irid = pow(1.0 - ndotv, 1.6);
    liveryCol = mix(liveryCol, mix(secondaryLin, primaryLin * vec3(1.15, 0.92, 1.25), 0.5), irid * 0.75);
    rough = clamp(min(rough, 0.28), 0.06, 0.96);
    metal = clamp(max(metal, 0.72), 0.0, 0.98);
  } else if (finishMode == 5) {
    // Brushed Titanium
    float brush = _ckNoise2D(vec2(uv.x * 160.0, uv.y * 14.0));
    rough = clamp(0.24 + brush * 0.18, 0.08, 0.92);
    metal = clamp(max(metal, 0.88), 0.0, 0.98);
  } else if (finishMode == 6) {
    // Carbon Fiber
    vec2 cf = uv * 48.0;
    float weave = step(0.5, fract(cf.x)) * step(0.5, fract(cf.y)) + (1.0 - step(0.5, fract(cf.x))) * (1.0 - step(0.5, fract(cf.y)));
    liveryCol *= mix(0.68, 1.05, weave);
    rough = clamp(mix(0.22, 0.52, weave), 0.08, 0.92);
    metal = clamp(mix(0.35, 0.65, weave), 0.0, 0.95);
  } else if (finishMode == 7) {
    // Pearlescent Two-Tone
    float pearl = pow(1.0 - ndotv, 1.35);
    liveryCol = mix(liveryCol, tertiaryLin, pearl * 0.82);
    rough = clamp(min(rough, 0.22), 0.06, 0.96);
    metal = clamp(mix(metal, 0.55, 0.5), 0.0, 0.98);
  } else if (finishMode == 8) {
    // Gold / Copper Leaf
    liveryCol = mix(liveryCol, liveryCol * vec3(1.25, 0.96, 0.52), 0.55);
    rough = clamp(min(rough, 0.18), 0.06, 0.96);
    metal = clamp(max(metal, 0.94), 0.0, 0.98);
  } else if (finishMode == 9) {
    // Obsidian Clearcoat
    liveryCol *= 0.42;
    rough = clamp(min(rough, 0.10), 0.06, 0.96);
    metal = clamp(max(metal, 0.82), 0.0, 0.98);
    clearcoat = max(clearcoat, 0.85);
  } else if (finishMode == 10) {
    // Hard-Light Hologram
    float edge = pow(1.0 - ndotv, 1.8);
    float scan = 0.72 + 0.28 * sin(uv.y * 80.0 - timeSec * max(animSpeed, 1.0) * 6.0);
    patternGlow += (0.28 + edge * 1.15) * scan;
    res.alphaMult = clamp(0.36 + edge * 0.64, 0.30, 1.0);
    rough = 0.15;
    metal = 0.2;
  }

  if (clearcoat > 0.01) {
    rough = mix(rough, 0.09, clearcoat * 0.65);
  }

  float paintBlend = clamp(teamPaintMask * paintOpacity, 0.0, 0.94);
  vec3 shadedPaint = liveryCol * (0.35 + 1.35 * baseLuma);
  vec3 albedo = mix(baseAlbedo, shadedPaint, paintBlend);

  // Procedural Hull Decal Stamp
  int decalType = int(floor(t7.x + 0.5));
  if (decalType > 0) {
    vec2 dp = (uv - vec2(0.5, 0.5 + t7.z)) / max(0.2, t7.y);
    float dMask = _ckEvalDecal(decalType, dp);
    if (dMask > 0.01) {
      vec3 decalLin = hasDecalColor ? pow(max(t8.rgb, vec3(0.0)), vec3(2.2)) : tertiaryLin;
      albedo = mix(albedo, decalLin * (0.45 + 1.15 * baseLuma), dMask * 0.92);
      rough = mix(rough, 0.32, dMask * 0.5);
    }
  }

  // 3-Channel Weathering: Edge Chipping + Panel Grime + Battle Scorch
  if (wearAmount > 0.005) {
    float edgeCurve = clamp(length(worldN.xy) * 1.35, 0.0, 1.0);
    float chipNoise = _ckHash21(floor(uv * 96.0));
    float chipMask = smoothstep(1.0 - wearAmount * 0.85, 1.0, edgeCurve * 0.68 + chipNoise * 0.52) * wearAmount;
    int wearTint = int(floor(t8.w + 0.5));
    vec3 chipCol = vec3(0.42, 0.45, 0.50);
    if (wearTint == 1) {
      chipCol = vec3(0.06, 0.06, 0.07); // Burnt Carbon
    } else if (wearTint == 2) {
      chipCol = vec3(0.88, 0.68, 0.22); // Gold Kintsugi
    } else if (wearTint == 3) {
      chipCol = vec3(0.95, 0.38, 0.12); // Plasma Burn
      patternGlow += chipMask * 0.75;
    }
    albedo = mix(albedo, chipCol * (0.55 + 0.9 * baseLuma), chipMask * 0.85);
    rough = mix(rough, wearTint == 2 ? 0.16 : 0.28, chipMask * 0.7);
    metal = mix(metal, wearTint == 1 ? 0.12 : 0.88, chipMask * 0.7);
  }

  if (grimeAmount > 0.005) {
    float gNoise = _ckNoise2D(uv * 18.0) * 0.6 + _ckNoise2D(uv * 42.0) * 0.4;
    float crevice = (1.0 - smoothstep(0.18, 0.65, baseLuma)) * gNoise * grimeAmount;
    albedo = mix(albedo, vec3(0.05, 0.045, 0.04), clamp(crevice * 0.9, 0.0, 0.78));
    rough = mix(rough, 0.94, clamp(crevice, 0.0, 0.85));
    metal = mix(metal, 0.08, clamp(crevice * 0.8, 0.0, 0.8));
  }

  if (scorchAmount > 0.005) {
    float sNoise = _ckNoise2D(uv * 11.0 + vec2(3.1, 1.7));
    float aftBias = smoothstep(0.35, 0.95, uv.y);
    float scorch = clamp((aftBias * 0.7 + sNoise * 0.55) * scorchAmount, 0.0, 0.9);
    albedo *= (1.0 - scorch * 0.65);
    rough = mix(rough, 0.90, scorch * 0.75);
  }

  float emPulse = animSpeed > 0.001 ? (0.78 + 0.22 * sin(timeSec * animSpeed * 4.0)) : 1.0;
  res.albedo = albedo;
  res.roughness = rough;
  res.metallic = metal;
  if (hasEmissive) {
    res.emissiveColor = pow(max(t2.rgb, vec3(0.0)), vec3(2.2));
    res.hasEmissiveColor = 1.0;
  } else {
    res.emissiveColor = liveryCol;
  }
  res.emissiveGain = max(0.0, t2.a) * emPulse;
  res.patternEmissiveAdd = patternGlow * max(0.35, t2.a) * emPulse;
  return res;
}
`;
