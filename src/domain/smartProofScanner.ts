import { getEffectiveFactTag, PILLARS } from './scoring.ts';
import { SEED_CATALOG } from './seedCatalog.ts';
import { SPROUT_CATALOG } from './stage2.ts';
import { STAR_CATALOG } from './stage3.ts';
import { SUPERBRAND_CATALOG } from './stage4.ts';
import { isSafeHttpProofUrl } from './proofEvidence.ts';
import type {
  BrandItemRecord,
  BrandWorkspace,
  CustomPlanStep,
  FloorId,
  PillarId,
  ProofCheckVerdict,
  ProofVerification,
  WorkspaceRole,
} from './types.ts';

export type SmartScanCadence = 'off' | '15m' | '1h' | '6h' | '24h';

export const SMART_SCAN_CADENCE_MS: Record<SmartScanCadence, number> = {
  off: 0,
  '15m': 15 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
};

export const SMART_SCAN_CADENCE_LABELS: Record<SmartScanCadence, string> = {
  off: 'Paused (manual only)',
  '15m': 'Every 15 min',
  '1h': 'Hourly',
  '6h': 'Every 6 hours',
  '24h': 'Daily',
};

export const MAX_CUSTOM_PLAN_STEPS = 50; // Matches firestore.rules customPlanSteps.size() <= 50

export interface SmartProofScanTarget {
  key: string;
  floor: FloorId;
  itemId: string;
  itemTitle: string;
  pillarId: PillarId;
  pillarShortName: string;
  url: string;
  answer: string;
  proofLabel: string;
}

export interface SmartProofScanItemOutcome {
  target: SmartProofScanTarget;
  verification: ProofVerification;
  broken: boolean;
  reason: string;
}

export interface BrokenProofRecord {
  key: string;
  floor: FloorId;
  itemId: string;
  itemTitle: string;
  pillarId: PillarId;
  url: string;
  httpStatus?: number;
  verdict: ProofCheckVerdict;
  reason: string;
}

export interface SmartProofScanRunSummary {
  ranAt: string;
  trigger: 'manual' | 'scheduled';
  totalScanned: number;
  passedCount: number;
  brokenCount: number;
  tasksCreatedCount: number;
  brokenItems: BrokenProofRecord[];
}

export interface SmartScanScheduleConfig {
  cadence: SmartScanCadence;
  lastRunAt?: string;
  nextRunAt?: string;
  lastSummary?: SmartProofScanRunSummary;
}

export const BROKEN_PROOF_STEP_PREFIX = 'broken-proof-';

export function buildBrokenProofStepId(floor: FloorId, itemId: string): string {
  return `${BROKEN_PROOF_STEP_PREFIX}${floor}-${itemId}`;
}

export function isBrokenProofStep(step: { id: string; title?: string }): boolean {
  return (
    step.id.startsWith(BROKEN_PROOF_STEP_PREFIX) ||
    Boolean(step.title && step.title.startsWith('Broken Proof:'))
  );
}

/**
 * A proof verification is considered broken when the link is unreachable (e.g. HTTP 404/410/500/403/timeout)
 * or failed content validation (`mismatch` — contradicts claim, unrelated page, soft-404, or empty page).
 */
export function isBrokenProofVerification(verification?: ProofVerification | null): boolean {
  if (!verification) return false;
  return verification.verdict === 'unreachable' || verification.verdict === 'mismatch';
}

export function describeBrokenProofReason(verification: ProofVerification): string {
  if (verification.verdict === 'unreachable') {
    if (verification.httpStatus === 404) {
      return 'Returned HTTP 404 (Not Found)';
    }
    if (verification.httpStatus) {
      return `Returned HTTP ${verification.httpStatus} (unreachable)`;
    }
    return verification.summary || 'Proof link could not be reached';
  }
  if (verification.verdict === 'mismatch') {
    return verification.summary || 'Failed content validation against the recorded brand claim';
  }
  return verification.summary || 'Proof validation failed';
}

/**
 * Collects every HTTP/HTTPS proof link across Seed, Sprout, Star, and Superbrand floors
 * whose item is currently marked Verified (and active/in-grace).
 */
