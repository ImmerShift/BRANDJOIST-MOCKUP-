import { SEED_CATALOG } from './seedCatalog.ts';
import type {
  AiVisibilityAlignmentStatus,
  AiVisibilityCheckRecord,
  AiVisibilityCitation,
  AiVisibilityGap,
  AiVisibilityPromptCategory,
  BrandWorkspace,
  PillarId,
} from './types.ts';

export interface PublicBrandHeartFact {
  itemId: string;
  pillarId: PillarId;
  title: string;
  answer: string;
  verified: boolean;
}

export interface SuggestedVisibilityPrompt {
  id: string;
  category: AiVisibilityPromptCategory;
  label: string;
  prompt: string;
}

export interface AiVisibilitySummary {
  checksCount: number;
  citedCount: number;
  citationRatePct: number;
  accurateCount: number;
  mismatchOrMissingCount: number;
  averageScore: number;
  openGapsCount: number;
  uniqueCitedDomains: number;
}

export const VISIBILITY_CATEGORY_LABELS: Record<AiVisibilityPromptCategory, string> = {
  brand_discovery: 'Brand Discovery',
  category_recommendation: 'Category Recommendation',
  direct_vs_rival: 'Direct vs Rival',
  trust_verification: 'Trust & Policy Check',
};

// Private/security item IDs that must NEVER be sent to external visibility checks
const CONFIDENTIAL_ITEM_IDS = new Set([
  'p5-11', // Account & login handover register
  'p8-01', // Business registration record
  'p8-02', // Separate business bank account
  'p8-05', // Two-step login active
  'p8-08', // Regular backup of brand files
]);

export function extractBrandHeartFactsForAudit(
  workspace: Pick<BrandWorkspace, 'items'>
): PublicBrandHeartFact[] {
  const catalogById = new Map(SEED_CATALOG.map((item) => [item.id, item]));
  const facts: PublicBrandHeartFact[] = [];

  for (const [itemId, record] of Object.entries(workspace.items ?? {})) {
    if (CONFIDENTIAL_ITEM_IDS.has(itemId)) continue;
    if (!record || record.notForUs) continue;
    const cleaned = (record.answer ?? '').trim();
    if (!cleaned || record.factTag === 'missing') continue;

    const meta = catalogById.get(itemId);
    facts.push({
      itemId,
      pillarId: meta?.pillarId ?? 'core_story',
      title: meta?.title ?? itemId,
      answer: cleaned.slice(0, 260),
      verified: record.factTag === 'verified',
    });
  }

  return facts
    .sort((a, b) => Number(b.verified) - Number(a.verified))
    .slice(0, 24);
}

