import { getEffectiveFactTag, getPartState, PILLARS } from './scoring.ts';
import type { BrandScoreSummary, BrandType, BrandWorkspace } from './types.ts';

export type LogoStyleId = 'wordmark' | 'monogram' | 'badge';
export type LogoVariantId = 'full' | 'dark_mono' | 'white_mono' | 'favicon';
export type WebsiteStyleId = 'editorial' | 'modern' | 'conversion';

export interface BrandPalette {
  primary: string;
  accent: string;
  surface: string;
  inkOnPrimary: string;
  inkOnAccent: string;
  extractedFromBrandHeart: boolean;
  detectedHexes: string[];
}

export interface LogoGenerationInput {
  brandName: string;
  tagline?: string;
  style: LogoStyleId;
  primaryColor: string;
  accentColor: string;
  surfaceColor?: string;
}

export interface LogoSvgBundle {
  style: LogoStyleId;
  initials: string;
  full: string;
  darkMono: string;
  whiteMono: string;
  favicon: string;
}

export interface WebsiteOfferCard {
  title: string;
  detail: string;
}

export interface WebsiteProofPoint {
  label: string;
  detail: string;
  verified: boolean;
}

export interface WebsiteAiCopyOverride {
  headline: string;
  subheadline: string;
  ctaLabel: string;
  storyHeading: string;
  storyBody: string;
  flagshipHeading: string;
  flagshipBody: string;
  offerHighlights: WebsiteOfferCard[];
  proofSummary: string;
  contactBlurb: string;
}

export interface BrandWebsiteDraft {
  brandName: string;
  tagline: string;
  brandType: BrandType;
  heartVersion: number;
  ibeScore: number;
  truthIndex: number;
  palette: BrandPalette;
  style: WebsiteStyleId;
  headline: string;
  subheadline: string;
  ctaLabel: string;
  storyHeading: string;
  storyBody: string;
  storyUnproven: boolean;
  flagshipHeading: string;
  flagshipBody: string;
  flagshipUnproven: boolean;
  offers: WebsiteOfferCard[];
  offersUnproven: boolean;
  proofPoints: WebsiteProofPoint[];
  proofSummary: string;
  contactLine: string;
  websiteUrl?: string;
  aiPolished: boolean;
}

export interface GroundingCitation {
  kind: 'web' | 'maps';
  title: string;
  uri: string;
  reviewSnippets?: string[];
}

const DEFAULT_PALETTES: Record<BrandType, { primary: string; accent: string; surface: string }> = {
  hospitality: { primary: '#1E3A34', accent: '#C67D3B', surface: '#F9F7F3' },
  food_drink: { primary: '#3B2314', accent: '#C95D2D', surface: '#FBF8F4' },
  general: { primary: '#1B1464', accent: '#0071BC', surface: '#F8F9FC' },
};

const HEX_COLOR_RE = /#[0-9a-fA-F]{6}\b/g;

