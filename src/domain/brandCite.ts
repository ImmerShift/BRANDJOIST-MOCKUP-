import { createStarterAiVisibilityChecks } from './aiVisibility.ts';
import type {
  BrandCiteAlignment,
  BrandCiteMention,
  BrandCiteSentiment,
  BrandCiteSnapshot,
  BrandCiteSourceType,
  BrandCiteState,
  BrandWorkspace,
  PillarId,
} from './types.ts';

export interface BrandCiteAnalytics {
  totalBrandMentions: number;
  totalRivalMentions: number;
  positiveCount: number;
  neutralCount: number;
  negativeCount: number;
  netSentimentScore: number; // -100..100
  shareOfVoicePct: number; // 0..100
  unlinkedCount: number;
  mismatchCount: number;
  proofSavedCount: number;
  negativeClusterWarning: boolean;
  negativeClusterMessage: string;
  shareByEntity: Array<{
    name: string;
    kind: 'brand' | 'rival';
    count: number;
    sharePct: number;
  }>;
  sourceBreakdown: Array<{
    sourceType: BrandCiteSourceType;
    label: string;
    count: number;
    sharePct: number;
  }>;
}

export interface BrandCiteFilterOptions {
  sentiment: 'all' | BrandCiteSentiment;
  sourceType: 'all' | BrandCiteSourceType;
  alignment: 'all' | BrandCiteAlignment | 'unlinked';
  entity: 'all' | 'brand' | 'rival';
  query: string;
}

export const SOURCE_TYPE_LABELS: Record<BrandCiteSourceType, string> = {
  web: 'Web & Blogs',
  news: 'News & Press',
  maps_review: 'Maps & Reviews',
  directory: 'Directories',
  forum: 'Forums & Social',
};

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function formatShortUtcDate(isoDate: string): string {
  const ms = Date.parse(isoDate);
  if (!Number.isFinite(ms)) return isoDate.slice(0, 10);
  const d = new Date(ms);
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function extractDomainFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return 'public-web';
  }
}

