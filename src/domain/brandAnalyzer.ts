import type {
  ArchetypeQuadrantId,
  BrandAnalyzerState,
  BrandArchetypeId,
  BrandArchetypeProfile,
  BrandArchetypeScore,
  BrandScoreSummary,
  BrandType,
  BrandWorkspace,
  GuidelinesRoadmapItem,
  PillarId,
  RoadmapPhaseId,
  TouchpointAuditEntry,
  TouchpointAuditIssue,
  TouchpointChannel,
  TouchpointConsistencyStatus,
} from './types';

export interface BrandArchetypeDefinition {
  id: BrandArchetypeId;
  name: string;
  quadrant: ArchetypeQuadrantId;
  quadrantLabel: string;
  quadrantColor: string;
  motto: string;
  coreDesire: string;
  brandPromise: string;
  shadowTrap: string;
  voiceTraits: [string, string, string];
  visualCues: string;
  signatureWords: string[];
  avoidWords: string[];
  referenceBrands: string;
  lexicon: string[];
  categoryAffinity: Partial<Record<BrandType, number>>;
}

export const ARCHETYPE_QUADRANTS: Record<
  ArchetypeQuadrantId,
  { id: ArchetypeQuadrantId; label: string; color: string; drive: string }
> = {
  belonging: {
    id: 'belonging',
    label: 'Belonging & Connection',
    color: '#167A4D',
    drive: 'Warmth, hospitality, intimacy, and genuine human closeness',
  },
  mastery: {
    id: 'mastery',
    label: 'Mastery & Stability',
    color: '#1B1464',
    drive: 'Craft excellence, calm order, trust, and enduring standards',
  },
  independence: {
    id: 'independence',
    label: 'Independence & Discovery',
    color: '#0071BC',
    drive: 'Wisdom, curiosity, transformation, and self-guided exploration',
  },
  boldness: {
    id: 'boldness',
    label: 'Boldness & Impact',
    color: '#B97A00',
    drive: 'Courage, joyful energy, category disruption, and decisive momentum',
  },
};

