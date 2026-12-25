// src/services/loginShowcaseService.ts
// Public hydration + Admin curation API client and compiled fallback manifest
// for the Space Pirates Arena Editorial Login Spread.
import { getApiBaseUrl } from '../config';
import { getAuthHeaders } from './walletService';
import spaLoginBg from '../assets/spa_login.webp';

export const LOGIN_FALLBACK_IMAGE_URL = spaLoginBg;

export const LOGIN_SHOWCASE_LIMITS = {
  issueLabel: 36,
  mastheadTag: 36,
  wildCardTitle: 36,
  maxHeroSlides: 8,
  maxCrests: 16,
  slideTabLabel: 18,
  slideSubTag: 24,
  slideKicker: 36,
  slideHeadline: 52,
  slideCaption: 140,
  crestCode: 6,
  crestName: 28,
  crestCaption: 100,
} as const;

export const CREST_ACCENT_SWATCHES: ReadonlyArray<{ label: string; hex: string }> = [
  { label: 'Sky Cyan', hex: '#38bdf8' },
  { label: 'Tactical Cyan', hex: '#00e5ff' },
  { label: 'Corsair Amber', hex: '#f59e0b' },
  { label: 'Vespera Violet', hex: '#a855f7' },
  { label: 'Aether Emerald', hex: '#10b981' },
  { label: 'Crimson Signal', hex: '#f43f5e' },
  { label: 'Solar Gold', hex: '#facc15' },
  { label: 'Steel Slate', hex: '#94a3b8' },
];

export interface LoginHeroSlide {
  id: string;
  assetId: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  tabLabel: string;
  subTag: string;
  kicker: string;
  headline: string;
  caption: string;
  sortOrder: number;
  enabled: boolean;
}

export interface LoginCrestItem {
  id: string;
  assetId: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  code: string;
  name: string;
  caption: string;
  accentColor: string;
  sortOrder: number;
  enabled: boolean;
}

export interface LoginWildCardConfig {
  title: string;
  crests: LoginCrestItem[];
}

export interface LoginShowcaseConfig {
  issueLabel: string;
  mastheadTag: string;
  updatedAt: string;
  version?: number;
  heroSlides: LoginHeroSlide[];
  wildCard: LoginWildCardConfig;
}

export const DEFAULT_LOGIN_SHOWCASE_CONFIG: LoginShowcaseConfig = {
  issueLabel: 'SPA // ISSUE 05',
  mastheadTag: 'OPEN BETA DOSSIER',
  updatedAt: '2026-12-24T00:00:00Z',
  version: 1,
  heroSlides: [
    {
      id: 'slide-1',
      assetId: '',
      imageUrl: spaLoginBg,
      thumbnailUrl: spaLoginBg,
      tabLabel: 'Fleet Docker',
      subTag: 'Bay Staging',
      kicker: 'MECHANIC 01 // FLEET DOCKER',
      headline: 'SLOT PILOTS & RESOLVE CONFLICTS',
      caption: 'Dock ship sprites over live pilot cards and stage campaign or arena squadrons.',
      sortOrder: 0,
      enabled: true,
    },
    {
      id: 'slide-2',
      assetId: '',
      imageUrl: spaLoginBg,
      thumbnailUrl: spaLoginBg,
      tabLabel: 'Pilot Bay',
      subTag: 'Evo & Perks',
      kicker: 'MECHANIC 02 // PILOT BAY',
      headline: 'PROMOTE ACES & UNLOCK DOCTRINES',
      caption: 'Level up officer skill trees, evolve duplicate pulls, and tailor fleet stat modifiers.',
      sortOrder: 1,
      enabled: true,
    },
    {
      id: 'slide-3',
      assetId: '',
      imageUrl: spaLoginBg,
      thumbnailUrl: spaLoginBg,
      tabLabel: 'Characters',
      subTag: 'Naval Lore',
      kicker: 'MECHANIC 03 // CHARACTERS',
      headline: 'COMMANDERS OF THE OUTER SECTORS',
      caption: 'Encounter rival admirals, mercenary captains, and canon naval factions across every sector.',
      sortOrder: 2,
      enabled: true,
    },
    {
      id: 'slide-4',
      assetId: '',
      imageUrl: spaLoginBg,
      thumbnailUrl: spaLoginBg,
      tabLabel: 'Cutscenes',
      subTag: 'Story Beats',
      kicker: 'MECHANIC 04 // CUTSCENES',
      headline: 'VOICED BRIEFINGS & LIVE BARKS',
      caption: 'Experience dynamic campaign transmissions and mid-battle telemetry alerts in real time.',
      sortOrder: 3,
      enabled: true,
    },
    {
      id: 'slide-5',
      assetId: '',
      imageUrl: spaLoginBg,
      thumbnailUrl: spaLoginBg,
      tabLabel: 'Combat / Shields',
      subTag: '60Hz Tactical',
      kicker: 'MECHANIC 05 // COMBAT & SHIELDS',
      headline: 'QUADRANT SHIELDS & FLEET MICRO',
      caption: 'Angle directional arcs, harvest contested resource clusters, and break enemy formations.',
      sortOrder: 4,
      enabled: true,
    },
  ],
  wildCard: {
    title: 'FACTION & SQUAD CRESTS',
    crests: [
      {
        id: 'crest-1',
        assetId: '',
        code: 'IUN',
        name: 'Solaria-Prime',
        caption: 'Project faction and esports team crests directly onto ship shields.',
        accentColor: '#38bdf8',
        sortOrder: 0,
        enabled: true,
      },
      {
        id: 'crest-2',
        assetId: '',
        code: 'NUB',
        name: 'Nebula Syndicate',
        caption: 'Fast-strike corsair fleets built for flanking ambushes and cargo raids.',
        accentColor: '#f59e0b',
        sortOrder: 1,
        enabled: true,
      },
      {
        id: 'crest-3',
        assetId: '',
        code: 'VSP',
        name: 'Vespera Vanguard',
        caption: 'Heavy quadrant-shield bastions holding contested deep-space corridors.',
        accentColor: '#a855f7',
        sortOrder: 2,
        enabled: true,
      },
      {
        id: 'crest-4',
        assetId: '',
        code: 'AET',
        name: 'Aether Directorate',
        caption: 'Precision long-range recon wings with synchronized electronic warfare.',
        accentColor: '#10b981',
        sortOrder: 3,
        enabled: true,
      },
    ],
  },
};

