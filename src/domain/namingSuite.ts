import type {
  BrandNameAuditResult,
  BrandNamingGuide,
  BrandType,
  BrandWorkspace,
  DomainCheckStatus,
  NamingArchitectureModel,
  NamingAuditFinding,
  NamingAuditVerdict,
  NamingCandidate,
  NamingDimensionId,
  NamingDimensionScore,
  NamingDimensionStatus,
  NamingDomainCheck,
  NamingSuiteState,
  NamingTerritory,
} from './types';

export const ALLOWED_DOMAIN_TLDS = ['com', 'co', 'io', 'id'] as const;

export const NAMING_TERRITORY_LABELS: Record<NamingTerritory, string> = {
  evocative: 'Evocative & Metaphor',
  compound: 'Compound & Clear',
  coined: 'Coined & Modern',
  heritage: 'Place & Heritage',
};

export const NAMING_ARCHITECTURE_META: Record<
  NamingArchitectureModel,
  { label: string; summary: string; patternHint: string }
> = {
  branded_house: {
    label: 'Branded House',
    summary: 'One master brand name covers every product, room, or service with descriptive modifiers.',
    patternHint: '[Master Brand] + [Clear Descriptor]',
  },
  endorsed: {
    label: 'Endorsed Architecture',
    summary: 'Distinct sub-brands backed by the trust and reputation of the parent Brand Heart.',
    patternHint: '[Offer Name] by [Master Brand]',
  },
  sub_brand: {
    label: 'Sub-Brand System',
    summary: 'Master brand paired with memorable named lines for distinct customer occasions.',
    patternHint: '[Master Brand] [Signature Line]',
  },
  house_of_brands: {
    label: 'House of Brands',
    summary: 'Independent brand identities built for separate audiences or price tiers.',
    patternHint: 'Independent standalone names per venture',
  },
};

const GENERIC_CLICHES = new Set([
  'global',
  'solutions',
  'enterprise',
  'enterprises',
  'services',
  'group',
  'best',
  'pro',
  'max',
  'plus',
  'ultra',
  'super',
  'prime',
  'digital',
  'smart',
  'next',
  'gen',
  'hub',
  'tech',
  'labs',
  'ventures',
  'corp',
  'inc',
  'official',
  'online',
  'world',
  'international',
  'agency',
  'company',
]);

const DESCRIPTIVE_CATEGORY_WORDS: Record<BrandType, Set<string>> = {
  hospitality: new Set([
    'hotel',
    'resort',
    'villa',
    'inn',
    'lodge',
    'stay',
    'hostel',
    'suites',
    'guesthouse',
    'bungalow',
    'retreat',
    'sanctuary',
    'house',
    'rumah',
    'haven',
  ]),
  food_drink: new Set([
    'coffee',
    'kopi',
    'cafe',
    'roastery',
    'roasters',
    'kitchen',
    'bistro',
    'bakery',
    'tea',
    'eatery',
    'table',
    'brew',
    'bar',
    'grill',
    'deli',
  ]),
  general: new Set([
    'studio',
    'craft',
    'works',
    'goods',
    'shop',
    'store',
    'market',
    'design',
    'supply',
    'co',
    'collective',
    'atelier',
    'house',
    'workshop',
  ]),
};

const FAMOUS_TRADEMARK_STUBS = new Set([
  'google',
  'apple',
  'amazon',
  'meta',
  'nike',
  'airbnb',
  'uber',
  'starbucks',
  'marriott',
  'hilton',
  'hyatt',
  'stripe',
  'shopify',
  'notion',
  'figma',
  'slack',
  'spotify',
  'netflix',
  'tesla',
  'adidas',
]);

export function toDomainSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 42);
}

export function isValidDomainSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,40}[a-z0-9]?$/.test(slug);
}

export function normalizeBrandTokens(name: string): string[] {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0);
}

export function estimateSyllableCount(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, matches ? matches.length : 1);
}

