import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  area as d3Area,
  axisBottom,
  axisLeft,
  bisector,
  curveMonotoneX,
  line as d3Line,
  scaleLinear,
  scaleTime,
  select,
  timeFormat,
} from 'd3';
import { ArrowRight, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import {
  buildRecheckTrendSeries,
  computeTrendSummary,
  computeTrendYDomain,
  FLOOR_THRESHOLD_GUIDES,
  type RecheckTrendPoint,
  type TrendSeriesVisibility,
} from '../domain/recheckTrend';
import type {
  BrandScoreSummary,
  FloorId,
  HistoryEntry,
  RecheckSnapshot,
} from '../domain/types';

interface RecheckTrendChartProps {
  snapshots: RecheckSnapshot[];
  history: HistoryEntry[];
  liveScore: BrandScoreSummary;
  liveHeartVersion: number;
  liveEarnedFloor: FloorId;
  selectedSnapshotIndex: number;
  onSelectSnapshotForDiff: (snapshotIndex: number) => void;
  onRunRecheck?: () => void;
}

const CHART_HEIGHT = 290;
const MARGIN = { top: 20, right: 92, bottom: 34, left: 46 };

function formatSigned(value: number, suffix = ''): string {
  if (value > 0) return `+${value.toFixed(1)}${suffix}`;
  if (value < 0) return `${value.toFixed(1)}${suffix}`;
  return `0.0${suffix}`;
}

function getKindLabel(kind: RecheckTrendPoint['kind']): string {
  if (kind === 'recheck') return 'Formal Re-Check';
  if (kind === 'live') return 'Live Brand Heart';
  return 'Brand Heart milestone';
}

export function RecheckTrendChart({
  snapshots,
  history,
  liveScore,
  liveHeartVersion,
  liveEarnedFloor,
  selectedSnapshotIndex,
  onSelectSnapshotForDiff,
  onRunRecheck,
}: RecheckTrendChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const xAxisRef = useRef<SVGGElement | null>(null);
  const yAxisRef = useRef<SVGGElement | null>(null);

  const [containerWidth, setContainerWidth] = useState(820);
  const [visibility, setVisibility] = useState<TrendSeriesVisibility>('both');
  const [scope, setScope] = useState<'all' | 'rechecks'>('all');
  const [scaleMode, setScaleMode] = useState<'full' | 'zoom'>('full');
  const [activePointId, setActivePointId] = useState<string | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(320, Math.floor(el.getBoundingClientRect().width));
      setContainerWidth(next);
    };

    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const points = useMemo(
    () =>
      buildRecheckTrendSeries({
        snapshots,
        history,
        liveScore,
        liveHeartVersion,
        liveEarnedFloor,
        includeHistoryMilestones: scope === 'all',
        includeLivePoint: scope === 'all',
      }),
    [snapshots, history, liveScore, liveHeartVersion, liveEarnedFloor, scope]
  );

  const summary = useMemo(() => computeTrendSummary(points), [points]);
  const yDomain = useMemo(
    () => computeTrendYDomain(points, visibility, scaleMode),
    [points, visibility, scaleMode]
  );

  const activePoint = useMemo(() => {
    if (points.length === 0) return null;
    if (activePointId) {
      const matched = points.find((p) => p.id === activePointId);
      if (matched) return matched;
    }
    return points[points.length - 1];
  }, [points, activePointId]);

  const innerWidth = Math.max(200, containerWidth - MARGIN.left - MARGIN.right);
  const innerHeight = CHART_HEIGHT - MARGIN.top - MARGIN.bottom;

  const { xScale, yScale, ibePath, ibeAreaPath, truthPath, truthAreaPath, yTicks } = useMemo(() => {
    const y = scaleLinear().domain(yDomain).range([innerHeight, 0]);

    let minTime = Date.now() - 30 * 24 * 60 * 60 * 1000;
    let maxTime = Date.now();

    if (points.length === 1) {
      minTime = points[0].timestampMs - 7 * 24 * 60 * 60 * 1000;
      maxTime = points[0].timestampMs + 7 * 24 * 60 * 60 * 1000;
    } else if (points.length > 1) {
      const firstMs = points[0].timestampMs;
      const lastMs = points[points.length - 1].timestampMs;
      const span = Math.max(lastMs - firstMs, 24 * 60 * 60 * 1000);
      const pad = Math.round(span * 0.04);
      minTime = firstMs - pad;
      maxTime = lastMs + pad;
    }

    const x = scaleTime()
      .domain([new Date(minTime), new Date(maxTime)])
      .range([0, innerWidth]);

    const ibeLineGen = d3Line<RecheckTrendPoint>()
      .x((d) => x(new Date(d.timestampMs)))
      .y((d) => y(d.ibeScore))
      .curve(curveMonotoneX);

    const ibeAreaGen = d3Area<RecheckTrendPoint>()
      .x((d) => x(new Date(d.timestampMs)))
      .y0(innerHeight)
      .y1((d) => y(d.ibeScore))
      .curve(curveMonotoneX);

    const truthLineGen = d3Line<RecheckTrendPoint>()
      .x((d) => x(new Date(d.timestampMs)))
      .y((d) => y(d.truthIndex))
      .curve(curveMonotoneX);

    const truthAreaGen = d3Area<RecheckTrendPoint>()
      .x((d) => x(new Date(d.timestampMs)))
      .y0(innerHeight)
      .y1((d) => y(d.truthIndex))
      .curve(curveMonotoneX);

    return {
      xScale: x,
      yScale: y,
      ibePath: points.length >= 2 ? ibeLineGen(points) ?? '' : '',
      ibeAreaPath: points.length >= 2 ? ibeAreaGen(points) ?? '' : '',
      truthPath: points.length >= 2 ? truthLineGen(points) ?? '' : '',
      truthAreaPath: points.length >= 2 ? truthAreaGen(points) ?? '' : '',
      yTicks: y.ticks(5),
    };
  }, [points, innerWidth, innerHeight, yDomain]);

  // Render D3 axes cleanly into dedicated SVG groups
  useEffect(() => {
    if (points.length === 0) return;

    if (xAxisRef.current) {
      const tickCount = Math.min(6, Math.max(2, Math.floor(innerWidth / 120)));
      const xAxis = axisBottom<Date>(xScale)
        .ticks(tickCount)
        .tickSizeOuter(0)
        .tickPadding(10)
        .tickFormat((d) => timeFormat('%b %d')(d));

      const g = select(xAxisRef.current);
      g.call(xAxis);
      g.selectAll('.domain').attr('stroke', '#D9D9E7');
      g.selectAll('.tick line').attr('stroke', '#D9D9E7');
      g.selectAll('.tick text')
        .attr('fill', '#55547A')
        .style('font-size', '11px')
        .style('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
    }

    if (yAxisRef.current) {
      const yAxis = axisLeft<number>(yScale)
        .ticks(5)
        .tickSize(0)
        .tickPadding(10)
        .tickFormat((v) => `${v}`);

      const g = select(yAxisRef.current);
      g.call(yAxis);
      g.selectAll('.domain').remove();
      g.selectAll('.tick text')
        .attr('fill', '#55547A')
        .style('font-size', '11px')
        .style('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
    }
  }, [xScale, yScale, innerWidth, points.length]);

  const timeBisector = useMemo(
    () => bisector<RecheckTrendPoint, number>((d) => d.timestampMs).center,
    []
  );

  function handleOverlayPointerMove(e: React.MouseEvent<SVGRectElement>) {
    if (points.length === 0) return;
    setIsInspecting(true);
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, Math.min(innerWidth, e.clientX - rect.left));
    const hoveredMs = xScale.invert(relX).getTime();
    const nearestIdx = timeBisector(points, hoveredMs);
    const nearest = points[Math.max(0, Math.min(points.length - 1, nearestIdx))];
    if (nearest) {
      setActivePointId(nearest.id);
    }
  }

  function handlePointActivate(pt: RecheckTrendPoint) {
    setActivePointId(pt.id);
    if (
      pt.kind === 'recheck' &&
      typeof pt.recheckSnapshotIndex === 'number' &&
      pt.recheckSnapshotIndex < snapshots.length - 1
    ) {
      onSelectSnapshotForDiff(pt.recheckSnapshotIndex);
    }
  }

  const showIbe = visibility === 'both' || visibility === 'ibe';
  const showTruth = visibility === 'both' || visibility === 'truth';

  const visibleFloorGuides = FLOOR_THRESHOLD_GUIDES.filter(
    (g) => g.score >= yDomain[0] && g.score <= yDomain[1]
  );

  const activeX = activePoint ? xScale(new Date(activePoint.timestampMs)) : null;
  const activeIbeY = activePoint ? yScale(activePoint.ibeScore) : null;
  const activeTruthY = activePoint ? yScale(activePoint.truthIndex) : null;

  const firstPoint = points[0] ?? null;
  const activeIbeVsBaseline =
    activePoint && firstPoint
      ? Math.round((activePoint.ibeScore - firstPoint.ibeScore) * 10) / 10
      : 0;
  const activeTruthVsBaseline =
    activePoint && firstPoint
      ? Math.round((activePoint.truthIndex - firstPoint.truthIndex) * 10) / 10
      : 0;

  const canCompareActivePoint =
    Boolean(activePoint) &&
    activePoint!.kind === 'recheck' &&
    typeof activePoint!.recheckSnapshotIndex === 'number' &&
    activePoint!.recheckSnapshotIndex < snapshots.length - 1;

  return (
    <section
      aria-labelledby="recheck-trend-heading"
      data-testid="recheck-trend-chart"
      className="bg-white border border-[#D9D9E7] rounded-xl p-6 space-y-5"
    >
      {/* Header + Segmented Controls */}
      <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#0071BC]">
            Historical Trend · IBE Score &amp; Truth Index
          </p>
          <h2
            id="recheck-trend-heading"
            className="font-display text-xl font-bold text-[#17163F]"
          >
            Score and proof trajectory over time
          </h2>
          <p className="text-xs text-[#55547A] max-w-2xl leading-relaxed">
            Track how your deterministic IBE Score and verified Truth Index climb together across dated Re-Checks and Brand Heart milestones.
          </p>
        </div>

        {/* Interactive filter controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="group"
            aria-label="Visible metric series"
            className="inline-flex items-center gap-0.5 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg"
          >
            {(
              [
                ['both', 'Both'],
                ['ibe', 'IBE Score'],
                ['truth', 'Truth Index'],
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
            aria-label="Checkpoint source filter"
            className="inline-flex items-center gap-0.5 p-1 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg"
          >
            {(
              [
                ['all', 'All Milestones'],
                ['rechecks', 'Re-Checks Only'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={scope === key}
                onClick={() => {
                  setScope(key);
                  setActivePointId(null);
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scope === key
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

      {/* Inline Hairline-Separated Summary KPIs (no nested cards) */}
      {points.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3.5 border-y border-[#ECECF5] tabular-nums">
          <div className="space-y-0.5">
            <p className="text-xs text-[#55547A]">IBE Score movement</p>
            <p className="font-mono text-base font-bold text-[#1B1464]">
              {summary.firstIbeScore.toFixed(1)} → {summary.latestIbeScore.toFixed(1)}
            </p>
            <p
              className={`text-xs font-semibold inline-flex items-center gap-1 ${
                summary.ibeDeltaFromStart >= 0 ? 'text-[#167A4D]' : 'text-[#C22F2F]'
              }`}
            >
              {summary.ibeDeltaFromStart >= 0 ? (
                <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {formatSigned(summary.ibeDeltaFromStart, ' pts')}
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-xs text-[#55547A]">Truth Index movement</p>
            <p className="font-mono text-base font-bold text-[#167A4D]">
              {summary.firstTruthIndex.toFixed(1)}% → {summary.latestTruthIndex.toFixed(1)}%
            </p>
            <p
              className={`text-xs font-semibold ${
                summary.truthDeltaFromStart >= 0 ? 'text-[#167A4D]' : 'text-[#C22F2F]'
              }`}
            >
              {formatSigned(summary.truthDeltaFromStart, '%')} verified
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-xs text-[#55547A]">Recorded peak</p>
            <p className="font-mono text-base font-bold text-[#17163F]">
              {summary.peakIbeScore.toFixed(1)} IBE
            </p>
            <p className="text-xs text-[#55547A]">
              Peak Truth Index <span className="font-mono font-semibold text-[#17163F]">{summary.peakTruthIndex.toFixed(1)}%</span>
            </p>
          </div>

          <div className="space-y-0.5">
            <p className="text-xs text-[#55547A]">Timeline span</p>
            <p className="font-mono text-base font-bold text-[#17163F]">
              {summary.pointCount} {summary.pointCount === 1 ? 'checkpoint' : 'checkpoints'}
            </p>
            <p className="text-xs text-[#55547A]">
              {summary.recheckCount} formal {summary.recheckCount === 1 ? 'Re-Check' : 'Re-Checks'} · {summary.timeSpanDays}d span
            </p>
          </div>
        </div>
      )}

      {/* Legend (Color + Shape/Line style for accessibility) */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#55547A]">
        <div className="flex flex-wrap items-center gap-5">
          {showIbe && (
            <span className="inline-flex items-center gap-2 font-semibold text-[#17163F]">
              <svg width="24" height="12" aria-hidden="true">
                <line x1="0" y1="6" x2="24" y2="6" stroke="#1B1464" strokeWidth="2.5" />
                <circle cx="12" cy="6" r="3.5" fill="#1B1464" stroke="#FFFFFF" strokeWidth="1.5" />
              </svg>
              IBE Score (0–100)
            </span>
          )}
          {showTruth && (
            <span className="inline-flex items-center gap-2 font-semibold text-[#17163F]">
              <svg width="24" height="12" aria-hidden="true">
                <line
                  x1="0"
                  y1="6"
                  x2="24"
                  y2="6"
                  stroke="#167A4D"
                  strokeWidth="2.2"
                  strokeDasharray="5 3"
                />
                <path d="M 12 2 L 16 6 L 12 10 L 8 6 Z" fill="#167A4D" stroke="#FFFFFF" strokeWidth="1.2" />
              </svg>
              Truth Index (0–100%)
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
                strokeDasharray="3 3"
              />
            </svg>
            Floor thresholds
          </span>
        </div>
        <span className="text-[11px] text-[#55547A]">
          Hover or select any checkpoint to inspect values
        </span>
      </div>

      {/* Main D3 Chart Viewport or Empty State */}
      {points.length === 0 ? (
        <div className="py-12 px-6 border border-dashed border-[#C7C6DD] rounded-xl text-center space-y-3">
          <p className="font-display text-base font-bold text-[#17163F]">
            No dated Re-Check snapshots recorded yet
          </p>
          <p className="text-xs text-[#55547A] max-w-md mx-auto leading-relaxed">
            Run your first formal Re-Check to plot your starting IBE Score and Truth Index on the historical trend chart.
          </p>
          {onRunRecheck && (
            <button
              type="button"
              onClick={onRunRecheck}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a]"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Run First Re-Check
            </button>
          )}
        </div>
      ) : (
        <div ref={containerRef} className="w-full overflow-hidden">
          <svg
            width={containerWidth}
            height={CHART_HEIGHT}
            viewBox={`0 0 ${containerWidth} ${CHART_HEIGHT}`}
            role="img"
            aria-label={`Historical trend chart plotting ${points.length} checkpoints for IBE Score and Truth Index`}
            onMouseLeave={() => setIsInspecting(false)}
            className="block select-none"
          >
            <defs>
              <linearGradient id="bj-ibe-area-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1B1464" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#1B1464" stopOpacity="0.0" />
              </linearGradient>
              <linearGradient id="bj-truth-area-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#167A4D" stopOpacity="0.12" />
                <stop offset="100%" stopColor="#167A4D" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
              {/* Horizontal subtle grid lines */}
              {yTicks.map((tickVal) => (
                <line
                  key={`grid-${tickVal}`}
                  x1={0}
                  x2={innerWidth}
                  y1={yScale(tickVal)}
                  y2={yScale(tickVal)}
                  stroke="#ECECF5"
                  strokeWidth={1}
                />
              ))}

              {/* Merit floor reference lines (Sprout 41, Star 71, Superbrand 86) */}
              {visibleFloorGuides.map((guide) => {
                const gy = yScale(guide.score);
                return (
                  <g key={guide.id}>
                    <line
                      x1={0}
                      x2={innerWidth}
                      y1={gy}
                      y2={gy}
                      stroke="#B3B2CE"
                      strokeWidth={1}
                      strokeDasharray="4 4"
                    />
                    <text
                      x={innerWidth + 8}
                      y={gy + 3.5}
                      fill="#55547A"
                      fontSize="10.5"
                      fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    >
                      {guide.label}
                    </text>
                  </g>
                );
              })}

              {/* D3 Axes */}
              <g ref={xAxisRef} transform={`translate(0,${innerHeight})`} />
              <g ref={yAxisRef} />

              {/* Subtle area fills */}
              {showIbe && ibeAreaPath && (
                <path d={ibeAreaPath} fill="url(#bj-ibe-area-grad)" pointerEvents="none" />
              )}
              {showTruth && truthAreaPath && (
                <path d={truthAreaPath} fill="url(#bj-truth-area-grad)" pointerEvents="none" />
              )}

              {/* D3 Line Paths */}
              {showIbe && ibePath && (
                <path
                  d={ibePath}
                  fill="none"
                  stroke="#1B1464"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  pointerEvents="none"
                  data-testid="trend-line-ibe"
                />
              )}
              {showTruth && truthPath && (
                <path
                  d={truthPath}
                  fill="none"
                  stroke="#167A4D"
                  strokeWidth={2.25}
                  strokeDasharray="6 4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  pointerEvents="none"
                  data-testid="trend-line-truth"
                />
              )}

              {/* Active vertical crosshair */}
              {activeX !== null && (
                <line
                  x1={activeX}
                  x2={activeX}
                  y1={0}
                  y2={innerHeight}
                  stroke="#9392B8"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  pointerEvents="none"
                />
              )}

              {/* Pointer bisector capture plane */}
              <rect
                x={0}
                y={0}
                width={innerWidth}
                height={innerHeight}
                fill="transparent"
                onMouseMove={handleOverlayPointerMove}
                className="cursor-crosshair"
              />

              {/* Interactive Checkpoint Nodes */}
              {points.map((pt) => {
                const cx = xScale(new Date(pt.timestampMs));
                const cyIbe = yScale(pt.ibeScore);
                const cyTruth = yScale(pt.truthIndex);
                const isActive = activePoint?.id === pt.id;
                const isSelectedDiff =
                  pt.kind === 'recheck' && pt.recheckSnapshotIndex === selectedSnapshotIndex;
                const baseRadius = pt.kind === 'recheck' ? 5.5 : pt.kind === 'live' ? 5 : 4;

                return (
                  <g
                    key={pt.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${pt.isoDate} · ${getKindLabel(pt.kind)} · IBE Score ${pt.ibeScore.toFixed(1)} · Truth Index ${pt.truthIndex.toFixed(1)}%`}
                    onClick={() => handlePointActivate(pt)}
                    onMouseEnter={() => {
                      setActivePointId(pt.id);
                      setIsInspecting(true);
                    }}
                    onFocus={() => {
                      setActivePointId(pt.id);
                      setIsInspecting(true);
                    }}
                    onBlur={() => setIsInspecting(false)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handlePointActivate(pt);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    {/* Invisible vertical hit band for comfortable clicking */}
                    <rect
                      x={cx - 12}
                      y={0}
                      width={24}
                      height={innerHeight}
                      fill="transparent"
                    />

                    {/* Truth Index Diamond Node */}
                    {showTruth && (
                      <g transform={`translate(${cx},${cyTruth})`}>
                        {isActive && (
                          <circle r={10} fill="#167A4D" fillOpacity={0.14} pointerEvents="none" />
                        )}
                        <path
                          d={
                            isActive || pt.kind === 'recheck'
                              ? 'M 0 -6 L 6 0 L 0 6 L -6 0 Z'
                              : 'M 0 -4.5 L 4.5 0 L 0 4.5 L -4.5 0 Z'
                          }
                          fill={pt.kind === 'live' ? '#FFFFFF' : '#167A4D'}
                          stroke="#167A4D"
                          strokeWidth={pt.kind === 'live' ? 2.2 : 1.5}
                        />
                      </g>
                    )}

                    {/* IBE Score Circle Node */}
                    {showIbe && (
                      <g transform={`translate(${cx},${cyIbe})`}>
                        {(isActive || isSelectedDiff) && (
                          <circle r={11} fill="#1B1464" fillOpacity={0.14} pointerEvents="none" />
                        )}
                        <circle
                          r={isActive ? baseRadius + 1.5 : baseRadius}
                          fill={pt.kind === 'live' ? '#FFFFFF' : '#1B1464'}
                          stroke={pt.kind === 'live' ? '#1B1464' : '#FFFFFF'}
                          strokeWidth={2}
                        />
                      </g>
                    )}
                  </g>
                );
              })}

              {/* Non-clipping inline value callout shown on hover/focus so resting nodes stay unobstructed */}
              {isInspecting && activePoint && activeX !== null && (
                (() => {
                  const boxWidth = 176;
                  const boxHeight = 58;
                  const preferLeft = activeX > innerWidth - boxWidth - 18;
                  const bx = preferLeft
                    ? Math.max(4, activeX - boxWidth - 12)
                    : Math.min(innerWidth - boxWidth - 4, activeX + 12);
                  const topNodeY = Math.min(
                    showIbe && activeIbeY !== null ? activeIbeY : innerHeight,
                    showTruth && activeTruthY !== null ? activeTruthY : innerHeight
                  );
                  const by = Math.max(
                    4,
                    Math.min(innerHeight - boxHeight - 4, topNodeY - boxHeight - 10)
                  );

                  return (
                    <g transform={`translate(${bx},${by})`} pointerEvents="none">
                      <rect
                        width={boxWidth}
                        height={boxHeight}
                        rx={8}
                        fill="#17163F"
                        fillOpacity={0.94}
                      />
                      <text
                        x={10}
                        y={17}
                        fill="#C8C7E2"
                        fontSize="10.5"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {activePoint.isoDate} · v{activePoint.heartVersion}
                      </text>
                      <text
                        x={10}
                        y={35}
                        fill="#FFFFFF"
                        fontSize="11.5"
                        fontWeight="600"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        IBE {activePoint.ibeScore.toFixed(1)} · Truth {activePoint.truthIndex.toFixed(1)}%
                      </text>
                      <text
                        x={10}
                        y={50}
                        fill="#86EFAC"
                        fontSize="10"
                        fontFamily="system-ui, sans-serif"
                      >
                        {getKindLabel(activePoint.kind)}
                      </text>
                    </g>
                  );
                })()
              )}
            </g>
          </svg>

          {points.length === 1 && (
            <p className="text-xs text-[#55547A] pt-1">
              One checkpoint is plotted so far. Run a Re-Check or switch to &ldquo;All Milestones&rdquo; to connect a multi-point trajectory line.
            </p>
          )}
        </div>
      )}

      {/* Selected Checkpoint Inspection Strip */}
      {activePoint && (
        <div
          data-testid="trend-active-readout"
          className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pt-4 border-t border-[#ECECF5] text-xs tabular-nums"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-[#17163F]">
              <strong className="font-mono">{activePoint.isoDate}</strong>
              <span aria-hidden="true" className="text-[#9392B8]">·</span>
              <span className="font-semibold text-[#0071BC]">{getKindLabel(activePoint.kind)}</span>
              <span aria-hidden="true" className="text-[#9392B8]">·</span>
              <span className="text-[#55547A]">Brand Heart v{activePoint.heartVersion}</span>
              {activePoint.earnedFloor && (
                <>
                  <span aria-hidden="true" className="text-[#9392B8]">·</span>
                  <span className="font-semibold uppercase text-[#167A4D]">
                    {activePoint.earnedFloor} floor
                  </span>
                </>
              )}
            </div>
            {activePoint.summary && (
              <p className="text-[#55547A] leading-relaxed">{activePoint.summary}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 shrink-0">
            <div className="text-right">
              <p className="text-[11px] text-[#55547A]">IBE Score</p>
              <p className="font-mono text-sm font-bold text-[#1B1464]">
                {activePoint.ibeScore.toFixed(1)}{' '}
                <span className="text-[11px] font-normal text-[#55547A]">
                  ({formatSigned(activeIbeVsBaseline)} vs start)
                </span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-[#55547A]">Truth Index</p>
              <p className="font-mono text-sm font-bold text-[#167A4D]">
                {activePoint.truthIndex.toFixed(1)}%{' '}
                <span className="text-[11px] font-normal text-[#55547A]">
                  ({formatSigned(activeTruthVsBaseline, '%')})
                </span>
              </p>
            </div>

            {canCompareActivePoint && (
              <button
                type="button"
                onClick={() => onSelectSnapshotForDiff(activePoint.recheckSnapshotIndex!)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#D9D9E7] text-[#17163F] hover:bg-[#F5F5FA] whitespace-nowrap shrink-0"
              >
                Inspect Diff
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
