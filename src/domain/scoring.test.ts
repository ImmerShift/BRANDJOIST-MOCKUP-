import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateBalanceCheck,
  calculatePillarLayerRating,
  calculateQuickScore,
  calculateTruthIndexFromPillars,
  computeStartingFloor,
  getEffectiveFactTag,
  getPartState,
  isValidProof,
  PILLARS,
  rankPlanSteps,
  round1,
  round2,
} from './scoring';
import type { BrandItemRecord, PillarId, RankedPlanStep } from './types';

test('SRS Ch. 37 — Quality cap limits unverified self-reported rating to Inventory + 3', () => {
  const capped = calculatePillarLayerRating({
    inventory: 2.0,
    qualityRaw: 8.5,
    qualityVerified: false,
    perception: null,
    infrastructure: null,
  });
  assert.equal(capped.qualityEffective, 5.0);
  assert.equal(capped.qualityWasCapped, true);
  // (2.0 * 0.4 + 5.0 * 0.3) / 0.7 = 2.3 / 0.7 = 3.2857
  assert.equal(round2(capped.rating), 3.29);

  const verified = calculatePillarLayerRating({
    inventory: 2.0,
    qualityRaw: 8.5,
    qualityVerified: true,
    perception: null,
    infrastructure: null,
  });
  assert.equal(verified.qualityEffective, 8.5);
  assert.equal(verified.qualityWasCapped, false);
});

test('SRS Ch. 37 — Pak Made Round 1 reproduces exact pillar ratings and IBE Score 38.1', () => {
  const r1Inputs: Array<{
    id: PillarId;
    inv: number;
    qual: number;
    infra: number | null;
    expectedRating: number;
    expectedPoints: number;
  }> = [
    { id: 'core_story', inv: 3.6, qual: 5.5, infra: null, expectedRating: 4.41, expectedPoints: 4.41 },
    { id: 'visual_identity', inv: 3.0, qual: 13 / 3, infra: 5.0, expectedRating: 3.82, expectedPoints: 3.82 },
    { id: 'product_experience', inv: 4.0, qual: 20 / 3, infra: null, expectedRating: 5.14, expectedPoints: 7.71 },
    { id: 'market_plan', inv: 2.8, qual: 11 / 3, infra: 5.0, expectedRating: 3.49, expectedPoints: 3.49 },
    { id: 'technology', inv: 2.8, qual: 4.5, infra: 5.0, expectedRating: 3.79, expectedPoints: 3.79 },
    { id: 'brand_activation', inv: 2.6, qual: 4.0, infra: null, expectedRating: 3.2, expectedPoints: 6.4 },
    { id: 'team_branding', inv: 1.6, qual: 3.0, infra: null, expectedRating: 2.2, expectedPoints: 2.2 },
    { id: 'security_trust', inv: 3.6, qual: 14 / 3, infra: 5.0, expectedRating: 4.22, expectedPoints: 6.34 },
  ];

  let totalPoints = 0;
  for (const row of r1Inputs) {
    const pillar = PILLARS.find((p) => p.id === row.id)!;
    const res = calculatePillarLayerRating({
      inventory: row.inv,
      qualityRaw: row.qual,
      qualityVerified: true,
      infrastructure: row.infra,
    });
    assert.equal(round2(res.rating), row.expectedRating, `Mismatch rating on ${row.id}`);
    const pts = (res.rating / 10) * pillar.points;
    assert.ok(Math.abs(round2(pts) - row.expectedPoints) <= 0.02, `Mismatch points on ${row.id}`);
    totalPoints += pts;
  }

  // SRS table prints 38.1 (sum of unrounded is 38.169; rounded points sum is 38.15)
  assert.ok(totalPoints >= 38.1 && totalPoints <= 38.2, `Got ${totalPoints}`);
});

test('SRS Ch. 37 — Pak Made Round 2 reproduces exact IBE Score 41.7 crossing Sprout line', () => {
  const r2Inputs: Array<{ id: PillarId; inv: number; qual: number; infra: number | null }> = [
    { id: 'core_story', inv: 4.0, qual: 17 / 3, infra: null },
    { id: 'visual_identity', inv: 3.4, qual: 13 / 3, infra: 5.0 },
    { id: 'product_experience', inv: 4.0, qual: 20 / 3, infra: null },
    { id: 'market_plan', inv: 3.2, qual: 11 / 3, infra: 5.0 },
    { id: 'technology', inv: 3.2, qual: 4.5, infra: 5.0 },
    { id: 'brand_activation', inv: 3.4, qual: 13 / 3, infra: null },
    { id: 'team_branding', inv: 3.2, qual: 4.0, infra: null },
    { id: 'security_trust', inv: 3.8, qual: 14 / 3, infra: 5.0 },
  ];

  let totalPoints = 0;
  for (const row of r2Inputs) {
    const pillar = PILLARS.find((p) => p.id === row.id)!;
    const res = calculatePillarLayerRating({
      inventory: row.inv,
      qualityRaw: row.qual,
      qualityVerified: true,
      infrastructure: row.infra,
    });
    totalPoints += (res.rating / 10) * pillar.points;
  }

  assert.equal(round1(totalPoints), 41.7);
});

