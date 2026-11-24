import type {
  BrandScoreSummary,
  FloorId,
  HistoryEntry,
  RecheckSnapshot,
} from './types';

export type TrendPointKind = 'recheck' | 'history' | 'live';
export type TrendSeriesVisibility = 'both' | 'ibe' | 'truth';

export interface RecheckTrendPoint {
  id: string;
  timestampMs: number;
  isoDate: string;
  shortDate: string;
  ibeScore: number;
  truthIndex: number;
  heartVersion: number;
  kind: TrendPointKind;
  earnedFloor?: FloorId;
  summary?: string;
  /** Index inside workspace.recheckSnapshots (newest-first) when kind === 'recheck' */
  recheckSnapshotIndex?: number;
}

export interface RecheckTrendSummary {
  pointCount: number;
  recheckCount: number;
  historyCount: number;
  hasLivePoint: boolean;
  ibeDeltaFromStart: number;
  truthDeltaFromStart: number;
  peakIbeScore: number;
  peakTruthIndex: number;
  latestIbeScore: number;
  latestTruthIndex: number;
  firstIbeScore: number;
  firstTruthIndex: number;
  timeSpanDays: number;
}

export interface FloorThresholdGuide {
  id: Exclude<FloorId, 'seed'>;
  label: string;
  score: number;
}

export const FLOOR_THRESHOLD_GUIDES: FloorThresholdGuide[] = [
  { id: 'sprout', label: 'Sprout 41', score: 41 },
  { id: 'star', label: 'Star 71', score: 71 },
  { id: 'superbrand', label: 'Superbrand 86', score: 86 },
];

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
}

export function formatShortUtcDate(timestampMs: number): string {
  const d = new Date(timestampMs);
  if (Number.isNaN(d.getTime())) return '—';
  const month = MONTHS_SHORT[d.getUTCMonth()] ?? 'Jan';
  const day = d.getUTCDate();
  return `${month} ${day}`;
}

export function formatIsoDateDay(timestampMs: number): string {
  const d = new Date(timestampMs);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 10);
}

const KIND_PRIORITY: Record<TrendPointKind, number> = {
  recheck: 3,
  live: 2,
  history: 1,
};

export interface BuildRecheckTrendParams {
  snapshots: RecheckSnapshot[];
  history?: HistoryEntry[];
  liveScore?: BrandScoreSummary;
  liveHeartVersion?: number;
  liveEarnedFloor?: FloorId;
  includeHistoryMilestones?: boolean;
  includeLivePoint?: boolean;
  now?: Date;
}

/**
 * Builds a deterministic, chronologically sorted series of IBE Score and Truth Index
 * checkpoints from formal Re-Check snapshots, optional Brand Heart history logs,
 * and the current live workspace evaluation.
 */
export function buildRecheckTrendSeries({
  snapshots,
  history = [],
  liveScore,
  liveHeartVersion = 1,
  liveEarnedFloor,
  includeHistoryMilestones = true,
  includeLivePoint = true,
  now = new Date(),
}: BuildRecheckTrendParams): RecheckTrendPoint[] {
  const rawPoints: RecheckTrendPoint[] = [];

  snapshots.forEach((snap, idx) => {
    const ms = Date.parse(snap.createdAt);
    if (Number.isNaN(ms)) return;
    rawPoints.push({
      id: snap.id,
      timestampMs: ms,
      isoDate: formatIsoDateDay(ms),
      shortDate: formatShortUtcDate(ms),
      ibeScore: clampPercent(snap.ibeScore),
      truthIndex: clampPercent(snap.truthIndex),
      heartVersion: snap.heartVersion,
      kind: 'recheck',
      earnedFloor: snap.earnedFloor,
      summary: `Formal Re-Check · ${snap.verifiedCount} verified proofs, ${snap.missingCount} missing parts`,
      recheckSnapshotIndex: idx,
    });
  });

  if (includeHistoryMilestones) {
    for (const entry of history) {
      const ms = Date.parse(entry.timestamp);
      if (Number.isNaN(ms)) continue;
      rawPoints.push({
        id: `hist-${entry.id}`,
        timestampMs: ms,
        isoDate: formatIsoDateDay(ms),
        shortDate: formatShortUtcDate(ms),
        ibeScore: clampPercent(entry.ibeScore),
        truthIndex: clampPercent(entry.truthIndex),
        heartVersion: entry.version,
        kind: 'history',
        summary: entry.summary,
      });
    }
  }

  if (includeLivePoint && liveScore) {
    const nowMs = now.getTime();
    const liveIbe = clampPercent(liveScore.ibeScore);
    const liveTruth = clampPercent(liveScore.truthIndex);

    // Avoid duplicating a formal Re-Check snapshot that was just taken with identical scores
    const recentIdenticalRecheck = rawPoints.some(
      (p) =>
        p.kind === 'recheck' &&
        Math.abs(nowMs - p.timestampMs) <= 60 * 60 * 1000 &&
        p.ibeScore === liveIbe &&
        p.truthIndex === liveTruth
    );

    if (!recentIdenticalRecheck) {
      // Ensure live point sits strictly at or after the latest recorded timestamp
      const latestRecordedMs = rawPoints.reduce((acc, p) => Math.max(acc, p.timestampMs), 0);
      const liveTimestampMs = Math.max(nowMs, latestRecordedMs + 1000);
      rawPoints.push({
        id: 'live-current',
        timestampMs: liveTimestampMs,
        isoDate: formatIsoDateDay(liveTimestampMs),
        shortDate: 'Live now',
        ibeScore: liveIbe,
        truthIndex: liveTruth,
        heartVersion: liveHeartVersion,
        kind: 'live',
        earnedFloor: liveEarnedFloor,
        summary: `Current live Brand Heart (v${liveHeartVersion}) — not yet locked into a formal Re-Check`,
      });
    }
  }

  // Sort chronologically; tie-break by priority so formal snapshots win deterministically
  rawPoints.sort((a, b) => {
    if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
    return KIND_PRIORITY[b.kind] - KIND_PRIORITY[a.kind];
  });

  // Deduplicate points within 60 seconds, keeping higher-priority kind (recheck > live > history)
  const merged: RecheckTrendPoint[] = [];
  for (const pt of rawPoints) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(pt.timestampMs - prev.timestampMs) <= 60_000) {
      if (KIND_PRIORITY[pt.kind] > KIND_PRIORITY[prev.kind]) {
        merged[merged.length - 1] = pt;
      }
      continue;
    }
    merged.push(pt);
  }

  return merged;
}

