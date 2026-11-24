import { getEffectiveFactTag, getPartState, PILLARS } from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';
import { evaluateActStatus, evaluateRuleRenewalStatus } from './stage2.ts';
import type {
  AgencyPrivateConsent,
  AiPlugConfig,
  BrandScoreSummary,
  BrandWorkspace,
  InsideCheckResponse,
  JoistRuleFinding,
  PillarId,
  PublicMentionEntry,
  RivalKind,
  RivalProfile,
  ScanFinding,
  ShareSnapshot,
  StarItemTemplate,
} from './types.ts';

// --- 1. Rivals Side-by-Side Comparison (SRS Ch. 30 & FR-WAT-004) ---

export interface RivalCriterionDef {
  key: string;
  label: string;
  pillarId: PillarId;
  description: string;
}

/**
 * Fixed public-only comparison points (1 to 10 scale).
 * Strictly excludes any security findings about rivals (SRS Ch. 30, FR-WAT-004).
 */
export const RIVAL_CRITERIA: RivalCriterionDef[] = [
  {
    key: 'story_clarity',
    label: 'Brand promise clarity',
    pillarId: 'core_story',
    description: 'How clearly a first-time visitor understands what the brand stands for.',
  },
  {
    key: 'distinct_voice',
    label: 'Distinctive voice & tone',
    pillarId: 'core_story',
    description: 'Whether headlines, captions, and replies sound human and unmistakable.',
  },
  {
    key: 'visual_consistency',
    label: 'Visual & color consistency',
    pillarId: 'visual_identity',
    description: 'How consistently logo, colors, typography, and real photos hold together.',
  },
  {
    key: 'photo_proof',
    label: 'Real daylight photography',
    pillarId: 'visual_identity',
    description: 'Authentic, clear visuals of the actual space, product, or service.',
  },
  {
    key: 'offer_clarity',
    label: 'Clear pricing & offer details',
    pillarId: 'product_experience',
    description: 'Ease of understanding what is included before reaching out or buying.',
  },
  {
    key: 'customer_experience',
    label: 'Visible customer care',
    pillarId: 'product_experience',
    description: 'Consistency of arrival, delivery, or checkout proof mentioned by customers.',
  },
  {
    key: 'direct_booking',
    label: 'Direct discovery & action path',
    pillarId: 'market_plan',
    description: 'How effortlessly a visitor finds hours, directions, and a direct booking or contact step.',
  },
  {
    key: 'mobile_experience',
    label: 'Mobile website readability',
    pillarId: 'technology',
    description: 'Fast-loading, readable mobile pages with working direct links.',
  },
  {
    key: 'review_responsiveness',
    label: 'Review replies & community rhythm',
    pillarId: 'brand_activation',
    description: 'Warm, timely replies to public feedback and steady seasonal updates.',
  },
  {
    key: 'public_transparency',
    label: 'Public policies & contact openness',
    pillarId: 'security_trust',
    description: 'Visible public address, refund/cancellation terms, and plain contact options (never security internals).',
  },
];

export const RIVAL_KIND_LABELS: Record<RivalKind, { label: string; hint: string }> = {
  market_leader: {
    label: 'Market leader',
    hint: 'Established player your customers already compare you against.',
  },
  inspirer: {
    label: 'Inspirer',
    hint: 'A standout brand worth learning from, even outside your street.',
  },
  herring: {
    label: 'Herring',
    hint: 'A noisy lookalike or shortcut rival whose path you intentionally avoid.',
  },
};

export interface RivalLeadGap {
  rivalId: string;
  rivalName: string;
  rivalKind: RivalKind;
  criterionKey: string;
  criterionLabel: string;
  pillarId: PillarId;
  brandScore: number;
  rivalScore: number;
  gap: number;
  source: 'verified' | 'self_reported';
}

/**
 * Computes the brand's own 1..10 baseline on each rival criterion from live pillar ratings.
 */
export function getBrandCriterionBaseline(
  score: BrandScoreSummary,
  pillarId: PillarId
): number {
  const pillar = score.pillars.find((p) => p.pillarId === pillarId);
  if (!pillar) return 5;
  return Math.max(1, Math.min(10, Math.round(pillar.rating * 10) / 10));
}

/**
 * Finds every point where a rival leads the brand so it can become a ranked Plan step (SRS Ch. 30).
 */
export function findRivalLeads(
  rivals: RivalProfile[],
  score: BrandScoreSummary
): RivalLeadGap[] {
  const leads: RivalLeadGap[] = [];
  for (const rival of rivals) {
    for (const crit of RIVAL_CRITERIA) {
      const entry = rival.scores[crit.key];
      if (!entry) continue;
      const brandScore = getBrandCriterionBaseline(score, crit.pillarId);
      const gap = Math.round((entry.score - brandScore) * 10) / 10;
      if (gap > 0.3) {
        leads.push({
          rivalId: rival.id,
          rivalName: rival.name,
          rivalKind: rival.kind,
          criterionKey: crit.key,
          criterionLabel: crit.label,
          pillarId: crit.pillarId,
          brandScore,
          rivalScore: entry.score,
          gap,
          source: entry.source,
        });
      }
    }
  }
  return leads.sort((a, b) => b.gap - a.gap);
}