export const BRAND_ARCHETYPES: BrandArchetypeDefinition[] = [
  // Quadrant 1: Belonging & Connection (0..2)
  {
    id: 'caregiver',
    name: 'Caregiver',
    quadrant: 'belonging',
    quadrantLabel: 'Belonging & Connection',
    quadrantColor: '#167A4D',
    motto: 'Care for every guest like family',
    coreDesire: 'Protect, nurture, and make people feel deeply welcomed and safe',
    brandPromise: 'Attentive, dependable warmth where every small detail is thoughtfully anticipated.',
    shadowTrap: 'Sounding overly timid, apologetic, or generic "friendly service" clichés.',
    voiceTraits: ['Warm & attentive', 'Reassuring', 'Unhurried'],
    visualCues: 'Natural daylight, tactile organic textures, soft spacing, calm human portraits',
    signatureWords: ['welcome', 'home', 'care', 'hand-prepared', 'courtyard', 'rest', 'thoughtful'],
    avoidWords: ['disruptive', 'aggressive', 'hack', 'dominate', 'exclusive VIP'],
    referenceBrands: 'Toms, Volvo, Aman, family-run boutique stays',
    lexicon: [
      'family', 'guest', 'welcome', 'home', 'warm', 'care', 'kind', 'garden',
      'morning', 'tea', 'breakfast', 'rest', 'safe', 'clean', 'host', 'comfort',
      'hospitality', 'peaceful', 'kitchen', 'children', 'personal',
    ],
    categoryAffinity: { hospitality: 16, food_drink: 12, general: 5 },
  },
  {
    id: 'everyman',
    name: 'Everyman',
    quadrant: 'belonging',
    quadrantLabel: 'Belonging & Connection',
    quadrantColor: '#167A4D',
    motto: 'Honest quality built for everyday life',
    coreDesire: 'Create genuine belonging without pretension or status barriers',
    brandPromise: 'Straightforward, reliable value delivered by real people who keep their word.',
    shadowTrap: 'Blending into forgettable commodity sameness with no distinctive point of view.',
    voiceTraits: ['Plainspoken', 'Approachable', 'Honest'],
    visualCues: 'Candid photography, clean legible grids, approachable neutral surfaces',
    signatureWords: ['honest', 'everyday', 'neighbor', 'real', 'simple', 'fair', 'together'],
    avoidWords: ['opulent', 'elite', 'synergy', 'bespoke luxury', 'ultra-exclusive'],
    referenceBrands: 'IKEA, Uniqlo, Levi’s, neighborhood bakeries',
    lexicon: [
      'honest', 'simple', 'local', 'neighbor', 'everyday', 'fair', 'community',
      'transparent', 'plain', 'friendly', 'clear', 'direct', 'practical', 'reliable',
      'shared', 'everyone', 'real',
    ],
    categoryAffinity: { hospitality: 7, food_drink: 12, general: 10 },
  },
  {
    id: 'lover',
    name: 'Lover',
    quadrant: 'belonging',
    quadrantLabel: 'Belonging & Connection',
    quadrantColor: '#167A4D',
    motto: 'Savor the sensory richness of the moment',
    coreDesire: 'Inspire intimacy, beauty, and deeply felt sensory appreciation',
    brandPromise: 'Memorable, evocative experiences crafted to delight the senses and linger.',
    shadowTrap: 'Overwritten purple prose that feels performative instead of grounded.',
    voiceTraits: ['Sensory', 'Evocative', 'Intimate'],
    visualCues: 'Rich tactile framing, golden-hour warmth, close-up craft details, refined serif or lyrical display type',
    signatureWords: ['savor', 'fragrant', 'glow', 'ritual', 'curated', 'linger', 'velvet'],
    avoidWords: ['optimize', 'workflow', 'cheap', 'bulk', 'compliance'],
    referenceBrands: 'Aesop, Chanel, Godiva, Six Senses',
    lexicon: [
      'aroma', 'sensory', 'intimate', 'beauty', 'sunset', 'slow', 'savor', 'spice',
      'flavor', 'ritual', 'atmosphere', 'romantic', 'scent', 'candle', 'serene',
      'delight', 'bloom', 'taste',
    ],
    categoryAffinity: { hospitality: 11, food_drink: 13, general: 3 },
  },

  // Quadrant 2: Mastery & Stability (3..5)
  {
    id: 'creator',
    name: 'Creator',
    quadrant: 'mastery',
    quadrantLabel: 'Mastery & Stability',
    quadrantColor: '#1B1464',
    motto: 'Make something enduring with real craft',
    coreDesire: 'Bring enduring vision and authentic craftsmanship into tangible form',
    brandPromise: 'Original, thoughtfully made work where materials, design, and intent align.',
    shadowTrap: 'Perfectionist jargon or obsessing over process details customers do not feel.',
    voiceTraits: ['Articulate', 'Inventive', 'Craft-proud'],
    visualCues: 'Crisp editorial layout, authentic process/studio shots, intentional color hierarchy',
    signatureWords: ['craft', 'handcrafted', 'built', 'made', 'studio', 'original', 'detail'],
    avoidWords: ['mass-produced', 'cookie-cutter', 'cheap', 'generic', 'synergy'],
    referenceBrands: 'Apple, Lego, Leica, artisan roasters & design hotels',
    lexicon: [
      'craft', 'made', 'handmade', 'artisan', 'design', 'architecture', 'studio',
      'original', 'wood', 'ceramic', 'roast', 'bake', 'small-batch', 'detail',
      'custom', 'story', 'create', 'built', 'signature', 'material',
    ],
    categoryAffinity: { hospitality: 10, food_drink: 14, general: 11 },
  },
  {
    id: 'ruler',
    name: 'Ruler',
    quadrant: 'mastery',
    quadrantLabel: 'Mastery & Stability',
    quadrantColor: '#1B1464',
    motto: 'Set the standard others measure against',
    coreDesire: 'Bring order, lasting prestige, and unmistakable reliability to a category',
    brandPromise: 'Disciplined excellence, clear standards, and calm authority at every touchpoint.',
    shadowTrap: 'Sounding cold, stiff, or condescending rather than quietly confident.',
    voiceTraits: ['Composed', 'Authoritative', 'Precise'],
    visualCues: 'Deep indigo/slate anchors, balanced proportions, restrained gold/metallic accents, generous margins',
    signatureWords: ['standard', 'verified', 'precision', 'governed', 'assured', 'benchmark'],
    avoidWords: ['quirky', 'yolo', 'hack', 'cheap', 'sloppy'],
    referenceBrands: 'Mercedes-Benz, Rolex, Four Seasons, American Express',
    lexicon: [
      'standard', 'executive', 'verified', 'protocol', 'compliance', 'register',
      'governance', 'audit', 'policy', 'quality', 'security', 'enterprise',
      'premium', 'benchmark', 'private', 'concierge', 'certified',
    ],
    categoryAffinity: { hospitality: 8, food_drink: 4, general: 12 },
  },
  {
    id: 'innocent',
    name: 'Innocent',
    quadrant: 'mastery',
    quadrantLabel: 'Mastery & Stability',
    quadrantColor: '#1B1464',
    motto: 'Keep things pure, honest, and restorative',
    coreDesire: 'Restore simplicity, goodness, and calm peace of mind',
    brandPromise: 'Uncomplicated, transparent experiences free of hidden friction or noise.',
    shadowTrap: 'Feeling naive or overly sweet when handling real operational issues.',
    voiceTraits: ['Clear', 'Optimistic', 'Uncluttered'],
    visualCues: 'Bright natural light, airy white space, pure minimal color pairings, crisp typography',
    signatureWords: ['pure', 'fresh', 'calm', 'natural', 'quiet', 'clear', 'morning'],
    avoidWords: ['aggressive', 'savage', 'hustle', 'disrupt', 'complex'],
    referenceBrands: 'Dove, Muji, Innocent Drinks, minimalist wellness retreats',
    lexicon: [
      'pure', 'natural', 'fresh', 'quiet', 'calm', 'organic', 'clean', 'simple',
      'honest', 'sunlight', 'breeze', 'garden', 'morning', 'peace', 'wholesome',
      'gentle', 'restorative',
    ],
    categoryAffinity: { hospitality: 11, food_drink: 10, general: 6 },
  },

  // Quadrant 3: Independence & Discovery (6..8)
  {
    id: 'sage',
    name: 'Sage',
    quadrant: 'independence',
    quadrantLabel: 'Independence & Discovery',
    quadrantColor: '#0071BC',
    motto: 'Clarity and truth build lasting trust',
    coreDesire: 'Seek verified truth and empower people with clear, actionable insight',
    brandPromise: 'Evidence-backed guidance that replaces guesswork with transparent understanding.',
    shadowTrap: 'Becoming overly academic, dry, or detached from human warmth.',
    voiceTraits: ['Insightful', 'Measured', 'Evidence-led'],
    visualCues: 'Editorial typography, clean diagrams and tabular data, cool cerulean & slate hierarchy',
    signatureWords: ['evidence', 'clarity', 'verified', 'insight', 'method', 'guide', 'measured'],
    avoidWords: ['magic pill', 'guaranteed viral', 'hype', 'secret hack'],
    referenceBrands: 'Patagonia (research), BBC, The Economist, Kinfolk',
    lexicon: [
      'truth', 'proof', 'evidence', 'guide', 'method', 'research', 'data',
      'learn', 'academy', 'verified', 'transparent', 'knowledge', 'clarity',
      'explain', 'origin', 'sourcing', 'measure', 'score', 'insight',
    ],
    categoryAffinity: { hospitality: 5, food_drink: 6, general: 15 },
  },
  {
    id: 'explorer',
    name: 'Explorer',
    quadrant: 'independence',
    quadrantLabel: 'Independence & Discovery',
    quadrantColor: '#0071BC',
    motto: 'Discover authentic places off the usual path',
    coreDesire: 'Experience freedom, local discovery, and genuine sense of place',
    brandPromise: 'Unscripted access to hidden local craft, trails, flavors, and stories.',
    shadowTrap: 'Looking disorganized or failing to reassure practical travelers.',
    voiceTraits: ['Curious', 'Grounded', 'Spirited'],
    visualCues: 'Environmental wide shots, natural landscape tones, map/wayfinding accents',
    signatureWords: ['discover', 'journey', 'local', 'trail', 'neighborhood', 'hidden', 'authentic'],
    avoidWords: ['rigid', 'corporate', 'standard issue', 'chain'],
    referenceBrands: 'Patagonia, Airbnb, REI, National Geographic',
    lexicon: [
      'travel', 'journey', 'explore', 'discover', 'ubud', 'bali', 'village',
      'neighborhood', 'local', 'walk', 'outdoor', 'nature', 'adventure', 'hidden',
      'destination', 'map', 'culture', 'wander', 'stay',
    ],
    categoryAffinity: { hospitality: 13, food_drink: 7, general: 7 },
  },
  {
    id: 'magician',
    name: 'Magician',
    quadrant: 'independence',
    quadrantLabel: 'Independence & Discovery',
    quadrantColor: '#0071BC',
    motto: 'Turn everyday moments into effortless transformation',
    coreDesire: 'Transform how people feel or work through seamless, unexpected elegance',
    brandPromise: 'Smart, intuitive experiences that make complex challenges feel effortless.',
    shadowTrap: 'Overpromising mystical "revolutionary" hype without tangible proof.',
    voiceTraits: ['Visionary', 'Seamless', 'Catalytic'],
    visualCues: 'High-contrast focal points, clean transitions, luminous accent highlights',
    signatureWords: ['transform', 'seamless', 'effortless', 'reimagine', 'elevate', 'catalyst'],
    avoidWords: ['clunky', 'manual', 'bureaucratic', 'mundane'],
    referenceBrands: 'Disney, Dyson, Stripe, Notion',
    lexicon: [
      'transform', 'seamless', 'effortless', 'modern', 'digital', 'smart',
      'automate', 'experience', 'vision', 'elevate', 'renew', 'ritual',
      'innovation', 'living', 'instant', 'system',
    ],
    categoryAffinity: { hospitality: 5, food_drink: 5, general: 11 },
  },

  // Quadrant 4: Boldness & Impact (9..11)
  {
    id: 'hero',
    name: 'Hero',
    quadrant: 'boldness',
    quadrantLabel: 'Boldness & Impact',
    quadrantColor: '#B97A00',
    motto: 'Earn every milestone through disciplined action',
    coreDesire: 'Prove worth through measurable mastery, courage, and perseverance',
    brandPromise: 'Clear, decisive momentum that helps customers overcome real obstacles.',
    shadowTrap: 'Sounding boastful, pushy, or overly intense for calm service contexts.',
    voiceTraits: ['Decisive', 'Encouraging', 'Results-driven'],
    visualCues: 'Strong typographic hierarchy, crisp contrast, action-oriented framing',
    signatureWords: ['earn', 'build', 'momentum', 'achieve', 'commit', 'strong', 'proven'],
    avoidWords: ['maybe', 'someday', 'passive', 'excuse'],
    referenceBrands: 'Nike, FedEx, Garmin, performance gyms',
    lexicon: [
      'action', 'mission', 'plan', 'goal', 'build', 'strong', 'deliver',
      'performance', 'results', 'achieve', 'commit', 'improve', 'track',
      'growth', 'lead', 'win', 'earn',
    ],
    categoryAffinity: { hospitality: 3, food_drink: 4, general: 12 },
  },
  {
    id: 'outlaw',
    name: 'Outlaw',
    quadrant: 'boldness',
    quadrantLabel: 'Boldness & Impact',
    quadrantColor: '#B97A00',
    motto: 'Challenge tired industry rules with radical honesty',
    coreDesire: 'Break stale conventions and replace them with something truer',
    brandPromise: 'Unfiltered independence that rejects inflated middlemen and hollow status games.',
    shadowTrap: 'Being contrarian for shock value without building something genuinely better.',
    voiceTraits: ['Candid', 'Unapologetic', 'Sharp'],
    visualCues: 'High-contrast ink/paper tension, bold asymmetrical crops, raw documentary photography',
    signatureWords: ['independent', 'direct', 'unfiltered', 'rethink', 'anti-hype', 'bold'],
    avoidWords: ['corporate', 'committee', 'conventional', 'safe'],
    referenceBrands: 'Harley-Davidson, Liquid Death, Patagonia activism, indie craft brewers',
    lexicon: [
      'independent', 'direct', 'rebel', 'bold', 'unconventional', 'no-middleman',
      'commission-free', 'break', 'challenge', 'anti', 'raw', 'street', 'wild',
      'different', 'honest',
    ],
    categoryAffinity: { hospitality: 4, food_drink: 8, general: 7 },
  },
  {
    id: 'jester',
    name: 'Jester',
    quadrant: 'boldness',
    quadrantLabel: 'Boldness & Impact',
    quadrantColor: '#B97A00',
    motto: 'Bring lightness, wit, and genuine joy to the room',
    coreDesire: 'Spark delight, laughter, and human warmth that lowers people’s guard',
    brandPromise: 'Playful, memorable moments that make everyday choices feel refreshing.',
    shadowTrap: 'Undercutting credibility or making jokes when customers need reliable answers.',
    voiceTraits: ['Playful', 'Witty', 'Disarming'],
    visualCues: 'Energetic accent pops, candid smiling moments, expressive display typography',
    signatureWords: ['spark', 'joy', 'playful', 'bright', 'cheer', 'refreshing', 'delight'],
    avoidWords: ['stiff', 'formal notice', 'pursuant', 'rigid'],
    referenceBrands: 'Mailchimp, Oatly, Ben & Jerry’s, vibrant neighborhood cafés',
    lexicon: [
      'fun', 'joy', 'smile', 'playful', 'lively', 'cheer', 'bright', 'laugh',
      'pop', 'fresh', 'weekend', 'treat', 'friendly', 'happy', 'vibrant', 'story',
    ],
    categoryAffinity: { hospitality: 6, food_drink: 11, general: 5 },
  },
];

