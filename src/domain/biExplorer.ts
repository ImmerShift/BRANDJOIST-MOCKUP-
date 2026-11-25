import { evaluateWorkspace, PILLARS } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import { buildTruthHistorySeries } from './truthHistory';
import {
  computeBrandCiteAnalytics,
  createDefaultBrandCiteState,
} from './brandCite';
import {
  computeDigitalInsightsSummary,
  createDefaultDigitalInsightsState,
} from './digitalInsights';
import {
  computeRetainerBurn,
  getWorkspaceAgencyOps,
  sanitizeCsvCell,
} from './agencyOps';
import type {
  BiChartConfig,
  BiChartType,
  BiDashboardAudience,
  BiDatasetId,
  BiDateWindow,
  BiDimensionId,
  BiExecutiveDashboard,
  BiExplorerState,
  BiFilterConfig,
  BiMetricId,
  BiSavedChart,
  BrandType,
  BrandWorkspace,
  ForceId,
} from './types';

export interface BiMetricMeta {
  id: BiMetricId;
  label: string;
  shortLabel: string;
  unit: 'score' | 'pct' | 'currency' | 'hours' | 'ratio' | 'count';
  description: string;
}

export interface BiDimensionMeta {
  id: BiDimensionId;
  label: string;
}

export interface BiDatasetMeta {
  id: BiDatasetId;
  label: string;
  tableName: string;
  description: string;
  defaultChartType: BiChartType;
  supportedChartTypes: BiChartType[];
  metrics: BiMetricId[];
  dimensions: BiDimensionId[];
}

export const BI_METRICS: Record<BiMetricId, BiMetricMeta> = {
  ibe_score: {
    id: 'ibe_score',
    label: 'IBE Score (0–100)',
    shortLabel: 'IBE Score',
    unit: 'score',
    description: 'Overall Independent Brand Equity score across all 8 pillars.',
  },
  truth_index: {
    id: 'truth_index',
    label: 'Truth Index (%)',
    shortLabel: 'Truth %',
    unit: 'pct',
    description: 'Percentage of brand facts backed by active verified proof.',
  },
  pillar_pct: {
    id: 'pillar_pct',
    label: 'Pillar Score (%)',
    shortLabel: 'Pillar %',
    unit: 'pct',
    description: 'Earned share of maximum points within each brand pillar.',
  },
  earned_points: {
    id: 'earned_points',
    label: 'Earned Pillar Points',
    shortLabel: 'Points',
    unit: 'score',
    description: 'Weighted IBE points earned inside each pillar.',
  },
  truth_share: {
    id: 'truth_share',
    label: 'Pillar Truth Share (%)',
    shortLabel: 'Truth Share %',
    unit: 'pct',
    description: 'Proportion of proven items inside the pillar.',
  },
  proven_count: {
    id: 'proven_count',
    label: 'Proven Facts',
    shortLabel: 'Proven',
    unit: 'count',
    description: 'Count of Seed facts backed by active proof.',
  },
  gap_count: {
    id: 'gap_count',
    label: 'Missing / Expired Gaps',
    shortLabel: 'Gaps',
    unit: 'count',
    description: 'Count of missing or expired items needing action.',
  },
  sentiment_score: {
    id: 'sentiment_score',
    label: 'Brand Cite Sentiment (0–100)',
    shortLabel: 'Sentiment',
    unit: 'score',
    description: 'Normalized positive sentiment index across public brand mentions.',
  },
  positive_mentions: {
    id: 'positive_mentions',
    label: 'Positive Mentions',
    shortLabel: 'Positive',
    unit: 'count',
    description: 'Count of positive citations detected by Brand Cite.',
  },
  negative_mentions: {
    id: 'negative_mentions',
    label: 'Negative Mentions',
    shortLabel: 'Negative',
    unit: 'count',
    description: 'Count of negative or warning citations detected by Brand Cite.',
  },
  citation_count: {
    id: 'citation_count',
    label: 'Total Citations',
    shortLabel: 'Citations',
    unit: 'count',
    description: 'Total tracked brand mentions across web, maps, news, and forums.',
  },
  share_of_voice: {
    id: 'share_of_voice',
    label: 'Share of Voice (%)',
    shortLabel: 'SoV %',
    unit: 'pct',
    description: 'Brand share of citations compared with tracked rivals.',
  },
  retainer_burn_pct: {
    id: 'retainer_burn_pct',
    label: 'Retainer Burn (%)',
    shortLabel: 'Burn %',
    unit: 'pct',
    description: 'Monthly billable hours logged as a percentage of included retainer hours.',
  },
  hours_logged: {
    id: 'hours_logged',
    label: 'Billable Hours Logged',
    shortLabel: 'Hours Used',
    unit: 'hours',
    description: 'Tracked billable agency hours for the current billing cycle.',
  },
  hours_remaining: {
    id: 'hours_remaining',
    label: 'Retainer Hours Remaining',
    shortLabel: 'Hrs Left',
    unit: 'hours',
    description: 'Remaining included retainer hours before overage.',
  },
  open_deliverables: {
    id: 'open_deliverables',
    label: 'Active Deliverables',
    shortLabel: 'Deliverables',
    unit: 'count',
    description: 'Open or in-review agency deliverables tied to the Brand Heart.',
  },
  revenue: {
    id: 'revenue',
    label: 'Attributed Revenue ($)',
    shortLabel: 'Revenue',
    unit: 'currency',
    description: 'Direct or attributed revenue across digital acquisition channels.',
  },
  spend: {
    id: 'spend',
    label: 'Channel Spend ($)',
    shortLabel: 'Spend',
    unit: 'currency',
    description: 'Media or operational spend invested in each digital channel.',
  },
  roas: {
    id: 'roas',
    label: 'Blended ROAS (x)',
    shortLabel: 'ROAS',
    unit: 'ratio',
    description: 'Revenue return multiplier per dollar spent.',
  },
  conversions: {
    id: 'conversions',
    label: 'Conversions / Bookings',
    shortLabel: 'Conversions',
    unit: 'count',
    description: 'Tracked bookings, orders, or inquiries attributed per channel.',
  },
  expired_proofs: {
    id: 'expired_proofs',
    label: 'Expired Proofs',
    shortLabel: 'Expired',
    unit: 'count',
    description: 'Number of expired evidence records requiring re-verification.',
  },
};

export const BI_DIMENSIONS: Record<BiDimensionId, BiDimensionMeta> = {
  pillar: { id: 'pillar', label: 'Brand Pillar (8)' },
  force: { id: 'force', label: '4 Forces (Perception / Experience / Trust / Growth)' },
  period: { id: 'period', label: 'Time Period / Heart Version' },
  source: { id: 'source', label: 'Brand Cite Source Channel' },
  sentiment: { id: 'sentiment', label: 'Sentiment Polarity' },
  channel: { id: 'channel', label: 'Digital Channel' },
  channel_type: { id: 'channel_type', label: 'Paid vs Organic' },
  brand: { id: 'brand', label: 'Brand / Property' },
  brand_type: { id: 'brand_type', label: 'Industry Category' },
  earned_floor: { id: 'earned_floor', label: 'Earned Merit Floor' },
};