/**
 * SRS Ch. 30 / FR-WAT-004: Nothing about the security of a rival is ever stored or shown.
 * Strips HTTPS / security / privacy internal scan signals before attaching public info to a rival.
 */
export function sanitizePublicRivalScanFindings(findings: ScanFinding[]): {
  summary: string;
  suggestedScores: Record<string, { score: number; source: 'verified'; note: string }>;
} {
  const allowedKeys = new Set([
    'website_live',
    'mobile_viewport',
    'page_title_meta',
    'contact_visible',
    'favicon_present',
    'social_or_cta',
  ]);
  const safeFindings = findings.filter((f) => allowedKeys.has(f.signalKey));
  const foundCount = safeFindings.filter((f) => f.status === 'found').length;
  const summary =
    safeFindings.length > 0
      ? `Public scan observed ${foundCount} of ${safeFindings.length} visible presentation & contact signals (security checks excluded per BrandJoist rules).`
      : 'Public page checked (non-security presentation signals only).';

  const suggestedScores: Record<string, { score: number; source: 'verified'; note: string }> = {};
  const mobile = safeFindings.find((f) => f.signalKey === 'mobile_viewport');
  if (mobile) {
    suggestedScores.mobile_experience = {
      score: mobile.status === 'found' ? 8 : 4,
      source: 'verified',
      note: mobile.summary,
    };
  }
  const titleMeta = safeFindings.find((f) => f.signalKey === 'page_title_meta');
  if (titleMeta) {
    suggestedScores.story_clarity = {
      score: titleMeta.status === 'found' ? 8 : titleMeta.status === 'warning' ? 5 : 3,
      source: 'verified',
      note: titleMeta.summary,
    };
  }
  const contactOrCta = safeFindings.find(
    (f) => f.signalKey === 'social_or_cta' || f.signalKey === 'contact_visible'
  );
  if (contactOrCta) {
    suggestedScores.direct_booking = {
      score: contactOrCta.status === 'found' ? 8 : 4,
      source: 'verified',
      note: contactOrCta.summary,
    };
  }

  return { summary, suggestedScores };
}

// --- 2. Listening, Reviews & Fairness Rules (SRS Ch. 20, Ch. 60 & Ch. 73) ---

export interface RepeatingComplaintPattern {
  theme: string;
  pillarId: PillarId;
  count: number;
  unrepliedCount: number;
  mentionIds: string[];
  hasPlanAction: boolean;
}

export interface ReviewFairnessSummary {
  totalMentions: number;
  ratedCount: number;
  averageRating: number | null;
  repliedCount: number;
  unrepliedCount: number;
  isolatedOneStarOutliers: PublicMentionEntry[];
  repeatingPatterns: RepeatingComplaintPattern[];
}

/**
 * SRS Ch. 20 & Ch. 60 Review Rules:
 * - "One bad day is not a pattern": an isolated 1-star review whose theme does not repeat
 *   is flagged as a protected outlier so it never unfairly drags down a brand score alone.
 * - 2+ low-rating mentions (<= 3 stars) on the same theme form a repeating pattern that
 *   triggers a Joist Rule and should become a Plan step.
 */
export function evaluateReviewsAndMentions(
  mentions: PublicMentionEntry[],
  customPlanSteps: BrandWorkspace['customPlanSteps']
): ReviewFairnessSummary {
  const rated = mentions.filter((m) => typeof m.rating === 'number');
  const averageRating =
    rated.length > 0
      ? Math.round((rated.reduce((sum, m) => sum + (m.rating ?? 0), 0) / rated.length) * 10) / 10
      : null;

  const repliedCount = mentions.filter((m) => m.replied).length;
  const unrepliedCount = mentions.length - repliedCount;

  // Group low-rated complaints (rating <= 3) by normalized theme
  const lowByTheme = new Map<string, PublicMentionEntry[]>();
  for (const m of mentions) {
    if (typeof m.rating === 'number' && m.rating <= 3) {
      const key = m.theme.trim().toLowerCase();
      if (!key) continue;
      const list = lowByTheme.get(key) ?? [];
      list.push(m);
      lowByTheme.set(key, list);
    }
  }

  const repeatingPatterns: RepeatingComplaintPattern[] = [];
  const isolatedOneStarOutliers: PublicMentionEntry[] = [];

  for (const [, entries] of lowByTheme.entries()) {
    if (entries.length >= 2) {
      const themeLabel = entries[0].theme;
      const normalized = themeLabel.toLowerCase();
      const hasPlanAction =
        entries.some((e) => e.sentToPlan) ||
        customPlanSteps.some(
          (step) =>
            step.title.toLowerCase().includes(normalized) ||
            step.whyItMatters.toLowerCase().includes(normalized)
        );
      repeatingPatterns.push({
        theme: themeLabel,
        pillarId: entries[0].pillarId,
        count: entries.length,
        unrepliedCount: entries.filter((e) => !e.replied).length,
        mentionIds: entries.map((e) => e.id),
        hasPlanAction,
      });
    } else if (entries.length === 1 && entries[0].rating === 1) {
      isolatedOneStarOutliers.push(entries[0]);
    }
  }

  repeatingPatterns.sort((a, b) => b.count - a.count);

  return {
    totalMentions: mentions.length,
    ratedCount: rated.length,
    averageRating,
    repliedCount,
    unrepliedCount,
    isolatedOneStarOutliers,
    repeatingPatterns,
  };
}

