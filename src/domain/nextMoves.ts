import {
  FLOOR_LABELS,
  getEffectiveFactTag,
  getPartState,
  getProofShelfStatus,
  PILLARS,
  round1,
} from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  FloorId,
  PillarId,
  SeedItemTemplate,
} from './types.ts';

export type CoreLoopStage = 'fix_gap' | 'attach_proof' | 'recheck' | 'climb_floor';

export type NextMoveAction =
  | { type: 'mission'; pillarId: PillarId; itemId: string }
  | { type: 'recheck' }
  | { type: 'truth_check' }
  | { type: 'promote_floor'; targetFloor: FloorId };

export interface NextMoveItem {
  id: string;
  stepNumber: 1 | 2 | 3;
  loopStage: CoreLoopStage;
  stageLabel: string;
  urgency: 'urgent' | 'high' | 'milestone';
  title: string;
  reason: string;
  pillarName?: string;
  impactLabel: string;
  timeEstimate: string;
  ctaLabel: string;
  action: NextMoveAction;
}

export interface CoreLoopStep {
  stage: CoreLoopStage;
  number: 1 | 2 | 3 | 4;
  label: string;
  status: 'done' | 'current' | 'upcoming';
  detail: string;
}

export interface NextFloorTarget {
  currentFloor: FloorId;
  nextFloor: FloorId;
  nextFloorLabel: string;
  ibeThreshold: number;
  ibeGap: number;
  eligibleNow: boolean;
}

export interface NextMovesPlan {
  headline: string;
  subline: string;
  nextFloorTarget: NextFloorTarget | null;
  loopSteps: CoreLoopStep[];
  moves: NextMoveItem[];
  unrecordedIbeDelta: number;
  unrecordedTruthDelta: number;
  hasUnrecordedProgress: boolean;
  urgentProofIssuesCount: number;
}

const NEXT_FLOOR_THRESHOLDS: Record<
  FloorId,
  { nextFloor: FloorId; ibeThreshold: number } | null
> = {
  seed: { nextFloor: 'sprout', ibeThreshold: 41 },
  sprout: { nextFloor: 'star', ibeThreshold: 71 },
  star: { nextFloor: 'superbrand', ibeThreshold: 86 },
  superbrand: null,
};

interface CandidateMove extends Omit<NextMoveItem, 'stepNumber'> {
  itemId?: string;
  pillarId?: PillarId;
  rankScore: number;
}

function estimateTruthLiftPct(
  pillarId: PillarId,
  score: BrandScoreSummary,
  currentTag: 'self_reported' | 'estimated' | 'missing',
  confidence?: number
): number {
  const pillar = score.pillars.find((p) => p.pillarId === pillarId);
  if (!pillar) return 1.5;

  const totalActiveWeight = score.pillars.reduce(
    (sum, p) => (p.presentFactsCount > 0 ? sum + p.pointsMax : sum),
    0
  );
  const denominatorWeight =
    pillar.presentFactsCount > 0
      ? Math.max(1, totalActiveWeight)
      : Math.max(1, totalActiveWeight + pillar.pointsMax);

  const factsInPillar =
    currentTag === 'missing'
      ? Math.max(1, pillar.presentFactsCount + 1)
      : Math.max(1, pillar.presentFactsCount);

  const perFactShare = (pillar.pointsMax / factsInPillar / denominatorWeight) * 100;
  const currentCredit =
    currentTag === 'estimated' ? 0.5 * Math.max(0, Math.min(1, confidence ?? 0.5)) : 0;
  const rawLift = perFactShare * (1 - currentCredit);
  return Math.max(0.5, round1(rawLift));
}

function estimateGapIbeLift(pillarId: PillarId, score: BrandScoreSummary): number {
  const pillar = score.pillars.find((p) => p.pillarId === pillarId);
  if (!pillar) return 0.8;
  const applicable = Math.max(1, pillar.seedApplicableCount);
  // Each checklist part moves Seed inventory (4.0/10 * 0.40 weight = 1.6 rating pts) scaled by pillar points
  const lift = (pillar.pointsMax * 0.16) / applicable;
  return Math.max(0.3, round1(lift));
}

function getLatestSnapshot(workspace: BrandWorkspace) {
  if (!workspace.recheckSnapshots || workspace.recheckSnapshots.length === 0) {
    return null;
  }
  const sorted = [...workspace.recheckSnapshots].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return sorted[0] ?? null;
}

