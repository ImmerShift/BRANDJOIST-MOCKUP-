import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  area as d3Area,
  axisBottom,
  axisLeft,
  curveMonotoneX,
  line as d3Line,
  scaleLinear,
  scalePoint,
  select,
} from 'd3';
import { ChevronDown, ChevronUp, TrendingDown, TrendingUp } from 'lucide-react';
import {
  BRAND_MAP_FLOOR_GUIDES,
  buildSixMonthProgressionSeries,
  computeHistoryYDomain,
  computeSixMonthSummary,
  formatShortHistoryDate,
  type HistoryActorFilter,
  type HistoryScaleMode,
  type HistorySeriesFilter,
  type MonthlyProgressionPoint,
} from '../domain/brandMapHistory';
import type { BrandScoreSummary, BrandWorkspace } from '../domain/types';
import { SegmentedControl } from './ui/Primitives';

interface BrandMapScoreHistoryD3Props {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
}

const CHART_HEIGHT = 236;

function formatSigned(value: number | null, suffix = ''): string {
  if (value === null || !Number.isFinite(value)) return '—';
  if (value > 0) return `+${value.toFixed(1)}${suffix}`;
  if (value < 0) return `${value.toFixed(1)}${suffix}`;
  return `0.0${suffix}`;
}

function getSourceDescriptor(point: MonthlyProgressionPoint): string {
  const count = point.entries.length;
  if (point.source === 'live') {
    return count > 0
      ? `${count} ${count === 1 ? 'revision' : 'revisions'} · live score`
      : 'Live current score';
  }
  if (point.source === 'recorded') {
    return `${count} ${count === 1 ? 'revision' : 'revisions'} in history`;
  }
  if (point.source === 'carried') return 'Carried forward';
  return 'No history logged';
}

