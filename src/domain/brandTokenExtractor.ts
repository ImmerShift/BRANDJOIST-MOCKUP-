import { extractBrandHeartTokens } from './brandAnalyzer';
import type { BrandWorkspace, PillarId } from './types';

export type ExtractedColorRole = 'brand' | 'surface' | 'ink' | 'accent';
export type ExtractedColorSource = 'theme_meta' | 'css_variable' | 'stylesheet' | 'inline_style';
export type ContrastGrade = 'AAA' | 'AA' | 'AA Large' | 'Fail';
export type ColorAlignmentStatus = 'exact' | 'close' | 'drift';

export interface ExtractedColorToken {
  hex: string;
  role: ExtractedColorRole;
  count: number;
  source: ExtractedColorSource;
  variableName?: string;
}

export interface ExtractedFontToken {
  family: string;
  category: 'display' | 'body' | 'mono';
  source: 'google_fonts' | 'font_face' | 'stylesheet';
  count: number;
}

export interface ExtractedCssVariable {
  name: string;
  value: string;
  hex?: string;
}

export interface ExtractedContrastPair {
  id: string;
  label: string;
  foregroundHex: string;
  backgroundHex: string;
  ratio: number;
  grade: ContrastGrade;
  passesAa: boolean;
}

export interface WebsiteTokenExtractionResult {
  ok: true;
  sourceUrl: string;
  finalUrl: string;
  pageTitle: string;
  durationMs: number;
  stylesheetsScanned: number;
  extractedAt: string;
  colors: ExtractedColorToken[];
  fonts: ExtractedFontToken[];
  cssVariables: ExtractedCssVariable[];
  contrastPairs: ExtractedContrastPair[];
  isSamplePreview?: boolean;
}

export interface ColorComparisonEntry {
  token: ExtractedColorToken;
  status: ColorAlignmentStatus;
  nearestBrandHex: string;
  distance: number;
}

export interface TokenAuditFinding {
  id: string;
  severity: 'aligned' | 'watch' | 'fix';
  title: string;
  detail: string;
  targetItemId?: 'p2-05' | 'p2-06' | 'p2-07';
  targetPillarId?: PillarId;
}

export interface BrandHeartTokenComparison {
  identityMatchScore: number;
  brandColors: string[];
  colorMatches: ColorComparisonEntry[];
  matchedColorCount: number;
  evaluatedBrandColorCount: number;
  declaredFontNames: string[];
  detectedFontCount: number;
  fontCountWithinLimit: boolean;
  fontMatchesBrandHeart: boolean;
  contrastPassCount: number;
  contrastTotalCount: number;
  contrastPassPct: number;
  findings: TokenAuditFinding[];
  suggestedP205Answer: string;
  suggestedP206Answer: string;
  suggestedP207Answer: string;
}

const GENERIC_FONT_FAMILIES = new Set([
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  '-apple-system',
  'blinkmacsystemfont',
  'segoe ui',
  'inherit',
  'initial',
  'unset',
  'revert',
  'emoji',
  'math',
  'fangsong',
  'apple color emoji',
  'segoe ui emoji',
  'segoe ui symbol',
  'noto color emoji',
  'arial',
  'helvetica',
  'helvetica neue',
  'times new roman',
  'times',
  'courier new',
  'courier',
]);