// --- 3. Inside Check (Anonymous Staff Survey) & Four Mirrors (SRS Ch. 20) ---

export interface InsideCheckSummary {
  responseCount: number;
  promiseClarityAvg: number | null; // 1..5
  prideAvg: number | null; // 1..5
  toolsMatchAvg: number | null; // 1..5
  overallStaffScore10: number | null; // 0..10 scale for comparison with Owner view
  ownerTeamRating10: number;
  ownerVsStaffGap: number | null; // positive means owner rates higher than staff feel
  divergenceDetected: boolean;
}

export function evaluateInsideCheck(
  responses: InsideCheckResponse[],
  score: BrandScoreSummary
): InsideCheckSummary {
  const teamPillar = score.pillars.find((p) => p.pillarId === 'team_branding');
  const ownerTeamRating10 = teamPillar ? Math.round(teamPillar.rating * 10) / 10 : 5;

  if (responses.length === 0) {
    return {
      responseCount: 0,
      promiseClarityAvg: null,
      prideAvg: null,
      toolsMatchAvg: null,
      overallStaffScore10: null,
      ownerTeamRating10,
      ownerVsStaffGap: null,
      divergenceDetected: false,
    };
  }

  const avg = (vals: number[]) =>
    Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;

  const promiseClarityAvg = avg(responses.map((r) => r.promiseClarity));
  const prideAvg = avg(responses.map((r) => r.prideScore));
  const toolsMatchAvg = avg(responses.map((r) => r.toolsMatchPromise));
  const overallStaffScore10 = Math.round(((promiseClarityAvg + prideAvg + toolsMatchAvg) / 3) * 2 * 10) / 10;
  const ownerVsStaffGap = Math.round((ownerTeamRating10 - overallStaffScore10) * 10) / 10;

  // Divergence fires if staff average is <= 6.2/10 OR staff feel >= 1.5 points lower than owner's recorded rating
  const divergenceDetected = overallStaffScore10 <= 6.2 || ownerVsStaffGap >= 1.5;

  return {
    responseCount: responses.length,
    promiseClarityAvg,
    prideAvg,
    toolsMatchAvg,
    overallStaffScore10,
    ownerTeamRating10,
    ownerVsStaffGap,
    divergenceDetected,
  };
}

export interface FourMirrorCard {
  id: 'owner' | 'staff' | 'customers' | 'data';
  title: string;
  sourceLabel: string;
  headline: string;
  detail: string;
  status: 'aligned' | 'gap' | 'waiting';
}

export function buildFourMirrorsSummary(
  workspace: BrandWorkspace,
  score: BrandScoreSummary
): FourMirrorCard[] {
  const outside = workspace.outsideProof;
  const reviews = evaluateReviewsAndMentions(outside?.mentions ?? [], workspace.customPlanSteps);
  const inside = evaluateInsideCheck(outside?.insideChecks ?? [], score);
  const ghostVisits = (outside?.ghostBuyerVisits ?? []).filter((v) => !v.isRival);
  const scanFindings = workspace.lastScan?.findings ?? [];
  const scanFound = scanFindings.filter((f) => f.status === 'found').length;

  return [
    {
      id: 'owner',
      title: 'The owner says',
      sourceLabel: 'Brand Heart missions',
      headline: `${score.totalPresentFacts} facts recorded (${score.totalVerifiedFacts} proven)`,
      detail: `Live IBE Score ${score.ibeScore.toFixed(1)} · Truth Index ${score.truthIndex.toFixed(1)}%.`,
      status: score.truthIndex >= 50 ? 'aligned' : 'gap',
    },
    {
      id: 'staff',
      title: 'The staff say',
      sourceLabel: 'Anonymous Inside Check',
      headline:
        inside.responseCount > 0 && inside.overallStaffScore10 !== null
          ? `${inside.overallStaffScore10.toFixed(1)}/10 across ${inside.responseCount} anonymous ${inside.responseCount === 1 ? 'reply' : 'replies'}`
          : 'No Inside Check replies yet',
      detail:
        inside.responseCount > 0
          ? inside.divergenceDetected
            ? 'Staff describe a gap between the brand promise and everyday tools or clarity.'
            : 'Staff answers align closely with the promise written in the Brand Heart.'
          : 'Collect short anonymous staff answers to verify whether the team believes the brand.',
      status:
        inside.responseCount === 0
          ? 'waiting'
          : inside.divergenceDetected
            ? 'gap'
            : 'aligned',
    },
    {
      id: 'customers',
      title: 'Customers say',
      sourceLabel: 'Reviews & Ghost Buyer visits',
      headline:
        reviews.averageRating !== null
          ? `${reviews.averageRating.toFixed(1)}/5 avg (${reviews.totalMentions} mentions · ${ghostVisits.length} visit${ghostVisits.length === 1 ? '' : 's'})`
          : ghostVisits.length > 0
            ? `${ghostVisits.length} Ghost Buyer visit${ghostVisits.length === 1 ? '' : 's'} logged`
            : 'No customer proof logged yet',
      detail:
        reviews.repeatingPatterns.length > 0
          ? `${reviews.repeatingPatterns.length} repeating theme${reviews.repeatingPatterns.length === 1 ? '' : 's'} spotted (isolated 1-star outliers protected).`
          : reviews.totalMentions > 0
            ? 'No repeating complaint patterns active right now.'
            : 'Log public reviews or an ordinary-customer Ghost Buyer check in Outside Proof.',
      status:
        reviews.totalMentions === 0 && ghostVisits.length === 0
          ? 'waiting'
          : reviews.repeatingPatterns.length > 0
            ? 'gap'
            : 'aligned',
    },
    {
      id: 'data',
      title: 'The data says',
      sourceLabel: 'Public Presence Scan',
      headline:
        scanFindings.length > 0
          ? `${scanFound} of ${scanFindings.length} live public signals verified`
          : 'No live public website scan saved yet',
      detail: workspace.lastScan
        ? `Last scanned ${workspace.lastScan.finalUrl} on ${workspace.lastScan.scannedAt.slice(0, 10)}.`
        : 'Run Public Scan to compare your live website against your Brand Heart claims.',
      status:
        scanFindings.length === 0
          ? 'waiting'
          : scanFound >= Math.ceil(scanFindings.length * 0.7)
            ? 'aligned'
            : 'gap',
    },
  ];
}

