import type {
  BrandItemRecord,
  BrandScoreSummary,
  BrandWorkspace,
  FactTag,
  FloorId,
  ForceBalanceResult,
  PartState,
  PillarDefinition,
  PillarId,
  PillarScoreResult,
  ProofAttachment,
  RankedPlanStep,
  SeedItemTemplate,
} from './types.ts';

export const PILLARS: readonly PillarDefinition[] = [
  {
    id: 'core_story',
    index: 1,
    name: 'Brand Core Story and Ideation',
    shortName: 'Core Story',
    points: 10,
    force: 'perception',
    summary: 'Why the brand exists, who it serves, and what promise it keeps.',
    seedChecklistCount: 14,
  },
  {
    id: 'visual_identity',
    index: 2,
    name: 'Visual Identity',
    shortName: 'Visual Identity',
    points: 10,
    force: 'perception',
    summary: 'Logo files, colors, type rules, and consistent public appearance.',
    seedChecklistCount: 16,
  },
  {
    id: 'product_experience',
    index: 3,
    name: 'Product Experience',
    shortName: 'Product Experience',
    points: 15,
    force: 'experience',
    summary: 'How the offer is delivered, supported, and remembered by customers.',
    seedChecklistCount: 11,
  },
  {
    id: 'market_plan',
    index: 4,
    name: 'Market Plan',
    shortName: 'Market Plan',
    points: 10,
    force: 'perception',
    summary: 'How customers discover the brand, buy directly, and return.',
    seedChecklistCount: 10,
  },
  {
    id: 'technology',
    index: 5,
    name: 'Technology and Accessibility',
    shortName: 'Technology',
    points: 10,
    force: 'experience',
    summary: 'Digital access, speed, mobile usability, and reliable customer records.',
    seedChecklistCount: 11,
  },
  {
    id: 'brand_activation',
    index: 6,
    name: 'Brand Activation',
    shortName: 'Activation',
    points: 20,
    force: 'growth',
    summary: 'Repeated campaigns, reviews, partnerships, and living brand moments.',
    seedChecklistCount: 7,
  },
  {
    id: 'team_branding',
    index: 7,
    name: 'Team Branding',
    shortName: 'Team Branding',
    points: 10,
    force: 'trust',
    summary: 'How founders and staff live the brand standards every day.',
    seedChecklistCount: 7,
  },
  {
    id: 'security_trust',
    index: 8,
    name: 'Security and Trust',
    shortName: 'Security & Trust',
    points: 15,
    force: 'trust',
    summary: 'Clear policies, proof of ownership, safety habits, and honest public records.',
    seedChecklistCount: 9,
  },
] as const;

export const LAYER_WEIGHTS = {
  inventory: 0.4,
  quality: 0.3,
  perception: 0.15,
  infrastructure: 0.15,
} as const;

export const INVENTORY_LADDER = {
  seed: 4.0,
  sprout: 3.0,
  star: 1.5,
  superbrand: 1.5,
} as const;

export const FLOOR_ORDER: readonly FloorId[] = ['seed', 'sprout', 'star', 'superbrand'] as const;

export const FLOOR_LABELS: Record<FloorId, string> = {
  seed: 'Seed',
  sprout: 'Sprout',
  star: 'Star',
  superbrand: 'Superbrand',
};

export const FLOOR_RANGE_LABELS: Record<FloorId, string> = {
  seed: 'Invisible business',
  sprout: 'Functional business',
  star: 'Competitive business',
  superbrand: 'Dominant brand',
};

export const QUICK_SCORE_UNPROVEN_CAP = 7;
export const EXPIRY_GRACE_DAYS = 14;

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Validates that a proof attachment is genuinely usable before allowing `verified`.
 */