export function BrandMapScoreHistoryD3({
  workspace,
  score,
}: BrandMapScoreHistoryD3Props) {
  const uid = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const xAxisRef = useRef<SVGGElement | null>(null);
  const yAxisRef = useRef<SVGGElement | null>(null);
  const ibeAreaRef = useRef<SVGPathElement | null>(null);
  const truthAreaRef = useRef<SVGPathElement | null>(null);
  const ibeLineRef = useRef<SVGPathElement | null>(null);
  const truthLineRef = useRef<SVGPathElement | null>(null);

  const [containerWidth, setContainerWidth] = useState(860);
  const [seriesFilter, setSeriesFilter] = useState<HistorySeriesFilter>('both');
  const [scaleMode, setScaleMode] = useState<HistoryScaleMode>('focused');
  const [actorFilter, setActorFilter] = useState<HistoryActorFilter>('all');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | null>(null);
  const [hoveredMonthKey, setHoveredMonthKey] = useState<string | null>(null);
  const [showMonthLog, setShowMonthLog] = useState(false);

  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(300, Math.floor(el.getBoundingClientRect().width));
      setContainerWidth(next);
    };

    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => updateWidth());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Strictly driven by workspace.history (with live closing anchor when actorFilter === 'all')
  const points = useMemo(
    () =>
      buildSixMonthProgressionSeries({
        history: workspace.history,
        actorFilter,
        liveScore: actorFilter === 'all' ? score : undefined,
        liveHeartVersion: workspace.heartVersion,
        liveEarnedFloor: workspace.earnedFloor,
        monthsCount: 6,
      }),
    [
      workspace.history,
      workspace.heartVersion,
      workspace.earnedFloor,
      actorFilter,
      score,
    ]
  );

  const summary = useMemo(() => computeSixMonthSummary(points), [points]);
  const yDomain = useMemo(
    () => computeHistoryYDomain(points, seriesFilter, scaleMode),
    [points, seriesFilter, scaleMode]
  );

  const latestPopulated = useMemo(() => {
    for (let i = points.length - 1; i >= 0; i -= 1) {
      if (points[i].ibeScore !== null) return points[i];
    }
    return points[points.length - 1] ?? null;
  }, [points]);

  const activePoint = useMemo(() => {
    const lookupKey = hoveredMonthKey ?? selectedMonthKey;
    if (lookupKey) {
      const matched = points.find((p) => p.monthKey === lookupKey);
      if (matched) return matched;
    }
    return latestPopulated;
  }, [hoveredMonthKey, selectedMonthKey, points, latestPopulated]);

  // Pinned point for the expandable history ledger (doesn't flicker while moving cursor)
  const pinnedPoint = useMemo(() => {
    if (selectedMonthKey) {
      const matched = points.find((p) => p.monthKey === selectedMonthKey);
      if (matched) return matched;
    }
    return latestPopulated;
  }, [selectedMonthKey, points, latestPopulated]);

  const isCompact = containerWidth < 520;
  const margin = useMemo(
    () => ({
      top: 18,
      right: isCompact ? 18 : 84,
      bottom: 30,
      left: 40,
    }),
    [isCompact]
  );

  const innerWidth = Math.max(200, containerWidth - margin.left - margin.right);
  const innerHeight = CHART_HEIGHT - margin.top - margin.bottom;

  const xScale = useMemo(
    () =>
      scalePoint<string>()
        .domain(points.map((p) => p.monthKey))
        .range([0, innerWidth])
        .padding(0.24),
    [points, innerWidth]
  );

  const yScale = useMemo(
    () => scaleLinear().domain(yDomain).range([innerHeight, 0]),
    [yDomain, innerHeight]
  );

  const yTicks = useMemo(() => yScale.ticks(4), [yScale]);

  const showIbe = seriesFilter === 'both' || seriesFilter === 'ibe';
  const showTruth = seriesFilter === 'both' || seriesFilter === 'truth';

  const ibeLinePath = useMemo(() => {
    const gen = d3Line<MonthlyProgressionPoint>()
      .defined((d) => d.ibeScore !== null)
      .x((d) => xScale(d.monthKey) ?? 0)
      .y((d) => yScale(d.ibeScore as number))
      .curve(curveMonotoneX);
    return gen(points) ?? '';
  }, [points, xScale, yScale]);

  const truthLinePath = useMemo(() => {
    const gen = d3Line<MonthlyProgressionPoint>()
      .defined((d) => d.truthIndex !== null)
      .x((d) => xScale(d.monthKey) ?? 0)
      .y((d) => yScale(d.truthIndex as number))
      .curve(curveMonotoneX);
    return gen(points) ?? '';
  }, [points, xScale, yScale]);

  const ibeAreaPath = useMemo(() => {
    const gen = d3Area<MonthlyProgressionPoint>()
      .defined((d) => d.ibeScore !== null)
      .x((d) => xScale(d.monthKey) ?? 0)
      .y0(innerHeight)
      .y1((d) => yScale(d.ibeScore as number))
      .curve(curveMonotoneX);
    return gen(points) ?? '';
  }, [points, xScale, yScale, innerHeight]);

  const truthAreaPath = useMemo(() => {
    const gen = d3Area<MonthlyProgressionPoint>()
      .defined((d) => d.truthIndex !== null)
      .x((d) => xScale(d.monthKey) ?? 0)
      .y0(innerHeight)
      .y1((d) => yScale(d.truthIndex as number))
      .curve(curveMonotoneX);
    return gen(points) ?? '';
  }, [points, xScale, yScale, innerHeight]);

  // Render D3 axes cleanly with tabular numerals
  useEffect(() => {
    const duration = prefersReducedMotion ? 0 : 220;
    const labelByKey = new Map(points.map((p) => [p.monthKey, p.shortLabel]));

    if (xAxisRef.current) {
      const axis = axisBottom(xScale)
        .tickSize(0)
        .tickPadding(11)
        .tickFormat((key) => labelByKey.get(String(key)) ?? String(key));

      const g = select(xAxisRef.current);
      g.transition().duration(duration).call(axis);
      g.select('.domain').attr('stroke', '#D9D9E7').attr('stroke-width', 1);
      g.selectAll('text')
        .attr('fill', '#55547A')
        .attr('font-size', '11px')
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace');
    }

    if (yAxisRef.current) {
      const axis = axisLeft(yScale)
        .ticks(4)
        .tickSize(0)
        .tickPadding(10)
        .tickFormat((v) => `${Number(v)}`);

      const g = select(yAxisRef.current);
      g.transition().duration(duration).call(axis);
      g.select('.domain').remove();
      g.selectAll('text')
        .attr('fill', '#7A799A')
        .attr('font-size', '11px')
        .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace');
    }
  }, [xScale, yScale, points, prefersReducedMotion]);

  const prevPopulatedCountRef = useRef<number | null>(null);

  // D3 exclusively owns path `d` attributes so transitions genuinely morph between states
  useEffect(() => {
    const canMorph =
      !prefersReducedMotion &&
      prevPopulatedCountRef.current !== null &&
      prevPopulatedCountRef.current === summary.populatedMonthCount &&
      summary.populatedMonthCount >= 2;
    const duration = canMorph ? 240 : 0;

    const updatePath = (el: SVGPathElement | null, d: string) => {
      if (!el) return;
      const sel = select(el).interrupt();
      if (duration > 0 && d) {
        sel.transition().duration(duration).attr('d', d);
      } else {
        sel.attr('d', d);
      }
    };

    updatePath(ibeLineRef.current, ibeLinePath);
    updatePath(ibeAreaRef.current, ibeAreaPath);
    updatePath(truthLineRef.current, truthLinePath);
    updatePath(truthAreaRef.current, truthAreaPath);

    prevPopulatedCountRef.current = summary.populatedMonthCount;
  }, [
    ibeLinePath,
    ibeAreaPath,
    truthLinePath,
    truthAreaPath,
    summary.populatedMonthCount,
    prefersReducedMotion,
  ]);

  const visibleFloorGuides = useMemo(
    () =>
      BRAND_MAP_FLOOR_GUIDES.filter(
        (g) => g.score >= yDomain[0] + 2 && g.score <= yDomain[1] - 2
      ),
    [yDomain]
  );

  function handlePointerMove(e: React.PointerEvent<SVGRectElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    let nearestKey: string | null = null;
    let bestDist = Infinity;

    for (const pt of points) {
      const px = xScale(pt.monthKey);
      if (px === undefined) continue;
      const dist = Math.abs(px - localX);
      if (dist < bestDist) {
        bestDist = dist;
        nearestKey = pt.monthKey;
      }
    }
    if (nearestKey) setHoveredMonthKey(nearestKey);
  }

  function handleMonthStep(delta: -1 | 1) {
    if (points.length === 0) return;
    const currentIdx = activePoint
      ? points.findIndex((p) => p.monthKey === activePoint.monthKey)
      : points.length - 1;
    const nextIdx = Math.max(0, Math.min(points.length - 1, currentIdx + delta));
    setSelectedMonthKey(points[nextIdx].monthKey);
    setHoveredMonthKey(null);
  }

  const activeX = activePoint ? (xScale(activePoint.monthKey) ?? null) : null;
  const activeIndex = activePoint
    ? points.findIndex((p) => p.monthKey === activePoint.monthKey)
    : -1;
  const tooltipOnLeft = activeIndex >= 3;

  return (
    <section
      aria-label="6-month IBE Score and Truth Index progression"
      data-testid="brand-map-history-d3"
      className="bg-white border border-[#D9D9E7] rounded-xl p-5 lg:p-6 space-y-4"
    >
      {/* Header Row: Title, Unboxed Workspace History Summary & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4 pb-4 border-b border-[#ECECF5]">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#55547A]">
            <span className="font-semibold text-[#0071BC]">6-Month Workspace History</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{summary.windowLabel}</span>
            <span aria-hidden="true">·</span>
            <span data-testid="history-revision-count" className="tabular-nums">
              {summary.totalHistoryEntries}{' '}
              {summary.totalHistoryEntries === 1 ? 'revision' : 'revisions'} across{' '}
              {summary.recordedMonthCount} of 6 months
            </span>
          </div>
          <h2 className="font-display text-lg font-bold text-[#17163F] text-balance">
            IBE Score &amp; Truth Index History
          </h2>

          {/* Unboxed Inline Metric Legend & 6-Month Net Deltas */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-xs">
            <div className="inline-flex items-center gap-2">
              <span
                className="inline-block w-4 h-0.5 rounded-full bg-[#1B1464]"
                aria-hidden="true"
              />
              <span className="font-medium text-[#17163F]">IBE Score</span>
              <span
                data-testid="history-ibe-delta"
                className={`font-mono font-semibold tabular-nums ${
                  (summary.ibeNetDelta ?? 0) >= 0 ? 'text-[#1B1464]' : 'text-[#C22F2F]'
                }`}
              >
                {summary.latestIbeScore !== null ? summary.latestIbeScore.toFixed(1) : '—'}
                {summary.populatedMonthCount >= 2 && summary.ibeNetDelta !== null
                  ? ` (${formatSigned(summary.ibeNetDelta, ' pts')})`
                  : ''}
              </span>
            </div>

            <div className="inline-flex items-center gap-2">
              <span
                className="inline-block w-4 h-0.5 rounded-full bg-[#167A4D]"
                aria-hidden="true"
              />
              <span className="font-medium text-[#17163F]">Truth Index</span>
              <span
                data-testid="history-truth-delta"
                className={`font-mono font-semibold tabular-nums ${
                  (summary.truthNetDelta ?? 0) >= 0 ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                }`}
              >
                {summary.latestTruthIndex !== null ? `${summary.latestTruthIndex.toFixed(1)}%` : '—'}
                {summary.populatedMonthCount >= 2 && summary.truthNetDelta !== null
                  ? ` (${formatSigned(summary.truthNetDelta, '%')})`
                  : ''}
              </span>
            </div>

            {summary.peakIbeScore !== null && summary.peakTruthIndex !== null && (
              <span className="text-[#55547A] font-mono tabular-nums">
                6-mo peak: {summary.peakIbeScore.toFixed(1)} IBE · {summary.peakTruthIndex.toFixed(1)}% Truth
              </span>
            )}
          </div>
        </div>

        {/* Interactive Series, Actor & Y-Axis Scale Controls */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <SegmentedControl<HistorySeriesFilter>
            ariaLabel="Filter historical score series"
            activeId={seriesFilter}
            onChange={setSeriesFilter}
            options={[
              { id: 'both', label: 'Both', testId: 'history-series-both' },
              { id: 'ibe', label: 'IBE Score', testId: 'history-series-ibe' },
              { id: 'truth', label: 'Truth Index', testId: 'history-series-truth' },
            ]}
          />
          <SegmentedControl<HistoryActorFilter>
            ariaLabel="Filter workspace history by author"
            activeId={actorFilter}
            onChange={(next) => {
              setActorFilter(next);
              setSelectedMonthKey(null);
            }}
            options={[
              { id: 'all', label: 'All', testId: 'history-actor-all' },
              { id: 'owner', label: 'Owner', testId: 'history-actor-owner' },
              { id: 'helper', label: 'Helper', testId: 'history-actor-helper' },
            ]}
          />
          <SegmentedControl<HistoryScaleMode>
            ariaLabel="Chart vertical scale"
            activeId={scaleMode}
            onChange={setScaleMode}
            options={[
              { id: 'focused', label: 'Focused', testId: 'history-scale-focused' },
              { id: 'full', label: '0–100', testId: 'history-scale-full' },
            ]}
          />
        </div>
      </div>

      {/* Responsive D3 Chart Canvas */}
      <div
        ref={containerRef}
        className="relative w-full select-none"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            handleMonthStep(-1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            handleMonthStep(1);
          }
        }}
      >
        <svg
          role="img"
          aria-label={`D3 line chart showing ${workspace.name} IBE Score and Truth Index over ${summary.windowLabel} from workspace history`}
          data-testid="brand-map-history-svg"
          width={containerWidth}
          height={CHART_HEIGHT}
          className="block w-full overflow-visible"
        >
          <defs>
            <linearGradient id={`ibe-area-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1B1464" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#1B1464" stopOpacity="0.0" />
            </linearGradient>
            <linearGradient id={`truth-area-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#167A4D" stopOpacity="0.13" />
              <stop offset="100%" stopColor="#167A4D" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          <g transform={`translate(${margin.left},${margin.top})`}>
            {/* Subtle horizontal gridlines */}
            {yTicks.map((tick) => {
              const y = yScale(tick);
              return (
                <line
                  key={tick}
                  x1={0}
                  x2={innerWidth}
                  y1={y}
                  y2={y}
                  stroke="#ECECF5"
                  strokeWidth={1}
                />
              );
            })}

            {/* BrandJoist Earned Floor threshold reference guides (when IBE is visible) */}
            {showIbe &&
              visibleFloorGuides.map((guide) => {
                const y = yScale(guide.score);
                return (
                  <g key={guide.id} data-testid={`floor-guide-${guide.id}`}>
                    <line
                      x1={0}
                      x2={innerWidth}
                      y1={y}
                      y2={y}
                      stroke="#D98200"
                      strokeOpacity={0.45}
                      strokeWidth={1}
                      strokeDasharray="4 4"
                    />
                    {!isCompact ? (
                      <text
                        x={innerWidth + 8}
                        y={y + 3.5}
                        fill="#8A5A00"
                        fontSize="10.5px"
                        fontWeight={600}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
                      >
                        {guide.label}
                      </text>
                    ) : (
                      <text
                        x={4}
                        y={y - 4}
                        textAnchor="start"
                        fill="#8A5A00"
                        stroke="#FFFFFF"
                        strokeWidth={3}
                        paintOrder="stroke"
                        fontSize="10px"
                        fontWeight={600}
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
                      >
                        {guide.label}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* D3 Axes */}
            <g ref={xAxisRef} transform={`translate(0,${innerHeight})`} />
            <g ref={yAxisRef} />

            {/* Soft Area Fills (D3-managed path geometry) */}
            <path
              ref={truthAreaRef}
              fill={`url(#truth-area-${uid})`}
              opacity={showTruth ? 1 : 0}
              style={{ transition: 'opacity 180ms ease' }}
            />
            <path
              ref={ibeAreaRef}
              fill={`url(#ibe-area-${uid})`}
              opacity={showIbe ? 1 : 0}
              style={{ transition: 'opacity 180ms ease' }}
            />

            {/* Primary D3 Lines (D3-managed path geometry) */}
            <path
              ref={truthLineRef}
              data-testid="history-path-truth"
              fill="none"
              stroke="#167A4D"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={showTruth ? 1 : 0}
              style={{ transition: 'opacity 180ms ease' }}
            />
            <path
              ref={ibeLineRef}
              data-testid="history-path-ibe"
              fill="none"
              stroke="#1B1464"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={showIbe ? 1 : 0}
              style={{ transition: 'opacity 180ms ease' }}
            />

            {/* Active Hover / Selection Crosshair */}
            {activeX !== null && (
              <line
                x1={activeX}
                x2={activeX}
                y1={0}
                y2={innerHeight}
                stroke="#1B1464"
                strokeOpacity={hoveredMonthKey ? 0.28 : 0.14}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            )}

            {/* Plotted Month Nodes + Intra-Month Range Whiskers */}
            {points.map((pt) => {
              const cx = xScale(pt.monthKey);
              if (cx === undefined) return null;
              const isActive = activePoint?.monthKey === pt.monthKey;
              const isCarried = pt.source === 'carried';
              const hasTruthRange =
                showTruth &&
                pt.truthMin !== null &&
                pt.truthMax !== null &&
                pt.truthMax - pt.truthMin >= 1;
              const hasIbeRange =
                showIbe &&
                pt.ibeMin !== null &&
                pt.ibeMax !== null &&
                pt.ibeMax - pt.ibeMin >= 1;

              return (
                <g key={pt.monthKey}>
                  {hasTruthRange && (
                    <line
                      x1={cx}
                      x2={cx}
                      y1={yScale(pt.truthMax as number)}
                      y2={yScale(pt.truthMin as number)}
                      stroke="#167A4D"
                      strokeOpacity={0.35}
                      strokeWidth={3}
                      strokeLinecap="round"
                    />
                  )}
                  {hasIbeRange && (
                    <line
                      x1={cx}
                      x2={cx}
                      y1={yScale(pt.ibeMax as number)}
                      y2={yScale(pt.ibeMin as number)}
                      stroke="#1B1464"
                      strokeOpacity={0.35}
                      strokeWidth={3}
                      strokeLinecap="round"
                    />
                  )}

                  {showTruth && pt.truthIndex !== null && (
                    <g>
                      {isActive && (
                        <circle
                          cx={cx}
                          cy={yScale(pt.truthIndex)}
                          r={8}
                          fill="#167A4D"
                          fillOpacity={0.14}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={yScale(pt.truthIndex)}
                        r={isActive ? 4.5 : 3.5}
                        fill={isCarried ? '#FFFFFF' : '#167A4D'}
                        stroke={isCarried ? '#167A4D' : '#FFFFFF'}
                        strokeWidth={isCarried ? 2 : 1.75}
                      />
                    </g>
                  )}

                  {showIbe && pt.ibeScore !== null && (
                    <g>
                      {isActive && (
                        <circle
                          cx={cx}
                          cy={yScale(pt.ibeScore)}
                          r={8}
                          fill="#1B1464"
                          fillOpacity={0.14}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={yScale(pt.ibeScore)}
                        r={isActive ? 4.5 : 3.5}
                        fill={isCarried ? '#FFFFFF' : '#1B1464'}
                        stroke={isCarried ? '#1B1464' : '#FFFFFF'}
                        strokeWidth={isCarried ? 2 : 1.75}
                      />
                    </g>
                  )}
                </g>
              );
            })}

            {/* Full-Plot Pointer Tracking Overlay */}
            <rect
              x={0}
              y={0}
              width={innerWidth}
              height={innerHeight}
              fill="transparent"
              className="cursor-crosshair"
              onPointerMove={handlePointerMove}
              onPointerLeave={() => setHoveredMonthKey(null)}
              onClick={() => {
                if (hoveredMonthKey) setSelectedMonthKey(hoveredMonthKey);
              }}
            />
          </g>
        </svg>

        {/* Smart Hover Tooltip (automatically flips left/right so it never clips) */}
        {hoveredMonthKey && activePoint && activeX !== null && (
          <div
            role="status"
            data-testid="history-hover-tooltip"
            style={{
              left: tooltipOnLeft
                ? Math.max(8, margin.left + activeX - 246)
                : Math.min(containerWidth - 246, margin.left + activeX + 14),
              top: 10,
            }}
            className="pointer-events-none absolute z-20 w-[238px] rounded-xl bg-[#17163F] text-white p-3 shadow-lg border border-[#2E2C66] text-xs space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-[#F4F4FA]">
                {activePoint.fullLabel}
                {activePoint.latestVersion ? ` · v${activePoint.latestVersion}` : ''}
              </span>
              <span className="text-[11px] text-[#B7B6D8] capitalize truncate">
                {activePoint.latestActor
                  ? activePoint.latestActor
                  : activePoint.source === 'live'
                    ? 'Live'
                    : activePoint.source === 'carried'
                      ? 'Carried'
                      : 'Empty'}
              </span>
            </div>

            {activePoint.ibeScore !== null && activePoint.truthIndex !== null ? (
              <div className="space-y-1 font-mono tabular-nums pt-1 border-t border-[#2E2C66]">
                {showIbe && (
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-sans text-[11px] text-[#C8C7E2]">IBE Score</span>
                    <span className="font-semibold text-white">
                      {activePoint.ibeScore.toFixed(1)}
                      {activePoint.ibeDeltaMoM !== null && (
                        <span
                          className={`ml-1.5 text-[11px] ${
                            activePoint.ibeDeltaMoM >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                          }`}
                        >
                          {formatSigned(activePoint.ibeDeltaMoM)}
                        </span>
                      )}
                    </span>
                  </div>
                )}
                {showTruth && (
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-sans text-[11px] text-[#C8C7E2]">Truth Index</span>
                    <span className="font-semibold text-[#86EFAC]">
                      {activePoint.truthIndex.toFixed(1)}%
                      {activePoint.truthDeltaMoM !== null && (
                        <span
                          className={`ml-1.5 text-[11px] ${
                            activePoint.truthDeltaMoM >= 0 ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                          }`}
                        >
                          {formatSigned(activePoint.truthDeltaMoM, '%')}
                        </span>
                      )}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-[#C8C7E2] pt-1 border-t border-[#2E2C66]">
                No workspace history logged in this month.
              </p>
            )}

            <p className="text-[11px] text-[#D6D5EE] leading-snug line-clamp-2 pt-1 border-t border-[#2E2C66]">
              {activePoint.milestoneSummary}
            </p>
          </div>
        )}
      </div>

      {/* Empty or Sparse History Transparency Notice */}
      {summary.populatedMonthCount === 0 ? (
        <p className="text-xs text-[#55547A] pt-1">
          No {actorFilter === 'all' ? '' : `${actorFilter} `}workspace history entries found in the last 6 months.
        </p>
      ) : summary.recordedMonthCount <= 1 ? (
        <p className="text-xs text-[#55547A] pt-1">
          Showing {summary.recordedMonthCount} recorded month so far — earlier months stay blank until monthly updates are saved in workspace history.
        </p>
      ) : null}

      {/* Interactive 6-Month Strip + Focused Month Milestone Readout */}
      <div className="pt-3 border-t border-[#ECECF5] space-y-3">
        <div
          role="group"
          aria-label="Inspect monthly score checkpoints"
          className="grid grid-cols-3 sm:grid-cols-6 gap-px bg-[#ECECF5] border border-[#ECECF5] rounded-lg overflow-hidden"
        >
          {points.map((pt) => {
            const isSelected = activePoint?.monthKey === pt.monthKey;
            const hasValues = pt.ibeScore !== null && pt.truthIndex !== null;
            return (
              <button
                key={pt.monthKey}
                type="button"
                data-testid={`history-month-btn-${pt.monthKey}`}
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedMonthKey(pt.monthKey);
                  setHoveredMonthKey(null);
                }}
                onMouseEnter={() => setHoveredMonthKey(pt.monthKey)}
                onMouseLeave={() => setHoveredMonthKey(null)}
                className={`px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1B1464] ${
                  isSelected
                    ? 'bg-white text-[#17163F]'
                    : 'bg-[#FAFAFD] hover:bg-white text-[#55547A]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`text-[11px] font-semibold whitespace-nowrap ${
                      isSelected ? 'text-[#1B1464]' : 'text-[#55547A]'
                    }`}
                  >
                    {pt.shortLabel}
                  </span>
                  {pt.source === 'live' ? (
                    <span className="text-[10px] font-semibold text-[#0071BC] whitespace-nowrap">
                      Live
                    </span>
                  ) : pt.entries.length > 1 ? (
                    <span className="font-mono text-[10px] text-[#7A799A] tabular-nums whitespace-nowrap">
                      {pt.entries.length} rev
                    </span>
                  ) : null}
                </div>
                <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#17163F] whitespace-nowrap">
                  {hasValues ? (
                    <>
                      <span>{(pt.ibeScore as number).toFixed(1)}</span>
                      <span className="text-[#9E9DBA] mx-1">/</span>
                      <span className="text-[#167A4D]">{(pt.truthIndex as number).toFixed(0)}%</span>
                    </>
                  ) : (
                    <span className="text-[#9E9DBA]">—</span>
                  )}
                </p>
              </button>
            );
          })}
        </div>

        {/* Focused Month Readout Line + Expandable Workspace History Revisions */}
        {activePoint && (
          <div
            data-testid="history-active-readout"
            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-[#55547A]"
          >
            <div className="min-w-0 flex flex-col sm:flex-row sm:items-center gap-x-2 gap-y-0.5">
              <span className="font-mono font-semibold text-[#17163F] whitespace-nowrap shrink-0">
                {activePoint.fullLabel}
                {activePoint.latestVersion ? ` · v${activePoint.latestVersion}` : ''}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="text-[#26254A] leading-snug sm:truncate">
                {activePoint.milestoneSummary}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 shrink-0 font-mono tabular-nums">
              {activePoint.ibeDeltaMoM !== null && (
                <span
                  className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${
                    activePoint.ibeDeltaMoM >= 0 ? 'text-[#1B1464]' : 'text-[#C22F2F]'
                  }`}
                >
                  {activePoint.ibeDeltaMoM >= 0 ? (
                    <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  IBE {formatSigned(activePoint.ibeDeltaMoM)} MoM
                </span>
              )}
              {activePoint.truthDeltaMoM !== null && (
                <span
                  className={`font-semibold whitespace-nowrap ${
                    activePoint.truthDeltaMoM >= 0 ? 'text-[#167A4D]' : 'text-[#C22F2F]'
                  }`}
                >
                  Truth {formatSigned(activePoint.truthDeltaMoM, '%')} MoM
                </span>
              )}
              {pinnedPoint && pinnedPoint.entries.length > 0 ? (
                <button
                  type="button"
                  data-testid="history-toggle-revisions"
                  aria-expanded={showMonthLog}
                  onClick={() => setShowMonthLog((prev) => !prev)}
                  className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-[#0071BC] hover:underline whitespace-nowrap"
                >
                  <span>
                    {pinnedPoint.entries.length}{' '}
                    {pinnedPoint.entries.length === 1 ? 'history entry' : 'history entries'}
                  </span>
                  {showMonthLog ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <span className="font-sans text-[#7A799A] whitespace-nowrap">
                  {getSourceDescriptor(activePoint)}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Expandable Raw Workspace History Ledger for the Selected Month */}
        {showMonthLog && pinnedPoint && pinnedPoint.entries.length > 0 && (
          <div
            data-testid="history-month-entries-list"
            className="pt-2 border-t border-[#ECECF5]"
          >
            <p className="text-[11px] font-semibold text-[#55547A] mb-1.5">
              Workspace history entries in {pinnedPoint.fullLabel}
            </p>
            <ul className="divide-y divide-[#F0F0F8]">
              {[...pinnedPoint.entries].reverse().map((entry) => (
                <li
                  key={entry.id}
                  className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs"
                >
                  <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono font-semibold text-[#1B1464] whitespace-nowrap">
                      v{entry.version}
                    </span>
                    <span className="font-mono text-[#7A799A] whitespace-nowrap">
                      {formatShortHistoryDate(entry.timestamp)}
                    </span>
                    <span aria-hidden="true" className="text-[#C8C7E2]">
                      ·
                    </span>
                    <span className="capitalize text-[#55547A] whitespace-nowrap">
                      {entry.actor}
                    </span>
                    <span aria-hidden="true" className="text-[#C8C7E2]">
                      ·
                    </span>
                    <span className="text-[#26254A]">{entry.summary}</span>
                  </div>
                  <div className="font-mono tabular-nums text-[#17163F] whitespace-nowrap shrink-0">
                    <span>{entry.ibeScore.toFixed(1)} IBE</span>
                    <span className="text-[#9E9DBA] mx-1.5">·</span>
                    <span className="text-[#167A4D] font-semibold">
                      {entry.truthIndex.toFixed(1)}% Truth
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
