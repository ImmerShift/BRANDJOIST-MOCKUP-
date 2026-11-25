import { createDefaultBrandCiteState } from './brandCite';
import type {
  BrandCiteMention,
  BrandCiteSnapshot,
  BrandCiteState,
  BrandWorkspace,
  DigitalDateWindow,
} from './types';

export type BrandCiteShiftSignal =
  | 'baseline'
  | 'surge'
  | 'positive_shift'
  | 'dip'
  | 'steady';

export interface BrandCiteTrendPoint {
  id: string;
  date: string;
  dateLabel: string;
  brandMentions: number;
  rivalMentions: number;
  totalMentions: number;
  cumulativeBrandMentions: number;
  positiveCount: number;
  neutralCount: number;
  negativeCount: number;
  sentimentScore: number; // -100..100
  shareOfVoicePct: number; // 0..100
  mentionDelta: number | null;
  sentimentDelta: number | null;
  shareOfVoiceDelta: number | null;
  shiftSignal: BrandCiteShiftSignal;
  shiftLabel: string;
  shiftContext: string;
}

export interface BrandCiteTrendSummary {
  window: DigitalDateWindow;
  pointCount: number;
  totalSnapshotsAvailable: number;
  latestMentions: number;
  baselineMentions: number;
  mentionGrowthCount: number;
  mentionGrowthPct: number | null;
  cumulativeMentions: number;
  latestSentiment: number;
  baselineSentiment: number;
  sentimentShift: number;
  peakSentiment: number;
  lowestSentiment: number;
  latestShareOfVoicePct: number;
  shareOfVoiceShift: number;
  momentumLabel:
    | 'Accelerating'
    | 'Improving'
    | 'Watch Sentiment'
    | 'Steady'
    | 'Awaiting Data';
  momentumTone: 'positive' | 'warning' | 'neutral';
  narrativeSummary: string;
  notableShifts: BrandCiteTrendPoint[];
}

const WINDOW_DAYS: Record<DigitalDateWindow, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