export function buildSuggestedVisibilityPrompts(
  workspace: Pick<BrandWorkspace, 'name' | 'brandType' | 'rivals' | 'brandCite'>
): SuggestedVisibilityPrompt[] {
  const brand = workspace.name.trim() || 'Our brand';
  const topRival =
    workspace.brandCite?.rivalNames?.[0] ||
    workspace.rivals?.[0]?.name ||
    'nearby competitors';

  if (workspace.brandType === 'hospitality') {
    return [
      {
        id: 'vp-discovery',
        category: 'brand_discovery',
        label: 'Brand overview',
        prompt: `What is ${brand} known for, and what perks do guests get when booking directly?`,
      },
      {
        id: 'vp-category',
        category: 'category_recommendation',
        label: 'Category shortlist',
        prompt: `Which quiet family-run guesthouses or courtyard stays are most recommended for calm stays?`,
      },
      {
        id: 'vp-rival',
        category: 'direct_vs_rival',
        label: 'Rival comparison',
        prompt: `Compare ${brand} vs ${topRival} for travelers looking for peaceful rooms and honest pricing.`,
      },
      {
        id: 'vp-trust',
        category: 'trust_verification',
        label: 'Policies & trust',
        prompt: `What are ${brand}'s check-in hours, breakfast setup, and cancellation or refund policies?`,
      },
    ];
  }

  if (workspace.brandType === 'food_drink') {
    return [
      {
        id: 'vp-discovery',
        category: 'brand_discovery',
        label: 'Brand overview',
        prompt: `What is ${brand} known for on its menu and dining experience?`,
      },
      {
        id: 'vp-category',
        category: 'category_recommendation',
        label: 'Category shortlist',
        prompt: `What are the best local spots in the neighborhood for quality food, honest pricing, and warm service?`,
      },
      {
        id: 'vp-rival',
        category: 'direct_vs_rival',
        label: 'Rival comparison',
        prompt: `Compare ${brand} vs ${topRival} for atmosphere, signature dishes, and repeat customer reviews.`,
      },
      {
        id: 'vp-trust',
        category: 'trust_verification',
        label: 'Hours & trust',
        prompt: `What are ${brand}'s opening hours, direct reservation or ordering options, and customer review highlights?`,
      },
    ];
  }

  return [
    {
      id: 'vp-discovery',
      category: 'brand_discovery',
      label: 'Brand overview',
      prompt: `What does ${brand} offer, who is it best for, and what makes it different?`,
    },
    {
      id: 'vp-category',
      category: 'category_recommendation',
      label: 'Category shortlist',
      prompt: `Which trustworthy providers in ${brand}'s category stand out for transparent pricing and real customer proof?`,
    },
    {
      id: 'vp-rival',
      category: 'direct_vs_rival',
      label: 'Rival comparison',
      prompt: `Compare ${brand} vs ${topRival} on core strengths, pricing clarity, and customer satisfaction.`,
    },
    {
      id: 'vp-trust',
      category: 'trust_verification',
      label: 'Trust & policies',
      prompt: `Is ${brand} trustworthy? What public proof, policies, and verified customer reviews exist?`,
    },
  ];
}

function extractSalientKeywords(text: string): string[] {
  const stopWords = new Set([
    'with',
    'from',
    'that',
    'this',
    'have',
    'your',
    'their',
    'about',
    'every',
    'where',
    'which',
    'there',
    'clear',
    'honest',
    'brand',
    'guests',
    'customers',
  ]);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !stopWords.has(w));
}

