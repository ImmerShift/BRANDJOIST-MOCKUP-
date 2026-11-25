import { PILLARS } from './scoring.ts';
import type {
  AccessTier,
  BookToolsData,
  BrandScoreSummary,
  BrandWorkspace,
  FloorId,
  PillarId,
  RecheckDiff,
  RecheckSnapshot,
  RuleRegisterEntry,
  SproutItemTemplate,
  TodaysAct,
} from './types.ts';

export const RECHECK_COOLDOWN_DAYS = 30;
export const MAX_KNOWN_FOR_THEMES = 3;

export interface Stage2PlanAllowances {
  tierLabel: string;
  monthlyCraftsLimit: number;
  monthlyRechecksLimit: number;
  monthlyScansLimit: number;
  bookToolsIncluded: boolean;
  sproutFloorPreview: boolean;
}

export function getStage2Allowances(tier: AccessTier): Stage2PlanAllowances {
  if (tier === 'stage1_invited_paid') {
    return {
      tierLabel: 'Public Paid Plan',
      monthlyCraftsLimit: 25,
      monthlyRechecksLimit: 4,
      monthlyScansLimit: 20,
      bookToolsIncluded: true,
      sproutFloorPreview: true,
    };
  }
  return {
    tierLabel: 'Free Diagnosis',
    monthlyCraftsLimit: 1,
    monthlyRechecksLimit: 1,
    monthlyScansLimit: 3,
    bookToolsIncluded: true,
    sproutFloorPreview: true,
  };
}

