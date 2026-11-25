import type { HistoryEntry, WorkspaceRole } from './types';

export type TruthHistoryFilter = 'all' | WorkspaceRole;
export type TruthScaleMode = 'full' | 'zoom';
export type TruthSeriesVisibility = 'both' | 'truth' | 'ibe';

export type TruthChangeKind =
  | 'baseline'
  | 'significant_gain'
  | 'significant_drop'
  | 'steady_gain'
  | 'minor_dip'
  | 'unchanged';

export interface TruthChangeSignal {
  kind: TruthChangeKind;
  label: string;
  isSignificant: boolean;
}

export interface TruthHistoryPoint {
  id: string;
  version: number;
  prevVersion: number | null;
  timestamp: string;
  timestampMs: number;
  isoDate: string;
  dateLabel: string;
  actor: WorkspaceRole;
  summary: string;
  truthIndex: number;
  ibeScore: number;
  deltaFromPrev: number | null;
  ibeDeltaFromPrev: number | null;
  changeSignal: TruthChangeSignal;
}

export const SIGNIFICANT_TRUTH_DELTA = 5.0;
export const SIGNIFICANT_IBE_DELTA = 3.0;

export function classifyTruthScoreChange(
  deltaFromPrev: number | null,
  ibeDeltaFromPrev: number | null
): TruthChangeSignal {
  if (deltaFromPrev === null && ibeDeltaFromPrev === null) {
    return { kind: 'baseline', label: 'Baseline record', isSignificant: false };
  }

  const truthDelta = deltaFromPrev ?? 0;
  const ibeDelta = ibeDeltaFromPrev ?? 0;

  const isSigDrop =
    truthDelta <= -SIGNIFICANT_TRUTH_DELTA || ibeDelta <= -SIGNIFICANT_IBE_DELTA;
  const isSigGain =
    truthDelta >= SIGNIFICANT_TRUTH_DELTA || ibeDelta >= SIGNIFICANT_IBE_DELTA;

  if (isSigDrop && !isSigGain) {
    return { kind: 'significant_drop', label: 'Significant drop', isSignificant: true };
  }
  if (isSigGain && !isSigDrop) {
    return { kind: 'significant_gain', label: 'Significant jump', isSignificant: true };
  }
  if (isSigGain && isSigDrop) {
    // Mixed large divergence: lean toward the larger absolute normalized move
    return Math.abs(truthDelta) / SIGNIFICANT_TRUTH_DELTA >=
      Math.abs(ibeDelta) / SIGNIFICANT_IBE_DELTA
      ? truthDelta >= 0
        ? { kind: 'significant_gain', label: 'Significant jump', isSignificant: true }
        : { kind: 'significant_drop', label: 'Significant drop', isSignificant: true }
      : ibeDelta >= 0
        ? { kind: 'significant_gain', label: 'Significant jump', isSignificant: true }
        : { kind: 'significant_drop', label: 'Significant drop', isSignificant: true };
  }

  if (truthDelta < 0 || ibeDelta < 0) {
    if (truthDelta <= 0 && ibeDelta <= 0) {
      return { kind: 'minor_dip', label: 'Minor dip', isSignificant: false };
    }
    return truthDelta + ibeDelta >= 0
      ? { kind: 'steady_gain', label: 'Steady gain', isSignificant: false }
      : { kind: 'minor_dip', label: 'Minor dip', isSignificant: false };
  }

  if (truthDelta > 0 || ibeDelta > 0) {
    return { kind: 'steady_gain', label: 'Steady gain', isSignificant: false };
  }

  return { kind: 'unchanged', label: 'No score change', isSignificant: false };
}

export interface TruthHistorySummary {
  count: number;
  startTruthIndex: number;
  currentTruthIndex: number;
  netDelta: number;
  peakTruthIndex: number;
  lowestTruthIndex: number;
  startIbeScore: number;
  currentIbeScore: number;
  netIbeDelta: number;
  peakIbeScore: number;
  lowestIbeScore: number;
  spanDays: number;
  latestVersion: number | null;
  latestTimestamp: string | null;
}

const SHORT_MONTHS = [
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

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.max(0, Math.min(100, value)) * 10) / 10;
}

