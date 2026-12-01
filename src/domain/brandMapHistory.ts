import type {
  BrandScoreSummary,
  FloorId,
  HistoryEntry,
  RecheckSnapshot,
  WorkspaceRole,
} from './types';

export type HistorySeriesFilter = 'both' | 'ibe' | 'truth';
export type HistoryScaleMode = 'full' | 'focused';
export type HistoryActorFilter = 'all' | WorkspaceRole;
export type MonthDataSource = 'recorded' | 'live' | 'carried' | 'empty';

export interface MonthlyProgressionPoint {
  /** Calendar month key in YYYY-MM format */
  monthKey: string;
  /** Short axis label, e.g. "Jun" or "Nov" */
  shortLabel: string;
  /** Full readable label, e.g. "Nov 2026" */
  fullLabel: string;
  /** UTC timestamp of the 1st of the month (for deterministic D3 ordering) */
  monthStartMs: number;
  /** Closing IBE Score for the month (0..100), or null if prior to first record */
  ibeScore: number | null;
  /** Closing Truth Index for the month (0..100), or null if prior to first record */
  truthIndex: number | null;
  /** Month-over-month delta vs previous populated month */
  ibeDeltaMoM: number | null;
  truthDeltaMoM: number | null;
  /** Intra-month bounds when multiple checkpoints occurred */
  ibeMin: number | null;
  ibeMax: number | null;
  truthMin: number | null;
  truthMax: number | null;
  /** Number of workspace history records (plus optional rechecks) in this month */
  eventCount: number;
  recheckCount: number;
  /** Provenance of this month's plotted values */
  source: MonthDataSource;
  /** Latest milestone note for this month */
  milestoneSummary: string;
  latestVersion: number | null;
  latestActor: WorkspaceRole | null;
  latestTimestamp: string | null;
  earnedFloor?: FloorId;
  /** Raw workspace.history entries belonging to this month (chronological) */
  entries: HistoryEntry[];
}

export interface SixMonthProgressionSummary {
  windowLabel: string;
  recordedMonthCount: number;
  populatedMonthCount: number;
  totalEvents: number;
  totalHistoryEntries: number;
  startIbeScore: number | null;
  latestIbeScore: number | null;
  ibeNetDelta: number | null;
  peakIbeScore: number | null;
  startTruthIndex: number | null;
  latestTruthIndex: number | null;
  truthNetDelta: number | null;
  peakTruthIndex: number | null;
}

export interface FloorGuideLine {
  id: Exclude<FloorId, 'seed'>;
  label: string;
  score: number;
}

export const BRAND_MAP_FLOOR_GUIDES: FloorGuideLine[] = [
  { id: 'sprout', label: 'Sprout 41', score: 41 },
  { id: 'star', label: 'Star 71', score: 71 },
  { id: 'superbrand', label: 'Superbrand 86', score: 86 },
];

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
] as const;

interface RawEvent {
  timestampMs: number;
  isoTimestamp: string;
  monthKey: string;
  ibeScore: number;
  truthIndex: number;
  version: number;
  actor: WorkspaceRole | null;
  kind: 'recheck' | 'history';
  summary: string;
  earnedFloor?: FloorId;
  historyEntry?: HistoryEntry;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return round1(Math.max(0, Math.min(100, value)));
}

function toUtcMonthKey(year: number, monthIndex: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  return `${year}-${m}`;
}

function monthKeyFromMs(ms: number): string {
  const d = new Date(ms);
  return toUtcMonthKey(d.getUTCFullYear(), d.getUTCMonth());
}

