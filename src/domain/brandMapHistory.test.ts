import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSixMonthProgressionSeries,
  computeHistoryYDomain,
  computeSixMonthSummary,
} from './brandMapHistory';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import type { HistoryEntry, RecheckSnapshot } from './types';

test('brandMapHistory', async (t) => {
  await t.test('builds exactly 6 rolling monthly buckets and preserves raw workspace.history entries per month', () => {
    const history: HistoryEntry[] = [
      {
        id: 'h-1',
        version: 1,
        timestamp: '2026-06-15T09:00:00Z',
        actor: 'owner',
        summary: 'June baseline recorded',
        ibeScore: 25.0,
        truthIndex: 10.0,
      },
      {
        id: 'h-2',
        version: 2,
        timestamp: '2026-07-05T09:00:00Z',
        actor: 'owner',
        summary: 'Early July proof',
        ibeScore: 28.0,
        truthIndex: 16.0,
      },
      {
        id: 'h-3',
        version: 3,
        timestamp: '2026-07-24T12:00:00Z',
        actor: 'helper',
        summary: 'Late July proof verified',
        ibeScore: 30.5,
        truthIndex: 22.5,
      },
      {
        id: 'h-4',
        version: 4,
        timestamp: '2026-09-12T10:00:00Z',
        actor: 'owner',
        summary: 'September visual identity milestone',
        ibeScore: 33.4,
        truthIndex: 31.0,
      },
      {
        id: 'h-5',
        version: 5,
        timestamp: '2026-11-10T10:00:00Z',
        actor: 'owner',
        summary: 'November milestone',
        ibeScore: 38.2,
        truthIndex: 49.0,
      },
    ];

    const series = buildSixMonthProgressionSeries({
      history,
      referenceDate: new Date('2026-11-27T12:00:00Z'),
    });

    assert.equal(series.length, 6);
    assert.deepEqual(
      series.map((p) => p.monthKey),
      ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11']
    );

    // July has 2 workspace history entries -> closing value is h-3, min/max & entries preserved
    const july = series[1];
    assert.equal(july.ibeScore, 30.5);
    assert.equal(july.truthIndex, 22.5);
    assert.equal(july.ibeMin, 28.0);
    assert.equal(july.ibeMax, 30.5);
    assert.equal(july.eventCount, 2);
    assert.equal(july.entries.length, 2);
    assert.equal(july.latestActor, 'helper');
    assert.equal(july.ibeDeltaMoM, 5.5);
    assert.equal(july.truthDeltaMoM, 12.5);

    // August had no updates -> carried forward honestly from July
    const aug = series[2];
    assert.equal(aug.source, 'carried');
    assert.equal(aug.ibeScore, 30.5);
    assert.equal(aug.truthIndex, 22.5);
    assert.equal(aug.entries.length, 0);
    assert.equal(aug.ibeDeltaMoM, 0);

    const summary = computeSixMonthSummary(series);
    assert.equal(summary.windowLabel, 'Jun – Nov 2026');
    assert.equal(summary.recordedMonthCount, 4);
    assert.equal(summary.populatedMonthCount, 6);
    assert.equal(summary.totalHistoryEntries, 5);
    assert.equal(summary.ibeNetDelta, 13.2);
    assert.equal(summary.truthNetDelta, 39.0);
    assert.equal(summary.peakIbeScore, 38.2);
    assert.equal(summary.peakTruthIndex, 49.0);
  });

  await t.test('filters workspace.history accurately by owner vs helper actor', () => {
    const refDate = new Date('2026-11-27T12:00:00Z');
    const ws = createRumahMadeWorkspace(2);

    const helperSeries = buildSixMonthProgressionSeries({
      history: ws.history,
      actorFilter: 'helper',
      referenceDate: refDate,
    });
    const helperSummary = computeSixMonthSummary(helperSeries);

    // Helper logged entries in Aug (v3), Oct (v5), and Nov (v15)
    assert.equal(helperSummary.totalHistoryEntries, 3);
    assert.equal(helperSeries[0].source, 'empty'); // Jun was owner-only
    assert.equal(helperSeries[1].source, 'empty'); // Jul was owner-only
    assert.equal(helperSeries[2].source, 'recorded'); // Aug helper
    assert.equal(helperSeries[2].latestActor, 'helper');
    assert.equal(helperSeries[4].source, 'recorded'); // Oct helper
    assert.equal(helperSeries[5].source, 'recorded'); // Nov helper

    const ownerSeries = buildSixMonthProgressionSeries({
      history: ws.history,
      actorFilter: 'owner',
      referenceDate: refDate,
    });
    const ownerSummary = computeSixMonthSummary(ownerSeries);
    assert.equal(ownerSummary.totalHistoryEntries, 5);
    assert.equal(ownerSeries[0].latestActor, 'owner');
  });

  await t.test('syncs final month with live Rumah Made score across Start and Round 2', () => {
    const refDate = new Date('2026-11-27T12:00:00Z');
    const wsStart = createRumahMadeWorkspace(0);
    const scoreStart = evaluateWorkspace(wsStart, SEED_CATALOG, refDate);
    const seriesStart = buildSixMonthProgressionSeries({
      history: wsStart.history,
      liveScore: scoreStart,
      liveHeartVersion: wsStart.heartVersion,
      liveEarnedFloor: wsStart.earnedFloor,
      referenceDate: refDate,
    });

    const wsRound2 = createRumahMadeWorkspace(2);
    const scoreRound2 = evaluateWorkspace(wsRound2, SEED_CATALOG, refDate);
    const seriesRound2 = buildSixMonthProgressionSeries({
      history: wsRound2.history,
      liveScore: scoreRound2,
      liveHeartVersion: wsRound2.heartVersion,
      liveEarnedFloor: wsRound2.earnedFloor,
      referenceDate: refDate,
    });

    assert.equal(seriesStart.length, 6);
    assert.equal(seriesStart[5].ibeScore, scoreStart.ibeScore);
    assert.equal(seriesStart[5].truthIndex, scoreStart.truthIndex);
    assert.equal(seriesStart[5].entries.length, 1);

    assert.equal(seriesRound2.length, 6);
    assert.equal(seriesRound2[5].ibeScore, scoreRound2.ibeScore);
    assert.equal(seriesRound2[5].truthIndex, scoreRound2.truthIndex);
    assert.equal(seriesRound2[5].entries.length, 3);
    assert.ok((seriesRound2[5].ibeScore ?? 0) > (seriesStart[5].ibeScore ?? 0));
    assert.ok((seriesRound2[5].truthIndex ?? 0) > (seriesStart[5].truthIndex ?? 0));
  });

  await t.test('leaves pre-launch months empty for brand-new workspaces without inventing fake history', () => {
    const newBrandHistory: HistoryEntry[] = [
      {
        id: 'h-new',
        version: 1,
        timestamp: '2026-11-27T08:00:00Z',
        actor: 'owner',
        summary: 'Created workspace via Quick Score onboarding.',
        ibeScore: 34.0,
        truthIndex: 0,
      },
    ];

    const series = buildSixMonthProgressionSeries({
      history: newBrandHistory,
      referenceDate: new Date('2026-11-27T12:00:00Z'),
    });

    assert.equal(series.length, 6);
    for (let i = 0; i < 5; i += 1) {
      assert.equal(series[i].source, 'empty');
      assert.equal(series[i].ibeScore, null);
      assert.equal(series[i].truthIndex, null);
    }
    assert.equal(series[5].source, 'recorded');
    assert.equal(series[5].ibeScore, 34.0);
    assert.equal(series[5].truthIndex, 0);

    const summary = computeSixMonthSummary(series);
    assert.equal(summary.recordedMonthCount, 1);
    assert.equal(summary.populatedMonthCount, 1);
    assert.equal(summary.totalHistoryEntries, 1);
    assert.equal(summary.ibeNetDelta, 0);
  });

  await t.test('computes full 0..100 and bounded focused Y-axis domains accurately', () => {
    const snaps: RecheckSnapshot[] = [
      {
        id: 'rc-1',
        createdAt: '2026-08-10T09:00:00Z',
        heartVersion: 2,
        ibeScore: 31.2,
        truthIndex: 24.5,
        earnedFloor: 'seed',
        verifiedCount: 12,
        missingCount: 30,
        countsTowardFloorCooldown: true,
        pillarPoints: {
          core_story: 4,
          visual_identity: 4,
          product_experience: 4,
          market_plan: 4,
          technology: 4,
          brand_activation: 4,
          team_branding: 3,
          security_trust: 4.2,
        },
      },
      {
        id: 'rc-2',
        createdAt: '2026-11-15T09:00:00Z',
        heartVersion: 8,
        ibeScore: 44.8,
        truthIndex: 62.0,
        earnedFloor: 'sprout',
        verifiedCount: 29,
        missingCount: 15,
        countsTowardFloorCooldown: true,
        pillarPoints: {
          core_story: 6,
          visual_identity: 6,
          product_experience: 6,
          market_plan: 5,
          technology: 5.5,
          brand_activation: 5.5,
          team_branding: 5,
          security_trust: 5.8,
        },
      },
    ];

    const series = buildSixMonthProgressionSeries({
      history: [],
      recheckSnapshots: snaps,
      referenceDate: new Date('2026-11-27T12:00:00Z'),
    });

    assert.deepEqual(computeHistoryYDomain(series, 'both', 'full'), [0, 100]);

    const focusedBoth = computeHistoryYDomain(series, 'both', 'focused');
    assert.ok(focusedBoth[0] >= 0 && focusedBoth[0] <= 24.5);
    assert.ok(focusedBoth[1] <= 100 && focusedBoth[1] >= 62.0);
    assert.ok(focusedBoth[1] - focusedBoth[0] >= 20);

    const focusedIbe = computeHistoryYDomain(series, 'ibe', 'focused');
    assert.ok(focusedIbe[0] >= 15 && focusedIbe[0] <= 31.2);
    assert.ok(focusedIbe[1] >= 44.8 && focusedIbe[1] <= 60);
  });
});