export function isValidProof(proof?: ProofAttachment | null): boolean {
  if (!proof) return false;
  if (!proof.label || !proof.label.trim()) return false;
  if (!proof.urlOrRef || !proof.urlOrRef.trim()) return false;
  if (proof.type === 'link') {
    try {
      const parsed = new URL(proof.urlOrRef.trim());
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }
  // Uploaded file metadata or data reference
  return proof.urlOrRef.trim().length >= 3;
}

/**
 * Checks proof shelf life status relative to `now`.
 * - 'active': not expired
 * - 'grace': expired within EXPIRY_GRACE_DAYS (14 days) — "Needs renewal", score still holds
 * - 'expired': expired beyond grace window — proof no longer counts as verified
 */
export function getProofShelfStatus(
  proof: ProofAttachment | undefined,
  now: Date = new Date()
): 'none' | 'active' | 'grace' | 'expired' {
  if (!proof || !isValidProof(proof)) return 'none';
  if (!proof.expiresAt) return 'active';
  const exp = new Date(proof.expiresAt);
  if (Number.isNaN(exp.getTime())) return 'active';
  const diffDays = (now.getTime() - exp.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays <= 0) return 'active';
  if (diffDays <= EXPIRY_GRACE_DAYS) return 'grace';
  return 'expired';
}

/**
 * Enforces the SRS fact-tag invariant: `verified` requires valid, non-expired proof
 * that has not failed live Proof Check (`unreachable` / `mismatch`).
 */
export function getEffectiveFactTag(
  record: BrandItemRecord | undefined,
  now: Date = new Date()
): FactTag {
  if (!record || record.notForUs) return 'missing';
  if (record.factTag === 'verified') {
    const verdict = record.proof?.verification?.verdict;
    if (verdict === 'unreachable' || verdict === 'mismatch') {
      return record.answer.trim().length > 0 ? 'self_reported' : 'missing';
    }
    const shelf = getProofShelfStatus(record.proof, now);
    if (shelf === 'active' || shelf === 'grace') {
      return 'verified';
    }
    // Expired beyond grace or missing proof reverts to self_reported if an answer exists
    return record.answer.trim().length > 0 ? 'self_reported' : 'missing';
  }
  if (record.factTag === 'missing') return 'missing';
  return record.factTag;
}

/**
 * Maps a Seed part record into one of the 5 Brand Map states:
 * Proven | Claimed | Missing | Expired | Not for us
 */
export function getPartState(
  record: BrandItemRecord | undefined,
  now: Date = new Date()
): PartState {
  if (!record) return 'missing';
  if (record.notForUs) return 'not_for_us';
  if (record.factTag === 'verified') {
    const verdict = record.proof?.verification?.verdict;
    if (verdict === 'unreachable' || verdict === 'mismatch') {
      return record.answer.trim().length > 0 ? 'claimed' : 'missing';
    }
    const shelf = getProofShelfStatus(record.proof, now);
    if (shelf === 'expired') return 'expired';
    if (shelf === 'active' || shelf === 'grace') return 'proven';
    return record.answer.trim().length > 0 ? 'claimed' : 'missing';
  }
  if (record.factTag === 'self_reported' || record.factTag === 'estimated') {
    return record.answer.trim().length > 0 ? 'claimed' : 'missing';
  }
  return 'missing';
}

export function getFloorForScore(score: number): FloorId {
  if (score >= 86) return 'superbrand';
  if (score >= 71) return 'star';
  if (score >= 41) return 'sprout';
  return 'seed';
}

export function getFloorRank(floor: FloorId): number {
  return FLOOR_ORDER.indexOf(floor);
}

/**
 * Computes starting floor from the 5-question quiz (values 25..100) and first IBE score.
 * SRS Ch. 37 rules:
 * - Quiz score <= 25: Seed, <= 50: Sprout, <= 75: Star, > 75: Superbrand (exact boundary -> lower floor).
 * - Starting floor is the LOWER of quizFloor and firstScoreFloor.
 * - If nothing is verified in public, starting floor can never exceed Sprout.
 */
export function computeStartingFloor(params: {
  quizAnswers: number[];
  quizWeights?: number[];
  firstIbeScore: number;
  hasAnyVerifiedProof: boolean;
}): { quizScore: number; quizFloor: FloorId; firstScoreFloor: FloorId; startingFloor: FloorId } {
  const { quizAnswers, firstIbeScore, hasAnyVerifiedProof } = params;
  const weights =
    params.quizWeights && params.quizWeights.length === quizAnswers.length
      ? params.quizWeights
      : quizAnswers.length === 5
        ? [0.25, 0.2, 0.2, 0.25, 0.1]
        : quizAnswers.map(() => 1 / Math.max(1, quizAnswers.length));

  const quizScore = round1(
    quizAnswers.reduce((acc, val, idx) => acc + val * (weights[idx] ?? 0), 0)
  );

  let quizFloor: FloorId = 'superbrand';
  if (quizScore <= 25) quizFloor = 'seed';
  else if (quizScore <= 50) quizFloor = 'sprout';
  else if (quizScore <= 75) quizFloor = 'star';

  const firstScoreFloor = getFloorForScore(firstIbeScore);

  let rank = Math.min(getFloorRank(quizFloor), getFloorRank(firstScoreFloor));
  if (!hasAnyVerifiedProof && rank > getFloorRank('sprout')) {
    rank = getFloorRank('sprout');
  }

  return {
    quizScore,
    quizFloor,
    firstScoreFloor,
    startingFloor: FLOOR_ORDER[rank],
  };
}

/**
 * Pure 4-layer rating calculation for a single pillar (SRS Ch. 37).
 * Missing layers (null/undefined) are excluded and remaining weights are redistributed.
 */
export function calculatePillarLayerRating(input: {
  inventory: number | null;
  qualityRaw: number | null;
  qualityVerified?: boolean;
  perception?: number | null;
  infrastructure?: number | null;
}): {
  rating: number;
  qualityEffective: number | null;
  qualityWasCapped: boolean;
} {
  let qualityEffective: number | null = input.qualityRaw;
  let qualityWasCapped = false;

  if (
    qualityEffective !== null &&
    qualityEffective !== undefined &&
    !input.qualityVerified &&
    input.inventory !== null &&
    input.inventory !== undefined
  ) {
    const cap = Math.min(10, input.inventory + 3);
    if (qualityEffective > cap) {
      qualityEffective = cap;
      qualityWasCapped = true;
    }
  }

  let weightedSum = 0;
  let activeWeight = 0;

  if (input.inventory !== null && input.inventory !== undefined) {
    weightedSum += input.inventory * LAYER_WEIGHTS.inventory;
    activeWeight += LAYER_WEIGHTS.inventory;
  }
  if (qualityEffective !== null && qualityEffective !== undefined) {
    weightedSum += qualityEffective * LAYER_WEIGHTS.quality;
    activeWeight += LAYER_WEIGHTS.quality;
  }
  if (input.perception !== null && input.perception !== undefined) {
    weightedSum += input.perception * LAYER_WEIGHTS.perception;
    activeWeight += LAYER_WEIGHTS.perception;
  }
  if (input.infrastructure !== null && input.infrastructure !== undefined) {
    weightedSum += input.infrastructure * LAYER_WEIGHTS.infrastructure;
    activeWeight += LAYER_WEIGHTS.infrastructure;
  }

  const rating = activeWeight > 0 ? weightedSum / activeWeight : 0;
  return {
    rating: Math.max(0, Math.min(10, rating)),
    qualityEffective,
    qualityWasCapped,
  };
}

/**
 * Pure Quick Score calculation for first-session onboarding (SRS Ch. 37).
 * Unproven pillar self-ratings are capped at 7; verified pillars count up to 10.
 */
export function calculateQuickScore(
  ratings: Record<PillarId, number>,
  verifiedPillars: Partial<Record<PillarId, boolean>>
): number {
  let total = 0;
  for (const pillar of PILLARS) {
    const raw = Math.max(0, Math.min(10, ratings[pillar.id] ?? 0));
    const effective = verifiedPillars[pillar.id] ? raw : Math.min(QUICK_SCORE_UNPROVEN_CAP, raw);
    total += (effective / 10) * pillar.points;
  }
  return round1(total);
}

/**
 * Pure 4-Force Balance Check (SRS Ch. 37).
 * Balance = cube root of (Perception% * Experience% * Trust%).
 * Warning triggers when Balance is 10+ points below the average of the three forces.
 */
export function calculateBalanceCheck(
  perceptionPct: number,
  experiencePct: number,
  trustPct: number,
  growthPct: number
): ForceBalanceResult {
  const p = Math.max(0, Math.min(100, perceptionPct));
  const e = Math.max(0, Math.min(100, experiencePct));
  const t = Math.max(0, Math.min(100, trustPct));
  const g = Math.max(0, Math.min(100, growthPct));

  const threeForceAverage = round1((p + e + t) / 3);
  const geometricBalance = round1(Math.cbrt(p * e * t));
  const gapBelowAverage = round1(threeForceAverage - geometricBalance);
  const warning = gapBelowAverage >= 10;

  let weakestForce: 'perception' | 'experience' | 'trust' = 'perception';
  if (e <= p && e <= t) weakestForce = 'experience';
  else if (t <= p && t <= e) weakestForce = 'trust';

  return {
    perceptionPct: round1(p),
    experiencePct: round1(e),
    trustPct: round1(t),
    growthPct: round1(g),
    threeForceAverage,
    geometricBalance,
    gapBelowAverage,
    warning,
    weakestForce,
  };
}

/**
 * Pure Truth Index calculation from pillar fact lists (SRS Ch. 37).
 * Each pillar's points are divided equally across its present facts.
 * - verified = 100% weight
 * - estimated = 50% * confidence * weight
 * - self_reported = 0%
 * - missing = excluded
 */
export function calculateTruthIndexFromPillars(
  pillarFacts: Array<{
    points: number;
    facts: Array<{ tag: FactTag; confidence?: number }>;
  }>
): { truthIndex: number; totalPresentFacts: number; isEarlyEstimate: boolean } {
  let countedWeight = 0;
  let totalWeight = 0;
  let totalPresentFacts = 0;

  for (const pillar of pillarFacts) {
    const present = pillar.facts.filter((f) => f.tag !== 'missing');
    if (present.length === 0) continue;
    totalPresentFacts += present.length;
    totalWeight += pillar.points;
    const perFactWeight = pillar.points / present.length;

    for (const fact of present) {
      if (fact.tag === 'verified') {
        countedWeight += perFactWeight;
      } else if (fact.tag === 'estimated') {
        const conf = Math.max(0, Math.min(1, fact.confidence ?? 0.5));
        countedWeight += perFactWeight * 0.5 * conf;
      }
    }
  }

  const truthIndex = totalWeight > 0 ? round1((countedWeight / totalWeight) * 100) : 0;
  return {
    truthIndex,
    totalPresentFacts,
    isEarlyEstimate: totalPresentFacts < 20,
  };
}

/**
 * Full deterministic workspace evaluation: IBE Score, Truth Index, Pillar Breakdown,
 * Floor Gate, and 4-Force Balance Check.
 */
export function evaluateWorkspace(
  workspace: BrandWorkspace,
  catalog: readonly SeedItemTemplate[],
  now: Date = new Date()
): BrandScoreSummary {
  const pillarResults: PillarScoreResult[] = [];
  const truthInputs: Array<{ points: number; facts: Array<{ tag: FactTag; confidence?: number }> }> =
    [];

  let totalIbePoints = 0;
  let totalVerifiedFacts = 0;
  let totalSelfReportedFacts = 0;
  let totalEstimatedFacts = 0;
  let totalMissingFacts = 0;
  let totalExpiredFacts = 0;

  const forceEarned: Record<'perception' | 'experience' | 'trust' | 'growth', number> = {
    perception: 0,
    experience: 0,
    trust: 0,
    growth: 0,
  };
  const forceMax: Record<'perception' | 'experience' | 'trust' | 'growth', number> = {
    perception: 0,
    experience: 0,
    trust: 0,
    growth: 0,
  };

  for (const pillar of PILLARS) {
    const pillarCatalog = catalog.filter((item) => item.pillarId === pillar.id);
    const checklistTemplates = pillarCatalog.filter((i) => i.kind === 'checklist');

    const applicableChecklist = checklistTemplates.filter((tmpl) => {
      const rec = workspace.items[tmpl.id];
      if (rec?.notForUs) return false;
      if (rec === undefined && !tmpl.appliesTo.includes(workspace.brandType)) return false;
      return true;
    });

    const applicableAll = pillarCatalog.filter((tmpl) => {
      const rec = workspace.items[tmpl.id];
      if (rec?.notForUs) return false;
      if (rec === undefined && !tmpl.appliesTo.includes(workspace.brandType)) return false;
      return true;
    });

    let seedDoneCount = 0;
    let presentFactsCount = 0;
    let verifiedFactsCount = 0;
    let selfReportedFactsCount = 0;
    let estimatedFactsCount = 0;
    let missingFactsCount = 0;
    let expiredFactsCount = 0;

    const qualityRatings: Array<{ val: number; verified: boolean }> = [];
    const pillarFactList: Array<{ tag: FactTag; confidence?: number }> = [];

    for (const tmpl of applicableAll) {
      const rec = workspace.items[tmpl.id];
      const partState = getPartState(rec, now);
      const effTag = getEffectiveFactTag(rec, now);

      if (partState === 'expired') {
        expiredFactsCount += 1;
      }

      if (effTag === 'missing') {
        missingFactsCount += 1;
      } else {
        presentFactsCount += 1;
        pillarFactList.push({ tag: effTag, confidence: rec?.confidence });
        if (effTag === 'verified') verifiedFactsCount += 1;
        else if (effTag === 'self_reported') selfReportedFactsCount += 1;
        else if (effTag === 'estimated') estimatedFactsCount += 1;
      }

      if (tmpl.kind === 'checklist' && (partState === 'proven' || partState === 'claimed')) {
        seedDoneCount += 1;
      }

      if (rec && typeof rec.qualityRating === 'number' && !rec.notForUs && effTag !== 'missing') {
        const isQualVerified = Boolean(rec.qualityVerified && effTag === 'verified');
        qualityRatings.push({ val: rec.qualityRating, verified: isQualVerified });
      }
    }

    truthInputs.push({ points: pillar.points, facts: pillarFactList });

    const seedApplicableCount = applicableChecklist.length;
    const seedDoneShare = seedApplicableCount > 0 ? seedDoneCount / seedApplicableCount : 1;

    // SRS Ch. 37: Pillar switches from Quick Score to full method once >= 50% of Seed items are answered
    const answeredAllShare =
      applicableAll.length > 0 ? presentFactsCount / applicableAll.length : 0;
    const useFullMode = answeredAllShare >= 0.5 || seedDoneCount >= Math.ceil(seedApplicableCount * 0.5);

    let rating = 0;
    let inventory: number | null = null;
    let qualityRaw: number | null = null;
    let qualityEffective: number | null = null;
    let qualityWasCapped = false;
    const perception = workspace.pillarPerception?.[pillar.id] ?? null;
    const infrastructure = workspace.pillarInfrastructure?.[pillar.id] ?? null;

    if (useFullMode) {
      inventory = round2(seedDoneShare * INVENTORY_LADDER.seed);
      if (qualityRatings.length > 0) {
        qualityRaw =
          qualityRatings.reduce((acc, q) => acc + q.val, 0) / qualityRatings.length;
        // Apply per-item cap when unverified
        let cappedAny = false;
        const effectiveAvg =
          qualityRatings.reduce((acc, q) => {
            if (q.verified) return acc + q.val;
            const cap = Math.min(10, inventory! + 3);
            if (q.val > cap) {
              cappedAny = true;
              return acc + cap;
            }
            return acc + q.val;
          }, 0) / qualityRatings.length;

        const layerRes = calculatePillarLayerRating({
          inventory,
          qualityRaw: effectiveAvg,
          qualityVerified: true, // already applied per-item cap accurately
          perception,
          infrastructure,
        });
        rating = layerRes.rating;
        qualityEffective = round2(effectiveAvg);
        qualityWasCapped = cappedAny;
      } else {
        const layerRes = calculatePillarLayerRating({
          inventory,
          qualityRaw: null,
          perception,
          infrastructure,
        });
        rating = layerRes.rating;
      }
    } else {
      const quickRaw = Math.max(0, Math.min(10, workspace.quickScoreRatings[pillar.id] ?? 0));
      rating = verifiedFactsCount > 0 ? quickRaw : Math.min(QUICK_SCORE_UNPROVEN_CAP, quickRaw);
    }

    const points = (rating / 10) * pillar.points;
    totalIbePoints += points;

    forceEarned[pillar.force] += points;
    forceMax[pillar.force] += pillar.points;

    totalVerifiedFacts += verifiedFactsCount;
    totalSelfReportedFacts += selfReportedFactsCount;
    totalEstimatedFacts += estimatedFactsCount;
    totalMissingFacts += missingFactsCount;
    totalExpiredFacts += expiredFactsCount;

    // Pillar-specific Truth Share
    const pillarTruth =
      presentFactsCount > 0
        ? calculateTruthIndexFromPillars([{ points: pillar.points, facts: pillarFactList }])
            .truthIndex
        : null;

    pillarResults.push({
      pillarId: pillar.id,
      name: pillar.name,
      shortName: pillar.shortName,
      pointsMax: pillar.points,
      force: pillar.force,
      mode: useFullMode ? 'full' : 'quick',
      seedApplicableCount,
      seedDoneCount,
      seedDoneShare,
      inventory,
      qualityRaw: qualityRaw !== null ? round2(qualityRaw) : null,
      qualityEffective,
      qualityWasCapped,
      perception,
      infrastructure,
      rating: round2(rating),
      points: round2(points),
      presentFactsCount,
      verifiedFactsCount,
      selfReportedFactsCount,
      estimatedFactsCount,
      missingFactsCount,
      expiredFactsCount,
      truthShare: pillarTruth,
    });
  }

  const ibeScore = round1(totalIbePoints);
  const truthSummary = calculateTruthIndexFromPillars(truthInputs);
  const liveRange = getFloorForScore(ibeScore);

  // Earned floor never drops even if live score drops (SRS invariant)
  let eligibleForNextFloor: FloorId | null = null;
  if (workspace.earnedFloor === 'seed' && ibeScore >= 41) {
    eligibleForNextFloor = 'sprout';
  } else if (workspace.earnedFloor === 'sprout' && ibeScore >= 71) {
    eligibleForNextFloor = 'star';
  } else if (workspace.earnedFloor === 'star' && ibeScore >= 86) {
    eligibleForNextFloor = 'superbrand';
  }

  const balance = calculateBalanceCheck(
    (forceEarned.perception / forceMax.perception) * 100,
    (forceEarned.experience / forceMax.experience) * 100,
    (forceEarned.trust / forceMax.trust) * 100,
    (forceEarned.growth / forceMax.growth) * 100
  );

  return {
    ibeScore,
    truthIndex: truthSummary.truthIndex,
    isEarlyEstimate: truthSummary.isEarlyEstimate,
    totalPresentFacts: truthSummary.totalPresentFacts,
    totalVerifiedFacts,
    totalSelfReportedFacts,
    totalEstimatedFacts,
    totalMissingFacts,
    totalExpiredFacts,
    liveRange,
    liveRangeLabel: FLOOR_RANGE_LABELS[liveRange],
    earnedFloor: workspace.earnedFloor,
    eligibleForNextFloor,
    pillars: pillarResults,
    balance,
  };
}

/**
 * Deterministic Plan Ranking Rule (SRS Ch. 23 & Ch. 37):
 * 1. Open/In-progress before Blocked (Done moves to bottom)
 * 2. Quick Wins (Impact 4-5 and Effort 1-2) first
 * 3. (2 * Impact) - Effort descending
 * 4. Oldest createdAt first
 */
export function rankPlanSteps(steps: RankedPlanStep[]): RankedPlanStep[] {
  const byId = new Map(steps.map((s) => [s.id, s]));

  const enriched = steps.map((step) => {
    const dep = step.dependsOnStepId ? byId.get(step.dependsOnStepId) : undefined;
    const isBlocked =
      step.status === 'blocked' || Boolean(dep && dep.status !== 'done' && step.status !== 'done');
    const isQuickWin = step.impact >= 4 && step.effort <= 2;
    const priorityScore = 2 * step.impact - step.effort;
    return {
      ...step,
      isBlocked,
      isQuickWin,
      priorityScore,
    };
  });

  return enriched.sort((a, b) => {
    const groupA = a.status === 'done' ? 2 : a.isBlocked ? 1 : 0;
    const groupB = b.status === 'done' ? 2 : b.isBlocked ? 1 : 0;
    if (groupA !== groupB) return groupA - groupB;

    if (groupA === 0) {
      const brokenA = a.id.startsWith('broken-proof-') ? 1 : 0;
      const brokenB = b.id.startsWith('broken-proof-') ? 1 : 0;
      if (brokenA !== brokenB) return brokenB - brokenA;

      if (a.isQuickWin !== b.isQuickWin) {
        return a.isQuickWin ? -1 : 1;
      }
    }

    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }

    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}

/**
 * Derives the workspace Plan list from missing/claimed/expired Seed parts + custom steps,
 * then applies deterministic ranking.
 */
export function buildWorkspacePlan(
  workspace: BrandWorkspace,
  catalog: readonly SeedItemTemplate[],
  now: Date = new Date()
): RankedPlanStep[] {
  const steps: RankedPlanStep[] = [];

  const openBrokenProofItemIds = new Set(
    workspace.customPlanSteps
      .filter((s) => s.status !== 'done' && s.id.startsWith('broken-proof-') && s.linkedItemId)
      .map((s) => s.linkedItemId!)
  );

  for (const tmpl of catalog) {
    const rec = workspace.items[tmpl.id];
    if (rec?.notForUs) continue;
    if (rec === undefined && !tmpl.appliesTo.includes(workspace.brandType)) continue;
    if (openBrokenProofItemIds.has(tmpl.id)) continue;

    const partState = getPartState(rec, now);
    const override = workspace.planOverrides[tmpl.id];

    // If proven and not explicitly kept open, mark as done if it had an override or skip noise
    if (partState === 'proven' && !override) {
      continue;
    }

    const status =
      partState === 'proven'
        ? 'done'
        : override?.status ?? 'open';

    const title =
      partState === 'expired'
        ? `Renew proof: ${tmpl.title}`
        : partState === 'claimed'
          ? `Add proof for: ${tmpl.title}`
          : tmpl.title;

    steps.push({
      id: `step-${tmpl.id}`,
      pillarId: tmpl.pillarId,
      linkedItemId: tmpl.id,
      title,
      whyItMatters: tmpl.whyItMatters,
      firstMove: partState === 'claimed' ? tmpl.howToProve : tmpl.firstMove,
      timeEstimate: tmpl.timeEstimate,
      impact: tmpl.impact,
      effort: tmpl.effort,
      priorityScore: 2 * tmpl.impact - tmpl.effort,
      isQuickWin: tmpl.impact >= 4 && tmpl.effort <= 2,
      status,
      dependsOnStepId: override?.dependsOnStepId,
      isBlocked: false,
      assignee: override?.assignee ?? 'Owner',
      createdAt: override?.createdAt ?? workspace.createdAt,
    });
  }

  for (const custom of workspace.customPlanSteps) {
    steps.push({
      ...custom,
      priorityScore: 2 * custom.impact - custom.effort,
      isQuickWin: custom.impact >= 4 && custom.effort <= 2,
      isBlocked: custom.status === 'blocked',
    });
  }

  return rankPlanSteps(steps);
}
