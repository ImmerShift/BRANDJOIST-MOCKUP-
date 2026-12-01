import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBrandHeartSparklines,
  computeSparklineYDomain,
  formatSparklineDelta,
  getSparklineTrendMeta,
} from './brandHeartSparkline';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace } from './scoring';
import { SEED_CATALOG } from './seedCatalog';

test('buildBrandHeartSparklines builds 6-month IBE and Truth sparkline series from workspace.recheckSnapshots synced to live score', () => {
  const ws = createRumahMadeWorkspace(0);
  // Prove historical points come strictly from recheckSnapshots, not workspace.history
  const wsWithoutHistory = { ...ws, history: [] };
  const score = evaluateWorkspace(wsWithoutHistory, SEED_CATALOG);
  const bundle = buildBrandHeartSparklines({
    workspace: wsWithoutHistory,
    score,
    referenceDate: new Date('2026-11-27T00:00:00Z'),
  });

  assert.equal(bundle.ibe.points.length, 6);
  assert.equal(bundle.truth.points.length, 6);
  assert.equal(bundle.ibe.populatedCount, 6);
  assert.equal(bundle.truth.populatedCount, 6);
  assert.equal(bundle.snapshotCount, 5);
  assert.equal(bundle.ibe.points[0].value, 24.6);
  assert.equal(bundle.truth.points[0].value, 8.4);
  assert.equal(bundle.ibe.points[4].value, 33.9);
  assert.equal(bundle.truth.points[4].value, 32.4);
  assert.equal(bundle.ibe.latestValue, score.ibeScore);
  assert.equal(bundle.truth.latestValue, score.truthIndex);
  assert.equal(bundle.ibe.direction, 'up');
  assert.equal(bundle.truth.direction, 'up');
  assert.ok((bundle.ibe.netDelta ?? 0) > 0);
  assert.ok((bundle.truth.netDelta ?? 0) > 0);
  assert.equal(bundle.windowLabel, 'Jun – Nov 2026');
});

test('buildBrandHeartSparklines ignores divergent workspace.history entries and reflects custom recheckSnapshots', () => {
  const base = createRumahMadeWorkspace(0);
  const customWs = {
    ...base,
    history: [
      {
        id: 'h-divergent',
        version: 2,
        timestamp: '2026-08-15T10:00:00Z',
        actor: 'owner' as const,
        summary: 'Unrelated history log that must not override recheckSnapshots',
        ibeScore: 95.0,
        truthIndex: 95.0,
      },
    ],
    recheckSnapshots: [
      {
        ...(base.recheckSnapshots![0]),
        id: 'rc-sep-only',
        createdAt: '2026-09-10T10:00:00Z',
        ibeScore: 42.0,
        truthIndex: 55.0,
      },
      {
        ...(base.recheckSnapshots![0]),
        id: 'rc-jul-only',
        createdAt: '2026-07-10T10:00:00Z',
        ibeScore: 30.0,
        truthIndex: 20.0,
      },
    ],
  };
  const score = evaluateWorkspace(customWs, SEED_CATALOG);
  const bundle = buildBrandHeartSparklines({
    workspace: customWs,
    score,
    referenceDate: new Date('2026-11-27T00:00:00Z'),
  });

  // Jun = null (before first snapshot), Jul = 30.0 (recorded), Aug = 30.0 (carried, not 95.0!),
  // Sep = 42.0 (recorded), Oct = 42.0 (carried), Nov = live score
  assert.equal(bundle.snapshotCount, 2);
  assert.equal(bundle.ibe.points[0].value, null);
  assert.equal(bundle.ibe.points[1].value, 30.0);
  assert.equal(bundle.ibe.points[1].source, 'recorded');
  assert.equal(bundle.ibe.points[2].value, 30.0);
  assert.equal(bundle.ibe.points[2].source, 'carried');
  assert.equal(bundle.ibe.points[3].value, 42.0);
  assert.equal(bundle.ibe.points[3].source, 'recorded');
  assert.equal(bundle.ibe.points[4].value, 42.0);
  assert.equal(bundle.ibe.points[4].source, 'carried');
  assert.equal(bundle.ibe.points[5].value, score.ibeScore);
});

