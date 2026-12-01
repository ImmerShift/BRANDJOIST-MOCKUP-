import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  area as d3Area,
  curveMonotoneX,
  easeCubicOut,
  line as d3Line,
  scaleLinear,
  scalePoint,
  select,
} from 'd3';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import {
  buildBrandHeartSparklines,
  formatSparklineDelta,
  getSparklineTrendMeta,
  type SparklinePoint,
  type SparklineSeriesModel,
} from '../domain/brandHeartSparkline';
import type { BrandScoreSummary, BrandWorkspace } from '../domain/types';

interface BrandHeartSparklineTileProps {
  series: SparklineSeriesModel;
  strokeHex: string;
  accentTextClass: string;
  testIdPrefix: string;
  entranceDelayMs?: number;
}

const SVG_WIDTH = 196;
const SVG_HEIGHT = 44;
const PAD_X = 6;
const PAD_TOP = 5;
const PAD_BOTTOM = 13;
const ENTRANCE_EASE = [0.16, 1, 0.3, 1] as const;

function BrandHeartSparklineTile({
  series,
  strokeHex,
  accentTextClass,
  testIdPrefix,
  entranceDelayMs = 0,
}: BrandHeartSparklineTileProps) {
  const uid = useId().replace(/:/g, '');
  const linePathRef = useRef<SVGPathElement | null>(null);
  const areaPathRef = useRef<SVGPathElement | null>(null);
  const dotsGroupRef = useRef<SVGGElement | null>(null);
  const prevPopulatedRef = useRef<number | null>(null);
  const hasEnteredRef = useRef(false);

  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const prefersReducedMotion = Boolean(useReducedMotion());

  const innerWidth = SVG_WIDTH - PAD_X * 2;
  const innerHeight = SVG_HEIGHT - PAD_TOP - PAD_BOTTOM;
  const plotBottomY = PAD_TOP + innerHeight;

  const xScale = useMemo(
    () =>
      scalePoint<string>()
        .domain(series.points.map((p) => p.monthKey))
        .range([PAD_X, PAD_X + innerWidth])
        .padding(0.06),
    [series.points, innerWidth]
  );

  const yScale = useMemo(
    () => scaleLinear().domain(series.yDomain).range([plotBottomY, PAD_TOP]),
    [series.yDomain, plotBottomY]
  );

  const linePath = useMemo(() => {
    if (series.populatedCount < 2) return '';
    const gen = d3Line<SparklinePoint>()
      .defined((d) => d.value !== null)
      .x((d) => xScale(d.monthKey) ?? PAD_X)
      .y((d) => yScale(d.value as number))
      .curve(curveMonotoneX);
    return gen(series.points) ?? '';
  }, [series.points, series.populatedCount, xScale, yScale]);

  const areaPath = useMemo(() => {
    if (series.populatedCount < 2) return '';
    const gen = d3Area<SparklinePoint>()
      .defined((d) => d.value !== null)
      .x((d) => xScale(d.monthKey) ?? PAD_X)
      .y0(plotBottomY)
      .y1((d) => yScale(d.value as number))
      .curve(curveMonotoneX);
    return gen(series.points) ?? '';
  }, [series.points, series.populatedCount, xScale, yScale, plotBottomY]);

  // D3 exclusively owns SVG path `d`, initial entrance stroke draw & fade,
  // and smooth morph transitions on subsequent score updates.
  useEffect(() => {
    const lineEl = linePathRef.current;
    const areaEl = areaPathRef.current;
    const dotsEl = dotsGroupRef.current;

    if (!hasEnteredRef.current) {
      prevPopulatedRef.current = series.populatedCount;
      const rafId =
        typeof window !== 'undefined'
          ? window.requestAnimationFrame(() => {
              hasEnteredRef.current = true;
            })
          : 0;
      if (typeof window === 'undefined') {
        hasEnteredRef.current = true;
      }

      if (areaEl) {
        const areaSel = select(areaEl).interrupt().attr('d', areaPath);
        if (!prefersReducedMotion && areaPath) {
          areaSel
            .style('opacity', 0)
            .transition()
            .delay(entranceDelayMs + 90)
            .duration(380)
            .ease(easeCubicOut)
            .style('opacity', 1);
        } else {
          areaSel.style('opacity', 1);
        }
      }

      if (lineEl) {
        const lineSel = select(lineEl).interrupt().attr('d', linePath);
        if (!prefersReducedMotion && linePath && typeof lineEl.getTotalLength === 'function') {
          const totalLength = lineEl.getTotalLength();
          if (totalLength > 0) {
            lineSel
              .attr('stroke-dasharray', `${totalLength} ${totalLength}`)
              .attr('stroke-dashoffset', totalLength)
              .style('opacity', 0.25)
              .transition()
              .delay(entranceDelayMs + 40)
              .duration(440)
              .ease(easeCubicOut)
              .attr('stroke-dashoffset', 0)
              .style('opacity', 1)
              .on('end', () => {
                select(lineEl)
                  .attr('stroke-dasharray', null)
                  .attr('stroke-dashoffset', null);
              });
          } else {
            lineSel.style('opacity', 1);
          }
        } else {
          lineSel
            .attr('stroke-dasharray', null)
            .attr('stroke-dashoffset', null)
            .style('opacity', 1);
        }
      }

      if (dotsEl) {
        const dotsSel = select(dotsEl).interrupt();
        if (!prefersReducedMotion) {
          dotsSel
            .style('opacity', 0)
            .transition()
            .delay(entranceDelayMs + (series.populatedCount >= 2 ? 320 : 120))
            .duration(220)
            .ease(easeCubicOut)
            .style('opacity', 1);
        } else {
          dotsSel.style('opacity', 1);
        }
      }

      return () => {
        if (rafId && typeof window !== 'undefined') {
          window.cancelAnimationFrame(rafId);
        }
        if (areaEl) select(areaEl).interrupt();
        if (lineEl) select(lineEl).interrupt();
        if (dotsEl) select(dotsEl).interrupt();
      };
    }

    const canMorph =
      !prefersReducedMotion &&
      prevPopulatedRef.current !== null &&
      prevPopulatedRef.current === series.populatedCount &&
      series.populatedCount >= 2;
    const duration = canMorph ? 220 : 0;

    if (areaEl) {
      const sel = select(areaEl);
      if (duration > 0 && areaPath) {
        sel
          .style('opacity', 1)
          .transition()
          .duration(duration)
          .ease(easeCubicOut)
          .attr('d', areaPath);
      } else {
        sel.interrupt().style('opacity', 1).attr('d', areaPath);
      }
    }

    if (lineEl) {
      const sel = select(lineEl)
        .attr('stroke-dasharray', null)
        .attr('stroke-dashoffset', null)
        .style('opacity', 1);
      if (duration > 0 && linePath) {
        sel.transition().duration(duration).ease(easeCubicOut).attr('d', linePath);
      } else {
        sel.interrupt().attr('d', linePath);
      }
    }

    if (dotsEl) {
      select(dotsEl).interrupt().style('opacity', 1);
    }

    prevPopulatedRef.current = series.populatedCount;
  }, [linePath, areaPath, series.populatedCount, prefersReducedMotion, entranceDelayMs]);

  const latestPopulatedIndex = useMemo(() => {
    for (let i = series.points.length - 1; i >= 0; i -= 1) {
      if (series.points[i].value !== null) return i;
    }
    return series.points.length - 1;
  }, [series.points]);

  const activeIndex = hoveredIdx !== null ? hoveredIdx : latestPopulatedIndex;
  const activePoint = series.points[activeIndex] ?? null;
  const isScrubbing = hoveredIdx !== null;

  const displayValue = activePoint?.value ?? series.latestValue;
  const displayDelta = isScrubbing ? activePoint?.deltaMoM ?? null : series.netDelta;

  const deltaToneClass =
    displayDelta === null
      ? 'text-[#7A799B]'
      : displayDelta > 0.05
        ? 'text-[#167A4D]'
        : displayDelta < -0.05
          ? 'text-[#C22F2F]'
          : 'text-[#55547A]';

  const trendMeta = useMemo(() => getSparklineTrendMeta(series), [series]);

  const TrendArrowIcon =
    trendMeta.direction === 'up'
      ? ArrowUp
      : trendMeta.direction === 'down'
        ? ArrowDown
        : ArrowRight;

  const trendArrowClass =
    trendMeta.direction === 'up'
      ? 'text-[#167A4D] bg-[#EAF6F0]'
      : trendMeta.direction === 'down'
        ? 'text-[#C22F2F] bg-[#FDECEC]'
        : 'text-[#55547A] bg-[#F1F1F7]';

  const baselineY =
    series.startValue !== null ? yScale(series.startValue) : PAD_TOP + innerHeight / 2;

  const activeX = activePoint ? (xScale(activePoint.monthKey) ?? PAD_X) : null;
  const activeY =
    activePoint && activePoint.value !== null ? yScale(activePoint.value) : null;

  const populatedIndices = useMemo(
    () =>
      series.points
        .map((pt, idx) => (pt.value !== null ? idx : -1))
        .filter((idx) => idx >= 0),
    [series.points]
  );

  function handlePointerMove(e: React.MouseEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * SVG_WIDTH;
    let nearestIdx = latestPopulatedIndex;
    let minDist = Infinity;
    series.points.forEach((pt, idx) => {
      const px = xScale(pt.monthKey);
      if (px === undefined) return;
      const dist = Math.abs(svgX - px);
      if (dist < minDist) {
        minDist = dist;
        nearestIdx = idx;
      }
    });
    setHoveredIdx(nearestIdx);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (populatedIndices.length === 0) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const currentPos = populatedIndices.indexOf(activeIndex);
      const safePos = currentPos >= 0 ? currentPos : populatedIndices.length - 1;
      const nextPos =
        e.key === 'ArrowLeft'
          ? Math.max(0, safePos - 1)
          : Math.min(populatedIndices.length - 1, safePos + 1);
      setHoveredIdx(populatedIndices[nextPos]);
    } else if (e.key === 'Escape') {
      setHoveredIdx(null);
    }
  }

  const firstBucket = series.points[0];
  const lastBucket = series.points[series.points.length - 1];
  const shortWindow =
    firstBucket && lastBucket
      ? `${firstBucket.shortLabel}–${lastBucket.shortLabel}`
      : '6 mo';

  const ariaSummary = `${series.label}: ${
    series.latestValue !== null ? `${series.latestValue.toFixed(1)}${series.unitSuffix}` : 'No data'
  }, ${
    series.populatedCount >= 2
      ? `${formatSparklineDelta(series.netDelta, series.unitSuffix)} over ${series.windowLabel}`
      : 'Single-month baseline'
  }`;

  return (
    <motion.div
      role="group"
      tabIndex={0}
      aria-label={ariaSummary}
      data-testid={`${testIdPrefix}-sparkline-tile`}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: prefersReducedMotion ? 0 : 0.34,
        delay: prefersReducedMotion ? 0 : entranceDelayMs / 1000,
        ease: ENTRANCE_EASE,
      }}
      onKeyDown={handleKeyDown}
      onBlur={() => setHoveredIdx(null)}
      onMouseLeave={() => setHoveredIdx(null)}
      className="group w-full sm:w-[248px] py-2.5 sm:py-1.5 sm:px-2.5 rounded-lg transition-colors sm:hover:bg-[#FAFAFD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1B1464] space-y-1"
    >
      {/* Top compact header row: label + live/scrubbed tabular readout */}
      <div className="flex items-baseline justify-between gap-2.5">
        <div className="flex items-center gap-1 min-w-0">
          <span className="text-[11px] font-semibold text-[#55547A] whitespace-nowrap">
            {series.label}
          </span>
          <span aria-hidden="true" className="text-[#C7C6DB] text-[10px]">
            ·
          </span>
          <span
            data-testid={`${testIdPrefix}-sparkline-caption`}
            title={shortWindow}
            className="text-[11px] text-[#7A799B] tabular-nums whitespace-nowrap"
          >
            {isScrubbing && activePoint ? activePoint.shortLabel : '6m'}
          </span>
        </div>

        <div className="flex items-baseline gap-1.5 shrink-0">
          <span
            data-testid={`${testIdPrefix}-sparkline-value`}
            className={`font-mono text-sm font-bold tracking-tight tabular-nums leading-none ${accentTextClass}`}
          >
            {displayValue !== null ? `${displayValue.toFixed(1)}${series.unitSuffix}` : '—'}
          </span>
          <span
            data-testid={`${testIdPrefix}-sparkline-delta`}
            className={`font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${deltaToneClass}`}
          >
            {isScrubbing
              ? activePoint?.value === null
                ? 'No log'
                : displayDelta !== null
                  ? formatSparklineDelta(displayDelta, series.unitSuffix)
                  : 'Start'
              : series.populatedCount >= 2
                ? formatSparklineDelta(displayDelta, series.unitSuffix)
                : 'Base'}
          </span>
        </div>
      </div>

      {/* Primary D3 6-month trend sparkline canvas + 6-month directional trend arrow */}
      <div className="flex items-center gap-2">
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          role="img"
          aria-label={`${series.label} 6-month trend sparkline (${series.windowLabel})`}
          data-testid={`${testIdPrefix}-sparkline-svg`}
          onMouseMove={handlePointerMove}
          className="flex-1 min-w-0 h-[44px] block overflow-visible cursor-crosshair select-none"
        >
        <defs>
          <linearGradient id={`${uid}-grad`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeHex} stopOpacity={0.18} />
            <stop offset="100%" stopColor={strokeHex} stopOpacity={0.01} />
          </linearGradient>
        </defs>

        {/* Quiet start-of-window baseline guide */}
        <line
          x1={PAD_X}
          x2={SVG_WIDTH - PAD_X}
          y1={baselineY}
          y2={baselineY}
          stroke="#E4E4F2"
          strokeWidth={1}
          strokeDasharray="2 2.5"
        />

        {/* D3-managed gradient area & monotone curve */}
        <path
          ref={areaPathRef}
          data-testid={`${testIdPrefix}-sparkline-area`}
          fill={`url(#${uid}-grad)`}
        />
        <path
          ref={linePathRef}
          data-testid={`${testIdPrefix}-sparkline-path`}
          fill="none"
          stroke={strokeHex}
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Scrub vertical hairline */}
        {isScrubbing && activeX !== null && (
          <line
            x1={activeX}
            x2={activeX}
            y1={PAD_TOP - 1}
            y2={plotBottomY + 1}
            stroke="#C7C6DB"
            strokeWidth={1}
          />
        )}

        {/* Monthly Re-Check checkpoint dots & active anchor */}
        <g ref={dotsGroupRef}>
          {series.points.map((pt, idx) => {
            if (pt.value === null || idx === activeIndex) return null;
            const cx = xScale(pt.monthKey) ?? PAD_X;
            const cy = yScale(pt.value);
            const isCarried = pt.source === 'carried';
            return (
              <circle
                key={pt.monthKey}
                cx={cx}
                cy={cy}
                r={isCarried ? 1.2 : idx === 0 ? 2 : 1.65}
                fill="#FFFFFF"
                stroke={strokeHex}
                strokeWidth={isCarried ? 0.9 : 1.2}
                opacity={isCarried ? 0.45 : isScrubbing ? 0.9 : 0.72}
              />
            );
          })}

          {activeX !== null && activeY !== null && (
            <g>
              <circle
                cx={activeX}
                cy={activeY}
                r={isScrubbing ? 4.8 : 3.8}
                fill={strokeHex}
                opacity={0.18}
              />
              <circle
                cx={activeX}
                cy={activeY}
                r={isScrubbing ? 2.8 : 2.5}
                fill={strokeHex}
                stroke="#FFFFFF"
                strokeWidth={1.25}
                data-testid={`${testIdPrefix}-sparkline-dot`}
              />
            </g>
          )}
        </g>

        {/* Quiet 6-month axis anchors (start & end month labels) */}
        {firstBucket && lastBucket && (
          <g className="font-mono text-[8.5px] fill-[#8B8AA8] tabular-nums">
            <text x={PAD_X} y={SVG_HEIGHT - 1} textAnchor="start">
              {firstBucket.shortLabel}
              {series.startValue !== null && !isScrubbing
                ? ` ${series.startValue.toFixed(0)}${series.unitSuffix}`
                : ''}
            </text>
            {isScrubbing && activePoint && (
              <text
                x={SVG_WIDTH / 2}
                y={SVG_HEIGHT - 1}
                textAnchor="middle"
                className="fill-[#17163F] font-semibold"
              >
                {activePoint.fullLabel}
              </text>
            )}
            <text x={SVG_WIDTH - PAD_X} y={SVG_HEIGHT - 1} textAnchor="end">
              {lastBucket.shortLabel}
            </text>
          </g>
        )}
        </svg>

        <span
          role="img"
          aria-label={trendMeta.ariaLabel}
          title={trendMeta.tooltip}
          data-testid={`${testIdPrefix}-sparkline-trend-arrow`}
          data-direction={trendMeta.direction}
          className={`mb-2.5 inline-flex items-center justify-center w-6 h-6 rounded-md shrink-0 transition-colors ${trendArrowClass}`}
        >
          <TrendArrowIcon className="w-3.5 h-3.5 stroke-[2.25]" aria-hidden="true" />
        </span>
      </div>
    </motion.div>
  );
}

interface BrandHeartHeaderSparklinesProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
}

export function BrandHeartHeaderSparklines({
  workspace,
  score,
}: BrandHeartHeaderSparklinesProps) {
  const bundle = useMemo(
    () =>
      buildBrandHeartSparklines({
        workspace,
        score,
        monthsCount: 6,
      }),
    [workspace, score]
  );

  return (
    <div
      data-testid="brand-heart-header-sparklines"
      aria-label={`6-month score trends (${bundle.windowLabel})`}
      className="grid grid-cols-1 sm:grid-cols-2 items-center divide-y divide-[#ECECF5] sm:divide-y-0 sm:divide-x sm:divide-[#ECECF5] border-t xl:border-t-0 border-[#ECECF5] pt-2 xl:pt-0 shrink-0"
    >
      <div className="sm:pr-3">
        <BrandHeartSparklineTile
          series={bundle.ibe}
          strokeHex="#1B1464"
          accentTextClass="text-[#17163F]"
          testIdPrefix="heart-ibe"
          entranceDelayMs={0}
        />
      </div>
      <div className="sm:pl-3">
        <BrandHeartSparklineTile
          series={bundle.truth}
          strokeHex="#167A4D"
          accentTextClass="text-[#167A4D]"
          testIdPrefix="heart-truth"
          entranceDelayMs={90}
        />
      </div>
    </div>
  );
}
