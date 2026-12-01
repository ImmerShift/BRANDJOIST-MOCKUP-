import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNextThreeMoves } from './nextMoves';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace } from './scoring';
import { SEED_CATALOG } from './seedCatalog';

test('computeNextThreeMoves returns 3 concrete moves and 4 core loop steps for a fresh Seed workspace', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const plan = computeNextThreeMoves(ws, score, SEED_CATALOG);

  assert.equal(plan.moves.length, 3);
  assert.deepEqual(
    plan.moves.map((m) => m.stepNumber),
    [1, 2, 3]
  );
  assert.equal(plan.loopSteps.length, 4);
  assert.equal(plan.nextFloorTarget?.nextFloor, 'sprout');
  assert.equal(plan.nextFloorTarget?.ibeThreshold, 41);
  assert.ok(plan.moves.every((m) => m.title.length > 0 && m.ctaLabel.length > 0));
});

test('computeNextThreeMoves puts expired or unreachable proof repairs first', () => {
  const ws = createRumahMadeWorkspace(1);
  const firstVerifiedId = Object.keys(ws.items).find(
    (id) => ws.items[id]?.factTag === 'verified' && ws.items[id]?.proof
  );
  assert.ok(firstVerifiedId, 'expected at least one verified item in sample round 1');

  ws.items[firstVerifiedId] = {
    ...ws.items[firstVerifiedId],
    proof: {
      ...ws.items[firstVerifiedId].proof!,
      // Expired well past the 14-day grace window
      expiresAt: '2020-01-01T00:00:00.000Z',
    },
  };

  const now = new Date('2026-06-01T00:00:00.000Z');
  const score = evaluateWorkspace(ws, SEED_CATALOG, now);
  const plan = computeNextThreeMoves(ws, score, SEED_CATALOG, now);

  assert.ok(plan.urgentProofIssuesCount >= 1);
  assert.equal(plan.moves[0].urgency, 'urgent');
  assert.equal(plan.moves[0].loopStage, 'attach_proof');
  assert.equal(plan.moves[0].action.type, 'mission');
  if (plan.moves[0].action.type === 'mission') {
    assert.equal(plan.moves[0].action.itemId, firstVerifiedId);
  }
});

test('computeNextThreeMoves puts Floor Promotion at step #1 when eligible for next floor', () => {
  const ws = createRumahMadeWorkspace(2);
  // Keep earnedFloor at seed while score is already >= 41
  ws.earnedFloor = 'seed';
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  assert.equal(score.eligibleForNextFloor, 'sprout');

  const plan = computeNextThreeMoves(ws, score, SEED_CATALOG);
  assert.equal(plan.nextFloorTarget?.eligibleNow, true);
  assert.equal(plan.moves[0].loopStage, 'climb_floor');
  assert.equal(plan.moves[0].action.type, 'promote_floor');
  assert.match(plan.moves[0].title, /Sprout/i);
});

test('computeNextThreeMoves surfaces Re-Check when workspace gained score since last snapshot', () => {
  const ws = createRumahMadeWorkspace(1);
  ws.earnedFloor = 'sprout';
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  // Simulate an older snapshot with significantly lower IBE & Truth Index
  ws.recheckSnapshots = [
    {
      id: 'snap-old',
      createdAt: '2026-05-01T00:00:00.000Z',
      heartVersion: 1,
      ibeScore: Math.max(0, score.ibeScore - 8),
      truthIndex: Math.max(0, score.truthIndex - 15),
      earnedFloor: 'seed',
      verifiedCount: 2,
      missingCount: 40,
      countsTowardFloorCooldown: true,
      pillarPoints: {
        core_story: 3,
        visual_identity: 3,
        product_experience: 4,
        market_plan: 3,
        technology: 3,
        brand_activation: 5,
        team_branding: 3,
        security_trust: 4,
      },
    },
  ];

  const plan = computeNextThreeMoves(ws, score, SEED_CATALOG, new Date('2026-05-10T00:00:00.000Z'));
  assert.equal(plan.hasUnrecordedProgress, true);
  assert.ok(plan.unrecordedIbeDelta >= 7);
  assert.ok(
    plan.moves.some((m) => m.action.type === 'recheck'),
    'expected Re-Check move to be surfaced in Next 3 Moves'
  );
});

test('computeNextThreeMoves flags unreachable Proof Check verdict as an urgent repair', () => {
  const ws = createRumahMadeWorkspace(1);
  ws.earnedFloor = 'sprout';
  const verifiedId = Object.keys(ws.items).find(
    (id) => ws.items[id]?.factTag === 'verified' && ws.items[id]?.proof
  );
  assert.ok(verifiedId);

  ws.items[verifiedId] = {
    ...ws.items[verifiedId],
    proof: {
      ...ws.items[verifiedId].proof!,
      verification: {
        verdict: 'unreachable',
        checkedAt: '2026-05-01T00:00:00.000Z',
        summary: 'HTTP 404 Not Found',
      },
    },
  };

  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const plan = computeNextThreeMoves(ws, score, SEED_CATALOG);
  assert.equal(plan.moves[0].urgency, 'urgent');
  assert.match(plan.moves[0].reason, /could not reach/i);
});

test('computeNextThreeMoves surfaces proof attachment when unproven claims drag Truth Index below 60%', () => {
  const ws = createRumahMadeWorkspace(0);
  // Add several self-reported claims so Truth Index is 0%
  for (const tmpl of SEED_CATALOG.slice(0, 6)) {
    ws.items[tmpl.id] = {
      itemId: tmpl.id,
      answer: 'Draft answer without proof yet',
      factTag: 'self_reported',
      updatedBy: 'owner',
      updatedAt: '2026-05-01T00:00:00.000Z',
    };
  }
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  assert.ok(score.truthIndex < 60);

  const plan = computeNextThreeMoves(ws, score, SEED_CATALOG);
  assert.equal(plan.moves[0].loopStage, 'attach_proof');
  assert.match(plan.moves[0].impactLabel, /Truth/);
});
