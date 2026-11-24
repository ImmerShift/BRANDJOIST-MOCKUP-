import React, { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ChevronDown, Map as MapIcon } from 'lucide-react';
import {
  computeMinimapViewportRect,
  D3_CANVAS_VIEWBOX,
  formatZoomPercent,
  isZoomIdentity,
  type AutoLayoutMode,
  type D3BrandLink,
  type D3BrandNode,
  type PillarClusterGroup,
  type ZoomTransformLike,
} from '../domain/brandMapD3';
import type { PartState, PillarId } from '../domain/types';

export interface BrandMapMiniMapHandle {
  syncLivePositions: (
    nodes: ReadonlyArray<Pick<D3BrandNode, 'id' | 'x' | 'y'>>,
    clusters: ReadonlyArray<PillarClusterGroup>
  ) => void;
  syncLiveTransform: (transform: ZoomTransformLike) => void;
}

interface BrandMapMiniMapProps {
  nodes: ReadonlyArray<D3BrandNode>;
  links: ReadonlyArray<D3BrandLink>;
  clusters: ReadonlyArray<PillarClusterGroup>;
  layoutMode: AutoLayoutMode;
  zoomState: ZoomTransformLike;
  svgPixelSize: { width: number; height: number } | null;
  selectedPillarId: PillarId;
  selectedItemId: string | null;
  hoveredNodeId: string | null;
  searchMatchedNodeIds: ReadonlySet<string>;
  hasActiveSearch: boolean;
  onNavigateToWorldPoint: (worldX: number, worldY: number, animate: boolean) => void;
}

const MINIMAP_PART_FILL: Record<PartState, string> = {
  proven: '#167A4D',
  claimed: '#5F5E78',
  missing: '#D64545',
  expired: '#D98200',
  not_for_us: '#C5C4D8',
};

const MINIMAP_FORCE_COLOR: Record<string, string> = {
  perception: '#4338B8',
  experience: '#E4551F',
  trust: '#0079C8',
  growth: '#B97A00',
};

const MINIMAP_CLUSTER_FILL: Record<string, string> = {
  perception: 'rgba(67, 56, 184, 0.11)',
  experience: 'rgba(228, 85, 31, 0.11)',
  trust: 'rgba(0, 121, 200, 0.11)',
  growth: 'rgba(185, 122, 0, 0.12)',
};

