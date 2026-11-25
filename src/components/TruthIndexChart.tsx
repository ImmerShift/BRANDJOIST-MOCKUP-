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
import { ArrowRight, FileDown, TrendingDown, TrendingUp } from 'lucide-react';
import {
  buildTruthHistorySeries,
  computeTruthHistorySummary,
  computeTruthYDomain,
  type TruthHistoryFilter,
  type TruthHistoryPoint,
  type TruthScaleMode,
  type TruthSeriesVisibility,
} from '../domain/truthHistory';
import { buildTruthHistoryPdfBytes, buildTruthPdfFilename } from '../domain/truthHistoryPdf';
import type { FloorId, HistoryEntry } from '../domain/types';

interface TruthIndexChartProps {
  brandName: string;
  tagline?: string;
  earnedFloor: FloorId;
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
  const { changeSignal } = pt;

  const signalTone =
    changeSignal.kind === 'significant_gain' || changeSignal.kind === 'steady_gain'
      ? 'text-[#86EFAC]'
      : changeSignal.kind === 'significant_drop' || changeSignal.kind === 'minor_dip'
        ? 'text-[#FCA5A5]'
        : 'text-[#C8C7E2]';

  const compareSuffix = pt.prevVersion !== null ? ` vs v${pt.prevVersion}` : '';

