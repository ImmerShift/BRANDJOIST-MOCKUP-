import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Radio,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  buildBrandCiteTrendSeries,
  computeBrandCiteTrendSummary,
  resolveBrandCiteState,
  type BrandCiteTrendPoint,
} from '../domain/brandCiteTrends';
import type { BrandWorkspace, DigitalDateWindow } from '../domain/types';

type TrendChartMode = 'growth_sentiment' | 'sentiment_mix' | 'share_of_voice';

interface BrandCiteTrendCardProps {
  workspace: BrandWorkspace;
  dateWindow: DigitalDateWindow;
  onOpenBrandCite?: () => void;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: BrandCiteTrendPoint }>;
  mode: TrendChartMode;
}

function BrandCiteTrendTooltip({ active, payload, mode }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const pt = payload[0].payload;
  const shiftBadgeColor =
    pt.shiftSignal === 'dip'
      ? 'text-[#FCA5A5]'
      : pt.shiftSignal === 'positive_shift' || pt.shiftSignal === 'surge'
        ? 'text-[#6EE7B7]'
        : 'text-[#FBB03B]';

  return (
    <div className="max-w-[270px] rounded-lg bg-[#17163F] text-white px-3.5 py-3 shadow-xl border border-[#2E2C66] text-xs space-y-2">
      <div className="flex items-center justify-between gap-3 border-b border-[#2E2C66] pb-1.5">
        <span className="font-semibold text-[#FBB03B]">{pt.dateLabel}</span>
        <span className={`text-[11px] font-semibold ${shiftBadgeColor}`}>
          {pt.shiftLabel}
        </span>
      </div>

      {mode === 'growth_sentiment' && (
        <div className="space-y-1 tabular-nums">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#D4D3EB]">Brand Mentions:</span>
            <span className="font-mono font-bold">
              {pt.brandMentions}
              {pt.mentionDelta !== null && pt.mentionDelta !== 0
                ? ` (${pt.mentionDelta > 0 ? '+' : ''}${pt.mentionDelta})`
                : ''}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#D4D3EB]">Rival Mentions:</span>
            <span className="font-mono font-semibold text-[#C7C6DD]">{pt.rivalMentions}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#D4D3EB]">Net Sentiment:</span>
            <span className="font-mono font-bold text-[#6EE7B7]">
              {pt.sentimentScore > 0 ? '+' : ''}
              {pt.sentimentScore}
              {pt.sentimentDelta !== null && pt.sentimentDelta !== 0
                ? ` (${pt.sentimentDelta > 0 ? '+' : ''}${pt.sentimentDelta} pts)`
                : ''}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#D4D3EB]">Share of Voice:</span>
            <span className="font-mono font-semibold">{pt.shareOfVoicePct.toFixed(1)}%</span>
          </div>
        </div>
      )}

      {mode === 'sentiment_mix' && (
        <div className="space-y-1 tabular-nums">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#6EE7B7]">Positive:</span>
            <span className="font-mono font-bold">{pt.positiveCount}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#D4D3EB]">Neutral:</span>
            <span className="font-mono font-semibold">{pt.neutralCount}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#FCA5A5]">Negative:</span>
            <span className="font-mono font-bold">{pt.negativeCount}</span>
          </div>
          <div className="flex items-center justify-between gap-4 pt-1 border-t border-[#2E2C66]">
            <span className="text-[#D4D3EB]">Net Sentiment:</span>
            <span className="font-mono font-bold">
              {pt.sentimentScore > 0 ? '+' : ''}
              {pt.sentimentScore}
            </span>
          </div>
        </div>
      )}

      {mode === 'share_of_voice' && (
        <div className="space-y-1 tabular-nums">
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#D4D3EB]">Share of Voice:</span>
            <span className="font-mono font-bold text-[#FBB03B]">
              {pt.shareOfVoicePct.toFixed(1)}%
              {pt.shareOfVoiceDelta !== null && pt.shareOfVoiceDelta !== 0
                ? ` (${pt.shareOfVoiceDelta > 0 ? '+' : ''}${pt.shareOfVoiceDelta.toFixed(1)} pts)`
                : ''}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#D4D3EB]">Your Brand vs Rivals:</span>
            <span className="font-mono font-semibold">
              {pt.brandMentions} vs {pt.rivalMentions}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[#D4D3EB]">Cumulative Citations:</span>
            <span className="font-mono font-semibold">{pt.cumulativeBrandMentions}</span>
          </div>
        </div>
      )}

      <p className="text-[11px] leading-snug text-[#D4D3EB] border-t border-[#2E2C66] pt-1.5">
        {pt.shiftContext}
      </p>
    </div>
  );
}

export function BrandCiteTrendCard({
  workspace,
  dateWindow,
  onOpenBrandCite,
}: BrandCiteTrendCardProps) {
  const [mode, setMode] = useState<TrendChartMode>('growth_sentiment');
  const [selectedCheckpointId, setSelectedCheckpointId] = useState<string | null>(null);

  const citeState = useMemo(() => resolveBrandCiteState(workspace), [workspace]);
  const series = useMemo(
    () => buildBrandCiteTrendSeries(citeState, dateWindow),
    [citeState, dateWindow]
  );
  const summary = useMemo(
    () => computeBrandCiteTrendSummary(citeState, dateWindow),
    [citeState, dateWindow]
  );

  const activeCheckpoint = useMemo(
    () => series.find((p) => p.id === selectedCheckpointId) ?? null,
    [series, selectedCheckpointId]
  );

  const momentumColor =
    summary.momentumTone === 'positive'
      ? 'text-[#167A4D]'
      : summary.momentumTone === 'warning'
        ? 'text-[#C22F2F]'
        : 'text-[#17163F]';

  return (
    <section
      aria-label="Brand Cite mention growth and sentiment shifts"
      className="bg-white border border-[#D9D9E7] rounded-xl p-5 space-y-5"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[#0071BC]" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-[#17163F]">
              Brand Cite Mention Growth &amp; Sentiment Shifts ({dateWindow.toUpperCase()})
            </h2>
          </div>
          <p className="text-xs text-[#55547A]">
            Chronological public citation velocity, net sentiment trajectory (-100 to +100), and competitive Share of Voice synced from Brand Cite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Brand Cite trend chart mode"
            className="inline-flex rounded-lg border border-[#D9D9E7] bg-[#F5F5FA] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'growth_sentiment'}
              onClick={() => setMode('growth_sentiment')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'growth_sentiment'
                  ? 'bg-[#1B1464] text-white'
                  : 'text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              Growth &amp; Sentiment
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'sentiment_mix'}
              onClick={() => setMode('sentiment_mix')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'sentiment_mix'
                  ? 'bg-[#1B1464] text-white'
                  : 'text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              Sentiment Mix
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'share_of_voice'}
              onClick={() => setMode('share_of_voice')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'share_of_voice'
                  ? 'bg-[#1B1464] text-white'
                  : 'text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              Share of Voice
            </button>
          </div>

          {onOpenBrandCite && (
            <button
              type="button"
              onClick={onOpenBrandCite}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap"
            >
              Open Brand Cite
              <ArrowUpRight className="w-3.5 h-3.5 text-[#0071BC]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {series.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#C7C6DD] p-8 text-center space-y-2">
          <Radio className="w-6 h-6 text-[#55547A] mx-auto" aria-hidden="true" />
          <p className="font-display text-sm font-bold text-[#17163F]">
            No Brand Cite checkpoints logged for {workspace.name} yet
          </p>
          <p className="text-xs text-[#55547A] max-w-md mx-auto">
            {summary.narrativeSummary}
          </p>
          {onOpenBrandCite && (
            <button
              type="button"
              onClick={onOpenBrandCite}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
            >
              Go to Brand Cite
              <ArrowUpRight className="w-3.5 h-3.5 text-[#FBB03B]" aria-hidden="true" />
            </button>
          )}
        </div>
      ) : (
        <>
          {/* 4-Column Chronological Delta Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-lg bg-[#F8F8FC] border border-[#ECECF5] p-3.5 space-y-0.5">
              <p className="text-[11px] font-semibold text-[#55547A]">Mention Growth</p>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-xl font-bold text-[#17163F]">
                  {summary.latestMentions}
                </span>
                {summary.mentionGrowthPct !== null && (
                  <span
                    className={`text-xs font-mono font-semibold ${
                      summary.mentionGrowthCount > 0
                        ? 'text-[#167A4D]'
                        : summary.mentionGrowthCount < 0
                          ? 'text-[#C22F2F]'
                          : 'text-[#55547A]'
                    }`}
                  >
                    {summary.mentionGrowthCount > 0 ? '+' : ''}
                    {summary.mentionGrowthPct.toFixed(0)}%
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#55547A]">
                {summary.baselineMentions} → {summary.latestMentions} ({summary.cumulativeMentions} cumulative)
              </p>
            </div>

            <div className="rounded-lg bg-[#F8F8FC] border border-[#ECECF5] p-3.5 space-y-0.5">
              <p className="text-[11px] font-semibold text-[#55547A]">Sentiment Shift</p>
              <div className="flex items-baseline gap-2">
                <span
                  className={`font-mono text-xl font-bold ${
                    summary.latestSentiment > 0
                      ? 'text-[#167A4D]'
                      : summary.latestSentiment < 0
                        ? 'text-[#C22F2F]'
                        : 'text-[#17163F]'
                  }`}
                >
                  {summary.latestSentiment > 0 ? '+' : ''}
                  {summary.latestSentiment}
                </span>
                <span
                  className={`text-xs font-mono font-semibold ${
                    summary.sentimentShift > 0
                      ? 'text-[#167A4D]'
                      : summary.sentimentShift < 0
                        ? 'text-[#C22F2F]'
                        : 'text-[#55547A]'
                  }`}
                >
                  {summary.sentimentShift > 0 ? '+' : ''}
                  {summary.sentimentShift} pts
                </span>
              </div>
              <p className="text-[11px] text-[#55547A]">
                Range: {summary.lowestSentiment > 0 ? '+' : ''}
                {summary.lowestSentiment} to {summary.peakSentiment > 0 ? '+' : ''}
                {summary.peakSentiment}
              </p>
            </div>

            <div className="rounded-lg bg-[#F8F8FC] border border-[#ECECF5] p-3.5 space-y-0.5">
              <p className="text-[11px] font-semibold text-[#55547A]">Share of Voice</p>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-xl font-bold text-[#1B1464]">
                  {summary.latestShareOfVoicePct.toFixed(1)}%
                </span>
                <span
                  className={`text-xs font-mono font-semibold ${
                    summary.shareOfVoiceShift > 0
                      ? 'text-[#167A4D]'
                      : summary.shareOfVoiceShift < 0
                        ? 'text-[#C22F2F]'
                        : 'text-[#55547A]'
                  }`}
                >
                  {summary.shareOfVoiceShift > 0 ? '+' : ''}
                  {summary.shareOfVoiceShift.toFixed(1)} pts
                </span>
              </div>
              <p className="text-[11px] text-[#55547A]">
                vs tracked competitors
              </p>
            </div>

            <div className="rounded-lg bg-[#F8F8FC] border border-[#ECECF5] p-3.5 space-y-0.5">
              <p className="text-[11px] font-semibold text-[#55547A]">Trajectory Momentum</p>
              <div className="flex items-center gap-1.5">
                {summary.momentumTone === 'warning' ? (
                  <TrendingDown className="w-4 h-4 text-[#C22F2F] shrink-0" aria-hidden="true" />
                ) : (
                  <TrendingUp className="w-4 h-4 text-[#167A4D] shrink-0" aria-hidden="true" />
                )}
                <span className={`font-display text-base font-bold ${momentumColor}`}>
                  {summary.momentumLabel}
                </span>
              </div>
              <p className="text-[11px] text-[#55547A]">
                {summary.pointCount} checkpoint{summary.pointCount === 1 ? '' : 's'} analyzed
              </p>
            </div>
          </div>

          {/* Interactive Recharts Canvas */}
          <div className="space-y-3">
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                {mode === 'growth_sentiment' ? (
                  <ComposedChart
                    data={series}
                    margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECECF5" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: '#55547A' }}
                      axisLine={{ stroke: '#D9D9E7' }}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="left"
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#55547A' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      yAxisId="right"
                      orientation="right"
                      domain={[-100, 100]}
                      tick={{ fontSize: 11, fill: '#167A4D' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      yAxisId="right"
                      y={0}
                      stroke="#D9D9E7"
                      strokeDasharray="4 4"
                    />
                    <Tooltip content={<BrandCiteTrendTooltip mode={mode} />} />
                    <Bar
                      yAxisId="left"
                      dataKey="brandMentions"
                      name="Brand Mentions"
                      fill="#1B1464"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                      isAnimationActive={false}
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="rivalMentions"
                      name="Rival Mentions"
                      fill="#C7C6DD"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                      isAnimationActive={false}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="sentimentScore"
                      name="Net Sentiment"
                      stroke="#167A4D"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: '#167A4D', stroke: '#ffffff', strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: '#1B1464', stroke: '#FBB03B', strokeWidth: 2 }}
                      isAnimationActive={false}
                    />
                  </ComposedChart>
                ) : mode === 'sentiment_mix' ? (
                  <BarChart
                    data={series}
                    margin={{ top: 10, right: 12, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECECF5" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: '#55547A' }}
                      axisLine={{ stroke: '#D9D9E7' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#55547A' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<BrandCiteTrendTooltip mode={mode} />} />
                    <Bar
                      dataKey="positiveCount"
                      stackId="sent"
                      name="Positive"
                      fill="#167A4D"
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="neutralCount"
                      stackId="sent"
                      name="Neutral"
                      fill="#9E9DB8"
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="negativeCount"
                      stackId="sent"
                      name="Negative"
                      fill="#C22F2F"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                      isAnimationActive={false}
                    />
                  </BarChart>
                ) : (
                  <AreaChart
                    data={series}
                    margin={{ top: 10, right: 12, left: -10, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#ECECF5" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 11, fill: '#55547A' }}
                      axisLine={{ stroke: '#D9D9E7' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 11, fill: '#55547A' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      y={50}
                      stroke="#167A4D"
                      strokeDasharray="5 4"
                      label={{
                        value: '50% Majority',
                        position: 'insideTopRight',
                        fill: '#167A4D',
                        fontSize: 10,
                      }}
                    />
                    <Tooltip content={<BrandCiteTrendTooltip mode={mode} />} />
                    <Area
                      type="monotone"
                      dataKey="shareOfVoicePct"
                      name="Share of Voice %"
                      stroke="#1B1464"
                      strokeWidth={2.5}
                      fill="#1B1464"
                      fillOpacity={0.12}
                      dot={{ r: 4, fill: '#1B1464', stroke: '#ffffff', strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: '#FBB03B', stroke: '#1B1464', strokeWidth: 2 }}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                )}
              </ResponsiveContainer>
            </div>

            {/* Clean Single-Row Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#55547A]">
              {mode === 'growth_sentiment' && (
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#1B1464]" />
                    Brand Mentions
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#C7C6DD]" />
                    Rival Mentions
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-3.5 h-0.5 bg-[#167A4D]" />
                    Net Sentiment Score
                  </span>
                </div>
              )}
              {mode === 'sentiment_mix' && (
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#167A4D]" />
                    Positive Citations
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#9E9DB8]" />
                    Neutral Citations
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#C22F2F]" />
                    Negative Citations
                  </span>
                </div>
              )}
              {mode === 'share_of_voice' && (
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-3.5 h-0.5 bg-[#1B1464]" />
                    Brand Share of Voice (%)
                  </span>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-3.5 h-0.5 border-t-2 border-dashed border-[#167A4D]" />
                    50% Majority Benchmark
                  </span>
                </div>
              )}
              <span className="text-[#7A799B] font-normal">
                Hover chart or click any shift checkpoint below to inspect context
              </span>
            </div>
          </div>

          {/* Executive Narrative & Notable Shift Checkpoints */}
          <div className="rounded-xl bg-[#F8F8FC] border border-[#ECECF5] p-4 space-y-3">
            <p className="text-xs text-[#26254A] leading-relaxed">
              <strong className="font-semibold text-[#17163F]">Chronological Readout:</strong>{' '}
              {summary.narrativeSummary}
            </p>

            {summary.notableShifts.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#7A799B]">
                  Key Shifts:
                </span>
                {summary.notableShifts.map((pt) => {
                  const selected = selectedCheckpointId === pt.id;
                  const toneClasses =
                    pt.shiftSignal === 'dip'
                      ? selected
                        ? 'bg-[#C22F2F] text-white border-[#C22F2F]'
                        : 'bg-white text-[#9E1C1C] border-[#F1C6C6] hover:bg-[#FDF2F2]'
                      : selected
                        ? 'bg-[#167A4D] text-white border-[#167A4D]'
                        : 'bg-white text-[#167A4D] border-[#C3E5D2] hover:bg-[#EEF8F2]';
                  return (
                    <button
                      key={pt.id}
                      type="button"
                      onClick={() =>
                        setSelectedCheckpointId((curr) => (curr === pt.id ? null : pt.id))
                      }
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors tabular-nums ${toneClasses}`}
                    >
                      {pt.dateLabel} · {pt.shiftLabel}
                    </button>
                  );
                })}
              </div>
            )}

            {activeCheckpoint && (
              <div className="rounded-lg bg-white border border-[#D9D9E7] px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#17163F]">
                    {activeCheckpoint.dateLabel} — {activeCheckpoint.shiftLabel}
                  </p>
                  <p className="text-[#55547A]">{activeCheckpoint.shiftContext}</p>
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px] text-[#17163F] shrink-0 tabular-nums">
                  <span>{activeCheckpoint.brandMentions} mentions</span>
                  <span>
                    Sentiment {activeCheckpoint.sentimentScore > 0 ? '+' : ''}
                    {activeCheckpoint.sentimentScore}
                  </span>
                  <span>SOV {activeCheckpoint.shareOfVoicePct.toFixed(1)}%</span>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
