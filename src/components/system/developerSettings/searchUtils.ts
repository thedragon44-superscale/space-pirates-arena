// src/components/system/developerSettings/searchUtils.ts

export function matchesSearch(q: string, ...haystacks: string[]): boolean {
  if (!q) return true;
  return haystacks.some((h) => h.toLowerCase().includes(q));
}

export function getTelemetryVisibility(q: string): boolean {
  return matchesSearch(
    q,
    'live diagnostic telemetry',
    'hover main-thread cloudflare tunnel rtt api waterfall ws stream raspberry pi vitals ping'
  );
}

export function getGraphicsVisibility(q: string) {
  const gRenderer = matchesSearch(q, 'renderer mode ultra webgl2 standard canvas2d shaders');
  const gPreset = matchesSearch(q, 'video quality preset esports balanced ultra custom');
  const gLighting = matchesSearch(q, 'dynamic combat point lighting lasers muzzle explosions');
  const gBloom = matchesSearch(q, 'hdr bloom intensity webgl2 dual-kawase glow');
  const gSpaceDistortion = matchesSearch(q, 'space distortion rift lensing blast ripples');
  const gCameraShake = matchesSearch(q, 'camera micro-shake explosion recoil');
  const gShadows = matchesSearch(q, 'grounding drop-shadows gpu pass ship base');
  const gFxaa = matchesSearch(q, 'fxaa anti-aliasing edge smoothing');
  const gVfxOpacity = matchesSearch(
    q,
    'allied vfx opacity enemy vfx opacity trails weapons esports'
  );
  const visible =
    matchesSearch(q, 'graphics rendering engine shaders vfx') ||
    gRenderer ||
    gPreset ||
    gLighting ||
    gBloom ||
    gSpaceDistortion ||
    gCameraShake ||
    gShadows ||
    gFxaa ||
    gVfxOpacity;
  const showAll = !q || matchesSearch(q, 'graphics rendering engine shaders vfx');

  return {
    visible,
    showAll,
    gRenderer,
    gPreset,
    gLighting,
    gBloom,
    gSpaceDistortion,
    gCameraShake,
    gShadows,
    gFxaa,
    gVfxOpacity,
  };
}

export function getDisplayProfileVisibility(q: string) {
  const dPresets = matchesSearch(
    q,
    'display profile presets crisp low gpu balanced native showcase spa_client_display_v1 canvas resolution scale dpr cap upscale sharpen ui scale target fps cap retina fill-rate'
  );
  const dAutoScale = matchesSearch(q, 'auto-cap scale slow gpu dpr fill-rate stalls drs');
  const dPalette = matchesSearch(
    q,
    'seat color palette accessibility okabe ito deuteranopia tritanopia high contrast colorblind'
  );
  const dBackdrop = matchesSearch(
    q,
    'animated menu starfield backdrop 2d webkitgtk linux hover'
  );
  const dDialogue = matchesSearch(
    q,
    'match dialogue comms-hud commander radio voice chirp match_dialogue_enabled'
  );
  const visible =
    matchesSearch(q, 'display scaling accessibility interface profile') ||
    dPresets ||
    dAutoScale ||
    dPalette ||
    dBackdrop ||
    dDialogue;
  const showAll = !q || matchesSearch(q, 'display scaling accessibility interface profile');

  return {
    visible,
    showAll,
    dPresets,
    dAutoScale,
    dPalette,
    dBackdrop,
    dDialogue,
  };
}

export function getUplinkVisibility(q: string): boolean {
  return matchesSearch(
    q,
    'backend server uplink endpoint live raspberry pi local dev lan wan host'
  );
}

export function getNetworkVisibility(q: string) {
  const nAdaptive = matchesSearch(q, 'adaptive render delay interpolation buffer wan jitter');
  const nDelay = matchesSearch(
    q,
    'minimum fixed interpolation render delay buffer latency ms'
  );
  const nSimLatency = matchesSearch(q, 'simulated network latency wip ms');
  const visible =
    matchesSearch(q, 'network client interpolation') || nAdaptive || nDelay || nSimLatency;
  const showAll = !q || matchesSearch(q, 'network client interpolation');

  return {
    visible,
    showAll,
    nAdaptive,
    nDelay,
    nSimLatency,
  };
}

export function getDebugVisibility(q: string) {
  const dCollisions = matchesSearch(q, 'collision wireframes bounding boxes ships hazards');
  const dRadar = matchesSearch(q, 'radar aggro ranges vision engagement rings');
  const visible = matchesSearch(q, 'debug overlays viewports') || dCollisions || dRadar;
  const showAll = !q || matchesSearch(q, 'debug overlays viewports');

  return {
    visible,
    showAll,
    dCollisions,
    dRadar,
  };
}

export function getSimVisibility(q: string) {
  const sParticles = matchesSearch(q, 'particle density multiplier emitters');
  const sAiTick = matchesSearch(q, 'ai tick interval skip wip simulation');
  const visible =
    matchesSearch(q, 'simulation particles performance') || sParticles || sAiTick;
  const showAll = !q || matchesSearch(q, 'simulation particles performance');

  return {
    visible,
    showAll,
    sParticles,
    sAiTick,
  };
}

export function getAdminTuningVisibility(q: string): boolean {
  return matchesSearch(
    q,
    'admin dev tuning server persisted display defaults drs dynamic resolution render passes kill-switches pbr normal orm bloom starfield nebula projectile trails screen shake decal limit netcode extrapolation texture dim room limits units projectiles broadcast hz telemetry preset label vsync'
  );
}

export function countVisibleHalfCards(q: string): number {
  return [
    getGraphicsVisibility(q).visible,
    getDisplayProfileVisibility(q).visible,
    getNetworkVisibility(q).visible,
    getSimVisibility(q).visible,
    getUplinkVisibility(q),
    getDebugVisibility(q).visible,
  ].filter(Boolean).length;
}

export function countVisibleSections(q: string, isAdmin = false): number {
  return [
    getTelemetryVisibility(q),
    getGraphicsVisibility(q).visible,
    getDisplayProfileVisibility(q).visible,
    getUplinkVisibility(q),
    getNetworkVisibility(q).visible,
    getDebugVisibility(q).visible,
    getSimVisibility(q).visible,
    isAdmin ? getAdminTuningVisibility(q) : false,
  ].filter(Boolean).length;
}