  return (
    <div
      data-testid="truth-chart-tooltip"
      className="w-72 sm:w-80 rounded-xl bg-[#17163F] text-white p-3.5 shadow-xl border border-[#2E2C66] text-xs space-y-2.5"
    >
      {/* Version metadata & score-shift classification */}
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <p className="font-mono text-[11px] font-semibold text-[#D6D5EE] whitespace-nowrap">
            {pt.isoDate} · v{pt.version}
          </p>
          <p className="text-[11px] text-[#A5A4CE]">
            Brand Heart · <span className="capitalize">{pt.actor}</span>
          </p>
        </div>
        <span
          data-testid="truth-tooltip-shift"
          className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${signalTone}`}
        >
          {(changeSignal.kind === 'significant_gain' || changeSignal.kind === 'steady_gain') && (
            <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          {(changeSignal.kind === 'significant_drop' || changeSignal.kind === 'minor_dip') && (
            <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          {changeSignal.label}
        </span>
      </div>

      {/* Numeric Score Comparison Block */}
      <div className="rounded-lg bg-[#222052] px-3 py-2 space-y-1.5 font-mono tabular-nums">
        {showTruth && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-sans font-medium text-[#D6D5EE]">
              <span className="w-2 h-2 rounded-full bg-[#34D399]" aria-hidden="true" />
              Truth Index
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xs font-bold text-[#86EFAC]">
                {pt.truthIndex.toFixed(1)}%
              </span>
              {pt.deltaFromPrev !== null && (
                <span
                  className={`text-[11px] font-semibold ${
                    pt.deltaFromPrev >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {formatSigned(pt.deltaFromPrev, '%')}
                  {compareSuffix}
                </span>
              )}
            </div>
          </div>
        )}
        {showIbe && (
          <div className="flex items-baseline justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-sans font-medium text-[#D6D5EE]">
              <span className="w-2 h-2 rounded-full bg-[#93C5FD]" aria-hidden="true" />
              IBE Score
            </span>
            <div className="flex items-baseline gap-1.5">
              <span className="text-xs font-bold text-[#93C5FD]">
                {pt.ibeScore.toFixed(1)}
              </span>
              {pt.ibeDeltaFromPrev !== null && (
                <span
                  className={`text-[11px] font-semibold ${
                    pt.ibeDeltaFromPrev >= 0 ? 'text-[#93C5FD]' : 'text-[#FCA5A5]'
                  }`}
                >
                  {formatSigned(pt.ibeDeltaFromPrev, ' pts')}
                  {compareSuffix}
                </span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* History Record Summary — Explains Why the Score Moved */}
      <div className="pt-2 border-t border-[#2E2C66] space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-[#A5A4CE]">
          {changeSignal.kind === 'baseline' ? 'Starting snapshot' : 'What changed'}
        </p>
        <p
          data-testid="truth-tooltip-summary"
          className="text-xs text-white leading-relaxed font-normal"
        >
          {pt.summary}
        </p>
      </div>
    </div>
  );
}

interface ChartDotProps {
  cx?: number;
  cy?: number;
  payload?: TruthHistoryPoint;
  color: string;
  radius: number;
  seriesPrefix: 'truth' | 'ibe';
  isSelected: boolean;
  onSelect: (id: string) => void;
}

function renderHistoryDot({
  cx,
  cy,
  payload,
  color,
  radius,
  seriesPrefix,
  isSelected,
  onSelect,
}: ChartDotProps) {
  if (typeof cx !== 'number' || typeof cy !== 'number' || !payload) {
    return <g key={`${seriesPrefix}-empty`} />;
  }
  const showHalo = payload.changeSignal.isSignificant || isSelected;
  return (
    <g
      key={`${seriesPrefix}-${payload.id}`}
      data-testid={`${seriesPrefix}-dot-v${payload.version}`}
      style={{ cursor: 'pointer' }}
      onClick={() => onSelect(payload.id)}
    >
      {showHalo && (
        <circle
          cx={cx}
          cy={cy}
          r={radius + 3.5}
          fill="none"
          stroke={color}
          strokeOpacity={isSelected ? 0.75 : 0.35}
          strokeWidth={isSelected ? 2 : 1.5}
        />
      )}
      <circle
        cx={cx}
        cy={cy}
        r={radius}
        fill={color}
        stroke="#FFFFFF"
        strokeWidth={1.8}
      />
    </g>
  );
}

export function TruthIndexChart({
  brandName,
  tagline,
  earnedFloor,
  history,
  currentTruthIndex,
  currentIbeScore,
  currentHeartVersion,
  onAddProof,
}: TruthIndexChartProps) {
  const [visibility, setVisibility] = useState<TruthSeriesVisibility>('both');
  const [actorFilter, setActorFilter] = useState<TruthHistoryFilter>('all');
  const [scaleMode, setScaleMode] = useState<TruthScaleMode>('full');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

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
  const inspectedPoint = useMemo(() => {
    if (!selectedPointId) return latestPoint;
    return points.find((p) => p.id === selectedPointId) ?? latestPoint;
  }, [points, selectedPointId, latestPoint]);
  const isPinnedOtherPoint =
    inspectedPoint !== null && latestPoint !== null && inspectedPoint.id !== latestPoint.id;
  const hasSignificantShift = useMemo(
    () => points.some((p) => p.changeSignal.isSignificant),
    [points]
  );
  const showTruth = visibility === 'both' || visibility === 'truth';
  const showIbe = visibility === 'both' || visibility === 'ibe';
  const showMajorityGuide = 50 >= yDomain[0] && 50 <= yDomain[1];

  function handleExportPdf() {
    try {
      const pdfBytes = buildTruthHistoryPdfBytes({
        brandName,
        tagline,
        earnedFloor,
        heartVersion: currentHeartVersion,
        currentTruthIndex,
        currentIbeScore,
        points,
        visibility,
        actorFilter,
        scaleMode,
      });
      const filename = buildTruthPdfFilename(brandName, currentHeartVersion);
      const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportStatus(
        `Exported ${filename} (${points.length} ${points.length === 1 ? 'record' : 'records'}).`
      );
      window.setTimeout(() => setExportStatus(null), 4000);
    } catch {
      setExportStatus('Could not generate the Truth Check PDF right now.');
    }
  }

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

          <button
            type="button"
            data-testid="truth-export-pdf-btn"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            Export to PDF
          </button>
        </div>
      </div>

      {exportStatus && (
        <p
          role="status"
          data-testid="truth-export-pdf-status"
          className="text-xs font-semibold text-[#167A4D]"
        >
          {exportStatus}
        </p>
      )}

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
          {hasSignificantShift && (
            <span className="inline-flex items-center gap-1.5">
              <svg width="16" height="16" aria-hidden="true">
                <circle cx="8" cy="8" r="6.5" fill="none" stroke="#167A4D" strokeOpacity="0.4" strokeWidth="1.5" />
                <circle cx="8" cy="8" r="3" fill="#167A4D" />
              </svg>
              Significant shift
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
        <span className="text-[11px] text-[#55547A]">
          Hover any point for change summary
        </span>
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
              onClick={(chartState) => {
                const rawIdx = chartState?.activeTooltipIndex;
                const idx = typeof rawIdx === 'number' ? rawIdx : Number(rawIdx);
                if (Number.isInteger(idx) && idx >= 0 && idx < points.length) {
                  setSelectedPointId(points[idx].id);
                }
              }}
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
                cursor={{ stroke: '#1B1464', strokeWidth: 1.25, strokeDasharray: '3 3', strokeOpacity: 0.45 }}
                wrapperStyle={{ zIndex: 30, pointerEvents: 'none' }}
                allowEscapeViewBox={{ x: false, y: false }}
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
                  dot={(props) =>
                    renderHistoryDot({
                      cx: props.cx,
                      cy: props.cy,
                      payload: props.payload as TruthHistoryPoint | undefined,
                      color: '#1B1464',
                      radius: 4,
                      seriesPrefix: 'ibe',
                      isSelected: inspectedPoint?.id === (props.payload as TruthHistoryPoint | undefined)?.id && isPinnedOtherPoint,
                      onSelect: setSelectedPointId,
                    })
                  }
                  activeDot={{
                    r: 6,
                    fill: '#1B1464',
                    stroke: '#FFFFFF',
                    strokeWidth: 2,
                    style: { cursor: 'pointer' },
                    onClick: (_event, dotData) => {
                      const pt = (dotData as { payload?: TruthHistoryPoint } | undefined)?.payload;
                      if (pt?.id) setSelectedPointId(pt.id);
                    },
                  }}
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
                  dot={(props) =>
                    renderHistoryDot({
                      cx: props.cx,
                      cy: props.cy,
                      payload: props.payload as TruthHistoryPoint | undefined,
                      color: '#167A4D',
                      radius: 4.5,
                      seriesPrefix: 'truth',
                      isSelected: inspectedPoint?.id === (props.payload as TruthHistoryPoint | undefined)?.id && isPinnedOtherPoint,
                      onSelect: setSelectedPointId,
                    })
                  }
                  activeDot={{
                    r: 6.5,
                    fill: '#167A4D',
                    stroke: '#FFFFFF',
                    strokeWidth: 2,
                    style: { cursor: 'pointer' },
                    onClick: (_event, dotData) => {
                      const pt = (dotData as { payload?: TruthHistoryPoint } | undefined)?.payload;
                      if (pt?.id) setSelectedPointId(pt.id);
                    },
                  }}
                  isAnimationActive={false}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Selected / Latest Recorded Milestone Footer Readout */}
      {inspectedPoint && (
        <div
          data-testid="truth-latest-history-readout"
          className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-3.5 border-t border-[#ECECF5] text-xs"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[#17163F]">
              <span className="font-semibold text-[#167A4D]">
                {isPinnedOtherPoint ? 'Selected milestone' : 'Latest milestone'}
              </span>
              <span aria-hidden="true" className="text-[#9392B8]">·</span>
              <span className="font-mono font-semibold">{inspectedPoint.isoDate}</span>
              <span aria-hidden="true" className="text-[#9392B8]">·</span>
              <span className="text-[#55547A]">Brand Heart v{inspectedPoint.version}</span>
              <span aria-hidden="true" className="text-[#9392B8]">·</span>
              <span className="capitalize text-[#55547A]">{inspectedPoint.actor}</span>
              {inspectedPoint.changeSignal.isSignificant && (
                <>
                  <span aria-hidden="true" className="text-[#9392B8]">·</span>
                  <span
                    className={`font-semibold ${
                      inspectedPoint.changeSignal.kind === 'significant_drop'
                        ? 'text-[#C22F2F]'
                        : 'text-[#167A4D]'
                    }`}
                  >
                    {inspectedPoint.changeSignal.label}
                  </span>
                </>
              )}
            </div>
            <p className="text-[#55547A] leading-relaxed">{inspectedPoint.summary}</p>
          </div>
          {isPinnedOtherPoint ? (
            <button
              type="button"
              onClick={() => setSelectedPointId(null)}
              className="text-xs font-semibold text-[#0071BC] hover:underline whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              Show latest
            </button>
          ) : points.length === 1 ? (
            <span className="text-[11px] font-medium text-[#55547A] shrink-0">
              Add another proof update to draw a multi-point trend line.
            </span>
          ) : null}
        </div>
      )}
    </section>
  );
}