export const BI_DATASETS: BiDatasetMeta[] = [
  {
    id: 'multi_brand',
    label: 'Multi-Brand Executive Roll-Up',
    tableName: 'brandjoist_portfolio_rollup',
    description:
      'Compare IBE Score, Truth Index, Brand Cite Sentiment, Retainer Burn %, and Digital ROAS across brands.',
    defaultChartType: 'multi_brand',
    supportedChartTypes: ['multi_brand', 'bar', 'scatter', 'pillar_heatmap'],
    metrics: [
      'ibe_score',
      'truth_index',
      'sentiment_score',
      'retainer_burn_pct',
      'roas',
      'expired_proofs',
    ],
    dimensions: ['brand', 'brand_type', 'earned_floor'],
  },
  {
    id: 'truth_trends',
    label: 'IBE Score & Truth Index Trends',
    tableName: 'brandjoist_truth_history',
    description:
      'Track longitudinal IBE Score and Truth Index progression across Brand Heart versions and re-checks.',
    defaultChartType: 'trend',
    supportedChartTypes: ['trend', 'bar', 'scatter'],
    metrics: ['ibe_score', 'truth_index'],
    dimensions: ['period'],
  },
  {
    id: 'brand_pillars',
    label: '8-Pillar Brand Equity Matrix',
    tableName: 'brandjoist_pillar_scores',
    description:
      'Slice pillar completion %, earned IBE points, Truth Share, and gap counts across pillars or 4 Forces.',
    defaultChartType: 'pillar_heatmap',
    supportedChartTypes: ['pillar_heatmap', 'bar', 'scatter', 'trend'],
    metrics: ['pillar_pct', 'truth_share', 'earned_points', 'proven_count', 'gap_count'],
    dimensions: ['pillar', 'force', 'brand'],
  },
  {
    id: 'brand_cite',
    label: 'Brand Cite Sentiment & Visibility',
    tableName: 'brandjoist_brand_cite',
    description:
      'Analyze mention volume, positive vs negative sentiment, and Share of Voice across public channels.',
    defaultChartType: 'bar',
    supportedChartTypes: ['bar', 'trend', 'scatter'],
    metrics: [
      'citation_count',
      'sentiment_score',
      'positive_mentions',
      'negative_mentions',
      'share_of_voice',
    ],
    dimensions: ['source', 'sentiment', 'brand'],
  },
  {
    id: 'retainer_ops',
    label: 'Agency Retainer Burn & Delivery Ops',
    tableName: 'brandjoist_retainer_ops',
    description:
      'Monitor monthly retainer burn %, billable hours logged, hours remaining, and open deliverables per brand.',
    defaultChartType: 'bar',
    supportedChartTypes: ['bar', 'scatter', 'multi_brand'],
    metrics: ['retainer_burn_pct', 'hours_logged', 'hours_remaining', 'open_deliverables', 'ibe_score'],
    dimensions: ['brand', 'brand_type'],
  },
  {
    id: 'channel_economics',
    label: 'Digital Insights Channel Economics',
    tableName: 'brandjoist_digital_channels',
    description:
      'Slice attributed revenue, spend, ROAS, and conversions across digital acquisition channels.',
    defaultChartType: 'scatter',
    supportedChartTypes: ['scatter', 'bar', 'trend'],
    metrics: ['revenue', 'spend', 'roas', 'conversions'],
    dimensions: ['channel', 'channel_type', 'brand'],
  },
];

export const BI_DATASET_MAP: Record<BiDatasetId, BiDatasetMeta> = BI_DATASETS.reduce(
  (acc, ds) => {
    acc[ds.id] = ds;
    return acc;
  },
  {} as Record<BiDatasetId, BiDatasetMeta>
);

export const BI_CHART_TYPE_META: Array<{
  id: BiChartType;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: 'trend',
    label: 'Trend Line',
    shortLabel: 'Trend',
    description: 'Track score and metric momentum across versions or periods.',
  },
  {
    id: 'bar',
    label: 'Bar Chart',
    shortLabel: 'Bar',
    description: 'Rank categories, channels, pillars, or brands side by side.',
  },
  {
    id: 'scatter',
    label: 'Scatter Quadrant',
    shortLabel: 'Scatter',
    description: 'Correlate two metrics (e.g., IBE vs Truth or Spend vs Revenue).',
  },
  {
    id: 'pillar_heatmap',
    label: 'Pillar Heatmap',
    shortLabel: 'Heatmap',
    description: 'Color-coded matrix across all 8 BrandJoist pillars and brands.',
  },
  {
    id: 'multi_brand',
    label: 'Multi-Brand Compare',
    shortLabel: 'Multi-Brand',
    description: 'Executive side-by-side comparison across IBE, Truth, Sentiment & Burn.',
  },
];

export const DEFAULT_BI_FILTERS: BiFilterConfig = {
  brandIds: [],
  brandType: 'all',
  force: 'all',
  minIbeScore: 0,
  dateWindow: '90d',
};

export interface BiQueryRow {
  key: string;
  label: string;
  sublabel?: string;
  primaryValue: number;
  secondaryValue: number;
  tertiaryValue?: number;
  quaternaryValue?: number;
  ibeScore?: number;
  truthIndex?: number;
  sentimentScore?: number;
  retainerBurnPct?: number;
  brandId?: string;
  category?: string;
}

export interface BiHeatmapRow {
  rowId: string;
  rowLabel: string;
  sublabel?: string;
  cells: Array<{
    colId: string;
    colLabel: string;
    value: number;
    secondaryValue?: number;
    unit: BiMetricMeta['unit'];
  }>;
  rowAverage: number;
}

export interface BiQueryResult {
  config: BiChartConfig;
  rows: BiQueryRow[];
  heatmapColumns: Array<{ id: string; label: string }>;
  heatmapRows: BiHeatmapRow[];
  primaryMetricMeta: BiMetricMeta;
  secondaryMetricMeta: BiMetricMeta | null;
  summaryKpis: Array<{ label: string; value: string; tone?: 'indigo' | 'emerald' | 'amber' | 'neutral' }>;
  sqlPreview: string;
  totalRecords: number;
  workspaceCount: number;
}

function round1(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 10) / 10;
}

function normalizeSentimentTo100(netSentimentScore: number): number {
  // BrandCite netSentimentScore is -100..+100; normalize to 0..100 for executive comparability
  return round1(Math.max(0, Math.min(100, (netSentimentScore + 100) / 2)));
}

