// src/components/common/unitInspect/UnitWebGLInspect.tsx
// Isolated interactive WebGL2 Hangar / Store inspection viewport.
// Supports pointer orbit, wheel zoom, live Cook-Torrance GGX sun + emissive shading,
// animated thruster trail & hex-Fresnel shield previews, optional .glb 3D mesh loading,
// and database-driven livery/trail/shield switching with strict context disposal on unmount.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Award, Crosshair, Eye, Flame, Pause, Play, RotateCcw, Shield, Sparkles, Zap } from 'lucide-react';
import {
  SPRITE_MANIFEST,
  UNIT_ASSET_FILENAMES,
  getUnitNormalImage,
  getUnitOrmImage,
  getUnitRotationOffset,
  getUnitSpriteImage,
  preloadUnitNormalMaps,
  preloadUnitOrmMaps,
  preloadUnitSprites,
} from '@/renderer/spriteRegistry';
import {
  createProgram,
  parseHexRGB,
  probeWebGL2Support,
  queryAnisotropicExtension,
  uploadMipmappedTexture,
} from '@/renderer/webgl2/glUtils';
import {
  type GlbFallbackTextures,
  type GlbGpuMesh,
  createGlbFallbackTextures,
  destroyGlbFallbackTextures,
  destroyGlbGpuMesh,
  parseGlb,
  uploadGlbToGpu,
} from '@/renderer/webgl2/gltfLoader';
import {
  createCosmeticKitLutGlState,
  defaultSPACosmeticKitExtendedFX,
  destroyCosmeticKitLutGlState,
  getCosmeticKitLutRow,
  normalizeSPACosmeticKitExtendedFX,
  resolveCosmeticKit,
  resolveCosmeticPattern,
  resolveFactionCrestAssetKey,
  resolveKitShieldCrestAssetKey,
  subscribeCosmeticKits,
  syncCosmeticKitLutTexture,
} from '@/renderer/webgl2/cosmeticKitLut';
import { CrestAtlas2DArray } from '@/renderer/webgl2/crestAtlas';
import { PatternAtlas2DArray } from '@/renderer/webgl2/patternAtlas';

import {
  HANGAR_BG_FS,
  HANGAR_FX_FS,
  HANGAR_GLB_FS,
  HANGAR_GLB_VS,
  HANGAR_QUAD_VS,
  HANGAR_SHIP_FS,
  HANGAR_SHIP_VS,
} from './hangarShaders';
import type { UnitWebGLInspectProps } from './unitInspectTypes';

function formatPriceCents(cents: number | undefined): string {
  if (cents === undefined || cents <= 0) return 'FREE';
  const dollars = Math.floor(cents / 100);
  const rem = Math.abs(cents % 100);
  return `$${dollars}.${rem < 10 ? '0' : ''}${rem}`;
}

function createSolidGlTex(
  gl: WebGL2RenderingContext,
  rgba: [number, number, number, number]
): WebGLTexture | null {
  const t = gl.createTexture();
  if (!t) return null;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return t;
}