function formatUtcShortDate(ms: number): string {
  const d = new Date(ms);
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export function buildTruthHistorySeries(
  history: HistoryEntry[],
  filter: TruthHistoryFilter = 'all'
): TruthHistoryPoint[] {
  if (!Array.isArray(history) || history.length === 0) return [];

  const valid = history
    .filter((entry) => {
      if (!entry || typeof entry.timestamp !== 'string') return false;
      if (filter !== 'all' && entry.actor !== filter) return false;
      const ms = Date.parse(entry.timestamp);
      return Number.isFinite(ms) && Number.isFinite(entry.truthIndex) && Number.isFinite(entry.ibeScore);
    })
    .map((entry) => {
      const ms = Date.parse(entry.timestamp);
      const isoDate = new Date(ms).toISOString().slice(0, 10);
      return {
        id: entry.id,
        version: Number.isFinite(entry.version) ? entry.version : 1,
        timestamp: entry.timestamp,
        timestampMs: ms,
        isoDate,
        baseDateLabel: formatUtcShortDate(ms),
        actor: entry.actor,
        summary: entry.summary?.trim() || 'Brand Heart update recorded.',
        truthIndex: clampScore(entry.truthIndex),
        ibeScore: clampScore(entry.ibeScore),
      };
    })
    .sort((a, b) => a.timestampMs - b.timestampMs || a.version - b.version);

  const dayCounts = new Map<string, number>();
  for (const item of valid) {
    dayCounts.set(item.isoDate, (dayCounts.get(item.isoDate) ?? 0) + 1);
  }

  return valid.map((item, idx) => {
    const prev = idx > 0 ? valid[idx - 1] : null;
    const deltaFromPrev =
      prev !== null ? Math.round((item.truthIndex - prev.truthIndex) * 10) / 10 : null;
    const ibeDeltaFromPrev =
      prev !== null ? Math.round((item.ibeScore - prev.ibeScore) * 10) / 10 : null;
    const hasSameDaySiblings = (dayCounts.get(item.isoDate) ?? 0) > 1;
    return {
      id: item.id,
      version: item.version,
      prevVersion: prev !== null ? prev.version : null,
      timestamp: item.timestamp,
      timestampMs: item.timestampMs,
      isoDate: item.isoDate,
      dateLabel: hasSameDaySiblings ? `${item.baseDateLabel} · v${item.version}` : item.baseDateLabel,
      actor: item.actor,
      summary: item.summary,
      truthIndex: item.truthIndex,
      ibeScore: item.ibeScore,
      deltaFromPrev,
      ibeDeltaFromPrev,
      changeSignal: classifyTruthScoreChange(deltaFromPrev, ibeDeltaFromPrev),
    };
  });
}

export function computeTruthHistorySummary(points: TruthHistoryPoint[]): TruthHistorySummary {
  if (points.length === 0) {
    return {
      count: 0,
      startTruthIndex: 0,
      currentTruthIndex: 0,
      netDelta: 0,
      peakTruthIndex: 0,
      lowestTruthIndex: 0,
      startIbeScore: 0,
      currentIbeScore: 0,
      netIbeDelta: 0,
      peakIbeScore: 0,
      lowestIbeScore: 0,
      spanDays: 0,
      latestVersion: null,
      latestTimestamp: null,
    };
  }

  const first = points[0];
  const latest = points[points.length - 1];
  let peakTruth = first.truthIndex;
  let lowestTruth = first.truthIndex;
  let peakIbe = first.ibeScore;
  let lowestIbe = first.ibeScore;

  for (const pt of points) {
    if (pt.truthIndex > peakTruth) peakTruth = pt.truthIndex;
    if (pt.truthIndex < lowestTruth) lowestTruth = pt.truthIndex;
    if (pt.ibeScore > peakIbe) peakIbe = pt.ibeScore;
    if (pt.ibeScore < lowestIbe) lowestIbe = pt.ibeScore;
  }

  const spanMs = Math.max(0, latest.timestampMs - first.timestampMs);
  const spanDays = Math.max(0, Math.round(spanMs / (24 * 60 * 60 * 1000)));

  return {
    count: points.length,
    startTruthIndex: first.truthIndex,
    currentTruthIndex: latest.truthIndex,
    netDelta: Math.round((latest.truthIndex - first.truthIndex) * 10) / 10,
    peakTruthIndex: peakTruth,
    lowestTruthIndex: lowestTruth,
    startIbeScore: first.ibeScore,
    currentIbeScore: latest.ibeScore,
    netIbeDelta: Math.round((latest.ibeScore - first.ibeScore) * 10) / 10,
    peakIbeScore: peakIbe,
    lowestIbeScore: lowestIbe,
    spanDays,
    latestVersion: latest.version,
    latestTimestamp: latest.timestamp,
  };
}

export function computeTruthYDomain(
  points: TruthHistoryPoint[],
  scaleMode: TruthScaleMode,
  visibility: TruthSeriesVisibility = 'both'
): [number, number] {
  if (scaleMode === 'full' || points.length === 0) {
    return [0, 100];
  }

  const values: number[] = [];
  for (const pt of points) {
    if (visibility === 'both' || visibility === 'truth') values.push(pt.truthIndex);
    if (visibility === 'both' || visibility === 'ibe') values.push(pt.ibeScore);
  }

  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);

  let minBound = Math.max(0, Math.floor((rawMin - 8) / 5) * 5);
  let maxBound = Math.min(100, Math.ceil((rawMax + 8) / 5) * 5);

  if (maxBound - minBound < 20) {
    const mid = (minBound + maxBound) / 2;
    minBound = Math.max(0, Math.floor((mid - 10) / 5) * 5);
    maxBound = Math.min(100, minBound + 20);
    if (maxBound - minBound < 20) {
      minBound = Math.max(0, maxBound - 20);
    }
  }

  return [minBound, maxBound];
}