// --- 4. Cross-Pillar Joist Rules (SRS Appendix C) ---

export function evaluateJoistRules(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  now: Date = new Date()
): JoistRuleFinding[] {
  const findings: JoistRuleFinding[] = [];
  const outside = workspace.outsideProof;
  const reviews = evaluateReviewsAndMentions(outside?.mentions ?? [], workspace.customPlanSteps);
  const inside = evaluateInsideCheck(outside?.insideChecks ?? [], score);
  const rivalLeads = findRivalLeads(workspace.rivals ?? [], score);

  // Rule 1: Brand Story & Trust — A core value or promise has no linked proof
  const promiseRec = workspace.items['p1-04'];
  const promiseTag = getEffectiveFactTag(promiseRec, now);
  if (promiseRec && promiseRec.answer.trim() && promiseTag !== 'verified') {
    findings.push({
      id: 'joist-promise-no-proof',
      title: 'Brand promise has no linked proof yet',
      pillars: ['core_story', 'security_trust'],
      severity: 'attention',
      plainMessage:
        'You wrote a clear brand promise in Core Story, but no outside proof link or file backs it up yet.',
      recommendedMove:
        'Attach a public page, guest review, or photo record to your Brand Promise item in Core Story.',
      targetPillarId: 'core_story',
    });
  }

  // Rule 2: Trust, Product & Market Plan — Repeating complaint with no action in Plan
  for (const pattern of reviews.repeatingPatterns) {
    if (!pattern.hasPlanAction) {
      findings.push({
        id: `joist-repeat-${pattern.theme.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        title: `Repeating feedback on "${pattern.theme}"`,
        pillars: ['security_trust', 'product_experience', 'market_plan'],
        severity: 'warning',
        plainMessage: `Customers mentioned "${pattern.theme}" ${pattern.count} times (${pattern.unrepliedCount} still waiting for a reply), and no Plan step tracks the fix yet.`,
        recommendedMove:
          'Turn this repeating complaint into a ranked Plan step and reply publicly once the root cause is fixed.',
        targetPillarId: pattern.pillarId,
      });
    }
  }

  // Rule 3: Team Branding & Product — Staff answers differ from the owner's view (Case 2)
  if (inside.divergenceDetected) {
    findings.push({
      id: 'joist-staff-owner-gap',
      title: 'Staff Inside Check differs from the Brand Heart',
      pillars: ['team_branding', 'product_experience'],
      severity: 'warning',
      plainMessage: `Anonymous staff replies average ${inside.overallStaffScore10?.toFixed(1)}/10 on clarity, pride, and daily tools, while Team Branding is recorded at ${inside.ownerTeamRating10.toFixed(1)}/10.`,
      recommendedMove:
        'Hold a calm 15-minute team check-in focused on one daily friction point before launching new promotions.',
      targetPillarId: 'team_branding',
    });
  }

  // Rule 4: Market Plan & Core Story — Rival leads on a point where brand is weaker
  const topRivalLead = rivalLeads.find((l) => l.rivalKind !== 'herring' && l.gap >= 1.5);
  if (topRivalLead) {
    findings.push({
      id: `joist-rival-lead-${topRivalLead.criterionKey}`,
      title: `${topRivalLead.rivalName} leads on ${topRivalLead.criterionLabel.toLowerCase()}`,
      pillars: ['market_plan', topRivalLead.pillarId],
      severity: 'attention',
      plainMessage: `Your rival leads by ${topRivalLead.gap.toFixed(1)} points (${topRivalLead.rivalScore}/10 vs ${topRivalLead.brandScore}/10) on ${topRivalLead.criterionLabel}.`,
      recommendedMove:
        'Send this rival gap to your Plan so your Brand Promise and proof answer it directly.',
      targetPillarId: topRivalLead.pillarId,
    });
  }

  // Rule 5: Trust & Everything Else — Trust lags while activation or perception pushes ahead
  if (score.balance.warning && score.balance.weakestForce === 'trust') {
    findings.push({
      id: 'joist-trust-foundation',
      title: 'Trust is the foundation — strengthen it before spending more',
      pillars: ['security_trust', 'brand_activation'],
      severity: 'warning',
      plainMessage: `Trust (${score.balance.trustPct.toFixed(1)}%) is lagging behind your other forces. Promoting harder before closing Trust gaps makes growth leak.`,
      recommendedMove:
        'Verify your refund policy, contact details, and Team Branding habits before scaling campaigns.',
      targetPillarId: 'security_trust',
    });
  }

  // Rule 6: Brand Story, Technology & Team — Unreplied public reviews while promising warmth/responsiveness
  if (reviews.unrepliedCount >= 2) {
    findings.push({
      id: 'joist-unreplied-reviews',
      title: 'Public reviews are waiting for a reply',
      pillars: ['brand_activation', 'team_branding'],
      severity: 'attention',
      plainMessage: `${reviews.unrepliedCount} logged public reviews have no recorded reply yet. Warm, steady replies are visible proof of your promise.`,
      recommendedMove:
        'Reply plainly in Outside Proof and log the reply link so your Brand Heart records the act.',
      targetPillarId: 'brand_activation',
    });
  }

  return findings;
}

// --- 5. Watch & Message Reminders Digest (SRS Ch. 60) ---

export interface WatchAlertItem {
  id: string;
  kind: 'expired_proof' | 'overdue_act' | 'rule_due' | 'repeating_review';
  title: string;
  detail: string;
  pillarId: PillarId;
  severity: 'warning' | 'attention';
}

export function buildWatchAlerts(
  workspace: BrandWorkspace,
  now: Date = new Date()
): WatchAlertItem[] {
  const alerts: WatchAlertItem[] = [];

  // 1. Expired or grace-window proof items
  for (const tmpl of SEED_CATALOG) {
    const rec = workspace.items[tmpl.id];
    if (!rec || rec.notForUs) continue;
    if (getPartState(rec, now) === 'expired') {
      alerts.push({
        id: `watch-exp-${tmpl.id}`,
        kind: 'expired_proof',
        title: `Proof expired: ${tmpl.title}`,
        detail: 'Upload or link fresh proof so this fact counts as Verified again.',
        pillarId: tmpl.pillarId,
        severity: 'warning',
      });
    }
  }

  // 2. Overdue Today's Acts
  for (const act of workspace.todaysActs ?? []) {
    const actEval = evaluateActStatus(act, now);
    if (actEval.status === 'overdue') {
      const daysLabel =
        actEval.daysSinceLast !== null
          ? `Last completed ${actEval.daysSinceLast} days ago`
          : 'Not completed yet';
      alerts.push({
        id: `watch-act-${act.id}`,
        kind: 'overdue_act',
        title: `Overdue ${act.rhythm} act: ${act.title}`,
        detail: `${daysLabel} · Assigned to ${act.assignee}.`,
        pillarId: act.pillarId,
        severity: 'attention',
      });
    }
  }

  // 3. Overdue or due-soon Rule Register items
  for (const rule of workspace.ruleRegister ?? []) {
    const ruleEval = evaluateRuleRenewalStatus(rule, now);
    if (ruleEval.status === 'overdue' || ruleEval.status === 'due_soon') {
      const timingLabel =
        ruleEval.status === 'overdue'
          ? `Past renewal date by ${Math.abs(ruleEval.daysUntil ?? 0)} days`
          : `Renewal due in ${ruleEval.daysUntil ?? 0} days`;
      alerts.push({
        id: `watch-rule-${rule.id}`,
        kind: 'rule_due',
        title: `${ruleEval.status === 'overdue' ? 'Overdue' : 'Due soon'} rule: ${rule.title}`,
        detail: `${timingLabel} · Check this item with your adviser.`,
        pillarId: rule.pillarId,
        severity: ruleEval.status === 'overdue' ? 'warning' : 'attention',
      });
    }
  }

  // 4. Repeating review patterns
  const reviews = evaluateReviewsAndMentions(
    workspace.outsideProof?.mentions ?? [],
    workspace.customPlanSteps
  );
  for (const pat of reviews.repeatingPatterns) {
    alerts.push({
      id: `watch-rev-${pat.theme.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      kind: 'repeating_review',
      title: `Repeating mention theme: ${pat.theme}`,
      detail: `${pat.count} low-rated mentions detected (${pat.unrepliedCount} unreplied).`,
      pillarId: pat.pillarId,
      severity: 'warning',
    });
  }

  return alerts;
}

// --- 6. AI Plug Level 1 — Read-Only Brand Heart Feed (SRS Ch. 29) ---

export function generateAiPlugKey(): string {
  const rand = () => Math.random().toString(36).slice(2, 10);
  return `bjplug_ro_${rand()}${rand()}`;
}

export interface AiPlugReadPayload {
  schema: 'brandjoist-ai-plug-v1';
  accessLevel: 'read_only';
  generatedAt: string;
  brand: {
    id: string;
    name: string;
    tagline: string;
    websiteUrl: string;
    brandType: string;
    earnedFloor: string;
    heartVersion: number;
    ibeScore: number;
    truthIndex: number;
    liveRangeLabel: string;
  };
  knownFor: Array<{ title: string; promiseLine: string; pillarId: PillarId }>;
  approvedVerifiedFacts: Array<{
    itemId: string;
    pillar: string;
    title: string;
    answer: string;
    factTag: 'verified';
    proofLabel?: string;
  }>;
  unprovenFactsWarning: Array<{
    itemId: string;
    pillar: string;
    title: string;
    answer: string;
    factTag: 'self_reported' | 'estimated';
    note: string;
  }>;
  todaysActs?: Array<{ title: string; rhythm: string; pillarId: PillarId }>;
  craftedSummaries?: Array<{ title: string; recipeId: string; heartVersionUsed: number }>;
  guardrails: string[];
}

/**
 * Strictly sanitizes Brand Heart for Level 1 Read-Only AI Plug (SRS Ch. 29):
 * - NEVER includes privateNote, ownerEmail, helperEmail, or private security/staff answers.
 * - Labels every single fact with its effective factTag so connected assistants distinguish verified vs unproven.
 */
export function buildAiPlugReadPayload(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  config?: AiPlugConfig,
  now: Date = new Date()
): AiPlugReadPayload {
  const approvedVerifiedFacts: AiPlugReadPayload['approvedVerifiedFacts'] = [];
  const unprovenFactsWarning: AiPlugReadPayload['unprovenFactsWarning'] = [];

  // Private security / staff internals excluded by default from AI Plug (SRS Ch. 29)
  const PRIVATE_EXCLUDED_ITEM_IDS = new Set(['p5-11', 'p8-01', 'p8-02', 'p8-05', 'p8-08', 'p7-04']);

  for (const tmpl of SEED_CATALOG) {
    if (PRIVATE_EXCLUDED_ITEM_IDS.has(tmpl.id)) continue;
    const rec = workspace.items[tmpl.id];
    if (!rec || rec.notForUs || !rec.answer.trim()) continue;
    const tag = getEffectiveFactTag(rec, now);
    if (tag === 'missing') continue;
    const pillar = PILLARS.find((p) => p.id === tmpl.pillarId)?.shortName ?? tmpl.pillarId;

    if (tag === 'verified') {
      approvedVerifiedFacts.push({
        itemId: tmpl.id,
        pillar,
        title: tmpl.title,
        answer: rec.answer.trim(),
        factTag: 'verified',
        proofLabel: rec.proof?.label,
      });
    } else {
      unprovenFactsWarning.push({
        itemId: tmpl.id,
        pillar,
        title: tmpl.title,
        answer: rec.answer.trim(),
        factTag: tag,
        note: 'Unproven claim — do not present as externally verified fact.',
      });
    }
  }

  return {
    schema: 'brandjoist-ai-plug-v1',
    accessLevel: 'read_only',
    generatedAt: now.toISOString(),
    brand: {
      id: workspace.id,
      name: workspace.name,
      tagline: workspace.tagline,
      websiteUrl: workspace.websiteUrl ?? '',
      brandType: workspace.brandType,
      earnedFloor: workspace.earnedFloor,
      heartVersion: workspace.heartVersion,
      ibeScore: score.ibeScore,
      truthIndex: score.truthIndex,
      liveRangeLabel: score.liveRangeLabel,
    },
    knownFor: (workspace.knownFor ?? []).slice(0, 3).map((k) => ({
      title: k.title,
      promiseLine: k.promiseLine,
      pillarId: k.pillarId,
    })),
    approvedVerifiedFacts,
    unprovenFactsWarning,
    todaysActs:
      config?.includeTodaysActs !== false
        ? (workspace.todaysActs ?? []).slice(0, 15).map((a) => ({
            title: a.title,
            rhythm: a.rhythm,
            pillarId: a.pillarId,
          }))
        : undefined,
    craftedSummaries:
      config?.includeCraftedItems !== false
        ? workspace.crafts.slice(0, 10).map((c) => ({
            title: c.title,
            recipeId: c.recipeId,
            heartVersionUsed: c.heartVersionUsed,
          }))
        : undefined,
    guardrails: [
      'Read-only Level 1 feed. External assistants cannot modify the Brand Heart or scores.',
      'Private notes, security/account inventories, and confidential staff records are strictly omitted.',
      'Never state claims from unprovenFactsWarning as verified facts.',
    ],
  };
}

// --- 7. Agency Private-Answer Consent & Share Expiry Helpers (SRS Ch. 28 & Ch. 31) ---

export function isAgencyPrivateConsentActive(
  consent?: AgencyPrivateConsent,
  now: Date = new Date()
): boolean {
  if (!consent || !consent.granted || consent.withdrawnAt) return false;
  if (consent.expiresAt) {
    const exp = Date.parse(consent.expiresAt);
    if (!Number.isNaN(exp) && exp < now.getTime()) return false;
  }
  return true;
}

export function isShareSnapshotExpired(
  snapshot: Pick<ShareSnapshot, 'expiresAt'>,
  now: Date = new Date()
): boolean {
  if (!snapshot.expiresAt) return false;
  const parsed = Date.parse(`${snapshot.expiresAt.slice(0, 10)}T23:59:59Z`);
  if (Number.isNaN(parsed)) return false;
  return parsed < now.getTime();
}

// --- 8. Star Floor Content Catalog (16 repeating-record topics across 8 pillars, SRS Ch. 14 & 38) ---

export const STAR_CATALOG: StarItemTemplate[] = [
  {
    id: 'st-p1-01',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'core_story',
    subSection: 'Long-Term Positioning',
    kind: 'question',
    title: '12-month promise consistency audit',
    prompt: 'Show how your brand promise stayed clear and recognizable across four quarters of customer touchpoints.',
    howToProve: 'Attach a 12-month quarterly Brand Heart review log or four dated public screenshots.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 365,
    impact: 5,
    effort: 3,
    whyItMatters: 'Star brands are known for the same honest promise year after year, not seasonal rewrites.',
    firstMove: 'Compare your website headline, menu/offer card, and review themes across the last 4 quarters.',
    timeEstimate: '2 hrs',
  },
  {
    id: 'st-p1-02',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'core_story',
    subSection: 'Long-Term Positioning',
    kind: 'checklist',
    title: 'Category leadership proof point',
    prompt: 'Document one verifiable proof point that distinguishes your brand clearly from the top 3 rivals in your arena.',
    howToProve: 'Link an independent customer survey, return-rate tally, or Ghost Buyer side-by-side record.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 365,
    impact: 5,
    effort: 3,
    whyItMatters: 'Differentiation at the Star floor rests on outside evidence rather than adjectives.',
    firstMove: 'Pull your top verified differentiator from Rivals and attach supporting 12-month proof.',
    timeEstimate: '1.5 hrs',
  },
  {
    id: 'st-p2-01',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'visual_identity',
    subSection: 'Distinctive System',
    kind: 'checklist',
    title: 'Quarterly visual consistency check across every channel',
    prompt: 'Record four quarterly checks confirming signage, website, social profiles, and printed items match your guidelines.',
    howToProve: 'Upload dated quarterly screenshot/photo proof sheets.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 4,
    effort: 2,
    whyItMatters: 'Visual drift happens quietly over a year; quarterly checks keep recognition sharp.',
    firstMove: 'Check your top 5 public touchpoints against your approved Brand Guidelines.',
    timeEstimate: '1 hr',
  },
  {
    id: 'st-p2-02',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'visual_identity',
    subSection: 'Distinctive System',
    kind: 'question',
    title: 'Distinctive color & mark ownership check against rivals',
    prompt: 'Confirm your brand stands visibly apart from nearby rivals on your Rival Color Map.',
    howToProve: 'Attach a dated Rival Color Map review showing clear visual separation.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 365,
    impact: 4,
    effort: 2,
    whyItMatters: 'Customers remember distinctive cues twice as fast when they do not blend into lookalikes.',
    firstMove: 'Review your Rival Color Map in Book Tools and log any visual adjustments.',
    timeEstimate: '45 mins',
  },
  {
    id: 'st-p3-01',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'product_experience',
    subSection: 'Sustained Delivery',
    kind: 'checklist',
    title: '12-month signature experience quality log',
    prompt: 'Maintain a 12-month record of your recurring quality checks and zero unresolved repeating complaints.',
    howToProve: 'Upload your 12-month handover/quality summary sheet or Outside Proof trend log.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 5,
    effort: 3,
    whyItMatters: 'At the Star floor, excellence is measured across seasons, not on one good week.',
    firstMove: 'Review the last 12 months of Today’s Acts logs and repeating customer mentions.',
    timeEstimate: '2 hrs',
  },
  {
    id: 'st-p3-02',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'product_experience',
    subSection: 'Sustained Delivery',
    kind: 'question',
    title: 'Semi-annual Ghost Buyer experience verification',
    prompt: 'Run at least two dated ordinary-customer Ghost Buyer checks per year and log the fixes.',
    howToProve: 'Attach two dated Ghost Buyer visit records in Outside Proof.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 5,
    effort: 3,
    whyItMatters: 'Independent ordinary-customer visits catch blind spots owners naturally stop seeing.',
    firstMove: 'Schedule a calm Ghost Buyer visit and record findings under Outside Proof.',
    timeEstimate: '1.5 hrs',
  },
  {
    id: 'st-p4-01',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'market_plan',
    subSection: 'Direct Demand Engine',
    kind: 'question',
    title: '12-month direct vs. intermediary demand record',
    prompt: 'Track monthly direct inquiries/bookings alongside repeat-customer share for 12 consecutive months.',
    howToProve: 'Upload a redacted 12-month demand-source tally sheet.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 5,
    effort: 3,
    whyItMatters: 'Star brands earn direct demand instead of renting every customer from intermediaries.',
    firstMove: 'Export 12 monthly tallies from your monthly Today’s Act log.',
    timeEstimate: '1.5 hrs',
  },
  {
    id: 'st-p4-02',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'market_plan',
    subSection: 'Direct Demand Engine',
    kind: 'checklist',
    title: 'Semi-annual rival benchmark refresh',
    prompt: 'Refresh your public comparison against at least 3 rivals twice per year and move gaps into your Plan.',
    howToProve: 'Attach two dated Rivals comparison reviews from the last 12 months.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 4,
    effort: 2,
    whyItMatters: 'Staying alert to market shifts keeps your value offer sharp without reactive discounting.',
    firstMove: 'Refresh your 3 rivals in the Rivals view and log one resulting Plan step.',
    timeEstimate: '1 hr',
  },
  {
    id: 'st-p5-01',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'technology',
    subSection: 'Reliable Digital Backbone',
    kind: 'checklist',
    title: '12-month website uptime, HTTPS & mobile hygiene record',
    prompt: 'Keep four quarterly Public Presence Scans on file confirming HTTPS, mobile viewport, and fast contact paths.',
    howToProve: 'Attach quarterly Public Scan records.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 4,
    effort: 2,
    whyItMatters: 'Quiet digital reliability builds trust before a customer ever speaks to you.',
    firstMove: 'Run a fresh Public Scan and confirm every live signal into your Brand Heart.',
    timeEstimate: '30 mins',
  },
  {
    id: 'st-p5-02',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'technology',
    subSection: 'Reliable Digital Backbone',
    kind: 'question',
    title: 'Governed Brand Heart AI Plug discipline',
    prompt: 'Document which external AI assistants read your Brand Heart and verify quarterly key rotation.',
    howToProve: 'Attach your AI Plug access-log check and key rotation date.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 4,
    effort: 2,
    whyItMatters: 'Feeding external assistants from one verified Brand Heart prevents inconsistent public copy.',
    firstMove: 'Review AI Plug settings in Share & AI Plug and rotate the read-only key.',
    timeEstimate: '30 mins',
  },
  {
    id: 'st-p6-01',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'brand_activation',
    subSection: 'Steady Reputation Rhythm',
    kind: 'checklist',
    title: '12-month review reply cadence record',
    prompt: 'Maintain a documented habit of warm, timely public replies to customer reviews across a full year.',
    howToProve: 'Link public review thread history or 12-month Outside Proof reply log.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 5,
    effort: 2,
    whyItMatters: 'Prospective customers read how you reply to feedback as closely as the reviews themselves.',
    firstMove: 'Clear any unreplied mentions in Outside Proof and log reply proof links.',
    timeEstimate: '1 hr',
  },
  {
    id: 'st-p6-02',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'brand_activation',
    subSection: 'Steady Reputation Rhythm',
    kind: 'question',
    title: 'Year-round seasonal campaign debrief library',
    prompt: 'Log plain-English debriefs for every seasonal campaign over 12 months showing what worked and what did not.',
    howToProve: 'Attach 2 to 4 seasonal debrief summaries.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 365,
    impact: 4,
    effort: 3,
    whyItMatters: 'Compounding lessons stop teams from repeating expensive promotions.',
    firstMove: 'Write a 5-line debrief for your most recent seasonal offer.',
    timeEstimate: '1 hr',
  },
  {
    id: 'st-p7-01',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'team_branding',
    subSection: 'Living Culture Record',
    kind: 'checklist',
    title: 'Annual anonymous Inside Check pulse & action record',
    prompt: 'Run at least two anonymous Inside Check rounds over 12 months and show one real workplace fix from staff input.',
    howToProve: 'Attach dated Inside Check summaries and the resulting team action note.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 5,
    effort: 2,
    whyItMatters: 'Prevents Case 2 — when staff believe in the brand, customers feel it immediately.',
    firstMove: 'Collect anonymous staff replies under Outside Proof → Inside Check.',
    timeEstimate: '1 hr',
  },
  {
    id: 'st-p7-02',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'team_branding',
    subSection: 'Living Culture Record',
    kind: 'question',
    title: 'New-hire Staff Brand Passport completion record',
    prompt: 'Confirm every team member onboarding in the last 12 months reviewed the Brand Story Card and promise.',
    howToProve: 'Attach a dated onboarding completion checklist (no private staff PII).',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 365,
    impact: 4,
    effort: 2,
    whyItMatters: 'Brand quality stays intact even as staff rotate or new people join.',
    firstMove: 'Share your read-only Brand Heart link during every new-hire induction.',
    timeEstimate: '45 mins',
  },
  {
    id: 'st-p8-01',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'security_trust',
    subSection: 'Sustained Governance',
    kind: 'checklist',
    title: '12-month Rule Register zero-missed-renewal log',
    prompt: 'Keep all permits, domain renewals, and safety checks reviewed on time across a full 12-month cycle.',
    howToProve: 'Attach your dated Rule Register review confirmation (checked with your adviser).',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 5,
    effort: 2,
    whyItMatters: 'Predictable stewardship protects the business from avoidable shutdowns or lost domains.',
    firstMove: 'Clear every overdue item in Keeping It Up → Rule Register.',
    timeEstimate: '1 hr',
  },
  {
    id: 'st-p8-02',
    floor: 'star',
    requires12MonthRecord: true,
    pillarId: 'security_trust',
    subSection: 'Sustained Governance',
    kind: 'question',
    title: 'Quarterly Brand Heart backup & access hygiene audit',
    prompt: 'Verify quarterly JSON backups, active 2-step login, and review of every active Share Link and helper.',
    howToProve: 'Upload dated quarterly access & backup check note.',
    appliesTo: ['hospitality', 'food_drink', 'general'],
    defaultShelfLifeDays: 180,
    impact: 4,
    effort: 2,
    whyItMatters: 'True brand ownership means your records survive staff changes, agency handovers, or lost devices.',
    firstMove: 'Export a fresh Brand Heart JSON backup and audit active Share Links.',
    timeEstimate: '30 mins',
  },
];

export function getStarItemsByPillar(pillarId: PillarId): StarItemTemplate[] {
  return STAR_CATALOG.filter((item) => item.pillarId === pillarId);
}
