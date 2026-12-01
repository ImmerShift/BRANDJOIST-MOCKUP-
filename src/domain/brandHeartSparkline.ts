import {
  buildSixMonthProgressionSeries,
  computeSixMonthSummary,
  type MonthlyProgressionPoint,
  type MonthDataSource,
} from './brandMapHistory';
import type { BrandScoreSummary, BrandWorkspace } from './types';

export type SparklineMetricKey = 'ibe' | 'truth';
export type SparklineDirection = 'up' | 'down' | 'flat';

export interface SparklinePoint {
  monthKey: string;
  shortLabel: string;
  fullLabel: string;
  value: number | null;
  deltaMoM: number | null;
  source: MonthDataSource;
  eventCount: number;
  recheckCount: number;
}

export interface SparklineSeriesModel {
  metric: SparklineMetricKey;
  label: string;
  unitSuffix: string;
  points: SparklinePoint[];
  populatedCount: number;
  snapshotCount: number;
  windowLabel: string;
  latestValue: number | null;
  startValue: number | null;
  netDelta: number | null;
  minValue: number | null;
  maxValue: number | null;
  yDomain: [number, number];
  direction: SparklineDirection;
}

export interface BrandHeartSparklineBundle {
  ibe: SparklineSeriesModel;
  truth: SparklineSeriesModel;
  windowLabel: string;
  recordedMonthCount: number;
  snapshotCount: number;
}

function round1(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.round(Math.abs(value) * 10)) / 10;
}

/**
 * Computes a clean, focused Y-axis domain for a compact sparkline so 6-month
 * movement reads clearly without exaggerating flat or single-point baselines.
 */
export function computeSparklineYDomain(values: number[]): [number, number] {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return [0, 100];

  const minVal = Math.min(...finite);
  const maxVal = Math.max(...finite);
  const rawSpan = maxVal - minVal;

  if (rawSpan < 0.5) {
    const center = round1(minVal);
    let lower = Math.max(0, center - 10);
    let upper = Math.min(100, lower + 20);
    if (upper - lower < 20) {
      lower = Math.max(0, upper - 20);
    }
    return [round1(lower), round1(upper)];
  }

  const pad = Math.max(2.5, rawSpan * 0.22);
  let lower = Math.max(0, minVal - pad);
  let upper = Math.min(100, maxVal + pad);

  const minVisualSpan = 12;
  if (upper - lower < minVisualSpan) {
    const mid = (lower + upper) / 2;
    lower = Math.max(0, mid - minVisualSpan / 2);
    upper = Math.min(100, lower + minVisualSpan);
    if (upper - lower < minVisualSpan) {
      lower = Math.max(0, upper - minVisualSpan);
    }
  }

  return [round1(lower), round1(upper)];
}

export function formatSparklineDelta(value: number | null, suffix = ''): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const rounded = round1(value);
  if (rounded > 0) return `+${rounded.toFixed(1)}${suffix}`;
  if (rounded < 0) return `${rounded.toFixed(1)}${suffix}`;
  return `0.0${suffix}`;
}

export interface SparklineTrendMeta {
  direction: SparklineDirection;
  label: 'Up' | 'Down' | 'Stable';
  ariaLabel: string;
  tooltip: string;
}

/**
 * Returns accessible directional metadata comparing the latest value against
 * the start of the 6-month window (up / down / stable).
 */