test('SRS Ch. 37 — Truth Index worked example: 4 verified, 4 self-reported, 2 estimated (0.8) = 48.0%', () => {
  const res = calculateTruthIndexFromPillars([
    {
      points: 10,
      facts: [
        { tag: 'verified' },
        { tag: 'verified' },
        { tag: 'verified' },
        { tag: 'verified' },
        { tag: 'self_reported' },
        { tag: 'self_reported' },
        { tag: 'self_reported' },
        { tag: 'self_reported' },
        { tag: 'estimated', confidence: 0.8 },
        { tag: 'estimated', confidence: 0.8 },
        { tag: 'missing' }, // excluded
      ],
    },
  ]);

  assert.equal(res.truthIndex, 48.0);
  assert.equal(res.totalPresentFacts, 10);
  assert.equal(res.isEarlyEstimate, true);
});

test('SRS Ch. 37 — Balance Check test vector: 90 / 90 / 10 yields 43.3 and fires warning', () => {
  const bal = calculateBalanceCheck(90, 90, 10, 50);
  assert.equal(bal.geometricBalance, 43.3);
  assert.equal(bal.threeForceAverage, 63.3);
  assert.equal(bal.warning, true);
  assert.equal(bal.weakestForce, 'trust');

  const balanced = calculateBalanceCheck(70, 72, 68, 60);
  assert.equal(balanced.warning, false);
});

test('SRS Ch. 37 — Quick Score cap rules: all 10 unproven = 70, all 10 verified = 100, all 6 = 60', () => {
  const all10: Record<PillarId, number> = {
    core_story: 10,
    visual_identity: 10,
    product_experience: 10,
    market_plan: 10,
    technology: 10,
    brand_activation: 10,
    team_branding: 10,
    security_trust: 10,
  };
  const allVerified: Record<PillarId, boolean> = {
    core_story: true,
    visual_identity: true,
    product_experience: true,
    market_plan: true,
    technology: true,
    brand_activation: true,
    team_branding: true,
    security_trust: true,
  };
  const all6: Record<PillarId, number> = {
    core_story: 6,
    visual_identity: 6,
    product_experience: 6,
    market_plan: 6,
    technology: 6,
    brand_activation: 6,
    team_branding: 6,
    security_trust: 6,
  };

  assert.equal(calculateQuickScore(all10, {}), 70);
  assert.equal(calculateQuickScore(all10, allVerified), 100);
  assert.equal(calculateQuickScore(all6, {}), 60);
});

test('SRS Ch. 37 — Starting floor chooses lower of quiz and first score, caps unproven at Sprout', () => {
  // Pak Made: quiz [50, 50, 50, 50, 25] -> 47.5 (Sprout), first score 35.1 (Seed) -> Seed
  const made = computeStartingFloor({
    quizAnswers: [50, 50, 50, 50, 25],
    firstIbeScore: 35.1,
    hasAnyVerifiedProof: true,
  });
  assert.equal(made.quizScore, 47.5);
  assert.equal(made.quizFloor, 'sprout');
  assert.equal(made.startingFloor, 'seed');

  // Unproven high claims cannot exceed Sprout
  const unprovenStar = computeStartingFloor({
    quizAnswers: [100, 100, 100, 100, 100],
    firstIbeScore: 80,
    hasAnyVerifiedProof: false,
  });
  assert.equal(unprovenStar.startingFloor, 'sprout');
});