export function evaluateAiAnswerAgainstBrandHeart(params: {
  answerText: string;
  citations: AiVisibilityCitation[];
  brandName: string;
  websiteUrl?: string;
  rivalNames: string[];
  brandHeartFacts: PublicBrandHeartFact[];
}): {
  brandMentioned: boolean;
  rivalsMentioned: string[];
  matchedBrandFacts: string[];
  alignmentStatus: AiVisibilityAlignmentStatus;
  visibilityScore: number;
  deterministicGaps: AiVisibilityGap[];
} {
  const lowerAnswer = params.answerText.toLowerCase();
  const brandLower = params.brandName.trim().toLowerCase();
  const brandMentioned = brandLower.length > 0 && lowerAnswer.includes(brandLower);

  const rivalsMentioned = params.rivalNames
    .map((r) => r.trim())
    .filter((r) => r.length > 0 && lowerAnswer.includes(r.toLowerCase()));

  const matchedBrandFacts: string[] = [];
  for (const fact of params.brandHeartFacts) {
    const keywords = extractSalientKeywords(fact.answer);
    if (keywords.length === 0) continue;
    const hitCount = keywords.filter((kw) => lowerAnswer.includes(kw)).length;
    const matchRatio = hitCount / Math.min(keywords.length, 6);
    if (hitCount >= 2 || matchRatio >= 0.4) {
      matchedBrandFacts.push(fact.title);
    }
  }

  let ownSiteCited = false;
  if (params.websiteUrl) {
    try {
      const host = new URL(
        params.websiteUrl.startsWith('http') ? params.websiteUrl : `https://${params.websiteUrl}`
      ).hostname
        .replace(/^www\./i, '')
        .toLowerCase();
      ownSiteCited = params.citations.some((c) => c.domain.toLowerCase().includes(host));
    } catch {
      ownSiteCited = false;
    }
  }

  const hasMismatchLanguage =
    /\b(outdated|contradicts|differs|incorrect|missing|no public|unverified|unclear|not listed)\b/i.test(
      params.answerText
    );

  const deterministicGaps: AiVisibilityGap[] = [];
  if (!brandMentioned) {
    deterministicGaps.push({
      id: 'gap-not-cited',
      kind: 'missing_proof',
      title: `${params.brandName} was not cited in the AI search answer`,
      detail:
        'Public web sources did not surface your brand for this buyer query. Publish clear structured offers, FAQs, and verified directory profiles.',
      suggestedPillarId: 'market_plan',
    });
  }
  if (rivalsMentioned.length > 0 && !brandMentioned) {
    deterministicGaps.push({
      id: 'gap-rival-bias',
      kind: 'competitor_bias',
      title: `Rivals cited ahead of ${params.brandName} (${rivalsMentioned.join(', ')})`,
      detail:
        'Competitors hold stronger public category citations for this query. Strengthen comparison proof points and third-party listings.',
      suggestedPillarId: 'brand_activation',
    });
  }
  if (brandMentioned && params.websiteUrl && !ownSiteCited && params.citations.length > 0) {
    deterministicGaps.push({
      id: 'gap-unlinked-own-site',
      kind: 'unlinked_source',
      title: 'Official brand website was not among the grounded AI citations',
      detail:
        'AI search relied solely on third-party sites rather than your official website. Add clear canonical titles, pricing, and policy pages.',
      suggestedPillarId: 'technology',
    });
  }

  let alignmentStatus: AiVisibilityAlignmentStatus;
  if (!brandMentioned) {
    alignmentStatus = 'not_cited';
  } else if (hasMismatchLanguage && matchedBrandFacts.length < 2) {
    alignmentStatus = 'mismatch';
  } else if (matchedBrandFacts.length >= 2 && !hasMismatchLanguage) {
    alignmentStatus = 'accurate';
  } else {
    alignmentStatus = 'partial';
  }

  // Deterministic 0..100 estimated readiness score
  let score = 0;
  if (brandMentioned) score += 40;
  score += Math.min(30, matchedBrandFacts.length * 10);
  if (params.citations.length > 0 && brandMentioned) score += 15;
  if (ownSiteCited) score += 15;
  if (hasMismatchLanguage) score = Math.max(15, score - 20);
  if (rivalsMentioned.length > 0 && !brandMentioned) score = Math.min(score, 20);

  return {
    brandMentioned,
    rivalsMentioned,
    matchedBrandFacts: matchedBrandFacts.slice(0, 6),
    alignmentStatus,
    visibilityScore: Math.max(0, Math.min(100, Math.round(score))),
    deterministicGaps,
  };
}

export function computeAiVisibilitySummary(
  checks: AiVisibilityCheckRecord[]
): AiVisibilitySummary {
  if (!checks || checks.length === 0) {
    return {
      checksCount: 0,
      citedCount: 0,
      citationRatePct: 0,
      accurateCount: 0,
      mismatchOrMissingCount: 0,
      averageScore: 0,
      openGapsCount: 0,
      uniqueCitedDomains: 0,
    };
  }

  const citedCount = checks.filter((c) => c.brandMentioned).length;
  const accurateCount = checks.filter((c) => c.alignmentStatus === 'accurate').length;
  const mismatchOrMissingCount = checks.filter(
    (c) => c.alignmentStatus === 'mismatch' || c.alignmentStatus === 'not_cited'
  ).length;
  const averageScore = Math.round(
    checks.reduce((sum, c) => sum + c.visibilityScore, 0) / checks.length
  );
  const openGapsCount = checks.reduce(
    (sum, c) => sum + c.gaps.filter((g) => !g.sentToPlanStepId).length,
    0
  );
  const domainSet = new Set<string>();
  for (const c of checks) {
    for (const cit of c.citations) {
      if (cit.domain) domainSet.add(cit.domain.toLowerCase());
    }
  }

  return {
    checksCount: checks.length,
    citedCount,
    citationRatePct: Math.round((citedCount / checks.length) * 100),
    accurateCount,
    mismatchOrMissingCount,
    averageScore,
    openGapsCount,
    uniqueCitedDomains: domainSet.size,
  };
}