export function resolveShowcaseAssetUrl(rawPath?: string | null, baseUrl?: string): string {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('/assets/narrative/')) {
    const resolvedBase = (baseUrl || getApiBaseUrl()).replace(/\/+$/, '');
    return `${resolvedBase}${trimmed}`;
  }
  return trimmed;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function runeLength(value: string): number {
  return Array.from(value).length;
}

export function validateLoginShowcaseConfig(cfg: LoginShowcaseConfig): Record<string, string> {
  const errors: Record<string, string> = {};

  if (runeLength(cfg.issueLabel.trim()) > LOGIN_SHOWCASE_LIMITS.issueLabel) {
    errors.issueLabel = `Max ${LOGIN_SHOWCASE_LIMITS.issueLabel} characters`;
  }
  if (runeLength(cfg.mastheadTag.trim()) > LOGIN_SHOWCASE_LIMITS.mastheadTag) {
    errors.mastheadTag = `Max ${LOGIN_SHOWCASE_LIMITS.mastheadTag} characters`;
  }
  if (runeLength(cfg.wildCard.title.trim()) > LOGIN_SHOWCASE_LIMITS.wildCardTitle) {
    errors['wildCard.title'] = `Max ${LOGIN_SHOWCASE_LIMITS.wildCardTitle} characters`;
  }
  if (cfg.heroSlides.length > LOGIN_SHOWCASE_LIMITS.maxHeroSlides) {
    errors.heroSlides = `Maximum ${LOGIN_SHOWCASE_LIMITS.maxHeroSlides} hero slides allowed`;
  }
  if (cfg.wildCard.crests.length > LOGIN_SHOWCASE_LIMITS.maxCrests) {
    errors.crests = `Maximum ${LOGIN_SHOWCASE_LIMITS.maxCrests} crests allowed`;
  }

  cfg.heroSlides.forEach((s, idx) => {
    const key = `slide.${idx}`;
    const tabLabel = s.tabLabel.trim();
    const headline = s.headline.trim();
    if (!tabLabel) {
      errors[`${key}.tabLabel`] = 'Required';
    } else if (runeLength(tabLabel) > LOGIN_SHOWCASE_LIMITS.slideTabLabel) {
      errors[`${key}.tabLabel`] = `Max ${LOGIN_SHOWCASE_LIMITS.slideTabLabel} chars`;
    }
    if (runeLength(s.subTag.trim()) > LOGIN_SHOWCASE_LIMITS.slideSubTag) {
      errors[`${key}.subTag`] = `Max ${LOGIN_SHOWCASE_LIMITS.slideSubTag} chars`;
    }
    if (runeLength(s.kicker.trim()) > LOGIN_SHOWCASE_LIMITS.slideKicker) {
      errors[`${key}.kicker`] = `Max ${LOGIN_SHOWCASE_LIMITS.slideKicker} chars`;
    }
    if (!headline) {
      errors[`${key}.headline`] = 'Required';
    } else if (runeLength(headline) > LOGIN_SHOWCASE_LIMITS.slideHeadline) {
      errors[`${key}.headline`] = `Max ${LOGIN_SHOWCASE_LIMITS.slideHeadline} chars`;
    }
    if (runeLength(s.caption.trim()) > LOGIN_SHOWCASE_LIMITS.slideCaption) {
      errors[`${key}.caption`] = `Max ${LOGIN_SHOWCASE_LIMITS.slideCaption} chars`;
    }
  });

  cfg.wildCard.crests.forEach((c, idx) => {
    const key = `crest.${idx}`;
    const code = c.code.trim();
    const name = c.name.trim();
    if (!code) {
      errors[`${key}.code`] = 'Required';
    } else if (runeLength(code) > LOGIN_SHOWCASE_LIMITS.crestCode) {
      errors[`${key}.code`] = `Max ${LOGIN_SHOWCASE_LIMITS.crestCode} chars`;
    }
    if (!name) {
      errors[`${key}.name`] = 'Required';
    } else if (runeLength(name) > LOGIN_SHOWCASE_LIMITS.crestName) {
      errors[`${key}.name`] = `Max ${LOGIN_SHOWCASE_LIMITS.crestName} chars`;
    }
    if (runeLength(c.caption.trim()) > LOGIN_SHOWCASE_LIMITS.crestCaption) {
      errors[`${key}.caption`] = `Max ${LOGIN_SHOWCASE_LIMITS.crestCaption} chars`;
    }
    const accent = c.accentColor.trim();
    if (accent && !HEX_COLOR_RE.test(accent)) {
      errors[`${key}.accentColor`] = 'Must be #RRGGBB hex';
    }
  });

  return errors;
}

