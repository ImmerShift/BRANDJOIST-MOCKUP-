import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecheckTrendSeries,
  computeTrendSummary,
  computeTrendYDomain,
} from './recheckTrend';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import type { RecheckSnapshot } from './types';

function makeSnapshot(overrides: Partial<RecheckSnapshot>): RecheckSnapshot {
  return {
    id: 'rc-1',
    createdAt: '2026-10-15T10:00:00Z',
    heartVersion: 1,
    ibeScore: 31.8,
    truthIndex: 24.5,
    earnedFloor: 'seed',
    verifiedCount: 14,
    missingCount: 33,
    countsTowardFloorCooldown: true,
    pillarPoints: {
      core_story: 3.4,
      visual_identity: 3.1,
      product_experience: 6.2,
      market_plan: 2.9,
      technology: 3.2,
      brand_activation: 4.8,
      team_branding: 2.7,
      security_trust: 5.5,
    },
    ...overrides,
  };
}

test('1. buildRecheckTrendSeries sorts snapshots, history, and live point chronologically and deduplicates close timestamps', () => {
  const ws = createRumahMadeWorkspace(0);
  const liveScore = evaluateWorkspace(ws, SEED_CATALOG, new Date('2026-11-23T12:00:00Z'));

  const snapOlder = makeSnapshot({
    id: 'rc-old',
    createdAt: '2026-10-10T09:00:00Z',
    ibeScore: 30.2,
    truthIndex: 21.0,
    heartVersion: 1,
  });
  const snapNewer = makeSnapshot({
    id: 'rc-new',
    createdAt: '2026-11-10T09:00:00Z',
    ibeScore: 34.4,
    truthIndex: 33.5,
    heartVersion: 3,
  });

  // History entry within 30s of snapNewer should be deduplicated in favor of formal recheck
  const duplicateHistory = {
    id: 'h-dup',
    version: 3,
    timestamp: '2026-11-10T09:00:25Z',
    actor: 'owner' as const,
    summary: 'Duplicate log right next to formal recheck',
    ibeScore: 34.4,
    truthIndex: 33.5,
  };

  const midHistory = {
    id: 'h-mid',
    version: 2,
    timestamp: '2026-10-25T12:00:00Z',
    actor: 'helper' as const,
    summary: 'Added verified room photos',
    ibeScore: 32.5,
    truthIndex: 28.0,
  };

  const series = buildRecheckTrendSeries({
    snapshots: [snapNewer, snapOlder], // newest-first as stored in workspace
    history: [duplicateHistory, midHistory],
    liveScore,
    liveHeartVersion: ws.heartVersion,
    liveEarnedFloor: ws.earnedFloor,
    includeHistoryMilestones: true,
    includeLivePoint: true,
    now: new Date('2026-11-23T12:00:00Z'),
  });

  assert.equal(series.length, 4);
  assert.deepEqual(
    series.map((p) => p.kind),
    ['recheck', 'history', 'recheck', 'live']
  );
  assert.equal(series[0].id, 'rc-old');
  assert.equal(series[0].recheckSnapshotIndex, 1);
  assert.equal(series[2].id, 'rc-new');
  assert.equal(series[2].recheckSnapshotIndex, 0);
  assert.equal(series[3].shortDate, 'Live now');
  assert.ok(series[0].timestampMs < series[1].timestampMs);
  assert.ok(series[1].timestampMs < series[2].timestampMs);
  assert.ok(series[2].timestampMs < series[3].timestampMs);
});

test('2. buildRecheckTrendSeries omits duplicate live point right after a matching formal Re-Check', () => {
  const ws = createRumahMadeWorkspace(0);
  const now = new Date('2026-11-23T12:00:00Z');
  const liveScore = evaluateWorkspace(ws, SEED_CATALOG, now);

  const justTaken = makeSnapshot({
    id: 'rc-just-now',
    createdAt: new Date(now.getTime() - 2 * 60 * 1000).toISOString(),
    ibeScore: liveScore.ibeScore,
    truthIndex: liveScore.truthIndex,
    heartVersion: ws.heartVersion,
  });

  const series = buildRecheckTrendSeries({
    snapshots: [justTaken],
    history: [],
    liveScore,
    liveHeartVersion: ws.heartVersion,
    liveEarnedFloor: ws.earnedFloor,
    includeHistoryMilestones: false,
    includeLivePoint: true,
    now,
  });

  assert.equal(series.length, 1);
  assert.equal(series[0].kind, 'recheck');
});

test('3. computeTrendSummary calculates accurate deltas, peaks, counts, and time span', () => {
  const s1 = makeSnapshot({
    id: 'rc-1',
    createdAt: '2026-10-01T00:00:00Z',
    ibeScore: 31.8,
    truthIndex: 24.5,
  });
  const s2 = makeSnapshot({
    id: 'rc-2',
    createdAt: '2026-10-31T00:00:00Z',
    ibeScore: 44.2,
    truthIndex: 61.4,
    earnedFloor: 'sprout',
  });
  const s3 = makeSnapshot({
    id: 'rc-3',
    createdAt: '2026-11-20T00:00:00Z',
    ibeScore: 41.7,
    truthIndex: 58.0,
    earnedFloor: 'sprout',
  });

  const points = buildRecheckTrendSeries({
    snapshots: [s3, s2, s1],
    includeHistoryMilestones: false,
    includeLivePoint: false,
  });

  const summary = computeTrendSummary(points);
  assert.equal(summary.pointCount, 3);
  assert.equal(summary.recheckCount, 3);
  assert.equal(summary.firstIbeScore, 31.8);
  assert.equal(summary.latestIbeScore, 41.7);
  assert.equal(summary.ibeDeltaFromStart, 9.9);
  assert.equal(summary.truthDeltaFromStart, 33.5);
  assert.equal(summary.peakIbeScore, 44.2);
  assert.equal(summary.peakTruthIndex, 61.4);
  assert.equal(summary.timeSpanDays, 50);
});

test('4. computeTrendYDomain preserves full 0-100 scale and calculates bounded zoomed domains', () => {
  const points = buildRecheckTrendSeries({
    snapshots: [
      makeSnapshot({ id: 'a', createdAt: '2026-10-01T00:00:00Z', ibeScore: 32, truthIndex: 25 }),
      makeSnapshot({ id: 'b', createdAt: '2026-11-01T00:00:00Z', ibeScore: 42, truthIndex: 54 }),
    ],
    includeHistoryMilestones: false,
    includeLivePoint: false,
  });

  assert.deepEqual(computeTrendYDomain(points, 'both', 'full'), [0, 100]);

  const zoomedBoth = computeTrendYDomain(points, 'both', 'zoom');
  assert.ok(zoomedBoth[0] >= 0 && zoomedBoth[0] <= 25);
  assert.ok(zoomedBoth[1] <= 100 && zoomedBoth[1] >= 54);

  const zoomedIbe = computeTrendYDomain(points, 'ibe', 'zoom');
  assert.ok(zoomedIbe[0] >= 15 && zoomedIbe[0] <= 32);
  assert.ok(zoomedIbe[1] >= 42 && zoomedIbe[1] <= 60);

  // Empty array safely falls back to [0, 100]
  assert.deepEqual(computeTrendYDomain([], 'both', 'zoom'), [0, 100]);
});