const NAMED_WEB_COLORS: Record<string, string> = {
  white: '#FFFFFF',
  black: '#000000',
  ivory: '#FFFFF0',
  snow: '#FFFAFA',
  whitesmoke: '#F5F5F5',
  ghostwhite: '#F8F8FF',
  navy: '#000080',
  midnightblue: '#191970',
  royalblue: '#4169E1',
  teal: '#008080',
  coral: '#FF7F50',
  crimson: '#DC143C',
  gold: '#FFD700',
  indigo: '#4B0082',
  slategray: '#708090',
  charcoal: '#36454F',
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function byteToHex(n: number): string {
  return clampByte(n).toString(16).padStart(2, '0').toUpperCase();
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    const alpha = parseInt(clean.slice(6, 8), 16) / 255;
    if (alpha < 0.35) return null;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

export function normalizeColorToHex(raw: string): string | null {
  const input = raw.trim().toLowerCase();
  if (!input || input === 'transparent' || input === 'currentcolor' || input === 'inherit') {
    return null;
  }

  if (NAMED_WEB_COLORS[input]) {
    return NAMED_WEB_COLORS[input];
  }

  if (input.startsWith('#')) {
    const rgb = hexToRgb(input);
    if (!rgb) return null;
    return `#${byteToHex(rgb[0])}${byteToHex(rgb[1])}${byteToHex(rgb[2])}`;
  }

  const rgbMatch = input.match(
    /^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)(?:\s*[,/]\s*([0-9.%]+))?\s*\)$/
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (rgbMatch[4] !== undefined) {
      const aRaw = rgbMatch[4];
      const alpha = aRaw.endsWith('%') ? parseFloat(aRaw) / 100 : parseFloat(aRaw);
      if (Number.isFinite(alpha) && alpha < 0.35) return null;
    }
    if ([r, g, b].every((v) => Number.isFinite(v) && v >= 0 && v <= 255)) {
      return `#${byteToHex(r)}${byteToHex(g)}${byteToHex(b)}`;
    }
  }

  const hslMatch = input.match(
    /^hsla?\(\s*([0-9.]+)(?:deg)?\s*[,\s]\s*([0-9.]+)%\s*[,\s]\s*([0-9.]+)%(?:\s*[,/]\s*([0-9.%]+))?\s*\)$/
  );
  if (hslMatch) {
    const h = ((Number(hslMatch[1]) % 360) + 360) % 360;
    const s = Math.max(0, Math.min(100, Number(hslMatch[2]))) / 100;
    const l = Math.max(0, Math.min(100, Number(hslMatch[3]))) / 100;
    if (hslMatch[4] !== undefined) {
      const aRaw = hslMatch[4];
      const alpha = aRaw.endsWith('%') ? parseFloat(aRaw) / 100 : parseFloat(aRaw);
      if (Number.isFinite(alpha) && alpha < 0.35) return null;
    }
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r1 = 0;
    let g1 = 0;
    let b1 = 0;
    if (h < 60) [r1, g1, b1] = [c, x, 0];
    else if (h < 120) [r1, g1, b1] = [x, c, 0];
    else if (h < 180) [r1, g1, b1] = [0, c, x];
    else if (h < 240) [r1, g1, b1] = [0, x, c];
    else if (h < 300) [r1, g1, b1] = [x, 0, c];
    else [r1, g1, b1] = [c, 0, x];
    return `#${byteToHex((r1 + m) * 255)}${byteToHex((g1 + m) * 255)}${byteToHex((b1 + m) * 255)}`;
  }

  return null;
}

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export function evaluateContrastGrade(ratio: number): ContrastGrade {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA Large';
  return 'Fail';
}

/**
 * Redmean perceptual RGB color distance (0 = exact match, ~765 = black vs white).
 */
export function colorDistanceRgb(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return 999;
  const rMean = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.round(
    Math.sqrt(
      (2 + rMean / 256) * dr * dr +
        4 * dg * dg +
        (2 + (255 - rMean) / 256) * db * db
    )
  );
}

function getSaturationAndLightness(hex: string): { s: number; l: number } {
  const rgb = hexToRgb(hex);
  if (!rgb) return { s: 0, l: 0.5 };
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  return { s, l };
}

function classifyColorRole(hex: string, variableName?: string): ExtractedColorRole {
  const nameLower = (variableName ?? '').toLowerCase();
  if (/accent|cta|highlight|warm|gold|amber|orange/.test(nameLower)) return 'accent';
  if (/primary|brand|navy|blue|main/.test(nameLower)) return 'brand';
  if (/bg|background|paper|surface|canvas|sheet/.test(nameLower)) return 'surface';
  if (/ink|text|body|foreground|heading/.test(nameLower)) return 'ink';

  const { s, l } = getSaturationAndLightness(hex);
  if (l >= 0.9) return 'surface';
  if (l <= 0.22 && s < 0.32) return 'ink';
  if (s >= 0.45 && l >= 0.35 && l <= 0.72) return 'accent';
  if (s >= 0.22) return 'brand';
  return l > 0.55 ? 'surface' : 'ink';
}