export function normalizeBrandCiteUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function createDefaultBrandCiteState(workspace: Pick<BrandWorkspace, 'name' | 'brandType' | 'isSample' | 'rivals'>): BrandCiteState {
  const rivalNames = (workspace.rivals ?? [])
    .map((r) => r.name.trim())
    .filter(Boolean)
    .slice(0, 4);

  if (!workspace.isSample) {
    return {
      keywords: [workspace.name, `${workspace.name} reviews`].filter(Boolean),
      rivalNames,
      mentions: [],
      snapshots: [],
      aiVisibilityChecks: [],
    };
  }

  const brand = workspace.name;
  const trackedRivals =
    rivalNames.length > 0 ? rivalNames : ['Pondok Sawah Retreat', 'Taman Indah Inn'];

  const starterMentions: BrandCiteMention[] = [
    {
      id: 'cite-01',
      title: 'Quiet Courtyard Stays Worth Booking Directly in Bali',
      url: 'https://slowtraveljournal.example/quiet-courtyard-stays',
      domain: 'slowtraveljournal.example',
      sourceType: 'web',
      sentiment: 'positive',
      linkStatus: 'linked',
      alignment: 'aligned',
      alignmentNote: 'Matches Brand Heart promise: six quiet garden rooms & homemade breakfast.',
      excerpt:
        'Rumah Made stood out for spotless garden rooms, calm mornings away from main-road traffic, and warm hosts who share genuine local tips.',
      matchedKeyword: brand,
      entityKind: 'brand',
      entityName: brand,
      discoveredAt: '2026-11-18T09:15:00Z',
      suggestedPillarId: 'brand_activation',
    },
    {
      id: 'cite-02',
      title: 'Google Maps Review — 5★ "Spotless room & quiet veranda breakfast"',
      url: 'https://maps.google.com/?q=Rumah+Made+Garden+Guesthouse',
      domain: 'maps.google.com',
      sourceType: 'maps_review',
      sentiment: 'positive',
      linkStatus: 'linked',
      alignment: 'aligned',
      alignmentNote: 'Confirms pre-arrival directions and fresh veranda breakfast promise.',
      excerpt:
        'Arrived late after a flight delay — Pak Made sent a clear gate photo in advance and greeted us with herbal tea. Quietest sleep of our trip.',
      matchedKeyword: `${brand} reviews`,
      entityKind: 'brand',
      entityName: brand,
      discoveredAt: '2026-11-16T14:20:00Z',
      suggestedPillarId: 'product_experience',
    },
    {
      id: 'cite-03',
      title: 'Independent Guesthouse Guide 2026 — Unlinked Brand Mention',
      url: 'https://islandstaydirectory.example/ubud-family-guesthouses',
      domain: 'islandstaydirectory.example',
      sourceType: 'directory',
      sentiment: 'positive',
      linkStatus: 'unlinked',
      alignment: 'mismatch',
      alignmentNote: 'Lists outdated check-in hours (3pm instead of 2pm) and omits direct website link.',
      excerpt:
        'Rumah Made is frequently recommended by remote workers looking for calm 6-room garden stays, though booking is listed via portals only.',
      matchedKeyword: 'quiet garden guesthouse',
      entityKind: 'brand',
      entityName: brand,
      discoveredAt: '2026-11-12T11:00:00Z',
      suggestedPillarId: 'market_plan',
    },
    {
      id: 'cite-04',
      title: 'Traveler Forum Thread: Direct booking perks vs OTA rates?',
      url: 'https://nomadstaysforum.example/threads/direct-booking-bali',
      domain: 'nomadstaysforum.example',
      sourceType: 'forum',
      sentiment: 'neutral',
      linkStatus: 'unlinked',
      alignment: 'review',
      alignmentNote: 'Travelers asking whether direct booking includes late checkout — opportunity to clarify.',
      excerpt:
        'Has anyone booked Rumah Made directly recently? Their site mentions 1pm checkout for direct guests, wondering if Wi-Fi holds up for video calls.',
      matchedKeyword: brand,
      entityKind: 'brand',
      entityName: brand,
      discoveredAt: '2026-11-09T17:45:00Z',
      suggestedPillarId: 'technology',
    },
    {
      id: 'cite-05',
      title: 'Portal Review — 3★ "Water heater took 2 minutes in Room 4"',
      url: 'https://stayreviews.example/rumah-made/review-882',
      domain: 'stayreviews.example',
      sourceType: 'maps_review',
      sentiment: 'negative',
      linkStatus: 'linked',
      alignment: 'aligned',
      alignmentNote: 'Isolated single mention — Review Fairness Rule tracks whether this repeats.',
      excerpt:
        'Lovely garden and kind family, though hot water in Room 4 was slow on our first morning before staff adjusted the heater.',
      matchedKeyword: `${brand} reviews`,
      entityKind: 'brand',
      entityName: brand,
      discoveredAt: '2026-11-04T08:30:00Z',
      suggestedPillarId: 'product_experience',
    },
    {
      id: 'cite-06',
      title: 'Regional Hospitality Digest: Rising Interest in Family-Run Stays',
      url: 'https://hospitalitypulse.example/family-run-guesthouses-2026',
      domain: 'hospitalitypulse.example',
      sourceType: 'news',
      sentiment: 'positive',
      linkStatus: 'linked',
      alignment: 'aligned',
      alignmentNote: 'Editorial press feature citing direct-booking hospitality shift.',
      excerpt:
        'Small properties like Rumah Made are winning repeat travelers by publishing transparent nightly rates and replying personally to every guest review.',
      matchedKeyword: brand,
      entityKind: 'brand',
      entityName: brand,
      discoveredAt: '2026-10-29T10:00:00Z',
      suggestedPillarId: 'core_story',
    },
    {
      id: 'cite-07',
      title: `Boutique Villa Round-Up Featuring ${trackedRivals[0]}`,
      url: 'https://travelweeklyasia.example/boutique-villas-2026',
      domain: 'travelweeklyasia.example',
      sourceType: 'news',
      sentiment: 'positive',
      linkStatus: 'linked',
      alignment: 'review',
      alignmentNote: 'Competitor press coverage tracked for Share of Voice benchmark.',
      excerpt:
        `${trackedRivals[0]} launched a new poolside breakfast package promoted across travel newsletters.`,
      matchedKeyword: trackedRivals[0],
      entityKind: 'rival',
      entityName: trackedRivals[0],
      discoveredAt: '2026-11-15T12:00:00Z',
      suggestedPillarId: 'market_plan',
    },
    {
      id: 'cite-08',
      title: `Maps Listing Update — ${trackedRivals[1] ?? trackedRivals[0]}`,
      url: `https://maps.google.com/?q=${encodeURIComponent(trackedRivals[1] ?? trackedRivals[0])}`,
      domain: 'maps.google.com',
      sourceType: 'maps_review',
      sentiment: 'neutral',
      linkStatus: 'linked',
      alignment: 'review',
      alignmentNote: 'Competitor listing benchmark tracked for Share of Voice.',
      excerpt:
        `${trackedRivals[1] ?? trackedRivals[0]} added 20 seasonal photos and updated room rates on public map profiles.`,
      matchedKeyword: trackedRivals[1] ?? trackedRivals[0],
      entityKind: 'rival',
      entityName: trackedRivals[1] ?? trackedRivals[0],
      discoveredAt: '2026-11-10T10:30:00Z',
      suggestedPillarId: 'visual_identity',
    },
  ];

  const starterSnapshots: BrandCiteSnapshot[] = [
    {
      id: 'cs-1',
      date: '2026-10-20',
      dateLabel: 'Oct 20',
      brandMentions: 2,
      rivalMentions: 5,
      positiveCount: 1,
      neutralCount: 1,
      negativeCount: 0,
      sentimentScore: 50,
    },
    {
      id: 'cs-2',
      date: '2026-10-29',
      dateLabel: 'Oct 29',
      brandMentions: 3,
      rivalMentions: 4,
      positiveCount: 2,
      neutralCount: 1,
      negativeCount: 0,
      sentimentScore: 67,
    },
    {
      id: 'cs-3',
      date: '2026-11-05',
      dateLabel: 'Nov 5',
      brandMentions: 4,
      rivalMentions: 4,
      positiveCount: 2,
      neutralCount: 1,
      negativeCount: 1,
      sentimentScore: 25,
    },
    {
      id: 'cs-4',
      date: '2026-11-12',
      dateLabel: 'Nov 12',
      brandMentions: 5,
      rivalMentions: 3,
      positiveCount: 3,
      neutralCount: 1,
      negativeCount: 1,
      sentimentScore: 40,
    },
    {
      id: 'cs-5',
      date: '2026-11-18',
      dateLabel: 'Nov 18',
      brandMentions: 6,
      rivalMentions: 2,
      positiveCount: 4,
      neutralCount: 1,
      negativeCount: 1,
      sentimentScore: 50,
    },
  ];

  return {
    keywords: [brand, `${brand} reviews`, 'quiet garden guesthouse'],
    rivalNames: trackedRivals,
    mentions: starterMentions,
    snapshots: starterSnapshots,
    aiVisibilityChecks: createStarterAiVisibilityChecks(workspace),
    lastSweepAt: '2026-11-18T09:15:00Z',
  };
}