test('buildBrandHeartSparklines reflects Round 2 improvements in live closing values and net deltas', () => {
  const ws0 = createRumahMadeWorkspace(0);
  const ws2 = createRumahMadeWorkspace(2);
  const bundle0 = buildBrandHeartSparklines({
    workspace: ws0,
    score: evaluateWorkspace(ws0, SEED_CATALOG),
    referenceDate: new Date('2026-11-27T00:00:00Z'),
  });
  const bundle2 = buildBrandHeartSparklines({
    workspace: ws2,
    score: evaluateWorkspace(ws2, SEED_CATALOG),
    referenceDate: new Date('2026-11-27T00:00:00Z'),
  });

  assert.ok((bundle2.ibe.latestValue ?? 0) > (bundle0.ibe.latestValue ?? 0));
  assert.ok((bundle2.truth.latestValue ?? 0) > (bundle0.truth.latestValue ?? 0));
  assert.ok((bundle2.ibe.netDelta ?? 0) > (bundle0.ibe.netDelta ?? 0));
  assert.ok((bundle2.truth.netDelta ?? 0) > (bundle0.truth.netDelta ?? 0));
});

test('buildBrandHeartSparklines handles brand-new workspace with empty recheckSnapshots honestly', () => {
  const fresh = {
    ...createRumahMadeWorkspace(0),
    id: 'fresh-co',
    name: 'Fresh Co',
    items: {},
    history: [],
    recheckSnapshots: [],
    heartVersion: 1,
  };
  const score = evaluateWorkspace(fresh, SEED_CATALOG);
  const bundle = buildBrandHeartSparklines({
    workspace: fresh,
    score,
    referenceDate: new Date('2026-11-27T00:00:00Z'),
  });

  assert.equal(bundle.ibe.points.length, 6);
  assert.equal(bundle.ibe.populatedCount, 1);
  assert.equal(bundle.truth.populatedCount, 1);
  assert.equal(bundle.snapshotCount, 0);
  assert.equal(bundle.ibe.points[0].value, null);
  assert.equal(bundle.ibe.points[5].value, score.ibeScore);
  assert.equal(bundle.ibe.netDelta, 0);
  assert.equal(bundle.ibe.direction, 'flat');
  assert.ok(bundle.ibe.yDomain[1] - bundle.ibe.yDomain[0] >= 12);
});

test('computeSparklineYDomain enforces clean minimum visual span and 0..100 bounds', () => {
  const empty = computeSparklineYDomain([]);
  assert.deepEqual(empty, [0, 100]);

  const flatLow = computeSparklineYDomain([2, 2, 2]);
  assert.equal(flatLow[0], 0);
  assert.equal(flatLow[1], 20);

  const flatHigh = computeSparklineYDomain([98, 98]);
  assert.equal(flatHigh[0], 80);
  assert.equal(flatHigh[1], 100);

  const subtle = computeSparklineYDomain([40, 41, 42]);
  assert.ok(subtle[1] - subtle[0] >= 12);
  assert.ok(subtle[0] < 40 && subtle[1] > 42);
});

test('formatSparklineDelta formats positive, negative, zero, and null deltas cleanly', () => {
  assert.equal(formatSparklineDelta(7.14), '+7.1');
  assert.equal(formatSparklineDelta(-2.35, '%'), '-2.4%');
  assert.equal(formatSparklineDelta(0, '%'), '0.0%');
  assert.equal(formatSparklineDelta(null), '—');
});

test('getSparklineTrendMeta classifies positive, negative, and stable 6-month trends accurately', () => {
  const base = createRumahMadeWorkspace(0);

  // Declining workspace: start 52.0 -> live ~35.1 => down
  const decliningWs = {
    ...base,
    recheckSnapshots: [
      {
        ...base.recheckSnapshots![0],
        id: 'rc-decline-start',
        createdAt: '2026-06-18T08:30:00Z',
        ibeScore: 52.0,
        truthIndex: 64.0,
      },
    ],
  };
  const liveScore = evaluateWorkspace(decliningWs, SEED_CATALOG);
  const decliningBundle = buildBrandHeartSparklines({
    workspace: decliningWs,
    score: liveScore,
    referenceDate: new Date('2026-11-27T00:00:00Z'),
  });
  const downMeta = getSparklineTrendMeta(decliningBundle.ibe);
  assert.equal(downMeta.direction, 'down');
  assert.equal(downMeta.label, 'Down');
  assert.match(downMeta.ariaLabel, /negative/i);

  // Positive trend
  const upMeta = getSparklineTrendMeta({
    label: 'IBE Score',
    direction: 'up',
    netDelta: 10.5,
    unitSuffix: '',
    populatedCount: 6,
  });
  assert.equal(upMeta.direction, 'up');
  assert.equal(upMeta.label, 'Up');
  assert.match(upMeta.tooltip, /\+10\.5/);

  // Stable (flat) trend
  const flatMeta = getSparklineTrendMeta({
    label: 'Truth Index',
    direction: 'flat',
    netDelta: 0,
    unitSuffix: '%',
    populatedCount: 6,
  });
  assert.equal(flatMeta.direction, 'flat');
  assert.equal(flatMeta.label, 'Stable');
  assert.match(flatMeta.ariaLabel, /stable/i);
});
