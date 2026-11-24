import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import {
  ArrowRight,
  CheckCircle2,
  CircleDot,
  Eye,
  Heart,
  LayoutGrid,
  LocateFixed,
  MinusCircle,
  Move,
  Network,
  Pencil,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildBrandMapD3Graph,
  buildDependencyArcPath,
  clampNodePosition,
  computeCenterViewTransform,
  computeContextMenuPosition,
  computeFocusNodeTransform,
  computeHoverNeighborhood,
  computeLayoutTargets,
  computePillarClusters,
  computeZoomTransformForMinimapPoint,
  D3_CANVAS_VIEWBOX,
  D3_ZOOM_MAX,
  D3_ZOOM_MIN,
  D3_ZOOM_STEP,
  formatZoomPercent,
  getNodeContextActions,
  isZoomIdentity,
  type AutoLayoutMode,
  type D3BrandLink,
  type D3BrandNode,
  type ForceLayoutSimNode,
  type NodeContextActionId,
  type NodePosition,
  type PillarClusterGroup,
} from '../domain/brandMapD3';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  PartState,
  PillarId,
} from '../domain/types';
import { BrandMapMiniMap, type BrandMapMiniMapHandle } from './BrandMapMiniMap';

export interface FocusNodeRequest {
  nodeId: string;
  seq: number;
}

interface BrandMapD3CanvasProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  partStates: Record<string, PartState>;
  stateFilter: PartState | 'all';
  selectedPillarId: PillarId;
  selectedItemId: string | null;
  hoveredNodeId?: string | null;
  onHoverNode?: (nodeId: string | null) => void;
  searchQuery?: string;
  searchMatchedNodeIds?: ReadonlySet<string>;
  focusedNodeRequest?: FocusNodeRequest | null;
  resetViewSignal?: number;
  autoLayoutSignal?: number;
  layoutMode?: AutoLayoutMode;
  onLayoutModeChange?: (mode: AutoLayoutMode) => void;
  onAutoLayoutRunningChange?: (running: boolean) => void;
  onZoomStatusChange?: (isCentered: boolean, zoomPercent: string) => void;
  onSelectPillar: (pillarId: PillarId) => void;
  onSelectPart: (pillarId: PillarId, itemId: string) => void;
  onEditItem?: (pillarId: PillarId, itemId: string) => void;
  onToggleNotForUs?: (itemId: string) => void;
  onViewMission?: (pillarId: PillarId, itemId?: string) => void;
  onOpenBrandHeart?: () => void;
}

const PART_STATE_STYLE: Record<PartState, { fill: string; stroke: string; label: string }> = {
  proven: { fill: '#167A4D', stroke: '#0F5C39', label: 'Proven' },
  claimed: { fill: '#5F5E78', stroke: '#45445C', label: 'Claimed' },
  missing: { fill: '#FFFFFF', stroke: '#C22F2F', label: 'Missing' },
  expired: { fill: '#FBB03B', stroke: '#8A5A00', label: 'Expired' },
  not_for_us: { fill: '#E8E8F2', stroke: '#9E9DB8', label: 'Not for us' },
};

const FORCE_COLOR: Record<string, string> = {
  perception: '#4338B8',
  experience: '#E4551F',
  trust: '#0079C8',
  growth: '#B97A00',
};

const CLUSTER_STYLE: Record<string, { fill: string; stroke: string; label: string }> = {
  perception: {
    fill: 'rgba(67, 56, 184, 0.055)',
    stroke: 'rgba(67, 56, 184, 0.36)',
    label: '#322896',
  },
  experience: {
    fill: 'rgba(228, 85, 31, 0.055)',
    stroke: 'rgba(228, 85, 31, 0.36)',
    label: '#B83E10',
  },
  trust: {
    fill: 'rgba(0, 121, 200, 0.055)',
    stroke: 'rgba(0, 121, 200, 0.36)',
    label: '#005C99',
  },
  growth: {
    fill: 'rgba(185, 122, 0, 0.06)',
    stroke: 'rgba(185, 122, 0, 0.38)',
    label: '#8A5A00',
  },
};

const PILLAR_NODE_COMPACT_LABEL: Record<PillarId, string> = {
  core_story: 'Story',
  visual_identity: 'Visual',
  product_experience: 'Product',
  market_plan: 'Market',
  technology: 'Tech',
  brand_activation: 'Activate',
  team_branding: 'Team',
  security_trust: 'Trust',
};

interface HoverCardState {
  title: string;
  subtitle: string;
  badge?: string;
  connectionsLabel?: string;
}

interface NodeContextMenuState {
  nodeId: string;
  left: number;
  top: number;
}

