import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTruthHistorySeries,
  classifyTruthScoreChange,
  computeTruthHistorySummary,
  computeTruthYDomain,
} from './truthHistory';
import type { HistoryEntry } from './types';

const SAMPLE_HISTORY: HistoryEntry[] = [
  // Intentionally out-of-order (as prepended by App.tsx updates)
  {
    id: 'h-4',
    version: 4,
    timestamp: '2026-11-14T15:00:00Z',
    actor: 'helper',
    summary: 'Uploaded signed safety checklist and guest privacy policy.',
    ibeScore: 35.1,
    truthIndex: 35.8,
  },
  {
    id: 'h-1',
    version: 1,
    timestamp: '2026-10-26T08:30:00Z',
    actor: 'owner',
    summary: 'Initial Brand Heart session recorded.',
    ibeScore: 28.4,
    truthIndex: 12.5,
  },
  {
    id: 'h-3',
    version: 3,
    timestamp: '2026-11-14T09:10:00Z',
    actor: 'owner',
    summary: 'Added 14 daylight courtyard photos.',
    ibeScore: 33.7,
    truthIndex: 29.6,
  },
  {
    id: 'h-2',
    version: 2,
    timestamp: '2026-11-03T11:00:00Z',
    actor: 'owner',
    summary: 'Saved Brand Story and vector logo proof.',
    ibeScore: 31.2,
    truthIndex: 21.4,
  },
];

test('1. buildTruthHistorySeries sorts chronologically, computes Truth & IBE deltas, and disambiguates same-day entries', () => {
  const series = buildTruthHistorySeries(SAMPLE_HISTORY);
  assert.deepEqual(
    series.map((p) => p.version),
    [1, 2, 3, 4]
  );
  assert.equal(series[0].deltaFromPrev, null);
  assert.equal(series[0].ibeDeltaFromPrev, null);
  assert.equal(series[0].prevVersion, null);
  assert.equal(series[1].deltaFromPrev, 8.9);
  assert.equal(series[1].ibeDeltaFromPrev, 2.8);
  assert.equal(series[1].prevVersion, 1);
  assert.equal(series[2].deltaFromPrev, 8.2);
  assert.equal(series[2].ibeDeltaFromPrev, 2.5);
  assert.equal(series[2].prevVersion, 2);
  assert.equal(series[3].deltaFromPrev, 6.2);
  assert.equal(series[3].ibeDeltaFromPrev, 1.4);
  assert.equal(series[3].prevVersion, 3);

  // Oct 26 and Nov 3 are single entries on their dates; Nov 14 has v3 and v4
  assert.equal(series[0].dateLabel, 'Oct 26');
  assert.equal(series[1].dateLabel, 'Nov 3');
  assert.equal(series[2].dateLabel, 'Nov 14 · v3');
  assert.equal(series[3].dateLabel, 'Nov 14 · v4');
});

test('2. buildTruthHistorySeries filters by actor and ignores invalid timestamps or scores', () => {
  const withInvalid: HistoryEntry[] = [
    ...SAMPLE_HISTORY,
    {
      id: 'h-bad-date',
      version: 9,
      timestamp: 'not-a-date',
      actor: 'owner',
      summary: 'Corrupted entry',
      ibeScore: 40,
      truthIndex: 50,
    },
    {
      id: 'h-clamp',
      version: 5,
      timestamp: '2026-11-20T10:00:00Z',
      actor: 'helper',
      summary: 'Over-range values should clamp cleanly',
      ibeScore: 120,
      truthIndex: 105,
    },
  ];

  const helperOnly = buildTruthHistorySeries(withInvalid, 'helper');
  assert.equal(helperOnly.length, 2);
  assert.equal(helperOnly[0].id, 'h-4');
  assert.equal(helperOnly[1].truthIndex, 100);
  assert.equal(helperOnly[1].ibeScore, 100);

  const ownerOnly = buildTruthHistorySeries(withInvalid, 'owner');
  assert.equal(ownerOnly.length, 3);
  assert.equal(buildTruthHistorySeries([]).length, 0);
});