function normalizeShowcasePayload(
  raw: Partial<LoginShowcaseConfig> | null | undefined,
  baseUrl?: string,
  fallbackIfEmpty = false
): LoginShowcaseConfig {
  const slidesRaw = Array.isArray(raw?.heroSlides) ? raw.heroSlides : [];
  const crestsRaw = Array.isArray(raw?.wildCard?.crests) ? raw.wildCard.crests : [];

  const heroSlides: LoginHeroSlide[] = slidesRaw.map((s, idx) => {
    const imgUrl = resolveShowcaseAssetUrl(s.imageUrl, baseUrl);
    const thumbUrl = resolveShowcaseAssetUrl(s.thumbnailUrl || s.imageUrl, baseUrl);
    return {
      id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `slide-${idx + 1}`,
      assetId: typeof s.assetId === 'string' ? s.assetId.trim() : '',
      imageUrl: imgUrl || undefined,
      thumbnailUrl: thumbUrl || undefined,
      tabLabel: typeof s.tabLabel === 'string' ? s.tabLabel : '',
      subTag: typeof s.subTag === 'string' ? s.subTag : '',
      kicker: typeof s.kicker === 'string' ? s.kicker : '',
      headline: typeof s.headline === 'string' ? s.headline : '',
      caption: typeof s.caption === 'string' ? s.caption : '',
      sortOrder: typeof s.sortOrder === 'number' ? s.sortOrder : idx,
      enabled: typeof s.enabled === 'boolean' ? s.enabled : true,
    };
  });

  const crests: LoginCrestItem[] = crestsRaw.map((c, idx) => {
    const imgUrl = resolveShowcaseAssetUrl(c.imageUrl, baseUrl);
    const thumbUrl = resolveShowcaseAssetUrl(c.thumbnailUrl || c.imageUrl, baseUrl);
    return {
      id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `crest-${idx + 1}`,
      assetId: typeof c.assetId === 'string' ? c.assetId.trim() : '',
      imageUrl: imgUrl || undefined,
      thumbnailUrl: thumbUrl || undefined,
      code: typeof c.code === 'string' ? c.code : '',
      name: typeof c.name === 'string' ? c.name : '',
      caption: typeof c.caption === 'string' ? c.caption : '',
      accentColor:
        typeof c.accentColor === 'string' && HEX_COLOR_RE.test(c.accentColor.trim())
          ? c.accentColor.trim().toLowerCase()
          : '#38bdf8',
      sortOrder: typeof c.sortOrder === 'number' ? c.sortOrder : idx,
      enabled: typeof c.enabled === 'boolean' ? c.enabled : true,
    };
  });

  return {
    issueLabel:
      typeof raw?.issueLabel === 'string' && raw.issueLabel.trim()
        ? raw.issueLabel.trim()
        : DEFAULT_LOGIN_SHOWCASE_CONFIG.issueLabel,
    mastheadTag:
      typeof raw?.mastheadTag === 'string' && raw.mastheadTag.trim()
        ? raw.mastheadTag.trim()
        : DEFAULT_LOGIN_SHOWCASE_CONFIG.mastheadTag,
    updatedAt:
      typeof raw?.updatedAt === 'string' && raw.updatedAt.trim()
        ? raw.updatedAt.trim()
        : DEFAULT_LOGIN_SHOWCASE_CONFIG.updatedAt,
    version: typeof raw?.version === 'number' ? raw.version : undefined,
    heroSlides:
      fallbackIfEmpty && heroSlides.length === 0
        ? DEFAULT_LOGIN_SHOWCASE_CONFIG.heroSlides
        : heroSlides,
    wildCard: {
      title:
        typeof raw?.wildCard?.title === 'string' && raw.wildCard.title.trim()
          ? raw.wildCard.title.trim()
          : DEFAULT_LOGIN_SHOWCASE_CONFIG.wildCard.title,
      crests:
        fallbackIfEmpty && crests.length === 0
          ? DEFAULT_LOGIN_SHOWCASE_CONFIG.wildCard.crests
          : crests,
    },
  };
}