export function getSparklineTrendMeta(
  series: Pick<SparklineSeriesModel, 'label' | 'direction' | 'netDelta' | 'unitSuffix' | 'populatedCount'>
): SparklineTrendMeta {
  const deltaText = formatSparklineDelta(series.netDelta, series.unitSuffix);
  if (series.populatedCount < 2 || series.netDelta === null) {
    return {
      direction: 'flat',
      label: 'Stable',
      ariaLabel: `${series.label} 6-month trend stable (single baseline snapshot)`,
      tooltip: 'Stable — waiting for a second monthly snapshot',
    };
  }
  if (series.direction === 'up') {
    return {
      direction: 'up',
      label: 'Up',
      ariaLabel: `${series.label} 6-month trend positive (${deltaText} vs period start)`,
      tooltip: `Positive 6-month trend (${deltaText} vs start)`,
    };
  }
  if (series.direction === 'down') {
    return {
      direction: 'down',
      label: 'Down',
      ariaLabel: `${series.label} 6-month trend negative (${deltaText} vs period start)`,
      tooltip: `Negative 6-month trend (${deltaText} vs start)`,
    };
  }
  return {
    direction: 'flat',
    label: 'Stable',
    ariaLabel: `${series.label} 6-month trend stable (${deltaText} vs period start)`,
    tooltip: `Stable 6-month trend (${deltaText} vs start)`,
  };
}

function buildMetricSeries(
  monthlyPoints: MonthlyProgressionPoint[],
  metric: SparklineMetricKey,
  windowLabel: string
): SparklineSeriesModel {
  const isIbe = metric === 'ibe';
  const points: SparklinePoint[] = monthlyPoints.map((pt) => ({
    monthKey: pt.monthKey,
    shortLabel: pt.shortLabel,
    fullLabel: pt.fullLabel,
    value: isIbe ? pt.ibeScore : pt.truthIndex,
    deltaMoM: isIbe ? pt.ibeDeltaMoM : pt.truthDeltaMoM,
    source: pt.source,
    eventCount: pt.eventCount,
    recheckCount: pt.recheckCount,
  }));

  const populated = points.filter((p): p is SparklinePoint & { value: number } => p.value !== null);
  const values = populated.map((p) => p.value);
  const snapshotCount = points.reduce((sum, p) => sum + p.recheckCount, 0);
  const startValue = populated.length > 0 ? populated[0].value : null;
  const latestValue = populated.length > 0 ? populated[populated.length - 1].value : null;
  const netDelta =
    populated.length >= 2 && startValue !== null && latestValue !== null
      ? round1(latestValue - startValue)
      : populated.length === 1
        ? 0
        : null;

  let direction: SparklineDirection = 'flat';
  if (netDelta !== null) {
    if (netDelta > 0.05) direction = 'up';
    else if (netDelta < -0.05) direction = 'down';
  }

  return {
    metric,
    label: isIbe ? 'IBE Score' : 'Truth Index',
    unitSuffix: isIbe ? '' : '%',
    points,
    populatedCount: populated.length,
    snapshotCount,
    windowLabel,
    latestValue,
    startValue,
    netDelta,
    minValue: values.length > 0 ? Math.min(...values) : null,
    maxValue: values.length > 0 ? Math.max(...values) : null,
    yDomain: computeSparklineYDomain(values),
    direction,
  };
}

export interface BuildBrandHeartSparklinesParams {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  monthsCount?: number;
  referenceDate?: Date;
}

/**
 * Builds synchronized 6-month IBE Score and Truth Index sparkline models
 * for the Brand Heart header directly from `workspace.recheckSnapshots`
 * anchored to the live workspace evaluation for the current month.
 */
export function buildBrandHeartSparklines({
  workspace,
  score,
  monthsCount = 6,
  referenceDate,
}: BuildBrandHeartSparklinesParams): BrandHeartSparklineBundle {
  const recheckSnapshots = workspace.recheckSnapshots ?? [];
  const monthlyPoints = buildSixMonthProgressionSeries({
    history: [],
    recheckSnapshots,
    actorFilter: 'all',
    liveScore: score,
    liveHeartVersion: workspace.heartVersion,
    liveEarnedFloor: workspace.earnedFloor,
    monthsCount,
    referenceDate,
  });

  const summary = computeSixMonthSummary(monthlyPoints);
  const ibe = buildMetricSeries(monthlyPoints, 'ibe', summary.windowLabel);
  const truth = buildMetricSeries(monthlyPoints, 'truth', summary.windowLabel);

  return {
    ibe,
    truth,
    windowLabel: summary.windowLabel,
    recordedMonthCount: summary.recordedMonthCount,
    snapshotCount: ibe.snapshotCount,
  };
}