export function getCurrentMonthKey(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getWorkspaceMonthlyUsage(
  workspace: BrandWorkspace,
  now: Date = new Date()
) {
  const monthKey = getCurrentMonthKey(now);
  if (workspace.monthlyUsage && workspace.monthlyUsage.monthKey === monthKey) {
    return workspace.monthlyUsage;
  }
  return {
    monthKey,
    craftsUsed: 0,
    rechecksUsed: 0,
    scansUsed: 0,
  };
}

const FLOOR_RANK: Record<FloorId, number> = {
  seed: 0,
  sprout: 1,
  star: 2,
  superbrand: 3,
};

export interface RecheckEligibility {
  allowed: boolean;
  reason?: 'cooldown' | 'monthly_limit';
  reopenDateIso?: string;
  daysRemaining?: number;
  remainingCredits: number;
  monthlyLimit: number;
}

/**
 * SRS Ch. 27: Enforces the 30-day floor-change cooldown and monthly allowance
 * for formal Re-Checks. Always returns an exact reopen date when refused early.
 */
export function evaluateRecheckEligibility(
  workspace: BrandWorkspace,
  tier: AccessTier,
  now: Date = new Date()
): RecheckEligibility {
  const allowances = getStage2Allowances(tier);
  const usage = getWorkspaceMonthlyUsage(workspace, now);
  const remainingCredits = Math.max(0, allowances.monthlyRechecksLimit - usage.rechecksUsed);

  if (remainingCredits <= 0) {
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return {
      allowed: false,
      reason: 'monthly_limit',
      reopenDateIso: nextMonth.toISOString(),
      remainingCredits: 0,
      monthlyLimit: allowances.monthlyRechecksLimit,
    };
  }

  const snapshots = workspace.recheckSnapshots ?? [];
  const lastFormal = snapshots.find((s) => s.countsTowardFloorCooldown);
  if (lastFormal) {
    const lastMs = Date.parse(lastFormal.createdAt);
    if (!Number.isNaN(lastMs)) {
      const reopenMs = lastMs + RECHECK_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
      if (now.getTime() < reopenMs) {
        const daysRemaining = Math.max(
          1,
          Math.ceil((reopenMs - now.getTime()) / (24 * 60 * 60 * 1000))
        );
        return {
          allowed: false,
          reason: 'cooldown',
          reopenDateIso: new Date(reopenMs).toISOString(),
          daysRemaining,
          remainingCredits,
          monthlyLimit: allowances.monthlyRechecksLimit,
        };
      }
    }
  }

  return {
    allowed: true,
    remainingCredits,
    monthlyLimit: allowances.monthlyRechecksLimit,
  };
}

/**
 * Creates a deterministic dated Re-Check snapshot from the current score summary.
 * Enforces the SRS Ch. 27 invariant: "The score can fall. The earned floor cannot."
 */
export function buildRecheckSnapshot(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  now: Date = new Date(),
  countsTowardFloorCooldown = true
): { snapshot: RecheckSnapshot; nextEarnedFloor: FloorId; promotedTo: FloorId | null } {
  const pillarPoints = {} as Record<PillarId, number>;
  for (const p of score.pillars) {
    pillarPoints[p.pillarId] = p.points;
  }

  // Merit promotion check — earned floor can move up, NEVER down
  let nextEarnedFloor: FloorId = workspace.earnedFloor;
  let promotedTo: FloorId | null = null;
  if (
    score.eligibleForNextFloor &&
    FLOOR_RANK[score.eligibleForNextFloor] > FLOOR_RANK[workspace.earnedFloor]
  ) {
    nextEarnedFloor = score.eligibleForNextFloor;
    promotedTo = score.eligibleForNextFloor;
  }

  const snapshot: RecheckSnapshot = {
    id: `rc-${now.getTime().toString(36)}`,
    createdAt: now.toISOString(),
    heartVersion: workspace.heartVersion,
    ibeScore: score.ibeScore,
    truthIndex: score.truthIndex,
    earnedFloor: nextEarnedFloor,
    verifiedCount: score.totalVerifiedFacts,
    missingCount: score.totalMissingFacts,
    sourceUrl: workspace.websiteUrl || workspace.lastScan?.finalUrl,
    countsTowardFloorCooldown,
    pillarPoints,
  };

  return { snapshot, nextEarnedFloor, promotedTo };
}

/**
 * Computes the plain-English "What Changed" diff between two dated Re-Check snapshots.
 */
export function computeRecheckDiff(
  previous: RecheckSnapshot,
  current: RecheckSnapshot
): RecheckDiff {
  const ibeDelta = Math.round((current.ibeScore - previous.ibeScore) * 10) / 10;
  const truthIndexDelta = Math.round((current.truthIndex - previous.truthIndex) * 10) / 10;
  const gapsClosed = Math.max(0, previous.missingCount - current.missingCount);
  const verifiedDelta = current.verifiedCount - previous.verifiedCount;

  const floorPromotedTo =
    FLOOR_RANK[current.earnedFloor] > FLOOR_RANK[previous.earnedFloor]
      ? current.earnedFloor
      : null;

  // Did the score slip below the current floor's threshold while keeping the earned floor?
  const floorMinScore: Record<FloorId, number> = {
    seed: 0,
    sprout: 41,
    star: 61,
    superbrand: 81,
  };
  const floorHeldOnDrop =
    FLOOR_RANK[current.earnedFloor] > 0 && current.ibeScore < floorMinScore[current.earnedFloor];

  const pillarDeltas = PILLARS.map((p) => {
    const prevPts = previous.pillarPoints[p.id] ?? 0;
    const currPts = current.pillarPoints[p.id] ?? 0;
    return {
      pillarId: p.id,
      name: p.shortName,
      previousPoints: prevPts,
      currentPoints: currPts,
      delta: Math.round((currPts - prevPts) * 10) / 10,
    };
  });

  return {
    previous,
    current,
    ibeDelta,
    truthIndexDelta,
    gapsClosed,
    verifiedDelta,
    floorPromotedTo,
    floorHeldOnDrop,
    pillarDeltas,
  };
}

/**
 * Evaluates whether a Today's Act is Done for its current rhythm window, Due now, or Overdue.
 */
export function evaluateActStatus(
  act: TodaysAct,
  now: Date = new Date()
): { status: 'done' | 'due' | 'overdue'; daysSinceLast: number | null } {
  if (!act.lastCompletedAt) {
    return { status: 'due', daysSinceLast: null };
  }
  const lastMs = Date.parse(act.lastCompletedAt);
  if (Number.isNaN(lastMs)) {
    return { status: 'due', daysSinceLast: null };
  }

  const daysSince = Math.floor((now.getTime() - lastMs) / (24 * 60 * 60 * 1000));
  const windowDays = act.rhythm === 'daily' ? 1 : act.rhythm === 'weekly' ? 7 : 30;

  if (daysSince < windowDays) {
    return { status: 'done', daysSinceLast: Math.max(0, daysSince) };
  }
  if (daysSince <= windowDays + 2) {
    return { status: 'due', daysSinceLast: daysSince };
  }
  return { status: 'overdue', daysSinceLast: daysSince };
}

/**
 * Evaluates a Rule Register entry's renewal status (active / due_soon within 30 days / overdue / undated).
 */
export function evaluateRuleRenewalStatus(
  entry: RuleRegisterEntry,
  now: Date = new Date()
): { status: 'active' | 'due_soon' | 'overdue' | 'no_renewal'; daysUntil: number | null } {
  if (!entry.renewalDate) {
    return { status: 'no_renewal', daysUntil: null };
  }
  const targetMs = Date.parse(`${entry.renewalDate}T00:00:00Z`);
  if (Number.isNaN(targetMs)) {
    return { status: 'no_renewal', daysUntil: null };
  }
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysUntil = Math.round((targetMs - todayUtc) / (24 * 60 * 60 * 1000));
  if (daysUntil < 0) return { status: 'overdue', daysUntil };
  if (daysUntil <= 30) return { status: 'due_soon', daysUntil };
  return { status: 'active', daysUntil };
}

function parseHexToRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  return [
    parseInt(cleaned.slice(0, 2), 16),
    parseInt(cleaned.slice(2, 4), 16),
    parseInt(cleaned.slice(4, 6), 16),
  ];
}