export function computeBrandCiteAnalytics(
  state: BrandCiteState,
  brandName: string
): BrandCiteAnalytics {
  const brandMentions = state.mentions.filter((m) => m.entityKind === 'brand');
  const rivalMentions = state.mentions.filter((m) => m.entityKind === 'rival');

  let positiveCount = 0;
  let neutralCount = 0;
  let negativeCount = 0;
  let unlinkedCount = 0;
  let mismatchCount = 0;
  let proofSavedCount = 0;

  for (const m of brandMentions) {
    if (m.sentiment === 'positive') positiveCount += 1;
    else if (m.sentiment === 'negative') negativeCount += 1;
    else neutralCount += 1;

    if (m.linkStatus === 'unlinked') unlinkedCount += 1;
    if (m.alignment === 'mismatch') mismatchCount += 1;
    if (m.savedAsProofItemId) proofSavedCount += 1;
  }

  const totalBrand = brandMentions.length;
  const totalRival = rivalMentions.length;
  const totalAll = totalBrand + totalRival;

  const netSentimentScore =
    totalBrand > 0
      ? Math.round(((positiveCount - negativeCount) / totalBrand) * 100)
      : 0;

  const shareOfVoicePct =
    totalAll > 0 ? Math.round((totalBrand / totalAll) * 1000) / 10 : 0;

  // Review Fairness Rule: isolated single negative mention is protected; >= 2 triggers cluster warning
  const negativeClusterWarning = negativeCount >= 2;
  const negativeClusterMessage =
    negativeCount === 0
      ? 'No negative public citations recorded.'
      : negativeCount === 1
        ? '1 isolated negative mention (protected under Review Fairness Rule — monitor before reacting).'
        : `${negativeCount} negative citations detected — repeating pattern ready for a Plan fix.`;

  // Share of Voice by entity
  const entityMap = new Map<string, { kind: 'brand' | 'rival'; count: number }>();
  entityMap.set(brandName, { kind: 'brand', count: totalBrand });
  for (const rName of state.rivalNames) {
    if (!entityMap.has(rName)) {
      entityMap.set(rName, { kind: 'rival', count: 0 });
    }
  }
  for (const m of rivalMentions) {
    const key = m.entityName || 'Tracked Rival';
    const existing = entityMap.get(key);
    entityMap.set(key, { kind: 'rival', count: (existing?.count ?? 0) + 1 });
  }

  const shareByEntity = Array.from(entityMap.entries())
    .map(([name, info]) => ({
      name,
      kind: info.kind,
      count: info.count,
      sharePct: totalAll > 0 ? Math.round((info.count / totalAll) * 1000) / 10 : 0,
    }))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'brand' ? -1 : 1;
      return b.count - a.count;
    });

  // Source breakdown across brand mentions
  const sourceOrder: BrandCiteSourceType[] = [
    'web',
    'news',
    'maps_review',
    'directory',
    'forum',
  ];
  const sourceBreakdown = sourceOrder.map((src) => {
    const count = brandMentions.filter((m) => m.sourceType === src).length;
    return {
      sourceType: src,
      label: SOURCE_TYPE_LABELS[src],
      count,
      sharePct: totalBrand > 0 ? Math.round((count / totalBrand) * 100) : 0,
    };
  });

  return {
    totalBrandMentions: totalBrand,
    totalRivalMentions: totalRival,
    positiveCount,
    neutralCount,
    negativeCount,
    netSentimentScore,
    shareOfVoicePct,
    unlinkedCount,
    mismatchCount,
    proofSavedCount,
    negativeClusterWarning,
    negativeClusterMessage,
    shareByEntity,
    sourceBreakdown,
  };
}