export const ARCHETYPE_MAP: Record<BrandArchetypeId, BrandArchetypeDefinition> =
  BRAND_ARCHETYPES.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<BrandArchetypeId, BrandArchetypeDefinition>
  );

const GENERIC_HYPE_PHRASES = [
  'world-class',
  'world class',
  'synergy',
  'disruptive',
  'best-in-class',
  'best in class',
  'revolutionary',
  'game-changing',
  'game changing',
  'unmatched',
  'next-level',
  'next level',
  'industry-leading',
  'industry leading',
  'leverage',
  '10x',
];

const HEX_REGEX = /^#[0-9A-F]{6}$/i;

export function normalizeHex(raw: string): string | null {
  const trimmed = raw.trim().toUpperCase();
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (/^#[0-9A-F]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return HEX_REGEX.test(withHash) ? withHash : null;
}

export function parseHexList(raw: string): string[] {
  const parts = raw
    .split(/[\s,;]+/)
    .map((s) => normalizeHex(s))
    .filter((s): s is string => Boolean(s));
  return Array.from(new Set(parts)).slice(0, 6);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function hexDistance(a: string, b: string): number {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
}

export function computeContrastRatio(hexA: string, hexB: string): number {
  const relLum = (hex: string) => {
    const [r, g, b] = hexToRgb(hex).map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const l1 = relLum(hexA);
  const l2 = relLum(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 10) / 10;
}

export interface BrandHeartVisualTokens {
  primaryHex: string;
  secondaryHex: string;
  accentHex: string;
  allowedPalette: string[];
  fontsSummary: string;
  fontTokens: string[];
  toneSummary: string;
  promiseSummary: string;
  valuesSummary: string;
  tagline: string;
}

export function extractBrandHeartTokens(workspace: BrandWorkspace): BrandHeartVisualTokens {
  const primaryHex = normalizeHex(workspace.bookTools?.brandPrimaryHex ?? '') ?? '#1B1464';
  const secondaryHex = normalizeHex(workspace.bookTools?.brandSecondaryHex ?? '') ?? '#0071BC';
  const accentHex = normalizeHex(workspace.bookTools?.brandAccentHex ?? '') ?? '#FBB03B';

  // Extract any extra hex codes mentioned inside p2-05 (brand color codes recorded)
  const p205 = workspace.items['p2-05']?.answer ?? '';
  const extraHexes = (p205.match(/#[0-9a-fA-F]{6}\b/g) ?? [])
    .map((h) => normalizeHex(h))
    .filter((h): h is string => Boolean(h));

  // Include standard neutral ink & paper canvas tokens so clean neutral surfaces don't trigger false color errors
  const allowedPalette = Array.from(
    new Set([
      primaryHex,
      secondaryHex,
      accentHex,
      ...extraHexes,
      '#FFFFFF',
      '#FAFAFD',
      '#F5F5FA',
      '#17163F',
      '#26254A',
      '#111827',
    ])
  );

  const fontsSummary =
    workspace.items['p2-07']?.answer?.trim() ||
    'Plus Jakarta Sans (Display & UI) + DM Sans / clean humanist sans';

  // Extract explicit typeface names only when p2-07 names real font families (not narrative notes like "Two clean open-license font families chosen...")
  const NARRATIVE_FONT_WORDS = /\b(two|three|chosen|selected|saved|license|open-license|menus?|signs?|web|brand|folder|clean|document|documented|used|for)\b/i;
  const rawFontParts = fontsSummary
    .split(/[,/+&|]+|\band\b/i)
    .map((s) =>
      s
        .replace(/\([^)]*\)/g, '')
        .replace(/\b(display|body|headings?|ui|regular|bold|weights?|fonts?|families?|humanist|serif|sans-serif|monospace)\b/gi, '')
        .replace(/[.!?:;]+$/g, '')
        .trim()
    )
    .filter((s) => s.length >= 3 && s.split(/\s+/).length <= 4 && !NARRATIVE_FONT_WORDS.test(s));

  const fontTokens = Array.from(new Set(rawFontParts.map((s) => s.toLowerCase())));

  const toneSummary =
    workspace.items['p1-10']?.answer?.trim() ||
    'Warm, clear, unhurried, and grounded in lived truth.';
  const promiseSummary =
    workspace.items['p1-04']?.answer?.trim() ||
    workspace.tagline ||
    'Deliver an honest, dependable experience guests remember.';
  const valuesSummary =
    workspace.items['p1-03']?.answer?.trim() ||
    'Warmth, craft integrity, honest transparency.';

  return {
    primaryHex,
    secondaryHex,
    accentHex,
    allowedPalette,
    fontsSummary,
    fontTokens,
    toneSummary,
    promiseSummary,
    valuesSummary,
    tagline: workspace.tagline || workspace.items['p1-11']?.answer?.trim() || '',
  };
}

/**
 * Deterministically maps a Brand Heart workspace across Jung's 12 Brand Archetypes.
 * Reads Story, Visual Identity, Product, Team, tagline, and optional extra positioning notes.
 */
export function analyzeBrandArchetypes(
  workspace: BrandWorkspace,
  options?: {
    positioningNotes?: string;
    overridePrimaryId?: BrandArchetypeId;
    overrideSecondaryId?: BrandArchetypeId;
    blendRatio?: '60/40' | '70/30' | '80/20';
    nowIso?: string;
  }
): BrandArchetypeProfile {
  const nowIso = options?.nowIso ?? new Date().toISOString();
  const positioningNotes = (options?.positioningNotes ?? '').trim().slice(0, 500);

  const storyKeys = [
    'p1-01', 'p1-02', 'p1-03', 'p1-04', 'p1-05', 'p1-07', 'p1-09', 'p1-10', 'p1-11',
    'p2-09', 'p2-12', 'p3-02', 'p3-04', 'p7-02',
  ];

  const textParts: string[] = [
    workspace.name,
    workspace.tagline,
    positioningNotes,
    ...storyKeys
      .map((k) => workspace.items[k]?.answer ?? '')
      .filter((s) => s.trim().length > 0),
    ...(workspace.knownFor ?? []).map((k) => `${k.title} ${k.promiseLine}`),
  ];

  const corpus = textParts.join(' ').toLowerCase();
  const rawResults = BRAND_ARCHETYPES.map((arch) => {
    const matchedSignals: string[] = [];
    let rawPoints = 22 + (arch.categoryAffinity[workspace.brandType] ?? 6);

    for (const kw of arch.lexicon) {
      if (corpus.includes(kw)) {
        rawPoints += 6.5;
        if (matchedSignals.length < 5) {
          matchedSignals.push(kw);
        }
      }
    }

    // Small deterministic tie-breaker from name hash so ties are stable across renders
    const nameHash = (workspace.name.charCodeAt(0) || 65) + arch.id.charCodeAt(0);
    rawPoints += (nameHash % 5) * 0.4;

    return {
      id: arch.id,
      name: arch.name,
      quadrant: arch.quadrant,
      rawPoints,
      matchedSignals,
    };
  });

  const maxRaw = Math.max(...rawResults.map((r) => r.rawPoints), 40);
  const scores: BrandArchetypeScore[] = rawResults.map((r) => {
    const normalized = Math.max(
      24,
      Math.min(96, Math.round((r.rawPoints / maxRaw) * 92))
    );
    return {
      id: r.id,
      name: r.name,
      quadrant: r.quadrant,
      score: normalized,
      matchedSignals: r.matchedSignals,
    };
  });

  const sorted = [...scores].sort((a, b) => b.score - a.score);
  const detectedPrimary = sorted[0].id;
  const detectedSecondary = sorted[1].id;

  const isCustomOverride = Boolean(options?.overridePrimaryId || options?.overrideSecondaryId);
  const primaryId = options?.overridePrimaryId ?? detectedPrimary;
  let secondaryId = options?.overrideSecondaryId ?? detectedSecondary;
  if (secondaryId === primaryId) {
    secondaryId = sorted.find((s) => s.id !== primaryId)?.id ?? 'creator';
  }

  const primaryScore = scores.find((s) => s.id === primaryId)?.score ?? 85;
  const secondaryScore = scores.find((s) => s.id === secondaryId)?.score ?? 70;
  const gap = primaryScore - secondaryScore;
  const inferredBlend: '60/40' | '70/30' | '80/20' =
    gap >= 16 ? '80/20' : gap >= 7 ? '70/30' : '60/40';
  const blendRatio = options?.blendRatio ?? inferredBlend;

  const primaryDef = ARCHETYPE_MAP[primaryId];
  const secondaryDef = ARCHETYPE_MAP[secondaryId];
  const primaryMatch = scores.find((s) => s.id === primaryId)?.matchedSignals ?? [];
  const secondaryMatch = scores.find((s) => s.id === secondaryId)?.matchedSignals ?? [];

  const evidenceSummary: string[] = [
    `Primary ${primaryDef.name} (${primaryDef.quadrantLabel}): ${
      primaryMatch.length > 0
        ? `grounded in Brand Heart signals (${primaryMatch.join(', ')}).`
        : `aligned with ${workspace.brandType.replace('_', ' ')} category expectations and core brand promise.`
    }`,
    `Secondary ${secondaryDef.name} (${secondaryDef.quadrantLabel}): ${
      secondaryMatch.length > 0
        ? `reinforced by recurring Brand Heart cues (${secondaryMatch.join(', ')}).`
        : `adds balancing differentiation alongside ${primaryDef.name}.`
    }`,
    `Voice synthesis (${blendRatio}): lead with ${primaryDef.voiceTraits[0].toLowerCase()} clarity while seasoning copy with ${secondaryDef.voiceTraits[0].toLowerCase()} character.`,
  ];

  return {
    primaryId,
    secondaryId,
    blendRatio,
    isCustomOverride,
    positioningNotes,
    scores,
    evidenceSummary,
    analyzedAt: nowIso,
  };
}

export function auditSingleTouchpoint(params: {
  id: string;
  name: string;
  channel: TouchpointChannel;
  locationLabel: string;
  copySample: string;
  colorsUsedHex: string[];
  fontsUsed: string;
  workspace: BrandWorkspace;
  archetypeProfile: BrandArchetypeProfile;
  sentToPlanStepId?: string;
  nowIso?: string;
}): TouchpointAuditEntry {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const tokens = extractBrandHeartTokens(params.workspace);
  const primaryArch = ARCHETYPE_MAP[params.archetypeProfile.primaryId];
  const secondaryArch = ARCHETYPE_MAP[params.archetypeProfile.secondaryId];

  const issues: TouchpointAuditIssue[] = [];
  const copyLower = params.copySample.toLowerCase();
  const words = params.copySample.trim().split(/\s+/).filter(Boolean);

  // --- 1. VERBAL CONSISTENCY AUDIT (0..100) ---
  let verbalScore = 76;

  // Check generic hype clichés
  const foundHype = GENERIC_HYPE_PHRASES.filter((phrase) => copyLower.includes(phrase));
  if (foundHype.length > 0) {
    verbalScore -= Math.min(34, foundHype.length * 14);
    issues.push({
      id: `iss-hype-${params.id}`,
      kind: 'verbal',
      severity: 'high',
      message: `Generic hype language detected (${foundHype.slice(0, 3).join(', ')}) — conflicts with Brand Heart truth standard.`,
      fix: `Replace empty superlatives with a specific lived detail from ${params.workspace.name}'s Brand Heart (${primaryArch.signatureWords.slice(0, 3).join(', ')}).`,
    });
  }

  // Check archetype avoid-words (shadow traps)
  const avoidHits = [...primaryArch.avoidWords, ...secondaryArch.avoidWords]
    .filter((w) => copyLower.includes(w.toLowerCase()));
  if (avoidHits.length > 0) {
    verbalScore -= Math.min(22, avoidHits.length * 11);
    issues.push({
      id: `iss-avoid-${params.id}`,
      kind: 'verbal',
      severity: 'high',
      message: `Off-archetype wording (${Array.from(new Set(avoidHits)).slice(0, 3).join(', ')}) breaks the ${primaryArch.name} + ${secondaryArch.name} tone.`,
      fix: `Swap into ${primaryArch.voiceTraits.join(' / ').toLowerCase()} phrasing aligned to your Brand Heart voice.`,
    });
  }

  // Check positive echo of Primary/Secondary archetype lexicon or brand name/tagline keywords
  const positivePool = [
    ...primaryArch.lexicon,
    ...primaryArch.signatureWords,
    ...secondaryArch.signatureWords,
    ...params.workspace.name.toLowerCase().split(/\s+/).filter((w) => w.length >= 3),
    ...tokens.promiseSummary.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4).slice(0, 8),
  ];
  const matchedPositive = Array.from(new Set(positivePool.filter((w) => copyLower.includes(w))));
  if (matchedPositive.length >= 3) {
    verbalScore += 18;
  } else if (matchedPositive.length >= 1) {
    verbalScore += 9;
  } else {
    verbalScore -= 12;
    issues.push({
      id: `iss-voice-gap-${params.id}`,
      kind: 'verbal',
      severity: 'medium',
      message: `Copy lacks recognizable ${primaryArch.name} cues or core Brand Heart promise words.`,
      fix: `Weave in 1–2 grounded ${primaryArch.name} cues (${primaryArch.signatureWords.slice(0, 4).join(', ')}) and anchor to "${tokens.tagline || params.workspace.name}".`,
    });
  }

  // Check ALL-CAPS shouting or excessive exclamation marks
  const exclamations = (params.copySample.match(/!/g) ?? []).length;
  if (exclamations >= 3) {
    verbalScore -= 10;
    issues.push({
      id: `iss-exclaim-${params.id}`,
      kind: 'verbal',
      severity: 'medium',
      message: `Excessive exclamation marks (${exclamations}) undercut composed brand credibility.`,
      fix: 'Limit to at most one exclamation mark and let concrete details carry the warmth.',
    });
  }

  if (words.length < 5) {
    verbalScore -= 14;
    issues.push({
      id: `iss-short-${params.id}`,
      kind: 'verbal',
      severity: 'medium',
      message: 'Touchpoint copy sample is too brief to reinforce brand positioning.',
      fix: 'Add a clear one-line promise or concrete guest outcome.',
    });
  }

  verbalScore = Math.max(15, Math.min(100, Math.round(verbalScore)));

  // --- 2. VISUAL TOKEN COMPLIANCE AUDIT (0..100) ---
  let visualScore = 88;
  const normalizedUsedHex = params.colorsUsedHex
    .map((h) => normalizeHex(h))
    .filter((h): h is string => Boolean(h));

  if (normalizedUsedHex.length === 0) {
    visualScore -= 18;
    issues.push({
      id: `iss-no-hex-${params.id}`,
      kind: 'visual',
      severity: 'medium',
      message: 'No visual hex color tokens recorded for this touchpoint.',
      fix: `Apply Brand Heart primary (${tokens.primaryHex}), secondary (${tokens.secondaryHex}), or accent (${tokens.accentHex}).`,
    });
  } else {
    const offBrandHexes: string[] = [];
    for (const hex of normalizedUsedHex) {
      const minDist = Math.min(...tokens.allowedPalette.map((p) => hexDistance(hex, p)));
      if (minDist > 52) {
        offBrandHexes.push(hex);
      }
    }
    if (offBrandHexes.length > 0) {
      visualScore -= Math.min(48, offBrandHexes.length * 24);
      issues.push({
        id: `iss-hex-drift-${params.id}`,
        kind: 'visual',
        severity: 'high',
        message: `Off-palette color${offBrandHexes.length > 1 ? 's' : ''} detected (${offBrandHexes.join(', ')}) outside Brand Heart tokens.`,
        fix: `Replace with approved Brand Heart hex codes: ${tokens.primaryHex}, ${tokens.secondaryHex}, or ${tokens.accentHex}.`,
      });
    } else {
      visualScore += 8;
    }
  }

  const UNAPPROVED_NOVELTY_FONTS = [
    'comic sans',
    'papyrus',
    'impact',
    'curlz',
    'jokerman',
    'chiller',
    'brush script',
  ];

  // Check typography match against Brand Heart p2-07
  const fontsHint =
    tokens.fontsSummary.length > 84
      ? `${tokens.fontsSummary.slice(0, 81).replace(/\s+\S*$/, '')}…`
      : tokens.fontsSummary;
  const fontsLower = params.fontsUsed.trim().toLowerCase();
  if (!fontsLower) {
    visualScore -= 10;
    issues.push({
      id: `iss-font-missing-${params.id}`,
      kind: 'visual',
      severity: 'medium',
      message: 'Typography not specified for this touchpoint.',
      fix: `Confirm fonts match Brand Heart typography (${fontsHint}).`,
    });
  } else if (UNAPPROVED_NOVELTY_FONTS.some((nf) => fontsLower.includes(nf))) {
    visualScore -= 22;
    issues.push({
      id: `iss-font-novelty-${params.id}`,
      kind: 'visual',
      severity: 'high',
      message: `Novelty font "${params.fontsUsed.trim()}" breaks Brand Heart typography standards.`,
      fix: `Replace with approved Brand Heart typefaces (${fontsHint}).`,
    });
  } else if (
    tokens.fontTokens.length > 0 &&
    !tokens.fontTokens.some((ft) => fontsLower.includes(ft))
  ) {
    visualScore -= 16;
    issues.push({
      id: `iss-font-drift-${params.id}`,
      kind: 'visual',
      severity: 'medium',
      message: `Font "${params.fontsUsed.trim()}" drifts from Brand Heart typography (${fontsHint}).`,
      fix: `Standardize this ${params.channel} touchpoint onto your documented Brand Heart typefaces.`,
    });
  }

  visualScore = Math.max(15, Math.min(100, Math.round(visualScore)));

  const overallScore = Math.round(verbalScore * 0.55 + visualScore * 0.45);
  const status: TouchpointConsistencyStatus =
    overallScore >= 78 && issues.filter((i) => i.severity === 'high').length === 0
      ? 'aligned'
      : overallScore >= 55
        ? 'drift'
        : 'off_brand';

  return {
    id: params.id,
    name: params.name.trim(),
    channel: params.channel,
    locationLabel: params.locationLabel.trim() || (params.channel === 'digital' ? 'Digital Channel' : 'Physical Touchpoint'),
    copySample: params.copySample.trim(),
    colorsUsedHex: normalizedUsedHex,
    fontsUsed: params.fontsUsed.trim(),
    verbalScore,
    visualScore,
    overallScore,
    status,
    issues,
    sentToPlanStepId: params.sentToPlanStepId,
    auditedAt: nowIso,
  };
}

export function createDefaultTouchpointSamples(
  workspace: BrandWorkspace,
  profile: BrandArchetypeProfile,
  nowIso: string = new Date().toISOString()
): TouchpointAuditEntry[] {
  const tokens = extractBrandHeartTokens(workspace);
  const primaryFont =
    tokens.fontTokens.length > 0
      ? tokens.fontsSummary.split(/[,/+]+/)[0].replace(/\([^)]*\)/g, '').trim()
      : 'Plus Jakarta Sans';

  const seeds: Array<{
    id: string;
    name: string;
    channel: TouchpointChannel;
    locationLabel: string;
    copySample: string;
    colorsUsedHex: string[];
    fontsUsed: string;
  }> = [
    {
      id: 'tp-web-hero',
      name: 'Website Homepage Hero',
      channel: 'digital',
      locationLabel: workspace.websiteUrl || 'Official Website',
      copySample: `${workspace.name} — ${tokens.tagline || tokens.promiseSummary} Book direct for personal care and honest craft.`,
      colorsUsedHex: [tokens.primaryHex, tokens.accentHex, '#FFFFFF'],
      fontsUsed: primaryFont,
    },
    {
      id: 'tp-social-bio',
      name: 'Instagram & Social Bio',
      channel: 'digital',
      locationLabel: 'Social Profiles',
      copySample: `${workspace.name}: ${tokens.promiseSummary.slice(0, 120)}`,
      colorsUsedHex: [tokens.primaryHex, tokens.secondaryHex],
      fontsUsed: primaryFont,
    },
    {
      id: 'tp-physical-arrival',
      name: 'Arrival Signage & Welcome Card',
      channel: 'physical',
      locationLabel: 'Entrance & Reception Desk',
      copySample: `Welcome home to ${workspace.name}. Settle in, enjoy warm local tea, and ask our family hosts for neighborhood trails anytime.`,
      colorsUsedHex: [tokens.primaryHex, '#FAFAFD'],
      fontsUsed: primaryFont,
    },
    {
      id: 'tp-booking-promo',
      name: 'Seasonal Promo Flyer / Listing Copy',
      channel: 'physical',
      locationLabel: 'Partner Brochure & OTA Listing',
      copySample: `Experience world-class unmatched stays at ${workspace.name}!!! Best-in-class luxury deals right now!!!`,
      colorsUsedHex: ['#E11D48', '#14B8A6'],
      fontsUsed: 'Times New Roman',
    },
  ];

  return seeds.map((s) =>
    auditSingleTouchpoint({
      ...s,
      workspace,
      archetypeProfile: profile,
      nowIso,
    })
  );
}

export function createDefaultRoadmap(
  workspace: BrandWorkspace,
  profile: BrandArchetypeProfile
): GuidelinesRoadmapItem[] {
  const primary = ARCHETYPE_MAP[profile.primaryId];
  const secondary = ARCHETYPE_MAP[profile.secondaryId];

  return [
    {
      id: 'rm-1',
      phase: 'phase_1_30d',
      title: `Lock ${primary.name} + ${secondary.name} (${profile.blendRatio}) Brand Voice Charter`,
      ownerRole: 'Owner',
      pillarId: 'core_story',
      deliverable: 'Signed one-page Brand Heart verbal identity & We Say / We Never Say sheet',
      done: Boolean(workspace.items['p1-10']?.answer?.trim()),
    },
    {
      id: 'rm-2',
      phase: 'phase_1_30d',
      title: 'Audit & Fix Top Off-Brand Digital Bios and Listing Headlines',
      ownerRole: 'Helper',
      pillarId: 'brand_activation',
      deliverable: 'Updated homepage hero, Google Maps description, and social bio copy',
      done: false,
    },
    {
      id: 'rm-3',
      phase: 'phase_1_30d',
      title: 'Standardize Hex Color Tokens & Licensed Typography Pack',
      ownerRole: 'Designer',
      pillarId: 'visual_identity',
      deliverable: 'Shared folder with master vector logo, hex swatches, and font files',
      done: Boolean(workspace.items['p2-05']?.factTag === 'verified'),
    },
    {
      id: 'rm-4',
      phase: 'phase_2_60d',
      title: 'Align Physical Touchpoints (Signage, Menus, Welcome Cards)',
      ownerRole: 'Designer',
      pillarId: 'product_experience',
      deliverable: 'Print-ready physical touchpoint templates passing visual token check',
      done: false,
    },
    {
      id: 'rm-5',
      phase: 'phase_2_60d',
      title: 'Run 20-Minute Team Voice & Promise Huddle',
      ownerRole: 'Team',
      pillarId: 'team_branding',
      deliverable: 'Frontline team briefed on the primary archetype promise & shadow traps',
      done: false,
    },
    {
      id: 'rm-6',
      phase: 'phase_2_60d',
      title: 'Embed Brand Guidelines Check into All External Briefs',
      ownerRole: 'Owner',
      pillarId: 'visual_identity',
      deliverable: 'Every Get It Done & Talent Market brief references Brand Book tokens',
      done: false,
    },
    {
      id: 'rm-7',
      phase: 'phase_3_90d',
      title: 'Quarterly Touchpoint Consistency Re-Audit (Digital + Physical)',
      ownerRole: 'Helper',
      pillarId: 'security_trust',
      deliverable: 'All active touchpoints scoring >= 80/100 with zero high-severity drift',
      done: false,
    },
    {
      id: 'rm-8',
      phase: 'phase_3_90d',
      title: 'Publish Updated Living Brand Book & Onboard New Collaborators',
      ownerRole: 'Owner',
      pillarId: 'team_branding',
      deliverable: 'Exported Living Guidelines HTML/MD archived in Brand Heart Evidence Vault',
      done: false,
    },
  ];
}

export function createDefaultBrandAnalyzerState(
  workspace: BrandWorkspace,
  nowIso: string = new Date().toISOString()
): BrandAnalyzerState {
  const archetypeProfile = analyzeBrandArchetypes(workspace, { nowIso });
  const touchpoints = createDefaultTouchpointSamples(workspace, archetypeProfile, nowIso);
  const roadmap = createDefaultRoadmap(workspace, archetypeProfile);
  return {
    archetypeProfile,
    touchpoints,
    roadmap,
    guidelinesVersion: 1,
    updatedAt: nowIso,
  };
}

export function getWorkspaceBrandAnalyzer(workspace: BrandWorkspace): BrandAnalyzerState {
  if (
    workspace.brandAnalyzer &&
    workspace.brandAnalyzer.archetypeProfile &&
    Array.isArray(workspace.brandAnalyzer.touchpoints) &&
    Array.isArray(workspace.brandAnalyzer.roadmap)
  ) {
    return workspace.brandAnalyzer;
  }
  return createDefaultBrandAnalyzerState(workspace);
}

export function reauditAllTouchpoints(
  workspace: BrandWorkspace,
  state: BrandAnalyzerState,
  nowIso: string = new Date().toISOString()
): BrandAnalyzerState {
  const updatedTouchpoints = state.touchpoints.map((tp) =>
    auditSingleTouchpoint({
      id: tp.id,
      name: tp.name,
      channel: tp.channel,
      locationLabel: tp.locationLabel,
      copySample: tp.copySample,
      colorsUsedHex: tp.colorsUsedHex,
      fontsUsed: tp.fontsUsed,
      workspace,
      archetypeProfile: state.archetypeProfile,
      sentToPlanStepId: tp.sentToPlanStepId,
      nowIso,
    })
  );
  return {
    ...state,
    touchpoints: updatedTouchpoints,
    updatedAt: nowIso,
  };
}

export function computeAnalyzerSummaryMetrics(state: BrandAnalyzerState) {
  const totalTp = state.touchpoints.length;
  const avgConsistency =
    totalTp > 0
      ? Math.round(
          state.touchpoints.reduce((sum, t) => sum + t.overallScore, 0) / totalTp
        )
      : 0;
  const alignedCount = state.touchpoints.filter((t) => t.status === 'aligned').length;
  const driftCount = state.touchpoints.filter((t) => t.status === 'drift').length;
  const offBrandCount = state.touchpoints.filter((t) => t.status === 'off_brand').length;
  const roadmapDone = state.roadmap.filter((r) => r.done).length;
  const roadmapTotal = state.roadmap.length;

  return {
    avgConsistency,
    alignedCount,
    driftCount,
    offBrandCount,
    totalTp,
    roadmapDone,
    roadmapTotal,
  };
}

export const ROADMAP_PHASE_META: Record<
  RoadmapPhaseId,
  { id: RoadmapPhaseId; label: string; window: string; focus: string }
> = {
  phase_1_30d: {
    id: 'phase_1_30d',
    label: 'Phase 1 · Foundation & Quick Wins',
    window: 'Days 1–30',
    focus: 'Lock archetype voice charter, fix public bio drift, and centralize visual tokens.',
  },
  phase_2_60d: {
    id: 'phase_2_60d',
    label: 'Phase 2 · Digital & Physical Rollout',
    window: 'Days 31–60',
    focus: 'Update physical collateral, align staff rituals, and embed tokens in briefs.',
  },
  phase_3_90d: {
    id: 'phase_3_90d',
    label: 'Phase 3 · Governance & Quarterly Cadence',
    window: 'Days 61–90',
    focus: 'Run quarterly consistency audits and maintain your living Brand Heart book.',
  },
};

export function buildLivingGuidelinesMarkdown(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  state: BrandAnalyzerState
): string {
  const tokens = extractBrandHeartTokens(workspace);
  const primary = ARCHETYPE_MAP[state.archetypeProfile.primaryId];
  const secondary = ARCHETYPE_MAP[state.archetypeProfile.secondaryId];
  const metrics = computeAnalyzerSummaryMetrics(state);
  const namingGuide = workspace.namingSuite?.namingGuide;

  const lines: string[] = [
    `# ${workspace.name} — Living Brand Guidelines & 90-Day Roadmap`,
    `> Grounded in Brand Heart v${workspace.heartVersion} · Guidelines v${state.guidelinesVersion} · IBE Score ${score.ibeScore.toFixed(1)}/100 · Truth Index ${score.truthIndex.toFixed(1)}%`,
    '',
    '## 1. Brand Essence & Jung Archetype System',
    `- **Brand Name:** ${workspace.name}`,
    `- **Tagline:** ${tokens.tagline || 'Not recorded yet'}`,
    `- **Brand Promise:** ${tokens.promiseSummary}`,
    `- **Lived Values:** ${tokens.valuesSummary}`,
    `- **Archetype Blend (${state.archetypeProfile.blendRatio}):** **${primary.name}** (Primary · ${primary.quadrantLabel}) + **${secondary.name}** (Secondary · ${secondary.quadrantLabel})`,
    `- **Core Desire:** ${primary.coreDesire}`,
    `- **Shadow Trap to Guard Against:** ${primary.shadowTrap}`,
    '',
    '### Brand Heart Archetype Evidence',
    ...state.archetypeProfile.evidenceSummary.map((e) => `- ${e}`),
    '',
    '## 2. Verbal Identity & Voice Matrix',
    `- **Documented Brand Heart Tone:** ${tokens.toneSummary}`,
    `- **Primary Voice Traits:** ${primary.voiceTraits.join(' · ')}`,
    `- **Secondary Voice Seasoning:** ${secondary.voiceTraits.join(' · ')}`,
    `- **We Say (Signature Cues):** ${Array.from(new Set([...primary.signatureWords, ...secondary.signatureWords.slice(0, 3)])).join(', ')}`,
    `- **We Never Say (Off-Brand & Shadow Words):** ${Array.from(new Set([...primary.avoidWords, ...secondary.avoidWords.slice(0, 3)])).join(', ')}`,
    '',
    '## 3. Visual Token System',
    `- **Primary Color:** \`${tokens.primaryHex}\` (Contrast on white: ${computeContrastRatio(tokens.primaryHex, '#FFFFFF')}:1)`,
    `- **Secondary Color:** \`${tokens.secondaryHex}\` (Contrast on white: ${computeContrastRatio(tokens.secondaryHex, '#FFFFFF')}:1)`,
    `- **Accent Color:** \`${tokens.accentHex}\` (Contrast on ink \`#17163F\`: ${computeContrastRatio(tokens.accentHex, '#17163F')}:1)`,
    `- **Typography System:** ${tokens.fontsSummary}`,
    `- **Visual Direction Cues:** ${primary.visualCues}`,
  ];

  if (namingGuide) {
    lines.push(
      '',
      '## 4. Brand Naming System Sync',
      `- **Architecture Model:** ${namingGuide.architectureModel.replace(/_/g, ' ')}`,
      ...namingGuide.principles.slice(0, 4).map((p) => `- Principle: ${p}`)
    );
  }

  lines.push(
    '',
    `## ${namingGuide ? '5' : '4'}. Touchpoint Consistency Audit (${metrics.avgConsistency}/100 avg · ${metrics.alignedCount}/${metrics.totalTp} aligned)`,
    ...state.touchpoints.map((tp) => {
      const issueSummary =
        tp.issues.length > 0
          ? ` — Issues: ${tp.issues.map((i) => i.message).join(' | ')}`
          : ' — Clean match against Brand Heart tokens.';
      return `- **${tp.name}** (${tp.channel}, ${tp.locationLabel}): **${tp.overallScore}/100** (Verbal ${tp.verbalScore}, Visual ${tp.visualScore}, ${tp.status.replace('_', ' ')})${issueSummary}`;
    }),
    '',
    `## ${namingGuide ? '6' : '5'}. 90-Day Brand Implementation Roadmap (${metrics.roadmapDone}/${metrics.roadmapTotal} complete)`
  );

  (['phase_1_30d', 'phase_2_60d', 'phase_3_90d'] as RoadmapPhaseId[]).forEach((phaseId) => {
    const meta = ROADMAP_PHASE_META[phaseId];
    lines.push('', `### ${meta.label} (${meta.window})`, `_${meta.focus}_`);
    state.roadmap
      .filter((item) => item.phase === phaseId)
      .forEach((item) => {
        lines.push(
          `- [${item.done ? 'x' : ' '}] **${item.title}** (${item.ownerRole}) — Deliverable: ${item.deliverable}`
        );
      });
  });

  lines.push('', `---`, `Generated by BrandJoist Living Guidelines · ${state.updatedAt.slice(0, 10)}`);
  return lines.join('\n');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildLivingGuidelinesHtml(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  state: BrandAnalyzerState
): string {
  const tokens = extractBrandHeartTokens(workspace);
  const primary = ARCHETYPE_MAP[state.archetypeProfile.primaryId];
  const secondary = ARCHETYPE_MAP[state.archetypeProfile.secondaryId];
  const metrics = computeAnalyzerSummaryMetrics(state);

  const touchpointRows = state.touchpoints
    .map(
      (tp) => `
      <tr>
        <td><strong>${escapeHtml(tp.name)}</strong><br/><span class="muted">${escapeHtml(tp.channel)} · ${escapeHtml(tp.locationLabel)}</span></td>
        <td class="mono">${tp.verbalScore}/100</td>
        <td class="mono">${tp.visualScore}/100</td>
        <td class="mono"><strong>${tp.overallScore}/100</strong> (${escapeHtml(tp.status.replace('_', ' '))})</td>
        <td>${tp.issues.length > 0 ? escapeHtml(tp.issues[0].fix) : 'Aligned with Brand Heart tokens'}</td>
      </tr>`
    )
    .join('\n');

  const roadmapSections = (['phase_1_30d', 'phase_2_60d', 'phase_3_90d'] as RoadmapPhaseId[])
    .map((phaseId) => {
      const meta = ROADMAP_PHASE_META[phaseId];
      const items = state.roadmap
        .filter((r) => r.phase === phaseId)
        .map(
          (r) =>
            `<li><strong>${r.done ? '[Done]' : '[Open]'} ${escapeHtml(r.title)}</strong> (${escapeHtml(r.ownerRole)}) — ${escapeHtml(r.deliverable)}</li>`
        )
        .join('\n');
      return `<div class="phase"><h4>${escapeHtml(meta.label)} · ${escapeHtml(meta.window)}</h4><p class="muted">${escapeHtml(meta.focus)}</p><ul>${items}</ul></div>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(workspace.name)} — Living Brand Guidelines</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #17163F; background: #FAFAFD; margin: 0; padding: 32px; line-height: 1.55; }
    .sheet { max-width: 920px; margin: 0 auto; background: #fff; border: 1px solid #D9D9E7; border-radius: 12px; padding: 40px; }
    .header { border-bottom: 2px solid ${escapeHtml(tokens.primaryHex)}; padding-bottom: 20px; margin-bottom: 28px; }
    .kicker { font-size: 12px; font-weight: 700; color: ${escapeHtml(tokens.secondaryHex)}; margin: 0 0 6px; }
    h1 { margin: 0 0 6px; font-size: 28px; color: #17163F; }
    h2 { margin: 28px 0 10px; font-size: 18px; color: ${escapeHtml(tokens.primaryHex)}; border-bottom: 1px solid #ECECF5; padding-bottom: 6px; }
    h4 { margin: 14px 0 4px; font-size: 14px; color: #17163F; }
    .muted { color: #55547A; font-size: 13px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .swatches { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 14px 0; }
    .swatch { border: 1px solid #D9D9E7; border-radius: 8px; overflow: hidden; }
    .swatch-bar { height: 54px; }
    .swatch-meta { padding: 10px; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 13px; }
    th, td { text-align: left; padding: 10px; border-bottom: 1px solid #ECECF5; vertical-align: top; }
    th { background: #FAFAFD; color: #55547A; font-size: 12px; }
    ul { margin: 6px 0 0 18px; padding: 0; font-size: 13px; }
    li { margin-bottom: 6px; }
    .phase { margin-bottom: 14px; }
    @media print { body { background: #fff; padding: 0; } .sheet { border: none; padding: 12px; } }
  </style>
</head>
<body>
  <article class="sheet">
    <header class="header">
      <p class="kicker">Living Brand Guidelines · Brand Heart v${workspace.heartVersion} · Guidelines v${state.guidelinesVersion}</p>
      <h1>${escapeHtml(workspace.name)}</h1>
      <p class="muted">${escapeHtml(tokens.tagline || tokens.promiseSummary)} · IBE Score ${score.ibeScore.toFixed(1)}/100 · Truth Index ${score.truthIndex.toFixed(1)}%</p>
    </header>

    <h2>01. Jung Brand Archetype System (${escapeHtml(state.archetypeProfile.blendRatio)})</h2>
    <p><strong>Primary Archetype:</strong> ${escapeHtml(primary.name)} (${escapeHtml(primary.quadrantLabel)}) — ${escapeHtml(primary.brandPromise)}</p>
    <p><strong>Secondary Archetype:</strong> ${escapeHtml(secondary.name)} (${escapeHtml(secondary.quadrantLabel)}) — ${escapeHtml(secondary.brandPromise)}</p>
    <p class="muted"><strong>Shadow Trap Guardrail:</strong> ${escapeHtml(primary.shadowTrap)}</p>

    <h2>02. Visual Token System</h2>
    <div class="swatches">
      <div class="swatch">
        <div class="swatch-bar" style="background:${escapeHtml(tokens.primaryHex)}"></div>
        <div class="swatch-meta"><strong>Primary</strong><br/><span class="mono">${escapeHtml(tokens.primaryHex)}</span> · ${computeContrastRatio(tokens.primaryHex, '#FFFFFF')}:1 on white</div>
      </div>
      <div class="swatch">
        <div class="swatch-bar" style="background:${escapeHtml(tokens.secondaryHex)}"></div>
        <div class="swatch-meta"><strong>Secondary</strong><br/><span class="mono">${escapeHtml(tokens.secondaryHex)}</span> · ${computeContrastRatio(tokens.secondaryHex, '#FFFFFF')}:1 on white</div>
      </div>
      <div class="swatch">
        <div class="swatch-bar" style="background:${escapeHtml(tokens.accentHex)}"></div>
        <div class="swatch-meta"><strong>Accent</strong><br/><span class="mono">${escapeHtml(tokens.accentHex)}</span> · ${computeContrastRatio(tokens.accentHex, '#17163F')}:1 on ink</div>
      </div>
    </div>
    <p><strong>Typography:</strong> ${escapeHtml(tokens.fontsSummary)}</p>
    <p><strong>Visual Direction:</strong> ${escapeHtml(primary.visualCues)}</p>

    <h2>03. Verbal Identity &amp; Voice Rules</h2>
    <p><strong>Tone of Voice:</strong> ${escapeHtml(tokens.toneSummary)}</p>
    <p><strong>We Say:</strong> ${escapeHtml(Array.from(new Set([...primary.signatureWords, ...secondary.signatureWords.slice(0, 3)])).join(', '))}</p>
    <p><strong>We Never Say:</strong> ${escapeHtml(Array.from(new Set([...primary.avoidWords, ...secondary.avoidWords.slice(0, 3)])).join(', '))}</p>

    <h2>04. Touchpoint Consistency Audit (${metrics.avgConsistency}/100 avg)</h2>
    <table>
      <thead>
        <tr><th>Touchpoint</th><th>Verbal</th><th>Visual</th><th>Score</th><th>Next Action</th></tr>
      </thead>
      <tbody>${touchpointRows}</tbody>
    </table>

    <h2>05. 90-Day Implementation Roadmap (${metrics.roadmapDone}/${metrics.roadmapTotal} done)</h2>
    ${roadmapSections}
  </article>
</body>
</html>`;
}