export function collectVerifiedLinkScanTargets(
  workspace: BrandWorkspace,
  now: Date = new Date()
): SmartProofScanTarget[] {
  const pillarMap = new Map(PILLARS.map((p) => [p.id, p.shortName]));
  const targets: SmartProofScanTarget[] = [];

  const collectFloor = (
    floor: FloorId,
    catalog: ReadonlyArray<{ id: string; pillarId: PillarId; title: string }>,
    bucket: Record<string, BrandItemRecord> | undefined
  ) => {
    if (!bucket) return;
    for (const tmpl of catalog) {
      const rec = bucket[tmpl.id];
      if (!rec || rec.notForUs || !rec.proof) continue;
      if (rec.proof.type !== 'link') continue;
      if (!isSafeHttpProofUrl(rec.proof.urlOrRef)) continue;
      if (getEffectiveFactTag(rec, now) !== 'verified') continue;

      targets.push({
        key: `${floor}:${tmpl.id}`,
        floor,
        itemId: tmpl.id,
        itemTitle: tmpl.title,
        pillarId: tmpl.pillarId,
        pillarShortName: pillarMap.get(tmpl.pillarId) ?? tmpl.pillarId,
        url: rec.proof.urlOrRef.trim(),
        answer: rec.answer || '',
        proofLabel: rec.proof.label,
      });
    }
  };

  collectFloor('seed', SEED_CATALOG, workspace.items);
  collectFloor('sprout', SPROUT_CATALOG, workspace.sproutItems);
  collectFloor('star', STAR_CATALOG, workspace.starItems);
  collectFloor('superbrand', SUPERBRAND_CATALOG, workspace.superbrandItems);

  return targets;
}

/**
 * Constructs a high-impact (Impact 5, Effort 1 -> Quick Win priority score 9)
 * "Broken Proof" task for the workspace Plan.
 */
export function buildBrokenProofPlanStep(
  outcome: SmartProofScanItemOutcome,
  activeRole: WorkspaceRole,
  nowIso: string
): CustomPlanStep {
  const { target, verification } = outcome;
  const reason = describeBrokenProofReason(verification);
  const statusDetail =
    verification.httpStatus === 404
      ? 'returned HTTP 404 (page not found)'
      : verification.verdict === 'unreachable'
        ? verification.httpStatus
          ? `returned HTTP ${verification.httpStatus}`
          : 'could not be reached'
        : 'failed content validation';

  return {
    id: buildBrokenProofStepId(target.floor, target.itemId),
    pillarId: target.pillarId,
    linkedItemId: target.floor === 'seed' ? target.itemId : undefined,
    title: `Broken Proof: ${target.itemTitle}`,
    whyItMatters: `Smart Proof Scanner found that the proof link ${statusDetail} (${reason}) and downgraded this fact from Verified to Unverified, lowering your Truth Index.`,
    firstMove: `Open "${target.itemTitle}" in Missions, replace or fix ${target.url} (or upload a verified PDF/screenshot), and re-verify the fact.`,
    timeEstimate: '10 min',
    impact: 5,
    effort: 1,
    status: 'open',
    assignee: activeRole === 'owner' ? 'Owner' : 'Invited Helper',
    createdAt: nowIso,
  };
}

function getFloorBucketKey(
  floor: FloorId
): 'items' | 'sproutItems' | 'starItems' | 'superbrandItems' {
  if (floor === 'seed') return 'items';
  if (floor === 'sprout') return 'sproutItems';
  if (floor === 'star') return 'starItems';
  return 'superbrandItems';
}

export interface ApplySmartProofScanOutput {
  workspace: BrandWorkspace;
  totalScanned: number;
  passedCount: number;
  brokenCount: number;
  tasksCreatedCount: number;
  brokenItems: BrokenProofRecord[];
  historySummary: string;
}

/**
 * Pure state transition for a Smart Proof Scanner run (or single link proof check failure):
 * - Saves each updated ProofVerification on the item's proof attachment.
 * - For any link that returned 404/unreachable or failed content validation (`mismatch`):
 *   1. Updates item status from `verified` to unverified (`self_reported`, `qualityVerified: false`).
 *   2. Adds or re-opens a high-impact `Broken Proof: <Item>` task in `customPlanSteps` (deduplicated & capped at 50).
 */