export function levenshteinDistance(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  const m = s.length;
  const n = t.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function computeNameSimilarityPct(a: string, b: string): number {
  const slugA = toDomainSlug(a);
  const slugB = toDomainSlug(b);
  if (!slugA || !slugB) return 0;
  if (slugA === slugB) return 100;
  const dist = levenshteinDistance(slugA, slugB);
  const maxLen = Math.max(slugA.length, slugB.length);
  return Math.max(0, Math.round((1 - dist / maxLen) * 100));
}

function clampScore(val: number): number {
  return Math.max(1, Math.min(10, Math.round(val * 10) / 10));
}

function scoreStatus(score: number): NamingDimensionStatus {
  if (score >= 7.5) return 'pass';
  if (score >= 5.5) return 'watch';
  return 'risk';
}

export function computeTerritoryCoords(
  name: string,
  brandType: BrandType,
  territoryHint?: NamingTerritory
): { x: number; y: number } {
  const tokens = normalizeBrandTokens(name);
  const catWords = DESCRIPTIVE_CATEGORY_WORDS[brandType];
  const descriptiveHits = tokens.filter((t) => catWords.has(t) || GENERIC_CLICHES.has(t)).length;
  const descriptiveRatio = tokens.length > 0 ? descriptiveHits / tokens.length : 0;

  // x: -85 (highly descriptive) to +85 (abstract/coined)
  let x = Math.round((0.5 - descriptiveRatio) * 140);
  if (territoryHint === 'coined') x = Math.max(x, 58);
  else if (territoryHint === 'evocative') x = Math.max(x, 22);
  else if (territoryHint === 'compound') x = Math.min(x, -28);
  else if (territoryHint === 'heritage') x = Math.min(Math.max(x, -45), 15);

  // y: -80 (heritage/warm/traditional) to +80 (modern/sleek/bold)
  const heritageSignals = ['rumah', 'loka', 'senja', 'made', 'craft', 'house', 'villa', 'atelier', 'heritage', 'garden', 'courtyard', 'karsa', 'surya', 'bale', 'taman'];
  const modernSignals = ['io', 'ly', 'ix', 'va', 'ora', 'vex', 'nova', 'kyn', 'flux', 'pulse', 'zen', 'lab', 'studio'];
  const lower = name.toLowerCase();
  let y = 0;
  for (const h of heritageSignals) {
    if (lower.includes(h)) y -= 28;
  }
  for (const m of modernSignals) {
    if (lower.includes(m)) y += 26;
  }
  if (tokens.length === 1 && lower.length <= 8) y += 22;
  if (territoryHint === 'coined') y = Math.max(y, 48);
  else if (territoryHint === 'heritage') y = Math.min(y, -42);

  // Small deterministic jitter from character codes to prevent identical stacking
  const hash = Array.from(lower).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const jitterX = ((hash % 15) - 7);
  const jitterY = (((hash >> 2) % 15) - 7);

  return {
    x: Math.max(-88, Math.min(88, x + jitterX)),
    y: Math.max(-84, Math.min(84, y + jitterY)),
  };
}

export function buildDefaultDomainChecks(slug: string): NamingDomainCheck[] {
  const clean = slug || 'brand';
  return ALLOWED_DOMAIN_TLDS.map((tld) => ({
    domain: `${clean}.${tld}`,
    tld,
    status: 'unchecked',
  }));
}

export interface AuditBrandNameInput {
  name: string;
  brandType: BrandType;
  tagline?: string;
  rivalNames?: string[];
  domainChecks?: NamingDomainCheck[];
  territoryHint?: NamingTerritory;
  now?: Date;
}

/**
 * 8-dimension brand name audit modeled after veyralabsgroup/naming-suite (brandaudit).
 */
export function auditBrandName(input: AuditBrandNameInput): BrandNameAuditResult {
  const trimmed = input.name.trim() || 'Untitled Brand';
  const slug = toDomainSlug(trimmed);
  const tokens = normalizeBrandTokens(trimmed);
  const wordCount = tokens.length;
  const charCount = slug.length;
  const totalSyllables = tokens.reduce((sum, w) => sum + estimateSyllableCount(w), 0);
  const catWords = DESCRIPTIVE_CATEGORY_WORDS[input.brandType];
  const rivalNames = (input.rivalNames ?? []).map((r) => r.trim()).filter(Boolean);

  // Rival collision analysis
  const rivalCollisions: Array<{ rivalName: string; similarityPct: number; reason: string }> = [];
  for (const rival of rivalNames) {
    const sim = computeNameSimilarityPct(trimmed, rival);
    const rivalTokens = new Set(normalizeBrandTokens(rival));
    const shared = tokens.filter((t) => t.length >= 3 && rivalTokens.has(t));
    if (sim >= 55 || shared.length > 0) {
      rivalCollisions.push({
        rivalName: rival,
        similarityPct: Math.max(sim, shared.length > 0 ? 60 : sim),
        reason:
          shared.length > 0
            ? `Shares root word "${shared[0]}" with rival ${rival}.`
            : `High phonetic/character overlap (${sim}%) with ${rival}.`,
      });
    }
  }
  rivalCollisions.sort((a, b) => b.similarityPct - a.similarityPct);

  // 1. Memorability (length, word economy, rhythm)
  let memScore = 8.6;
  let memNote = 'Compact, concrete rhythm makes recall effortless on first hearing.';
  if (charCount < 4) {
    memScore = 6.2;
    memNote = 'Very short acronym-style name can be harder to anchor emotionally.';
  } else if (charCount > 18 || wordCount > 3) {
    memScore = 4.6;
    memNote = `Long (${charCount} chars, ${wordCount} words)—customers are likely to shorten or misremember it.`;
  } else if (charCount > 13 || wordCount === 3) {
    memScore = 6.8;
    memNote = 'Moderate length; tighter two-word or single-word structure boosts recall.';
  }
  const clicheCount = tokens.filter((t) => GENERIC_CLICHES.has(t)).length;
  if (clicheCount > 0) {
    memScore -= clicheCount * 1.6;
    memNote = `Contains generic filler ("${tokens.find((t) => GENERIC_CLICHES.has(t))}") that dilutes recall.`;
  }
  memScore = clampScore(memScore);

  // 2. Distinctiveness (cliché avoidance + rival separation)
  let distScore = 8.8;
  let distNote = 'Clear separation from category clichés and tracked local rivals.';
  if (clicheCount > 0) {
    distScore -= clicheCount * 2.1;
    distNote = 'Relies on generic industry filler terms that blend into search results.';
  }
  const descriptiveOnly = tokens.length > 0 && tokens.every((t) => catWords.has(t) || GENERIC_CLICHES.has(t));
  if (descriptiveOnly) {
    distScore -= 2.8;
    distNote = 'Purely descriptive category words limit standalone brand distinctiveness.';
  }
  if (rivalCollisions.length > 0) {
    const topSim = rivalCollisions[0].similarityPct;
    distScore -= topSim >= 75 ? 3.5 : 2.0;
    distNote = `Overlaps with rival "${rivalCollisions[0].rivalName}" (${topSim}% similarity).`;
  }
  distScore = clampScore(distScore);

  // 3. Pronunciation (syllables & consonant cluster smoothness)
  let pronScore = 8.8;
  let pronNote = `Natural ${totalSyllables}-syllable flow—easy to say aloud and recommend by word of mouth.`;
  const harshClusters = (slug.match(/[bcdfghjklmnpqrstvwxz]{4,}/g) ?? []).length;
  if (harshClusters > 0) {
    pronScore -= harshClusters * 2.2;
    pronNote = 'Dense consonant cluster may cause hesitation when spoken aloud.';
  }
  if (totalSyllables > 5) {
    pronScore -= 2.0;
    pronNote = `${totalSyllables} syllables creates friction in spoken word-of-mouth referrals.`;
  } else if (totalSyllables === 5) {
    pronScore -= 0.9;
    pronNote = 'Five syllables is workable but slightly long for casual conversation.';
  }
  if (/[0-9]/.test(trimmed)) {
    pronScore -= 1.2;
    pronNote = 'Digits create ambiguity when spoken ("2" vs "two").';
  }
  pronScore = clampScore(pronScore);

  // 4. Spelling (radio test — hyphens, numbers, unusual doubled letters, symbols)
  let spellScore = 8.9;
  let spellNote = 'Passes the radio test—listeners can type it accurately after hearing it once.';
  const hasSymbols = /[^a-zA-Z0-9\s]/.test(trimmed);
  const hasNumbers = /[0-9]/.test(trimmed);
  const hasWeirdSpelling = /(ph|kh|zx|qx|yy|xx|zz)/i.test(slug);
  if (hasSymbols) {
    spellScore -= 1.8;
    spellNote = 'Punctuation or hyphens require extra explanation when sharing verbally.';
  }
  if (hasNumbers) {
    spellScore -= 1.6;
    spellNote = 'Mixed numbers increase typos when customers search by name.';
  }
  if (hasWeirdSpelling) {
    spellScore -= 1.4;
    spellNote = 'Unusual letter combinations increase spelling friction in search bars.';
  }
  if (wordCount > 3) {
    spellScore -= 1.0;
  }
  spellScore = clampScore(spellScore);

  // 5. Brandability (can it carry a story, logo mark, and future expansion?)
  let brandScore = 8.4;
  let brandNote = 'Strong container for a living Brand Heart, visual mark, and future product extensions.';
  if (descriptiveOnly) {
    brandScore = 4.5;
    brandNote = 'Overly literal naming traps the business if you expand into new offers or locations.';
  } else if (clicheCount > 0) {
    brandScore -= 2.0;
    brandNote = 'Generic modifiers make the brand feel interchangeable rather than signature.';
  } else if (wordCount === 1 && charCount >= 5 && charCount <= 10) {
    brandScore = 9.2;
    brandNote = 'Single ownable word scales cleanly across signage, packaging, and digital avatars.';
  } else if (wordCount === 2 && charCount <= 14) {
    brandScore = 8.7;
    brandNote = 'Balanced two-word pairing carries both warmth and clear visual lockup symmetry.';
  }
  brandScore = clampScore(brandScore);

  // 6. Market Fit (alignment with brandType & tagline promise)
  let fitScore = 7.8;
  let fitNote = `Fits the ${input.brandType.replace('_', ' & ')} category without sounding generic.`;
  const taglineTokens = new Set(normalizeBrandTokens(input.tagline ?? ''));
  const hasCategoryAnchor = tokens.some((t) => catWords.has(t));
  const sharesTaglineTheme = tokens.some((t) => t.length >= 4 && taglineTokens.has(t));
  if (hasCategoryAnchor && !descriptiveOnly) {
    fitScore = 8.8;
    fitNote = 'Signals category relevance immediately while keeping a distinctive lead word.';
  } else if (sharesTaglineTheme) {
    fitScore = 8.5;
    fitNote = 'Directly reinforces the brand promise stated in your tagline.';
  } else if (descriptiveOnly) {
    fitScore = 6.2;
    fitNote = 'Clear category signal, but lacks emotional positioning for discerning buyers.';
  }
  fitScore = clampScore(fitScore);

  // 7. Domain Readiness (slug cleanliness + live DNS availability if checked)
  let domScore = 8.0;
  let domNote = `Clean handle "@${slug}" and concise URL slug (${charCount} chars). Run live DNS check to verify.`;
  if (charCount > 18) {
    domScore = 5.2;
    domNote = `URL slug "${slug}.com" is long (${charCount} chars), raising typo risk on mobile.`;
  } else if (charCount < 4) {
    domScore = 5.8;
    domNote = 'Ultra-short domains are almost always parked or premium-priced on .com.';
  }
  if (/[^a-zA-Z0-9\s]/.test(trimmed)) {
    domScore -= 1.2;
  }
  const checks = input.domainChecks ?? [];
  const comCheck = checks.find((c) => c.tld === 'com');
  const anyAvailable = checks.some((c) => c.status === 'available');
  const allTaken = checks.length > 0 && checks.every((c) => c.status === 'taken');
  if (comCheck?.status === 'available') {
    domScore = Math.min(10, domScore + 1.8);
    domNote = `Primary domain ${comCheck.domain} resolved as likely available in live DNS lookup.`;
  } else if (anyAvailable) {
    const avail = checks.find((c) => c.status === 'available')!;
    domScore = Math.min(10, domScore + 0.8);
    domNote = `${avail.domain} appears open while primary .com is registered.`;
  } else if (allTaken) {
    domScore = Math.max(2.5, domScore - 2.6);
    domNote = 'All checked primary TLDs (.com, .co, .io, .id) already have active DNS records.';
  }
  domScore = clampScore(domScore);

  // 8. Trademark Risk (higher score = safer / lower risk)
  let tmScore = 8.4;
  let tmNote = 'Low surface collision risk—verify local trademark registry before printing signage.';
  const famousHit = tokens.find((t) => FAMOUS_TRADEMARK_STUBS.has(t));
  if (famousHit) {
    tmScore = 2.0;
    tmNote = `Contains globally protected mark "${famousHit}"—high legal infringement risk.`;
  } else if (rivalCollisions.some((c) => c.similarityPct >= 75)) {
    tmScore = 4.2;
    tmNote = `Close resemblance to active rival "${rivalCollisions[0].rivalName}" creates confusion risk.`;
  } else if (descriptiveOnly) {
    tmScore = 4.8;
    tmNote = 'Purely descriptive names are difficult to register and defend as exclusive trademarks.';
  } else if (rivalCollisions.length > 0) {
    tmScore = 6.3;
    tmNote = `Moderate overlap with "${rivalCollisions[0].rivalName}"—document distinct trade dress.`;
  }
  tmScore = clampScore(tmScore);

  const dimensions: NamingDimensionScore[] = [
    {
      id: 'memorability',
      label: 'Memorability',
      score: memScore,
      weight: 1.25,
      status: scoreStatus(memScore),
      rationale: memNote,
    },
    {
      id: 'distinctiveness',
      label: 'Distinctiveness',
      score: distScore,
      weight: 1.35,
      status: scoreStatus(distScore),
      rationale: distNote,
    },
    {
      id: 'pronunciation',
      label: 'Pronunciation',
      score: pronScore,
      weight: 1.0,
      status: scoreStatus(pronScore),
      rationale: pronNote,
    },
    {
      id: 'spelling',
      label: 'Spelling (Radio Test)',
      score: spellScore,
      weight: 1.0,
      status: scoreStatus(spellScore),
      rationale: spellNote,
    },
    {
      id: 'brandability',
      label: 'Brandability',
      score: brandScore,
      weight: 1.25,
      status: scoreStatus(brandScore),
      rationale: brandNote,
    },
    {
      id: 'market_fit',
      label: 'Market Fit',
      score: fitScore,
      weight: 1.0,
      status: scoreStatus(fitScore),
      rationale: fitNote,
    },
    {
      id: 'domain_readiness',
      label: 'Domain Readiness',
      score: domScore,
      weight: 1.0,
      status: scoreStatus(domScore),
      rationale: domNote,
    },
    {
      id: 'trademark_risk',
      label: 'Trademark Safety',
      score: tmScore,
      weight: 1.15,
      status: scoreStatus(tmScore),
      rationale: tmNote,
    },
  ];

  const weightSum = dimensions.reduce((s, d) => s + d.weight, 0);
  const weightedAvg =
    dimensions.reduce((s, d) => s + d.score * d.weight, 0) / Math.max(1, weightSum);
  const overallScore = Math.round(weightedAvg * 10);

  const riskDims = dimensions.filter((d) => d.status === 'risk');
  const watchDims = dimensions.filter((d) => d.status === 'watch');

  let verdict: NamingAuditVerdict = 'keep';
  let verdictLabel: BrandNameAuditResult['verdictLabel'] = 'Keep & Defend';
  let verdictSummary =
    'Strong across all 8 naming dimensions. Lock down matching domains, social handles, and your Naming System Guide.';

  if (overallScore < 58 || riskDims.length >= 2 || tmScore <= 3) {
    verdict = 'rebrand';
    verdictLabel = 'Consider Rebrand';
    verdictSummary =
      'Critical structural risks detected in distinctiveness, memorability, or trademark safety. Test stronger alternatives in DomainForge before scaling spend.';
  } else if (overallScore < 76 || riskDims.length === 1 || watchDims.length >= 3) {
    verdict = 'refine';
    verdictLabel = 'Refine & Differentiate';
    verdictSummary =
      'Workable foundation with specific friction points. Tighten the descriptor, check domain availability, or test sharper variants in DomainForge.';
  }

  const findings: NamingAuditFinding[] = [];
  for (const dim of dimensions) {
    if (dim.status === 'risk') {
      findings.push({
        id: `finding-${dim.id}`,
        dimensionId: dim.id,
        severity: 'high',
        title: `${dim.label} needs immediate attention (${dim.score.toFixed(1)}/10)`,
        recommendation: buildRecommendationForDimension(dim.id, trimmed, slug),
      });
    } else if (dim.status === 'watch') {
      findings.push({
        id: `finding-${dim.id}`,
        dimensionId: dim.id,
        severity: 'medium',
        title: `${dim.label} has room to sharpen (${dim.score.toFixed(1)}/10)`,
        recommendation: buildRecommendationForDimension(dim.id, trimmed, slug),
      });
    }
  }
  if (findings.length === 0) {
    findings.push({
      id: 'finding-protect',
      dimensionId: 'trademark_risk',
      severity: 'low',
      title: 'No structural naming red flags found',
      recommendation: `Register "${slug}.com" / primary local TLD and document sub-brand naming rules in the Naming System Guide.`,
    });
  }

  return {
    name: trimmed,
    slug,
    overallScore,
    verdict,
    verdictLabel,
    verdictSummary,
    dimensions,
    findings,
    rivalCollisions,
    territoryCoords: computeTerritoryCoords(trimmed, input.brandType, input.territoryHint),
    auditedAt: (input.now ?? new Date()).toISOString(),
  };
}

function buildRecommendationForDimension(
  id: NamingDimensionId,
  name: string,
  slug: string
): string {
  switch (id) {
    case 'memorability':
      return `Trim "${name}" to 1–2 crisp words under 13 characters and drop generic filler modifiers.`;
    case 'distinctiveness':
      return 'Replace industry clichés with a concrete sensory, place, or founder-root word that no rival uses.';
    case 'pronunciation':
      return 'Aim for 2–4 smooth syllables with clear vowel breaks so guests can recommend the brand aloud.';
    case 'spelling':
      return 'Remove punctuation, digits, or non-intuitive letter pairs so first-time searchers spell it cleanly.';
    case 'brandability':
      return 'Shift from a purely literal category label toward an ownable anchor word that can stretch to new offers.';
    case 'market_fit':
      return 'Pair an evocative core word with a clear descriptor or tagline that signals your core audience.';
    case 'domain_readiness':
      return `Test concise domain pairings (e.g., stay${slug}, ${slug}co, or a shorter root) via live DNS lookup.`;
    case 'trademark_risk':
      return 'Avoid overlapping famous brands or local rivals; run an official trademark class search before signage.';
  }
}

export interface GenerateNamingCandidatesInput {
  seedKeywords: string;
  brandType: BrandType;
  tagline?: string;
  rivalNames?: string[];
  territoryFilter?: NamingTerritory | 'all';
  now?: Date;
}

const TERRITORY_MODIFIERS: Record<
  BrandType,
  Record<NamingTerritory, { prefixes: string[]; suffixes: string[]; narrative: string }>
> = {
  hospitality: {
    evocative: {
      prefixes: ['Sol', 'Loom', 'Tide', 'Dawn', 'Still'],
      suffixes: ['Haven', 'Courtyard', 'Sanctuary', 'Nook'],
      narrative: 'Warm sensory image signaling calm rest and memorable hospitality.',
    },
    compound: {
      prefixes: ['Bale', 'Casa', 'Villa', 'Stay'],
      suffixes: ['House', 'Lodge', 'Garden', 'Retreat'],
      narrative: 'Immediate category clarity paired with an ownable anchor word.',
    },
    coined: {
      prefixes: ['Vel', 'Kyn', 'Or', 'Lum'],
      suffixes: ['ara', 'ora', 'ia', 'en'],
      narrative: 'Distinctive coined root built for trademark strength and clean .com/.co availability.',
    },
    heritage: {
      prefixes: ['Rumah', 'Taman', 'Surya', 'Loka'],
      suffixes: ['Karsa', 'Bale', 'Made', 'Alami'],
      narrative: 'Rooted local heritage tone that honors place, craft, and human hosts.',
    },
  },
  food_drink: {
    evocative: {
      prefixes: ['Ember', 'Roast', 'Velvet', 'Morning'],
      suffixes: ['Grain', 'Table', 'Pour', 'Hearth'],
      narrative: 'Sensory food & beverage cue evoking aroma, warmth, and daily ritual.',
    },
    compound: {
      prefixes: ['Kopi', 'Brew', 'Roast', 'Bean'],
      suffixes: ['Roastery', 'Kitchen', 'Press', 'Pantry'],
      narrative: 'Direct offer clarity that converts neighborhood foot traffic and search.',
    },
    coined: {
      prefixes: ['Kaf', 'Savor', 'Tost', 'Moka'],
      suffixes: ['ia', 'ero', 'ra', 'en'],
      narrative: 'Short, ownable coined name designed for packaging lockups and retail shelves.',
    },
    heritage: {
      prefixes: ['Dapur', 'Senja', 'Rasa', 'Loka'],
      suffixes: ['Origin', 'Harvest', 'Roast', 'Table'],
      narrative: 'Origin-forward heritage identity highlighting provenance and craft makers.',
    },
  },
  general: {
    evocative: {
      prefixes: ['North', 'Loom', 'Cinder', 'Field'],
      suffixes: ['Craft', 'Anchor', 'Foundry', 'Form'],
      narrative: 'Concrete visual metaphor that stands apart from abstract corporate jargon.',
    },
    compound: {
      prefixes: ['True', 'Clear', 'Hand', 'Kind'],
      suffixes: ['Works', 'Studio', 'Goods', 'Supply'],
      narrative: 'Plain-language pairing that explains value immediately while staying human.',
    },
    coined: {
      prefixes: ['Ver', 'Kyr', 'Sol', 'Nav'],
      suffixes: ['ix', 'ora', 'en', 'ia'],
      narrative: 'Clean coined brand word engineered for short domains and broad expansion.',
    },
    heritage: {
      prefixes: ['Loka', 'Karya', 'Bumi', 'Sari'],
      suffixes: ['Atelier', 'Craft', 'House', 'Workshop'],
      narrative: 'Maker-driven heritage positioning centered on honest materials and provenance.',
    },
  },
};

function titleCase(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

/**
 * Deterministic DomainForge candidate generator & 8-dimension ranker.
 */
export function generateNamingCandidates(
  input: GenerateNamingCandidatesInput
): NamingCandidate[] {
  const nowIso = (input.now ?? new Date()).toISOString();
  const seedTokens = normalizeBrandTokens(input.seedKeywords)
    .filter((t) => t.length >= 3 && !GENERIC_CLICHES.has(t))
    .slice(0, 4);

  const primaryRoot = titleCase(seedTokens[0] || (input.brandType === 'hospitality' ? 'Bale' : input.brandType === 'food_drink' ? 'Senja' : 'Karya'));
  const secondaryRoot = titleCase(seedTokens[1] || (input.brandType === 'hospitality' ? 'Surya' : input.brandType === 'food_drink' ? 'Rasa' : 'Loka'));
  const shortStem = primaryRoot.slice(0, Math.min(4, primaryRoot.length));

  const rivalSet = new Set((input.rivalNames ?? []).map((r) => toDomainSlug(r)));
  const mod = TERRITORY_MODIFIERS[input.brandType];

  const rawDrafts: Array<{ name: string; territory: NamingTerritory; narrative: string }> = [
    {
      name: `${primaryRoot} ${mod.evocative.suffixes[0]}`,
      territory: 'evocative',
      narrative: mod.evocative.narrative,
    },
    {
      name: `${mod.evocative.prefixes[0]} ${secondaryRoot}`,
      territory: 'evocative',
      narrative: mod.evocative.narrative,
    },
    {
      name: `${primaryRoot} ${mod.compound.suffixes[0]}`,
      territory: 'compound',
      narrative: mod.compound.narrative,
    },
    {
      name: `${secondaryRoot} ${mod.compound.suffixes[1]}`,
      territory: 'compound',
      narrative: mod.compound.narrative,
    },
    {
      name: `${shortStem}${mod.coined.suffixes[0]}`,
      territory: 'coined',
      narrative: mod.coined.narrative,
    },
    {
      name: `${mod.coined.prefixes[0]}${secondaryRoot.slice(0, 3).toLowerCase()}${mod.coined.suffixes[3]}`,
      territory: 'coined',
      narrative: mod.coined.narrative,
    },
    {
      name: `${mod.heritage.prefixes[0]} ${primaryRoot}`,
      territory: 'heritage',
      narrative: mod.heritage.narrative,
    },
    {
      name: `${mod.heritage.prefixes[1]} ${secondaryRoot}`,
      territory: 'heritage',
      narrative: mod.heritage.narrative,
    },
  ];

  const seenSlugs = new Set<string>();
  const results: NamingCandidate[] = [];

  for (const draft of rawDrafts) {
    if (input.territoryFilter && input.territoryFilter !== 'all' && draft.territory !== input.territoryFilter) {
      continue;
    }
    const slug = toDomainSlug(draft.name);
    if (!slug || seenSlugs.has(slug) || rivalSet.has(slug)) continue;
    seenSlugs.add(slug);

    const candidate = buildScoredCandidate({
      name: draft.name,
      territory: draft.territory,
      narrative: draft.narrative,
      brandType: input.brandType,
      tagline: input.tagline,
      rivalNames: input.rivalNames,
      nowIso,
    });
    results.push(candidate);
  }

  return results.sort((a, b) => b.overallScore - a.overallScore || a.name.localeCompare(b.name));
}

export function buildScoredCandidate(params: {
  id?: string;
  name: string;
  territory: NamingTerritory;
  narrative?: string;
  brandType: BrandType;
  tagline?: string;
  rivalNames?: string[];
  domains?: NamingDomainCheck[];
  shortlisted?: boolean;
  nowIso?: string;
}): NamingCandidate {
  const cleanName = params.name.trim().slice(0, 80);
  const slug = toDomainSlug(cleanName);
  const domains = params.domains ?? buildDefaultDomainChecks(slug);
  const audit = auditBrandName({
    name: cleanName,
    brandType: params.brandType,
    tagline: params.tagline,
    rivalNames: params.rivalNames,
    domainChecks: domains,
    territoryHint: params.territory,
  });

  return {
    id: params.id ?? `cand-${slug}-${Date.now().toString(36).slice(-4)}`,
    name: cleanName,
    slug,
    handle: `@${slug}`,
    territory: params.territory,
    narrative:
      params.narrative?.trim() ||
      `Custom candidate evaluated in ${NAMING_TERRITORY_LABELS[params.territory]} territory.`,
    overallScore: audit.overallScore,
    verdict: audit.verdict,
    dimensions: audit.dimensions,
    domains,
    territoryCoords: audit.territoryCoords,
    shortlisted: Boolean(params.shortlisted),
    createdAt: params.nowIso ?? new Date().toISOString(),
  };
}

export function applyDomainChecksToCandidate(
  candidate: NamingCandidate,
  checks: Array<{ domain: string; tld: string; status: DomainCheckStatus; checkedAt?: string }>,
  brandType: BrandType,
  tagline?: string,
  rivalNames?: string[]
): NamingCandidate {
  const nextDomains: NamingDomainCheck[] = checks.map((c) => ({
    domain: c.domain,
    tld: c.tld,
    status: c.status,
    checkedAt: c.checkedAt,
  }));
  return buildScoredCandidate({
    id: candidate.id,
    name: candidate.name,
    territory: candidate.territory,
    narrative: candidate.narrative,
    brandType,
    tagline,
    rivalNames,
    domains: nextDomains,
    shortlisted: candidate.shortlisted,
    nowIso: candidate.createdAt,
  });
}

export function createDefaultNamingGuide(workspace: Pick<BrandWorkspace, 'name' | 'brandType'>): BrandNamingGuide {
  const name = workspace.name || 'Your Brand';
  const isHospitality = workspace.brandType === 'hospitality';
  const isFood = workspace.brandType === 'food_drink';

  return {
    architectureModel: 'branded_house',
    principles: [
      'Pass the radio test: easy to pronounce, spell, and remember on first hearing.',
      'Anchor every new offer name in real guest or customer experience—never hype filler.',
      'Maintain clear separation from local rivals and avoid protected trademark stems.',
      'Keep core names under 14 characters so signage, packaging, and URL slugs stay crisp.',
    ],
    approvedPatterns: isHospitality
      ? [
          `${name} + Room / Suite Tier (e.g., "${name} Courtyard Room")`,
          `${name} + Signature Ritual (e.g., "${name} Morning Table")`,
          `Descriptive Place Anchor (e.g., "The ${name} Garden Guide")`,
        ]
      : isFood
        ? [
            `${name} + Origin or Roast Profile (e.g., "${name} Kintamani Wash")`,
            `${name} + Format (e.g., "${name} Daily Blend", "${name} Tasting Box")`,
          ]
        : [
            `${name} + Core Offer (e.g., "${name} Signature Pack")`,
            `${name} + Material or Collection (e.g., "${name} Woven Series")`,
          ],
    antiPatterns: [
      'Generic corporate buzzwords ("Global", "Ultra", "Solutions", "Max", "Pro+").',
      'Hard-to-spell puns, arbitrary hyphens, or mixed digits inside primary names.',
      'Copying rival stems or regional clichés that confuse returning customers.',
    ],
    exampleNames: isHospitality
      ? [`${name} Courtyard Suite`, `${name} Slow Breakfast`, `${name} Local Walk`]
      : isFood
        ? [`${name} Morning Pour`, `${name} Single-Origin Tin`, `${name} Cafe Pack`]
        : [`${name} Starter Kit`, `${name} Heritage Line`, `${name} Care Guide`],
    checklist: [
      { id: 'chk-radio', label: 'Spoken aloud to 3 customers with zero spelling corrections', done: true },
      { id: 'chk-domain', label: 'Primary domain (.com or local TLD) verified via DNS check', done: false },
      { id: 'chk-handles', label: 'Matching social & Google Business handle checked for conflicts', done: false },
      { id: 'chk-rivals', label: 'Zero high-similarity collisions against tracked rivals', done: true },
      { id: 'chk-tm', label: 'Local trademark class search logged before signage or packaging print', done: false },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultNamingSuiteState(
  workspace: Pick<BrandWorkspace, 'name' | 'brandType' | 'tagline' | 'rivals'>
): NamingSuiteState {
  const rivalNames = (workspace.rivals ?? []).map((r) => r.name);
  const lastAudit = auditBrandName({
    name: workspace.name,
    brandType: workspace.brandType,
    tagline: workspace.tagline,
    rivalNames,
  });
  const seedWords = [workspace.name, ...(workspace.tagline ? workspace.tagline.split(/\s+/).slice(0, 3) : [])].join(' ');
  const candidates = generateNamingCandidates({
    seedKeywords: seedWords,
    brandType: workspace.brandType,
    tagline: workspace.tagline,
    rivalNames,
  }).slice(0, 6);

  return {
    lastAudit,
    candidates,
    namingGuide: createDefaultNamingGuide(workspace),
    updatedAt: new Date().toISOString(),
  };
}

export function getWorkspaceNamingSuite(workspace: BrandWorkspace): NamingSuiteState {
  if (workspace.namingSuite && workspace.namingSuite.namingGuide) {
    return workspace.namingSuite;
  }
  return createDefaultNamingSuiteState(workspace);
}

export function buildNamingGuideMarkdown(
  workspace: Pick<BrandWorkspace, 'name' | 'tagline' | 'heartVersion'>,
  state: NamingSuiteState
): string {
  const guide = state.namingGuide;
  const arch = NAMING_ARCHITECTURE_META[guide.architectureModel];
  const lines: string[] = [
    `# ${workspace.name} — Brand Naming System Guide`,
    `> Grounded in Brand Heart v${workspace.heartVersion} · ${workspace.tagline || 'Living Brand System'}`,
    '',
    `## 1. Naming Architecture: ${arch.label}`,
    arch.summary,
    `- **Primary Pattern:** \`${arch.patternHint}\``,
    '',
  ];

  if (state.lastAudit) {
    lines.push(
      `## 2. Current Brand Name Audit: "${state.lastAudit.name}"`,
      `- **Overall Score:** ${state.lastAudit.overallScore}/100 · **Verdict:** ${state.lastAudit.verdictLabel}`,
      `- **Summary:** ${state.lastAudit.verdictSummary}`,
      '',
      '| Dimension | Score | Status | Notes |',
      '|---|---:|---|---|',
      ...state.lastAudit.dimensions.map(
        (d) => `| ${d.label} | ${d.score.toFixed(1)}/10 | ${d.status.toUpperCase()} | ${d.rationale} |`
      ),
      ''
    );
  }

  lines.push(
    '## 3. Core Naming Principles',
    ...guide.principles.map((p) => `- ${p}`),
    '',
    '## 4. Approved Patterns',
    ...guide.approvedPatterns.map((p) => `- ${p}`),
    '',
    '## 5. Anti-Patterns (Reject Automatically)',
    ...guide.antiPatterns.map((p) => `- ${p}`),
    '',
    '## 6. Pre-Launch Naming Evaluation Checklist',
    ...guide.checklist.map((c) => `- [${c.done ? 'x' : ' '}] ${c.label}`),
    ''
  );

  const shortlisted = state.candidates.filter((c) => c.shortlisted);
  if (shortlisted.length > 0) {
    lines.push(
      '## 7. Shortlisted Name Candidates',
      ...shortlisted.map(
        (c) =>
          `- **${c.name}** (${c.overallScore}/100 · ${NAMING_TERRITORY_LABELS[c.territory]} · ${c.handle}) — ${c.narrative}`
      ),
      ''
    );
  }

  return lines.join('\n');
}