export const UnitWebGLInspect: React.FC<UnitWebGLInspectProps> = ({
  unitType,
  unitDisplayName,
  liveryHex,
  emissiveHex,
  trailHex,
  shieldHex,
  cosmeticKitWireId,
  cosmeticKit,
  factionHex,
  factionSymbolKey,
  shieldImpactTrigger,
  explosionTrigger,
  defaultShowProjectileTest = false,
  glbAssetUrl,
  liveryOptions,
  trailOptions,
  shieldOptions,
  selectedLiveryWireId,
  selectedTrailWireId,
  selectedShieldWireId,
  onSelectLivery,
  onSelectTrail,
  onSelectShield,
  showControls = true,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const webgl2Supported = useMemo(() => probeWebGL2Support(), []);

  const [autoSpin, setAutoSpin] = useState(true);
  const [showShield, setShowShield] = useState(false);
  const [showCrestPreview, setShowCrestPreview] = useState(false);
  const [showTrail, setShowTrail] = useState(true);
  const [showProjTest, setShowProjTest] = useState(defaultShowProjectileTest);
  const [catalogVer, setCatalogVer] = useState(0);
  const [localLiveryId, setLocalLiveryId] = useState<number>(selectedLiveryWireId ?? 0);
  const [localTrailId, setLocalTrailId] = useState<number>(selectedTrailWireId ?? 0);
  const [localShieldId, setLocalShieldId] = useState<number>(selectedShieldWireId ?? 0);

  useEffect(() => subscribeCosmeticKits((v) => setCatalogVer(v)), []);

  const activeLiveryId = selectedLiveryWireId ?? localLiveryId;
  const activeTrailId = selectedTrailWireId ?? localTrailId;
  const activeShieldId = selectedShieldWireId ?? localShieldId;

  const activeLiveryOpt = useMemo(
    () => liveryOptions?.find((o) => o.wireId === activeLiveryId),
    [liveryOptions, activeLiveryId]
  );
  const activeTrailOpt = useMemo(
    () => trailOptions?.find((o) => o.wireId === activeTrailId),
    [trailOptions, activeTrailId]
  );
  const activeShieldOpt = useMemo(
    () => shieldOptions?.find((o) => o.wireId === activeShieldId),
    [shieldOptions, activeShieldId]
  );

  const resolvedCatalogKit = useMemo(
    () => (cosmeticKitWireId ? resolveCosmeticKit(cosmeticKitWireId)?.kit ?? null : null),
    [cosmeticKitWireId, catalogVer]
  );
  const activeKit = cosmeticKit ?? resolvedCatalogKit;
  const activeFx = useMemo(
    () => normalizeSPACosmeticKitExtendedFX(activeKit?.extendedFx),
    [activeKit]
  );

  const effectiveLiveryHex =
    factionHex || activeKit?.primaryHex || activeLiveryOpt?.primaryHex || liveryHex || '#22d3ee';
  const effectiveEmissiveHex =
    activeKit?.emissiveHex || activeLiveryOpt?.emissiveHex || emissiveHex || '';
  const effectiveTrailHex =
    activeKit?.trailCoreHex || activeTrailOpt?.trailHex || trailHex || effectiveLiveryHex;
  const effectiveShieldHex =
    factionHex || activeShieldOpt?.shieldHex || shieldHex || '#38bdf8';
  const effectiveGlbUrl =
    activeKit?.glbAssetUrl || activeLiveryOpt?.glbAssetUrl || glbAssetUrl || '';

  // Mutable render state ref so pointer/props update live at 60Hz with zero React re-init
  const stateRef = useRef({
    yaw: 0,
    pitch: 0.24,
    zoom: 1.08,
    sunAzimuth: -0.72,
    autoSpin: true,
    showShield: false,
    showCrestPreview: false,
    showTrail: true,
    showProjTest: defaultShowProjectileTest,
    impactTimer: 0,
    explosionTimer: 0,
    liveryRgb: parseHexRGB(effectiveLiveryHex, [0.13, 0.83, 0.93]),
    emissiveRgb: [0, 0, 0] as [number, number, number],
    hasEmissiveOverride: false,
    trailRgb: parseHexRGB(effectiveTrailHex, [0.13, 0.83, 0.93]),
    trailOuterRgb: parseHexRGB(effectiveTrailHex, [0.13, 0.83, 0.93]),
    shieldRgb: parseHexRGB(effectiveShieldHex, [0.22, 0.74, 0.97]),
    shieldImpactRgb: [1, 1, 1] as [number, number, number],
    projCoreRgb: [1, 1, 1] as [number, number, number],
    projGlowRgb: parseHexRGB(effectiveLiveryHex, [0.13, 0.83, 0.93]),
    muzzleRgb: [1, 0.85, 0.45] as [number, number, number],
    explosionRgb: parseHexRGB(activeKit?.explosionHex || '', [1.0, 0.65, 0.2]),
    explosionSecondaryRgb: parseHexRGB(activeFx.explosionSecondaryHex || '', [0.22, 0.74, 0.97]),
    crestAssetKey: '',
    cosmeticKitWireId: cosmeticKitWireId ?? 0,
    draftKit: cosmeticKit ?? null,
    activeKit: activeKit ?? null,
    fx: defaultSPACosmeticKitExtendedFX(),
    dragging: false,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    if (shieldImpactTrigger && shieldImpactTrigger > 0) {
      setShowShield(true);
      stateRef.current.impactTimer = 0.55;
    }
  }, [shieldImpactTrigger]);

  useEffect(() => {
    if (explosionTrigger && explosionTrigger > 0) {
      stateRef.current.explosionTimer = 1.15;
    }
  }, [explosionTrigger]);

  useEffect(() => {
    const st = stateRef.current;
    st.autoSpin = autoSpin;
    st.showShield = showShield;
    st.showCrestPreview = showCrestPreview;
    st.showTrail = showTrail;
    st.showProjTest = showProjTest;
    st.liveryRgb = parseHexRGB(effectiveLiveryHex, [0.13, 0.83, 0.93]);
    if (effectiveEmissiveHex.trim().length >= 6) {
      st.emissiveRgb = parseHexRGB(effectiveEmissiveHex, st.liveryRgb);
      st.hasEmissiveOverride = true;
    } else {
      st.hasEmissiveOverride = false;
    }
    st.trailRgb = parseHexRGB(effectiveTrailHex, st.liveryRgb);
    st.trailOuterRgb = parseHexRGB(activeKit?.trailOuterHex || effectiveTrailHex, st.trailRgb);
    st.shieldRgb = parseHexRGB(effectiveShieldHex, [0.22, 0.74, 0.97]);
    st.shieldImpactRgb = parseHexRGB(activeKit?.shieldImpactHex || '', [1, 1, 1]);
    st.projCoreRgb = parseHexRGB(activeKit?.projCoreHex || '', [1, 1, 1]);
    st.projGlowRgb = parseHexRGB(activeKit?.projGlowHex || activeKit?.tracerHex || effectiveLiveryHex, st.liveryRgb);
    st.muzzleRgb = parseHexRGB(activeKit?.muzzleHex || activeKit?.projCoreHex || '', [1, 0.82, 0.4]);
    st.explosionRgb = parseHexRGB(activeKit?.explosionHex || '', [1.0, 0.62, 0.18]);
    st.explosionSecondaryRgb = parseHexRGB(
      activeFx.explosionSecondaryHex || activeKit?.explosionHex || '',
      [0.25, 0.78, 0.98]
    );
    const resolvedCrest = resolveKitShieldCrestAssetKey(activeKit, factionSymbolKey);
    const forcedCrest =
      resolvedCrest ||
      (showCrestPreview
        ? (activeFx.shieldCrestAssetKey ||
            resolveFactionCrestAssetKey(activeKit?.teamFactionKey) ||
            (factionSymbolKey || '').trim())
        : '');
    st.crestAssetKey = forcedCrest;
    st.cosmeticKitWireId = cosmeticKitWireId ?? 0;
    st.draftKit = cosmeticKit ?? null;
    st.activeKit = activeKit ?? null;
    st.fx = activeFx;
  }, [
    autoSpin,
    showShield,
    showCrestPreview,
    showTrail,
    showProjTest,
    effectiveLiveryHex,
    effectiveEmissiveHex,
    effectiveTrailHex,
    effectiveShieldHex,
    factionSymbolKey,
    cosmeticKitWireId,
    cosmeticKit,
    activeKit,
    activeFx,
  ]);

  const glSessionRef = useRef<{
    gl: WebGL2RenderingContext;
    aniso: ReturnType<typeof queryAnisotropicExtension>;
    glbFallbacks: GlbFallbackTextures;
    diffTex: WebGLTexture | null;
    normTex: WebGLTexture | null;
    ormTex: WebGLTexture | null;
    loadedGlb: GlbGpuMesh | null;
    rotOffset: number;
    disposed: boolean;
  } | null>(null);

  // Isolated WebGL2 context lifecycle (strict full disposal on unmount only)
  useEffect(() => {
    if (!webgl2Supported) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    let rafId = 0;

    const aniso = queryAnisotropicExtension(gl);
    const bgProg = createProgram(gl, HANGAR_QUAD_VS, HANGAR_BG_FS);
    const shipProg = createProgram(gl, HANGAR_SHIP_VS, HANGAR_SHIP_FS);
    const fxProg = createProgram(gl, HANGAR_SHIP_VS, HANGAR_FX_FS);
    const glbProg = createProgram(gl, HANGAR_GLB_VS, HANGAR_GLB_FS);

    const quadVao = gl.createVertexArray();
    const quadVbo = gl.createBuffer();
    const quadVerts = new Float32Array([
      -0.5, -0.5, 0, 0,
       0.5, -0.5, 1, 0,
       0.5,  0.5, 1, 1,
      -0.5, -0.5, 0, 0,
       0.5,  0.5, 1, 1,
      -0.5,  0.5, 0, 1,
    ]);
    gl.bindVertexArray(quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    const glbVao = gl.createVertexArray();
    const glbFallbacks: GlbFallbackTextures = createGlbFallbackTextures(gl);

    const fallbackDiff = createSolidGlTex(gl, [180, 210, 230, 255]);
    const fallbackNorm = createSolidGlTex(gl, [128, 128, 255, 255]);
    const fallbackOrm = createSolidGlTex(gl, [140, 128, 0, 0]);
    const lutState = createCosmeticKitLutGlState();
    const crestAtlas = new CrestAtlas2DArray();
    crestAtlas.init(gl, aniso);
    const patternAtlas = new PatternAtlas2DArray();
    patternAtlas.init(gl, aniso);

    const session = {
      gl,
      aniso,
      glbFallbacks,
      diffTex: null as WebGLTexture | null,
      normTex: null as WebGLTexture | null,
      ormTex: null as WebGLTexture | null,
      loadedGlb: null as GlbGpuMesh | null,
      rotOffset: 0,
      disposed: false,
    };
    glSessionRef.current = session;

    const bgLoc = bgProg
      ? {
          res: gl.getUniformLocation(bgProg, 'u_res'),
          time: gl.getUniformLocation(bgProg, 'u_time'),
          zoom: gl.getUniformLocation(bgProg, 'u_zoom'),
          accent: gl.getUniformLocation(bgProg, 'u_accent'),
        }
      : null;

    const shipLoc = shipProg
      ? {
          res: gl.getUniformLocation(shipProg, 'u_res'),
          scale: gl.getUniformLocation(shipProg, 'u_scale'),
          yaw: gl.getUniformLocation(shipProg, 'u_yaw'),
          pitch: gl.getUniformLocation(shipProg, 'u_pitch'),
          diffuse: gl.getUniformLocation(shipProg, 'u_diffuse'),
          normal: gl.getUniformLocation(shipProg, 'u_normal'),
          orm: gl.getUniformLocation(shipProg, 'u_orm'),
          cosmeticLut: gl.getUniformLocation(shipProg, 'u_cosmeticLut'),
          patternAtlas: gl.getUniformLocation(shipProg, 'u_patternAtlas'),
          kitLutRow: gl.getUniformLocation(shipProg, 'u_kitLutRow'),
          sunDir: gl.getUniformLocation(shipProg, 'u_sunDir'),
          liveryRgb: gl.getUniformLocation(shipProg, 'u_liveryRgb'),
          emissiveRgb: gl.getUniformLocation(shipProg, 'u_emissiveRgb'),
          hasEmissiveOverride: gl.getUniformLocation(shipProg, 'u_hasEmissiveOverride'),
          time: gl.getUniformLocation(shipProg, 'u_time'),
        }
      : null;

    const fxLoc = fxProg
      ? {
          res: gl.getUniformLocation(fxProg, 'u_res'),
          scale: gl.getUniformLocation(fxProg, 'u_scale'),
          yaw: gl.getUniformLocation(fxProg, 'u_yaw'),
          pitch: gl.getUniformLocation(fxProg, 'u_pitch'),
          mode: gl.getUniformLocation(fxProg, 'u_mode'),
          color: gl.getUniformLocation(fxProg, 'u_color'),
          color2: gl.getUniformLocation(fxProg, 'u_color2'),
          color3: gl.getUniformLocation(fxProg, 'u_color3'),
          emissiveColor: gl.getUniformLocation(fxProg, 'u_emissiveColor'),
          fxParams: gl.getUniformLocation(fxProg, 'u_fxParams'),
          extParams: gl.getUniformLocation(fxProg, 'u_extParams'),
          crestMeta: gl.getUniformLocation(fxProg, 'u_crestMeta'),
          crestVis: gl.getUniformLocation(fxProg, 'u_crestVis'),
          crestArr: gl.getUniformLocation(fxProg, 'u_crestArr'),
          impactProg: gl.getUniformLocation(fxProg, 'u_impactProg'),
          time: gl.getUniformLocation(fxProg, 'u_time'),
        }
      : null;

    const glbLoc = glbProg
      ? {
          res: gl.getUniformLocation(glbProg, 'u_res'),
          center: gl.getUniformLocation(glbProg, 'u_center'),
          normScale: gl.getUniformLocation(glbProg, 'u_normScale'),
          zoom: gl.getUniformLocation(glbProg, 'u_zoom'),
          yaw: gl.getUniformLocation(glbProg, 'u_yaw'),
          pitch: gl.getUniformLocation(glbProg, 'u_pitch'),
          baseColorTex: gl.getUniformLocation(glbProg, 'u_baseColorTex'),
          ormTex: gl.getUniformLocation(glbProg, 'u_ormTex'),
          emissiveTex: gl.getUniformLocation(glbProg, 'u_emissiveTex'),
          baseColorFactor: gl.getUniformLocation(glbProg, 'u_baseColorFactor'),
          emissiveFactor: gl.getUniformLocation(glbProg, 'u_emissiveFactor'),
          metallicFactor: gl.getUniformLocation(glbProg, 'u_metallicFactor'),
          roughnessFactor: gl.getUniformLocation(glbProg, 'u_roughnessFactor'),
          sunDir: gl.getUniformLocation(glbProg, 'u_sunDir'),
          liveryRgb: gl.getUniformLocation(glbProg, 'u_liveryRgb'),
          emissiveRgb: gl.getUniformLocation(glbProg, 'u_emissiveRgb'),
          hasEmissiveOverride: gl.getUniformLocation(glbProg, 'u_hasEmissiveOverride'),
        }
      : null;

    let lastTs = performance.now();

    const drawFrame = (now: number) => {
      if (session.disposed) return;
      rafId = requestAnimationFrame(drawFrame);
      if (gl.isContextLost()) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) * 0.001));
      lastTs = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = Math.max(1, canvas.clientWidth);
      const cssH = Math.max(1, canvas.clientHeight);
      const pxW = Math.round(cssW * dpr);
      const pxH = Math.round(cssH * dpr);
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }

      const st = stateRef.current;
      if (st.autoSpin && !st.dragging) {
        st.yaw += dt * 0.42;
        st.sunAzimuth += dt * 0.25;
      }
      if (st.impactTimer > 0) {
        st.impactTimer = Math.max(0, st.impactTimer - dt);
      }
      if (st.explosionTimer > 0) {
        st.explosionTimer = Math.max(0, st.explosionTimer - dt);
      }
      crestAtlas.syncPendingUploads(gl);

      const tSec = now * 0.001;
      const sunX = Math.cos(st.sunAzimuth) * 0.72;
      const sunY = Math.sin(st.sunAzimuth) * 0.72;
      const sunZ = 0.68;
      const loadedGlb = session.loadedGlb;
      const rotOffset = session.rotOffset;

      gl.viewport(0, 0, pxW, pxH);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);

      // 1. Hangar turntable backdrop
      if (bgProg && bgLoc) {
        gl.bindVertexArray(quadVao);
        gl.useProgram(bgProg);
        gl.uniform2f(bgLoc.res, pxW, pxH);
        gl.uniform1f(bgLoc.time, tSec);
        gl.uniform1f(bgLoc.zoom, st.zoom);
        gl.uniform3f(bgLoc.accent, st.liveryRgb[0], st.liveryRgb[1], st.liveryRgb[2]);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // 2. Animated aft thruster trail ribbon (additive behind hull; driven by activeKit for saved + draft kits)
      if (st.showTrail && fxProg && fxLoc && !loadedGlb) {
        const kit = st.activeKit;
        const fx = st.fx;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bindVertexArray(quadVao);
        gl.useProgram(fxProg);
        gl.uniform2f(fxLoc.res, pxW, pxH);
        gl.uniform1f(fxLoc.scale, 1.38 * st.zoom);
        gl.uniform1f(fxLoc.yaw, st.yaw);
        gl.uniform1f(fxLoc.pitch, st.pitch);
        gl.uniform1i(fxLoc.mode, 0);
        gl.uniform3f(fxLoc.color, st.trailOuterRgb[0], st.trailOuterRgb[1], st.trailOuterRgb[2]);
        gl.uniform3f(fxLoc.color2, st.trailRgb[0], st.trailRgb[1], st.trailRgb[2]);
        gl.uniform3f(fxLoc.color3, 1, 1, 1);
        gl.uniform4f(
          fxLoc.fxParams,
          kit?.trailWidthScale ?? 1.0,
          kit?.trailLengthScale ?? 1.0,
          kit?.trailStyle ?? 0,
          fx.trailCoreRatio
        );
        gl.uniform4f(fxLoc.extParams, fx.trailFlicker, 0, 0, 0);
        gl.uniform4f(fxLoc.crestMeta, 0, 0, 0, 0);
        gl.uniform4f(fxLoc.crestVis, 0.55, 0.75, 0.35, 0);
        gl.uniform1f(fxLoc.impactProg, 0);
        gl.uniform1f(fxLoc.time, tSec);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // 3. Ship hull (native 3D .glb if loaded, otherwise 2.5D PBR normal+ORM hull)
      if (loadedGlb && loadedGlb.submeshes.length > 0 && glbProg && glbLoc && glbVao) {
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.clearDepth(1.0);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.disable(gl.BLEND);

        gl.useProgram(glbProg);
        gl.uniform2f(glbLoc.res, pxW, pxH);
        gl.uniform3f(glbLoc.center, loadedGlb.center[0], loadedGlb.center[1], loadedGlb.center[2]);
        gl.uniform1f(glbLoc.normScale, loadedGlb.normScale);
        gl.uniform1f(glbLoc.zoom, st.zoom);
        gl.uniform1f(glbLoc.yaw, st.yaw);
        gl.uniform1f(glbLoc.pitch, st.pitch);
        gl.uniform3f(glbLoc.sunDir, sunX, sunY, sunZ);
        gl.uniform3f(glbLoc.liveryRgb, st.liveryRgb[0], st.liveryRgb[1], st.liveryRgb[2]);
        gl.uniform3f(glbLoc.emissiveRgb, st.emissiveRgb[0], st.emissiveRgb[1], st.emissiveRgb[2]);
        gl.uniform1f(glbLoc.hasEmissiveOverride, st.hasEmissiveOverride ? 1.0 : 0.0);
        gl.uniform1i(glbLoc.baseColorTex, 0);
        gl.uniform1i(glbLoc.ormTex, 1);
        gl.uniform1i(glbLoc.emissiveTex, 2);

        gl.bindVertexArray(glbVao);
        for (let s = 0; s < loadedGlb.submeshes.length; s++) {
          const sm = loadedGlb.submeshes[s];
          gl.uniform4f(
            glbLoc.baseColorFactor,
            sm.baseColorFactor[0],
            sm.baseColorFactor[1],
            sm.baseColorFactor[2],
            sm.baseColorFactor[3]
          );
          gl.uniform3f(
            glbLoc.emissiveFactor,
            sm.emissiveFactor[0],
            sm.emissiveFactor[1],
            sm.emissiveFactor[2]
          );
          gl.uniform1f(glbLoc.metallicFactor, sm.metallicFactor);
          gl.uniform1f(glbLoc.roughnessFactor, sm.roughnessFactor);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, sm.baseColorTex);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, sm.ormTex);
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, sm.emissiveTex);

          gl.bindBuffer(gl.ARRAY_BUFFER, sm.vbo);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
          gl.enableVertexAttribArray(2);
          gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sm.ibo);
          gl.drawElements(gl.TRIANGLES, sm.indexCount, sm.indexType, 0);
        }
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.DEPTH_TEST);
      } else if (shipProg && shipLoc) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(quadVao);
        gl.useProgram(shipProg);

        gl.uniform2f(shipLoc.res, pxW, pxH);
        gl.uniform1f(shipLoc.scale, 1.12 * st.zoom);
        gl.uniform1f(shipLoc.yaw, st.yaw + rotOffset);
        gl.uniform1f(shipLoc.pitch, st.pitch);
        gl.uniform3f(shipLoc.sunDir, sunX, sunY, sunZ);
        gl.uniform3f(shipLoc.liveryRgb, st.liveryRgb[0], st.liveryRgb[1], st.liveryRgb[2]);
        gl.uniform3f(shipLoc.emissiveRgb, st.emissiveRgb[0], st.emissiveRgb[1], st.emissiveRgb[2]);
        gl.uniform1f(shipLoc.hasEmissiveOverride, st.hasEmissiveOverride ? 1.0 : 0.0);
        gl.uniform1f(shipLoc.time, tSec);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, session.diffTex ?? fallbackDiff);
        gl.uniform1i(shipLoc.diffuse, 0);

        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, session.normTex ?? fallbackNorm);
        gl.uniform1i(shipLoc.normal, 1);

        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, session.ormTex ?? fallbackOrm);
        gl.uniform1i(shipLoc.orm, 2);

        const lutTex = syncCosmeticKitLutTexture(gl, lutState, st.draftKit);
        const lutRow = st.draftKit
          ? lutState.draftRow
          : getCosmeticKitLutRow(st.cosmeticKitWireId);
        if (lutTex && shipLoc.cosmeticLut !== null) {
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, lutTex);
          gl.uniform1i(shipLoc.cosmeticLut, 3);
        }
        if (st.activeKit) {
          const resolvedPat = resolveCosmeticPattern(
            st.activeKit.patternType,
            st.activeKit.patternKey
          );
          patternAtlas.ensurePatternType(gl, resolvedPat.patternType);
          patternAtlas.flushMipmaps(gl);
        }
        const patTex = patternAtlas.getTexture();
        if (patTex && shipLoc.patternAtlas !== null) {
          gl.activeTexture(gl.TEXTURE4);
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, patTex);
          gl.uniform1i(shipLoc.patternAtlas, 4);
        }
        if (shipLoc.kitLutRow !== null) {
          gl.uniform1i(shipLoc.kitLutRow, lutRow);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // 4. Optional faction-locked shield preview shell (with kit v2 pattern, impact waveform & holographic team crest)
      if ((st.showShield || st.showCrestPreview) && fxProg && fxLoc) {
        const kit = st.activeKit;
        const fx = st.fx;
        const crestTex = crestAtlas.getTexture();
        const crestLayer = st.crestAssetKey && crestTex ? crestAtlas.resolveLayer(st.crestAssetKey) : 0;
        const effectiveCrestMode =
          crestLayer > 0
            ? (fx.shieldCrestMode > 0 ? fx.shieldCrestMode : st.showCrestPreview ? 1 : 0)
            : 0;

        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bindVertexArray(quadVao);
        gl.useProgram(fxProg);
        gl.uniform2f(fxLoc.res, pxW, pxH);
        gl.uniform1f(fxLoc.scale, 1.44 * st.zoom);
        gl.uniform1f(fxLoc.yaw, 0);
        gl.uniform1f(fxLoc.pitch, st.pitch * 0.45);
        gl.uniform1i(fxLoc.mode, 1);
        gl.uniform3f(fxLoc.color, st.shieldRgb[0], st.shieldRgb[1], st.shieldRgb[2]);
        gl.uniform3f(fxLoc.color2, st.shieldImpactRgb[0], st.shieldImpactRgb[1], st.shieldImpactRgb[2]);
        gl.uniform3f(fxLoc.color3, 1, 1, 1);
        gl.uniform3f(fxLoc.emissiveColor, st.emissiveRgb[0], st.emissiveRgb[1], st.emissiveRgb[2]);
        gl.uniform4f(
          fxLoc.fxParams,
          kit?.shieldPattern ?? 0,
          kit?.shieldHexScale ?? 1.0,
          kit?.shieldPulseSpeed ?? 1.0,
          kit?.shieldFresnelPower ?? 2.4
        );
        gl.uniform4f(
          fxLoc.extParams,
          fx.shieldOpacity,
          fx.shieldRimThickness,
          fx.shieldRotationSpeed,
          fx.shieldImpactStyle
        );
        gl.uniform4f(
          fxLoc.crestMeta,
          crestLayer,
          effectiveCrestMode,
          fx.shieldCrestColorMode,
          (fx.shieldCrestAngleDeg * Math.PI) / 180
        );
        gl.uniform4f(
          fxLoc.crestVis,
          fx.shieldCrestScale,
          fx.shieldCrestOpacity,
          fx.shieldCrestScanlines,
          st.hasEmissiveOverride ? 1.0 : 0.0
        );
        if (fxLoc.crestArr !== null) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, crestTex);
          gl.uniform1i(fxLoc.crestArr, 0);
        }
        const impProg = st.impactTimer > 0 ? 1.0 - st.impactTimer / 0.55 : 0.0;
        gl.uniform1f(fxLoc.impactProg, impProg);
        gl.uniform1f(fxLoc.time, tSec);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        if (crestTex) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
        }
      }

      // 5. Optional looping projectile + tracer + muzzle flash test fire
      if (st.showProjTest && fxProg && fxLoc && !loadedGlb) {
        const fx = st.fx;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bindVertexArray(quadVao);
        gl.useProgram(fxProg);
        gl.uniform2f(fxLoc.res, pxW, pxH);
        gl.uniform1f(fxLoc.scale, 1.55 * st.zoom);
        gl.uniform1f(fxLoc.yaw, st.yaw);
        gl.uniform1f(fxLoc.pitch, st.pitch);
        gl.uniform1i(fxLoc.mode, 2);
        gl.uniform3f(fxLoc.color, st.projCoreRgb[0], st.projCoreRgb[1], st.projCoreRgb[2]);
        gl.uniform3f(fxLoc.color2, st.projGlowRgb[0], st.projGlowRgb[1], st.projGlowRgb[2]);
        gl.uniform3f(fxLoc.color3, st.muzzleRgb[0], st.muzzleRgb[1], st.muzzleRgb[2]);
        gl.uniform4f(
          fxLoc.fxParams,
          fx.projStyle,
          fx.projScale,
          fx.tracerLengthScale,
          fx.muzzleStyle
        );
        gl.uniform4f(fxLoc.extParams, 0, 0, 0, 0);
        gl.uniform4f(fxLoc.crestMeta, 0, 0, 0, 0);
        gl.uniform1f(fxLoc.impactProg, 0);
        gl.uniform1f(fxLoc.time, tSec);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }

      // 6. Optional signature death explosion preview ("Test Explosion")
      if (st.explosionTimer > 0 && fxProg && fxLoc) {
        const explProg = 1.0 - st.explosionTimer / 1.15;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        gl.bindVertexArray(quadVao);
        gl.useProgram(fxProg);
        gl.uniform2f(fxLoc.res, pxW, pxH);
        gl.uniform1f(fxLoc.scale, 1.78 * st.zoom);
        gl.uniform1f(fxLoc.yaw, 0);
        gl.uniform1f(fxLoc.pitch, st.pitch * 0.35);
        gl.uniform1i(fxLoc.mode, 3);
        gl.uniform3f(fxLoc.color, st.explosionRgb[0], st.explosionRgb[1], st.explosionRgb[2]);
        gl.uniform3f(
          fxLoc.color2,
          st.explosionSecondaryRgb[0],
          st.explosionSecondaryRgb[1],
          st.explosionSecondaryRgb[2]
        );
        gl.uniform3f(fxLoc.color3, 1, 1, 1);
        gl.uniform4f(fxLoc.fxParams, st.fx.deathFxStyle, explProg, 0, 0);
        gl.uniform4f(fxLoc.extParams, 0, 0, 0, 0);
        gl.uniform4f(fxLoc.crestMeta, 0, 0, 0, 0);
        gl.uniform1f(fxLoc.impactProg, 0);
        gl.uniform1f(fxLoc.time, tSec);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
      }
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      session.disposed = true;
      if (glSessionRef.current === session) {
        glSessionRef.current = null;
      }
      cancelAnimationFrame(rafId);

      if (!gl.isContextLost()) {
        if (session.loadedGlb) destroyGlbGpuMesh(gl, session.loadedGlb);
        session.loadedGlb = null;
        destroyGlbFallbackTextures(gl, glbFallbacks);
        if (session.diffTex) gl.deleteTexture(session.diffTex);
        if (session.normTex) gl.deleteTexture(session.normTex);
        if (session.ormTex) gl.deleteTexture(session.ormTex);
        session.diffTex = null;
        session.normTex = null;
        session.ormTex = null;
        if (fallbackDiff) gl.deleteTexture(fallbackDiff);
        if (fallbackNorm) gl.deleteTexture(fallbackNorm);
        if (fallbackOrm) gl.deleteTexture(fallbackOrm);
        destroyCosmeticKitLutGlState(gl, lutState);
        crestAtlas.destroy(gl);
        patternAtlas.destroy(gl);
        if (quadVbo) gl.deleteBuffer(quadVbo);
        if (quadVao) gl.deleteVertexArray(quadVao);
        if (glbVao) gl.deleteVertexArray(glbVao);
        if (bgProg) gl.deleteProgram(bgProg);
        if (shipProg) gl.deleteProgram(shipProg);
        if (fxProg) gl.deleteProgram(fxProg);
        if (glbProg) gl.deleteProgram(glbProg);
        // Immediately release browser WebGL context slot so the main arena context is never evicted
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
    };
  }, [webgl2Supported]);

  // Swap per-unit textures & .glb mesh without losing the WebGL2 context
  useEffect(() => {
    const session = glSessionRef.current;
    if (!webgl2Supported || !session || session.disposed || session.gl.isContextLost()) return;

    const { gl, aniso, glbFallbacks } = session;
    let cancelled = false;
    const abortController = new AbortController();

    session.rotOffset = getUnitRotationOffset(unitType);

    let localDiffTex: WebGLTexture | null = null;
    let localNormTex: WebGLTexture | null = null;
    let localOrmTex: WebGLTexture | null = null;
    let localGlb: GlbGpuMesh | null = null;

    const uploadUnitTextures = () => {
      if (cancelled || session.disposed || gl.isContextLost()) return;
      const dImg = getUnitSpriteImage(unitType);
      const nImg = getUnitNormalImage(unitType);
      const oImg = getUnitOrmImage(unitType);
      if (dImg && !localDiffTex) {
        localDiffTex = uploadMipmappedTexture(gl, dImg, aniso);
        session.diffTex = localDiffTex;
      }
      if (nImg && !localNormTex) {
        localNormTex = uploadMipmappedTexture(gl, nImg, aniso);
        session.normTex = localNormTex;
      }
      if (oImg && !localOrmTex) {
        localOrmTex = uploadMipmappedTexture(gl, oImg, aniso);
        session.ormTex = localOrmTex;
      }
    };

    uploadUnitTextures();
    void Promise.all([preloadUnitSprites(), preloadUnitNormalMaps(), preloadUnitOrmMaps()]).then(
      uploadUnitTextures
    );

    if (effectiveGlbUrl) {
      void fetch(effectiveGlbUrl, { signal: abortController.signal })
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((buf) => {
          if (!buf || cancelled || session.disposed || gl.isContextLost()) return;
          const parsed = parseGlb(buf);
          localGlb = uploadGlbToGpu(gl, parsed, unitType, aniso, glbFallbacks);
          session.loadedGlb = localGlb;
        })
        .catch(() => {
          // Graceful fallback to 2.5D PBR ship hull
        });
    }

    return () => {
      cancelled = true;
      abortController.abort();
      if (!session.disposed && !gl.isContextLost()) {
        if (localGlb) {
          destroyGlbGpuMesh(gl, localGlb);
          if (session.loadedGlb === localGlb) session.loadedGlb = null;
        }
        if (localDiffTex) {
          gl.deleteTexture(localDiffTex);
          if (session.diffTex === localDiffTex) session.diffTex = null;
        }
        if (localNormTex) {
          gl.deleteTexture(localNormTex);
          if (session.normTex === localNormTex) session.normTex = null;
        }
        if (localOrmTex) {
          gl.deleteTexture(localOrmTex);
          if (session.ormTex === localOrmTex) session.ormTex = null;
        }
      }
    };
  }, [webgl2Supported, unitType, effectiveGlbUrl]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current;
    st.dragging = true;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current;
    if (!st.dragging) return;
    const dx = e.clientX - st.lastX;
    const dy = e.clientY - st.lastY;
    st.lastX = e.clientX;
    st.lastY = e.clientY;
    st.yaw += dx * 0.012;
    st.pitch = Math.max(-0.85, Math.min(0.85, st.pitch + dy * 0.008));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    stateRef.current.dragging = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  // Attach non-passive wheel listener so preventDefault() stops ancestor scroll without browser warnings
  useEffect(() => {
    if (!webgl2Supported) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const st = stateRef.current;
      const next = st.zoom * (e.deltaY > 0 ? 0.92 : 1.08);
      st.zoom = Math.max(0.65, Math.min(2.2, next));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [webgl2Supported]);

  const handleResetView = () => {
    const st = stateRef.current;
    st.yaw = 0;
    st.pitch = 0.24;
    st.zoom = 1.08;
    st.sunAzimuth = -0.72;
  };

  const fallbackSpriteUrl = useMemo(() => {
    const fn = UNIT_ASSET_FILENAMES[unitType] || 'flagship.png';
    return SPRITE_MANIFEST[fn]?.url || '';
  }, [unitType]);

  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-md border border-[var(--spa-border-dim)] bg-[#060b16] select-none ${className}`}
    >
      {/* WebGL2 Hangar Viewport */}
      <div className="relative flex-1 min-h-[240px] w-full overflow-hidden">
        {webgl2Supported ? (
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="block h-full w-full cursor-grab active:cursor-grabbing touch-none"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#060b16] p-6">
            {fallbackSpriteUrl ? (
              <img
                src={fallbackSpriteUrl}
                alt={unitDisplayName || unitType}
                className="max-h-48 max-w-48 object-contain"
              />
            ) : (
              <span className="font-mono text-xs text-slate-400">Preview Unavailable</span>
            )}
          </div>
        )}

        {/* Top-Left Unit Title Overlay */}
        <div className="pointer-events-none absolute top-2.5 left-3 flex items-center gap-2">
          <Eye className="size-3.5 text-[var(--spa-cyan)]" />
          <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">
            {unitDisplayName || unitType}
          </span>
          <span className="rounded border border-cyan-500/30 bg-slate-950/70 px-1.5 py-0.5 font-mono text-[10px] text-cyan-300">
            {webgl2Supported ? 'GGX LIVE' : '2D FALLBACK'}
          </span>
        </div>

        {/* Top-Right Hangar Controls */}
        {showControls && (
          <div className="absolute top-2 right-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setAutoSpin((v) => !v)}
              title={autoSpin ? 'Pause Turntable' : 'Resume Turntable'}
              className="flex size-7 items-center justify-center rounded border border-slate-700/80 bg-slate-950/80 text-slate-200 hover:border-cyan-400/70 hover:text-cyan-300 cursor-pointer"
            >
              {autoSpin ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setShowTrail((v) => !v)}
              title="Toggle Thruster Trail"
              className={`flex size-7 items-center justify-center rounded border bg-slate-950/80 cursor-pointer ${
                showTrail
                  ? 'border-amber-400/70 text-amber-300'
                  : 'border-slate-700/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowShield((v) => !v)}
              title="Toggle Shield Shell Preview"
              className={`flex size-7 items-center justify-center rounded border bg-slate-950/80 cursor-pointer ${
                showShield
                  ? 'border-cyan-400/70 text-cyan-300'
                  : 'border-slate-700/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Shield className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowCrestPreview((v) => {
                  const next = !v;
                  if (next) setShowShield(true);
                  return next;
                });
              }}
              title="Toggle Holographic Shield Crest Preview"
              className={`flex size-7 items-center justify-center rounded border bg-slate-950/80 cursor-pointer ${
                showCrestPreview
                  ? 'border-violet-400/80 text-violet-300'
                  : 'border-slate-700/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Award className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setShowShield(true);
                stateRef.current.impactTimer = 0.55;
              }}
              title="Trigger Shield Impact Ripple"
              className="flex size-7 items-center justify-center rounded border border-slate-700/80 bg-slate-950/80 text-slate-300 hover:border-sky-400/70 hover:text-sky-300 cursor-pointer"
            >
              <Zap className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                stateRef.current.explosionTimer = 1.15;
              }}
              title="Test Signature Death Explosion"
              className="flex size-7 items-center justify-center rounded border border-slate-700/80 bg-slate-950/80 text-orange-300 hover:border-orange-400/80 hover:text-orange-200 cursor-pointer"
            >
              <Flame className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowProjTest((v) => !v)}
              title="Toggle Projectile & Tracer Test Fire"
              className={`flex size-7 items-center justify-center rounded border bg-slate-950/80 cursor-pointer ${
                showProjTest
                  ? 'border-rose-400/70 text-rose-300'
                  : 'border-slate-700/80 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Crosshair className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetView}
              title="Reset Orbit & Zoom"
              className="flex size-7 items-center justify-center rounded border border-slate-700/80 bg-slate-950/80 text-slate-200 hover:border-cyan-400/70 hover:text-cyan-300 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>
        )}

        {/* Bottom Hint */}
        <div className="pointer-events-none absolute bottom-2 left-3 font-mono text-[10px] text-slate-400/90">
          Drag to orbit · Scroll to zoom
        </div>
      </div>

      {/* Optional Database-Driven Livery / Trail / Shield Selector Strip */}
      {showControls &&
        ((liveryOptions && liveryOptions.length > 0) ||
          (trailOptions && trailOptions.length > 0) ||
          (shieldOptions && shieldOptions.length > 0)) && (
          <div className="flex flex-col gap-2 border-t border-[var(--spa-border-dim)] bg-slate-950/90 p-3">
            {liveryOptions && liveryOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 font-mono text-[10px] uppercase text-slate-400">Livery</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalLiveryId(0);
                    onSelectLivery?.(0);
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                    activeLiveryId === 0
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Standard
                </button>
                {liveryOptions.map((opt) => (
                  <button
                    key={opt.wireId}
                    type="button"
                    onClick={() => {
                      setLocalLiveryId(opt.wireId);
                      onSelectLivery?.(opt.wireId);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                      activeLiveryId === opt.wireId
                        ? 'border-cyan-400 bg-cyan-500/20 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {opt.primaryHex && (
                      <span
                        className="inline-block size-2.5 rounded-[2px] border border-black/50"
                        style={{ backgroundColor: opt.primaryHex }}
                      />
                    )}
                    <span>{opt.displayName}</span>
                    {!opt.owned && opt.priceCents !== undefined && (
                      <span className="text-amber-300">{formatPriceCents(opt.priceCents)}</span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {trailOptions && trailOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 font-mono text-[10px] uppercase text-slate-400">Trail</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalTrailId(0);
                    onSelectTrail?.(0);
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                    activeTrailId === 0
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Standard
                </button>
                {trailOptions.map((opt) => (
                  <button
                    key={opt.wireId}
                    type="button"
                    onClick={() => {
                      setLocalTrailId(opt.wireId);
                      setShowTrail(true);
                      onSelectTrail?.(opt.wireId);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                      activeTrailId === opt.wireId
                        ? 'border-amber-400 bg-amber-500/20 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {opt.trailHex && (
                      <span
                        className="inline-block size-2.5 rounded-[2px] border border-black/50"
                        style={{ backgroundColor: opt.trailHex }}
                      />
                    )}
                    <span>{opt.displayName}</span>
                    {!opt.owned && opt.priceCents !== undefined && (
                      <span className="text-amber-300">{formatPriceCents(opt.priceCents)}</span>
                    )}
                  </button>
                ))}
              </div>
            )}

            {shieldOptions && shieldOptions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="w-14 font-mono text-[10px] uppercase text-slate-400">Shield</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalShieldId(0);
                    onSelectShield?.(0);
                  }}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                    activeShieldId === 0
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  Standard
                </button>
                {shieldOptions.map((opt) => (
                  <button
                    key={opt.wireId}
                    type="button"
                    onClick={() => {
                      setLocalShieldId(opt.wireId);
                      setShowShield(true);
                      onSelectShield?.(opt.wireId);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-[10px] cursor-pointer ${
                      activeShieldId === opt.wireId
                        ? 'border-cyan-400 bg-cyan-500/20 text-white'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {opt.shieldHex && (
                      <span
                        className="inline-block size-2.5 rounded-[2px] border border-black/50"
                        style={{ backgroundColor: opt.shieldHex }}
                      />
                    )}
                    <span>{opt.displayName}</span>
                    {!opt.owned && opt.priceCents !== undefined && (
                      <span className="text-amber-300">{formatPriceCents(opt.priceCents)}</span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
    </div>
  );
};
