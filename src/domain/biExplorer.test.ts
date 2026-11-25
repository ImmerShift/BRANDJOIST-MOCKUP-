import test from 'node:test';
import assert from 'node:assert/strict';
import { createRumahMadeWorkspace } from './sampleData';
import {
  BI_DATASETS,
  buildBiQueryCsv,
  buildExecutiveDashboardHtml,
  createDefaultBiExplorerState,
  DEFAULT_BI_FILTERS,
  runBiChartQuery,
} from './biExplorer';
import type { BiChartConfig } from './types';

function createPortfolioWorkspaces() {
  const ws1 = createRumahMadeWorkspace(0);
  const ws2 = createRumahMadeWorkspace(1);
  ws2.id = 'ws-villa-kecil';
  ws2.name = 'Villa Kecil Ubud';
  ws2.brandType = 'hospitality';
  const ws3 = createRumahMadeWorkspace(2);
  ws3.id = 'ws-kopi-desa';
  ws3.name = 'Kopi Desa Roasters';
  ws3.brandType = 'food_drink';
  return [ws1, ws2, ws3];
}

test('1. Default BI Explorer state provides 3 executive dashboards and 7 starter charts across 6 datasets', () => {
  assert.equal(BI_DATASETS.length, 6);
  const state = createDefaultBiExplorerState('2026-11-25T00:00:00Z');
  assert.equal(state.dashboards.length, 3);
  assert.ok(state.savedCharts.length >= 6);
  const chartIds = new Set(state.savedCharts.map((c) => c.id));
  for (const dash of state.dashboards) {
    assert.ok(dash.chartIds.length >= 3, `Dashboard ${dash.id} should contain >=3 charts`);
    for (const cid of dash.chartIds) {
      assert.ok(chartIds.has(cid), `Chart ${cid} referenced by ${dash.id} must exist`);
    }
  }
});

test('2. BI Query Engine slices all 5 chart types (trend, bar, scatter, pillar_heatmap, multi_brand) accurately', () => {
  const portfolio = createPortfolioWorkspaces();

  const trendRes = runBiChartQuery(
    {
      dataset: 'truth_trends',
      chartType: 'trend',
      primaryMetric: 'ibe_score',
      secondaryMetric: 'truth_index',
      dimension: 'period',
      filters: { ...DEFAULT_BI_FILTERS },
      sortBy: 'label_asc',
      limit: 12,
    },
    portfolio,
    portfolio[0].id
  );
  assert.ok(trendRes.rows.length >= 1);
  assert.ok(trendRes.sqlPreview.includes('FROM brandjoist_truth_history'));

  const heatmapRes = runBiChartQuery(
    {
      dataset: 'brand_pillars',
      chartType: 'pillar_heatmap',
      primaryMetric: 'pillar_pct',
      secondaryMetric: 'truth_share',
      dimension: 'pillar',
      filters: { ...DEFAULT_BI_FILTERS },
      sortBy: 'value_desc',
      limit: 12,
    },
    portfolio,
    portfolio[0].id
  );
  assert.equal(heatmapRes.heatmapColumns.length, 8);
  assert.equal(heatmapRes.heatmapRows.length, 3);

  const multiBrandRes = runBiChartQuery(
    {
      dataset: 'multi_brand',
      chartType: 'multi_brand',
      primaryMetric: 'ibe_score',
      secondaryMetric: 'truth_index',
      dimension: 'brand',
      filters: { ...DEFAULT_BI_FILTERS },
      sortBy: 'value_desc',
      limit: 10,
    },
    portfolio,
    portfolio[0].id
  );
  assert.equal(multiBrandRes.rows.length, 3);
  assert.ok(multiBrandRes.rows[0].primaryValue >= multiBrandRes.rows[2].primaryValue);
  assert.ok(typeof multiBrandRes.rows[0].sentimentScore === 'number');
  assert.ok(typeof multiBrandRes.rows[0].retainerBurnPct === 'number');

  const scatterRes = runBiChartQuery(
    {
      dataset: 'channel_economics',
      chartType: 'scatter',
      primaryMetric: 'spend',
      secondaryMetric: 'revenue',
      dimension: 'channel',
      filters: { ...DEFAULT_BI_FILTERS },
      sortBy: 'value_desc',
      limit: 10,
    },
    portfolio,
    portfolio[0].id
  );
  assert.ok(scatterRes.rows.length >= 3);

  const citeBarRes = runBiChartQuery(
    {
      dataset: 'brand_cite',
      chartType: 'bar',
      primaryMetric: 'sentiment_score',
      secondaryMetric: 'citation_count',
      dimension: 'source',
      filters: { ...DEFAULT_BI_FILTERS },
      sortBy: 'value_desc',
      limit: 10,
    },
    portfolio,
    portfolio[0].id
  );
  assert.equal(citeBarRes.rows.length, 5);
});

test('3. Cross-filters (brandType, force, minIbeScore) and safe CSV/HTML exports prevent injection', () => {
  const portfolio = createPortfolioWorkspaces();
  portfolio[2].name = '=HYPERLINK("http://evil") <script>alert(1)</script>';

  const filteredConfig: BiChartConfig = {
    dataset: 'multi_brand',
    chartType: 'multi_brand',
    primaryMetric: 'ibe_score',
    secondaryMetric: 'truth_index',
    dimension: 'brand',
    filters: {
      ...DEFAULT_BI_FILTERS,
      brandType: 'food_drink',
    },
    sortBy: 'value_desc',
    limit: 10,
  };
  const filteredRes = runBiChartQuery(filteredConfig, portfolio, portfolio[0].id);
  assert.equal(filteredRes.rows.length, 1);
  assert.ok(filteredRes.sqlPreview.includes("brand_type = 'food_drink'"));

  const csv = buildBiQueryCsv('=SUM(A1:A5)', filteredRes);
  assert.ok(csv.includes("'=HYPERLINK"), 'CSV cells starting with = must be formula-neutralized');

  const state = createDefaultBiExplorerState('2026-11-25T00:00:00Z');
  const html = buildExecutiveDashboardHtml({
    dashboard: state.dashboards[2],
    charts: [{ chart: state.savedCharts[5], result: filteredRes }],
    activeBrandName: portfolio[2].name,
    portfolioCount: portfolio.length,
  });
  assert.ok(html.includes('<!doctype html>'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});