export function isValidHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function normalizeHexColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (isValidHexColor(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback.toUpperCase();
}

export function getContrastInk(hexColor: string): '#FFFFFF' | '#14142B' {
  const clean = normalizeHexColor(hexColor, '#1B1464').slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
  return luminance > 0.38 ? '#14142B' : '#FFFFFF';
}

export function extractBrandPalette(workspace: BrandWorkspace): BrandPalette {
  const defaults = DEFAULT_PALETTES[workspace.brandType] ?? DEFAULT_PALETTES.general;
  const colorRecordText = [
    workspace.items['p2-05']?.answer ?? '',
    workspace.items['p2-06']?.answer ?? '',
    workspace.items['p2-16']?.answer ?? '',
  ].join(' ');

  const rawMatches = colorRecordText.match(HEX_COLOR_RE) ?? [];
  const uniqueHexes: string[] = [];
  for (const hex of rawMatches) {
    const upper = hex.toUpperCase();
    if (!uniqueHexes.includes(upper)) {
      uniqueHexes.push(upper);
    }
  }

  // Pick a dark/strong primary and contrasting accent if multiple hexes exist
  const primary = uniqueHexes[0] ?? defaults.primary;
  const accent =
    uniqueHexes.find((h) => h !== primary && h !== '#FFFFFF' && h !== '#FAFAFA' && h !== '#F8F9FA') ??
    defaults.accent;
  const surface =
    uniqueHexes.find((h) => h !== primary && h !== accent && getContrastInk(h) === '#14142B') ??
    defaults.surface;

  return {
    primary,
    accent,
    surface,
    inkOnPrimary: getContrastInk(primary),
    inkOnAccent: getContrastInk(accent),
    extractedFromBrandHeart: uniqueHexes.length > 0,
    detectedHexes: uniqueHexes,
  };
}

export function extractBrandInitials(brandName: string): string {
  const cleaned = brandName
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return 'BJ';
  if (cleaned.length === 1) {
    return cleaned[0].slice(0, 2).toUpperCase();
  }
  return `${cleaned[0][0]}${cleaned[1][0]}`.toUpperCase();
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeHtml(value: string): string {
  return escapeXml(value);
}

export function sanitizeSafeHref(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function slugifyFilename(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'brand';
}

export function truncateTaglineForSvg(value: string, maxChars: number): string {
  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (cleaned.length <= maxChars) return cleaned;
  const slice = cleaned.slice(0, maxChars - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxChars * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:\-–—]+$/, '').trim()}…`;
}

function renderLogoSvgVariant(
  input: LogoGenerationInput,
  variant: LogoVariantId
): string {
  const brandName = (input.brandName || 'Your Brand').trim().slice(0, 42);
  const taglineMaxChars = input.style === 'wordmark' ? 54 : input.style === 'monogram' ? 46 : 44;
  const tagline = truncateTaglineForSvg(input.tagline || '', taglineMaxChars);
  const initials = extractBrandInitials(brandName);

  const basePrimary = normalizeHexColor(input.primaryColor, '#1B1464');
  const baseAccent = normalizeHexColor(input.accentColor, '#0071BC');

  const primary =
    variant === 'dark_mono' ? '#14142B' : variant === 'white_mono' ? '#FFFFFF' : basePrimary;
  const accent =
    variant === 'dark_mono' ? '#14142B' : variant === 'white_mono' ? '#FFFFFF' : baseAccent;
  const subInk =
    variant === 'dark_mono' ? '#4A4A68' : variant === 'white_mono' ? '#E2E4F0' : '#55547A';
  const markInk =
    variant === 'dark_mono'
      ? '#FFFFFF'
      : variant === 'white_mono'
        ? '#14142B'
        : getContrastInk(primary);

  const safeName = escapeXml(brandName);
  const safeTagline = escapeXml(tagline);
  const safeInitials = escapeXml(initials);

  // Square 1:1 Favicon / App Icon
  if (variant === 'favicon') {
    const rx = input.style === 'monogram' ? 64 : input.style === 'badge' ? 32 : 24;
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="${safeName} square icon">`,
      `  <rect x="4" y="4" width="120" height="120" rx="${rx}" fill="${primary}"/>`,
      input.style === 'badge'
        ? `  <rect x="14" y="14" width="100" height="100" rx="${rx - 8}" fill="none" stroke="${accent}" stroke-width="3"/>`
        : input.style === 'monogram'
          ? `  <circle cx="64" cy="64" r="48" fill="none" stroke="${accent}" stroke-width="3"/>`
          : `  <rect x="26" y="92" width="76" height="6" rx="3" fill="${accent}"/>`,
      `  <text x="64" y="${input.style === 'wordmark' ? '72' : '76'}" text-anchor="middle" font-family="Plus Jakarta Sans, Manrope, system-ui, -apple-system, sans-serif" font-size="44" font-weight="800" letter-spacing="2" fill="${markInk}">${safeInitials}</text>`,
      `</svg>`,
    ].join('\n');
  }

  // Wide lockup (540x160) with safe padding so taglines never clip or touch borders
  const nameFontSize = brandName.length > 22 ? 26 : brandName.length > 15 ? 32 : 38;
  const taglineFontSize = tagline.length > 36 ? 11.5 : 13;

  if (input.style === 'wordmark') {
    const accentY = tagline ? 96 : 108;
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 160" width="540" height="160" role="img" aria-label="${safeName} wordmark logo">`,
      `  <rect x="40" y="44" width="10" height="${tagline ? 72 : 52}" rx="5" fill="${accent}"/>`,
      `  <text x="66" y="${tagline ? 82 : 90}" font-family="Plus Jakarta Sans, Manrope, system-ui, -apple-system, sans-serif" font-size="${nameFontSize}" font-weight="800" letter-spacing="-0.8" fill="${primary}">${safeName}</text>`,
      tagline
        ? `  <line x1="66" y1="${accentY}" x2="148" y2="${accentY}" stroke="${accent}" stroke-width="2.5" stroke-linecap="round"/>`
        : '',
      tagline
        ? `  <text x="66" y="116" font-family="Plus Jakarta Sans, Manrope, system-ui, -apple-system, sans-serif" font-size="${taglineFontSize}" font-weight="600" letter-spacing="0.2" fill="${subInk}">${safeTagline}</text>`
        : '',
      `</svg>`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (input.style === 'monogram') {
    return [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 160" width="540" height="160" role="img" aria-label="${safeName} monogram emblem logo">`,
      `  <circle cx="88" cy="80" r="44" fill="${primary}"/>`,
      `  <circle cx="88" cy="80" r="36" fill="none" stroke="${accent}" stroke-width="2.5"/>`,
      `  <text x="88" y="92" text-anchor="middle" font-family="Plus Jakarta Sans, Manrope, system-ui, -apple-system, sans-serif" font-size="30" font-weight="800" letter-spacing="1.5" fill="${markInk}">${safeInitials}</text>`,
      `  <text x="152" y="${tagline ? 78 : 89}" font-family="Plus Jakarta Sans, Manrope, system-ui, -apple-system, sans-serif" font-size="${Math.min(nameFontSize, 32)}" font-weight="800" letter-spacing="-0.5" fill="${primary}">${safeName}</text>`,
      tagline
        ? `  <text x="152" y="104" font-family="Plus Jakarta Sans, Manrope, system-ui, -apple-system, sans-serif" font-size="${taglineFontSize}" font-weight="500" fill="${subInk}">${safeTagline}</text>`
        : '',
      `</svg>`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  // Badge lockup
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 540 160" width="540" height="160" role="img" aria-label="${safeName} badge lockup logo">`,
    `  <rect x="24" y="24" width="492" height="112" rx="18" fill="none" stroke="${primary}" stroke-width="3"/>`,
    `  <rect x="44" y="44" width="72" height="72" rx="14" fill="${primary}"/>`,
    `  <rect x="51" y="51" width="58" height="58" rx="9" fill="none" stroke="${accent}" stroke-width="2"/>`,
    `  <text x="80" y="90" text-anchor="middle" font-family="Plus Jakarta Sans, Manrope, system-ui, -apple-system, sans-serif" font-size="26" font-weight="800" letter-spacing="1.5" fill="${markInk}">${safeInitials}</text>`,
    `  <text x="134" y="${tagline ? 78 : 88}" font-family="Plus Jakarta Sans, Manrope, system-ui, -apple-system, sans-serif" font-size="${Math.min(nameFontSize, 30)}" font-weight="800" letter-spacing="-0.4" fill="${primary}">${safeName}</text>`,
    tagline
      ? `  <text x="134" y="103" font-family="Plus Jakarta Sans, Manrope, system-ui, -apple-system, sans-serif" font-size="${taglineFontSize}" font-weight="600" fill="${subInk}">${safeTagline}</text>`
      : '',
    `</svg>`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildBrandLogoSvgs(input: LogoGenerationInput): LogoSvgBundle {
  return {
    style: input.style,
    initials: extractBrandInitials(input.brandName),
    full: renderLogoSvgVariant(input, 'full'),
    darkMono: renderLogoSvgVariant(input, 'dark_mono'),
    whiteMono: renderLogoSvgVariant(input, 'white_mono'),
    favicon: renderLogoSvgVariant(input, 'favicon'),
  };
}

function getAnswer(workspace: BrandWorkspace, itemId: string): string {
  return (workspace.items[itemId]?.answer ?? '').trim();
}

function isItemVerified(workspace: BrandWorkspace, itemId: string): boolean {
  const rec = workspace.items[itemId];
  if (!rec) return false;
  return getEffectiveFactTag(rec) === 'verified' && getPartState(rec) === 'proven';
}

function parseOfferHighlights(rawOffers: string, brandType: BrandType): WebsiteOfferCard[] {
  if (rawOffers) {
    const segments = rawOffers
      .split(/\n|;|•|\|/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 6);
    if (segments.length >= 2) {
      return segments.slice(0, 3).map((seg, idx) => {
        const colonIdx = seg.indexOf(':');
        if (colonIdx > 2 && colonIdx < 48) {
          return {
            title: seg.slice(0, colonIdx).trim(),
            detail: seg.slice(colonIdx + 1).trim(),
          };
        }
        return {
          title: `Core Offer ${idx + 1}`,
          detail: seg,
        };
      });
    }
    return [
      {
        title: 'Core Offer & Honest Pricing',
        detail: rawOffers,
      },
    ];
  }

  if (brandType === 'hospitality') {
    return [
      {
        title: 'Direct Stay Package',
        detail: 'Add your core room types and transparent direct rates in Missions (p3-01).',
      },
      {
        title: 'Signature Welcome Experience',
        detail: 'Describe what guests experience in their first five minutes on site.',
      },
    ];
  }
  if (brandType === 'food_drink') {
    return [
      {
        title: 'Signature Menu Favorites',
        detail: 'Add your core dishes or drinks with honest pricing in Missions (p3-01).',
      },
      {
        title: 'Seasonal Tasting or Take-Home Kit',
        detail: 'Highlight your flagship order and direct pickup or reservation benefit.',
      },
    ];
  }
  return [
    {
      title: 'Core Service Package',
      detail: 'Add your core offers with clear pricing in Missions (p3-01) to populate this section.',
    },
    {
      title: 'Direct Booking Advantage',
      detail: 'Share why clients get better clarity and care when booking directly.',
    },
  ];
}

export function buildBrandWebsiteDraft(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  style: WebsiteStyleId,
  aiCopy?: WebsiteAiCopyOverride | null
): BrandWebsiteDraft {
  const palette = extractBrandPalette(workspace);
  const promise = getAnswer(workspace, 'p1-04');
  const purpose = getAnswer(workspace, 'p1-02');
  const origin = getAnswer(workspace, 'p1-01');
  const pitch = getAnswer(workspace, 'p1-09');
  const tagline = workspace.tagline || getAnswer(workspace, 'p1-11') || 'Built on honest promises';
  const difference = getAnswer(workspace, 'p1-07');
  const coreOffersRaw = getAnswer(workspace, 'p3-01');
  const flagshipRaw = getAnswer(workspace, 'p3-02');
  const arrivalRaw = getAnswer(workspace, 'p3-04');
  const directReason = getAnswer(workspace, 'p4-03');
  const contactRaw = getAnswer(workspace, 'p8-06');

  const defaultHeadline =
    promise || pitch || `${workspace.name} — ${tagline}`;
  const defaultSubheadline =
    purpose ||
    difference ||
    `Practical, verifiable quality from ${workspace.name}. Grounded in Brand Heart v${workspace.heartVersion}.`;

  const defaultCta =
    workspace.brandType === 'hospitality'
      ? 'Book Direct'
      : workspace.brandType === 'food_drink'
        ? 'Reserve or Order Direct'
        : 'Start a Direct Inquiry';

  const defaultStoryBody =
    [origin, difference].filter(Boolean).join('\n\n') ||
    'Complete the Founder Origin Story mission (p1-01) in your Brand Heart to populate your authentic brand story here.';

  const defaultFlagshipBody =
    [flagshipRaw, arrivalRaw, directReason].filter(Boolean).join('\n\n') ||
    'Define your Flagship Signature Experience (p3-02) in Missions so visitors know exactly what sets an experience with you apart.';

  const proofPoints: WebsiteProofPoint[] = [];
  const candidateProofIds: Array<{ id: string; label: string }> = [
    { id: 'p1-04', label: 'Brand Promise' },
    { id: 'p3-01', label: 'Honest Pricing' },
    { id: 'p3-03', label: 'Quality Check' },
    { id: 'p8-03', label: 'Clear Policy' },
    { id: 'p8-06', label: 'Real Contact' },
  ];

  for (const cand of candidateProofIds) {
    const ans = getAnswer(workspace, cand.id);
    if (ans) {
      proofPoints.push({
        label: cand.label,
        detail: ans.slice(0, 140),
        verified: isItemVerified(workspace, cand.id),
      });
    }
    if (proofPoints.length >= 3) break;
  }

  if (proofPoints.length === 0) {
    const topPillars = [...score.pillars]
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 3);
    for (const p of topPillars) {
      const def = PILLARS.find((d) => d.id === p.pillarId);
      proofPoints.push({
        label: def?.shortName ?? p.shortName ?? p.pillarId,
        detail: `${p.verifiedFactsCount} proven facts documented in Brand Heart`,
        verified: p.verifiedFactsCount > 0,
      });
    }
  }

  const offers =
    aiCopy && Array.isArray(aiCopy.offerHighlights) && aiCopy.offerHighlights.length > 0
      ? aiCopy.offerHighlights.slice(0, 3)
      : parseOfferHighlights(coreOffersRaw, workspace.brandType);

  return {
    brandName: workspace.name,
    tagline,
    brandType: workspace.brandType,
    heartVersion: workspace.heartVersion,
    ibeScore: score.ibeScore,
    truthIndex: score.truthIndex,
    palette,
    style,
    headline: aiCopy?.headline?.trim() || defaultHeadline,
    subheadline: aiCopy?.subheadline?.trim() || defaultSubheadline,
    ctaLabel: aiCopy?.ctaLabel?.trim() || defaultCta,
    storyHeading: aiCopy?.storyHeading?.trim() || `Why ${workspace.name} exists`,
    storyBody: aiCopy?.storyBody?.trim() || defaultStoryBody,
    storyUnproven: !isItemVerified(workspace, 'p1-01') || !isItemVerified(workspace, 'p1-04'),
    flagshipHeading: aiCopy?.flagshipHeading?.trim() || 'Our signature experience',
    flagshipBody: aiCopy?.flagshipBody?.trim() || defaultFlagshipBody,
    flagshipUnproven: !isItemVerified(workspace, 'p3-02'),
    offers,
    offersUnproven: !isItemVerified(workspace, 'p3-01'),
    proofPoints,
    proofSummary:
      aiCopy?.proofSummary?.trim() ||
      `Every highlight below is traced to ${workspace.name}'s Brand Heart (${score.totalVerifiedFacts} proven facts of ${score.totalPresentFacts} recorded).`,
    contactLine:
      aiCopy?.contactBlurb?.trim() ||
      contactRaw ||
      `Direct inquiries for ${workspace.name} — add your real street address, hours, and human contact in Missions (p8-06).`,
    websiteUrl: sanitizeSafeHref(workspace.websiteUrl) ?? undefined,
    aiPolished: Boolean(aiCopy),
  };
}

export function renderBrandWebsiteHtml(
  draft: BrandWebsiteDraft,
  options: { showUnprovenFlags?: boolean } = {}
): string {
  const showFlags = options.showUnprovenFlags !== false;
  const primary = normalizeHexColor(draft.palette.primary, '#1B1464');
  const accent = normalizeHexColor(draft.palette.accent, '#0071BC');
  const surface = normalizeHexColor(draft.palette.surface, '#F8F9FC');
  const inkOnPrimary = getContrastInk(primary);
  const inkOnAccent = getContrastInk(accent);

  const fontStack =
    draft.style === 'editorial'
      ? 'Georgia, "Times New Roman", serif'
      : 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const bodyStack = 'system-ui, -apple-system, "Segoe UI", sans-serif';

  const heroBg =
    draft.style === 'conversion'
      ? primary
      : draft.style === 'editorial'
        ? surface
        : '#FFFFFF';
  const heroInk = draft.style === 'conversion' ? inkOnPrimary : '#14142B';
  const heroMuted =
    draft.style === 'conversion'
      ? inkOnPrimary === '#FFFFFF'
        ? 'rgba(255,255,255,0.82)'
        : 'rgba(20,20,43,0.75)'
      : '#50506B';
  const ctaBg = draft.style === 'conversion' ? accent : primary;
  const ctaInk = draft.style === 'conversion' ? inkOnAccent : inkOnPrimary;

  const initials = escapeHtml(extractBrandInitials(draft.brandName));
  const safeName = escapeHtml(draft.brandName);
  const safeTagline = escapeHtml(draft.tagline);
  const safeHeadline = escapeHtml(draft.headline);
  const safeSubheadline = escapeHtml(draft.subheadline);
  const safeCta = escapeHtml(draft.ctaLabel);
  const safeStoryHeading = escapeHtml(draft.storyHeading);
  const safeStoryBody = escapeHtml(draft.storyBody).replace(/\n/g, '<br/>');
  const safeFlagshipHeading = escapeHtml(draft.flagshipHeading);
  const safeFlagshipBody = escapeHtml(draft.flagshipBody).replace(/\n/g, '<br/>');
  const safeProofSummary = escapeHtml(draft.proofSummary);
  const safeContact = escapeHtml(draft.contactLine);

  const unprovenBanner = (label: string) =>
    showFlags
      ? `<p class="unproven-note"><strong>Needs proof before publishing:</strong> ${escapeHtml(label)}</p>`
      : '';

  const offerCardsHtml = draft.offers
    .map(
      (offer) => `
        <article class="card">
          <h3>${escapeHtml(offer.title)}</h3>
          <p>${escapeHtml(offer.detail)}</p>
        </article>`
    )
    .join('\n');

  const proofCardsHtml = draft.proofPoints
    .map(
      (pt) => `
        <div class="proof-item">
          <div class="proof-meta">
            <strong>${escapeHtml(pt.label)}</strong>
            <span class="${pt.verified ? 'tag-verified' : 'tag-claimed'}">${pt.verified ? 'Verified fact' : 'Self-reported draft'}</span>
          </div>
          <p>${escapeHtml(pt.detail)}</p>
        </div>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeName} — ${safeTagline}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: ${bodyStack}; color: #14142B; background: #FFFFFF; line-height: 1.6; }
    .container { max-width: 1020px; margin: 0 auto; padding: 0 24px; }
    header { border-bottom: 1px solid #E5E6F0; background: #FFFFFF; }
    .nav { display: flex; align-items: center; justify-content: space-between; gap: 16px; height: 68px; }
    .brand-lockup { display: flex; align-items: center; gap: 10px; font-weight: 800; font-size: 16px; color: ${primary}; text-decoration: none; }
    .brand-mark { width: 32px; height: 32px; border-radius: 8px; background: ${primary}; color: ${inkOnPrimary}; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 800; letter-spacing: 0.5px; }
    .nav-links { display: flex; align-items: center; gap: 20px; font-size: 13px; color: #50506B; }
    .nav-links a { color: inherit; text-decoration: none; font-weight: 600; }
    .nav-cta { display: inline-block; padding: 9px 16px; border-radius: 8px; background: ${primary}; color: ${inkOnPrimary}; font-size: 13px; font-weight: 700; text-decoration: none; }
    .hero { background: ${heroBg}; color: ${heroInk}; padding: 64px 0 56px; border-bottom: 1px solid #E5E6F0; }
    .kicker { font-size: 12px; font-weight: 700; letter-spacing: 0.04em; color: ${draft.style === 'conversion' ? '#FBB03B' : accent}; margin-bottom: 12px; }
    .hero h1 { font-family: ${fontStack}; font-size: clamp(28px, 4vw, 44px); line-height: 1.15; font-weight: 800; max-width: 720px; margin-bottom: 16px; }
    .hero p.lead { font-size: 16px; color: ${heroMuted}; max-width: 640px; margin-bottom: 28px; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
    .btn-primary { display: inline-block; padding: 12px 22px; border-radius: 8px; background: ${ctaBg}; color: ${ctaInk}; font-size: 14px; font-weight: 700; text-decoration: none; }
    .btn-secondary { display: inline-block; padding: 12px 18px; border-radius: 8px; border: 1px solid ${draft.style === 'conversion' ? 'rgba(255,255,255,0.35)' : '#D5D7E5'}; color: ${heroInk}; font-size: 14px; font-weight: 600; text-decoration: none; }
    section { padding: 52px 0; border-bottom: 1px solid #ECEEF5; }
    section.alt { background: ${surface}; }
    h2 { font-family: ${fontStack}; font-size: 26px; line-height: 1.25; color: #14142B; margin-bottom: 12px; }
    .section-sub { font-size: 14px; color: #50506B; max-width: 660px; margin-bottom: 24px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 18px; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 28px; align-items: start; }
    .card { background: #FFFFFF; border: 1px solid #E2E4F0; border-radius: 12px; padding: 20px; }
    .card h3 { font-size: 16px; font-weight: 700; color: ${primary}; margin-bottom: 8px; }
    .card p { font-size: 14px; color: #3D3D58; }
    .proof-item { background: #FFFFFF; border: 1px solid #E2E4F0; border-radius: 10px; padding: 16px; }
    .proof-meta { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; font-size: 13px; }
    .tag-verified { color: #167A4D; font-weight: 700; font-size: 12px; }
    .tag-claimed { color: #8A5A00; font-weight: 700; font-size: 12px; }
    .proof-item p { font-size: 13px; color: #3D3D58; }
    .unproven-note { margin-top: 14px; padding: 10px 14px; border-radius: 8px; background: #FFF8EB; border: 1px solid #F3D19B; font-size: 12px; color: #8A5A00; }
    footer { padding: 36px 0; background: #FFFFFF; font-size: 13px; color: #50506B; }
    .footer-row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; align-items: flex-start; }
    @media (max-width: 640px) {
      .nav-links { display: none; }
      .hero { padding: 40px 0 36px; }
      section { padding: 36px 0; }
    }
  </style>
</head>
<body>
  <header>
    <div class="container nav">
      <a class="brand-lockup" href="#top">
        <span class="brand-mark">${initials}</span>
        <span>${safeName}</span>
      </a>
      <nav class="nav-links" aria-label="Primary">
        <a href="#offers">Offers</a>
        <a href="#story">Story</a>
        <a href="#proof">Proof</a>
        <a href="#contact">Contact</a>
      </nav>
      <a class="nav-cta" href="#contact">${safeCta}</a>
    </div>
  </header>

  <main id="top">
    <div class="hero">
      <div class="container">
        <p class="kicker">${safeTagline}</p>
        <h1>${safeHeadline}</h1>
        <p class="lead">${safeSubheadline}</p>
        <div class="hero-actions">
          <a class="btn-primary" href="#contact">${safeCta}</a>
          <a class="btn-secondary" href="#offers">Explore Core Offers</a>
        </div>
      </div>
    </div>

    <section id="offers">
      <div class="container">
        <h2>Core offers with honest pricing</h2>
        <p class="section-sub">Clear expectations before you book or buy — drawn straight from the ${safeName} Brand Heart.</p>
        <div class="grid-3">
          ${offerCardsHtml}
        </div>
        ${draft.offersUnproven ? unprovenBanner('Core offer pricing is still self-reported in Missions (p3-01). Attach a live menu or rate sheet before publishing.') : ''}
      </div>
    </section>

    <section id="story" class="alt">
      <div class="container grid-2">
        <div>
          <h2>${safeStoryHeading}</h2>
          <p style="font-size:15px;color:#2E2E48;">${safeStoryBody}</p>
          ${draft.storyUnproven ? unprovenBanner('Origin story or promise still needs verified proof in Missions (p1-01 / p1-04).') : ''}
        </div>
        <div class="card">
          <h3>${safeFlagshipHeading}</h3>
          <p>${safeFlagshipBody}</p>
          ${draft.flagshipUnproven ? unprovenBanner('Signature experience is still self-reported (p3-02).') : ''}
        </div>
      </div>
    </section>

    <section id="proof">
      <div class="container">
        <h2>Why customers trust ${safeName}</h2>
        <p class="section-sub">${safeProofSummary}</p>
        <div class="grid-3">
          ${proofCardsHtml}
        </div>
      </div>
    </section>
  </main>

  <footer id="contact">
    <div class="container footer-row">
      <div>
        <p style="font-weight:700;color:#14142B;margin-bottom:4px;">${safeName}</p>
        <p style="max-width:520px;">${safeContact}</p>
      </div>
      <div style="font-size:12px;color:#6E6D8C;">
        Draft layout generated from Brand Heart v${draft.heartVersion}
      </div>
    </div>
  </footer>
</body>
</html>`;
}

export function sanitizeGroundingCitations(rawChunks: unknown): GroundingCitation[] {
  if (!Array.isArray(rawChunks)) return [];
  const results: GroundingCitation[] = [];
  const seenUris = new Set<string>();

  for (const chunk of rawChunks) {
    if (!chunk || typeof chunk !== 'object') continue;
    const obj = chunk as Record<string, unknown>;

    const web = obj.web as Record<string, unknown> | undefined;
    if (web && typeof web.uri === 'string') {
      const safeUri = sanitizeSafeHref(web.uri);
      if (safeUri && !seenUris.has(safeUri)) {
        seenUris.add(safeUri);
        results.push({
          kind: 'web',
          title:
            typeof web.title === 'string' && web.title.trim()
              ? web.title.trim().slice(0, 140)
              : safeUri,
          uri: safeUri,
        });
      }
    }

    const maps = obj.maps as Record<string, unknown> | undefined;
    if (maps && typeof maps.uri === 'string') {
      const safeUri = sanitizeSafeHref(maps.uri);
      if (safeUri && !seenUris.has(safeUri)) {
        seenUris.add(safeUri);
        const snippets: string[] = [];
        const placeSources = maps.placeAnswerSources as
          | { reviewSnippets?: Array<Record<string, unknown>> }
          | undefined;
        if (Array.isArray(placeSources?.reviewSnippets)) {
          for (const snip of placeSources.reviewSnippets.slice(0, 3)) {
            const content =
              typeof snip.content === 'string'
                ? snip.content
                : typeof snip.reviewText === 'string'
                  ? snip.reviewText
                  : '';
            if (content.trim()) {
              snippets.push(content.trim().slice(0, 220));
            }
            const snippetUri =
              typeof snip.googleMapsUri === 'string'
                ? sanitizeSafeHref(snip.googleMapsUri)
                : typeof snip.uri === 'string'
                  ? sanitizeSafeHref(snip.uri)
                  : null;
            if (snippetUri && !seenUris.has(snippetUri)) {
              seenUris.add(snippetUri);
              results.push({
                kind: 'maps',
                title: `${typeof maps.title === 'string' && maps.title.trim() ? maps.title.trim() : 'Google Maps Place'} — Review`,
                uri: snippetUri,
              });
            }
          }
        }
        results.push({
          kind: 'maps',
          title:
            typeof maps.title === 'string' && maps.title.trim()
              ? maps.title.trim().slice(0, 140)
              : 'Google Maps Listing',
          uri: safeUri,
          reviewSnippets: snippets.length > 0 ? snippets : undefined,
        });
      }
    }
  }

  return results;
}