export function applySmartProofScanResults(
  workspace: BrandWorkspace,
  outcomes: ReadonlyArray<SmartProofScanItemOutcome>,
  nowIso: string = new Date().toISOString()
): ApplySmartProofScanOutput {
  if (outcomes.length === 0) {
    return {
      workspace,
      totalScanned: 0,
      passedCount: 0,
      brokenCount: 0,
      tasksCreatedCount: 0,
      brokenItems: [],
      historySummary: 'Smart Proof Scanner found no verified links to check.',
    };
  }

  let nextWorkspace: BrandWorkspace = {
    ...workspace,
    items: { ...workspace.items },
    sproutItems: workspace.sproutItems ? { ...workspace.sproutItems } : undefined,
    starItems: workspace.starItems ? { ...workspace.starItems } : undefined,
    superbrandItems: workspace.superbrandItems ? { ...workspace.superbrandItems } : undefined,
    planOverrides: { ...workspace.planOverrides },
  };

  let nextCustomSteps = [...workspace.customPlanSteps];
  let passedCount = 0;
  let brokenCount = 0;
  let tasksCreatedCount = 0;
  const brokenItems: BrokenProofRecord[] = [];

  for (const outcome of outcomes) {
    const { target, verification, broken } = outcome;
    const bucketKey = getFloorBucketKey(target.floor);
    const currentBucket = (nextWorkspace[bucketKey] ?? {}) as Record<string, BrandItemRecord>;
    const existing = currentBucket[target.itemId];
    if (!existing?.proof) continue;

    const updatedRecord: BrandItemRecord = {
      ...existing,
      factTag: broken
        ? existing.answer.trim().length > 0
          ? 'self_reported'
          : 'missing'
        : existing.factTag,
      qualityVerified: broken ? false : existing.qualityVerified,
      proof: {
        ...existing.proof,
        verification,
      },
      updatedBy: workspace.activeRole,
      updatedAt: nowIso,
    };

    nextWorkspace = {
      ...nextWorkspace,
      [bucketKey]: {
        ...currentBucket,
        [target.itemId]: updatedRecord,
      },
    };

    if (broken) {
      brokenCount += 1;
      const reason = outcome.reason || describeBrokenProofReason(verification);
      brokenItems.push({
        key: target.key,
        floor: target.floor,
        itemId: target.itemId,
        itemTitle: target.itemTitle,
        pillarId: target.pillarId,
        url: target.url,
        httpStatus: verification.httpStatus,
        verdict: verification.verdict,
        reason,
      });

      const stepId = buildBrokenProofStepId(target.floor, target.itemId);
      const nextStep = buildBrokenProofPlanStep(outcome, workspace.activeRole, nowIso);
      const existingIdx = nextCustomSteps.findIndex((s) => s.id === stepId);

      if (existingIdx >= 0) {
        const prev = nextCustomSteps[existingIdx];
        if (prev.status === 'done') {
          tasksCreatedCount += 1;
        }
        nextCustomSteps[existingIdx] = {
          ...nextStep,
          // Keep original createdAt if already open so ranking stability holds
          createdAt: prev.status === 'done' ? nowIso : prev.createdAt,
        };
      } else {
        nextCustomSteps = [nextStep, ...nextCustomSteps];
        tasksCreatedCount += 1;
      }

      // If Seed item previously had a 'done' plan override, reopen it so Plan state stays consistent
      if (target.floor === 'seed' && nextWorkspace.planOverrides[target.itemId]?.status === 'done') {
        nextWorkspace.planOverrides[target.itemId] = {
          ...nextWorkspace.planOverrides[target.itemId],
          status: 'open',
        };
      }
    } else {
      passedCount += 1;
    }
  }

  // Strictly enforce Firestore's 50-item customPlanSteps limit (keep urgent broken-proof steps first)
  if (nextCustomSteps.length > MAX_CUSTOM_PLAN_STEPS) {
    nextCustomSteps = nextCustomSteps.slice(0, MAX_CUSTOM_PLAN_STEPS);
  }

  nextWorkspace = {
    ...nextWorkspace,
    customPlanSteps: nextCustomSteps,
  };

  const historySummary =
    brokenCount > 0
      ? `Smart Proof Scanner crawled ${outcomes.length} verified link${outcomes.length === 1 ? '' : 's'}: ${brokenCount} broken downgraded to Unverified (${tasksCreatedCount > 0 ? `${tasksCreatedCount} Broken Proof task${tasksCreatedCount === 1 ? '' : 's'} added to Plan` : 'Broken Proof Plan tasks updated'}).`
      : `Smart Proof Scanner crawled ${outcomes.length} verified link${outcomes.length === 1 ? '' : 's'}: all ${passedCount} passed live & content checks.`;

  return {
    workspace: nextWorkspace,
    totalScanned: outcomes.length,
    passedCount,
    brokenCount,
    tasksCreatedCount,
    brokenItems,
    historySummary,
  };
}

export function computeNextScheduledScanAt(
  cadence: SmartScanCadence,
  fromIso: string = new Date().toISOString()
): string | undefined {
  const intervalMs = SMART_SCAN_CADENCE_MS[cadence];
  if (!intervalMs || intervalMs <= 0) return undefined;
  const baseMs = new Date(fromIso).getTime();
  const safeBase = Number.isNaN(baseMs) ? Date.now() : baseMs;
  return new Date(safeBase + intervalMs).toISOString();
}

export function isPeriodicScanDue(
  config: SmartScanScheduleConfig,
  nowMs: number = Date.now()
): boolean {
  if (config.cadence === 'off') return false;
  if (!config.nextRunAt) return false;
  const nextMs = new Date(config.nextRunAt).getTime();
  if (Number.isNaN(nextMs)) return false;
  return nowMs >= nextMs;
}

export function formatTimeUntilNextScan(
  nextRunAt: string | undefined,
  nowMs: number = Date.now()
): string {
  if (!nextRunAt) return 'Manual only';
  const nextMs = new Date(nextRunAt).getTime();
  if (Number.isNaN(nextMs)) return 'Scheduled';
  const diffMs = nextMs - nowMs;
  if (diffMs <= 60_000) return 'Due in <1 min';
  const mins = Math.round(diffMs / 60_000);
  if (mins < 60) return `In ${mins} min`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours < 24) return remMins > 0 ? `In ${hours}h ${remMins}m` : `In ${hours}h`;
  const days = Math.round(hours / 24);
  return `In ${days}d`;
}