/**
 * Computes summary KPIs for a chronological trend series.
 */
export function computeTrendSummary(points: RecheckTrendPoint[]): RecheckTrendSummary {
  if (points.length === 0) {
    return {
      pointCount: 0,
      recheckCount: 0,
      historyCount: 0,
      hasLivePoint: false,
      ibeDeltaFromStart: 0,
      truthDeltaFromStart: 0,
      peakIbeScore: 0,
      peakTruthIndex: 0,
      latestIbeScore: 0,
      latestTruthIndex: 0,
      firstIbeScore: 0,
      firstTruthIndex: 0,
      timeSpanDays: 0,
    };
  }

  const first = points[0];
  const latest = points[points.length - 1];
  let peakIbeScore = 0;
  let peakTruthIndex = 0;
  let recheckCount = 0;
  let historyCount = 0;
  let hasLivePoint = false;

  for (const pt of points) {
    if (pt.ibeScore > peakIbeScore) peakIbeScore = pt.ibeScore;
    if (pt.truthIndex > peakTruthIndex) peakTruthIndex = pt.truthIndex;
    if (pt.kind === 'recheck') recheckCount += 1;
    else if (pt.kind === 'history') historyCount += 1;
    else if (pt.kind === 'live') hasLivePoint = true;
  }

  const timeSpanDays = Math.max(
    0,
    Math.round((latest.timestampMs - first.timestampMs) / (24 * 60 * 60 * 1000))
  );

  return {
    pointCount: points.length,
    recheckCount,
    historyCount,
    hasLivePoint,
    ibeDeltaFromStart: Math.round((latest.ibeScore - first.ibeScore) * 10) / 10,
    truthDeltaFromStart: Math.round((latest.truthIndex - first.truthIndex) * 10) / 10,
    peakIbeScore,
    peakTruthIndex,
    latestIbeScore: latest.ibeScore,
    latestTruthIndex: latest.truthIndex,
    firstIbeScore: first.ibeScore,
    firstTruthIndex: first.truthIndex,
    timeSpanDays,
  };
}

/**
 * Computes the Y-axis domain: either full honest 0..100 scale or a zoomed scale
 * that frames the visible series with clean 10-point breathing room.
 */
export function computeTrendYDomain(
  points: RecheckTrendPoint[],
  visibility: TrendSeriesVisibility,
  scaleMode: 'full' | 'zoom'
): [number, number] {
  if (scaleMode === 'full' || points.length === 0) {
    return [0, 100];
  }

  const values: number[] = [];
  for (const pt of points) {
    if (visibility === 'both' || visibility === 'ibe') values.push(pt.ibeScore);
    if (visibility === 'both' || visibility === 'truth') values.push(pt.truthIndex);
  }

  if (values.length === 0) return [0, 100];

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const pad = Math.max(8, Math.round((maxVal - minVal) * 0.2));

  const lower = Math.max(0, Math.floor((minVal - pad) / 5) * 5);
  const upper = Math.min(100, Math.ceil((maxVal + pad) / 5) * 5);

  if (upper - lower < 20) {
    const mid = (lower + upper) / 2;
    const adjustedLow = Math.max(0, Math.floor((mid - 10) / 5) * 5);
    const adjustedHigh = Math.min(100, adjustedLow + 20);
    return [adjustedLow, adjustedHigh];
  }

  return [lower, upper];
}