export function formatShortHistoryDate(isoTimestamp: string): string {
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

export interface BuildSixMonthSeriesParams {
  history: HistoryEntry[];
  recheckSnapshots?: RecheckSnapshot[];
  actorFilter?: HistoryActorFilter;
  liveScore?: BrandScoreSummary;
  liveHeartVersion?: number;
  liveEarnedFloor?: FloorId;
  /** Number of monthly buckets to build (defaults to 6) */
  monthsCount?: number;
  /** Reference end date; defaults to latest of current date or most recent workspace event */
  referenceDate?: Date;
}

/**
 * Aggregates workspace Brand Heart history logs (and optional re-check snapshots)
 * into a deterministic rolling 6-month series of IBE Score and Truth Index checkpoints.
 */
export function buildSixMonthProgressionSeries({
  history,
  recheckSnapshots = [],
  actorFilter = 'all',
  liveScore,
  liveHeartVersion = 1,
  liveEarnedFloor,
  monthsCount = 6,
  referenceDate,
}: BuildSixMonthSeriesParams): MonthlyProgressionPoint[] {
  const safeMonths = Math.max(2, Math.min(12, Math.floor(monthsCount)));
  const rawEvents: RawEvent[] = [];

  for (const entry of history ?? []) {
    if (!entry || typeof entry.timestamp !== 'string') continue;
    if (actorFilter !== 'all' && entry.actor !== actorFilter) continue;
    const ms = Date.parse(entry.timestamp);
    if (!Number.isFinite(ms)) continue;
    if (!Number.isFinite(entry.ibeScore) || !Number.isFinite(entry.truthIndex)) continue;
    rawEvents.push({
      timestampMs: ms,
      isoTimestamp: new Date(ms).toISOString(),
      monthKey: monthKeyFromMs(ms),
      ibeScore: clampScore(entry.ibeScore),
      truthIndex: clampScore(entry.truthIndex),
      version: Number.isFinite(entry.version) ? entry.version : 1,
      actor: entry.actor,
      kind: 'history',
      summary: entry.summary?.trim() || 'Brand Heart update recorded.',
      historyEntry: {
        ...entry,
        ibeScore: clampScore(entry.ibeScore),
        truthIndex: clampScore(entry.truthIndex),
      },
    });
  }

  if (actorFilter === 'all') {
    for (const snap of recheckSnapshots ?? []) {
      if (!snap || typeof snap.createdAt !== 'string') continue;
      const ms = Date.parse(snap.createdAt);
      if (!Number.isFinite(ms)) continue;
      if (!Number.isFinite(snap.ibeScore) || !Number.isFinite(snap.truthIndex)) continue;
      rawEvents.push({
        timestampMs: ms,
        isoTimestamp: new Date(ms).toISOString(),
        monthKey: monthKeyFromMs(ms),
        ibeScore: clampScore(snap.ibeScore),
        truthIndex: clampScore(snap.truthIndex),
        version: Number.isFinite(snap.heartVersion) ? snap.heartVersion : 1,
        actor: 'owner',
        kind: 'recheck',
        summary: `Formal Re-Check · ${snap.verifiedCount} verified facts, ${snap.missingCount} open gaps`,
        earnedFloor: snap.earnedFloor,
      });
    }
  }

  // Sort chronologically; formal re-checks win tie-breaks on identical timestamps
  rawEvents.sort((a, b) => {
    if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
    if (a.kind !== b.kind) return a.kind === 'recheck' ? 1 : -1;
    return a.version - b.version;
  });

  // Determine the ending calendar month (UTC)
  const latestEventMs = rawEvents.length > 0 ? rawEvents[rawEvents.length - 1].timestampMs : 0;
  const anchorDate =
    referenceDate ??
    new Date(Math.max(Date.now(), latestEventMs || Date.now()));
  const endYear = anchorDate.getUTCFullYear();
  const endMonth = anchorDate.getUTCMonth();

  // Build exact rolling month buckets oldest -> newest
  const buckets: Array<{
    year: number;
    monthIndex: number;
    monthKey: string;
    shortLabel: string;
    fullLabel: string;
    monthStartMs: number;
  }> = [];

  for (let offset = safeMonths - 1; offset >= 0; offset -= 1) {
    const d = new Date(Date.UTC(endYear, endMonth - offset, 1, 0, 0, 0));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const short = SHORT_MONTHS[m];
    buckets.push({
      year: y,
      monthIndex: m,
      monthKey: toUtcMonthKey(y, m),
      shortLabel: short,
      fullLabel: `${short} ${y}`,
      monthStartMs: d.getTime(),
    });
  }

  const firstMonthKey = buckets[0].monthKey;

  // Group events by month key; also track latest prior baseline before the 6-month window
  const eventsByMonth = new Map<string, RawEvent[]>();
  let baselineBeforeWindow: RawEvent | null = null;

  for (const ev of rawEvents) {
    if (ev.monthKey < firstMonthKey) {
      baselineBeforeWindow = ev;
      continue;
    }
    const list = eventsByMonth.get(ev.monthKey);
    if (list) list.push(ev);
    else eventsByMonth.set(ev.monthKey, [ev]);
  }

  // Track last known closing state for carry-forward on quiet months
  let lastKnownIbe: number | null = baselineBeforeWindow ? baselineBeforeWindow.ibeScore : null;
  let lastKnownTruth: number | null = baselineBeforeWindow ? baselineBeforeWindow.truthIndex : null;
  let lastKnownVersion: number | null = baselineBeforeWindow ? baselineBeforeWindow.version : null;
  let lastKnownActor: WorkspaceRole | null = baselineBeforeWindow ? baselineBeforeWindow.actor : null;
  let lastKnownFloor: FloorId | undefined = baselineBeforeWindow?.earnedFloor;

  const result: MonthlyProgressionPoint[] = [];

  buckets.forEach((bucket, index) => {
    const isFinalMonth = index === buckets.length - 1;
    const monthEvents = eventsByMonth.get(bucket.monthKey) ?? [];
    const recheckCount = monthEvents.filter((e) => e.kind === 'recheck').length;
    const entries: HistoryEntry[] = monthEvents
      .map((e) => e.historyEntry)
      .filter((e): e is HistoryEntry => Boolean(e));

    let ibeScore: number | null = null;
    let truthIndex: number | null = null;
    let ibeMin: number | null = null;
    let ibeMax: number | null = null;
    let truthMin: number | null = null;
    let truthMax: number | null = null;
    let source: MonthDataSource = 'empty';
    let milestoneSummary = 'No workspace history updates logged in this month.';
    let latestVersion: number | null = null;
    let latestActor: WorkspaceRole | null = null;
    let latestTimestamp: string | null = null;
    let earnedFloor: FloorId | undefined = lastKnownFloor;

    if (monthEvents.length > 0) {
      const latest = monthEvents[monthEvents.length - 1];
      ibeScore = latest.ibeScore;
      truthIndex = latest.truthIndex;
      ibeMin = Math.min(...monthEvents.map((e) => e.ibeScore));
      ibeMax = Math.max(...monthEvents.map((e) => e.ibeScore));
      truthMin = Math.min(...monthEvents.map((e) => e.truthIndex));
      truthMax = Math.max(...monthEvents.map((e) => e.truthIndex));
      source = 'recorded';
      milestoneSummary = latest.summary;
      latestVersion = latest.version;
      latestActor = latest.actor;
      latestTimestamp = latest.isoTimestamp;
      if (latest.earnedFloor) earnedFloor = latest.earnedFloor;
    } else if (lastKnownIbe !== null && lastKnownTruth !== null && !isFinalMonth) {
      ibeScore = lastKnownIbe;
      truthIndex = lastKnownTruth;
      source = 'carried';
      milestoneSummary = 'No new history updates logged this month — carrying forward prior score.';
      latestVersion = lastKnownVersion;
      latestActor = lastKnownActor;
    }

    // Sync final month with current live workspace evaluation when viewing all actors
    if (isFinalMonth && liveScore && actorFilter === 'all') {
      const liveIbe = clampScore(liveScore.ibeScore);
      const liveTruth = clampScore(liveScore.truthIndex);
      const matchesRecorded =
        monthEvents.length > 0 && ibeScore === liveIbe && truthIndex === liveTruth;

      ibeScore = liveIbe;
      truthIndex = liveTruth;
      ibeMin = ibeMin !== null ? Math.min(ibeMin, liveIbe) : liveIbe;
      ibeMax = ibeMax !== null ? Math.max(ibeMax, liveIbe) : liveIbe;
      truthMin = truthMin !== null ? Math.min(truthMin, liveTruth) : liveTruth;
      truthMax = truthMax !== null ? Math.max(truthMax, liveTruth) : liveTruth;
      latestVersion = Math.max(latestVersion ?? 0, liveHeartVersion);
      earnedFloor = liveEarnedFloor ?? liveScore.earnedFloor;

      if (!matchesRecorded) {
        source = 'live';
        if (monthEvents.length === 0) {
          milestoneSummary = `Live Brand Heart (v${latestVersion}) · ${liveScore.totalVerifiedFacts} proven of ${liveScore.totalPresentFacts} facts.`;
        }
      }
    }

    // Compute month-over-month deltas relative to previous populated month
    const ibeDeltaMoM =
      ibeScore !== null && lastKnownIbe !== null ? round1(ibeScore - lastKnownIbe) : null;
    const truthDeltaMoM =
      truthIndex !== null && lastKnownTruth !== null ? round1(truthIndex - lastKnownTruth) : null;

    if (ibeScore !== null && truthIndex !== null) {
      lastKnownIbe = ibeScore;
      lastKnownTruth = truthIndex;
      if (latestVersion !== null) lastKnownVersion = latestVersion;
      if (latestActor !== null) lastKnownActor = latestActor;
      if (earnedFloor) lastKnownFloor = earnedFloor;
    }

    result.push({
      monthKey: bucket.monthKey,
      shortLabel: bucket.shortLabel,
      fullLabel: bucket.fullLabel,
      monthStartMs: bucket.monthStartMs,
      ibeScore,
      truthIndex,
      ibeDeltaMoM,
      truthDeltaMoM,
      ibeMin,
      ibeMax,
      truthMin,
      truthMax,
      eventCount: monthEvents.length,
      recheckCount,
      source,
      milestoneSummary,
      latestVersion,
      latestActor,
      latestTimestamp,
      earnedFloor,
      entries,
    });
  });

  return result;
}

/**
 * Computes headline 6-month progression metrics across populated monthly points.
 */
export function computeSixMonthSummary(
  points: MonthlyProgressionPoint[]
): SixMonthProgressionSummary {
  const windowLabel =
    points.length >= 2
      ? `${points[0].shortLabel} – ${points[points.length - 1].fullLabel}`
      : points[0]?.fullLabel ?? 'Last 6 months';

  const populated = points.filter((p) => p.ibeScore !== null && p.truthIndex !== null);
  const recordedMonthCount = points.filter(
    (p) => p.source === 'recorded' || p.source === 'live'
  ).length;
  const totalEvents = points.reduce((sum, p) => sum + p.eventCount, 0);
  const totalHistoryEntries = points.reduce((sum, p) => sum + p.entries.length, 0);

  if (populated.length === 0) {
    return {
      windowLabel,
      recordedMonthCount: 0,
      populatedMonthCount: 0,
      totalEvents,
      totalHistoryEntries,
      startIbeScore: null,
      latestIbeScore: null,
      ibeNetDelta: null,
      peakIbeScore: null,
      startTruthIndex: null,
      latestTruthIndex: null,
      truthNetDelta: null,
      peakTruthIndex: null,
    };
  }

  const first = populated[0];
  const latest = populated[populated.length - 1];
  const ibeValues = populated.map((p) => p.ibeScore as number);
  const truthValues = populated.map((p) => p.truthIndex as number);

  return {
    windowLabel,
    recordedMonthCount,
    populatedMonthCount: populated.length,
    totalEvents,
    totalHistoryEntries,
    startIbeScore: first.ibeScore,
    latestIbeScore: latest.ibeScore,
    ibeNetDelta:
      populated.length >= 2
        ? round1((latest.ibeScore as number) - (first.ibeScore as number))
        : 0,
    peakIbeScore: Math.max(...ibeValues),
    startTruthIndex: first.truthIndex,
    latestTruthIndex: latest.truthIndex,
    truthNetDelta:
      populated.length >= 2
        ? round1((latest.truthIndex as number) - (first.truthIndex as number))
        : 0,
    peakTruthIndex: Math.max(...truthValues),
  };
}

/**
 * Computes the Y-axis domain for the D3 progression chart:
 * - 'full' returns honest [0, 100]
 * - 'focused' frames visible values with clean 5-point steps and >= 20-point span
 */
export function computeHistoryYDomain(
  points: MonthlyProgressionPoint[],
  seriesFilter: HistorySeriesFilter,
  scaleMode: HistoryScaleMode
): [number, number] {
  if (scaleMode === 'full' || points.length === 0) {
    return [0, 100];
  }

  const values: number[] = [];
  for (const pt of points) {
    if ((seriesFilter === 'both' || seriesFilter === 'ibe') && pt.ibeScore !== null) {
      values.push(pt.ibeScore);
      if (pt.ibeMin !== null) values.push(pt.ibeMin);
      if (pt.ibeMax !== null) values.push(pt.ibeMax);
    }
    if ((seriesFilter === 'both' || seriesFilter === 'truth') && pt.truthIndex !== null) {
      values.push(pt.truthIndex);
      if (pt.truthMin !== null) values.push(pt.truthMin);
      if (pt.truthMax !== null) values.push(pt.truthMax);
    }
  }

  if (values.length === 0) return [0, 100];

  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const pad = Math.max(6, Math.round((maxVal - minVal) * 0.18));

  let lower = Math.max(0, Math.floor((minVal - pad) / 5) * 5);
  let upper = Math.min(100, Math.ceil((maxVal + pad) / 5) * 5);

  if (upper - lower < 20) {
    const mid = (lower + upper) / 2;
    lower = Math.max(0, Math.floor((mid - 10) / 5) * 5);
    upper = Math.min(100, lower + 20);
    if (upper - lower < 20) {
      lower = Math.max(0, upper - 20);
    }
  }

  return [lower, upper];
}
