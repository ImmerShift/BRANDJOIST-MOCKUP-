import { extractDesignTokensFromHtmlAndCss } from './brandTokenExtractor.ts';
import { isSafeHttpProofUrl } from './proofEvidence.ts';
import { extractPublicSignalsFromHtml } from './scanUtils.ts';
import { computeStartingFloor, evaluateWorkspace, PILLARS } from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';
import type {
  BrandItemRecord,
  BrandType,
  BrandWorkspace,
  PillarId,
  RecheckSnapshot,
  SeedItemTemplate,
} from './types.ts';

export type BootstrapDraftSource = 'deterministic' | 'ai_draft';
export type BootstrapDraftConfidence = 'high' | 'medium';

export interface BootstrapSeedDraft {
  itemId: string;
  pillarId: PillarId;
  pillarShortName: string;
  title: string;
  answer: string;
  factTag: 'verified' | 'self_reported';
  source: BootstrapDraftSource;
  confidence: BootstrapDraftConfidence;
  evidenceSnippet: string;
  proofUrl?: string;
  proofLabel?: string;
}

export interface BootstrapBrandColors {
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  allExtractedHex: string[];
}

export interface ScannedPageMeta {
  url: string;
  label: string;
}

export interface ScannedSubpageInput {
  url: string;
  label: string;
  html: string;
}

export interface ExtractedSocialLink {
  platform: string;
  url: string;
  handle?: string;
}

export interface ExtractedSiteMetadata {
  pageTitle: string;
  metaDescription: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  canonicalUrl?: string;
  language?: string;
  schemaType?: string;
  hasHttps: boolean;
  hasViewport: boolean;
  hasFavicon: boolean;
  hasJsonLd: boolean;
  usesGoogleFonts: boolean;
}

export interface UrlBootstrapResult {
  ok: true;
  sourceUrl: string;
  finalUrl: string;
  hostname: string;
  httpStatus: number;
  responseTimeMs: number;
  scannedPages: ScannedPageMeta[];
  suggestedName: string;
  suggestedTagline: string;
  suggestedBrandType: BrandType;
  metadata: ExtractedSiteMetadata;
  brandColors: BootstrapBrandColors;
  fonts: string[];
  socialLinks: ExtractedSocialLink[];
  drafts: BootstrapSeedDraft[];
  suggestedRatings: Record<PillarId, number>;
  suggestedQuizAnswers: number[];
  verifiedCount: number;
  draftCount: number;
  aiEnriched: boolean;
  aiNote?: string;
}

export interface AiBootstrapItemInput {
  itemId: string;
  answer: string;
  evidenceSnippet?: string;
}

export interface AiBootstrapPayload {
  brandName?: string;
  tagline?: string;
  brandType?: BrandType;
  items?: AiBootstrapItemInput[];
}

const CATALOG_BY_ID = new Map<string, SeedItemTemplate>(
  SEED_CATALOG.map((item) => [item.id, item])
);

const PILLAR_SHORT_NAME = new Map<PillarId, string>(
  PILLARS.map((p) => [p.id, p.shortName])
);

// Allowlist of Seed Part IDs that Gemini may draft from public website copy
export const AI_BOOTSTRAP_ALLOWED_IDS = [
  'p1-01', // Written founder origin story
  'p1-02', // One-sentence brand purpose
  'p1-03', // Three to five lived brand values
  'p1-04', // Clear brand promise
  'p1-05', // Primary customer profile
  'p1-06', // Main customer problem documented
  'p1-07', // Clear difference from nearby alternatives
  'p1-09', // Plain-language one-line pitch
  'p1-10', // Brand tone of voice notes
  'p1-11', // Core tagline or sign-off
  'p1-12', // Three proof points backing your story
  'p1-13', // Standard 50-word and 150-word bio
  'p3-01', // Clear list of core offers with honest pricing
  'p3-02', // Flagship signature experience defined
  'p4-02', // Top two customer acquisition channels named
  'p4-03', // Clear reason to book or buy directly
] as const;

const AI_ALLOWED_SET = new Set<string>(AI_BOOTSTRAP_ALLOWED_IDS);

const FREE_SUBDOMAIN_HOSTS = [
  'blogspot.com',
  'wordpress.com',
  'wixsite.com',
  'weebly.com',
  'netlify.app',
  'vercel.app',
  'github.io',
  'carrd.co',
  'linktr.ee',
  'notion.site',
  'squarespace.com',
];

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtmlTags(raw: string): string {
  return decodeEntities(raw.replace(/<[^>]+>/g, ' '));
}

function cleanText(raw: string | undefined, maxLen = 420): string {
  if (!raw) return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function getRootDomain(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/^www\./, '');
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  return parts.slice(-2).join('.');
}

function isCustomDomain(hostname: string): boolean {
  const clean = hostname.toLowerCase().replace(/^www\./, '');
  if (!clean.includes('.')) return false;
  return !FREE_SUBDOMAIN_HOSTS.some((suffix) => clean === suffix || clean.endsWith(`.${suffix}`));
}