test('SRS Invariant — Verified tag requires valid proof and respects 14-day expiry grace', () => {
  assert.equal(isValidProof(undefined), false);
  assert.equal(
    isValidProof({
      type: 'link',
      label: 'Site',
      urlOrRef: 'not-a-url',
      addedBy: 'owner',
      addedAt: '2026-11-01T00:00:00Z',
    }),
    false
  );

  const now = new Date('2026-11-22T00:00:00Z');
  const validRec: BrandItemRecord = {
    itemId: 'x',
    answer: 'Published website',
    factTag: 'verified',
    proof: {
      type: 'link',
      label: 'Website',
      urlOrRef: 'https://rumahmade.example',
      addedBy: 'owner',
      addedAt: '2026-10-01T00:00:00Z',
      expiresAt: '2026-11-15T00:00:00Z', // 7 days ago -> inside 14-day grace
    },
    updatedBy: 'owner',
    updatedAt: '2026-10-01T00:00:00Z',
  };
  assert.equal(getEffectiveFactTag(validRec, now), 'verified');
  assert.equal(getPartState(validRec, now), 'proven');

  const expiredRec: BrandItemRecord = {
    ...validRec,
    proof: {
      ...validRec.proof!,
      expiresAt: '2026-11-01T00:00:00Z', // 21 days ago -> past 14-day grace
    },
  };
  assert.equal(getEffectiveFactTag(expiredRec, now), 'self_reported');
  assert.equal(getPartState(expiredRec, now), 'expired');
});

test('SRS Ch. 37 — Deterministic Plan ranking orders B (Quick Win), A, D, C (Blocked)', () => {
  const steps: RankedPlanStep[] = [
    {
      id: 'A',
      pillarId: 'core_story',
      title: 'Step A (High impact, high effort)',
      whyItMatters: '',
      firstMove: '',
      timeEstimate: '2 hours',
      impact: 5,
      effort: 4,
      priorityScore: 0,
      isQuickWin: false,
      status: 'open',
      isBlocked: false,
      assignee: 'Owner',
      createdAt: '2026-11-01T10:00:00Z',
    },
    {
      id: 'B',
      pillarId: 'brand_activation',
      title: 'Step B (Quick Win)',
      whyItMatters: '',
      firstMove: '',
      timeEstimate: '30 min',
      impact: 4,
      effort: 1,
      priorityScore: 0,
      isQuickWin: false,
      status: 'open',
      isBlocked: false,
      assignee: 'Owner',
      createdAt: '2026-11-02T10:00:00Z',
    },
    {
      id: 'C',
      pillarId: 'market_plan',
      title: 'Step C (Blocked by A)',
      whyItMatters: '',
      firstMove: '',
      timeEstimate: '1 hour',
      impact: 5,
      effort: 1,
      priorityScore: 0,
      isQuickWin: false,
      status: 'open',
      dependsOnStepId: 'A',
      isBlocked: false,
      assignee: 'Owner',
      createdAt: '2026-11-01T09:00:00Z',
    },
    {
      id: 'D',
      pillarId: 'team_branding',
      title: 'Step D (Lower priority)',
      whyItMatters: '',
      firstMove: '',
      timeEstimate: '1 hour',
      impact: 3,
      effort: 2,
      priorityScore: 0,
      isQuickWin: false,
      status: 'open',
      isBlocked: false,
      assignee: 'Owner',
      createdAt: '2026-11-01T08:00:00Z',
    },
  ];

  const ranked = rankPlanSteps(steps);
  assert.deepEqual(
    ranked.map((s) => s.id),
    ['B', 'A', 'D', 'C']
  );
  assert.equal(ranked[0].isQuickWin, true);
  assert.equal(ranked[3].isBlocked, true);
});

test('Live 85-part Rumah Made preset matches SRS Ch. 37 progression milestones', async () => {
  const { createRumahMadeWorkspace } = await import('./sampleData');
  const { evaluateWorkspace } = await import('./scoring');
  const { SEED_CATALOG } = await import('./seedCatalog');

  assert.equal(SEED_CATALOG.length, 85);
  const refDate = new Date('2026-11-22T06:00:00Z');

  const r0 = evaluateWorkspace(createRumahMadeWorkspace(0), SEED_CATALOG, refDate);
  const r1 = evaluateWorkspace(createRumahMadeWorkspace(1), SEED_CATALOG, refDate);
  const r2 = evaluateWorkspace(createRumahMadeWorkspace(2), SEED_CATALOG, refDate);

  assert.equal(r0.ibeScore, 35.1);
  assert.ok(Math.abs(r0.truthIndex - 35.8) <= 0.5, `Expected ~35.8%, got ${r0.truthIndex}%`);
  assert.equal(r0.earnedFloor, 'seed');

  assert.equal(r1.ibeScore, 38.1);
  assert.ok(Math.abs(r1.truthIndex - 53.1) <= 0.6, `Expected ~53.1%, got ${r1.truthIndex}%`);
  assert.equal(r1.earnedFloor, 'seed');

  assert.equal(r2.ibeScore, 41.7);
  assert.ok(Math.abs(r2.truthIndex - 61.4) <= 0.6, `Expected ~61.4%, got ${r2.truthIndex}%`);
  assert.equal(r2.earnedFloor, 'sprout');
});

