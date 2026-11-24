import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, TrendingDown, TrendingUp } from 'lucide-react';
import {
  buildTruthHistorySeries,
  computeTruthHistorySummary,
  computeTruthYDomain,
  type TruthHistoryFilter,
  type TruthHistoryPoint,
  type TruthScaleMode,
  type TruthSeriesVisibility,
} from '../domain/truthHistory';
import type { HistoryEntry } from '../domain/types';

interface TruthIndexChartProps {
  history: HistoryEntry[];
  currentTruthIndex: number;
  currentIbeScore: number;
  currentHeartVersion: number;
  onAddProof?: () => void;
}

function formatSigned(value: number, suffix = ''): string {
  if (value > 0) return `+${value.toFixed(1)}${suffix}`;
  if (value < 0) return `${value.toFixed(1)}${suffix}`;
  return `0.0${suffix}`;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: TruthHistoryPoint }>;
  visibility: TruthSeriesVisibility;
}

function TruthChartTooltip({ active, payload, visibility }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  const showTruth = visibility === 'both' || visibility === 'truth';
  const showIbe = visibility === 'both' || visibility === 'ibe';

  return (
    <div className="max-w-xs rounded-lg bg-[#17163F] text-white px-3.5 py-2.5 shadow-lg border border-[#2D2B66] text-xs space-y-1.5">
      <div className="flex items-center justify-between gap-3 text-[#C8C7E2] font-mono text-[11px]">
        <span>
          {pt.isoDate} · v{pt.version}
        </span>
        <span className="capitalize">{pt.actor}</span>
      </div>
      <div className="space-y-0.5 font-mono tabular-nums">
        {showTruth && (
          <div className="flex items-baseline gap-2">
            <span className="text-xs font-bold text-[#86EFAC]">
              Truth Index {pt.truthIndex.toFixed(1)}%
            </span>
            {pt.deltaFromPrev !== null && (
              <span
                className={`text-[11px] font-semibold ${
                  pt.deltaFromPrev >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                }`}
              >
                ({formatSigned(pt.deltaFromPrev, '%')})
              </span>
            )}
          </div>
        )}
        {showIbe && (
          <div className="flex items-baseline gap-2">
            <span className="text-xs font-bold text-[#93C5FD]">
              IBE Score {pt.ibeScore.toFixed(1)}
            </span>
            {pt.ibeDeltaFromPrev !== null && (
              <span
                className={`text-[11px] font-semibold ${
                  pt.ibeDeltaFromPrev >= 0 ? 'text-[#93C5FD]' : 'text-[#FCA5A5]'
                }`}
              >
                ({formatSigned(pt.ibeDeltaFromPrev, ' pts')})
              </span>
            )}
          </div>
        )}
      </div>
      <p className="text-[11px] text-[#E4E4F2] leading-snug">{pt.summary}</p>
    </div>
  );
}