test('3. computeTruthHistorySummary and computeTruthYDomain compute accurate dual-metric KPIs and axis bounds', () => {
  const series = buildTruthHistorySeries(SAMPLE_HISTORY);
  const summary = computeTruthHistorySummary(series);

  assert.equal(summary.count, 4);
  assert.equal(summary.startTruthIndex, 12.5);
  assert.equal(summary.currentTruthIndex, 35.8);
  assert.equal(summary.netDelta, 23.3);
  assert.equal(summary.peakTruthIndex, 35.8);
  assert.equal(summary.lowestTruthIndex, 12.5);

  assert.equal(summary.startIbeScore, 28.4);
  assert.equal(summary.currentIbeScore, 35.1);
  assert.equal(summary.netIbeDelta, 6.7);
  assert.equal(summary.peakIbeScore, 35.1);
  assert.equal(summary.lowestIbeScore, 28.4);

  assert.equal(summary.spanDays, 19);
  assert.equal(summary.latestVersion, 4);

  assert.deepEqual(computeTruthYDomain(series, 'full', 'both'), [0, 100]);
  const zoomedBoth = computeTruthYDomain(series, 'zoom', 'both');
  assert.ok(zoomedBoth[0] >= 0 && zoomedBoth[0] <= 10);
  assert.ok(zoomedBoth[1] >= 40 && zoomedBoth[1] <= 50);

  const zoomedIbe = computeTruthYDomain(series, 'zoom', 'ibe');
  assert.ok(zoomedIbe[0] >= 15 && zoomedIbe[0] <= 25);
  assert.ok(zoomedIbe[1] >= 40 && zoomedIbe[1] <= 50);

  const emptySummary = computeTruthHistorySummary([]);
  assert.equal(emptySummary.count, 0);
  assert.equal(emptySummary.latestVersion, null);
  assert.deepEqual(computeTruthYDomain([], 'zoom', 'both'), [0, 100]);
});

test('4. classifyTruthScoreChange and series changeSignal highlight significant jumps, drops, and baseline context', () => {
  assert.deepEqual(classifyTruthScoreChange(null, null), {
    kind: 'baseline',
    label: 'Baseline record',
    isSignificant: false,
  });
  assert.deepEqual(classifyTruthScoreChange(6.5, 1.2), {
    kind: 'significant_gain',
    label: 'Significant jump',
    isSignificant: true,
  });
  assert.deepEqual(classifyTruthScoreChange(1.0, 3.4), {
    kind: 'significant_gain',
    label: 'Significant jump',
    isSignificant: true,
  });
  assert.deepEqual(classifyTruthScoreChange(-5.2, -0.5), {
    kind: 'significant_drop',
    label: 'Significant drop',
    isSignificant: true,
  });
  assert.deepEqual(classifyTruthScoreChange(0, -3.1), {
    kind: 'significant_drop',
    label: 'Significant drop',
    isSignificant: true,
  });
  assert.deepEqual(classifyTruthScoreChange(2.4, 1.1), {
    kind: 'steady_gain',
    label: 'Steady gain',
    isSignificant: false,
  });
  assert.deepEqual(classifyTruthScoreChange(-1.8, -0.4), {
    kind: 'minor_dip',
    label: 'Minor dip',
    isSignificant: false,
  });
  assert.deepEqual(classifyTruthScoreChange(0, 0), {
    kind: 'unchanged',
    label: 'No score change',
    isSignificant: false,
  });

  const series = buildTruthHistorySeries(SAMPLE_HISTORY);
  assert.equal(series[0].changeSignal.kind, 'baseline');
  assert.equal(series[0].summary, 'Initial Brand Heart session recorded.');
  assert.equal(series[1].changeSignal.kind, 'significant_gain');
  assert.equal(series[1].changeSignal.isSignificant, true);
  assert.equal(series[1].summary, 'Saved Brand Story and vector logo proof.');
});