/**
 * Computes a focused "Next 3 Moves" action plan and 4-step Core Loop progress
 * from the active workspace and live BrandScoreSummary.
 */
export function computeNextThreeMoves(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  catalog: readonly SeedItemTemplate[] = SEED_CATALOG,
  now: Date = new Date()
): NextMovesPlan {
  const pillarById = new Map(PILLARS.map((p) => [p.id, p]));
  const weakestForce = score.balance.warning ? score.balance.weakestForce : null;

  const urgentProofCandidates: CandidateMove[] = [];
  const unprovenClaimCandidates: CandidateMove[] = [];
  const missingGapCandidates: CandidateMove[] = [];

  for (const tmpl of catalog) {
    const rec = workspace.items[tmpl.id];
    if (rec?.notForUs) continue;
    if (rec === undefined && !tmpl.appliesTo.includes(workspace.brandType)) continue;

    const pillar = pillarById.get(tmpl.pillarId);
    const pillarName = pillar?.shortName ?? tmpl.pillarId;
    const partState = getPartState(rec, now);
    const shelfStatus = getProofShelfStatus(rec?.proof, now);
    const verificationVerdict = rec?.proof?.verification?.verdict;
    const forceBoost = weakestForce && pillar?.force === weakestForce ? 3 : 0;
    const pillarWeightBoost = (pillar?.points ?? 10) * 0.12;
    const basePriority = 2 * tmpl.impact - tmpl.effort + forceBoost + pillarWeightBoost;

    // 1. Urgent proof repairs: expired proof, unreachable/mismatched check, or grace-period expiry
    const isBrokenCheck =
      verificationVerdict === 'unreachable' || verificationVerdict === 'mismatch';
    if (partState === 'expired' || isBrokenCheck || shelfStatus === 'grace') {
      const truthLift = estimateTruthLiftPct(tmpl.pillarId, score, 'self_reported');
      const urgencyBonus = partState === 'expired' ? 30 : isBrokenCheck ? 24 : 14;
      const reason =
        partState === 'expired'
          ? 'Proof expired past the grace window and no longer counts toward your Truth Index.'
          : verificationVerdict === 'unreachable'
            ? 'Proof Check could not reach the attached link. Replace or upload a working source.'
            : verificationVerdict === 'mismatch'
              ? 'Proof Check flagged a mismatch between your claim and the attached source.'
              : 'Proof is in its 14-day renewal grace window. Refresh it now before your Truth Index drops.';

      urgentProofCandidates.push({
        id: `repair-${tmpl.id}`,
        itemId: tmpl.id,
        pillarId: tmpl.pillarId,
        loopStage: 'attach_proof',
        stageLabel: 'Repair proof',
        urgency: 'urgent',
        title: `Renew proof: ${tmpl.title}`,
        reason,
        pillarName,
        impactLabel:
          partState === 'expired'
            ? `Restores +${truthLift.toFixed(1)}% Truth`
            : 'Protects Truth Index',
        timeEstimate: tmpl.timeEstimate,
        ctaLabel: 'Fix proof',
        action: { type: 'mission', pillarId: tmpl.pillarId, itemId: tmpl.id },
        rankScore: 100 + urgencyBonus + basePriority,
      });
      continue;
    }

    // 2. Unproven claims (self-reported / estimated) -> fastest Truth Index lift
    if (partState === 'claimed') {
      const effTag = getEffectiveFactTag(rec, now);
      const truthLift = estimateTruthLiftPct(
        tmpl.pillarId,
        score,
        effTag === 'estimated' ? 'estimated' : 'self_reported',
        rec?.confidence
      );
      const quickWinBonus = tmpl.impact >= 4 && tmpl.effort <= 2 ? 5 : 0;
      unprovenClaimCandidates.push({
        id: `prove-${tmpl.id}`,
        itemId: tmpl.id,
        pillarId: tmpl.pillarId,
        loopStage: 'attach_proof',
        stageLabel: 'Attach proof',
        urgency: 'high',
        title: `Verify: ${tmpl.title}`,
        reason: tmpl.howToProve || 'Attach a public link or evidence file to turn this claim into a verified fact.',
        pillarName,
        impactLabel: `Est. +${truthLift.toFixed(1)}% Truth`,
        timeEstimate: tmpl.timeEstimate,
        ctaLabel: 'Add proof',
        action: { type: 'mission', pillarId: tmpl.pillarId, itemId: tmpl.id },
        rankScore: 60 + quickWinBonus + basePriority + truthLift * 1.4,
      });
      continue;
    }

    // 3. Missing Seed parts -> build core Brand Heart & raise IBE Score
    if (partState === 'missing') {
      const ibeLift = estimateGapIbeLift(tmpl.pillarId, score);
      const quickWinBonus = tmpl.impact >= 4 && tmpl.effort <= 2 ? 6 : 0;
      missingGapCandidates.push({
        id: `gap-${tmpl.id}`,
        itemId: tmpl.id,
        pillarId: tmpl.pillarId,
        loopStage: 'fix_gap',
        stageLabel: 'Fix top gap',
        urgency: 'high',
        title: tmpl.title,
        reason: tmpl.firstMove || tmpl.whyItMatters,
        pillarName,
        impactLabel: `Est. +${ibeLift.toFixed(1)} IBE`,
        timeEstimate: tmpl.timeEstimate,
        ctaLabel: 'Complete part',
        action: { type: 'mission', pillarId: tmpl.pillarId, itemId: tmpl.id },
        rankScore: 40 + quickWinBonus + basePriority + ibeLift * 2,
      });
    }
  }

  urgentProofCandidates.sort((a, b) => b.rankScore - a.rankScore);
  unprovenClaimCandidates.sort((a, b) => b.rankScore - a.rankScore);
  missingGapCandidates.sort((a, b) => b.rankScore - a.rankScore);

  // Re-Check progress detection
  const latestSnapshot = getLatestSnapshot(workspace);
  const unrecordedIbeDelta = latestSnapshot
    ? round1(score.ibeScore - latestSnapshot.ibeScore)
    : score.ibeScore;
  const unrecordedTruthDelta = latestSnapshot
    ? round1(score.truthIndex - latestSnapshot.truthIndex)
    : score.truthIndex;

  const daysSinceSnapshot = latestSnapshot
    ? (now.getTime() - new Date(latestSnapshot.createdAt).getTime()) / (1000 * 60 * 60 * 24)
    : Infinity;

  const hasBaselineNeedsRecheck = !latestSnapshot && score.totalPresentFacts >= 3;
  const hasMeaningfulGainSinceSnapshot =
    Boolean(latestSnapshot) && (unrecordedIbeDelta >= 1.5 || unrecordedTruthDelta >= 4);
  const isSnapshotStale = Boolean(latestSnapshot) && daysSinceSnapshot >= 30;
  const hasUnrecordedProgress =
    hasBaselineNeedsRecheck || hasMeaningfulGainSinceSnapshot || isSnapshotStale;

  const recheckMove: CandidateMove | null = hasUnrecordedProgress
    ? {
        id: 'loop-recheck',
        loopStage: 'recheck',
        stageLabel: 'Run Re-Check',
        urgency: 'milestone',
        title: !latestSnapshot
          ? 'Save your first Re-Check baseline'
          : hasMeaningfulGainSinceSnapshot
            ? 'Lock in your recent score gain'
            : 'Run your monthly Re-Check',
        reason: !latestSnapshot
          ? 'Capture a timestamped IBE and Truth Index snapshot so you can track every climb.'
          : hasMeaningfulGainSinceSnapshot
            ? `Your live score moved (${unrecordedIbeDelta >= 0 ? '+' : ''}${unrecordedIbeDelta.toFixed(1)} IBE, ${unrecordedTruthDelta >= 0 ? '+' : ''}${unrecordedTruthDelta.toFixed(1)}% Truth) since your last snapshot.`
            : 'It has been over 30 days since your last Re-Check snapshot.',
        impactLabel: hasMeaningfulGainSinceSnapshot
          ? `Locks ${unrecordedIbeDelta >= 0 ? '+' : ''}${unrecordedIbeDelta.toFixed(1)} IBE`
          : 'Updates trend history',
        timeEstimate: '1 min',
        ctaLabel: 'Open Re-Check',
        action: { type: 'recheck' },
        rankScore: 75,
      }
    : null;

  // Next Floor Target
  const thresholdInfo = NEXT_FLOOR_THRESHOLDS[workspace.earnedFloor];
  const nextFloorTarget: NextFloorTarget | null = thresholdInfo
    ? {
        currentFloor: workspace.earnedFloor,
        nextFloor: thresholdInfo.nextFloor,
        nextFloorLabel: FLOOR_LABELS[thresholdInfo.nextFloor],
        ibeThreshold: thresholdInfo.ibeThreshold,
        ibeGap: Math.max(0, round1(thresholdInfo.ibeThreshold - score.ibeScore)),
        eligibleNow: Boolean(score.eligibleForNextFloor),
      }
    : null;

  const promoteMove: CandidateMove | null =
    score.eligibleForNextFloor
      ? {
          id: `promote-${score.eligibleForNextFloor}`,
          loopStage: 'climb_floor',
          stageLabel: 'Climb floor',
          urgency: 'milestone',
          title: `Earn ${FLOOR_LABELS[score.eligibleForNextFloor]} Floor`,
          reason: `You crossed ${thresholdInfo?.ibeThreshold ?? 41} IBE points. Claim your permanent ${FLOOR_LABELS[score.eligibleForNextFloor]} floor now.`,
          impactLabel: `Unlocks ${FLOOR_LABELS[score.eligibleForNextFloor]}`,
          timeEstimate: 'Instant',
          ctaLabel: `Claim ${FLOOR_LABELS[score.eligibleForNextFloor]}`,
          action: { type: 'promote_floor', targetFloor: score.eligibleForNextFloor },
          rankScore: 200,
        }
      : null;

  // Assemble up to 3 balanced, deduplicated moves
  const selected: CandidateMove[] = [];
  const usedIds = new Set<string>();
  const usedPillars = new Set<PillarId>();

  const tryPush = (candidate: CandidateMove | null | undefined, allowSamePillar = true): boolean => {
    if (!candidate || selected.length >= 3) return false;
    if (usedIds.has(candidate.id)) return false;
    if (!allowSamePillar && candidate.pillarId && usedPillars.has(candidate.pillarId)) {
      return false;
    }
    selected.push(candidate);
    usedIds.add(candidate.id);
    if (candidate.pillarId) usedPillars.add(candidate.pillarId);
    return true;
  };

  // Priority 1: Ready floor promotion
  if (promoteMove) {
    tryPush(promoteMove);
  }

  // Priority 2: Up to 2 urgent proof repairs (expired / unreachable / mismatch)
  for (const urgent of urgentProofCandidates.slice(0, 2)) {
    tryPush(urgent);
  }

  // Priority 3: Core loop balance — if we have both unproven claims and missing gaps,
  // pair the highest-impact claim verification with the highest-impact missing gap
  // (preferring distinct pillars for variety), plus Re-Check when unrecorded progress exists.
  const pickFrom = (list: CandidateMove[], preferDistinctPillar: boolean) => {
    if (preferDistinctPillar) {
      const distinct = list.find((c) => !usedIds.has(c.id) && (!c.pillarId || !usedPillars.has(c.pillarId)));
      if (distinct) return tryPush(distinct, true);
    }
    const any = list.find((c) => !usedIds.has(c.id));
    return tryPush(any, true);
  };

  // If Truth Index is weak (< 60%) and unproven claims exist, lead with proof
  if (score.truthIndex < 60 && unprovenClaimCandidates.length > 0) {
    pickFrom(unprovenClaimCandidates, true);
    if (selected.length < 3 && missingGapCandidates.length > 0) {
      pickFrom(missingGapCandidates, true);
    }
  } else {
    // Otherwise lead with top missing gap, then top unproven claim
    if (missingGapCandidates.length > 0) {
      pickFrom(missingGapCandidates, true);
    }
    if (selected.length < 3 && unprovenClaimCandidates.length > 0) {
      pickFrom(unprovenClaimCandidates, true);
    }
  }

  // Include Re-Check in slot 3 when there is meaningful unrecorded progress
  if (recheckMove && selected.length < 3) {
    tryPush(recheckMove);
  }

  // Fill remaining slots up to 3 cleanly
  while (selected.length < 3) {
    const addedProof = pickFrom(unprovenClaimCandidates, true);
    if (addedProof) continue;
    const addedGap = pickFrom(missingGapCandidates, true);
    if (addedGap) continue;
    const addedUrgent = pickFrom(urgentProofCandidates, true);
    if (addedUrgent) continue;
    break;
  }

  // Fallback if all 85 Seed parts are proven and no Re-Check is pending
  if (selected.length === 0) {
    selected.push({
      id: 'loop-truth-audit',
      loopStage: 'recheck',
      stageLabel: 'Audit truth',
      urgency: 'milestone',
      title: 'Review your Truth Check & run a fresh Re-Check',
      reason: 'All active Seed parts are proven. Confirm proof health and capture a fresh snapshot.',
      impactLabel: `${score.truthIndex.toFixed(1)}% Truth Index`,
      timeEstimate: '2 min',
      ctaLabel: 'Open Truth Check',
      action: { type: 'truth_check' },
      rankScore: 10,
    });
  }

  const moves: NextMoveItem[] = selected.slice(0, 3).map((candidate, idx) => ({
    id: candidate.id,
    stepNumber: (idx + 1) as 1 | 2 | 3,
    loopStage: candidate.loopStage,
    stageLabel: candidate.stageLabel,
    urgency: candidate.urgency,
    title: candidate.title,
    reason: candidate.reason,
    pillarName: candidate.pillarName,
    impactLabel: candidate.impactLabel,
    timeEstimate: candidate.timeEstimate,
    ctaLabel: candidate.ctaLabel,
    action: candidate.action,
  }));

  // Build 4-Step Core Loop Progress
  const answeredCount = score.totalPresentFacts;
  const gapDone = missingGapCandidates.length === 0 || answeredCount >= 18;
  const proofDone =
    urgentProofCandidates.length === 0 &&
    score.totalVerifiedFacts >= 5 &&
    score.truthIndex >= 60;
  const recheckDone = Boolean(latestSnapshot) && !hasUnrecordedProgress;
  const floorDone = workspace.earnedFloor === 'superbrand';

  const loopSteps: CoreLoopStep[] = [
    {
      stage: 'fix_gap',
      number: 1,
      label: 'Fix top gaps',
      status: gapDone ? 'done' : 'current',
      detail:
        missingGapCandidates.length === 0
          ? 'All active parts filled'
          : `${answeredCount} facts filled`,
    },
    {
      stage: 'attach_proof',
      number: 2,
      label: 'Attach proof',
      status: proofDone ? 'done' : gapDone || unprovenClaimCandidates.length > 0 ? 'current' : 'upcoming',
      detail:
        urgentProofCandidates.length > 0
          ? `${urgentProofCandidates.length} ${urgentProofCandidates.length === 1 ? 'needs' : 'need'} renewal`
          : `${score.truthIndex.toFixed(0)}% Truth`,
    },
    {
      stage: 'recheck',
      number: 3,
      label: 'Run Re-Check',
      status: recheckDone ? 'done' : hasUnrecordedProgress ? 'current' : 'upcoming',
      detail: !latestSnapshot
        ? 'No snapshot yet'
        : hasMeaningfulGainSinceSnapshot
          ? `+${unrecordedIbeDelta.toFixed(1)} IBE pending`
          : isSnapshotStale
            ? 'Monthly check due'
            : 'Up to date',
    },
    {
      stage: 'climb_floor',
      number: 4,
      label: nextFloorTarget ? `Climb to ${nextFloorTarget.nextFloorLabel}` : 'Superbrand',
      status: floorDone
        ? 'done'
        : nextFloorTarget?.eligibleNow
          ? 'current'
          : 'upcoming',
      detail: !nextFloorTarget
        ? 'Top floor earned'
        : nextFloorTarget.eligibleNow
          ? 'Ready to claim'
          : `${nextFloorTarget.ibeGap.toFixed(1)} IBE to go`,
    },
  ];

  // Plain-English headline & subline
  let headline = 'Your Next 3 Moves';
  let subline =
    'Focus on these highest-impact steps to build proof and climb to the next floor.';
  if (promoteMove && nextFloorTarget) {
    headline = `Ready to unlock ${nextFloorTarget.nextFloorLabel} Floor`;
    subline = `You reached ${score.ibeScore.toFixed(1)} IBE. Claim your floor first, then tackle the next highest-leverage proof items.`;
  } else if (urgentProofCandidates.length > 0) {
    headline = 'Repair expiring or broken proof first';
    subline = `${urgentProofCandidates.length} proof ${
      urgentProofCandidates.length === 1 ? 'item needs' : 'items need'
    } attention to protect your Truth Index.`;
  } else if (nextFloorTarget) {
    subline = `${nextFloorTarget.ibeGap.toFixed(1)} IBE points away from ${nextFloorTarget.nextFloorLabel} (${nextFloorTarget.ibeThreshold} IBE). Fix gaps, attach proof, then run a Re-Check.`;
  }

  return {
    headline,
    subline,
    nextFloorTarget,
    loopSteps,
    moves,
    unrecordedIbeDelta,
    unrecordedTruthDelta,
    hasUnrecordedProgress,
    urgentProofIssuesCount: urgentProofCandidates.length,
  };
}