/**
 * Fetches the public login showcase manifest silently.
 * Returns null if offline / 5xx / aborted so LoginScreen keeps its compiled fallback seamlessly.
 */
export async function fetchPublicLoginShowcase(
  apiBaseUrl: string,
  signal?: AbortSignal
): Promise<LoginShowcaseConfig | null> {
  const base = apiBaseUrl.replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/api/public/login-showcase`, {
      method: 'GET',
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<LoginShowcaseConfig>;
    return normalizeShowcasePayload(data, base, true);
  } catch {
    return null;
  }
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    return text.trim() || `${fallback} (HTTP ${res.status})`;
  } catch {
    return `${fallback} (HTTP ${res.status})`;
  }
}

export async function adminFetchLoginShowcase(): Promise<LoginShowcaseConfig> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/admin/login-showcase`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, 'Failed to load login spread configuration'));
  }
  const data = (await res.json()) as Partial<LoginShowcaseConfig>;
  return normalizeShowcasePayload(data, base, false);
}

export async function adminSaveLoginShowcase(
  config: LoginShowcaseConfig
): Promise<LoginShowcaseConfig> {
  const base = getApiBaseUrl();
  const payload = {
    issueLabel: config.issueLabel,
    mastheadTag: config.mastheadTag,
    heroSlides: config.heroSlides.map((s, idx) => ({
      id: s.id,
      assetId: s.assetId,
      tabLabel: s.tabLabel,
      subTag: s.subTag,
      kicker: s.kicker,
      headline: s.headline,
      caption: s.caption,
      sortOrder: idx,
      enabled: s.enabled,
    })),
    wildCard: {
      title: config.wildCard.title,
      crests: config.wildCard.crests.map((c, idx) => ({
        id: c.id,
        assetId: c.assetId,
        code: c.code,
        name: c.name,
        caption: c.caption,
        accentColor: c.accentColor,
        sortOrder: idx,
        enabled: c.enabled,
      })),
    },
  };

  const res = await fetch(`${base}/api/admin/login-showcase`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, 'Failed to save login spread configuration'));
  }
  const data = (await res.json()) as Partial<LoginShowcaseConfig>;
  return normalizeShowcasePayload(data, base, false);
}

export async function adminResetLoginShowcase(): Promise<LoginShowcaseConfig> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}/api/admin/login-showcase?reset=true`, {
    method: 'PUT',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res, 'Failed to reset login spread configuration'));
  }
  const data = (await res.json()) as Partial<LoginShowcaseConfig>;
  return normalizeShowcasePayload(data, base, false);
}