export function formatBiMetricValue(value: number, unit: BiMetricMeta['unit']): string {
  const safe = Number.isFinite(value) ? value : 0;
  switch (unit) {
    case 'pct':
      return `${round1(safe).toFixed(1)}%`;
    case 'currency':
      return `$${Math.round(safe).toLocaleString('en-US')}`;
    case 'hours':
      return `${round1(safe).toFixed(1)}h`;
    case 'ratio':
      return `${round1(safe).toFixed(1)}x`;
    case 'count':
      return `${Math.round(safe)}`;
    case 'score':
    default:
      return `${round1(safe).toFixed(1)}`;
  }
}

export function createDefaultBiExplorerState(
  nowIso: string = new Date().toISOString()
): BiExplorerState {
  const savedCharts: BiSavedChart[] = [
    {
      id: 'chart-ibe-truth-trend',
      title: 'IBE Score & Truth Index Trajectory',
      subtitle: 'Version-by-version growth across verified Brand Heart snapshots',
      span: 'full',
      createdAt: nowIso,
      updatedAt: nowIso,
      config: {
        dataset: 'truth_trends',
        chartType: 'trend',
        primaryMetric: 'ibe_score',
        secondaryMetric: 'truth_index',
        dimension: 'period',
        filters: { ...DEFAULT_BI_FILTERS },
        sortBy: 'label_asc',
        limit: 16,
      },
    },
    {
      id: 'chart-pillar-heatmap',
      title: '8-Pillar Equity & Proof Heatmap',
      subtitle: 'Color-calibrated pillar strength across every Brand Heart in view',
      span: 'full',
      createdAt: nowIso,
      updatedAt: nowIso,
      config: {
        dataset: 'brand_pillars',
        chartType: 'pillar_heatmap',
        primaryMetric: 'pillar_pct',
        secondaryMetric: 'truth_share',
        dimension: 'pillar',
        filters: { ...DEFAULT_BI_FILTERS },
        sortBy: 'value_desc',
        limit: 12,
      },
    },
    {
      id: 'chart-cite-sentiment',
      title: 'Brand Cite Sentiment by Source Channel',
      subtitle: 'Normalized sentiment index (0–100) and mention volume across public touchpoints',
      span: 'half',
      createdAt: nowIso,
      updatedAt: nowIso,
      config: {
        dataset: 'brand_cite',
        chartType: 'bar',
        primaryMetric: 'sentiment_score',
        secondaryMetric: 'citation_count',
        dimension: 'source',
        filters: { ...DEFAULT_BI_FILTERS },
        sortBy: 'value_desc',
        limit: 10,
      },
    },
    {
      id: 'chart-channel-scatter',
      title: 'Channel Spend vs Attributed Revenue Quadrant',
      subtitle: 'Identify high-efficiency organic and paid acquisition levers',
      span: 'half',
      createdAt: nowIso,
      updatedAt: nowIso,
      config: {
        dataset: 'channel_economics',
        chartType: 'scatter',
        primaryMetric: 'spend',
        secondaryMetric: 'revenue',
        dimension: 'channel',
        filters: { ...DEFAULT_BI_FILTERS },
        sortBy: 'value_desc',
        limit: 12,
      },
    },
    {
      id: 'chart-retainer-burn',
      title: 'Agency Retainer Burn & Hours Logged',
      subtitle: 'Monthly utilization (%) and billable hours across managed Brand Hearts',
      span: 'half',
      createdAt: nowIso,
      updatedAt: nowIso,
      config: {
        dataset: 'retainer_ops',
        chartType: 'bar',
        primaryMetric: 'retainer_burn_pct',
        secondaryMetric: 'hours_logged',
        dimension: 'brand',
        filters: { ...DEFAULT_BI_FILTERS },
        sortBy: 'value_desc',
        limit: 12,
      },
    },
    {
      id: 'chart-multi-brand-exec',
      title: 'Multi-Brand Executive Comparison',
      subtitle: 'Side-by-side IBE Score, Truth Index, Brand Cite Sentiment & Retainer Burn %',
      span: 'full',
      createdAt: nowIso,
      updatedAt: nowIso,
      config: {
        dataset: 'multi_brand',
        chartType: 'multi_brand',
        primaryMetric: 'ibe_score',
        secondaryMetric: 'truth_index',
        dimension: 'brand',
        filters: { ...DEFAULT_BI_FILTERS },
        sortBy: 'value_desc',
        limit: 12,
      },
    },
    {
      id: 'chart-burn-vs-ibe-scatter',
      title: 'Retainer Burn (%) vs IBE Score Efficiency',
      subtitle: 'Spot high-burn accounts lagging on verified Brand Equity gains',
      span: 'half',
      createdAt: nowIso,
      updatedAt: nowIso,
      config: {
        dataset: 'retainer_ops',
        chartType: 'scatter',
        primaryMetric: 'retainer_burn_pct',
        secondaryMetric: 'ibe_score',
        dimension: 'brand',
        filters: { ...DEFAULT_BI_FILTERS },
        sortBy: 'value_desc',
        limit: 12,
      },
    },
  ];

  const dashboards: BiExecutiveDashboard[] = [
    {
      id: 'dash-founder-pulse',
      name: 'Founder Brand Pulse',
      description:
        'Live executive cockpit combining IBE & Truth trajectory, 8-pillar heatmap, Brand Cite sentiment, and digital channel ROI.',
      audience: 'founder',
      chartIds: [
        'chart-ibe-truth-trend',
        'chart-pillar-heatmap',
        'chart-cite-sentiment',
        'chart-channel-scatter',
      ],
      updatedAt: nowIso,
    },
    {
      id: 'dash-agency-ops',
      name: 'Agency Retainer & Delivery Ops',
      description:
        'Track retainer burn %, billable hours, Brand Equity efficiency, and public sentiment across managed client Brand Hearts.',
      audience: 'agency',
      chartIds: [
        'chart-retainer-burn',
        'chart-burn-vs-ibe-scatter',
        'chart-multi-brand-exec',
        'chart-cite-sentiment',
      ],
      updatedAt: nowIso,
    },
    {
      id: 'dash-enterprise-board',
      name: 'Enterprise Multi-Brand Executive Board',
      description:
        'Board-level portfolio comparison slicing IBE Scores, Truth Indices, Brand Cite Sentiment, and 8-Pillar proof across every property.',
      audience: 'enterprise',
      chartIds: [
        'chart-multi-brand-exec',
        'chart-pillar-heatmap',
        'chart-retainer-burn',
        'chart-ibe-truth-trend',
      ],
      updatedAt: nowIso,
    },
  ];

  return {
    activeDashboardId: 'dash-founder-pulse',
    savedCharts,
    dashboards,
    updatedAt: nowIso,
  };
}

export function getWorkspaceBiExplorer(workspace: BrandWorkspace): BiExplorerState {
  if (
    workspace.biExplorer &&
    Array.isArray(workspace.biExplorer.savedCharts) &&
    workspace.biExplorer.savedCharts.length > 0 &&
    Array.isArray(workspace.biExplorer.dashboards) &&
    workspace.biExplorer.dashboards.length > 0
  ) {
    return workspace.biExplorer;
  }
  return createDefaultBiExplorerState(workspace.updatedAt || new Date().toISOString());
}