export function BrandMapD3Canvas({
  workspace,
  score,
  partStates,
  stateFilter,
  selectedPillarId,
  selectedItemId,
  hoveredNodeId,
  onHoverNode,
  searchQuery = '',
  searchMatchedNodeIds,
  focusedNodeRequest = null,
  resetViewSignal = 0,
  autoLayoutSignal = 0,
  layoutMode,
  onLayoutModeChange,
  onAutoLayoutRunningChange,
  onZoomStatusChange,
  onSelectPillar,
  onSelectPart,
  onEditItem,
  onToggleNotForUs,
  onViewMission,
  onOpenBrandHeart,
}: BrandMapD3CanvasProps) {
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const minimapRef = useRef<BrandMapMiniMapHandle | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const zoomTransformRef = useRef<d3.ZoomTransform>(d3.zoomIdentity);
  const liveNodesMapRef = useRef<Map<string, D3BrandNode>>(new Map());
  const applyVisualStylesRef = useRef<
    | ((
        hoveredId: string | null,
        searchIds: ReadonlySet<string>,
        hasActiveSearch: boolean,
        focusedId: string | null
      ) => void)
    | null
  >(null);
  const simulationRef = useRef<d3.Simulation<ForceLayoutSimNode, undefined> | null>(null);
  const runLiveAutoLayoutRef = useRef<((mode: AutoLayoutMode) => void) | null>(null);
  const lastNodeClickTsRef = useRef<number>(0);

  const [positionOverrides, setPositionOverrides] = useState<Record<string, NodePosition>>({});
  const [manuallyMovedIds, setManuallyMovedIds] = useState<Record<string, true>>({});
  const [internalLayoutMode, setInternalLayoutMode] = useState<AutoLayoutMode>('cluster');
  const [renderedLayoutMode, setRenderedLayoutMode] = useState<AutoLayoutMode>(
    layoutMode ?? 'cluster'
  );
  const [isAutoLayoutRunning, setIsAutoLayoutRunning] = useState(false);
  const [autoLayoutRuns, setAutoLayoutRuns] = useState(0);
  const [internalHoveredNodeId, setInternalHoveredNodeId] = useState<string | null>(null);
  const [activeDragNodeId, setActiveDragNodeId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<NodeContextMenuState | null>(null);
  const [zoomState, setZoomState] = useState({ x: 0, y: 0, k: 1 });
  const [svgPixelSize, setSvgPixelSize] = useState<{ width: number; height: number } | null>(null);
  const [isPanning, setIsPanning] = useState(false);

  const resolvedLayoutMode: AutoLayoutMode = layoutMode ?? internalLayoutMode;
  const layoutModeRef = useRef<AutoLayoutMode>(resolvedLayoutMode);
  layoutModeRef.current = resolvedLayoutMode;

  // Observe rendered SVG pixel dimensions so the Mini-Map viewport indicator matches exact aspect ratio
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSvgPixelSize((prev) =>
          prev &&
          Math.abs(prev.width - rect.width) < 1 &&
          Math.abs(prev.height - rect.height) < 1
            ? prev
            : { width: Math.round(rect.width), height: Math.round(rect.height) }
        );
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const manuallyMovedRef = useRef<Record<string, true>>(manuallyMovedIds);
  manuallyMovedRef.current = manuallyMovedIds;

  const normalizedSearchQuery = searchQuery.trim();
  const hasActiveSearch = normalizedSearchQuery.length > 0;
  const resolvedSearchMatches = useMemo<ReadonlySet<string>>(
    () => searchMatchedNodeIds ?? new Set<string>(),
    [searchMatchedNodeIds]
  );
  const focusedNodeId = focusedNodeRequest?.nodeId ?? null;

  const isHoverControlled = hoveredNodeId !== undefined;
  const resolvedHoveredNodeId = isHoverControlled ? hoveredNodeId : internalHoveredNodeId;
  const effectiveHoveredNodeId = activeDragNodeId ?? contextMenu?.nodeId ?? resolvedHoveredNodeId;
  const visualStateRef = useRef({
    hoveredId: effectiveHoveredNodeId,
    searchIds: resolvedSearchMatches,
    hasActiveSearch,
    focusedId: focusedNodeId,
  });
  visualStateRef.current = {
    hoveredId: effectiveHoveredNodeId,
    searchIds: resolvedSearchMatches,
    hasActiveSearch,
    focusedId: focusedNodeId,
  };

  // Reset custom layout, context menu & zoom overrides if the user switches to a different workspace
  const workspaceIdRef = useRef(workspace.id);
  useEffect(() => {
    if (workspaceIdRef.current !== workspace.id) {
      workspaceIdRef.current = workspace.id;
      simulationRef.current?.stop();
      simulationRef.current = null;
      setIsAutoLayoutRunning(false);
      onAutoLayoutRunningChange?.(false);
      setPositionOverrides({});
      setManuallyMovedIds({});
      setInternalLayoutMode('cluster');
      setRenderedLayoutMode('cluster');
      onLayoutModeChange?.('cluster');
      setContextMenu(null);
      zoomTransformRef.current = d3.zoomIdentity;
      setZoomState({ x: 0, y: 0, k: 1 });
    }
  }, [workspace.id, onAutoLayoutRunningChange, onLayoutModeChange]);

  // Dismiss context menu cleanly on Escape
  useEffect(() => {
    if (!contextMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu]);

  // Keep latest callbacks in ref so D3 drag/click/hover/force handlers never go stale
  const callbacksRef = useRef({
    onSelectPillar,
    onSelectPart,
    onZoomStatusChange,
    onHoverNode,
    onLayoutModeChange,
    onAutoLayoutRunningChange,
    isHoverControlled,
  });
  callbacksRef.current = {
    onSelectPillar,
    onSelectPart,
    onZoomStatusChange,
    onHoverNode,
    onLayoutModeChange,
    onAutoLayoutRunningChange,
    isHoverControlled,
  };

  const graph = useMemo(
    () => buildBrandMapD3Graph(workspace, score, partStates, positionOverrides, renderedLayoutMode),
    [workspace, score, partStates, positionOverrides, renderedLayoutMode]
  );

  const hoverNeighborhood = useMemo(
    () => computeHoverNeighborhood(effectiveHoveredNodeId, graph.links),
    [effectiveHoveredNodeId, graph.links]
  );

  const hoverCard = useMemo<HoverCardState | null>(() => {
    if (!effectiveHoveredNodeId) return null;
    const node = graph.nodes.find((n) => n.id === effectiveHoveredNodeId);
    if (!node) return null;
    const neighborCount = hoverNeighborhood.neighborNodeIds.size;
    const depCount = hoverNeighborhood.dependencyNeighborIds.size;
    const connectionsLabel =
      depCount > 0
        ? `${neighborCount} linked (${depCount} joist ${depCount === 1 ? 'arc' : 'arcs'})`
        : `${neighborCount} ${neighborCount === 1 ? 'linked node' : 'linked nodes'}`;

    if (node.kind === 'part' && node.state) {
      return {
        title: node.label,
        subtitle: node.subLabel ?? '',
        badge: PART_STATE_STYLE[node.state].label,
        connectionsLabel,
      };
    }
    if (node.kind === 'pillar') {
      return {
        title: node.label,
        subtitle: `${node.subLabel ?? ''} pts · Pillar hub`,
        connectionsLabel,
      };
    }
    return {
      title: node.label,
      subtitle: node.subLabel ?? '',
      connectionsLabel,
    };
  }, [effectiveHoveredNodeId, graph.nodes, hoverNeighborhood]);

  const repositionedCount = Object.keys(manuallyMovedIds).length;
  const zoomIsIdentity = isZoomIdentity(zoomState);

  useEffect(() => {
    callbacksRef.current.onZoomStatusChange?.(zoomIsIdentity, formatZoomPercent(zoomState.k));
  }, [zoomIsIdentity, zoomState.k]);

  function handleZoomIn() {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).transition().duration(180).call(zoom.scaleBy, D3_ZOOM_STEP);
  }

  function handleZoomOut() {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    d3.select(svgEl).transition().duration(180).call(zoom.scaleBy, 1 / D3_ZOOM_STEP);
  }

  function handleResetZoom() {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    const target = computeCenterViewTransform(graph.nodes);
    const nextTransform = d3.zoomIdentity.translate(target.x, target.y).scale(target.k);
    d3.select(svgEl).transition().duration(200).call(zoom.transform, nextTransform);
  }

  function handleNavigateFromMinimap(worldX: number, worldY: number, animate: boolean) {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    const currentK = zoomTransformRef.current.k;
    const target = computeZoomTransformForMinimapPoint(worldX, worldY, currentK);
    const nextTransform = d3.zoomIdentity.translate(target.x, target.y).scale(target.k);
    const sel = d3.select(svgEl).interrupt();
    if (animate) {
      sel.transition().duration(180).call(zoom.transform, nextTransform);
    } else {
      sel.call(zoom.transform, nextTransform);
    }
  }

  const contextMenuNode = useMemo(
    () => (contextMenu ? graph.nodes.find((n) => n.id === contextMenu.nodeId) ?? null : null),
    [contextMenu, graph.nodes]
  );

  const contextMenuActions = useMemo(
    () => (contextMenuNode ? getNodeContextActions(contextMenuNode) : []),
    [contextMenuNode]
  );

  function openContextMenuForElement(nodeEl: SVGGElement, node: D3BrandNode) {
    const wrapperEl = canvasWrapperRef.current;
    if (!wrapperEl) return;
    const wrapperRect = wrapperEl.getBoundingClientRect();
    const nodeRect = nodeEl.getBoundingClientRect();
    const anchorX = nodeRect.left + nodeRect.width / 2 - wrapperRect.left;
    const anchorY = nodeRect.top + nodeRect.height / 2 - wrapperRect.top;
    const pos = computeContextMenuPosition(
      anchorX,
      anchorY,
      wrapperRect.width,
      wrapperRect.height
    );
    lastNodeClickTsRef.current = performance.now();
    setContextMenu({
      nodeId: node.id,
      left: pos.left,
      top: pos.top,
    });
  }

  function handleContextAction(actionId: NodeContextActionId) {
    if (!contextMenuNode) return;
    const node = contextMenuNode;
    setContextMenu(null);

    if (actionId === 'edit_item' && node.kind === 'part' && node.pillarId && node.itemId) {
      if (onEditItem) {
        onEditItem(node.pillarId, node.itemId);
      } else {
        onViewMission?.(node.pillarId, node.itemId);
      }
      return;
    }

    if (actionId === 'view_mission') {
      if (node.kind === 'part' && node.pillarId && node.itemId) {
        onViewMission?.(node.pillarId, node.itemId);
      } else if (node.kind === 'pillar' && node.pillarId) {
        onViewMission?.(node.pillarId);
      }
      return;
    }

    if (actionId === 'toggle_not_for_us' && node.kind === 'part' && node.itemId) {
      onToggleNotForUs?.(node.itemId);
      return;
    }

    if (actionId === 'inspect_pillar' && node.kind === 'pillar' && node.pillarId) {
      onSelectPillar(node.pillarId);
      return;
    }

    if (actionId === 'open_heart') {
      onOpenBrandHeart?.();
      return;
    }

    if (actionId === 'center_map') {
      handleResetZoom();
      return;
    }

    if (actionId === 'reset_node_position') {
      setManuallyMovedIds((prev) => {
        const next = { ...prev };
        delete next[node.id];
        return next;
      });
      setPositionOverrides((prev) => {
        const next = { ...prev };
        delete next[node.id];
        return next;
      });
    }
  }

  function handleSelectLayoutMode(nextMode: AutoLayoutMode) {
    layoutModeRef.current = nextMode;
    setInternalLayoutMode(nextMode);
    callbacksRef.current.onLayoutModeChange?.(nextMode);
    runLiveAutoLayoutRef.current?.(nextMode);
  }

  function handleResetLayout() {
    simulationRef.current?.stop();
    simulationRef.current = null;
    setIsAutoLayoutRunning(false);
    callbacksRef.current.onAutoLayoutRunningChange?.(false);
    setContextMenu(null);
    setManuallyMovedIds({});
    setPositionOverrides({});
    if (repositionedCount === 0 && layoutModeRef.current !== 'cluster') {
      layoutModeRef.current = 'cluster';
      setInternalLayoutMode('cluster');
      setRenderedLayoutMode('cluster');
      callbacksRef.current.onLayoutModeChange?.('cluster');
    }
  }

  // Respond when parent BrandMapView's "Center Map" button is clicked
  const lastResetSignalRef = useRef(resetViewSignal);
  useEffect(() => {
    if (resetViewSignal !== lastResetSignalRef.current) {
      lastResetSignalRef.current = resetViewSignal;
      setContextMenu(null);
      handleResetZoom();
    }
  }, [resetViewSignal]);

  // Respond when parent BrandMapView's "Auto-Layout" button is clicked
  const lastAutoLayoutSignalRef = useRef(autoLayoutSignal);
  useEffect(() => {
    if (autoLayoutSignal !== lastAutoLayoutSignalRef.current) {
      lastAutoLayoutSignalRef.current = autoLayoutSignal;
      runLiveAutoLayoutRef.current?.(layoutModeRef.current);
    }
  }, [autoLayoutSignal]);

  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const { cx, cy, minX, minY, width, height } = D3_CANVAS_VIEWBOX;

    // SVG defs: directional arrow marker for Joist dependency edges
    const defs = svg.append('defs');
    defs
      .append('marker')
      .attr('id', 'bj-dep-arrow')
      .attr('viewBox', '0 -5 10 10')
      .attr('refX', 15)
      .attr('refY', 0)
      .attr('markerWidth', 6)
      .attr('markerHeight', 6)
      .attr('orient', 'auto')
      .append('path')
      .attr('d', 'M0,-4.5L9,0L0,4.5Z')
      .attr('fill', '#D98200');

    // Zoomable/Pannable root group preserving current transform across re-renders
    const viewportGroup = svg
      .append('g')
      .attr('class', 'bj-zoom-viewport')
      .attr('transform', zoomTransformRef.current.toString());

    // Layer 1a: Background concentric floor reference rings (visible only in Circular mode)
    const guideLayer = viewportGroup
      .append('g')
      .attr('class', 'bj-guide-layer')
      .attr('opacity', layoutModeRef.current === 'circular' ? 1 : 0);

    for (const ring of graph.floorRings) {
      guideLayer
        .append('circle')
        .attr('cx', cx)
        .attr('cy', cy)
        .attr('r', ring.radius)
        .attr('fill', 'none')
        .attr('stroke', ring.unlocked ? '#167A4D' : '#DCDCEB')
        .attr('stroke-width', ring.unlocked ? 1.5 : 1)
        .attr('stroke-dasharray', ring.id === 'sprout' ? null : '3 4');

      guideLayer
        .append('text')
        .attr('x', cx)
        .attr('y', cy - ring.radius + 11)
        .attr('text-anchor', 'middle')
        .attr('fill', ring.id === 'sprout' ? '#55547A' : '#8C8BA8')
        .attr('font-size', ring.id === 'sprout' ? '9.5px' : '9px')
        .attr('font-weight', ring.id === 'sprout' ? '600' : '500')
        .text(ring.label);
    }

    // Layer 1b: Hierarchical Pillar Cluster Enclosures (visible in Cluster mode, non-blocking for pan/drag)
    const clusterLayer = viewportGroup
      .append('g')
      .attr('class', 'bj-cluster-layer')
      .attr('pointer-events', 'none')
      .attr('opacity', layoutModeRef.current === 'cluster' ? 1 : 0);

    const clusterData: PillarClusterGroup[] = graph.clusters.map((c) => ({ ...c }));

    const computeClusterLabelY = (cluster: PillarClusterGroup) =>
      cluster.cy > cy
        ? Math.min(minY + height - 8, cluster.cy + cluster.radius + 13)
        : Math.max(minY + 13, cluster.cy - cluster.radius - 6);

    const clusterSel = clusterLayer
      .selectAll<SVGGElement, PillarClusterGroup>('g.bj-cluster')
      .data(clusterData, (d) => d.pillarId)
      .join('g')
      .attr('class', 'bj-cluster')
      .attr('data-testid', (d) => `d3-cluster-${d.pillarId}`)
      .attr('data-pillar-id', (d) => d.pillarId)
      .attr('data-cluster-cx', (d) => d.cx.toFixed(1))
      .attr('data-cluster-cy', (d) => d.cy.toFixed(1))
      .attr('data-cluster-r', (d) => d.radius.toFixed(1))
      .attr('opacity', 1);

    clusterSel
      .append('circle')
      .attr('class', 'bj-cluster-hull')
      .attr('cx', (d) => d.cx)
      .attr('cy', (d) => d.cy)
      .attr('r', (d) => d.radius)
      .attr('fill', (d) => CLUSTER_STYLE[d.force]?.fill ?? 'rgba(27, 20, 100, 0.05)')
      .attr('stroke', (d) =>
        d.pillarId === selectedPillarId
          ? FORCE_COLOR[d.force] ?? '#1B1464'
          : CLUSTER_STYLE[d.force]?.stroke ?? 'rgba(27, 20, 100, 0.35)'
      )
      .attr('stroke-width', (d) => (d.pillarId === selectedPillarId ? 1.8 : 1.25))
      .attr('stroke-dasharray', (d) => (d.pillarId === selectedPillarId ? null : '5 3'));

    clusterSel
      .append('text')
      .attr('class', 'bj-cluster-label')
      .attr('x', (d) => d.cx)
      .attr('y', (d) => computeClusterLabelY(d))
      .attr('text-anchor', 'middle')
      .attr('fill', (d) => CLUSTER_STYLE[d.force]?.label ?? '#1B1464')
      .attr('font-size', '9.5px')
      .attr('font-weight', '700')
      .attr('letter-spacing', '0.02em')
      .text((d) => `${d.shortLabel} (${d.partCount})`);

    // Working mutable copies for live 60fps D3 drag updates
    const nodes: D3BrandNode[] = graph.nodes.map((n) => ({ ...n }));
    const nodeById = new Map<string, D3BrandNode>(nodes.map((n) => [n.id, n]));
    liveNodesMapRef.current = nodeById;
    const links: D3BrandLink[] = graph.links.map((l) => ({ ...l }));

    const syncClusters = (): PillarClusterGroup[] => {
      const liveClusters = computePillarClusters(nodes);
      const byPillar = new Map<PillarId, PillarClusterGroup>(
        liveClusters.map((c) => [c.pillarId, c])
      );
      clusterSel.each(function (d) {
        const updated = byPillar.get(d.pillarId);
        if (!updated) return;
        d.cx = updated.cx;
        d.cy = updated.cy;
        d.radius = updated.radius;
        const g = d3.select(this);
        g.attr('data-cluster-cx', updated.cx.toFixed(1))
          .attr('data-cluster-cy', updated.cy.toFixed(1))
          .attr('data-cluster-r', updated.radius.toFixed(1));
        g.select('circle.bj-cluster-hull')
          .attr('cx', updated.cx)
          .attr('cy', updated.cy)
          .attr('r', updated.radius);
        g.select('text.bj-cluster-label')
          .attr('x', updated.cx)
          .attr('y', computeClusterLabelY(updated));
      });
      return liveClusters;
    };

    const matchesFilter = (node: D3BrandNode) => {
      if (stateFilter === 'all' || node.kind !== 'part') return true;
      return node.state === stateFilter;
    };

    // Layer 2: Structural Spokes & Cross-Pillar Dependency Arcs
    const linkLayer = viewportGroup.append('g').attr('class', 'bj-link-layer');

    const spokeLinks = links.filter((l) => l.kind !== 'dependency');
    const depLinks = links.filter((l) => l.kind === 'dependency');

    const spokeSel = linkLayer
      .selectAll<SVGLineElement, D3BrandLink>('line.bj-spoke')
      .data(spokeLinks, (d) => d.id)
      .join('line')
      .attr('class', 'bj-spoke')
      .attr('data-link-id', (d) => d.id)
      .attr('data-source-id', (d) => d.sourceId)
      .attr('data-target-id', (d) => d.targetId)
      .attr('data-hover-state', 'idle')
      .attr('x1', (d) => d.sourceX)
      .attr('y1', (d) => d.sourceY)
      .attr('x2', (d) => d.targetX)
      .attr('y2', (d) => d.targetY)
      .attr('stroke-linecap', 'round')
      .attr('stroke', (d) => {
        if (d.kind === 'pillar_spoke') {
          return d.pillarId === selectedPillarId ? '#1B1464' : '#C9CAE0';
        }
        const targetNode = nodeById.get(d.targetId);
        if (targetNode && !matchesFilter(targetNode)) return '#ECECF5';
        if (d.targetId === selectedItemId) return '#F15A24';
        return d.pillarId === selectedPillarId ? '#9C9EC4' : '#D9D9E7';
      })
      .attr('stroke-width', (d) => {
        if (d.kind === 'pillar_spoke') return d.pillarId === selectedPillarId ? 2.2 : 1.4;
        if (d.targetId === selectedItemId) return 2;
        return 1;
      })
      .attr('stroke-opacity', (d) => {
        if (d.kind === 'pillar_spoke') return 0.85;
        const targetNode = nodeById.get(d.targetId);
        if (targetNode && !matchesFilter(targetNode)) return 0.25;
        return d.pillarId === selectedPillarId ? 0.85 : 0.6;
      });

    const depSel = linkLayer
      .selectAll<SVGPathElement, D3BrandLink>('path.bj-dep-arc')
      .data(depLinks, (d) => d.id)
      .join('path')
      .attr('class', 'bj-dep-arc')
      .attr('data-link-id', (d) => d.id)
      .attr('data-source-id', (d) => d.sourceId)
      .attr('data-target-id', (d) => d.targetId)
      .attr('data-hover-state', 'idle')
      .attr('fill', 'none')
      .attr('stroke', '#D98200')
      .attr('stroke-width', 2)
      .attr('stroke-opacity', 0.85)
      .attr('stroke-dasharray', '5 3')
      .attr('marker-end', 'url(#bj-dep-arrow)')
      .attr('d', (d) => buildDependencyArcPath(d.sourceX, d.sourceY, d.targetX, d.targetY));

    // Layer 3: Interactive Draggable Nodes (all 94 nodes: parts, pillars, heart)
    const nodeLayer = viewportGroup.append('g').attr('class', 'bj-node-layer');

    // Render order: parts -> pillars -> heart so major hubs stay visually clear
    const orderedNodes = [
      ...nodes.filter((n) => n.kind === 'part'),
      ...nodes.filter((n) => n.kind === 'pillar'),
      ...nodes.filter((n) => n.kind === 'heart'),
    ];

    const nodeGroups = nodeLayer
      .selectAll<SVGGElement, D3BrandNode>('g.bj-node')
      .data(orderedNodes, (d) => d.id)
      .join('g')
      .attr('class', 'bj-node cursor-grab')
      .attr('data-testid', (d) => `d3-node-${d.id}`)
      .attr('data-node-kind', (d) => d.kind)
      .attr('data-hover-state', 'idle')
      .attr('data-x', (d) => d.x.toFixed(1))
      .attr('data-y', (d) => d.y.toFixed(1))
      .attr('transform', (d) => `translate(${d.x}, ${d.y})`)
      .attr('opacity', (d) => (matchesFilter(d) ? 1 : 0.2));

    // Dynamic hover & neighbor spotlight halo behind every node body
    nodeGroups
      .append('circle')
      .attr('class', 'bj-hover-ring')
      .attr('r', (d) => (d.kind === 'part' ? 11.5 : d.radius + 6))
      .attr('fill', 'none')
      .attr('stroke', '#1B1464')
      .attr('stroke-width', 2)
      .attr('opacity', 0)
      .attr('pointer-events', 'none');

    // Native SVG accessible tooltip
    nodeGroups
      .append('title')
      .text((d) => {
        if (d.kind === 'part' && d.state) {
          return `${d.label} (${PART_STATE_STYLE[d.state].label}) — Hover to highlight links, drag to move, or click to inspect`;
        }
        return `${d.label}${d.subLabel ? ` (${d.subLabel})` : ''} — Hover to highlight connected nodes or drag to reposition`;
      });

    // Render Seed Part Nodes (85 nodes)
    const partNodes = nodeGroups.filter((d) => d.kind === 'part');

    partNodes
      .filter((d) => d.id === selectedItemId)
      .append('circle')
      .attr('class', 'bj-select-ring')
      .attr('r', 12)
      .attr('fill', 'none')
      .attr('stroke', '#F15A24')
      .attr('stroke-width', 2);

    partNodes
      .append('circle')
      .attr('class', 'bj-node-body')
      .attr('r', (d) => (d.id === selectedItemId ? 8 : 6.5))
      .attr('fill', (d) => PART_STATE_STYLE[d.state ?? 'missing'].fill)
      .attr('stroke', (d) => PART_STATE_STYLE[d.state ?? 'missing'].stroke)
      .attr('stroke-width', 1.8);

    // Subtle pin ring indicator when user manually repositioned a Seed Part node
    partNodes
      .filter((d) => Boolean(manuallyMovedRef.current[d.id]))
      .append('circle')
      .attr('r', 10)
      .attr('fill', 'none')
      .attr('stroke', '#1B1464')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '2 2')
      .attr('opacity', 0.55);

    // Render Pillar Hub Nodes (8 nodes)
    const pillarNodes = nodeGroups.filter((d) => d.kind === 'pillar');

    pillarNodes
      .filter((d) => d.pillarId === selectedPillarId)
      .append('circle')
      .attr('class', 'bj-select-ring')
      .attr('r', (d) => d.radius + 5)
      .attr('fill', 'none')
      .attr('stroke', '#1B1464')
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', '4 2');

    pillarNodes
      .append('circle')
      .attr('class', 'bj-node-body')
      .attr('r', (d) => d.radius)
      .attr('fill', (d) => (d.pillarId === selectedPillarId ? '#EEF0FA' : '#FFFFFF'))
      .attr('stroke', (d) => FORCE_COLOR[d.force ?? 'perception'] ?? '#1B1464')
      .attr('stroke-width', (d) => (d.pillarId === selectedPillarId ? 2.8 : 2));

    pillarNodes
      .append('text')
      .attr('y', -2)
      .attr('text-anchor', 'middle')
      .attr('fill', '#17163F')
      .attr('font-size', '10px')
      .attr('font-weight', '700')
      .attr('pointer-events', 'none')
      .text((d) =>
        d.pillarId ? PILLAR_NODE_COMPACT_LABEL[d.pillarId] : d.label.split(' ')[0]
      );

    pillarNodes
      .append('text')
      .attr('y', 10)
      .attr('text-anchor', 'middle')
      .attr('fill', '#55547A')
      .attr('font-size', '8.5px')
      .attr('font-family', 'JetBrains Mono, monospace')
      .attr('font-weight', '600')
      .attr('pointer-events', 'none')
      .text((d) => d.subLabel ?? '');

    // Render Center Brand Heart Hub Node (1 node)
    const heartNodes = nodeGroups.filter((d) => d.kind === 'heart');

    heartNodes
      .append('circle')
      .attr('class', 'bj-node-body')
      .attr('r', (d) => d.radius)
      .attr('fill', '#1B1464')
      .attr('stroke', '#FFFFFF')
      .attr('stroke-width', 3.5);

    heartNodes
      .append('circle')
      .attr('r', (d) => d.radius + 3.5)
      .attr('fill', 'none')
      .attr('stroke', '#D9D9E7')
      .attr('stroke-width', 1.2);

    heartNodes
      .append('text')
      .attr('y', -21)
      .attr('text-anchor', 'middle')
      .attr('fill', '#C9CAE8')
      .attr('font-size', '7.5px')
      .attr('font-weight', '700')
      .attr('pointer-events', 'none')
      .text(`HEART v${graph.heartMeta.version}`);

    heartNodes
      .append('text')
      .attr('y', 5)
      .attr('text-anchor', 'middle')
      .attr('fill', '#FFFFFF')
      .attr('font-size', '22px')
      .attr('font-weight', '800')
      .attr('font-family', 'Plus Jakarta Sans, sans-serif')
      .attr('pointer-events', 'none')
      .text(graph.heartMeta.ibeScore.toFixed(1));

    heartNodes
      .append('text')
      .attr('y', 20)
      .attr('text-anchor', 'middle')
      .attr('fill', '#FBB03B')
      .attr('font-size', '9px')
      .attr('font-weight', '700')
      .attr('font-family', 'JetBrains Mono, monospace')
      .attr('pointer-events', 'none')
      .text(`Truth ${graph.heartMeta.truthIndex.toFixed(1)}%`);

    heartNodes
      .append('text')
      .attr('y', 33)
      .attr('text-anchor', 'middle')
      .attr('fill', '#D9D9F0')
      .attr('font-size', '8px')
      .attr('pointer-events', 'none')
      .text(`${graph.heartMeta.floorLabel} floor`);

    // Unified imperative visual highlighter for hover neighborhoods & live keyword search matches
    const applyVisualStyles = (
      targetNodeId: string | null,
      searchIds: ReadonlySet<string>,
      isSearching: boolean,
      focusedId: string | null
    ) => {
      const neighborhood = computeHoverNeighborhood(targetNodeId, links);
      const isHovering = targetNodeId !== null;
      const isSearchConnectedLink = (l: D3BrandLink) =>
        searchIds.has(l.sourceId) || searchIds.has(l.targetId);

      // Keep parent pillar hubs lightly readable when one of their Seed Parts matches a search
      const matchedPillarHubIds = new Set<string>();
      if (isSearching) {
        for (const id of searchIds) {
          const n = nodeById.get(id);
          if (n?.kind === 'part' && n.pillarId) {
            matchedPillarHubIds.add(`pillar-${n.pillarId}`);
          }
        }
      }

      // 1. Structural Spokes (Heart <-> Pillar and Pillar <-> Seed Part)
      spokeSel
        .attr('data-hover-state', (d) => {
          if (!isHovering) return 'idle';
          return neighborhood.connectedLinkIds.has(d.id) ? 'connected' : 'dimmed';
        })
        .each(function (d) {
          if (
            (isHovering && neighborhood.connectedLinkIds.has(d.id)) ||
            (!isHovering && isSearching && isSearchConnectedLink(d))
          ) {
            d3.select(this).raise();
          }
        })
        .transition()
        .duration(130)
        .attr('stroke', (d) => {
          if (isHovering) {
            if (neighborhood.connectedLinkIds.has(d.id)) {
              if (d.kind === 'pillar_spoke') return '#1B1464';
              return d.targetId === selectedItemId ? '#F15A24' : '#0071BC';
            }
            return '#D9D9E7';
          }
          if (isSearching) {
            if (isSearchConnectedLink(d)) {
              if (d.targetId === focusedId || d.sourceId === focusedId) return '#F15A24';
              return d.kind === 'pillar_spoke' ? '#1B1464' : '#0071BC';
            }
            return '#D9D9E7';
          }
          if (d.kind === 'pillar_spoke') {
            return d.pillarId === selectedPillarId ? '#1B1464' : '#C9CAE0';
          }
          const targetNode = nodeById.get(d.targetId);
          if (targetNode && !matchesFilter(targetNode)) return '#ECECF5';
          if (d.targetId === selectedItemId) return '#F15A24';
          return d.pillarId === selectedPillarId ? '#9C9EC4' : '#D9D9E7';
        })
        .attr('stroke-width', (d) => {
          if (isHovering) {
            if (neighborhood.connectedLinkIds.has(d.id)) {
              return d.kind === 'pillar_spoke' ? 3 : 2.5;
            }
            return 0.9;
          }
          if (isSearching) {
            if (isSearchConnectedLink(d)) {
              return d.targetId === focusedId || d.sourceId === focusedId ? 2.6 : 1.8;
            }
            return 0.85;
          }
          if (d.kind === 'pillar_spoke') return d.pillarId === selectedPillarId ? 2.2 : 1.4;
          if (d.targetId === selectedItemId) return 2;
          return 1;
        })
        .attr('stroke-opacity', (d) => {
          if (isHovering) {
            return neighborhood.connectedLinkIds.has(d.id) ? 1 : 0.12;
          }
          if (isSearching) {
            return isSearchConnectedLink(d) ? 0.88 : 0.1;
          }
          if (d.kind === 'pillar_spoke') return 0.85;
          const targetNode = nodeById.get(d.targetId);
          if (targetNode && !matchesFilter(targetNode)) return 0.25;
          return d.pillarId === selectedPillarId ? 0.85 : 0.6;
        });

      // 2. Cross-Pillar Joist Dependency Arcs
      depSel
        .attr('data-hover-state', (d) => {
          if (!isHovering) return 'idle';
          return neighborhood.connectedLinkIds.has(d.id) ? 'connected' : 'dimmed';
        })
        .each(function (d) {
          if (
            (isHovering && neighborhood.connectedLinkIds.has(d.id)) ||
            (!isHovering && isSearching && isSearchConnectedLink(d))
          ) {
            d3.select(this).raise();
          }
        })
        .transition()
        .duration(130)
        .attr('stroke', (d) => {
          if (isHovering && neighborhood.connectedLinkIds.has(d.id)) return '#E4551F';
          if (!isHovering && isSearching && isSearchConnectedLink(d)) return '#E4551F';
          return '#D98200';
        })
        .attr('stroke-width', (d) => {
          if (isHovering) return neighborhood.connectedLinkIds.has(d.id) ? 3.2 : 1.4;
          if (isSearching) return isSearchConnectedLink(d) ? 2.8 : 1.3;
          return 2;
        })
        .attr('stroke-opacity', (d) => {
          if (isHovering) return neighborhood.connectedLinkIds.has(d.id) ? 1 : 0.14;
          if (isSearching) return isSearchConnectedLink(d) ? 0.95 : 0.12;
          return 0.85;
        });

      // 3. Nodes: Hovered node, Related Neighbors, Search Matches, and Dimmed Nodes
      nodeGroups
        .attr('data-hover-state', (d) => {
          if (!isHovering) return 'idle';
          if (d.id === targetNodeId) return 'hovered';
          if (neighborhood.neighborNodeIds.has(d.id)) return 'neighbor';
          return 'dimmed';
        })
        .attr('data-search-match', (d) => {
          if (!isSearching) return 'idle';
          return searchIds.has(d.id) ? 'match' : 'dimmed';
        })
        .transition()
        .duration(130)
        .attr('opacity', (d) => {
          if (isHovering) {
            if (d.id === targetNodeId || neighborhood.neighborNodeIds.has(d.id)) return 1;
            if (isSearching && searchIds.has(d.id)) return 0.72;
            return matchesFilter(d) ? 0.18 : 0.08;
          }
          if (isSearching) {
            if (searchIds.has(d.id)) return 1;
            if (matchedPillarHubIds.has(d.id)) return 0.45;
            return matchesFilter(d) ? 0.16 : 0.08;
          }
          return matchesFilter(d) ? 1 : 0.2;
        });

      // 4. Spotlight Halo Rings on Hovered, Connected Neighboring, and Search-Matched Nodes
      nodeGroups
        .select<SVGCircleElement>('circle.bj-hover-ring')
        .transition()
        .duration(130)
        .attr('r', (d) => {
          const isFocusedMatch = isSearching && d.id === focusedId && searchIds.has(d.id);
          if (d.kind === 'part') {
            if (isFocusedMatch) return 13.5;
            if (d.id === targetNodeId || (isSearching && searchIds.has(d.id))) return 12;
            return 10.5;
          }
          if (d.kind === 'heart') return d.radius + (isFocusedMatch ? 8.5 : 7);
          return d.id === targetNodeId || isFocusedMatch ? d.radius + 7 : d.radius + 5.5;
        })
        .attr('fill', (d) => {
          if (isHovering) {
            if (d.id === targetNodeId) {
              return d.kind === 'heart' ? 'rgba(251, 176, 59, 0.14)' : 'rgba(27, 20, 100, 0.10)';
            }
            if (neighborhood.dependencyNeighborIds.has(d.id)) {
              return 'rgba(228, 85, 31, 0.12)';
            }
            if (neighborhood.neighborNodeIds.has(d.id)) {
              return 'rgba(0, 113, 188, 0.10)';
            }
            if (isSearching && searchIds.has(d.id)) {
              return 'rgba(241, 90, 36, 0.12)';
            }
            return 'none';
          }
          if (isSearching && searchIds.has(d.id)) {
            if (d.kind === 'heart') return 'rgba(251, 176, 59, 0.18)';
            return d.id === focusedId ? 'rgba(241, 90, 36, 0.20)' : 'rgba(241, 90, 36, 0.12)';
          }
          return 'none';
        })
        .attr('stroke', (d) => {
          if (isHovering) {
            if (d.id === targetNodeId) {
              if (d.kind === 'heart') return '#FBB03B';
              return d.id === selectedItemId ? '#F15A24' : '#1B1464';
            }
            if (neighborhood.dependencyNeighborIds.has(d.id)) return '#E4551F';
            if (neighborhood.neighborNodeIds.has(d.id)) return '#0071BC';
            if (isSearching && searchIds.has(d.id)) return '#F15A24';
            return 'none';
          }
          if (isSearching && searchIds.has(d.id)) {
            if (d.kind === 'heart') return '#FBB03B';
            return d.id === focusedId ? '#F15A24' : '#E4551F';
          }
          return 'none';
        })
        .attr('stroke-width', (d) => {
          if (isHovering) {
            if (d.id === targetNodeId) return 2.4;
            if (neighborhood.neighborNodeIds.has(d.id)) return 1.8;
            if (isSearching && searchIds.has(d.id)) return 1.8;
            return 0;
          }
          if (isSearching && searchIds.has(d.id)) {
            return d.id === focusedId ? 3 : 2.2;
          }
          return 0;
        })
        .attr('opacity', (d) => {
          if (isHovering) {
            if (d.id === targetNodeId) return 1;
            if (neighborhood.neighborNodeIds.has(d.id)) return 0.92;
            if (isSearching && searchIds.has(d.id)) return 0.78;
            return 0;
          }
          if (isSearching && searchIds.has(d.id)) return 1;
          return 0;
        });

      // 5. Subtle radius accent on hovered, neighbor, or search-matched Seed Part circles
      partNodes
        .select<SVGCircleElement>('circle.bj-node-body')
        .transition()
        .duration(130)
        .attr('r', (d) => {
          if (isHovering && d.id === targetNodeId) return 8.5;
          if (isHovering && neighborhood.neighborNodeIds.has(d.id)) return 7.5;
          if (isSearching && searchIds.has(d.id)) {
            return d.id === focusedId ? 9.2 : 8.2;
          }
          return d.id === selectedItemId ? 8 : 6.5;
        });

      // 6. Subtly emphasize active Pillar Cluster pods during hover or keyword search
      const activeClusterPillarIds = new Set<PillarId>();
      if (isHovering) {
        const hoveredNode = nodeById.get(targetNodeId);
        if (hoveredNode?.pillarId) activeClusterPillarIds.add(hoveredNode.pillarId);
        for (const neighborId of neighborhood.neighborNodeIds) {
          const neighborNode = nodeById.get(neighborId);
          if (neighborNode?.pillarId) activeClusterPillarIds.add(neighborNode.pillarId);
        }
      } else if (isSearching) {
        for (const id of searchIds) {
          const n = nodeById.get(id);
          if (n?.pillarId) activeClusterPillarIds.add(n.pillarId);
        }
      }

      clusterSel
        .transition()
        .duration(130)
        .attr('opacity', (d) => {
          if (!isHovering && !isSearching) return 1;
          return activeClusterPillarIds.has(d.pillarId) ? 1 : 0.28;
        });
    };

    applyVisualStylesRef.current = applyVisualStyles;

    // Hover & right-click context menu handlers on every node
    nodeGroups
      .on('mouseenter', (_event, d) => {
        if (callbacksRef.current.isHoverControlled) {
          callbacksRef.current.onHoverNode?.(d.id);
        } else {
          setInternalHoveredNodeId(d.id);
        }
      })
      .on('mouseleave', () => {
        if (callbacksRef.current.isHoverControlled) {
          callbacksRef.current.onHoverNode?.(null);
        } else {
          setInternalHoveredNodeId(null);
        }
      })
      .on('contextmenu', function (event, d) {
        event.preventDefault();
        event.stopPropagation();
        if (d.kind === 'part' && d.pillarId && d.itemId) {
          callbacksRef.current.onSelectPart(d.pillarId, d.itemId);
        } else if (d.kind === 'pillar' && d.pillarId) {
          callbacksRef.current.onSelectPillar(d.pillarId);
        }
        openContextMenuForElement(this, d);
      });

    // Attach d3-drag behavior to ALL 94 nodes for smooth free-canvas repositioning
    let dragOriginX = 0;
    let dragOriginY = 0;
    let movedDuringDrag = false;

    const dragBehavior = d3
      .drag<SVGGElement, D3BrandNode>()
      .on('start', function (event, d) {
        // Prevent node drag from initiating canvas pan in d3-zoom
        event.sourceEvent?.stopPropagation?.();
        if (simulationRef.current) {
          simulationRef.current.stop();
          simulationRef.current = null;
          setIsAutoLayoutRunning(false);
          callbacksRef.current.onAutoLayoutRunningChange?.(false);
        }
        dragOriginX = d.x;
        dragOriginY = d.y;
        movedDuringDrag = false;
        d3.select(this).raise().classed('cursor-grab', false).classed('cursor-grabbing', true);
        setActiveDragNodeId(d.id);
      })
      .on('drag', function (event, d) {
        const clamped = clampNodePosition(event.x, event.y, d.radius);
        d.x = clamped.x;
        d.y = clamped.y;

        if (!movedDuringDrag && Math.hypot(d.x - dragOriginX, d.y - dragOriginY) >= 3) {
          movedDuringDrag = true;
          setContextMenu(null);
        }

        // Immediate 60fps SVG node reposition
        d3.select(this)
          .attr('transform', `translate(${d.x}, ${d.y})`)
          .attr('data-x', d.x.toFixed(1))
          .attr('data-y', d.y.toFixed(1));

        // Update every connected structural spoke live
        spokeSel
          .filter((l) => l.sourceId === d.id || l.targetId === d.id)
          .each((l) => {
            if (l.sourceId === d.id) {
              l.sourceX = d.x;
              l.sourceY = d.y;
            }
            if (l.targetId === d.id) {
              l.targetX = d.x;
              l.targetY = d.y;
            }
          })
          .attr('x1', (l) => l.sourceX)
          .attr('y1', (l) => l.sourceY)
          .attr('x2', (l) => l.targetX)
          .attr('y2', (l) => l.targetY);

        // Update any connected cross-pillar Joist dependency arc live
        depSel
          .filter((l) => l.sourceId === d.id || l.targetId === d.id)
          .each((l) => {
            if (l.sourceId === d.id) {
              l.sourceX = d.x;
              l.sourceY = d.y;
            }
            if (l.targetId === d.id) {
              l.targetX = d.x;
              l.targetY = d.y;
            }
          })
          .attr('d', (l) => buildDependencyArcPath(l.sourceX, l.sourceY, l.targetX, l.targetY));

        // Dynamically reshape enclosing Pillar Cluster boundary & sync Mini-Map at 60fps
        const liveClusters = d.pillarId ? syncClusters() : [];
        minimapRef.current?.syncLivePositions([d], liveClusters);
      })
      .on('end', function (_event, d) {
        d3.select(this).classed('cursor-grabbing', false).classed('cursor-grab', true);
        setActiveDragNodeId(null);

        if (movedDuringDrag) {
          setManuallyMovedIds((prev) => ({
            ...prev,
            [d.id]: true,
          }));
          setPositionOverrides((prev) => ({
            ...prev,
            [d.id]: { x: d.x, y: d.y },
          }));
        }

        // Select the node in the right Inspector so users see what they clicked or dragged
        if (d.kind === 'part' && d.pillarId && d.itemId) {
          callbacksRef.current.onSelectPart(d.pillarId, d.itemId);
        } else if (d.kind === 'pillar' && d.pillarId) {
          callbacksRef.current.onSelectPillar(d.pillarId);
        }

        // Clicking a node (without dragging) opens its quick-action context menu
        if (!movedDuringDrag) {
          openContextMenuForElement(this, d);
        }
      });

    nodeGroups.call(dragBehavior);

    // Attach d3-zoom for smooth canvas zoom (wheel/pinch/buttons) and background pan
    const zoomBehavior = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([D3_ZOOM_MIN, D3_ZOOM_MAX])
      .translateExtent([
        [minX - width * 0.75, minY - height * 0.75],
        [minX + width * 1.75, minY + height * 1.75],
      ])
      .filter((event) => {
        if (event.type === 'wheel') return true;
        if (event.ctrlKey || event.button) return false;
        const target = event.target as Element | null;
        if (target && target.closest('.bj-node')) return false;
        return true;
      })
      .on('start', (event) => {
        if (event.sourceEvent) {
          setContextMenu(null);
        }
        if (event.sourceEvent && event.sourceEvent.type !== 'wheel') {
          setIsPanning(true);
        }
      })
      .on('zoom', (event) => {
        zoomTransformRef.current = event.transform;
        viewportGroup.attr('transform', event.transform.toString());
        minimapRef.current?.syncLiveTransform(event.transform);
        setZoomState({
          x: Number(event.transform.x.toFixed(1)),
          y: Number(event.transform.y.toFixed(1)),
          k: Number(event.transform.k.toFixed(3)),
        });
      })
      .on('end', () => {
        setIsPanning(false);
      });

    zoomBehaviorRef.current = zoomBehavior;
    svg.call(zoomBehavior);
    // Sync D3's internal zoom state with our persisted transform without jumping
    svg.call(zoomBehavior.transform, zoomTransformRef.current);

    // Live animated d3-force Auto-Layout simulation (Clusters, Circular, or Grid arrangement)
    const runLiveAutoLayout = (mode: AutoLayoutMode) => {
      simulationRef.current?.stop();
      simulationRef.current = null;
      setContextMenu(null);
      setIsAutoLayoutRunning(true);
      callbacksRef.current.onAutoLayoutRunningChange?.(true);

      // Smoothly cross-fade mode-specific guide layers
      guideLayer
        .transition()
        .duration(260)
        .attr('opacity', mode === 'circular' ? 1 : 0);

      clusterLayer
        .transition()
        .duration(260)
        .attr('opacity', mode === 'cluster' ? 1 : 0);

      const targets = computeLayoutTargets(nodes, mode);
      const simNodes: ForceLayoutSimNode[] = nodes.map((n) => {
        const t = targets[n.id] ?? { x: n.defaultX, y: n.defaultY };
        return {
          id: n.id,
          kind: n.kind,
          radius: n.radius,
          x: n.x,
          y: n.y,
          targetX: t.x,
          targetY: t.y,
        };
      });

      const simNodeById = new Map<string, ForceLayoutSimNode>(simNodes.map((n) => [n.id, n]));
      const structuralSimLinks: d3.SimulationLinkDatum<ForceLayoutSimNode>[] = spokeLinks.map(
        (l) => ({
          source: l.sourceId,
          target: l.targetId,
        })
      );

      const posStrength = mode === 'grid' ? 0.45 : mode === 'cluster' ? 0.44 : 0.42;
      const chargeStrength = mode === 'grid' ? -6 : mode === 'cluster' ? -8 : -14;

      const sim = d3
        .forceSimulation<ForceLayoutSimNode>(simNodes)
        .alpha(0.95)
        .alphaDecay(0.065)
        .alphaMin(0.025)
        .velocityDecay(0.38)
        .force('x', d3.forceX<ForceLayoutSimNode>((d) => d.targetX).strength(posStrength))
        .force('y', d3.forceY<ForceLayoutSimNode>((d) => d.targetY).strength(posStrength))
        .force(
          'collide',
          d3
            .forceCollide<ForceLayoutSimNode>(
              (d) => d.radius + (d.kind === 'part' ? (mode === 'cluster' ? 3 : 3.5) : 6)
            )
            .iterations(3)
        )
        .force('charge', d3.forceManyBody<ForceLayoutSimNode>().strength(chargeStrength));

      if (mode === 'circular' || mode === 'cluster') {
        sim.force(
          'link',
          d3
            .forceLink<ForceLayoutSimNode, d3.SimulationLinkDatum<ForceLayoutSimNode>>(
              structuralSimLinks
            )
            .id((d) => d.id)
            .distance((l) => {
              const src = l.source as ForceLayoutSimNode;
              if (mode === 'cluster') {
                return src.kind === 'heart' ? 220 : 48;
              }
              return src.kind === 'heart' ? 138 : 88;
            })
            .strength(mode === 'cluster' ? 0.08 : 0.06)
        );
      }

      const syncFrame = () => {
        for (const sn of simNodes) {
          const clamped = clampNodePosition(sn.x, sn.y, sn.radius);
          sn.x = clamped.x;
          sn.y = clamped.y;
          const liveNode = nodeById.get(sn.id);
          if (liveNode) {
            liveNode.x = clamped.x;
            liveNode.y = clamped.y;
          }
        }

        nodeGroups
          .attr('transform', (d) => `translate(${d.x}, ${d.y})`)
          .attr('data-x', (d) => d.x.toFixed(1))
          .attr('data-y', (d) => d.y.toFixed(1));

        spokeSel
          .each((l) => {
            const src = simNodeById.get(l.sourceId);
            const tgt = simNodeById.get(l.targetId);
            if (src) {
              l.sourceX = src.x;
              l.sourceY = src.y;
            }
            if (tgt) {
              l.targetX = tgt.x;
              l.targetY = tgt.y;
            }
          })
          .attr('x1', (l) => l.sourceX)
          .attr('y1', (l) => l.sourceY)
          .attr('x2', (l) => l.targetX)
          .attr('y2', (l) => l.targetY);

        depSel
          .each((l) => {
            const src = simNodeById.get(l.sourceId);
            const tgt = simNodeById.get(l.targetId);
            if (src) {
              l.sourceX = src.x;
              l.sourceY = src.y;
            }
            if (tgt) {
              l.targetX = tgt.x;
              l.targetY = tgt.y;
            }
          })
          .attr('d', (l) => buildDependencyArcPath(l.sourceX, l.sourceY, l.targetX, l.targetY));

        const liveClusters = syncClusters();
        minimapRef.current?.syncLivePositions(nodes, liveClusters);
      };

      sim.on('tick', syncFrame);

      sim.on('end', () => {
        syncFrame();
        simulationRef.current = null;
        setIsAutoLayoutRunning(false);
        callbacksRef.current.onAutoLayoutRunningChange?.(false);
        setAutoLayoutRuns((n) => n + 1);
        setRenderedLayoutMode(mode);
        setManuallyMovedIds({});
        setPositionOverrides({});
      });

      simulationRef.current = sim;

      // Recenter zoom cleanly if the canvas was panned or zoomed away
      if (!isZoomIdentity(zoomTransformRef.current) && zoomBehaviorRef.current) {
        d3.select(svgEl)
          .transition()
          .duration(260)
          .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
      }
    };

    runLiveAutoLayoutRef.current = runLiveAutoLayout;

    // Preserve active hover or search highlight styling if graph re-rendered
    const currentVisual = visualStateRef.current;
    if (currentVisual.hoveredId || currentVisual.hasActiveSearch) {
      applyVisualStyles(
        currentVisual.hoveredId,
        currentVisual.searchIds,
        currentVisual.hasActiveSearch,
        currentVisual.focusedId
      );
    }

    return () => {
      if (simulationRef.current) {
        simulationRef.current.stop();
        simulationRef.current = null;
        setIsAutoLayoutRunning(false);
        callbacksRef.current.onAutoLayoutRunningChange?.(false);
      }
      runLiveAutoLayoutRef.current = null;
      applyVisualStylesRef.current = null;
      svg.on('.zoom', null);
    };
  }, [graph, stateFilter, selectedPillarId, selectedItemId]);

  // Apply hover & search highlight styling smoothly without re-creating SVG elements
  useEffect(() => {
    applyVisualStylesRef.current?.(
      effectiveHoveredNodeId,
      resolvedSearchMatches,
      hasActiveSearch,
      focusedNodeId
    );
  }, [effectiveHoveredNodeId, resolvedSearchMatches, hasActiveSearch, focusedNodeId]);

  // Smoothly pan & zoom to focus a specific node requested by the header Search input
  // Placed AFTER the main SVG build effect so simultaneous selection + focus runs on the fresh zoomBehavior
  const lastFocusSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!focusedNodeRequest || focusedNodeRequest.seq === lastFocusSeqRef.current) return;
    lastFocusSeqRef.current = focusedNodeRequest.seq;
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    const targetNode =
      liveNodesMapRef.current.get(focusedNodeRequest.nodeId) ??
      graph.nodes.find((n) => n.id === focusedNodeRequest.nodeId);
    if (!svgEl || !zoom || !targetNode) return;

    setContextMenu(null);
    const scale = targetNode.kind === 'part' ? 1.85 : targetNode.kind === 'pillar' ? 1.55 : 1.3;
    const focusTransform = computeFocusNodeTransform(targetNode, scale);
    const nextTransform = d3.zoomIdentity
      .translate(focusTransform.x, focusTransform.y)
      .scale(focusTransform.k);
    d3.select(svgEl).interrupt().transition().duration(300).call(zoom.transform, nextTransform);
  }, [focusedNodeRequest, graph.nodes]);

  const canResetLayout = repositionedCount > 0 || resolvedLayoutMode !== 'cluster';

  return (
    <div
      className="relative w-full rounded-xl border border-[#D9D9E7] bg-[#FAFAFD] overflow-hidden"
      data-testid="brand-map-d3-container"
      data-repositioned-count={repositionedCount}
      data-dragging-node={activeDragNodeId ?? ''}
      data-hovered-node={effectiveHoveredNodeId ?? ''}
      data-highlighted-links={hoverNeighborhood.connectedLinkIds.size}
      data-highlighted-neighbors={hoverNeighborhood.neighborNodeIds.size}
      data-search-query={normalizedSearchQuery}
      data-search-match-count={resolvedSearchMatches.size}
      data-focused-node={focusedNodeId ?? ''}
      data-layout-mode={resolvedLayoutMode}
      data-cluster-count={graph.clusters.length}
      data-auto-layout-active={isAutoLayoutRunning ? 'true' : 'false'}
      data-auto-layout-runs={autoLayoutRuns}
      data-zoom-scale={zoomState.k.toFixed(2)}
      data-zoom-x={zoomState.x.toFixed(1)}
      data-zoom-y={zoomState.y.toFixed(1)}
    >
      {/* Minimal Top Toolbar Strip inside D3 Canvas */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 border-b border-[#ECECF5] bg-white text-xs">
        <span className="inline-flex items-center gap-1.5 text-[#55547A]">
          <Move className="w-3.5 h-3.5 text-[#1B1464] shrink-0" aria-hidden="true" />
          Click node for actions · Drag to arrange · Scroll to zoom
        </span>

        <div className="flex flex-wrap items-center gap-2">
          {repositionedCount > 0 && (
            <span
              data-testid="d3-repositioned-status"
              className="font-mono text-[11px] font-semibold text-[#1B1464] tabular-nums"
            >
              {repositionedCount} {repositionedCount === 1 ? 'node' : 'nodes'} moved
            </span>
          )}

          {/* Hierarchical Clusters vs Circular vs Grid Auto-Layout Mode Selector */}
          <div
            role="group"
            aria-label="Auto-layout arrangement"
            className="inline-flex items-center gap-0.5 p-0.5 bg-[#F5F5FA] rounded-md border border-[#D9D9E7]"
          >
            <button
              type="button"
              data-testid="d3-layout-mode-cluster"
              aria-pressed={resolvedLayoutMode === 'cluster'}
              onClick={() => handleSelectLayoutMode('cluster')}
              title="Group nodes hierarchically by pillar ID"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                resolvedLayoutMode === 'cluster'
                  ? 'bg-white text-[#1B1464] shadow-xs'
                  : 'text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              <Network className="w-3 h-3" aria-hidden="true" />
              Clusters
            </button>
            <button
              type="button"
              data-testid="d3-layout-mode-circular"
              aria-pressed={resolvedLayoutMode === 'circular'}
              onClick={() => handleSelectLayoutMode('circular')}
              title="Organize nodes into a balanced concentric circular layout"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                resolvedLayoutMode === 'circular'
                  ? 'bg-white text-[#1B1464] shadow-xs'
                  : 'text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              <CircleDot className="w-3 h-3" aria-hidden="true" />
              Circular
            </button>
            <button
              type="button"
              data-testid="d3-layout-mode-grid"
              aria-pressed={resolvedLayoutMode === 'grid'}
              onClick={() => handleSelectLayoutMode('grid')}
              title="Organize nodes into a structured 4×2 pillar grid layout"
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                resolvedLayoutMode === 'grid'
                  ? 'bg-white text-[#1B1464] shadow-xs'
                  : 'text-[#55547A] hover:text-[#17163F]'
              }`}
            >
              <LayoutGrid className="w-3 h-3" aria-hidden="true" />
              Grid
            </button>
          </div>

          <button
            type="button"
            data-testid="d3-reset-layout-btn"
            disabled={!canResetLayout}
            onClick={handleResetLayout}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
              canResetLayout
                ? 'bg-[#1B1464] text-white hover:bg-[#130e4a]'
                : 'bg-[#F5F5FA] text-[#9E9DB8] cursor-not-allowed'
            }`}
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            Reset Layout
          </button>
        </div>
      </div>

      {/* Interactive D3 SVG Canvas */}
      <div
        ref={canvasWrapperRef}
        className="relative w-full h-[456px] flex items-center justify-center"
      >
        <svg
          ref={svgRef}
          viewBox={`${D3_CANVAS_VIEWBOX.minX} ${D3_CANVAS_VIEWBOX.minY} ${D3_CANVAS_VIEWBOX.width} ${D3_CANVAS_VIEWBOX.height}`}
          className={`w-full h-full select-none touch-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          onClick={(e) => {
            if (performance.now() - lastNodeClickTsRef.current < 120) return;
            const target = e.target as Element | null;
            if (!target?.closest('.bj-node')) {
              setContextMenu(null);
            }
          }}
          role="img"
          aria-label={`Interactive D3 Brand Map for ${workspace.name}. IBE Score ${score.ibeScore.toFixed(1)}, Truth Index ${score.truthIndex.toFixed(1)} percent. Click any node for quick actions, zoom, pan, or drag nodes.`}
          data-testid="brand-map-svg"
        />

        {/* Floating Node Context Menu (Anchored cleanly near clicked node) */}
        {contextMenu && contextMenuNode && (
          <div
            role="menu"
            aria-label={`Quick actions for ${contextMenuNode.label}`}
            data-testid="d3-node-context-menu"
            data-menu-node-id={contextMenuNode.id}
            style={{ left: `${contextMenu.left}px`, top: `${contextMenu.top}px` }}
            className="absolute z-30 w-[232px] rounded-xl bg-white border border-[#D9D9E7] shadow-lg overflow-hidden"
          >
            <div className="flex items-start justify-between gap-2 px-3 py-2.5 bg-[#F7F7FC] border-b border-[#ECECF5]">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#17163F] leading-snug line-clamp-2">
                  {contextMenuNode.label}
                </p>
                <p className="text-[11px] text-[#55547A] mt-0.5 truncate">
                  {contextMenuNode.kind === 'part' && contextMenuNode.state
                    ? `${contextMenuNode.subLabel ?? 'Seed part'} · ${PART_STATE_STYLE[contextMenuNode.state].label}`
                    : contextMenuNode.kind === 'pillar'
                      ? `${contextMenuNode.subLabel ?? ''} pts · Pillar hub`
                      : contextMenuNode.subLabel ?? 'Brand Heart'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close node actions menu"
                onClick={() => setContextMenu(null)}
                className="p-1 rounded-md text-[#55547A] hover:text-[#17163F] hover:bg-white transition-colors shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-1.5 space-y-0.5">
              {contextMenuActions.map((action) => {
                const Icon =
                  action.id === 'edit_item'
                    ? Pencil
                    : action.id === 'view_mission'
                      ? ArrowRight
                      : action.id === 'toggle_not_for_us'
                        ? contextMenuNode.state === 'not_for_us'
                          ? CheckCircle2
                          : MinusCircle
                        : action.id === 'inspect_pillar'
                          ? Eye
                          : action.id === 'open_heart'
                            ? Heart
                            : action.id === 'center_map'
                              ? LocateFixed
                              : RotateCcw;

                return (
                  <button
                    key={action.id}
                    type="button"
                    role="menuitem"
                    data-testid={`d3-ctx-action-${action.id}`}
                    onClick={() => handleContextAction(action.id)}
                    className={`w-full flex items-start gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors ${
                      action.tone === 'primary'
                        ? 'text-[#1B1464] hover:bg-[#EEF0FA]'
                        : action.tone === 'muted'
                          ? 'text-[#55547A] hover:bg-[#F5F5FA] hover:text-[#17163F]'
                          : 'text-[#17163F] hover:bg-[#F5F5FA]'
                    }`}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                        action.tone === 'primary'
                          ? 'text-[#1B1464]'
                          : action.id === 'view_mission'
                            ? 'text-[#0071BC]'
                            : 'text-[#55547A]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold leading-tight">
                        {action.label}
                      </span>
                      {action.description && (
                        <span className="block text-[10.5px] text-[#55547A] leading-snug mt-0.5">
                          {action.description}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Compact Non-Occluding Hover Readout (Top-Left, clear of Mini-Map & Zoom controls) */}
        {!contextMenu && hoverCard && (
          <div
            data-testid="d3-hover-readout"
            className="pointer-events-none absolute top-3 left-3 z-10 px-3 py-2 rounded-lg bg-[#17163F] text-white text-xs max-w-[270px] shadow-sm"
          >
            <p className="font-semibold leading-snug">{hoverCard.title}</p>
            <p className="text-[11px] text-[#C9CAE8] mt-0.5">
              {hoverCard.subtitle}
              {hoverCard.badge ? ` · ${hoverCard.badge}` : ''}
            </p>
            {hoverCard.connectionsLabel && (
              <p className="text-[11px] text-[#FBB03B] font-medium mt-0.5">
                {hoverCard.connectionsLabel}
              </p>
            )}
          </div>
        )}

        {/* Real-Time Interactive Mini-Map Overlay (Bottom-Left) */}
        <BrandMapMiniMap
          ref={minimapRef}
          nodes={graph.nodes}
          links={graph.links}
          clusters={graph.clusters}
          layoutMode={resolvedLayoutMode}
          zoomState={zoomState}
          svgPixelSize={svgPixelSize}
          selectedPillarId={selectedPillarId}
          selectedItemId={selectedItemId}
          hoveredNodeId={effectiveHoveredNodeId}
          searchMatchedNodeIds={resolvedSearchMatches}
          hasActiveSearch={hasActiveSearch}
          onNavigateToWorldPoint={handleNavigateFromMinimap}
        />

        {/* Compact Zoom & Pan Controls (Bottom-Right) */}
        <div
          role="group"
          aria-label="Brand Map zoom controls"
          className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-0.5 p-1 rounded-lg bg-white border border-[#D9D9E7] shadow-xs text-xs"
        >
          <button
            type="button"
            data-testid="d3-zoom-out-btn"
            aria-label="Zoom out"
            title="Zoom out"
            disabled={zoomState.k <= D3_ZOOM_MIN + 0.01}
            onClick={handleZoomOut}
            className="p-1.5 rounded-md text-[#17163F] hover:bg-[#F5F5FA] disabled:text-[#B5B4C9] disabled:cursor-not-allowed transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="d3-zoom-level"
            title="Click to reset zoom to 100%"
            onClick={handleResetZoom}
            className="px-2 py-1 font-mono text-[11px] font-semibold text-[#1B1464] hover:bg-[#F5F5FA] rounded-md tabular-nums min-w-[46px] text-center"
          >
            {formatZoomPercent(zoomState.k)}
          </button>

          <button
            type="button"
            data-testid="d3-zoom-in-btn"
            aria-label="Zoom in"
            title="Zoom in"
            disabled={zoomState.k >= D3_ZOOM_MAX - 0.01}
            onClick={handleZoomIn}
            className="p-1.5 rounded-md text-[#17163F] hover:bg-[#F5F5FA] disabled:text-[#B5B4C9] disabled:cursor-not-allowed transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <span aria-hidden="true" className="h-4 w-px bg-[#E4E4F0] mx-0.5" />

          <button
            type="button"
            data-testid="d3-zoom-reset-btn"
            aria-label="Reset zoom and pan"
            title="Reset zoom and pan"
            disabled={zoomIsIdentity}
            onClick={handleResetZoom}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
              zoomIsIdentity
                ? 'text-[#9E9DB8] cursor-not-allowed'
                : 'text-[#1B1464] hover:bg-[#EEF0FA]'
            }`}
          >
            <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
            Reset View
          </button>
        </div>
      </div>
    </div>
  );
}