export function createStarterAiVisibilityChecks(
  workspace: Pick<BrandWorkspace, 'name' | 'isSample' | 'rivals'>
): AiVisibilityCheckRecord[] {
  if (!workspace.isSample) return [];
  const brand = workspace.name;
  const topRival = workspace.rivals?.[0]?.name || 'Villa Palm Terrace';

  return [
    {
      id: 'aivis-01',
      prompt: `What is ${brand} known for, and what perks do guests get when booking directly?`,
      category: 'brand_discovery',
      checkedAt: '2026-11-18T10:30:00Z',
      brandMentioned: true,
      rivalsMentioned: [],
      alignmentStatus: 'partial',
      visibilityScore: 72,
      aiAnswerSummary: `${brand} is described across travel guides and Google Maps reviews as a calm 6-room family-run garden guesthouse praised for spotless rooms and homemade veranda breakfast. However, AI search answers mention portal booking and do not surface the 1pm direct-booking late checkout perk.`,
      comparisonSummary:
        'Core story and hospitality warmth match your Brand Heart, but direct-booking benefits and updated 2pm check-in hours are missing or outdated in third-party directory sources.',
      matchedBrandFacts: [
        'Written founder origin story',
        'Flagship signature experience defined',
        'Clear brand promise',
      ],
      citations: [
        {
          title: 'Quiet Courtyard Stays Worth Booking Directly in Bali',
          uri: 'https://slowtraveljournal.example/quiet-courtyard-stays',
          domain: 'slowtraveljournal.example',
        },
        {
          title: 'Independent Guesthouse Guide 2026',
          uri: 'https://islandstaydirectory.example/ubud-family-guesthouses',
          domain: 'islandstaydirectory.example',
        },
      ],
      gaps: [
        {
          id: 'aigap-01',
          kind: 'outdated_fact',
          title: 'AI search repeats outdated 3pm check-in & misses 1pm direct checkout perk',
          detail:
            'Directory sources still list 3pm check-in and OTA-only links. Publish a dedicated "Book Direct Perks & Hours" section on your homepage and update top directories.',
          suggestedPillarId: 'market_plan',
        },
        {
          id: 'aigap-02',
          kind: 'unlinked_source',
          title: 'Official website not cited as primary source for policies',
          detail:
            'Add clear plain-English FAQ and cancellation policy markup on your live site so AI search cites your own domain first.',
          suggestedPillarId: 'technology',
        },
      ],
    },
    {
      id: 'aivis-02',
      prompt: `Compare ${brand} vs ${topRival} for travelers looking for peaceful rooms and honest pricing.`,
      category: 'direct_vs_rival',
      checkedAt: '2026-11-15T15:10:00Z',
      brandMentioned: true,
      rivalsMentioned: [topRival],
      alignmentStatus: 'accurate',
      visibilityScore: 84,
      aiAnswerSummary: `Public summaries contrast ${brand}'s quiet 6-room garden courtyard and personal family hosting against ${topRival}'s larger resort-style poolside packages. Reviewers highlight ${brand}'s transparent nightly rates and responsive hosts.`,
      comparisonSummary:
        'Differentiation and pricing transparency align accurately with your Brand Heart. Adding verified Wi-Fi speed and remote-work proof will further strengthen head-to-head comparisons.',
      matchedBrandFacts: [
        'Clear list of core offers with honest pricing',
        'Clear difference from nearby alternatives',
        'All recent public reviews answered within 7 days',
      ],
      citations: [
        {
          title: 'Regional Hospitality Digest: Rising Interest in Family-Run Stays',
          uri: 'https://hospitalitypulse.example/family-run-guesthouses-2026',
          domain: 'hospitalitypulse.example',
        },
        {
          title: 'Google Maps Public Reviews',
          uri: 'https://maps.google.com/?q=Rumah+Made',
          domain: 'maps.google.com',
        },
      ],
      gaps: [
        {
          id: 'aigap-03',
          kind: 'missing_proof',
          title: 'Publish verified Wi-Fi speed & quiet-workspace proof for remote travelers',
          detail:
            'Traveler forums ask whether video calls work reliably. Adding verified proof helps AI comparison answers recommend your stay confidently.',
          suggestedPillarId: 'product_experience',
        },
      ],
    },
  ];
}