/**
 * Weighted perceptual RGB distance (0..765). Under 135 indicates strong visual overlap.
 */
export function colorDistance(hexA: string, hexB: string): number {
  const a = parseHexToRgb(hexA);
  const b = parseHexToRgb(hexB);
  if (!a || !b) return 999;
  const rMean = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

export interface RivalColorAnalysis {
  crowdedRivals: Array<{ rivalName: string; rivalHex: string; distance: number }>;
  isDistinct: boolean;
  verdict: string;
  guidance: string;
}

/**
 * Book Tool: Rival Color Map (SRS Ch. 38 — renamed from trademarked third-party title).
 * Deterministic palette crowding evaluator comparing your primary color against named rivals.
 */
export function evaluateRivalColorMap(bookTools: BookToolsData): RivalColorAnalysis {
  const crowdedRivals: Array<{ rivalName: string; rivalHex: string; distance: number }> = [];

  for (const rival of bookTools.rivals) {
    const distPrimary = colorDistance(bookTools.brandPrimaryHex, rival.primaryHex);
    const distSecondary = colorDistance(bookTools.brandPrimaryHex, rival.secondaryHex);
    const closest = Math.min(distPrimary, distSecondary);
    if (closest < 135) {
      crowdedRivals.push({
        rivalName: rival.name,
        rivalHex: distPrimary <= distSecondary ? rival.primaryHex : rival.secondaryHex,
        distance: Math.round(closest),
      });
    }
  }

  if (bookTools.rivals.length === 0) {
    return {
      crowdedRivals: [],
      isDistinct: true,
      verdict: 'Add at least two local rivals to test your color territory.',
      guidance:
        'Pick the main color customers notice on each nearby competitor sign, menu, or website.',
    };
  }

  if (crowdedRivals.length === 0) {
    return {
      crowdedRivals: [],
      isDistinct: true,
      verdict: 'Open color territory — your main brand color stands clearly apart from listed rivals.',
      guidance:
        'Keep using this primary color consistently on signs, avatars, and confirmations so regulars recognize you from a distance.',
    };
  }

  const names = crowdedRivals.map((c) => c.rivalName).join(', ');
  return {
    crowdedRivals,
    isDistinct: false,
    verdict: `Visual overlap spotted with ${names}.`,
    guidance:
      'Your main color sits close to a nearby competitor. Either pair it with a sharper contrasting accent color or shift your primary tone into open space on the street and in search listings.',
  };
}

export const DEFAULT_BOOK_TOOLS: BookToolsData = {
  brandPrimaryHex: '#9E472A',
  brandSecondaryHex: '#3B5D4A',
  brandAccentHex: '#E8D8C3',
  rivals: [],
};

/**
 * Stage 2 Sprout Floor Missions (SRS Ch. 14 & Ch. 38).
 * Kept cleanly separate from the 85-part Seed catalog so Seed Ch. 37 calibration stays exact.
 */
export const SPROUT_CATALOG: SproutItemTemplate[] = [
  {
    id: 'sp1-01',
    floor: 'sprout',
    pillarId: 'core_story',
    subSection: 'Positioning Depth',
    kind: 'question',
    title: 'Three-point customer proof story',
    prompt: 'Write three specific moments where a real customer chose you over a nearby alternative, and why.',
    howToProve: 'Link to published customer reviews or a dated interview summary.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 5,
    effort: 2,
    whyItMatters: 'Moves your brand story from founder belief to repeatable buyer language.',
    firstMove: 'Pull three exact phrases customers used in reviews this quarter.',
    timeEstimate: '30 min',
  },
  {
    id: 'sp1-02',
    floor: 'sprout',
    pillarId: 'core_story',
    subSection: 'Known For Focus',
    kind: 'checklist',
    title: 'Aligned Known For themes across public bios',
    prompt: 'Do your website headline, map profile, and social bio all repeat the same 3 Known For themes?',
    howToProve: 'Attach a link to your updated homepage or public listing.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 4,
    effort: 2,
    whyItMatters: 'Consistent phrasing helps returning customers recommend you accurately.',
    firstMove: 'Compare your website headline and map bio side by side.',
    timeEstimate: '25 min',
  },
  {
    id: 'sp2-01',
    floor: 'sprout',
    pillarId: 'visual_identity',
    subSection: 'Distinctive Territory',
    kind: 'checklist',
    title: 'Rival color map verified in the field',
    prompt: 'Have you mapped at least 3 nearby rivals in Book Tools and confirmed your primary color stands apart?',
    howToProve: 'Attach a photo or link showing your color palette in use.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 365,
    impact: 4,
    effort: 2,
    whyItMatters: 'Prevents blending into surrounding storefronts and crowded search thumbnails.',
    firstMove: 'Record 3 rival primary colors in Book Tools > Rival Color Map.',
    timeEstimate: '20 min',
  },
  {
    id: 'sp2-02',
    floor: 'sprout',
    pillarId: 'visual_identity',
    subSection: 'Asset Library',
    kind: 'checklist',
    title: 'Shared Brand Kit folder for team and printers',
    prompt: 'Can your helper or local printer grab current logos, hex colors, and seasonal photos from one tidy folder?',
    howToProve: 'Link to your organized shared brand folder or upload the index.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 365,
    impact: 4,
    effort: 2,
    whyItMatters: 'Stops old stretched logos and mismatched menus from creeping back in.',
    firstMove: 'Place SVG logo, hex sheet, and 10 best photos in one dated folder.',
    timeEstimate: '40 min',
  },
  {
    id: 'sp3-01',
    floor: 'sprout',
    pillarId: 'product_experience',
    subSection: 'Signature Moment',
    kind: 'question',
    title: 'Named signature arrival or unboxing ritual',
    prompt: 'What is the one small, repeatable signature moment customers photograph or mention to friends?',
    howToProve: 'Attach a photo of the moment or a customer mention.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 5,
    effort: 3,
    whyItMatters: 'Turns ordinary satisfaction into unprompted word of mouth.',
    firstMove: 'Write the 3-step checklist so every shift delivers it the same way.',
    timeEstimate: '35 min',
  },
  {
    id: 'sp3-02',
    floor: 'sprout',
    pillarId: 'product_experience',
    subSection: 'Quality Rhythm',
    kind: 'checklist',
    title: 'Quarterly friction audit from customer notes',
    prompt: 'Have you logged and fixed the top 2 recurring complaints from the last 90 days?',
    howToProve: 'Upload your quarterly fix note or before/after check.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 90,
    impact: 5,
    effort: 3,
    whyItMatters: 'Closes the gap between what your brand promises and what buyers feel.',
    firstMove: 'List the last 10 pieces of feedback and circle the top 2 repeats.',
    timeEstimate: '45 min',
  },
  {
    id: 'sp4-01',
    floor: 'sprout',
    pillarId: 'market_plan',
    subSection: 'Direct Share',
    kind: 'question',
    title: '90-day direct channel target tracked monthly',
    prompt: 'What percentage of orders or bookings came direct this month compared with 90 days ago?',
    howToProve: 'Attach a simple monthly tally sheet or booking summary export.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 90,
    impact: 5,
    effort: 2,
    whyItMatters: 'Protects margin and builds a direct relationship you own.',
    firstMove: 'Count direct vs. intermediary sales from the last 30 days.',
    timeEstimate: '30 min',
  },
  {
    id: 'sp4-02',
    floor: 'sprout',
    pillarId: 'market_plan',
    subSection: 'Repeat Habit',
    kind: 'checklist',
    title: 'Opt-in seasonal invitation sent to past customers',
    prompt: 'Have you sent at least one helpful, non-spammy seasonal update to opted-in regulars?',
    howToProve: 'Attach a copy or screenshot of your seasonal note.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 120,
    impact: 4,
    effort: 2,
    whyItMatters: 'Keeping regulars warm costs far less than chasing cold clicks.',
    firstMove: 'Draft a short 120-word seasonal note with one clear direct link.',
    timeEstimate: '35 min',
  },
  {
    id: 'sp5-01',
    floor: 'sprout',
    pillarId: 'technology',
    subSection: 'Public Speed & Clarity',
    kind: 'checklist',
    title: 'Clean Brand Cite check with zero missing basics',
    prompt: 'Did your latest Brand Cite check confirm HTTPS, mobile viewport, page title, privacy link, and contact details?',
    howToProve: 'Run Brand Cite and confirm your verified website signals.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 90,
    impact: 4,
    effort: 2,
    whyItMatters: 'Eliminates silent technical drop-offs before visitors even contact you.',
    firstMove: 'Run a fresh Brand Cite check on your live homepage URL.',
    timeEstimate: '20 min',
  },
  {
    id: 'sp5-02',
    floor: 'sprout',
    pillarId: 'technology',
    subSection: 'Structured Operations',
    kind: 'checklist',
    title: 'Automated inquiry or booking confirmation message',
    prompt: 'Does every new inquiry or order receive a clear, branded confirmation with timing and direct contact?',
    howToProve: 'Attach a sample confirmation message or link.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 4,
    effort: 3,
    whyItMatters: 'Reassures new customers immediately and cuts repetitive back-and-forth.',
    firstMove: 'Write one warm template and test it on your own email/phone.',
    timeEstimate: '30 min',
  },
  {
    id: 'sp6-01',
    floor: 'sprout',
    pillarId: 'brand_activation',
    subSection: 'Local Partnerships',
    kind: 'question',
    title: 'Two active neighborhood or peer partnerships',
    prompt: 'Which two complementary local businesses actively recommend your brand (and receive referrals back)?',
    howToProve: 'Attach a photo of the co-created card, link, or partner note.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 4,
    effort: 3,
    whyItMatters: 'Borrows real local trust instead of relying solely on paid ads.',
    firstMove: 'Visit two non-competing neighbors who serve the same customers.',
    timeEstimate: '45 min',
  },
  {
    id: 'sp6-02',
    floor: 'sprout',
    pillarId: 'brand_activation',
    subSection: 'Proof Publishing',
    kind: 'checklist',
    title: 'Monthly review-to-story highlight routine',
    prompt: 'Do you publish at least one permission-backed customer story or review highlight each month?',
    howToProve: 'Link to your most recent published customer highlight.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 90,
    impact: 4,
    effort: 2,
    whyItMatters: 'Shows living proof that your promise still holds today.',
    firstMove: 'Ask one happy regular for permission to quote two sentences.',
    timeEstimate: '20 min',
  },
  {
    id: 'sp7-01',
    floor: 'sprout',
    pillarId: 'team_branding',
    subSection: 'Living Habits',
    kind: 'checklist',
    title: 'Active weekly Today’s Acts rhythm with team proof',
    prompt: 'Are at least two recurring Today’s Acts assigned and completed with proof in Keeping It Up?',
    howToProve: 'Log two proof-backed completions in Keeping It Up > Today’s Acts.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 60,
    impact: 5,
    effort: 2,
    whyItMatters: 'Turns brand standards into a calm weekly habit rather than a one-time audit.',
    firstMove: 'Assign one weekly quality act to your team in Keeping It Up.',
    timeEstimate: '20 min',
  },
  {
    id: 'sp7-02',
    floor: 'sprout',
    pillarId: 'team_branding',
    subSection: 'Onboarding',
    kind: 'checklist',
    title: 'Shadow-shift checklist for every new helper',
    prompt: 'Does every new team member walk through your Brand Story Card and daily checklists in their first week?',
    howToProve: 'Attach your 1-page first-week onboarding sheet.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 4,
    effort: 3,
    whyItMatters: 'Keeps quality steady when busy seasons require extra hands.',
    firstMove: 'Turn your top 5 daily habits into a printable 1-page welcome sheet.',
    timeEstimate: '40 min',
  },
  {
    id: 'sp8-01',
    floor: 'sprout',
    pillarId: 'security_trust',
    subSection: 'Rule Register',
    kind: 'checklist',
    title: 'Active Rule Register with renewal reminders',
    prompt: 'Are your domain renewal, business registration, and core safety or policy dates tracked in the Rule Register?',
    howToProve: 'Confirm at least 3 dated entries in Keeping It Up > Rule Register.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 5,
    effort: 2,
    whyItMatters: 'Prevents sudden domain lapses, expired permits, or forgotten safety checks.',
    firstMove: 'Enter your domain renewal date and primary permit date in Rule Register.',
    timeEstimate: '25 min',
  },
  {
    id: 'sp8-02',
    floor: 'sprout',
    pillarId: 'security_trust',
    subSection: 'Continuity',
    kind: 'checklist',
    title: 'Tested 90-day Brand Heart & asset recovery check',
    prompt: 'Have you exported your Brand Heart JSON and verified a backup copy opens cleanly on another device?',
    howToProve: 'Record the date and location of your last verified backup test.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 90,
    impact: 4,
    effort: 1,
    whyItMatters: 'Guarantees your business never loses its brand files or customer trust assets.',
    firstMove: 'Download your Brand Heart JSON from Share & Export and store a copy safely.',
    timeEstimate: '15 min',
  },
];

export function getSproutItemsByPillar(pillarId: PillarId): SproutItemTemplate[] {
  return SPROUT_CATALOG.filter((item) => item.pillarId === pillarId);
}