interface WorkspaceSnapshot {
  workspace: BrandWorkspace;
  ibeScore: number;
  truthIndex: number;
  expiredProofs: number;
  pillars: ReturnType<typeof evaluateWorkspace>['pillars'];
  sentimentScore: number;
  positiveMentions: number;
  negativeMentions: number;
  citationCount: number;
  shareOfVoice: number;
  citeState: ReturnType<typeof createDefaultBrandCiteState>;
  digitalSummary: ReturnType<typeof computeDigitalInsightsSummary>;
  retainerBurnPct: number;
  hoursLogged: number;
  hoursRemaining: number;
  openDeliverables: number;
}

function buildWorkspaceSnapshot(ws: BrandWorkspace): WorkspaceSnapshot {
  const evaluated = evaluateWorkspace(ws, SEED_CATALOG);
  const citeState = ws.brandCite ?? createDefaultBrandCiteState(ws);
  const citeAnalytics = computeBrandCiteAnalytics(citeState, ws.name);
  const digitalState = ws.digitalInsights ?? createDefaultDigitalInsightsState(ws);
  const digitalSummary = computeDigitalInsightsSummary(digitalState);
  const agencyOps = getWorkspaceAgencyOps(ws);
  const retainerBurn = computeRetainerBurn(agencyOps);
  const openDeliverables = agencyOps.deliverables.filter(
    (d) => d.status !== 'approved'
  ).length;

  return {
    workspace: ws,
    ibeScore: round1(evaluated.ibeScore),
    truthIndex: round1(evaluated.truthIndex),
    expiredProofs: evaluated.totalExpiredFacts,
    pillars: evaluated.pillars,
    sentimentScore: normalizeSentimentTo100(citeAnalytics.netSentimentScore),
    positiveMentions: citeAnalytics.positiveCount,
    negativeMentions: citeAnalytics.negativeCount,
    citationCount: citeAnalytics.totalBrandMentions,
    shareOfVoice: round1(citeAnalytics.shareOfVoicePct),
    citeState,
    digitalSummary,
    retainerBurnPct: round1(retainerBurn.utilizationPct),
    hoursLogged: round1(retainerBurn.billableHours),
    hoursRemaining: round1(retainerBurn.remainingHours),
    openDeliverables,
  };
}

function getDateWindowMultiplier(window: BiDateWindow): number {
  switch (window) {
    case '7d':
      return 0.25;
    case '30d':
      return 1;
    case '90d':
      return 2.85;
    case 'all':
    default:
      return 1;
  }
}

function buildSqlPreview(config: BiChartConfig): string {
  const ds = BI_DATASET_MAP[config.dataset];
  const cols = [
    config.dimension,
    `AGG(${config.primaryMetric}) AS ${config.primaryMetric}`,
  ];
  if (config.secondaryMetric && config.secondaryMetric !== config.primaryMetric) {
    cols.push(`AGG(${config.secondaryMetric}) AS ${config.secondaryMetric}`);
  }
  const whereClauses: string[] = [];
  if (config.filters.brandType !== 'all') {
    whereClauses.push(`brand_type = '${config.filters.brandType}'`);
  }
  if (config.filters.force !== 'all') {
    whereClauses.push(`force = '${config.filters.force}'`);
  }
  if (config.filters.minIbeScore > 0) {
    whereClauses.push(`ibe_score >= ${Math.round(config.filters.minIbeScore)}`);
  }
  if (config.filters.brandIds.length > 0) {
    whereClauses.push(`brand_id IN (${config.filters.brandIds.length} selected)`);
  }
  if (config.filters.dateWindow !== 'all') {
    whereClauses.push(`window = '${config.filters.dateWindow}'`);
  }
  const orderCol =
    config.sortBy === 'label_asc'
      ? `${config.dimension} ASC`
      : config.sortBy === 'value_asc'
        ? `${config.primaryMetric} ASC`
        : `${config.primaryMetric} DESC`;

  return [
    `SELECT ${cols.join(', ')}`,
    `FROM ${ds.tableName}`,
    whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : null,
    `GROUP BY ${config.dimension}`,
    `ORDER BY ${orderCol}`,
    `LIMIT ${Math.max(1, Math.min(24, config.limit))};`,
  ]
    .filter(Boolean)
    .join('\n');
}

function pickWorkspaceMetric(snap: WorkspaceSnapshot, metric: BiMetricId): number {
  switch (metric) {
    case 'ibe_score':
      return snap.ibeScore;
    case 'truth_index':
      return snap.truthIndex;
    case 'sentiment_score':
      return snap.sentimentScore;
    case 'positive_mentions':
      return snap.positiveMentions;
    case 'negative_mentions':
      return snap.negativeMentions;
    case 'citation_count':
      return snap.citationCount;
    case 'share_of_voice':
      return snap.shareOfVoice;
    case 'retainer_burn_pct':
      return snap.retainerBurnPct;
    case 'hours_logged':
      return snap.hoursLogged;
    case 'hours_remaining':
      return snap.hoursRemaining;
    case 'open_deliverables':
      return snap.openDeliverables;
    case 'revenue':
      return round1(snap.digitalSummary.totalRevenue);
    case 'spend':
      return round1(snap.digitalSummary.totalSpend);
    case 'roas':
      return round1(snap.digitalSummary.blendedRoas);
    case 'conversions':
      return snap.digitalSummary.totalConversions;
    case 'expired_proofs':
      return snap.expiredProofs;
    case 'pillar_pct': {
      const avg =
        snap.pillars.reduce(
          (acc, p) => acc + (p.pointsMax > 0 ? (p.points / p.pointsMax) * 100 : 0),
          0
        ) / Math.max(1, snap.pillars.length);
      return round1(avg);
    }
    case 'earned_points':
      return snap.ibeScore;
    case 'truth_share':
      return snap.truthIndex;
    case 'proven_count':
      return snap.pillars.reduce((acc, p) => acc + p.verifiedFactsCount, 0);
    case 'gap_count':
      return snap.pillars.reduce(
        (acc, p) => acc + p.missingFactsCount + p.expiredFactsCount,
        0
      );
    default:
      return snap.ibeScore;
  }
}