const INVALID_FONT_KEYWORDS = new Set([
  'normal',
  'bold',
  'bolder',
  'lighter',
  'italic',
  'oblique',
  'none',
  'auto',
  'inherit',
  'initial',
  'unset',
  'revert',
  'smooth',
  'antialiased',
  'subpixel-antialiased',
  'grayscale',
  'optimizelegibility',
  'optimizespeed',
  'geometricprecision',
  'uppercase',
  'lowercase',
  'capitalize',
  'tabular-nums',
  'lining-nums',
  'oldstyle-nums',
  'proportional-nums',
  'small-caps',
  'all-small-caps',
  'nowrap',
  'wrap',
  'break-word',
  'ellipsis',
  'transparent',
  'currentcolor',
]);

function cleanFontName(raw: string): string | null {
  let cleaned = raw
    .replace(/^['"`\s]+|['"`\s]+$/g, '')
    .replace(/!important$/i, '')
    .trim();
  if (!cleaned || cleaned.length < 2 || cleaned.length > 48) return null;
  if (
    cleaned.startsWith('var(') ||
    /[{}();:/$@#=\\]/.test(cleaned) ||
    /\b(?:calc|clamp|min|max|rgb|rgba|hsl|hsla|url|linear-gradient)\s*\(/i.test(cleaned)
  ) {
    return null;
  }
  // Reject numeric values and CSS lengths/angles/durations like 0, 0em, -0.01em, 16px, 1.5rem, 120%
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:px|rem|em|ex|ch|vw|vh|vmin|vmax|pt|pc|in|cm|mm|%|deg|rad|ms|s|fr)?$/i.test(cleaned)) {
    return null;
  }
  // Font names must contain at least two letters and not begin with a signed number
  if (/^[+-]?\d/.test(cleaned) || (cleaned.match(/[A-Za-z]/g)?.length ?? 0) < 2) {
    return null;
  }
  // Strip Next.js / Tailwind hashed font prefixes like __Plus_Jakarta_Sans_a1b2c3
  if (/^__[A-Za-z0-9_]+_[0-9a-f]{4,}$/.test(cleaned)) {
    cleaned = cleaned
      .replace(/^__/, '')
      .replace(/_[0-9a-f]{4,}$/, '')
      .replace(/_/g, ' ')
      .trim();
  }
  const lower = cleaned.toLowerCase();
  if (GENERIC_FONT_FAMILIES.has(lower) || INVALID_FONT_KEYWORDS.has(lower)) return null;
  if (/^(icon|fa-|font\s*awesome|material\s*icons|glyphicons)/i.test(cleaned)) return null;
  return cleaned;
}

function classifyFontCategory(family: string, contextHint = ''): 'display' | 'body' | 'mono' {
  const combined = `${family} ${contextHint}`.toLowerCase();
  if (/mono|code|fira code|jetbrains|consolas|menlo|source code|ibm plex mono/.test(combined)) {
    return 'mono';
  }
  if (/display|heading|h1|h2|playfair|fraunces|cormorant|jakarta|outfit|bricolage|oswald|manrope|serif/.test(combined)) {
    return 'display';
  }
  return 'body';
}

export function extractStylesheetHrefsFromHtml(html: string, baseUrl: string, limit = 3): string[] {
  const urls: string[] = [];
  const linkTags = html.match(/<link\b[^>]{1,600}>/gi) ?? [];
  for (const tag of linkTags) {
    if (!/rel\s*=\s*["']?[^"'>]*stylesheet/i.test(tag)) continue;
    const hrefMatch = tag.match(/href\s*=\s*["']([^"']{1,500})["']/i);
    if (!hrefMatch?.[1]) continue;
    const href = hrefMatch[1].trim();
    if (!href || href.startsWith('data:') || href.startsWith('javascript:')) continue;
    // Skip Google Fonts CSS here because we parse family names straight from the URL too,
    // and we still prefer fetching the site's own CSS for colors & variables first.
    if (/fonts\.googleapis\.com/i.test(href)) continue;
    try {
      const resolved = new URL(href, baseUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        const str = resolved.toString();
        if (!urls.includes(str)) urls.push(str);
      }
    } catch {
      // ignore malformed href
    }
    if (urls.length >= limit) break;
  }
  return urls;
}

export function extractDesignTokensFromHtmlAndCss(params: {
  sourceUrl: string;
  finalUrl: string;
  html: string;
  stylesheets?: string[];
  durationMs?: number;
  isSamplePreview?: boolean;
}): WebsiteTokenExtractionResult {
  const html = (params.html || '').slice(0, 350_000);
  const stylesheets = (params.stylesheets ?? []).map((s) => s.slice(0, 180_000));

  const titleMatch = html.match(/<title[^>]*>([\s\S]{1,180}?)<\/title>/i);
  const pageTitle = titleMatch
    ? titleMatch[1].replace(/\s+/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").trim()
    : new URL(params.finalUrl).hostname;

  const colorMap = new Map<
    string,
    { count: number; weight: number; source: ExtractedColorSource; variableName?: string }
  >();
  const cssVariables: ExtractedCssVariable[] = [];
  const seenVarNames = new Set<string>();

  function recordColor(
    raw: string,
    source: ExtractedColorSource,
    weight = 1,
    variableName?: string
  ) {
    const hex = normalizeColorToHex(raw);
    if (!hex) return;
    const existing = colorMap.get(hex);
    if (existing) {
      existing.count += 1;
      existing.weight += weight;
      if (!existing.variableName && variableName) {
        existing.variableName = variableName;
        existing.source = source;
      }
    } else {
      colorMap.set(hex, { count: 1, weight, source, variableName });
    }
  }

  // 1. <meta name="theme-color" content="...">
  const metaTags = html.match(/<meta\b[^>]{1,400}>/gi) ?? [];
  for (const tag of metaTags) {
    if (!/name\s*=\s*["']theme-color["']/i.test(tag)) continue;
    const contentMatch = tag.match(/content\s*=\s*["']([^"']{1,60})["']/i);
    if (contentMatch?.[1]) {
      recordColor(contentMatch[1], 'theme_meta', 18, '--theme-color');
    }
  }

  // 2. Collect all inline <style> blocks + external CSS text
  const inlineStyles: string[] = [];
  const styleBlockRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let styleMatch: RegExpExecArray | null;
  while ((styleMatch = styleBlockRegex.exec(html)) !== null) {
    if (styleMatch[1]) inlineStyles.push(styleMatch[1]);
  }
  const combinedCss = [...inlineStyles, ...stylesheets].join('\n').slice(0, 420_000);

  // 3. Extract CSS custom properties (--var: value;)
  const cssVarRegex = /(--[a-zA-Z0-9_-]{2,48})\s*:\s*([^;{}\n]{2,90})/g;
  let varMatch: RegExpExecArray | null;
  while ((varMatch = cssVarRegex.exec(combinedCss)) !== null) {
    const varName = varMatch[1].trim();
    const varValue = varMatch[2].trim();
    const maybeHex = normalizeColorToHex(varValue);
    if (maybeHex) {
      recordColor(maybeHex, 'css_variable', 8, varName);
      if (!seenVarNames.has(varName) && cssVariables.length < 18) {
        seenVarNames.add(varName);
        cssVariables.push({ name: varName, value: varValue, hex: maybeHex });
      }
    } else if (/font/i.test(varName) && !seenVarNames.has(varName) && cssVariables.length < 18) {
      seenVarNames.add(varName);
      cssVariables.push({ name: varName, value: varValue });
    }
  }

  // 4. Extract color tokens from combined CSS
  const cssColorRegex =
    /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*[0-9.\s,/%%]+\)|hsla?\(\s*[0-9.\s,/%%deg]+\)/gi;
  let cssColorMatch: RegExpExecArray | null;
  while ((cssColorMatch = cssColorRegex.exec(combinedCss)) !== null) {
    recordColor(cssColorMatch[0], 'stylesheet', 1);
  }

  // 5. Extract inline style="..." colors from HTML
  const inlineAttrRegex = /style\s*=\s*["']([^"']{1,400})["']/gi;
  let inlineAttrMatch: RegExpExecArray | null;
  while ((inlineAttrMatch = inlineAttrRegex.exec(html)) !== null) {
    const snippet = inlineAttrMatch[1];
    const matches = snippet.match(cssColorRegex) ?? [];
    for (const m of matches) {
      recordColor(m, 'inline_style', 2);
    }
  }

  // Deduplicate near-identical colors (distance <= 14) keeping highest weight
  const sortedRawColors = Array.from(colorMap.entries())
    .map(([hex, meta]) => ({ hex, ...meta }))
    .sort((a, b) => b.weight - a.weight || b.count - a.count);

  const dedupedColors: ExtractedColorToken[] = [];
  for (const item of sortedRawColors) {
    const duplicate = dedupedColors.find((kept) => colorDistanceRgb(kept.hex, item.hex) <= 14);
    if (duplicate) {
      duplicate.count += item.count;
      continue;
    }
    dedupedColors.push({
      hex: item.hex,
      role: classifyColorRole(item.hex, item.variableName),
      count: item.count,
      source: item.source,
      variableName: item.variableName,
    });
    if (dedupedColors.length >= 10) break;
  }

  // 6. Extract fonts: Google Fonts <link>, @font-face, CSS font-family
  const fontMap = new Map<
    string,
    { family: string; count: number; weight: number; source: ExtractedFontToken['source']; hint: string }
  >();

  function recordFont(
    rawFamily: string,
    source: ExtractedFontToken['source'],
    weight = 1,
    hint = ''
  ) {
    const cleaned = cleanFontName(rawFamily);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    const existing = fontMap.get(key);
    if (existing) {
      existing.count += 1;
      existing.weight += weight;
      if (hint && !existing.hint) existing.hint = hint;
    } else {
      fontMap.set(key, { family: cleaned, count: 1, weight, source, hint });
    }
  }

  // Google Fonts links in HTML or @import in CSS
  const googleFontMatches =
    `${html}\n${combinedCss}`.match(/fonts\.googleapis\.com\/css2?\?[^"'()\s>]+/gi) ?? [];
  for (const gfUrl of googleFontMatches) {
    const familyParams = gfUrl.match(/family=([^&"'()\s>]+)/gi) ?? [];
    for (const fp of familyParams) {
      const rawName = decodeURIComponent(fp.replace(/^family=/i, '').split(':')[0]).replace(/\+/g, ' ');
      recordFont(rawName, 'google_fonts', 12, 'google');
    }
  }

  // @font-face blocks
  const fontFaceRegex = /@font-face\s*\{[^}]{1,800}\}/gi;
  const fontFaces = combinedCss.match(fontFaceRegex) ?? [];
  for (const block of fontFaces) {
    const fam = block.match(/font-family\s*:\s*([^;}{]{1,120})/i);
    if (fam?.[1]) {
      recordFont(fam[1].split(',')[0], 'font_face', 8);
    }
  }

  // font-family declarations in CSS + inline styles
  const fontFamilyRegex = /font-family\s*:\s*([^;}{"'\n]{2,140}|["'][^"']{2,80}["'][^;}{\n]{0,80})/gi;
  let ffMatch: RegExpExecArray | null;
  while ((ffMatch = fontFamilyRegex.exec(`${combinedCss}\n${html}`)) !== null) {
    const list = ffMatch[1].split(',');
    for (const candidate of list.slice(0, 2)) {
      recordFont(candidate, 'stylesheet', 2);
    }
  }

  // Font custom properties (only genuine font-family variables, excluding size/weight/spacing/leading)
  for (const v of cssVariables) {
    if (
      !v.hex &&
      /font/i.test(v.name) &&
      !/(size|weight|height|spacing|tracking|leading|style|scale|feature|variation|kerning|smooth|stretch|color|opacity|width|margin|padding)/i.test(
        v.name
      )
    ) {
      const first = v.value.split(',')[0];
      recordFont(first, 'stylesheet', 6, v.name);
    }
  }

  const fonts: ExtractedFontToken[] = Array.from(fontMap.values())
    .sort((a, b) => b.weight - a.weight || b.count - a.count)
    .slice(0, 6)
    .map((f, idx) => {
      let category = classifyFontCategory(f.family, f.hint);
      if (idx === 0 && category === 'body') category = 'display';
      return {
        family: f.family,
        category,
        source: f.source,
        count: f.count,
      };
    });

  // 7. Build real WCAG contrast pairs from detected canvas, ink, and brand/accent tokens
  const surfaceColor =
    dedupedColors.find((c) => c.role === 'surface')?.hex ?? '#FFFFFF';
  const inkColor =
    dedupedColors.find((c) => c.role === 'ink')?.hex ?? '#17163F';
  const brandColor =
    dedupedColors.find((c) => c.role === 'brand')?.hex ?? dedupedColors[0]?.hex ?? '#1B1464';
  const accentColor =
    dedupedColors.find((c) => c.role === 'accent' && c.hex !== brandColor)?.hex ??
    dedupedColors.find((c) => c.hex !== surfaceColor && c.hex !== inkColor && c.hex !== brandColor)?.hex;

  const candidatePairs: Array<{ id: string; label: string; fg: string; bg: string }> = [
    { id: 'body-on-surface', label: 'Body text on page surface', fg: inkColor, bg: surfaceColor },
    { id: 'brand-on-surface', label: 'Primary brand color on surface', fg: brandColor, bg: surfaceColor },
    { id: 'white-on-brand', label: 'White button text on brand color', fg: '#FFFFFF', bg: brandColor },
  ];
  if (accentColor) {
    candidatePairs.push({
      id: 'accent-on-surface',
      label: 'Accent color on page surface',
      fg: accentColor,
      bg: surfaceColor,
    });
  }

  const seenPairKey = new Set<string>();
  const contrastPairs: ExtractedContrastPair[] = [];
  for (const p of candidatePairs) {
    const key = `${p.fg}_${p.bg}`;
    if (seenPairKey.has(key) || p.fg === p.bg) continue;
    seenPairKey.add(key);
    const ratio = contrastRatio(p.fg, p.bg);
    const grade = evaluateContrastGrade(ratio);
    contrastPairs.push({
      id: p.id,
      label: p.label,
      foregroundHex: p.fg,
      backgroundHex: p.bg,
      ratio,
      grade,
      passesAa: ratio >= 4.5,
    });
  }

  return {
    ok: true,
    sourceUrl: params.sourceUrl,
    finalUrl: params.finalUrl,
    pageTitle,
    durationMs: params.durationMs ?? 0,
    stylesheetsScanned: stylesheets.length,
    extractedAt: new Date().toISOString(),
    colors: dedupedColors,
    fonts,
    cssVariables,
    contrastPairs,
    isSamplePreview: params.isSamplePreview,
  };
}

export function compareWebsiteTokensAgainstBrandHeart(
  extracted: WebsiteTokenExtractionResult,
  workspace: BrandWorkspace
): BrandHeartTokenComparison {
  const heart = extractBrandHeartTokens(workspace);
  const brandCorePalette = Array.from(
    new Set([heart.primaryHex, heart.secondaryHex, heart.accentHex])
  );

  // Compare each extracted color against Brand Heart's allowed palette
  const colorMatches: ColorComparisonEntry[] = extracted.colors.map((token) => {
    let nearestBrandHex = heart.primaryHex;
    let bestDistance = 999;
    for (const allowedHex of heart.allowedPalette) {
      const dist = colorDistanceRgb(token.hex, allowedHex);
      if (dist < bestDistance) {
        bestDistance = dist;
        nearestBrandHex = allowedHex;
      }
    }
    const status: ColorAlignmentStatus =
      bestDistance <= 26 ? 'exact' : bestDistance <= 70 ? 'close' : 'drift';
    return {
      token,
      status,
      nearestBrandHex,
      distance: bestDistance,
    };
  });

  // Check how many non-neutral brand/accent colors match
  const expressiveMatches = colorMatches.filter(
    (c) => c.token.role === 'brand' || c.token.role === 'accent'
  );
  const poolToScore = expressiveMatches.length > 0 ? expressiveMatches : colorMatches;
  const matchedColorCount = poolToScore.filter((c) => c.status !== 'drift').length;
  const evaluatedBrandColorCount = poolToScore.length;
  const paletteRatio =
    evaluatedBrandColorCount > 0 ? matchedColorCount / evaluatedBrandColorCount : 0.5;

  // Check typography against p2-07 (max 2 primary non-mono font families)
  const nonMonoFonts = extracted.fonts.filter((f) => f.category !== 'mono');
  const detectedFontCount = nonMonoFonts.length;
  const fontCountWithinLimit = detectedFontCount <= 2;

  const declaredFontNames = heart.fontTokens;
  const fontMatchesBrandHeart =
    declaredFontNames.length === 0
      ? detectedFontCount > 0 && fontCountWithinLimit
      : nonMonoFonts.some((f) =>
          declaredFontNames.some(
            (declared) =>
              f.family.toLowerCase().includes(declared) ||
              declared.includes(f.family.toLowerCase())
          )
        );

  // Contrast score
  const contrastTotalCount = extracted.contrastPairs.length;
  const contrastPassCount = extracted.contrastPairs.filter((p) => p.passesAa).length;
  const contrastPassPct =
    contrastTotalCount > 0 ? Math.round((contrastPassCount / contrastTotalCount) * 100) : 100;

  // Compute Identity Match Score (0..100): 45% palette, 30% typography, 25% contrast
  const paletteScore = paletteRatio * 45;
  const fontScore =
    (fontMatchesBrandHeart ? 20 : detectedFontCount > 0 ? 10 : 5) +
    (fontCountWithinLimit ? 10 : 0);
  const contrastScore = (contrastPassPct / 100) * 25;
  const identityMatchScore = Math.max(
    0,
    Math.min(100, Math.round(paletteScore + fontScore + contrastScore))
  );

  // Build concise, founder-friendly findings
  const findings: TokenAuditFinding[] = [];

  const driftedColors = colorMatches.filter(
    (c) => c.status === 'drift' && (c.token.role === 'brand' || c.token.role === 'accent')
  );
  if (driftedColors.length === 0 && extracted.colors.length > 0) {
    findings.push({
      id: 'colors-aligned',
      severity: 'aligned',
      title: 'Website colors match Brand Heart',
      detail: `Your live site uses ${matchedColorCount} on-brand color ${matchedColorCount === 1 ? 'token' : 'tokens'} aligned with your saved palette.`,
      targetItemId: 'p2-05',
      targetPillarId: 'visual_identity',
    });
  } else if (driftedColors.length > 0) {
    const sampleHexes = driftedColors.slice(0, 3).map((d) => d.token.hex).join(', ');
    findings.push({
      id: 'colors-drift',
      severity: 'watch',
      title: `${driftedColors.length} live ${driftedColors.length === 1 ? 'color differs' : 'colors differ'} from Brand Heart`,
      detail: `Found ${sampleHexes} on your website that ${driftedColors.length === 1 ? "isn't" : "aren't"} in your Brand Heart palette (${brandCorePalette.join(', ')}). Update the site or save these codes.`,
      targetItemId: 'p2-05',
      targetPillarId: 'visual_identity',
    });
  }

  if (detectedFontCount === 0) {
    findings.push({
      id: 'fonts-none',
      severity: 'watch',
      title: 'No custom web fonts detected',
      detail: 'The page appears to rely on default device fonts. Declare your two chosen families clearly in Brand Heart.',
      targetItemId: 'p2-07',
      targetPillarId: 'visual_identity',
    });
  } else if (!fontCountWithinLimit) {
    findings.push({
      id: 'fonts-too-many',
      severity: 'fix',
      title: `${detectedFontCount} font families found (limit is 2)`,
      detail: `Detected ${nonMonoFonts.map((f) => f.family).join(', ')}. Stick to one headline font and one body font for a calmer brand.`,
      targetItemId: 'p2-07',
      targetPillarId: 'visual_identity',
    });
  } else if (fontMatchesBrandHeart) {
    findings.push({
      id: 'fonts-aligned',
      severity: 'aligned',
      title: 'Typography matches your 2-font rule',
      detail: `Detected ${nonMonoFonts.map((f) => f.family).join(' + ')}, matching your Brand Heart type standard.`,
      targetItemId: 'p2-07',
      targetPillarId: 'visual_identity',
    });
  } else {
    findings.push({
      id: 'fonts-mismatch',
      severity: 'watch',
      title: 'Live website fonts differ from Brand Heart',
      detail: `Site uses ${nonMonoFonts.map((f) => f.family).join(' + ')}, while Brand Heart lists "${heart.fontsSummary}".`,
      targetItemId: 'p2-07',
      targetPillarId: 'visual_identity',
    });
  }

  const failedPairs = extracted.contrastPairs.filter((p) => !p.passesAa);
  if (failedPairs.length === 0) {
    findings.push({
      id: 'contrast-pass',
      severity: 'aligned',
      title: 'Text contrast passes AA readability',
      detail: `All ${contrastTotalCount} checked foreground/background pairs meet at least 4.5:1 readability.`,
      targetItemId: 'p2-06',
      targetPillarId: 'visual_identity',
    });
  } else {
    const worst = failedPairs.sort((a, b) => a.ratio - b.ratio)[0];
    findings.push({
      id: 'contrast-fail',
      severity: 'fix',
      title: `${failedPairs.length} color ${failedPairs.length === 1 ? 'pair is' : 'pairs are'} hard to read`,
      detail: `${worst.label} (${worst.foregroundHex} on ${worst.backgroundHex}) scores ${worst.ratio}:1. Aim for at least 4.5:1.`,
      targetItemId: 'p2-06',
      targetPillarId: 'visual_identity',
    });
  }

  const topHexList = extracted.colors
    .slice(0, 5)
    .map((c) => `${c.hex} (${c.role})`)
    .join(', ');
  const suggestedP205Answer = `Live website palette scanned from ${extracted.finalUrl}: ${topHexList}.`;

  const pairSummary = extracted.contrastPairs
    .map((p) => `${p.label}: ${p.foregroundHex} on ${p.backgroundHex} (${p.ratio}:1 ${p.grade})`)
    .join(' · ');
  const suggestedP206Answer = `Contrast checked on ${extracted.finalUrl} (${contrastPassCount}/${contrastTotalCount} AA pairs passing): ${pairSummary}.`;

  const topFonts = nonMonoFonts.slice(0, 2).map((f) => f.family);
  const suggestedP207Answer =
    topFonts.length >= 2
      ? `${topFonts[0]} (Headings) + ${topFonts[1]} (Body) — verified from ${extracted.finalUrl}.`
      : topFonts.length === 1
        ? `${topFonts[0]} (Primary brand font) — verified from ${extracted.finalUrl}.`
        : heart.fontsSummary;

  return {
    identityMatchScore,
    brandColors: brandCorePalette,
    colorMatches,
    matchedColorCount,
    evaluatedBrandColorCount,
    declaredFontNames,
    detectedFontCount,
    fontCountWithinLimit,
    fontMatchesBrandHeart,
    contrastPassCount,
    contrastTotalCount,
    contrastPassPct,
    findings,
    suggestedP205Answer,
    suggestedP206Answer,
    suggestedP207Answer,
  };
}

/**
 * Generates a realistic sample website extraction grounded in the active workspace
 * so founders can preview how the Live Website Token Extractor checks colors, fonts,
 * and contrast immediately even before entering an external domain.
 */
export function buildWorkspaceSampleWebsiteExtraction(
  workspace: BrandWorkspace
): WebsiteTokenExtractionResult {
  const heart = extractBrandHeartTokens(workspace);
  const targetUrl =
    workspace.websiteUrl && /^https?:\/\//i.test(workspace.websiteUrl)
      ? workspace.websiteUrl
      : `https://${workspace.name.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'brand'}.example`;

  const sampleHtml = `<!doctype html>
<html>
  <head>
    <title>${workspace.name} — Official Website</title>
    <meta name="theme-color" content="${heart.primaryHex}" />
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@600;700&family=Lato:wght@400;700&display=swap" />
    <style>
      :root {
        --brand-primary: ${heart.primaryHex};
        --brand-secondary: ${heart.secondaryHex};
        --brand-accent: ${heart.accentHex};
        --surface-canvas: #FFFFFF;
        --surface-soft: #F5F5FA;
        --text-ink: #17163F;
        --promo-banner-drift: #E85D75;
        --font-display: "Plus Jakarta Sans", sans-serif;
        --font-body: "Lato", sans-serif;
      }
      body { background: #FFFFFF; color: #17163F; font-family: "Lato", sans-serif; }
      h1, h2 { font-family: "Plus Jakarta Sans", sans-serif; color: ${heart.primaryHex}; }
      .cta { background: ${heart.primaryHex}; color: #FFFFFF; }
      .badge { background: ${heart.accentHex}; color: #17163F; }
      .promo { color: #E85D75; background: #F5F5FA; }
    </style>
  </head>
  <body><h1>${workspace.name}</h1></body>
</html>`;

  return extractDesignTokensFromHtmlAndCss({
    sourceUrl: targetUrl,
    finalUrl: targetUrl,
    html: sampleHtml,
    stylesheets: [],
    durationMs: 142,
    isSamplePreview: true,
  });
}