export function TruthIndexChart({
  history,
  currentTruthIndex,
  currentIbeScore,
  currentHeartVersion,
  onAddProof,
}: TruthIndexChartProps) {
  const [visibility, setVisibility] = useState<TruthSeriesVisibility>('both');
  const [actorFilter, setActorFilter] = useState<TruthHistoryFilter>('all');
  const [scaleMode, setScaleMode] = useState<TruthScaleMode>('full');

  const points = useMemo(
    () => buildTruthHistorySeries(history, actorFilter),
    [history, actorFilter]
  );

  const summary = useMemo(() => computeTruthHistorySummary(points), [points]);
  const yDomain = useMemo(
    () => computeTruthYDomain(points, scaleMode, visibility),
    [points, scaleMode, visibility]
  );

  const latestPoint = points.length > 0 ? points[points.length - 1] : null;
  const showTruth = visibility === 'both' || visibility === 'truth';
  const showIbe = visibility === 'both' || visibility === 'ibe';
  const showMajorityGuide = 50 >= yDomain[0] && 50 <= yDomain[1];

  return (
    <section
      aria-labelledby="truth-index-evolution-heading"
      data-testid="truth-index-evolution-chart"
      className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-5 min-w-0"
    >
      {/* Header & Interactive Controls */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0071BC]">
            Historical Evolution · Truth Index &amp; IBE Score
          </p>
          <h2
            id="truth-index-evolution-heading"
            className="font-display text-xl font-bold text-[#17163F]"
          >
            Truth Index and IBE Score progress over time
          </h2>
          <p className="text-xs text-[#55547A] max-w-2xl leading-relaxed">
            Plots every saved Brand Heart history record so you can see your verified Truth Index and deterministic IBE Score climb together.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Visible metric series"
            className="inline-flex items-center gap-0.5 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg"
          >
            {(
              [
                ['both', 'Both'],
                ['truth', 'Truth Index'],
                ['ibe', 'IBE Score'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={visibility === key}
                onClick={() => setVisibility(key)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  visibility === key
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Filter history by contributor"
            className="inline-flex items-center gap-0.5 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg"
          >
            {(
              [
                ['all', 'All'],
                ['owner', 'Owner'],
                ['helper', 'Helper'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={actorFilter === key}
                onClick={() => setActorFilter(key)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  actorFilter === key
                    ? 'bg-white text-[#17163F] shadow-xs'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            role="group"
            aria-label="Vertical axis scale"
            className="inline-flex items-center gap-0.5 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg"
          >
            {(
              [
                ['full', '0–100'],
                ['zoom', 'Zoom'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={scaleMode === key}
                onClick={() => setScaleMode(key)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scaleMode === key
                    ? 'bg-white text-[#17163F] shadow-xs'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Hairline-Separated KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-[#ECECF5] tabular-nums">
        <div className="space-y-0.5">
          <p className="text-xs text-[#55547A]">Truth Index movement</p>
          <p className="font-mono text-base font-bold text-[#167A4D]">
            {points.length > 0
              ? `${summary.startTruthIndex.toFixed(1)}% → ${summary.currentTruthIndex.toFixed(1)}%`
              : `${currentTruthIndex.toFixed(1)}%`}
          </p>
          <p
            className={`text-xs font-semibold inline-flex items-center gap-1 ${
              summary.netDelta >= 0 ? 'text-[#167A4D]' : 'text-[#C22F2F]'
            }`}
          >
            {summary.netDelta >= 0 ? (
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {points.length > 1 ? `${formatSigned(summary.netDelta, '%')} verified` : 'Baseline recorded'}
          </p>
        </div>

        <div className="space-y-0.5">
          <p className="text-xs text-[#55547A]">IBE Score movement</p>
          <p className="font-mono text-base font-bold text-[#1B1464]">
            {points.length > 0
              ? `${summary.startIbeScore.toFixed(1)} → ${summary.currentIbeScore.toFixed(1)}`
              : currentIbeScore.toFixed(1)}
          </p>
          <p
            className={`text-xs font-semibold inline-flex items-center gap-1 ${
              summary.netIbeDelta >= 0 ? 'text-[#167A4D]' : 'text-[#C22F2F]'
            }`}
          >
            {summary.netIbeDelta >= 0 ? (
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {points.length > 1 ? `${formatSigned(summary.netIbeDelta, ' pts')} net` : 'Baseline recorded'}
          </p>
        </div>

        <div className="space-y-0.5">
          <p className="text-xs text-[#55547A]">Recorded peaks</p>
          <p className="font-mono text-base font-bold text-[#17163F]">
            {points.length > 0
              ? `${summary.peakTruthIndex.toFixed(1)}% · ${summary.peakIbeScore.toFixed(1)}`
              : '—'}
          </p>
          <p className="text-xs text-[#55547A]">
            Truth Index · IBE Score · v{currentHeartVersion}
          </p>
        </div>

        <div className="space-y-0.5">
          <p className="text-xs text-[#55547A]">History records</p>
          <p
            data-testid="truth-history-count"
            className="font-mono text-base font-bold text-[#17163F]"
          >
            {summary.count} {summary.count === 1 ? 'record' : 'records'}
          </p>
          <p className="text-xs text-[#55547A]">
            {summary.spanDays > 0 ? `${summary.spanDays}d timeline span` : 'Same-day log'}
          </p>
        </div>
      </div>

      {/* Chart Legend (Distinct Color + Line Style for Accessibility) */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#55547A]">
        <div className="flex flex-wrap items-center gap-5">
          {showTruth && (
            <span className="inline-flex items-center gap-2 font-semibold text-[#17163F]">
              <svg width="24" height="12" aria-hidden="true">
                <line x1="0" y1="6" x2="24" y2="6" stroke="#167A4D" strokeWidth="2.5" />
                <circle cx="12" cy="6" r="3.5" fill="#167A4D" stroke="#FFFFFF" strokeWidth="1.5" />
              </svg>
              Truth Index (0–100%)
            </span>
          )}
          {showIbe && (
            <span className="inline-flex items-center gap-2 font-semibold text-[#17163F]">
              <svg width="24" height="12" aria-hidden="true">
                <line
                  x1="0"
                  y1="6"
                  x2="24"
                  y2="6"
                  stroke="#1B1464"
                  strokeWidth="2.2"
                  strokeDasharray="6 4"
                />
                <circle cx="12" cy="6" r="3.2" fill="#1B1464" stroke="#FFFFFF" strokeWidth="1.4" />
              </svg>
              IBE Score (0–100)
            </span>
          )}
          <span className="inline-flex items-center gap-2">
            <svg width="20" height="12" aria-hidden="true">
              <line
                x1="0"
                y1="6"
                x2="20"
                y2="6"
                stroke="#9C9BBC"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />
            </svg>
            50-point guide
          </span>
        </div>
        <span className="text-[11px] text-[#55547A]">Hover any point for version notes</span>
      </div>

      {/* Recharts Dual-Line Chart or Empty State */}
      {points.length === 0 ? (
        <div className="py-10 px-6 border border-dashed border-[#C7C6DD] rounded-xl text-center space-y-3">
          <p className="font-display text-base font-bold text-[#17163F]">
            {actorFilter === 'all'
              ? 'No Brand Heart history records yet'
              : `No history records logged by ${actorFilter} yet`}
          </p>
          <p className="text-xs text-[#55547A] max-w-md mx-auto leading-relaxed">
            {actorFilter === 'all'
              ? 'Save a mission answer or attach proof to start plotting how your Truth Index and IBE Score grow over time.'
              : 'Switch back to All records to see the full brand timeline, or log a new proof update.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {actorFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setActorFilter('all')}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA]"
              >
                Show all history
              </button>
            )}
            {onAddProof && (
              <button
                type="button"
                onClick={onAddProof}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
              >
                Add proof in Missions
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div
          data-testid="truth-recharts-wrapper"
          className="w-full h-[270px] min-w-0"
          role="img"
          aria-label={`Line chart showing Truth Index (${summary.startTruthIndex.toFixed(1)}% to ${summary.currentTruthIndex.toFixed(1)}%) and IBE Score (${summary.startIbeScore.toFixed(1)} to ${summary.currentIbeScore.toFixed(1)}) across ${points.length} Brand Heart history records`}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={points}
              margin={{ top: 12, right: 20, left: 0, bottom: 8 }}
            >
              <CartesianGrid stroke="#ECECF5" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="dateLabel"
                stroke="#D9D9E7"
                tick={{ fill: '#55547A', fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                tickLine={{ stroke: '#D9D9E7' }}
                tickMargin={8}
                minTickGap={24}
              />
              <YAxis
                domain={yDomain}
                axisLine={false}
                tickLine={false}
                width={42}
                tick={{ fill: '#55547A', fontSize: 11, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
                tickFormatter={(val: number) => (visibility === 'truth' ? `${val}%` : `${val}`)}
              />
              <Tooltip
                content={<TruthChartTooltip visibility={visibility} />}
                cursor={{ stroke: '#9392B8', strokeWidth: 1, strokeDasharray: '3 3' }}
              />
              {showMajorityGuide && (
                <ReferenceLine
                  y={50}
                  stroke="#B3B2CE"
                  strokeDasharray="4 4"
                  label={{
                    value: '50',
                    position: 'insideTopRight',
                    fill: '#55547A',
                    fontSize: 10,
                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  }}
                />
              )}
              {showIbe && (
                <Line
                  type="monotone"
                  dataKey="ibeScore"
                  name="IBE Score"
                  stroke="#1B1464"
                  strokeWidth={2.25}
                  strokeDasharray="6 4"
                  dot={{ r: 4, fill: '#1B1464', stroke: '#FFFFFF', strokeWidth: 1.8 }}
                  activeDot={{ r: 6, fill: '#1B1464', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              )}
              {showTruth && (
                <Line
                  type="monotone"
                  dataKey="truthIndex"
                  name="Truth Index"
                  stroke="#167A4D"
                  strokeWidth={2.5}
                  dot={{ r: 4.5, fill: '#167A4D', stroke: '#FFFFFF', strokeWidth: 2 }}
                  activeDot={{ r: 6.5, fill: '#167A4D', stroke: '#FFFFFF', strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Latest Recorded Milestone Footer Readout */}
      {latestPoint && (
        <div
          data-testid="truth-latest-history-readout"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-3.5 border-t border-[#ECECF5] text-xs"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[#17163F]">
              <span className="font-semibold text-[#167A4D]">Latest milestone</span>
              <span aria-hidden="true" className="text-[#9392B8]">·</span>
              <span className="font-mono font-semibold">{latestPoint.isoDate}</span>
              <span aria-hidden="true" className="text-[#9392B8]">·</span>
              <span className="text-[#55547A]">Brand Heart v{latestPoint.version}</span>
              <span aria-hidden="true" className="text-[#9392B8]">·</span>
              <span className="capitalize text-[#55547A]">{latestPoint.actor}</span>
            </div>
            <p className="text-[#55547A] leading-relaxed">{latestPoint.summary}</p>
          </div>
          {points.length === 1 && (
            <span className="text-[11px] font-medium text-[#55547A] shrink-0">
              Add another proof update to draw a multi-point trend line.
            </span>
          )}
        </div>
      )}
    </section>
  );
}
