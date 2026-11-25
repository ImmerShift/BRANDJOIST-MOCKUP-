import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBrandCiteTrendSeries,
  computeBrandCiteTrendSummary,
} from './brandCiteTrends';
import { createDefaultBrandCiteState } from './brandCite';
import type { BrandCiteState } from './types';

test('1. buildBrandCiteTrendSeries sorts chronologically, computes deltas, Share of Voice, and classifies sentiment dips/lifts', () => {
  const sample = createDefaultBrandCiteState({
    name: 'Rumah Made',
    brandType: 'hospitality',
    isSample: true,
    rivals: [],
  });

  // Shuffle snapshots to confirm deterministic chronological sorting
  const shuffled: BrandCiteState = {
    ...sample,
    snapshots: [...sample.snapshots].reverse(),
  };

  const series = buildBrandCiteTrendSeries(shuffled, '30d');
  assert.equal(series.length, 5);
  assert.equal(series[0].date, '2026-10-20');
  assert.equal(series[4].date, '2026-11-18');
  assert.equal(series[0].shiftSignal, 'baseline');
  assert.equal(series[0].mentionDelta, null);

  // Oct 29 -> Nov 5 drops sentiment from 67 to 25 (-42 pts) => dip
  assert.equal(series[2].date, '2026-11-05');
  assert.equal(series[2].sentimentDelta, -42);
  assert.equal(series[2].shiftSignal, 'dip');

  // Nov 5 -> Nov 12 rises sentiment from 25 to 40 (+15 pts) => positive_shift
  assert.equal(series[3].date, '2026-11-12');
  assert.equal(series[3].sentimentDelta, 15);
  assert.equal(series[3].shiftSignal, 'positive_shift');

  // Nov 18 has 6 brand vs 2 rival => 75.0% Share of Voice
  assert.equal(series[4].shareOfVoicePct, 75);
  assert.equal(series[4].cumulativeBrandMentions, 2 + 3 + 4 + 5 + 6);
});

test('2. buildBrandCiteTrendSeries filters by 7d/30d/90d date windows while preserving at least 2 points when available', () => {
  const sample = createDefaultBrandCiteState({
    name: 'Rumah Made',
    brandType: 'hospitality',
    isSample: true,
    rivals: [],
  });

  const series7d = buildBrandCiteTrendSeries(sample, '7d');
  assert.equal(series7d.length, 2);
  assert.equal(series7d[0].date, '2026-11-12');
  assert.equal(series7d[1].date, '2026-11-18');

  const series90d = buildBrandCiteTrendSeries(sample, '90d');
  assert.equal(series90d.length, 5);
});

test('3. computeBrandCiteTrendSummary calculates growth rate, momentum label, and handles empty states safely', () => {
  const sample = createDefaultBrandCiteState({
    name: 'Rumah Made',
    brandType: 'hospitality',
    isSample: true,
    rivals: [],
  });

  const summary = computeBrandCiteTrendSummary(sample, '30d');
  assert.equal(summary.baselineMentions, 2);
  assert.equal(summary.latestMentions, 6);
  assert.equal(summary.mentionGrowthCount, 4);
  assert.equal(summary.mentionGrowthPct, 200);
  assert.equal(summary.momentumLabel, 'Accelerating');
  assert.equal(summary.peakSentiment, 67);
  assert.equal(summary.lowestSentiment, 25);
  assert.ok(summary.notableShifts.length >= 2);
  assert.match(summary.narrativeSummary, /\+200%/);

  const emptySummary = computeBrandCiteTrendSummary(
    { keywords: ['New Brand'], rivalNames: [], mentions: [], snapshots: [] },
    '30d'
  );
  assert.equal(emptySummary.pointCount, 0);
  assert.equal(emptySummary.momentumLabel, 'Awaiting Data');
  assert.equal(emptySummary.mentionGrowthPct, null);
});