function humanizeDomainName(hostname: string): string {
  const clean = hostname.toLowerCase().replace(/^www\./, '');
  const primary = clean.split('.')[0] || 'My Brand';
  return primary
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function extractMetaContent(html: string, nameOrProp: string): string {
  const escaped = nameOrProp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:name|property)=["']${escaped}["'][^>]*content=["']([^"']*)["'][^>]*>`,
    'i'
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${escaped}["'][^>]*>`,
    'i'
  );
  const match = html.match(re1) || html.match(re2);
  return match ? decodeEntities(match[1]) : '';
}

interface ParsedJsonLdSummary {
  name?: string;
  description?: string;
  schemaType?: string;
  email?: string;
  telephone?: string;
  rawLogo?: string;
  sameAs: string[];
}

function extractJsonLdSummary(html: string): ParsedJsonLdSummary {
  const result: ParsedJsonLdSummary = { sameAs: [] };
  const scriptRe = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim()) as unknown;
      const nodes: Array<Record<string, unknown>> = [];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object') nodes.push(item as Record<string, unknown>);
        }
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj['@graph'])) {
          for (const item of obj['@graph']) {
            if (item && typeof item === 'object') nodes.push(item as Record<string, unknown>);
          }
        } else {
          nodes.push(obj);
        }
      }

      for (const node of nodes) {
        const typeRaw = Array.isArray(node['@type'])
          ? String(node['@type'][0] ?? '')
          : typeof node['@type'] === 'string'
            ? node['@type']
            : '';
        if (!result.schemaType && typeRaw) result.schemaType = typeRaw;
        if (!result.name && typeof node.name === 'string' && node.name.trim()) {
          result.name = cleanText(node.name, 80);
        }
        if (!result.description && typeof node.description === 'string' && node.description.trim()) {
          result.description = cleanText(node.description, 260);
        }
        if (!result.email && typeof node.email === 'string') {
          result.email = cleanText(node.email.replace(/^mailto:/i, ''), 120);
        }
        if (!result.telephone && typeof node.telephone === 'string') {
          result.telephone = cleanText(node.telephone, 60);
        }
        if (!result.rawLogo) {
          if (typeof node.logo === 'string') {
            result.rawLogo = cleanText(node.logo, 200);
          } else if (
            node.logo &&
            typeof node.logo === 'object' &&
            typeof (node.logo as Record<string, unknown>).url === 'string'
          ) {
            result.rawLogo = cleanText(String((node.logo as Record<string, unknown>).url), 200);
          }
        }
        if (Array.isArray(node.sameAs)) {
          for (const url of node.sameAs) {
            if (typeof url === 'string' && isSafeHttpProofUrl(url)) {
              result.sameAs.push(url);
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return result;
}

function inferBrandType(text: string, schemaType?: string): BrandType {
  const hay = `${schemaType ?? ''} ${text}`.toLowerCase();
  if (
    /\b(hotel|resort|villa|guesthouse|hostel|boutique stay|lodging|bed and breakfast|b&b|inn|retreat|accommodation|homestay|rooms? & suites?)\b/.test(
      hay
    )
  ) {
    return 'hospitality';
  }
  if (
    /\b(cafe|coffee|roastery|bakery|restaurant|bistro|kitchen|eatery|bar|brewery|tea house|patisserie|dining|menu|catering|food & drink)\b/.test(
      hay
    )
  ) {
    return 'food_drink';
  }
  return 'general';
}

function inferBrandName(params: {
  ogSiteName: string;
  jsonLdName?: string;
  pageTitle: string;
  hostname: string;
}): string {
  if (params.ogSiteName && params.ogSiteName.length >= 2 && params.ogSiteName.length <= 60) {
    return params.ogSiteName;
  }
  if (params.jsonLdName && params.jsonLdName.length >= 2 && params.jsonLdName.length <= 60) {
    return params.jsonLdName;
  }
  if (params.pageTitle) {
    const firstChunk = params.pageTitle.split(/\s+[|\-–—·:]\s+/)[0]?.trim();
    if (firstChunk && firstChunk.length >= 2 && firstChunk.length <= 54) {
      return firstChunk;
    }
  }
  return humanizeDomainName(params.hostname);
}

const SOCIAL_PLATFORM_PATTERNS: Array<{
  platform: string;
  hostRegex: RegExp;
  pathExclude?: RegExp;
}> = [
  { platform: 'Instagram', hostRegex: /(^|\.)instagram\.com$/i, pathExclude: /^\/(p|reel|explore|accounts)\b/i },
  { platform: 'LinkedIn', hostRegex: /(^|\.)linkedin\.com$/i, pathExclude: /^\/(share|feed|jobs)\b/i },
  { platform: 'X / Twitter', hostRegex: /(^|\.)(twitter\.com|x\.com)$/i, pathExclude: /^\/(intent|share|search|home)\b/i },
  { platform: 'Facebook', hostRegex: /(^|\.)facebook\.com$/i, pathExclude: /^\/(sharer|share|dialog)\b/i },
  { platform: 'YouTube', hostRegex: /(^|\.)(youtube\.com|youtu\.be)$/i },
  { platform: 'TikTok', hostRegex: /(^|\.)tiktok\.com$/i },
  { platform: 'Google Maps', hostRegex: /(^|\.)(maps\.google\.|goo\.gl$|g\.page$|maps\.app\.goo\.gl$)/i },
  { platform: 'WhatsApp', hostRegex: /(^|\.)(wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)$/i },
  { platform: 'TripAdvisor', hostRegex: /(^|\.)tripadvisor\./i },
  { platform: 'GitHub', hostRegex: /(^|\.)github\.com$/i },
  { platform: 'Pinterest', hostRegex: /(^|\.)pinterest\./i },
  { platform: 'Threads', hostRegex: /(^|\.)threads\.net$/i },
];

function extractSocialHandle(parsed: URL, platform: string): string | undefined {
  const segments = parsed.pathname
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
  if (segments.length === 0) return parsed.hostname.replace(/^www\./, '');
  if (platform === 'LinkedIn' && segments.length >= 2 && (segments[0] === 'company' || segments[0] === 'in')) {
    return `${segments[0]}/${segments[1]}`;
  }
  if (platform === 'Google Maps') {
    return parsed.hostname.replace(/^www\./, '');
  }
  const first = segments[0];
  if (!first || first.length > 48) return undefined;
  return first.startsWith('@') ? first : `@${first}`;
}

/**
 * Extracts verified, deduplicated social & directory profile URLs from HTML anchors
 * and JSON-LD `sameAs` entries.
 */
export function extractSocialLinks(
  html: string,
  jsonLdSameAs: string[],
  baseUrl?: string
): ExtractedSocialLink[] {
  const candidates: string[] = [...jsonLdSameAs];
  const hrefRe = /href=["'](https?:\/\/[^"'#\s]+)["']/gi;
  let match: RegExpExecArray | null;
  const bounded = html.slice(0, 420_000);
  while ((match = hrefRe.exec(bounded)) !== null) {
    candidates.push(match[1].trim());
  }

  const byPlatform = new Map<string, ExtractedSocialLink>();
  const seenUrls = new Set<string>();

  for (const raw of candidates) {
    if (!isSafeHttpProofUrl(raw)) continue;
    let parsed: URL;
    try {
      parsed = new URL(raw, baseUrl);
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const matchedRule = SOCIAL_PLATFORM_PATTERNS.find((rule) => {
      if (rule.platform === 'Google Maps') {
        return (
          host.startsWith('maps.google.') ||
          host === 'g.page' ||
          host === 'maps.app.goo.gl' ||
          (host === 'goo.gl' && parsed.pathname.startsWith('/maps'))
        );
      }
      if (!rule.hostRegex.test(host)) return false;
      if (rule.pathExclude && rule.pathExclude.test(parsed.pathname)) return false;
      return true;
    });
    if (!matchedRule) continue;

    parsed.hash = '';
    const canonical = parsed.toString().replace(/\/+$/, '');
    if (seenUrls.has(canonical)) continue;
    if (byPlatform.has(matchedRule.platform)) continue;

    seenUrls.add(canonical);
    byPlatform.set(matchedRule.platform, {
      platform: matchedRule.platform,
      url: canonical,
      handle: extractSocialHandle(parsed, matchedRule.platform),
    });
  }

  return Array.from(byPlatform.values());
}

function makeDraft(params: {
  itemId: string;
  answer: string;
  factTag: 'verified' | 'self_reported';
  source: BootstrapDraftSource;
  confidence: BootstrapDraftConfidence;
  evidenceSnippet: string;
  proofUrl?: string;
  proofLabel?: string;
}): BootstrapSeedDraft | null {
  const tmpl = CATALOG_BY_ID.get(params.itemId);
  if (!tmpl) return null;
  const answer = cleanText(params.answer, 480);
  if (!answer) return null;
  const safeProofUrl =
    params.proofUrl && isSafeHttpProofUrl(params.proofUrl) ? params.proofUrl : undefined;
  return {
    itemId: tmpl.id,
    pillarId: tmpl.pillarId,
    pillarShortName: PILLAR_SHORT_NAME.get(tmpl.pillarId) ?? tmpl.pillarId,
    title: tmpl.title,
    answer,
    factTag: params.factTag === 'verified' && safeProofUrl ? 'verified' : 'self_reported',
    source: params.source,
    confidence: params.confidence,
    evidenceSnippet: cleanText(params.evidenceSnippet, 180),
    proofUrl: safeProofUrl,
    proofLabel: safeProofUrl ? cleanText(params.proofLabel ?? 'Verified public website scan', 90) : undefined,
  };
}

/**
 * Extracts clean, bounded visible text from public HTML for optional AI drafting.
 */
export function extractCleanPageSummaryForAi(html: string, maxChars = 4500): string {
  const safe = html.slice(0, 350_000);
  const titleMatch = safe.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripHtmlTags(titleMatch[1]) : '';
  const metaDesc =
    extractMetaContent(safe, 'description') || extractMetaContent(safe, 'og:description');

  const headings: string[] = [];
  const headingRe = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hm: RegExpExecArray | null;
  while ((hm = headingRe.exec(safe)) !== null && headings.length < 18) {
    const txt = stripHtmlTags(hm[1]);
    if (txt.length >= 3 && txt.length <= 140) headings.push(txt);
  }

  const bodyOnly = safe
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');
  const visibleText = stripHtmlTags(bodyOnly).slice(0, Math.min(3200, maxChars));

  return [
    title ? `PAGE TITLE: ${title}` : '',
    metaDesc ? `META DESCRIPTION: ${metaDesc}` : '',
    headings.length > 0 ? `HEADINGS:\n- ${headings.join('\n- ')}` : '',
    visibleText ? `PAGE TEXT EXCERPT:\n${visibleText}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, maxChars);
}

/**
 * Calibrates Quick Score 0..10 pillar ratings based on what was actually found on the live site.
 */
export function deriveSuggestedPillarRatings(drafts: BootstrapSeedDraft[]): Record<PillarId, number> {
  const counts: Record<PillarId, { verified: number; draft: number }> = {
    core_story: { verified: 0, draft: 0 },
    visual_identity: { verified: 0, draft: 0 },
    product_experience: { verified: 0, draft: 0 },
    market_plan: { verified: 0, draft: 0 },
    technology: { verified: 0, draft: 0 },
    brand_activation: { verified: 0, draft: 0 },
    team_branding: { verified: 0, draft: 0 },
    security_trust: { verified: 0, draft: 0 },
  };

  for (const d of drafts) {
    if (d.factTag === 'verified') counts[d.pillarId].verified += 1;
    else counts[d.pillarId].draft += 1;
  }

  const ratings = {} as Record<PillarId, number>;
  for (const pillar of PILLARS) {
    const c = counts[pillar.id];
    const base = 2 + Math.min(4, c.verified * 1.1 + c.draft * 0.6);
    ratings[pillar.id] = Math.max(2, Math.min(7, Math.round(base)));
  }
  return ratings;
}

/**
 * Calibrates the 5 Starting Floor quiz answers based on observed live website maturity.
 */
export function deriveSuggestedQuizAnswers(drafts: BootstrapSeedDraft[]): number[] {
  const byPillar = (pillarId: PillarId) => drafts.filter((d) => d.pillarId === pillarId).length;
  const scoreStep = (count: number, mid: number, high: number) =>
    count >= high ? 75 : count >= mid ? 50 : 25;

  return [
    scoreStep(byPillar('core_story'), 2, 5), // Story & core promise
    scoreStep(byPillar('visual_identity'), 2, 4), // Logo, colors, visual consistency
    scoreStep(byPillar('product_experience'), 1, 2), // Repeatable customer experience
    scoreStep(byPillar('technology') + byPillar('market_plan'), 3, 6), // Website & direct bookings
    scoreStep(byPillar('security_trust'), 1, 3), // Policies & contact trust
  ];
}

export interface BuildDeterministicBootstrapParams {
  sourceUrl: string;
  finalUrl: string;
  html: string;
  stylesheets?: string[];
  subpages?: ScannedSubpageInput[];
  httpStatus?: number;
  responseTimeMs?: number;
}

const SUBPAGE_BUCKETS: Array<{
  bucket: 'about' | 'offers' | 'policies' | 'contact';
  label: string;
  pathRegex: RegExp;
  textRegex: RegExp;
}> = [
  {
    bucket: 'about',
    label: 'About & Story',
    pathRegex: /\/(about|about-us|story|our-story|who-we-are|team|heritage|philosophy)(?:\/|$)/i,
    textRegex: /\b(about|our story|who we are|our team|founder)\b/i,
  },
  {
    bucket: 'offers',
    label: 'Offers & Pricing',
    pathRegex: /\/(pricing|prices|rates|menu|rooms|stays|villas|suites|services|products|shop|packages|offers|book)(?:\/|$)/i,
    textRegex: /\b(pricing|rates|menu|rooms|stays|services|products|shop|packages|offers)\b/i,
  },
  {
    bucket: 'policies',
    label: 'Policies & FAQ',
    pathRegex: /\/(privacy|privacy-policy|terms|refund|refunds|cancellation|returns|policy|policies|faq|help|support)(?:\/|$)/i,
    textRegex: /\b(privacy|terms|refund|cancellation|return policy|faq|policies)\b/i,
  },
  {
    bucket: 'contact',
    label: 'Contact & Hours',
    pathRegex: /\/(contact|contact-us|location|locations|visit|hours|find-us)(?:\/|$)/i,
    textRegex: /\b(contact|visit us|location|hours|find us)\b/i,
  },
];

const SKIP_FILE_EXT_RE = /\.(pdf|png|jpe?g|webp|gif|svg|ico|zip|mp4|mp3|css|js|xml|json)$/i;

/**
 * Discovers up to `maxPages` high-signal same-origin internal subpages (About, Offers/Pricing,
 * Policies, Contact) from homepage anchor tags. Strictly ignores cross-origin hosts and assets.
 */
export function extractKeySubpageLinksFromHtml(
  html: string,
  baseUrl: string,
  maxPages = 3
): ScannedPageMeta[] {
  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return [];
  }
  const baseRoot = base.hostname.toLowerCase().replace(/^www\./, '');
  const basePathNorm = base.pathname.replace(/\/+$/, '') || '/';

  const anchorRe = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  const pickedByBucket = new Map<string, ScannedPageMeta>();
  const seenUrls = new Set<string>();

  let match: RegExpExecArray | null;
  while ((match = anchorRe.exec(html.slice(0, 260_000))) !== null) {
    const rawHref = match[1].trim();
    if (!rawHref || /^(mailto:|tel:|javascript:|data:)/i.test(rawHref)) continue;

    let resolved: URL;
    try {
      resolved = new URL(rawHref, base);
    } catch {
      continue;
    }

    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
    const hostRoot = resolved.hostname.toLowerCase().replace(/^www\./, '');
    if (hostRoot !== baseRoot) continue;

    const cleanPath = resolved.pathname.replace(/\/+$/, '') || '/';
    if (cleanPath === basePathNorm) continue;
    if (SKIP_FILE_EXT_RE.test(cleanPath)) continue;

    resolved.hash = '';
    resolved.search = '';
    const canonical = resolved.toString();
    if (seenUrls.has(canonical)) continue;

    const anchorText = cleanText(match[2].replace(/<[^>]+>/g, ' '), 60);

    for (const rule of SUBPAGE_BUCKETS) {
      if (pickedByBucket.has(rule.bucket)) continue;
      if (rule.pathRegex.test(cleanPath) || (anchorText && rule.textRegex.test(anchorText))) {
        seenUrls.add(canonical);
        pickedByBucket.set(rule.bucket, { url: canonical, label: rule.label });
        break;
      }
    }

    if (pickedByBucket.size >= maxPages) break;
  }

  return Array.from(pickedByBucket.values()).slice(0, maxPages);
}

/**
 * Combines clean text excerpts from the homepage and scanned same-origin subpages
 * into a single bounded prompt excerpt for server-side Gemini draft synthesis.
 */
export function extractMultiPageSummaryForAi(
  homepageHtml: string,
  subpages: ScannedSubpageInput[] = [],
  maxChars = 6000
): string {
  const sections: string[] = [];
  const homeExcerpt = extractCleanPageSummaryForAi(homepageHtml, 3000);
  if (homeExcerpt) {
    sections.push(`[Homepage]\n${homeExcerpt}`);
  }
  const perSubpageBudget = subpages.length > 0 ? Math.floor(2700 / subpages.length) : 0;
  for (const page of subpages) {
    const text = extractCleanPageSummaryForAi(page.html, Math.max(500, perSubpageBudget));
    if (text.length >= 40) {
      sections.push(`[${page.label} — ${page.url}]\n${text}`);
    }
  }
  return sections.join('\n\n').slice(0, maxChars);
}

/**
 * Pure, deterministic URL-to-Brand-Heart extractor combining live public scan signals,
 * multi-page same-origin checks, CSS design tokens (colors, fonts, contrast), OpenGraph/JSON-LD
 * metadata, and technical proof checks into reviewable Seed Part drafts.
 */
export function buildDeterministicUrlBootstrap({
  sourceUrl,
  finalUrl,
  html,
  stylesheets = [],
  subpages = [],
  httpStatus = 200,
  responseTimeMs = 450,
}: BuildDeterministicBootstrapParams): UrlBootstrapResult {
  const safeHtml = html.slice(0, 512_000);
  const safeSubpages = subpages.slice(0, 4).map((sp) => ({
    url: sp.url,
    label: sp.label,
    html: sp.html.slice(0, 200_000),
  }));
  const combinedHtml = [safeHtml, ...safeSubpages.map((sp) => sp.html)].join('\n');
  const scannedPages: ScannedPageMeta[] = [
    { url: finalUrl, label: 'Homepage' },
    ...safeSubpages.map((sp) => ({ url: sp.url, label: sp.label })),
  ];
  let hostname = 'example.com';
  try {
    hostname = new URL(finalUrl).hostname.toLowerCase();
  } catch {
    hostname = 'example.com';
  }
  const rootDomain = getRootDomain(hostname);

  const scan = extractPublicSignalsFromHtml(safeHtml, finalUrl, httpStatus);
  const tokens = extractDesignTokensFromHtmlAndCss({
    sourceUrl,
    finalUrl,
    html: safeHtml,
    stylesheets,
    durationMs: responseTimeMs,
  });

  const ogSiteName = extractMetaContent(safeHtml, 'og:site_name');
  const ogTitle = extractMetaContent(safeHtml, 'og:title');
  const ogDescription = extractMetaContent(safeHtml, 'og:description');
  const ogImage = extractMetaContent(safeHtml, 'og:image') || extractMetaContent(safeHtml, 'twitter:image');
  const canonicalMatch = safeHtml.match(
    /<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i
  );
  const canonicalUrl = canonicalMatch ? canonicalMatch[1].trim() : undefined;
  const langMatch = safeHtml.match(/<html\b[^>]*\blang=["']([a-zA-Z-]+)["']/i);
  const language = langMatch ? langMatch[1].toLowerCase() : undefined;
  const jsonLd = extractJsonLdSummary(safeHtml);
  const socialLinks = extractSocialLinks(combinedHtml, jsonLd.sameAs, finalUrl);
  const usesGoogleFonts =
    /fonts\.googleapis\.com|fonts\.gstatic\.com|fonts\.bunny\.net|api\.fontshare\.com/i.test(
      `${safeHtml}\n${stylesheets.join('\n')}`
    );

  const h1Match = safeHtml.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const h1Text = h1Match ? stripHtmlTags(h1Match[1]).slice(0, 140) : '';

  const suggestedName = inferBrandName({
    ogSiteName,
    jsonLdName: jsonLd.name,
    pageTitle: scan.pageTitle || ogTitle,
    hostname,
  });

  const suggestedTagline = cleanText(
    jsonLd.description || scan.metaDescription || ogDescription || h1Text,
    180
  );

  const suggestedBrandType = inferBrandType(
    `${suggestedName} ${suggestedTagline} ${scan.pageTitle} ${h1Text} ${safeHtml.slice(0, 6000)}`,
    jsonLd.schemaType
  );

  const metadata: ExtractedSiteMetadata = {
    pageTitle: scan.pageTitle || ogTitle || suggestedName,
    metaDescription: scan.metaDescription || ogDescription || '',
    ogTitle: ogTitle || undefined,
    ogDescription: ogDescription || undefined,
    ogImage: ogImage || undefined,
    canonicalUrl: canonicalUrl && isSafeHttpProofUrl(canonicalUrl) ? canonicalUrl : undefined,
    language,
    schemaType: jsonLd.schemaType,
    hasHttps: finalUrl.toLowerCase().startsWith('https://'),
    hasViewport: /<meta[^>]+name=["']viewport["'][^>]*>/i.test(safeHtml),
    hasFavicon: /<link\b[^>]*rel=["'][^"']*(icon|apple-touch-icon|shortcut icon)[^"']*["'][^>]*>/i.test(
      safeHtml
    ),
    hasJsonLd: Boolean(jsonLd.schemaType || jsonLd.name || jsonLd.sameAs.length > 0),
    usesGoogleFonts,
  };

  // Pick clean primary/secondary/accent hex colors for workspace.bookTools
  const brandRoleColors = tokens.colors
    .filter((c) => c.role === 'brand' || c.role === 'accent')
    .map((c) => c.hex);
  const allColors = tokens.colors.map((c) => c.hex);
  const primaryHex = brandRoleColors[0] ?? allColors[0] ?? '#1B1464';
  const secondaryHex =
    brandRoleColors[1] ?? allColors.find((h) => h !== primaryHex) ?? '#0071BC';
  const accentHex =
    brandRoleColors[2] ??
    allColors.find((h) => h !== primaryHex && h !== secondaryHex) ??
    '#FBB03B';
  const fontNames = tokens.fonts.map((f) => f.family).slice(0, 4);

  const draftMap = new Map<string, BootstrapSeedDraft>();
  const addDraft = (draft: BootstrapSeedDraft | null) => {
    if (!draft) return;
    const existing = draftMap.get(draft.itemId);
    if (!existing || (existing.factTag !== 'verified' && draft.factTag === 'verified')) {
      draftMap.set(draft.itemId, draft);
    }
  };

  // 1. Map all FOUND public scan signals as verified facts backed by finalUrl
  const findingByKey = new Map(scan.findings.map((f) => [f.signalKey, f]));
  for (const finding of scan.findings) {
    if (finding.status !== 'found') continue;
    addDraft(
      makeDraft({
        itemId: finding.suggestedItemId,
        answer: finding.suggestedAnswer,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: finding.evidenceSnippet,
        proofUrl: finding.sourceUrl,
        proofLabel: `Live website scan · ${finding.title}`,
      })
    );
  }

  // 2. Design tokens -> Visual Identity (p2-05 colors, p2-06 contrast, p2-07 fonts)
  if (allColors.length >= 2) {
    const palettePreview = allColors.slice(0, 5).join(', ');
    addDraft(
      makeDraft({
        itemId: 'p2-05',
        answer: `Primary palette extracted from live site: ${palettePreview} (Primary ${primaryHex}, Secondary ${secondaryHex}, Accent ${accentHex}).`,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: `Detected ${allColors.length} color tokens in HTML/CSS`,
        proofUrl: finalUrl,
        proofLabel: `Live website tokens · ${hostname}`,
      })
    );
  }

  const aaPassingPairs = tokens.contrastPairs.filter((p) => p.passesAa);
  if (tokens.contrastPairs.length > 0 && aaPassingPairs.length > 0) {
    const best = aaPassingPairs[0];
    addDraft(
      makeDraft({
        itemId: 'p2-06',
        answer: `Readable text contrast verified on live site (${aaPassingPairs.length}/${tokens.contrastPairs.length} key pairs pass WCAG AA; ${best.foregroundHex} on ${best.backgroundHex} = ${best.ratio}:1 ${best.grade}).`,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: `${aaPassingPairs.length}/${tokens.contrastPairs.length} WCAG AA passing pairs`,
        proofUrl: finalUrl,
        proofLabel: `Live contrast check · ${hostname}`,
      })
    );
  }

  if (fontNames.length > 0) {
    const withinLimit = fontNames.length <= 2;
    addDraft(
      makeDraft({
        itemId: 'p2-07',
        answer: withinLimit
          ? `Live site uses ${fontNames.join(' + ')} (${fontNames.length} font ${fontNames.length === 1 ? 'family' : 'families'}, within the 2-font Seed limit).`
          : `Live site loads ${fontNames.length} font families (${fontNames.join(', ')}); review and trim to 2 primary fonts.`,
        factTag: withinLimit ? 'verified' : 'self_reported',
        source: 'deterministic',
        confidence: withinLimit ? 'high' : 'medium',
        evidenceSnippet: `Fonts: ${fontNames.join(', ')}`,
        proofUrl: finalUrl,
        proofLabel: `Live typography scan · ${hostname}`,
      })
    );
  }

  // 2b. Web font licensing signal (p2-08) when open-source Google/Bunny/Fontshare fonts are loaded
  if (usesGoogleFonts && fontNames.length > 0) {
    addDraft(
      makeDraft({
        itemId: 'p2-08',
        answer: `Digital web fonts (${fontNames.slice(0, 2).join(', ')}) are loaded via an open-source webfont CDN on ${hostname}. Confirm print usage rights match.`,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: `Open-source webfont stylesheet linked (${fontNames.slice(0, 2).join(', ')})`,
        proofUrl: finalUrl,
        proofLabel: `Webfont license signal · ${hostname}`,
      })
    );
  }

  // 3. Owned custom domain (p5-01)
  if (isCustomDomain(hostname)) {
    const domainVerified = metadata.hasHttps && httpStatus >= 200 && httpStatus < 400;
    addDraft(
      makeDraft({
        itemId: 'p5-01',
        answer: `Custom domain ${rootDomain} is active and serving ${finalUrl}. Confirm registrar ownership stays in the founder account.`,
        factTag: domainVerified ? 'verified' : 'self_reported',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: `Active custom domain: ${rootDomain} (HTTP ${httpStatus})`,
        proofUrl: finalUrl,
        proofLabel: `Active custom domain · ${rootDomain}`,
      })
    );
  }

  // 4. Custom business email matching domain (p5-03)
  const emailMatches = combinedHtml.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [];
  const allEmails = [...emailMatches, ...(jsonLd.email ? [jsonLd.email] : [])];
  const domainEmail = allEmails.find((e) => e.toLowerCase().endsWith(`@${rootDomain}`));
  if (domainEmail) {
    addDraft(
      makeDraft({
        itemId: 'p5-03',
        answer: `Custom business email ${domainEmail.toLowerCase()} published on ${hostname}.`,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: `Public email: ${domainEmail.toLowerCase()}`,
        proofUrl: finalUrl,
        proofLabel: `Public contact email · ${hostname}`,
      })
    );
  }

  // 5. Fast page response signal (p5-06)
  if (responseTimeMs > 0 && responseTimeMs <= 1800 && httpStatus >= 200 && httpStatus < 400) {
    addDraft(
      makeDraft({
        itemId: 'p5-06',
        answer: `Initial homepage HTML responded in ${responseTimeMs}ms over ${finalUrl}. Keep hero images compressed for mobile visitors.`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: `Initial server response: ${responseTimeMs}ms`,
        proofUrl: finalUrl,
      })
    );
  }

  // 5b. Working click-to-call, map pin, and direct message links (p5-07)
  const hasTelLink = /href=["']tel:[^"']+["']/i.test(combinedHtml);
  const hasMailtoLink = /href=["']mailto:[^"']+["']/i.test(combinedHtml);
  const mapSocial = socialLinks.find((s) => s.platform === 'Google Maps');
  const whatsappSocial = socialLinks.find((s) => s.platform === 'WhatsApp');
  const directLinksFound: string[] = [];
  if (hasTelLink) directLinksFound.push('click-to-call (tel:)');
  if (hasMailtoLink) directLinksFound.push('direct email (mailto:)');
  if (mapSocial) directLinksFound.push('map pin link');
  if (whatsappSocial) directLinksFound.push('WhatsApp message link');
  if (directLinksFound.length > 0) {
    addDraft(
      makeDraft({
        itemId: 'p5-07',
        answer: `Working direct visitor action links verified on ${hostname}: ${directLinksFound.join(', ')}.`,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: `Active links: ${directLinksFound.join(' · ')}`,
        proofUrl: mapSocial?.url ?? whatsappSocial?.url ?? finalUrl,
        proofLabel: `Direct contact links · ${hostname}`,
      })
    );
  }

  // 6. Booking / order system detection (p5-09)
  const hasBookingOrOrder =
    /(book now|reserve|check availability|add to cart|checkout|shopify|calendly|opentable|toasttab|square\.site|stripe\.com\/checkout|booking\.com|cloudbeds|mews)/i.test(
      combinedHtml
    );
  if (hasBookingOrOrder) {
    addDraft(
      makeDraft({
        itemId: 'p5-09',
        answer: `Direct booking, reservation, or order flow detected on ${finalUrl}. Confirm customer records are logged cleanly.`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: 'Booking / checkout action detected in public page',
        proofUrl: finalUrl,
      })
    );
  }

  // 7. Website analytics / visitor counter detection (p5-10)
  const analyticsTools: string[] = [];
  if (/googletagmanager\.com|gtag\(|google-analytics\.com/i.test(safeHtml)) {
    analyticsTools.push('Google Analytics / GTM');
  }
  if (/plausible\.io\/js/i.test(safeHtml)) analyticsTools.push('Plausible Analytics');
  if (/usefathom\.com|cdn\.usefathom/i.test(safeHtml)) analyticsTools.push('Fathom');
  if (/posthog\.com|app\.posthog/i.test(safeHtml)) analyticsTools.push('PostHog');
  if (/umami\.is|cloud\.umami/i.test(safeHtml)) analyticsTools.push('Umami');
  if (analyticsTools.length > 0) {
    addDraft(
      makeDraft({
        itemId: 'p5-10',
        answer: `Website visitor tracking active via ${analyticsTools.join(', ')} on ${finalUrl}.`,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: `Detected: ${analyticsTools.join(', ')}`,
        proofUrl: finalUrl,
        proofLabel: `Analytics tag · ${hostname}`,
      })
    );
  }

  // 8. Refund / cancellation / change policy detection (p8-03)
  const hasRefundPolicy =
    /<a\b[^>]*href=["'][^"']*(refund|return|cancellation|cancel|terms|policy)[^"']*["'][^>]*>/i.test(
      safeHtml
    ) || /\b(refund policy|cancellation policy|return policy)\b/i.test(safeHtml);
  if (hasRefundPolicy) {
    addDraft(
      makeDraft({
        itemId: 'p8-03',
        answer: `Public refund, cancellation, or terms link detected on ${finalUrl}.`,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: 'Policy / cancellation reference found on public page',
        proofUrl: finalUrl,
        proofLabel: `Public policy link · ${hostname}`,
      })
    );
  }

  // 9. Public tagline (p1-11), short bio (p1-13), and central summary (p1-14)
  if (h1Text && h1Text.length >= 6 && h1Text.length <= 95 && h1Text.toLowerCase() !== suggestedName.toLowerCase()) {
    addDraft(
      makeDraft({
        itemId: 'p1-11',
        answer: h1Text,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: `Homepage H1 headline on ${hostname}`,
        proofUrl: finalUrl,
      })
    );
  }

  if (suggestedTagline && suggestedTagline.length >= 24 && !findingByKey.get('page_title_meta')?.status.includes('found')) {
    addDraft(
      makeDraft({
        itemId: 'p1-09',
        answer: suggestedTagline,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: `Public description extracted from ${hostname}`,
        proofUrl: finalUrl,
      })
    );
  }

  if (suggestedTagline && suggestedTagline.length >= 40) {
    addDraft(
      makeDraft({
        itemId: 'p1-13',
        answer: `Short bio draft: ${suggestedName} — ${suggestedTagline}`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: `Meta / schema description on ${hostname}`,
        proofUrl: finalUrl,
      })
    );
  }

  if (suggestedTagline && (h1Text || metadata.pageTitle)) {
    addDraft(
      makeDraft({
        itemId: 'p1-14',
        answer: `${suggestedName} (${rootDomain}): ${suggestedTagline}${
          h1Text && h1Text !== suggestedTagline ? ` Headline: "${h1Text}".` : ''
        }`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: `Synthesized from live metadata & headline on ${hostname}`,
        proofUrl: finalUrl,
      })
    );
  }

  // 10. Social / directory profiles -> Map profile (p4-01), Acquisition channels (p4-02),
  //     Public profile consistency (p2-10), and Content rhythm (p6-02)
  const directoryProfile = socialLinks.find(
    (s) => s.platform === 'Google Maps' || s.platform === 'TripAdvisor'
  );
  if (directoryProfile) {
    addDraft(
      makeDraft({
        itemId: 'p4-01',
        answer: `Public ${directoryProfile.platform} profile linked directly from ${hostname} (${directoryProfile.url}).`,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: `${directoryProfile.platform}: ${directoryProfile.url}`,
        proofUrl: directoryProfile.url,
        proofLabel: `${directoryProfile.platform} listing`,
      })
    );
  }

  if (socialLinks.length > 0) {
    const channelSummary = socialLinks
      .slice(0, 4)
      .map((s) => (s.handle ? `${s.platform} (${s.handle})` : s.platform))
      .join(', ');
    const hasTwoOrMoreChannels = socialLinks.length >= 2;
    addDraft(
      makeDraft({
        itemId: 'p4-02',
        answer: `Public acquisition channels linked on ${rootDomain}: ${channelSummary} alongside direct website traffic.`,
        factTag: hasTwoOrMoreChannels ? 'verified' : 'self_reported',
        source: 'deterministic',
        confidence: hasTwoOrMoreChannels ? 'high' : 'medium',
        evidenceSnippet: `Verified links: ${socialLinks.slice(0, 4).map((s) => s.platform).join(' · ')}`,
        proofUrl: socialLinks[0]?.url ?? finalUrl,
        proofLabel: `Linked public channels · ${hostname}`,
      })
    );
  }

  if ((ogImage || metadata.ogTitle) && socialLinks.length > 0) {
    addDraft(
      makeDraft({
        itemId: 'p2-10',
        answer: `OpenGraph social preview metadata (${ogImage ? 'og:image + ' : ''}${
          metadata.ogTitle ? 'og:title' : 'page title'
        }) is configured alongside ${socialLinks.length} linked public profile${
          socialLinks.length === 1 ? '' : 's'
        } (${socialLinks.slice(0, 3).map((s) => s.platform).join(', ')}).`,
        factTag: ogImage ? 'verified' : 'self_reported',
        source: 'deterministic',
        confidence: ogImage ? 'high' : 'medium',
        evidenceSnippet: `${ogImage ? 'og:image present · ' : ''}${socialLinks.length} social profile link(s)`,
        proofUrl: finalUrl,
        proofLabel: `Social preview & profile links · ${hostname}`,
      })
    );
  }

  const hasBlogOrRss =
    /<link\b[^>]*type=["']application\/(rss|atom)\+xml["'][^>]*>/i.test(safeHtml) ||
    /<a\b[^>]*href=["'][^"']*\/(blog|journal|news|stories|articles|insights)(?:\/|["'])/i.test(
      combinedHtml
    );
  if (hasBlogOrRss || socialLinks.length >= 2) {
    addDraft(
      makeDraft({
        itemId: 'p6-02',
        answer: hasBlogOrRss
          ? `Public content section (blog/journal/RSS) and ${socialLinks.length} linked social channel(s) detected on ${hostname}. Confirm a steady weekly or bi-weekly publishing cadence.`
          : `${socialLinks.length} active public social channels (${socialLinks
              .slice(0, 3)
              .map((s) => s.platform)
              .join(', ')}) linked from ${hostname}. Confirm a steady publishing rhythm.`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: hasBlogOrRss
          ? 'Public blog/journal/RSS link detected'
          : `${socialLinks.length} social channels linked`,
        proofUrl: finalUrl,
      })
    );
  }

  // 10b. Repeat-customer newsletter / email list signup (p4-07) & Testimonials (p6-05)
  const hasNewsletterForm =
    /(newsletter|mailing list|subscribe|join our list|mailchimp|klaviyo|convertkit|substack)/i.test(
      combinedHtml
    ) || /<input\b[^>]*type=["']email["'][^>]*>/i.test(combinedHtml);
  if (hasNewsletterForm) {
    addDraft(
      makeDraft({
        itemId: 'p4-07',
        answer: `Email signup or newsletter opt-in detected on ${hostname}. Confirm clear customer consent wording is stored alongside subscribers.`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: 'Email / newsletter subscription capture detected',
        proofUrl: finalUrl,
      })
    );
  }

  const hasCustomerStories =
    /\b(testimonial|testimonials|customer stories|guest reviews|what our customers say|case studies|trusted by)\b/i.test(
      combinedHtml
    );
  if (hasCustomerStories) {
    addDraft(
      makeDraft({
        itemId: 'p6-05',
        answer: `Public customer testimonials, reviews, or stories section detected on ${hostname}. Confirm permission is documented for featured quotes.`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: 'Customer testimonials / reviews language detected on site',
        proofUrl: finalUrl,
      })
    );
  }

  // 11. Favicon / square app icon check (p2-03)
  if (metadata.hasFavicon) {
    addDraft(
      makeDraft({
        itemId: 'p2-03',
        answer: `Square icon / favicon link tag is active on ${finalUrl} for browser tabs and mobile bookmarks.`,
        factTag: 'verified',
        source: 'deterministic',
        confidence: 'high',
        evidenceSnippet: 'Detected favicon / apple-touch-icon link in HTML <head>',
        proofUrl: finalUrl,
        proofLabel: `Site favicon active · ${hostname}`,
      })
    );
  }

  // 12. Primary logo mark detection (p2-01)
  const hasHeaderLogo =
    /<(?:img|svg)\b[^>]*(?:class|id|alt|aria-label)=["'][^"']*logo[^"']*["'][^>]*>/i.test(safeHtml) ||
    Boolean(jsonLd.rawLogo);
  if (hasHeaderLogo) {
    addDraft(
      makeDraft({
        itemId: 'p2-01',
        answer: `Brand logo element is live on ${finalUrl}. Upload or link the editable SVG/vector master file to mark this fully proven.`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: 'Detected logo asset in site header or schema markup',
        proofUrl: finalUrl,
      })
    );
  }

  // 13. Real photography / OG cover image check (p2-09)
  const imgMatches = safeHtml.match(/<img\b[^>]*>/gi) ?? [];
  if (ogImage || imgMatches.length >= 2) {
    addDraft(
      makeDraft({
        itemId: 'p2-09',
        answer: ogImage
          ? `Site publishes a branded social preview image (og:image) and ${imgMatches.length} homepage photo element(s). Confirm all photos are fresh, real, and well-lit.`
          : `Detected ${imgMatches.length} image elements on ${finalUrl}. Confirm photos reflect your real product or space.`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: ogImage
          ? `og:image present · ${imgMatches.length} <img> tags`
          : `${imgMatches.length} <img> tags detected`,
        proofUrl: finalUrl,
      })
    );
  }

  // 14. Basic accessibility check: <html lang> + <img> alt-text coverage (p5-08)
  const hasHtmlLang = /<html\b[^>]*\blang=["'][a-z]{2,}/i.test(safeHtml);
  const allImgs = combinedHtml.match(/<img\b[^>]*>/gi) ?? [];
  const imgsWithAlt = allImgs.filter((tag) => /\balt=["'][^"']+["']/i.test(tag));
  if (hasHtmlLang && (allImgs.length === 0 || imgsWithAlt.length > 0)) {
    const ratio = allImgs.length === 0 ? 1 : imgsWithAlt.length / allImgs.length;
    const pct = Math.round(ratio * 100);
    const strongA11y = allImgs.length > 0 && ratio >= 0.8;
    addDraft(
      makeDraft({
        itemId: 'p5-08',
        answer:
          allImgs.length > 0
            ? `Page declares language attribute and ${imgsWithAlt.length}/${allImgs.length} images (${pct}%) include descriptive alt text.`
            : `Page declares an HTML language attribute on ${finalUrl}. Add descriptive alt text as you add product photos.`,
        factTag: strongA11y ? 'verified' : 'self_reported',
        source: 'deterministic',
        confidence: strongA11y ? 'high' : 'medium',
        evidenceSnippet:
          allImgs.length > 0
            ? `<html lang> present · ${pct}% image alt coverage`
            : `<html lang> present on ${hostname}`,
        proofUrl: finalUrl,
        proofLabel: strongA11y ? `Accessibility check (${pct}% alt) · ${hostname}` : undefined,
      })
    );
  }

  // 15. Subpage-backed checks: Privacy, Refund/Terms, Contact, About/Story, Offers/Pricing, Team, Support
  const extractReadableSubpageProse = (subHtml: string, maxLen: number): string => {
    const cleaned = subHtml
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<header[\s\S]*?<\/header>/gi, ' ')
      .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');
    const paragraphs: string[] = [];
    const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
    let pm: RegExpExecArray | null;
    while ((pm = pRe.exec(cleaned)) !== null && paragraphs.length < 4) {
      const txt = stripHtmlTags(pm[1]);
      if (txt.length >= 35) paragraphs.push(txt);
    }
    if (paragraphs.length > 0) {
      return cleanText(paragraphs.slice(0, 2).join(' '), maxLen);
    }
    return cleanText(stripHtmlTags(cleaned), maxLen);
  };

  for (const sp of safeSubpages) {
    const spScan = extractPublicSignalsFromHtml(sp.html, sp.url, 200);
    const spProse = extractReadableSubpageProse(sp.html, 300);

    // Privacy policy subpage -> verified p8-04
    const spPrivacy = spScan.findings.find((f) => f.signalKey === 'privacy_notice' && f.status === 'found');
    if (spPrivacy || /privacy/i.test(sp.url)) {
      addDraft(
        makeDraft({
          itemId: 'p8-04',
          answer: `Public privacy policy page published at ${sp.url}.`,
          factTag: 'verified',
          source: 'deterministic',
          confidence: 'high',
          evidenceSnippet: `Scanned ${sp.label} page at ${sp.url}`,
          proofUrl: sp.url,
          proofLabel: `Privacy policy · ${hostname}`,
        })
      );
    }

    // Refund / cancellation / terms subpage -> verified p8-03
    if (/(refund|cancel|return|terms|policy)/i.test(sp.url) || /\b(refund policy|cancellation policy|return policy)\b/i.test(sp.html)) {
      addDraft(
        makeDraft({
          itemId: 'p8-03',
          answer: `Public refund, cancellation, or terms policy published at ${sp.url}.`,
          factTag: 'verified',
          source: 'deterministic',
          confidence: 'high',
          evidenceSnippet: `Policy terms found on ${sp.url}`,
          proofUrl: sp.url,
          proofLabel: `Policy page · ${hostname}`,
        })
      );
    }

    // Contact subpage -> verified p8-06 (real address, hours, human contact)
    const spContact = spScan.findings.find((f) => f.signalKey === 'contact_visible' && f.status === 'found');
    if (spContact || /contact|location|visit|hours/i.test(sp.url)) {
      addDraft(
        makeDraft({
          itemId: 'p8-06',
          answer: `Public contact details and human reachability published at ${sp.url}.`,
          factTag: 'verified',
          source: 'deterministic',
          confidence: 'high',
          evidenceSnippet: `Contact page scanned: ${sp.url}`,
          proofUrl: sp.url,
          proofLabel: `Contact page · ${hostname}`,
        })
      );
    }

    // About / Story subpage -> p1-01 founder origin story draft (+ team check p7-01)
    if (/(about|story|who-we-are|heritage)/i.test(sp.url) && spProse.length >= 40) {
      addDraft(
        makeDraft({
          itemId: 'p1-01',
          answer: spProse,
          factTag: 'self_reported',
          source: 'deterministic',
          confidence: 'medium',
          evidenceSnippet: `Excerpted from ${sp.label} (${sp.url})`,
          proofUrl: sp.url,
        })
      );
      if (/\b(team|founder|chef|host|manager|staff|crew)\b/i.test(spProse)) {
        addDraft(
          makeDraft({
            itemId: 'p7-01',
            answer: `Team and leadership roles referenced on ${sp.url}. Confirm every role has clear written responsibilities.`,
            factTag: 'self_reported',
            source: 'deterministic',
            confidence: 'medium',
            evidenceSnippet: `Team reference found on ${sp.url}`,
            proofUrl: sp.url,
          })
        );
      }
    }

    // Offers / Pricing / Menu / Rooms subpage -> p3-01 core offers draft
    if (/(pricing|prices|rates|menu|rooms|stays|villas|services|products|shop|packages|offers)/i.test(sp.url)) {
      addDraft(
        makeDraft({
          itemId: 'p3-01',
          answer:
            spProse.length >= 35
              ? `Core offers published at ${sp.url}: ${cleanText(spProse, 240)}`
              : `Public offers, menu, or pricing page is live at ${sp.url}. Confirm prices and inclusions are up to date.`,
          factTag: 'self_reported',
          source: 'deterministic',
          confidence: 'medium',
          evidenceSnippet: `Scanned ${sp.label} (${sp.url})`,
          proofUrl: sp.url,
        })
      );
    }
  }

  // 16. Fallback core offers signal on homepage if no dedicated Offers subpage was found (p3-01)
  if (
    !draftMap.has('p3-01') &&
    /(\$\d+|€\d+|£\d+|Rp\s?\d|per night|per month|starting at|our menu|our rooms|our packages|pricing)/i.test(safeHtml)
  ) {
    addDraft(
      makeDraft({
        itemId: 'p3-01',
        answer: `Public pricing or offer tiers are listed on ${finalUrl}. Review and confirm your full core offer list.`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: 'Pricing / offer language detected on homepage',
        proofUrl: finalUrl,
      })
    );
  }

  // 17. Customer issue reporting / support / FAQ link (p3-07)
  if (
    /<a\b[^>]*href=["'][^"']*(support|help|faq|contact|whatsapp|wa\.me)[^"']*["'][^>]*>/i.test(combinedHtml)
  ) {
    addDraft(
      makeDraft({
        itemId: 'p3-07',
        answer: `Public support, FAQ, or direct message link detected on ${hostname} so customers can report issues easily.`,
        factTag: 'self_reported',
        source: 'deterministic',
        confidence: 'medium',
        evidenceSnippet: 'Support / FAQ / direct contact link detected',
        proofUrl: finalUrl,
      })
    );
  }

  const drafts = sortDraftsByPillar(Array.from(draftMap.values()));
  const verifiedCount = drafts.filter((d) => d.factTag === 'verified').length;
  const draftCount = drafts.length - verifiedCount;

  return {
    ok: true,
    sourceUrl,
    finalUrl,
    hostname,
    httpStatus,
    responseTimeMs,
    scannedPages,
    suggestedName,
    suggestedTagline,
    suggestedBrandType,
    metadata,
    brandColors: {
      primaryHex,
      secondaryHex,
      accentHex,
      allExtractedHex: allColors.slice(0, 8),
    },
    fonts: fontNames,
    socialLinks,
    drafts,
    suggestedRatings: deriveSuggestedPillarRatings(drafts),
    suggestedQuizAnswers: deriveSuggestedQuizAnswers(drafts),
    verifiedCount,
    draftCount,
    aiEnriched: false,
  };
}

function sortDraftsByPillar(drafts: BootstrapSeedDraft[]): BootstrapSeedDraft[] {
  const pillarRank = new Map<PillarId, number>(PILLARS.map((p, idx) => [p.id, idx]));
  return [...drafts].sort((a, b) => {
    const pa = pillarRank.get(a.pillarId) ?? 99;
    const pb = pillarRank.get(b.pillarId) ?? 99;
    if (pa !== pb) return pa - pb;
    return a.itemId.localeCompare(b.itemId);
  });
}

/**
 * Safely merges validated Gemini-drafted narrative Seed Parts onto a deterministic
 * URL bootstrap result. AI drafts are strictly `self_reported` and never overwrite
 * deterministic `verified` proof entries.
 */
export function mergeAiDraftSuggestions(
  base: UrlBootstrapResult,
  aiPayload: AiBootstrapPayload | null | undefined
): UrlBootstrapResult {
  if (!aiPayload) return base;

  const draftMap = new Map<string, BootstrapSeedDraft>(
    base.drafts.map((d) => [d.itemId, d])
  );

  let addedOrRefinedCount = 0;
  for (const item of aiPayload.items ?? []) {
    if (!item || typeof item.itemId !== 'string' || !AI_ALLOWED_SET.has(item.itemId)) {
      continue;
    }
    const existing = draftMap.get(item.itemId);
    // Never overwrite deterministically verified public proof with an AI draft
    if (existing && existing.factTag === 'verified') {
      continue;
    }
    const answer = cleanText(item.answer, 420);
    if (answer.length < 12) continue;

    const draft = makeDraft({
      itemId: item.itemId,
      answer,
      factTag: 'self_reported',
      source: 'ai_draft',
      confidence: 'medium',
      evidenceSnippet: cleanText(
        item.evidenceSnippet || `Drafted from public text on ${base.hostname}`,
        160
      ),
      proofUrl: base.finalUrl,
    });
    if (draft) {
      draftMap.set(draft.itemId, draft);
      addedOrRefinedCount += 1;
    }
  }

  const nextName =
    aiPayload.brandName && cleanText(aiPayload.brandName, 60).length >= 2
      ? cleanText(aiPayload.brandName, 60)
      : base.suggestedName;

  const nextTagline =
    aiPayload.tagline && cleanText(aiPayload.tagline, 180).length >= 10
      ? cleanText(aiPayload.tagline, 180)
      : base.suggestedTagline;

  const nextBrandType: BrandType =
    aiPayload.brandType === 'hospitality' ||
    aiPayload.brandType === 'food_drink' ||
    aiPayload.brandType === 'general'
      ? aiPayload.brandType
      : base.suggestedBrandType;

  const drafts = sortDraftsByPillar(Array.from(draftMap.values()));
  const verifiedCount = drafts.filter((d) => d.factTag === 'verified').length;
  const draftCount = drafts.length - verifiedCount;

  return {
    ...base,
    suggestedName: nextName,
    suggestedTagline: nextTagline,
    suggestedBrandType: nextBrandType,
    drafts,
    suggestedRatings: deriveSuggestedPillarRatings(drafts),
    suggestedQuizAnswers: deriveSuggestedQuizAnswers(drafts),
    verifiedCount,
    draftCount,
    aiEnriched: addedOrRefinedCount > 0,
  };
}

export interface ApplyBootstrapParams {
  websiteUrl: string;
  brandColors?: Pick<BootstrapBrandColors, 'primaryHex' | 'secondaryHex' | 'accentHex'>;
  selectedDrafts: BootstrapSeedDraft[];
  now?: Date;
}

/**
 * Populates a newly created BrandWorkspace with selected & edited URL bootstrap facts,
 * syncs live website colors & URL, recomputes exact IBE Score + Truth Index + starting floor,
 * and seeds the initial history entry and Re-Check baseline snapshot.
 */
export function applyBootstrapDraftsToWorkspace(
  workspace: BrandWorkspace,
  { websiteUrl, brandColors, selectedDrafts, now = new Date() }: ApplyBootstrapParams
): BrandWorkspace {
  const nowIso = now.toISOString();
  const safeWebsiteUrl = isSafeHttpProofUrl(websiteUrl) ? websiteUrl.trim() : '';

  const items: Record<string, BrandItemRecord> = { ...workspace.items };
  let verifiedCount = 0;
  let draftCount = 0;

  for (const draft of selectedDrafts) {
    const tmpl = CATALOG_BY_ID.get(draft.itemId);
    if (!tmpl) continue;
    const answer = cleanText(draft.answer, 600);
    if (!answer) continue;

    const hasSafeProof = Boolean(draft.proofUrl && isSafeHttpProofUrl(draft.proofUrl));
    const isVerified = draft.factTag === 'verified' && hasSafeProof;

    if (isVerified) verifiedCount += 1;
    else draftCount += 1;

    items[tmpl.id] = {
      itemId: tmpl.id,
      answer,
      factTag: isVerified ? 'verified' : 'self_reported',
      updatedBy: 'owner',
      updatedAt: nowIso,
      ...(isVerified && draft.proofUrl
        ? {
            proof: {
              type: 'link',
              label: cleanText(draft.proofLabel ?? `Live website scan · ${safeWebsiteUrl}`, 90),
              urlOrRef: draft.proofUrl,
              addedBy: 'owner',
              addedAt: nowIso,
              verification: {
                verdict: 'live_unchecked',
                checkedAt: nowIso,
                httpStatus: 200,
                finalUrl: draft.proofUrl,
                summary: `Verified live during URL onboarding scan (${draft.evidenceSnippet}).`,
              },
            },
          }
        : {}),
    };
  }

  const draftWs: BrandWorkspace = {
    ...workspace,
    websiteUrl: safeWebsiteUrl || workspace.websiteUrl,
    updatedAt: nowIso,
    items,
    bookTools: brandColors
      ? {
          brandPrimaryHex: brandColors.primaryHex,
          brandSecondaryHex: brandColors.secondaryHex,
          brandAccentHex: brandColors.accentHex,
          rivals: workspace.bookTools?.rivals ?? [],
        }
      : workspace.bookTools,
  };

  const evaluated = evaluateWorkspace(draftWs, SEED_CATALOG, now);
  const floorResult = computeStartingFloor({
    quizAnswers: draftWs.startingQuizAnswers,
    firstIbeScore: evaluated.ibeScore,
    hasAnyVerifiedProof: evaluated.totalVerifiedFacts > 0,
  });

  const pillarPoints = {} as Record<PillarId, number>;
  for (const p of evaluated.pillars) {
    pillarPoints[p.pillarId] = p.points;
  }

  const initialSnapshot: RecheckSnapshot = {
    id: `rc-bootstrap-${now.getTime().toString(36)}`,
    createdAt: nowIso,
    heartVersion: 1,
    ibeScore: evaluated.ibeScore,
    truthIndex: evaluated.truthIndex,
    earnedFloor: floorResult.startingFloor,
    verifiedCount: evaluated.totalVerifiedFacts,
    missingCount: evaluated.totalMissingFacts,
    sourceUrl: safeWebsiteUrl || undefined,
    countsTowardFloorCooldown: false, // Initial onboarding scan never blocks the founder's first formal Re-Check
    pillarPoints,
  };

  const totalApplied = verifiedCount + draftCount;
  const summary =
    totalApplied > 0
      ? `Bootstrapped Brand Heart from ${safeWebsiteUrl || 'website scan'}: ${totalApplied} Seed parts pre-filled (${verifiedCount} verified, ${draftCount} drafts to review).`
      : workspace.history[0]?.summary ?? 'Created Brand Heart workspace.';

  return {
    ...draftWs,
    earnedFloor: floorResult.startingFloor,
    recheckSnapshots: [initialSnapshot],
    history: [
      {
        id: `h-bootstrap-${now.getTime().toString(36)}`,
        version: 1,
        timestamp: nowIso,
        actor: 'owner',
        summary,
        ibeScore: evaluated.ibeScore,
        truthIndex: evaluated.truthIndex,
      },
    ],
  };
}

/**
 * Formats an HTTP(S) proof URL into a short readable host + path label for UI display.
 */
export function formatCompactProofLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname.replace(/\/+$/, '') : '';
    const combined = `${host}${path}`;
    return combined.length > 42 ? `${combined.slice(0, 39)}...` : combined;
  } catch {
    return rawUrl.slice(0, 42);
  }
}

/**
 * Promotes a draft Seed Part to Verified using an explicit or scanned HTTP(S) proof URL.
 * Rejects empty or non-HTTP(S) links so Truth Index proof standards remain intact.
 */
export function promoteDraftToVerified(
  draft: BootstrapSeedDraft,
  fallbackProofUrl: string,
  customProofUrl?: string
): { ok: true; draft: BootstrapSeedDraft } | { ok: false; error: string } {
  const candidate = (customProofUrl ?? draft.proofUrl ?? fallbackProofUrl).trim();
  const normalized =
    candidate && !/^https?:\/\//i.test(candidate) && candidate.includes('.')
      ? `https://${candidate}`
      : candidate;

  if (!normalized || !isSafeHttpProofUrl(normalized)) {
    return {
      ok: false,
      error: 'Enter a valid public https:// or http:// proof link to mark this finding Verified.',
    };
  }

  return {
    ok: true,
    draft: {
      ...draft,
      factTag: 'verified',
      proofUrl: normalized,
      proofLabel: draft.proofLabel || `Confirmed proof · ${formatCompactProofLabel(normalized)}`,
    },
  };
}

/**
 * Downgrades a Verified finding back to a reviewable self-reported Draft while remembering
 * its scanned proof link in case the founder re-verifies it before saving.
 */
export function demoteDraftToSelfReported(draft: BootstrapSeedDraft): BootstrapSeedDraft {
  return {
    ...draft,
    factTag: 'self_reported',
  };
}