export const BrandMapMiniMap = forwardRef<BrandMapMiniMapHandle, BrandMapMiniMapProps>(
  function BrandMapMiniMap(
    {
      nodes,
      links,
      clusters,
      layoutMode,
      zoomState,
      svgPixelSize,
      selectedPillarId,
      selectedItemId,
      hoveredNodeId,
      searchMatchedNodeIds,
      hasActiveSearch,
      onNavigateToWorldPoint,
    },
    ref
  ) {
    const [isCollapsed, setIsCollapsed] = useState(false);
    const minimapSvgRef = useRef<SVGSVGElement | null>(null);
    const viewportRectRef = useRef<SVGRectElement | null>(null);
    const isDraggingRef = useRef(false);

    const svgPixelSizeRef = useRef(svgPixelSize);
    svgPixelSizeRef.current = svgPixelSize;

    const viewportRect = useMemo(
      () => computeMinimapViewportRect(zoomState, svgPixelSize),
      [zoomState, svgPixelSize]
    );

    const zoomAtIdentity = isZoomIdentity(zoomState);

    // Imperative 60fps sync for node drags, d3-force layout ticks, and live zoom frames
    useImperativeHandle(
      ref,
      () => ({
        syncLivePositions(liveNodes, liveClusters) {
          const svg = minimapSvgRef.current;
          if (!svg) return;

          for (const node of liveNodes) {
            const dot = svg.querySelector<SVGCircleElement>(`[data-minimap-node="${node.id}"]`);
            if (dot) {
              dot.setAttribute('cx', node.x.toFixed(1));
              dot.setAttribute('cy', node.y.toFixed(1));
            }
          }

          for (const cluster of liveClusters) {
            const hull = svg.querySelector<SVGCircleElement>(
              `[data-minimap-cluster="${cluster.pillarId}"]`
            );
            if (hull) {
              hull.setAttribute('cx', cluster.cx.toFixed(1));
              hull.setAttribute('cy', cluster.cy.toFixed(1));
              hull.setAttribute('r', cluster.radius.toFixed(1));
            }
          }
        },
        syncLiveTransform(transform) {
          const rectEl = viewportRectRef.current;
          if (!rectEl) return;
          const next = computeMinimapViewportRect(transform, svgPixelSizeRef.current);
          rectEl.setAttribute('x', String(next.clampedX));
          rectEl.setAttribute('y', String(next.clampedY));
          rectEl.setAttribute('width', String(next.clampedWidth));
          rectEl.setAttribute('height', String(next.clampedHeight));
          rectEl.setAttribute('data-vp-x', next.clampedX.toFixed(1));
          rectEl.setAttribute('data-vp-y', next.clampedY.toFixed(1));
          rectEl.setAttribute('data-vp-width', next.clampedWidth.toFixed(1));
          rectEl.setAttribute('data-vp-height', next.clampedHeight.toFixed(1));
          rectEl.setAttribute('data-vp-center-x', next.centerX.toFixed(1));
          rectEl.setAttribute('data-vp-center-y', next.centerY.toFixed(1));
        },
      }),
      []
    );

    const pillarSpokes = useMemo(
      () => links.filter((l) => l.kind === 'pillar_spoke'),
      [links]
    );
    const depLinks = useMemo(
      () => links.filter((l) => l.kind === 'dependency'),
      [links]
    );

    function clientPointToWorld(clientX: number, clientY: number) {
      const svg = minimapSvgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const ratioX = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const ratioY = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      return {
        x: D3_CANVAS_VIEWBOX.minX + ratioX * D3_CANVAS_VIEWBOX.width,
        y: D3_CANVAS_VIEWBOX.minY + ratioY * D3_CANVAS_VIEWBOX.height,
      };
    }

    function handlePointerDown(e: React.PointerEvent<SVGSVGElement>) {
      e.stopPropagation();
      isDraggingRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = clientPointToWorld(e.clientX, e.clientY);
      if (pt) {
        onNavigateToWorldPoint(pt.x, pt.y, true);
      }
    }

    function handlePointerMove(e: React.PointerEvent<SVGSVGElement>) {
      if (!isDraggingRef.current) return;
      e.stopPropagation();
      const pt = clientPointToWorld(e.clientX, e.clientY);
      if (pt) {
        onNavigateToWorldPoint(pt.x, pt.y, false);
      }
    }

    function handlePointerUp(e: React.PointerEvent<SVGSVGElement>) {
      if (!isDraggingRef.current) return;
      e.stopPropagation();
      isDraggingRef.current = false;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }

    const { minX, minY, width, height, cx, cy } = D3_CANVAS_VIEWBOX;

    return (
      <div
        data-testid="d3-minimap"
        data-collapsed={isCollapsed ? 'true' : 'false'}
        data-visible-percent={viewportRect.visiblePercent}
        className="absolute bottom-2.5 left-2.5 z-20 rounded-lg bg-white/95 backdrop-blur-xs border border-[#D9D9E7] shadow-xs overflow-hidden select-none"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Compact Header Strip */}
        <div className="flex items-center justify-between gap-1.5 px-1.5 py-0.5 border-b border-[#ECECF5] bg-[#FAFAFD]">
          <div className="inline-flex items-center gap-1 min-w-0">
            <MapIcon className="w-2.5 h-2.5 text-[#1B1464] shrink-0" aria-hidden="true" />
            <span className="text-[10px] font-semibold text-[#17163F] whitespace-nowrap">
              Mini-Map
            </span>
            {!isCollapsed && (
              <span
                data-testid="d3-minimap-zoom-badge"
                className="font-mono text-[9px] font-semibold text-[#55547A] tabular-nums"
              >
                {zoomAtIdentity ? '100%' : formatZoomPercent(zoomState.k)}
              </span>
            )}
          </div>

          <button
            type="button"
            data-testid="d3-minimap-toggle"
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? 'Expand Mini-Map' : 'Collapse Mini-Map'}
            title={isCollapsed ? 'Expand Mini-Map' : 'Collapse Mini-Map'}
            onClick={() => setIsCollapsed((prev) => !prev)}
            className="p-0.5 rounded text-[#55547A] hover:text-[#1B1464] hover:bg-[#EEF0FA] transition-colors"
          >
            <ChevronDown
              className={`w-3 h-3 transition-transform ${isCollapsed ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Real-Time Interactive Thumbnail SVG */}
        {!isCollapsed && (
          <div className="p-1 bg-[#FAFAFD]">
            <svg
              ref={minimapSvgRef}
              data-testid="d3-minimap-svg"
              width={106}
              height={100}
              viewBox={`${minX} ${minY} ${width} ${height}`}
              role="img"
              aria-label={`Brand Map Mini-Map showing ${viewportRect.visiblePercent}% of the canvas. Click or drag to pan viewport.`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="block rounded border border-[#E6E6F2] bg-white cursor-crosshair touch-none"
            >
              {/* Reference Ring in Circular Mode */}
              {layoutMode === 'circular' && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={295}
                  fill="none"
                  stroke="#E8E8F4"
                  strokeWidth={4}
                  strokeDasharray="10 10"
                />
              )}

              {/* Pillar Cluster Enclosures in Cluster Mode */}
              {layoutMode === 'cluster' &&
                clusters.map((cluster) => (
                  <circle
                    key={cluster.pillarId}
                    data-minimap-cluster={cluster.pillarId}
                    cx={cluster.cx}
                    cy={cluster.cy}
                    r={cluster.radius}
                    fill={MINIMAP_CLUSTER_FILL[cluster.force] ?? 'rgba(27, 20, 100, 0.08)'}
                    stroke={
                      cluster.pillarId === selectedPillarId
                        ? MINIMAP_FORCE_COLOR[cluster.force] ?? '#1B1464'
                        : 'rgba(130, 130, 170, 0.35)'
                    }
                    strokeWidth={cluster.pillarId === selectedPillarId ? 5 : 3}
                  />
                ))}

              {/* Heart -> Pillar Structural Spokes */}
              {pillarSpokes.map((link) => (
                <line
                  key={link.id}
                  x1={link.sourceX}
                  y1={link.sourceY}
                  x2={link.targetX}
                  y2={link.targetY}
                  stroke={link.pillarId === selectedPillarId ? '#9C9EC4' : '#E2E2F0'}
                  strokeWidth={3}
                />
              ))}

              {/* Cross-Pillar Joist Dependency Arcs */}
              {depLinks.map((link) => (
                <line
                  key={link.id}
                  x1={link.sourceX}
                  y1={link.sourceY}
                  x2={link.targetX}
                  y2={link.targetY}
                  stroke="#D98200"
                  strokeWidth={4}
                  strokeDasharray="10 6"
                  opacity={0.8}
                />
              ))}

              {/* Seed Part Nodes (85) */}
              {nodes
                .filter((n) => n.kind === 'part')
                .map((n) => {
                  const isHighlighted =
                    n.id === selectedItemId ||
                    n.id === hoveredNodeId ||
                    (hasActiveSearch && searchMatchedNodeIds.has(n.id));
                  return (
                    <circle
                      key={n.id}
                      data-minimap-node={n.id}
                      cx={n.x}
                      cy={n.y}
                      r={isHighlighted ? 11 : 6.5}
                      fill={
                        isHighlighted
                          ? '#F15A24'
                          : MINIMAP_PART_FILL[n.state ?? 'missing']
                      }
                      opacity={
                        hasActiveSearch && !searchMatchedNodeIds.has(n.id) ? 0.25 : 0.92
                      }
                    />
                  );
                })}

              {/* Pillar Hub Nodes (8) */}
              {nodes
                .filter((n) => n.kind === 'pillar')
                .map((n) => {
                  const isSelected = n.pillarId === selectedPillarId;
                  const isMatched = hasActiveSearch && searchMatchedNodeIds.has(n.id);
                  return (
                    <circle
                      key={n.id}
                      data-minimap-node={n.id}
                      cx={n.x}
                      cy={n.y}
                      r={isSelected || isMatched ? 17 : 14}
                      fill="#FFFFFF"
                      stroke={
                        isMatched
                          ? '#F15A24'
                          : MINIMAP_FORCE_COLOR[n.force ?? 'perception'] ?? '#1B1464'
                      }
                      strokeWidth={isSelected || isMatched ? 7 : 5}
                    />
                  );
                })}

              {/* Brand Heart Center Hub (1) */}
              {nodes
                .filter((n) => n.kind === 'heart')
                .map((n) => (
                  <circle
                    key={n.id}
                    data-minimap-node={n.id}
                    cx={n.x}
                    cy={n.y}
                    r={28}
                    fill="#1B1464"
                    stroke="#FFFFFF"
                    strokeWidth={5}
                  />
                ))}

              {/* Real-Time Viewport Position Frame */}
              <rect
                ref={viewportRectRef}
                data-testid="d3-minimap-viewport"
                data-vp-x={viewportRect.clampedX.toFixed(1)}
                data-vp-y={viewportRect.clampedY.toFixed(1)}
                data-vp-width={viewportRect.clampedWidth.toFixed(1)}
                data-vp-height={viewportRect.clampedHeight.toFixed(1)}
                data-vp-center-x={viewportRect.centerX.toFixed(1)}
                data-vp-center-y={viewportRect.centerY.toFixed(1)}
                x={viewportRect.clampedX}
                y={viewportRect.clampedY}
                width={viewportRect.clampedWidth}
                height={viewportRect.clampedHeight}
                rx={14}
                fill={zoomAtIdentity ? 'rgba(27, 20, 100, 0.04)' : 'rgba(27, 20, 100, 0.12)'}
                stroke={zoomAtIdentity ? 'rgba(27, 20, 100, 0.48)' : '#1B1464'}
                strokeWidth={zoomAtIdentity ? 7 : 10}
                strokeDasharray={zoomAtIdentity ? '18 10' : undefined}
                pointerEvents="none"
              />
            </svg>
          </div>
        )}
      </div>
    );
  }
);