export function runBiChartQuery(
  config: BiChartConfig,
  workspaces: BrandWorkspace[],
  activeWorkspaceId: string
): BiQueryResult {
  const allSnapshots = workspaces.map(buildWorkspaceSnapshot);
  const filteredSnapshots = allSnapshots.filter((snap) => {
    if (
      config.filters.brandIds.length > 0 &&
      !config.filters.brandIds.includes(snap.workspace.id)
    ) {
      return false;
    }
    if (
      config.filters.brandType !== 'all' &&
      snap.workspace.brandType !== config.filters.brandType
    ) {
      return false;
    }
    if (snap.ibeScore < (config.filters.minIbeScore || 0)) {
      return false;
    }
    return true;
  });

  const activeSnap =
    filteredSnapshots.find((s) => s.workspace.id === activeWorkspaceId) ??
    filteredSnapshots[0] ??
    null;

  const primaryMetricMeta = BI_METRICS[config.primaryMetric] ?? BI_METRICS.ibe_score;
  const secondaryMetricMeta =
    config.secondaryMetric && BI_METRICS[config.secondaryMetric]
      ? BI_METRICS[config.secondaryMetric]
      : null;

  let rows: BiQueryRow[] = [];
  let heatmapColumns: Array<{ id: string; label: string }> = [];
  let heatmapRows: BiHeatmapRow[] = [];

  if (filteredSnapshots.length > 0) {
    // 1. PILLAR HEATMAP MATRIX (Always populated when chartType === 'pillar_heatmap')
    const activePillars = PILLARS.filter(
      (p) => config.filters.force === 'all' || p.force === config.filters.force
    );
    heatmapColumns = activePillars.map((p) => ({
      id: p.id,
      label: p.shortName,
    }));

    heatmapRows = filteredSnapshots.map((snap) => {
      const cells = activePillars.map((pDef) => {
        const pScore = snap.pillars.find((p) => p.pillarId === pDef.id);
        const pct =
          pScore && pScore.pointsMax > 0
            ? round1((pScore.points / pScore.pointsMax) * 100)
            : 0;
        const truth = pScore && pScore.truthShare !== null ? round1(pScore.truthShare) : 0;
        let val = pct;
        let unit: BiMetricMeta['unit'] = 'pct';
        if (config.primaryMetric === 'truth_share' || config.primaryMetric === 'truth_index') {
          val = truth;
          unit = 'pct';
        } else if (config.primaryMetric === 'earned_points' || config.primaryMetric === 'ibe_score') {
          val = pScore ? round1(pScore.points) : 0;
          unit = 'score';
        } else if (config.primaryMetric === 'proven_count') {
          val = pScore ? pScore.verifiedFactsCount : 0;
          unit = 'count';
        } else if (config.primaryMetric === 'gap_count') {
          val = pScore ? pScore.missingFactsCount + pScore.expiredFactsCount : 0;
          unit = 'count';
        }
        return {
          colId: pDef.id,
          colLabel: pDef.shortName,
          value: val,
          secondaryValue: truth,
          unit,
        };
      });
      const avg =
        cells.reduce((acc, c) => acc + c.value, 0) / Math.max(1, cells.length);
      return {
        rowId: snap.workspace.id,
        rowLabel: snap.workspace.name,
        sublabel: `IBE ${snap.ibeScore.toFixed(1)} · Truth ${snap.truthIndex.toFixed(0)}%`,
        cells,
        rowAverage: round1(avg),
      };
    });

    // 2. DATASET-SPECIFIC ROW AGGREGATION
    if (config.chartType === 'multi_brand' || config.dataset === 'multi_brand') {
      if (config.dimension === 'brand_type') {
        const byType = new Map<BrandType, WorkspaceSnapshot[]>();
        for (const s of filteredSnapshots) {
          const list = byType.get(s.workspace.brandType) ?? [];
          list.push(s);
          byType.set(s.workspace.brandType, list);
        }
        rows = Array.from(byType.entries()).map(([bType, list]) => {
          const avgOf = (m: BiMetricId) =>
            round1(list.reduce((a, s) => a + pickWorkspaceMetric(s, m), 0) / list.length);
          const label =
            bType === 'hospitality'
              ? 'Hospitality'
              : bType === 'food_drink'
                ? 'Food & Drink'
                : 'General Brand';
          return {
            key: bType,
            label,
            sublabel: `${list.length} brand${list.length > 1 ? 's' : ''}`,
            primaryValue: avgOf(config.primaryMetric),
            secondaryValue: avgOf(config.secondaryMetric ?? 'truth_index'),
            ibeScore: avgOf('ibe_score'),
            truthIndex: avgOf('truth_index'),
            sentimentScore: avgOf('sentiment_score'),
            retainerBurnPct: avgOf('retainer_burn_pct'),
          };
        });
      } else if (config.dimension === 'earned_floor') {
        const byFloor = new Map<string, WorkspaceSnapshot[]>();
        for (const s of filteredSnapshots) {
          const list = byFloor.get(s.workspace.earnedFloor) ?? [];
          list.push(s);
          byFloor.set(s.workspace.earnedFloor, list);
        }
        rows = Array.from(byFloor.entries()).map(([floor, list]) => {
          const avgOf = (m: BiMetricId) =>
            round1(list.reduce((a, s) => a + pickWorkspaceMetric(s, m), 0) / list.length);
          return {
            key: floor,
            label: floor.charAt(0).toUpperCase() + floor.slice(1),
            sublabel: `${list.length} brand${list.length > 1 ? 's' : ''}`,
            primaryValue: avgOf(config.primaryMetric),
            secondaryValue: avgOf(config.secondaryMetric ?? 'truth_index'),
            ibeScore: avgOf('ibe_score'),
            truthIndex: avgOf('truth_index'),
            sentimentScore: avgOf('sentiment_score'),
            retainerBurnPct: avgOf('retainer_burn_pct'),
          };
        });
      } else {
        rows = filteredSnapshots.map((snap) => ({
          key: snap.workspace.id,
          label: snap.workspace.name,
          sublabel: `${snap.workspace.earnedFloor.toUpperCase()} · ${snap.workspace.brandType.replace('_', ' ')}`,
          primaryValue: pickWorkspaceMetric(snap, config.primaryMetric),
          secondaryValue: pickWorkspaceMetric(
            snap,
            config.secondaryMetric ?? 'truth_index'
          ),
          ibeScore: snap.ibeScore,
          truthIndex: snap.truthIndex,
          sentimentScore: snap.sentimentScore,
          retainerBurnPct: snap.retainerBurnPct,
          brandId: snap.workspace.id,
        }));
      }
    } else if (config.dataset === 'truth_trends' && activeSnap) {
      const series = buildTruthHistorySeries(activeSnap.workspace.history, 'all');
      const maxPts =
        config.filters.dateWindow === '7d'
          ? 4
          : config.filters.dateWindow === '30d'
            ? 8
            : config.filters.dateWindow === '90d'
              ? 12
              : 24;
      const sliced = series.slice(-maxPts);
      rows = sliced.map((pt, idx) => ({
        key: pt.id || `pt-${idx}`,
        label: `v${pt.version} · ${pt.dateLabel}`,
        sublabel: pt.summary,
        primaryValue:
          config.primaryMetric === 'truth_index' ? round1(pt.truthIndex) : round1(pt.ibeScore),
        secondaryValue:
          (config.secondaryMetric ?? 'truth_index') === 'ibe_score'
            ? round1(pt.ibeScore)
            : round1(pt.truthIndex),
        ibeScore: round1(pt.ibeScore),
        truthIndex: round1(pt.truthIndex),
      }));
      // Fallback if workspace has only 1 point: include current live point so trend line always renders cleanly
      if (rows.length === 0) {
        rows = [
          {
            key: 'v-live',
            label: `v${activeSnap.workspace.heartVersion} · Live`,
            primaryValue: activeSnap.ibeScore,
            secondaryValue: activeSnap.truthIndex,
            ibeScore: activeSnap.ibeScore,
            truthIndex: activeSnap.truthIndex,
          },
        ];
      }
    } else if (config.dataset === 'brand_pillars' && activeSnap) {
      if (config.dimension === 'force') {
        const forces: Array<{ id: ForceId; label: string }> = [
          { id: 'perception', label: 'Perception' },
          { id: 'experience', label: 'Experience' },
          { id: 'trust', label: 'Trust' },
          { id: 'growth', label: 'Growth' },
        ];
        rows = forces
          .filter((f) => config.filters.force === 'all' || config.filters.force === f.id)
          .map((f) => {
            const matchingPillarIds = PILLARS.filter((p) => p.force === f.id).map((p) => p.id);
            const ps = activeSnap.pillars.filter((p) => matchingPillarIds.includes(p.pillarId));
            const earned = round1(ps.reduce((a, p) => a + p.points, 0));
            const maxPts = Math.max(1, ps.reduce((a, p) => a + p.pointsMax, 0));
            const pct = round1((earned / maxPts) * 100);
            const truth = round1(
              ps.reduce((a, p) => a + (p.truthShare ?? 0), 0) / Math.max(1, ps.length)
            );
            const proven = ps.reduce((a, p) => a + p.verifiedFactsCount, 0);
            const gaps = ps.reduce(
              (a, p) => a + p.missingFactsCount + p.expiredFactsCount,
              0
            );
            const pick = (m: BiMetricId) =>
              m === 'earned_points'
                ? earned
                : m === 'truth_share'
                  ? truth
                  : m === 'proven_count'
                    ? proven
                    : m === 'gap_count'
                      ? gaps
                      : pct;
            return {
              key: f.id,
              label: f.label,
              sublabel: `${ps.length} pillars`,
              primaryValue: pick(config.primaryMetric),
              secondaryValue: pick(config.secondaryMetric ?? 'truth_share'),
            };
          });
      } else if (config.dimension === 'brand') {
        rows = filteredSnapshots.map((snap) => ({
          key: snap.workspace.id,
          label: snap.workspace.name,
          primaryValue: pickWorkspaceMetric(snap, config.primaryMetric),
          secondaryValue: pickWorkspaceMetric(snap, config.secondaryMetric ?? 'truth_share'),
          brandId: snap.workspace.id,
        }));
      } else {
        rows = PILLARS.filter(
          (p) => config.filters.force === 'all' || p.force === config.filters.force
        ).map((pDef) => {
          const pScore = activeSnap.pillars.find((p) => p.pillarId === pDef.id);
          const earned = pScore ? round1(pScore.points) : 0;
          const pct =
            pScore && pScore.pointsMax > 0
              ? round1((pScore.points / pScore.pointsMax) * 100)
              : 0;
          const truth = pScore && pScore.truthShare !== null ? round1(pScore.truthShare) : 0;
          const proven = pScore ? pScore.verifiedFactsCount : 0;
          const gaps = pScore ? pScore.missingFactsCount + pScore.expiredFactsCount : 0;
          const pick = (m: BiMetricId) =>
            m === 'earned_points'
              ? earned
              : m === 'truth_share'
                ? truth
                : m === 'proven_count'
                  ? proven
                  : m === 'gap_count'
                    ? gaps
                    : pct;
          return {
            key: pDef.id,
            label: pDef.shortName,
            sublabel: pDef.name,
            primaryValue: pick(config.primaryMetric),
            secondaryValue: pick(config.secondaryMetric ?? 'truth_share'),
            category: pDef.force,
          };
        });
      }
    } else if (config.dataset === 'brand_cite' && activeSnap) {
      const brandMentions = activeSnap.citeState.mentions.filter(
        (m) => m.entityKind === 'brand'
      );
      if (config.dimension === 'brand') {
        rows = filteredSnapshots.map((snap) => ({
          key: snap.workspace.id,
          label: snap.workspace.name,
          primaryValue: pickWorkspaceMetric(snap, config.primaryMetric),
          secondaryValue: pickWorkspaceMetric(snap, config.secondaryMetric ?? 'citation_count'),
          brandId: snap.workspace.id,
        }));
      } else if (config.dimension === 'sentiment') {
        const buckets: Array<{ id: 'positive' | 'neutral' | 'negative'; label: string }> = [
          { id: 'positive', label: 'Positive' },
          { id: 'neutral', label: 'Neutral' },
          { id: 'negative', label: 'Negative' },
        ];
        rows = buckets.map((b) => {
          const count = brandMentions.filter((m) => m.sentiment === b.id).length;
          const pct =
            brandMentions.length > 0 ? round1((count / brandMentions.length) * 100) : 0;
          return {
            key: b.id,
            label: b.label,
            primaryValue:
              config.primaryMetric === 'sentiment_score' || config.primaryMetric === 'share_of_voice'
                ? pct
                : count,
            secondaryValue: pct,
          };
        });
      } else {
        const sourceLabels: Record<string, string> = {
          maps_review: 'Maps & Reviews',
          web: 'Web & Blogs',
          news: 'Press & News',
          directory: 'Directories',
          forum: 'Forums & Q&A',
        };
        const sources = ['maps_review', 'web', 'news', 'directory', 'forum'] as const;
        rows = sources.map((src) => {
          const list = brandMentions.filter((m) => m.sourceType === src);
          const pos = list.filter((m) => m.sentiment === 'positive').length;
          const neg = list.filter((m) => m.sentiment === 'negative').length;
          const net = list.length > 0 ? ((pos - neg) / list.length) * 100 : 0;
          const normSentiment = normalizeSentimentTo100(net);
          const sov =
            brandMentions.length > 0 ? round1((list.length / brandMentions.length) * 100) : 0;
          const pick = (m: BiMetricId) =>
            m === 'sentiment_score'
              ? normSentiment
              : m === 'positive_mentions'
                ? pos
                : m === 'negative_mentions'
                  ? neg
                  : m === 'share_of_voice'
                    ? sov
                    : list.length;
          return {
            key: src,
            label: sourceLabels[src] ?? src,
            sublabel: `${list.length} mention${list.length === 1 ? '' : 's'}`,
            primaryValue: pick(config.primaryMetric),
            secondaryValue: pick(config.secondaryMetric ?? 'citation_count'),
          };
        });
      }
    } else if (config.dataset === 'retainer_ops') {
      if (config.dimension === 'brand_type') {
        const byType = new Map<BrandType, WorkspaceSnapshot[]>();
        for (const s of filteredSnapshots) {
          const list = byType.get(s.workspace.brandType) ?? [];
          list.push(s);
          byType.set(s.workspace.brandType, list);
        }
        rows = Array.from(byType.entries()).map(([bType, list]) => {
          const avgOf = (m: BiMetricId) =>
            round1(list.reduce((a, s) => a + pickWorkspaceMetric(s, m), 0) / list.length);
          return {
            key: bType,
            label: bType.replace('_', ' '),
            primaryValue: avgOf(config.primaryMetric),
            secondaryValue: avgOf(config.secondaryMetric ?? 'hours_logged'),
          };
        });
      } else {
        rows = filteredSnapshots.map((snap) => ({
          key: snap.workspace.id,
          label: snap.workspace.name,
          sublabel: `${snap.hoursLogged}h used · ${snap.hoursRemaining}h left`,
          primaryValue: pickWorkspaceMetric(snap, config.primaryMetric),
          secondaryValue: pickWorkspaceMetric(snap, config.secondaryMetric ?? 'hours_logged'),
          ibeScore: snap.ibeScore,
          retainerBurnPct: snap.retainerBurnPct,
          brandId: snap.workspace.id,
        }));
      }
    } else if (config.dataset === 'channel_economics' && activeSnap) {
      const mult = getDateWindowMultiplier(config.filters.dateWindow);
      const channels = activeSnap.digitalSummary.rows;
      if (config.dimension === 'brand') {
        rows = filteredSnapshots.map((snap) => ({
          key: snap.workspace.id,
          label: snap.workspace.name,
          primaryValue: round1(pickWorkspaceMetric(snap, config.primaryMetric) * (config.primaryMetric === 'roas' ? 1 : mult)),
          secondaryValue: round1(pickWorkspaceMetric(snap, config.secondaryMetric ?? 'spend') * (config.secondaryMetric === 'roas' ? 1 : mult)),
          brandId: snap.workspace.id,
        }));
      } else if (config.dimension === 'channel_type') {
        const groups = [
          { key: 'paid', label: 'Paid Acquisition', list: channels.filter((c) => c.paid) },
          { key: 'organic', label: 'Organic & Direct', list: channels.filter((c) => !c.paid) },
        ];
        rows = groups.map((g) => {
          const spend = round1(g.list.reduce((a, c) => a + c.spend, 0) * mult);
          const revenue = round1(g.list.reduce((a, c) => a + c.revenue, 0) * mult);
          const conversions = Math.round(g.list.reduce((a, c) => a + c.conversions, 0) * mult);
          const roas = spend > 0 ? round1(revenue / spend) : revenue > 0 ? 12 : 0;
          const pick = (m: BiMetricId) =>
            m === 'spend' ? spend : m === 'roas' ? roas : m === 'conversions' ? conversions : revenue;
          return {
            key: g.key,
            label: g.label,
            sublabel: `${g.list.length} channels`,
            primaryValue: pick(config.primaryMetric),
            secondaryValue: pick(config.secondaryMetric ?? 'spend'),
          };
        });
      } else {
        rows = channels.map((ch) => {
          const spend = round1(ch.spend * mult);
          const revenue = round1(ch.revenue * mult);
          const conversions = Math.round(ch.conversions * mult);
          const roas = spend > 0 ? round1(revenue / spend) : revenue > 0 ? 12 : 0;
          const pick = (m: BiMetricId) =>
            m === 'spend' ? spend : m === 'roas' ? roas : m === 'conversions' ? conversions : revenue;
          return {
            key: ch.id,
            label: ch.label,
            sublabel: ch.paid ? 'Paid' : 'Organic',
            primaryValue: pick(config.primaryMetric),
            secondaryValue: pick(config.secondaryMetric ?? 'revenue'),
            category: ch.paid ? 'Paid' : 'Organic',
          };
        });
      }
    }
  }

  // Sort & limit (preserve chronological order for truth_trends when label_asc)
  const shouldSort = !(config.dataset === 'truth_trends' && config.sortBy === 'label_asc');
  if (shouldSort) {
    rows = [...rows].sort((a, b) => {
      if (config.sortBy === 'value_asc') return a.primaryValue - b.primaryValue;
      if (config.sortBy === 'label_asc') return a.label.localeCompare(b.label);
      return b.primaryValue - a.primaryValue;
    });
  }
  const safeLimit = Math.max(1, Math.min(24, Math.round(config.limit || 12)));
  rows = rows.slice(0, safeLimit);

  // Summary KPIs for the live query bar
  let summaryKpis: Array<{
    label: string;
    value: string;
    tone?: 'indigo' | 'emerald' | 'amber' | 'neutral';
  }>;

  if (config.chartType === 'pillar_heatmap' && heatmapRows.length > 0) {
    const allCells = heatmapRows.flatMap((row) =>
      row.cells.map((cell) => ({
        brand: row.rowLabel,
        pillar: cell.colLabel,
        value: cell.value,
        unit: cell.unit,
      }))
    );
    const avgVal =
      heatmapRows.reduce((acc, r) => acc + r.rowAverage, 0) / heatmapRows.length;
    const bestCell = allCells.reduce(
      (best, c) => (c.value > best.value ? c : best),
      allCells[0]
    );
    const lowCell = allCells.reduce(
      (low, c) => (c.value < low.value ? c : low),
      allCells[0]
    );
    summaryKpis = [
      {
        label: `Portfolio Avg ${primaryMetricMeta.shortLabel}`,
        value: formatBiMetricValue(avgVal, primaryMetricMeta.unit),
        tone: 'indigo',
      },
      {
        label: 'Strongest Pillar',
        value: bestCell
          ? `${bestCell.pillar} (${formatBiMetricValue(bestCell.value, bestCell.unit)})`
          : '—',
        tone: 'emerald',
      },
      {
        label: 'Priority Gap',
        value: lowCell
          ? `${lowCell.pillar} (${formatBiMetricValue(lowCell.value, lowCell.unit)})`
          : '—',
        tone: 'amber',
      },
    ];
  } else {
    const vals = rows.map((r) => r.primaryValue);
    const avgPrimary =
      vals.length > 0 ? vals.reduce((a, v) => a + v, 0) / vals.length : 0;
    const maxRow =
      rows.length > 0
        ? rows.reduce((best, r) => (r.primaryValue > best.primaryValue ? r : best), rows[0])
        : null;
    const minRow =
      rows.length > 0
        ? rows.reduce((low, r) => (r.primaryValue < low.primaryValue ? r : low), rows[0])
        : null;

    summaryKpis = [
      {
        label: `Avg ${primaryMetricMeta.shortLabel}`,
        value: formatBiMetricValue(avgPrimary, primaryMetricMeta.unit),
        tone: 'indigo',
      },
      {
        label: 'Top Leader',
        value: maxRow
          ? `${maxRow.label.slice(0, 18)} (${formatBiMetricValue(maxRow.primaryValue, primaryMetricMeta.unit)})`
          : '—',
        tone: 'emerald',
      },
      {
        label: 'Lowest Slice',
        value: minRow
          ? `${minRow.label.slice(0, 18)} (${formatBiMetricValue(minRow.primaryValue, primaryMetricMeta.unit)})`
          : '—',
        tone: 'amber',
      },
    ];
  }

  return {
    config,
    rows,
    heatmapColumns,
    heatmapRows,
    primaryMetricMeta,
    secondaryMetricMeta,
    summaryKpis,
    sqlPreview: buildSqlPreview(config),
    totalRecords:
      config.chartType === 'pillar_heatmap' ? heatmapRows.length : rows.length,
    workspaceCount: filteredSnapshots.length,
  };
}