function parseIsoDayMs(dateStr: string): number {
  const normalized = dateStr.length === 10 ? `${dateStr}T00:00:00Z` : dateStr;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : NaN;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function classifyShift(
  index: number,
  mentionDelta: number | null,
  sentimentDelta: number | null
): { signal: BrandCiteShiftSignal; label: string } {
  if (index === 0 || mentionDelta === null || sentimentDelta === null) {
    return { signal: 'baseline', label: 'Baseline' };
  }
  if (sentimentDelta <= -15) {
    return { signal: 'dip', label: `Sentiment dip (${sentimentDelta} pts)` };
  }
  if (sentimentDelta >= 15) {
    return {
      signal: 'positive_shift',
      label: `Sentiment lift (+${sentimentDelta} pts)`,
    };
  }
  if (mentionDelta >= 2) {
    return { signal: 'surge', label: `Mention surge (+${mentionDelta})` };
  }
  return { signal: 'steady', label: 'Steady progression' };
}

function buildShiftContext(
  snap: BrandCiteSnapshot,
  prev: BrandCiteSnapshot | null,
  mentions: BrandCiteMention[],
  signal: BrandCiteShiftSignal
): string {
  const snapMs = parseIsoDayMs(snap.date);
  const prevMs = prev ? parseIsoDayMs(prev.date) : snapMs - 7 * 86_400_000;

  const matchingMentions = mentions.filter((m) => {
    if (m.entityKind !== 'brand') return false;
    const mMs = parseIsoDayMs(m.discoveredAt.slice(0, 10));
    if (!Number.isFinite(mMs) || !Number.isFinite(snapMs)) return false;
    return mMs <= snapMs && mMs > prevMs;
  });

  if (matchingMentions.length > 0) {
    if (signal === 'dip') {
      const neg = matchingMentions.find((m) => m.sentiment === 'negative');
      if (neg) {
        return `Driven by negative citation: "${neg.title.slice(0, 72)}" (${neg.domain}).`;
      }
    }
    const lead = matchingMentions[0];
    if (matchingMentions.length === 1) {
      return `Notable citation: "${lead.title.slice(0, 72)}" (${lead.domain}).`;
    }
    return `${matchingMentions.length} citations logged, led by "${lead.title.slice(0, 58)}".`;
  }

  if (!prev) {
    return `Baseline checkpoint: ${snap.brandMentions} brand citations (${snap.positiveCount} pos, ${snap.negativeCount} neg).`;
  }
  if (signal === 'dip') {
    return `Net sentiment eased to ${snap.sentimentScore > 0 ? '+' : ''}${snap.sentimentScore} with ${snap.negativeCount} negative citation${snap.negativeCount === 1 ? '' : 's'} tracked.`;
  }
  if (signal === 'positive_shift') {
    return `Positive mentions rose to ${snap.positiveCount}, lifting net sentiment to ${snap.sentimentScore > 0 ? '+' : ''}${snap.sentimentScore}.`;
  }
  if (signal === 'surge') {
    return `Brand mentions expanded from ${prev.brandMentions} to ${snap.brandMentions} vs ${snap.rivalMentions} rival citations.`;
  }
  return `${snap.brandMentions} brand citations tracked (${snap.positiveCount} pos · ${snap.neutralCount} neu · ${snap.negativeCount} neg).`;
}

export function resolveBrandCiteState(
  workspace: Pick<BrandWorkspace, 'name' | 'brandType' | 'isSample' | 'rivals' | 'brandCite'>
): BrandCiteState {
  return workspace.brandCite ?? createDefaultBrandCiteState(workspace);
}

export function buildBrandCiteTrendSeries(
  state: BrandCiteState,
  window: DigitalDateWindow = '30d'
): BrandCiteTrendPoint[] {
  const validSnapshots = (state.snapshots ?? [])
    .filter((s) => Number.isFinite(parseIsoDayMs(s.date)))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (validSnapshots.length === 0) return [];

  const latestMs = parseIsoDayMs(validSnapshots[validSnapshots.length - 1].date);
  const cutoffMs = latestMs - WINDOW_DAYS[window] * 86_400_000;

  let filtered = validSnapshots.filter((s) => parseIsoDayMs(s.date) >= cutoffMs);
  // Ensure at least 2 points when available so a chronological delta is visible even on tight 7d windows
  if (filtered.length < 2 && validSnapshots.length >= 2) {
    filtered = validSnapshots.slice(-2);
  }

  let runningCumulative = 0;
  const points: BrandCiteTrendPoint[] = [];

  for (let i = 0; i < filtered.length; i++) {
    const snap = filtered[i];
    const prev = i > 0 ? filtered[i - 1] : null;
    const brandMentions = Math.max(0, Math.round(snap.brandMentions));
    const rivalMentions = Math.max(0, Math.round(snap.rivalMentions));
    const totalMentions = brandMentions + rivalMentions;
    const shareOfVoicePct =
      totalMentions > 0 ? round1((brandMentions / totalMentions) * 100) : 0;
    const sentimentScore = Math.max(-100, Math.min(100, Math.round(snap.sentimentScore)));

    runningCumulative += brandMentions;

    const prevPoint = i > 0 ? points[i - 1] : null;
    const mentionDelta = prevPoint ? brandMentions - prevPoint.brandMentions : null;
    const sentimentDelta = prevPoint ? sentimentScore - prevPoint.sentimentScore : null;
    const shareOfVoiceDelta = prevPoint
      ? round1(shareOfVoicePct - prevPoint.shareOfVoicePct)
      : null;

    const { signal, label } = classifyShift(i, mentionDelta, sentimentDelta);
    const shiftContext = buildShiftContext(snap, prev, state.mentions ?? [], signal);

    points.push({
      id: snap.id,
      date: snap.date,
      dateLabel: snap.dateLabel || snap.date.slice(5),
      brandMentions,
      rivalMentions,
      totalMentions,
      cumulativeBrandMentions: runningCumulative,
      positiveCount: Math.max(0, Math.round(snap.positiveCount)),
      neutralCount: Math.max(0, Math.round(snap.neutralCount)),
      negativeCount: Math.max(0, Math.round(snap.negativeCount)),
      sentimentScore,
      shareOfVoicePct,
      mentionDelta,
      sentimentDelta,
      shareOfVoiceDelta,
      shiftSignal: signal,
      shiftLabel: label,
      shiftContext,
    });
  }

  return points;
}

export function computeBrandCiteTrendSummary(
  state: BrandCiteState,
  window: DigitalDateWindow = '30d'
): BrandCiteTrendSummary {
  const totalSnapshotsAvailable = (state.snapshots ?? []).length;
  const series = buildBrandCiteTrendSeries(state, window);

  if (series.length === 0) {
    return {
      window,
      pointCount: 0,
      totalSnapshotsAvailable,
      latestMentions: 0,
      baselineMentions: 0,
      mentionGrowthCount: 0,
      mentionGrowthPct: null,
      cumulativeMentions: 0,
      latestSentiment: 0,
      baselineSentiment: 0,
      sentimentShift: 0,
      peakSentiment: 0,
      lowestSentiment: 0,
      latestShareOfVoicePct: 0,
      shareOfVoiceShift: 0,
      momentumLabel: 'Awaiting Data',
      momentumTone: 'neutral',
      narrativeSummary:
        'Run a Live Citation Sweep or log citations in Brand Cite to plot chronological mention growth and sentiment shifts.',
      notableShifts: [],
    };
  }

  const first = series[0];
  const last = series[series.length - 1];
  const mentionGrowthCount = last.brandMentions - first.brandMentions;
  const mentionGrowthPct =
    first.brandMentions > 0
      ? round1((mentionGrowthCount / first.brandMentions) * 100)
      : last.brandMentions > 0
        ? 100
        : 0;

  const sentimentShift = last.sentimentScore - first.sentimentScore;
  const shareOfVoiceShift = round1(last.shareOfVoicePct - first.shareOfVoicePct);
  const peakSentiment = Math.max(...series.map((p) => p.sentimentScore));
  const lowestSentiment = Math.min(...series.map((p) => p.sentimentScore));

  let momentumLabel: BrandCiteTrendSummary['momentumLabel'] = 'Steady';
  let momentumTone: BrandCiteTrendSummary['momentumTone'] = 'neutral';

  if (sentimentShift <= -15 || last.sentimentScore < 0) {
    momentumLabel = 'Watch Sentiment';
    momentumTone = 'warning';
  } else if (mentionGrowthCount > 0 && sentimentShift >= 0) {
    momentumLabel = 'Accelerating';
    momentumTone = 'positive';
  } else if (mentionGrowthCount > 0 || sentimentShift >= 10) {
    momentumLabel = 'Improving';
    momentumTone = 'positive';
  }

  const growthPhrase =
    mentionGrowthPct !== null && mentionGrowthCount !== 0
      ? `${mentionGrowthCount > 0 ? 'grew' : 'eased'} ${mentionGrowthCount > 0 ? '+' : ''}${mentionGrowthPct.toFixed(0)}% (${first.brandMentions} to ${last.brandMentions})`
      : `held steady at ${last.brandMentions}`;

  const sentimentPhrase =
    sentimentShift === 0
      ? `Net Sentiment held steady at ${last.sentimentScore > 0 ? '+' : ''}${last.sentimentScore}`
      : `Net Sentiment shifted ${sentimentShift > 0 ? '+' : ''}${sentimentShift} pts to ${last.sentimentScore > 0 ? '+' : ''}${last.sentimentScore}`;

  const sovPhrase =
    shareOfVoiceShift === 0
      ? `Share of Voice remained ${last.shareOfVoicePct.toFixed(1)}%`
      : `Share of Voice moved ${shareOfVoiceShift > 0 ? '+' : ''}${shareOfVoiceShift.toFixed(1)} pts to ${last.shareOfVoicePct.toFixed(1)}%`;

  const narrativeSummary = `Across ${series.length} checkpoint${series.length === 1 ? '' : 's'} (${first.dateLabel}–${last.dateLabel}), brand citations ${growthPhrase}, ${sentimentPhrase}, and ${sovPhrase}.`;

  const notableShifts = series.filter(
    (p) => p.shiftSignal === 'dip' || p.shiftSignal === 'positive_shift' || p.shiftSignal === 'surge'
  );

  return {
    window,
    pointCount: series.length,
    totalSnapshotsAvailable,
    latestMentions: last.brandMentions,
    baselineMentions: first.brandMentions,
    mentionGrowthCount,
    mentionGrowthPct,
    cumulativeMentions: last.cumulativeBrandMentions,
    latestSentiment: last.sentimentScore,
    baselineSentiment: first.sentimentScore,
    sentimentShift,
    peakSentiment,
    lowestSentiment,
    latestShareOfVoicePct: last.shareOfVoicePct,
    shareOfVoiceShift,
    momentumLabel,
    momentumTone,
    narrativeSummary,
    notableShifts,
  };
}
