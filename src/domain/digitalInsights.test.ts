import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDigitalInsightsPdfBytes,
  computeDigitalInsightsSummary,
  createDefaultDigitalInsightsState,
  parseDigitalChannelsCsv,
  simulateBudgetScenario,
} from './digitalInsights';

test('1. computeDigitalInsightsSummary calculates blended ROAS, CPA, organic share, and pacing accurately', () => {
  const state = createDefaultDigitalInsightsState({
    isSample: true,
    brandType: 'hospitality',
  });

  const summary = computeDigitalInsightsSummary(state);
  assert.equal(summary.totalSpend, 2200);
  assert.equal(summary.totalRevenue, 17150);
  assert.equal(summary.totalConversions, 56);
  assert.equal(summary.blendedRoas, 7.8);
  assert.ok(summary.organicRevenueSharePct > 50);
  assert.ok(summary.pacingPct > 100);
  assert.equal(summary.rows.length, 6);

  // 7d window scales down proportionally
  const weekly = computeDigitalInsightsSummary({ ...state, dateWindow: '7d' });
  assert.ok(weekly.totalRevenue < summary.totalRevenue);
  assert.ok(weekly.totalSpend < summary.totalSpend);
});

test('2. simulateBudgetScenario applies diminishing-returns elasticity and generates reallocation recommendations', () => {
  const state = createDefaultDigitalInsightsState({
    isSample: true,
    brandType: 'hospitality',
  });

  const base = simulateBudgetScenario(state, 0);
  const plus20 = simulateBudgetScenario(state, 20);
  const minus20 = simulateBudgetScenario(state, -20);

  assert.equal(base.projectedRevenueDelta, 0);
  assert.ok(plus20.projectedSpend > base.currentSpend);
  assert.ok(plus20.projectedRevenue > base.currentRevenue);
  assert.ok(minus20.projectedRevenue < base.currentRevenue);
  // Weakest paid channel (TikTok) should shift into strongest paid channel (Google Search Ads)
  assert.ok(base.reallocations.length >= 1);
  assert.equal(base.reallocations[0].fromChannelLabel, 'TikTok Short-Form');
  assert.equal(base.reallocations[0].toChannelLabel, 'Google Search Ads');
  assert.ok(base.reallocations[0].estimatedRevenueLift > 0);
});

test('3. parseDigitalChannelsCsv parses real channel rows and buildDigitalInsightsPdfBytes emits valid PDF bytes', () => {
  const csv = [
    'Channel,Spend,Revenue,Conversions,Sessions',
    'Google Ads,500,3200,14,480',
    'Meta Ads,400,1100,5,620',
    'Organic Search,0,4100,18,1200',
  ].join('\n');

  const parsed = parseDigitalChannelsCsv(csv, '2026-11-24');
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.channels.length, 3);
    assert.equal(parsed.channels[0].platform, 'google_search');
    assert.equal(parsed.channels[1].platform, 'meta_ads');
    assert.equal(parsed.channels[2].paid, false);
  }

  const bad = parseDigitalChannelsCsv('only-header');
  assert.equal(bad.ok, false);

  const state = createDefaultDigitalInsightsState({
    isSample: true,
    brandType: 'hospitality',
  });
  const pdf = buildDigitalInsightsPdfBytes({
    brandName: 'Rumah Made',
    brandType: 'hospitality',
    state,
    exportedAtIso: '2026-11-24T12:00:00Z',
  });
  const ascii = Buffer.from(pdf).toString('latin1');
  assert.ok(ascii.startsWith('%PDF-1.'));
  assert.ok(ascii.includes('Rumah Made'));
  assert.ok(ascii.includes('Google Search Ads'));
});