export function buildBiQueryCsv(title: string, result: BiQueryResult): string {
  const safeTitle = sanitizeCsvCell(title);
  if (result.config.chartType === 'pillar_heatmap') {
    const header = [
      'Brand',
      ...result.heatmapColumns.map((c) => sanitizeCsvCell(c.label)),
      'Row Average',
    ].join(',');
    const body = result.heatmapRows.map((row) =>
      [
        sanitizeCsvCell(row.rowLabel),
        ...row.cells.map((c) => sanitizeCsvCell(c.value)),
        sanitizeCsvCell(row.rowAverage),
      ].join(',')
    );
    return [`# ${safeTitle}`, header, ...body].join('\n');
  }

  const secLabel = result.secondaryMetricMeta?.label ?? 'Secondary Metric';
  const header = [
    sanitizeCsvCell(BI_DIMENSIONS[result.config.dimension]?.label ?? 'Dimension'),
    sanitizeCsvCell(result.primaryMetricMeta.label),
    sanitizeCsvCell(secLabel),
    'Context',
  ].join(',');
  const body = result.rows.map((r) =>
    [
      sanitizeCsvCell(r.label),
      sanitizeCsvCell(r.primaryValue),
      sanitizeCsvCell(r.secondaryValue),
      sanitizeCsvCell(r.sublabel ?? ''),
    ].join(',')
  );
  return [`# ${safeTitle}`, header, ...body].join('\n');
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildExecutiveDashboardHtml(params: {
  dashboard: BiExecutiveDashboard;
  charts: Array<{ chart: BiSavedChart; result: BiQueryResult }>;
  activeBrandName: string;
  portfolioCount: number;
}): string {
  const generatedDate = new Date().toISOString().slice(0, 10);
  const sectionsHtml = params.charts
    .map(({ chart, result }) => {
      const kpisHtml = result.summaryKpis
        .map(
          (k) =>
            `<div class="kpi"><div class="kpi-label">${escapeHtml(k.label)}</div><div class="kpi-val">${escapeHtml(k.value)}</div></div>`
        )
        .join('');

      let tableHtml = '';
      if (result.config.chartType === 'pillar_heatmap') {
        const heads = result.heatmapColumns
          .map((c) => `<th>${escapeHtml(c.label)}</th>`)
          .join('');
        const body = result.heatmapRows
          .map(
            (r) =>
              `<tr><td><strong>${escapeHtml(r.rowLabel)}</strong></td>${r.cells
                .map((c) => `<td>${escapeHtml(formatBiMetricValue(c.value, c.unit))}</td>`)
                .join('')}<td><strong>${escapeHtml(String(r.rowAverage))}</strong></td></tr>`
          )
          .join('');
        tableHtml = `<table><thead><tr><th>Brand</th>${heads}<th>Avg</th></tr></thead><tbody>${body}</tbody></table>`;
      } else {
        const body = result.rows
          .map(
            (r) =>
              `<tr><td><strong>${escapeHtml(r.label)}</strong></td><td>${escapeHtml(
                formatBiMetricValue(r.primaryValue, result.primaryMetricMeta.unit)
              )}</td><td>${
                result.secondaryMetricMeta
                  ? escapeHtml(formatBiMetricValue(r.secondaryValue, result.secondaryMetricMeta.unit))
                  : '—'
              }</td></tr>`
          )
          .join('');
        tableHtml = `<table><thead><tr><th>${escapeHtml(
          BI_DIMENSIONS[result.config.dimension]?.label ?? 'Slice'
        )}</th><th>${escapeHtml(result.primaryMetricMeta.label)}</th><th>${escapeHtml(
          result.secondaryMetricMeta?.label ?? 'Secondary'
        )}</th></tr></thead><tbody>${body}</tbody></table>`;
      }

      return `<section class="card">
        <div class="card-head">
          <div>
            <h2>${escapeHtml(chart.title)}</h2>
            <p class="sub">${escapeHtml(chart.subtitle)}</p>
          </div>
          <span class="tag">${escapeHtml(chart.config.chartType.replace('_', ' ').toUpperCase())}</span>
        </div>
        <div class="kpis">${kpisHtml}</div>
        ${tableHtml}
      </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(params.dashboard.name)} — BrandJoist Executive BI Brief</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #17163F; background: #F5F5FA; margin: 0; padding: 32px; }
  .wrap { max-width: 1024px; margin: 0 auto; }
  header { background: #1B1464; color: #fff; padding: 28px 32px; border-radius: 14px; margin-bottom: 24px; }
  header h1 { margin: 6px 0 8px; font-size: 24px; }
  header p { margin: 0; color: #D4D3EB; font-size: 13px; }
  .meta { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #FBB03B; font-weight: 700; }
  .card { background: #fff; border: 1px solid #D9D9E7; border-radius: 12px; padding: 22px; margin-bottom: 20px; page-break-inside: avoid; }
  .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
  .card h2 { margin: 0; font-size: 17px; color: #17163F; }
  .sub { margin: 4px 0 0; font-size: 12px; color: #55547A; }
  .tag { font-size: 10px; font-weight: 700; padding: 4px 8px; border-radius: 6px; background: #EEF2FF; color: #1B1464; }
  .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 14px; }
  .kpi { background: #FAFAFD; border: 1px solid #ECECF5; border-radius: 8px; padding: 10px 12px; }
  .kpi-label { font-size: 11px; color: #55547A; }
  .kpi-val { font-size: 14px; font-weight: 700; color: #1B1464; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border-bottom: 1px solid #ECECF5; padding: 8px 10px; text-align: left; }
  th { background: #FAFAFD; color: #55547A; font-weight: 700; font-size: 11px; }
  footer { text-align: center; font-size: 11px; color: #6E6D91; margin-top: 24px; }
</style>
</head>
<body>
  <div class="wrap">
    <header>
      <div class="meta">BrandJoist Executive BI Brief · ${escapeHtml(params.dashboard.audience.toUpperCase())} · ${generatedDate}</div>
      <h1>${escapeHtml(params.dashboard.name)}</h1>
      <p>${escapeHtml(params.dashboard.description)} · Active Brand: ${escapeHtml(params.activeBrandName)} (${params.portfolioCount} workspace${params.portfolioCount === 1 ? '' : 's'} in scope)</p>
    </header>
    ${sectionsHtml}
    <footer>Generated directly from verified BrandJoist Brand Heart data. Private owner notes excluded.</footer>
  </div>
</body>
</html>`;
}