export function filterBrandCiteMentions(
  mentions: BrandCiteMention[],
  filters: BrandCiteFilterOptions
): BrandCiteMention[] {
  const q = filters.query.trim().toLowerCase();
  return mentions.filter((m) => {
    if (filters.entity !== 'all' && m.entityKind !== filters.entity) return false;
    if (filters.sentiment !== 'all' && m.sentiment !== filters.sentiment) return false;
    if (filters.sourceType !== 'all' && m.sourceType !== filters.sourceType) return false;
    if (filters.alignment === 'unlinked') {
      if (m.linkStatus !== 'unlinked') return false;
    } else if (filters.alignment !== 'all' && m.alignment !== filters.alignment) {
      return false;
    }
    if (q) {
      const hay = `${m.title} ${m.domain} ${m.excerpt} ${m.matchedKeyword} ${m.entityName} ${m.alignmentNote}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function mergeSweepMentions(
  state: BrandCiteState,
  incoming: BrandCiteMention[],
  nowIso: string = new Date().toISOString()
): { nextState: BrandCiteState; addedCount: number } {
  const existingKeys = new Set(
    state.mentions.map((m) =>
      `${(m.url || '').trim().toLowerCase()}|${m.title.trim().toLowerCase()}`
    )
  );

  const uniqueNew: BrandCiteMention[] = [];
  for (const item of incoming) {
    const key = `${(item.url || '').trim().toLowerCase()}|${item.title.trim().toLowerCase()}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    uniqueNew.push(item);
  }

  const nextMentions = [...uniqueNew, ...state.mentions].slice(0, 60);
  const brandOnly = nextMentions.filter((m) => m.entityKind === 'brand');
  const rivalOnly = nextMentions.filter((m) => m.entityKind === 'rival');
  const pos = brandOnly.filter((m) => m.sentiment === 'positive').length;
  const neu = brandOnly.filter((m) => m.sentiment === 'neutral').length;
  const neg = brandOnly.filter((m) => m.sentiment === 'negative').length;
  const sentimentScore =
    brandOnly.length > 0 ? Math.round(((pos - neg) / brandOnly.length) * 100) : 0;

  const isoDate = nowIso.slice(0, 10);
  const snap: BrandCiteSnapshot = {
    id: `cs-${isoDate}`,
    date: isoDate,
    dateLabel: formatShortUtcDate(nowIso),
    brandMentions: brandOnly.length,
    rivalMentions: rivalOnly.length,
    positiveCount: pos,
    neutralCount: neu,
    negativeCount: neg,
    sentimentScore,
  };

  const withoutToday = state.snapshots.filter((s) => s.date !== isoDate);
  const nextSnapshots = [...withoutToday, snap]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-30);

  return {
    addedCount: uniqueNew.length,
    nextState: {
      ...state,
      mentions: nextMentions,
      snapshots: nextSnapshots,
      lastSweepAt: nowIso,
    },
  };
}

function escapeCsvCell(raw: string): string {
  const cleaned = String(raw ?? '').replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildBrandCiteCsv(mentions: BrandCiteMention[]): string {
  const headers = [
    'Date',
    'Entity',
    'Kind',
    'Source',
    'Sentiment',
    'Link Status',
    'Brand Heart Alignment',
    'Title',
    'Domain',
    'URL',
    'Keyword',
    'Excerpt',
    'Alignment Note',
  ];
  const rows = mentions.map((m) =>
    [
      m.discoveredAt.slice(0, 10),
      m.entityName,
      m.entityKind,
      SOURCE_TYPE_LABELS[m.sourceType],
      m.sentiment,
      m.linkStatus,
      m.alignment,
      m.title,
      m.domain,
      m.url,
      m.matchedKeyword,
      m.excerpt,
      m.alignmentNote,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function suggestItemIdForCitation(pillarId: PillarId): string {
  switch (pillarId) {
    case 'core_story':
      return 'p1-12';
    case 'visual_identity':
      return 'p2-10';
    case 'product_experience':
      return 'p3-09';
    case 'market_plan':
      return 'p4-01';
    case 'technology':
      return 'p5-02';
    case 'brand_activation':
      return 'p6-05';
    case 'team_branding':
      return 'p7-04';
    case 'security_trust':
      return 'p8-06';
    default:
      return 'p6-05';
  }
}
