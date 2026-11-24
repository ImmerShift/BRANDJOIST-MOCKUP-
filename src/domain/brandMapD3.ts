import {
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  hierarchy,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3';
import { FLOOR_LABELS, PILLARS } from './scoring';
import { getSeedItemsByPillar } from './seedCatalog';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  PartState,
  PillarId,
} from './types';

export type D3NodeKind = 'heart' | 'pillar' | 'part';

export interface NodePosition {
  x: number;
  y: number;
}

export interface D3BrandNode {
  id: string;
  kind: D3NodeKind;
  x: number;
  y: number;
  defaultX: number;
  defaultY: number;
  radius: number;
  label: string;
  subLabel?: string;
  pillarId?: PillarId;
  itemId?: string;
  state?: PartState;
  force?: string;
  points?: number;
  pointsMax?: number;
  repositioned: boolean;
}

export interface D3BrandLink {
  id: string;
  kind: 'pillar_spoke' | 'part_spoke' | 'dependency';
  sourceId: string;
  targetId: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  pillarId?: PillarId;
  state?: PartState;
  label?: string;
}

export interface D3FloorRing {
  id: 'sprout' | 'star' | 'superbrand';
  label: string;
  radius: number;
  unlocked: boolean;
}

export interface PillarClusterGroup {
  pillarId: PillarId;
  label: string;
  shortLabel: string;
  force: string;
  cx: number;
  cy: number;
  radius: number;
  memberIds: string[];
  partCount: number;
}

export interface BrandMapD3Graph {
  nodes: D3BrandNode[];
  links: D3BrandLink[];
  clusters: PillarClusterGroup[];
  floorRings: D3FloorRing[];
  heartMeta: {
    version: number;
    ibeScore: number;
    truthIndex: number;
    floorLabel: string;
  };
}

export const D3_CANVAS_VIEWBOX = {
  minX: -12,
  minY: -6,
  width: 704,
  height: 692,
  cx: 340,
  cy: 340,
} as const;

export const D3_ZOOM_MIN = 0.5;
export const D3_ZOOM_MAX = 3.5;
export const D3_ZOOM_STEP = 1.25;

export interface ZoomTransformLike {
  x: number;
  y: number;
  k: number;
}

export function clampZoomScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Number(Math.min(D3_ZOOM_MAX, Math.max(D3_ZOOM_MIN, scale)).toFixed(3));
}

export function formatZoomPercent(scale: number): string {
  return `${Math.round(clampZoomScale(scale) * 100)}%`;
}

export function isZoomIdentity(t: ZoomTransformLike): boolean {
  return Math.abs(t.k - 1) < 0.01 && Math.abs(t.x) < 1 && Math.abs(t.y) < 1;
}

export interface HoverNeighborhood {
  hoveredNodeId: string | null;
  neighborNodeIds: Set<string>;
  dependencyNeighborIds: Set<string>;
  connectedLinkIds: Set<string>;
}

/**
 * Computes the direct 1-hop neighborhood (neighboring nodes and connected links)
 * for any hovered node in the Brand Map graph, including structural spokes and
 * cross-pillar Joist dependency arcs.
 */
export function computeHoverNeighborhood(
  hoveredNodeId: string | null,
  links: ReadonlyArray<Pick<D3BrandLink, 'id' | 'kind' | 'sourceId' | 'targetId'>>
): HoverNeighborhood {
  const neighborNodeIds = new Set<string>();
  const dependencyNeighborIds = new Set<string>();
  const connectedLinkIds = new Set<string>();

  if (!hoveredNodeId) {
    return {
      hoveredNodeId: null,
      neighborNodeIds,
      dependencyNeighborIds,
      connectedLinkIds,
    };
  }

  for (const link of links) {
    if (link.sourceId === hoveredNodeId) {
      connectedLinkIds.add(link.id);
      neighborNodeIds.add(link.targetId);
      if (link.kind === 'dependency') {
        dependencyNeighborIds.add(link.targetId);
      }
    } else if (link.targetId === hoveredNodeId) {
      connectedLinkIds.add(link.id);
      neighborNodeIds.add(link.sourceId);
      if (link.kind === 'dependency') {
        dependencyNeighborIds.add(link.sourceId);
      }
    }
  }

  return {
    hoveredNodeId,
    neighborNodeIds,
    dependencyNeighborIds,
    connectedLinkIds,
  };
}

export interface ContextMenuAnchor {
  left: number;
  top: number;
}

export type NodeContextActionId =
  | 'edit_item'
  | 'view_mission'
  | 'toggle_not_for_us'
  | 'inspect_pillar'
  | 'open_heart'
  | 'center_map'
  | 'reset_node_position';

export interface NodeContextAction {
  id: NodeContextActionId;
  label: string;
  description?: string;
  tone?: 'default' | 'primary' | 'muted';
}

/**
 * Computes a viewport-safe (left, top) CSS pixel anchor inside the D3 canvas container
 * so clicking any node — even near an edge or while zoomed — never clips the context menu.
 */
export function computeContextMenuPosition(
  anchorX: number,
  anchorY: number,
  containerWidth: number,
  containerHeight: number,
  menuWidth = 232,
  menuHeight = 204,
  padding = 12
): ContextMenuAnchor {
  const safeW = Math.max(menuWidth + padding * 2, containerWidth);
  const safeH = Math.max(menuHeight + padding * 2, containerHeight);
  const offset = 14;

  // Prefer placing to the right of the node; flip left if it would overflow right edge
  let left = anchorX + offset;
  if (left + menuWidth > safeW - padding) {
    left = anchorX - menuWidth - offset;
  }
  left = Math.max(padding, Math.min(safeW - menuWidth - padding, left));

  // Prefer aligning slightly above node center; clamp smoothly inside vertical bounds
  let top = anchorY - 18;
  if (top + menuHeight > safeH - padding) {
    top = anchorY - menuHeight + 18;
  }
  top = Math.max(padding, Math.min(safeH - menuHeight - padding, top));

  return {
    left: Math.round(left),
    top: Math.round(top),
  };
}

/**
 * Returns the contextual quick-action list for a clicked D3 Brand Map node.
 */
export function getNodeContextActions(
  node: Pick<D3BrandNode, 'kind' | 'state' | 'repositioned'>
): NodeContextAction[] {
  const actions: NodeContextAction[] = [];

  if (node.kind === 'part') {
    actions.push(
      {
        id: 'edit_item',
        label: 'Edit Item',
        description: 'Update answer & proof inline',
        tone: 'primary',
      },
      {
        id: 'view_mission',
        label: 'View Mission',
        description: 'Open full mission checklist',
        tone: 'default',
      },
      {
        id: 'toggle_not_for_us',
        label: node.state === 'not_for_us' ? 'Include in Seed Map' : 'Mark as Not For Us',
        description:
          node.state === 'not_for_us'
            ? 'Restore part to active brand score'
            : 'Exclude from active Seed parts',
        tone: 'muted',
      }
    );
  } else if (node.kind === 'pillar') {
    actions.push(
      {
        id: 'view_mission',
        label: 'View Mission',
        description: 'Work on this pillar’s missions',
        tone: 'primary',
      },
      {
        id: 'inspect_pillar',
        label: 'Inspect Pillar',
        description: 'Focus pillar in side drawer',
        tone: 'default',
      }
    );
  } else {
    actions.push(
      {
        id: 'open_heart',
        label: 'Open Brand Heart',
        description: 'View full living Brand Heart',
        tone: 'primary',
      },
      {
        id: 'center_map',
        label: 'Center Map',
        description: 'Reset zoom and pan to fit map',
        tone: 'default',
      }
    );
  }

  if (node.repositioned) {
    actions.push({
      id: 'reset_node_position',
      label: 'Reset Node Position',
      description: 'Snap back to radial slot',
      tone: 'muted',
    });
  }

  return actions;
}

export type AutoLayoutMode = 'circular' | 'cluster' | 'grid';

interface ClusterHierarchyDatum {
  id: string;
  kind: 'root' | 'pillar_group' | 'part';
  pillarId?: PillarId;
  radius: number;
  children?: ClusterHierarchyDatum[];
}

const PILLAR_COMPACT_CLUSTER_LABEL: Record<PillarId, string> = {
  core_story: 'Story',
  visual_identity: 'Visual',
  product_experience: 'Product',
  market_plan: 'Market',
  technology: 'Tech',
  brand_activation: 'Activate',
  team_branding: 'Team',
  security_trust: 'Trust',
};

const CLUSTER_ORBIT_RADIUS = 220;

/**
 * Computes balanced target coordinates for every node in the Brand Map across:
 * - 'circular': concentric radial rings around Brand Heart
 * - 'cluster': d3-hierarchy 3-level clustering (Brand Heart -> 8 Pillar pods -> grouped Seed Parts)
 * - 'grid': structured 4x2 pillar-grouped grid layout
 */
export function computeLayoutTargets(
  nodes: ReadonlyArray<
    Pick<D3BrandNode, 'id' | 'kind' | 'defaultX' | 'defaultY' | 'pillarId' | 'radius'>
  >,
  mode: AutoLayoutMode
): Record<string, NodePosition> {
  const targets: Record<string, NodePosition> = {};

  if (mode === 'circular') {
    for (const node of nodes) {
      targets[node.id] = clampNodePosition(node.defaultX, node.defaultY, node.radius);
    }
    return targets;
  }

  const { cx, cy } = D3_CANVAS_VIEWBOX;
  const pillarOrder = PILLARS.map((p) => p.id);
  const partsByPillar = new Map<PillarId, typeof nodes[number][]>();
  const pillarNodeById = new Map<PillarId, typeof nodes[number]>();
  for (const pid of pillarOrder) {
    partsByPillar.set(pid, []);
  }

  let heartNode: typeof nodes[number] | undefined;
  for (const node of nodes) {
    if (node.kind === 'heart') {
      heartNode = node;
    } else if (node.kind === 'pillar' && node.pillarId) {
      pillarNodeById.set(node.pillarId, node);
    } else if (node.kind === 'part' && node.pillarId) {
      partsByPillar.get(node.pillarId)?.push(node);
    }
  }

  // Hierarchical Pillar Clustering (d3.hierarchy: Brand Heart -> 8 Pillar Clusters -> Seed Parts)
  if (mode === 'cluster') {
    const rootDatum: ClusterHierarchyDatum = {
      id: heartNode?.id ?? 'brand-heart',
      kind: 'root',
      radius: heartNode?.radius ?? HEART_RADIUS,
      children: pillarOrder.map((pid) => {
        const pNode = pillarNodeById.get(pid);
        const parts = partsByPillar.get(pid) ?? [];
        return {
          id: pNode?.id ?? `pillar-${pid}`,
          kind: 'pillar_group',
          pillarId: pid,
          radius: pNode?.radius ?? PILLAR_NODE_RADIUS,
          children: parts.map((pt) => ({
            id: pt.id,
            kind: 'part',
            pillarId: pid,
            radius: pt.radius,
          })),
        };
      }),
    };

    const tree = hierarchy<ClusterHierarchyDatum>(rootDatum);
    if (heartNode) {
      targets[heartNode.id] = clampNodePosition(cx, cy, heartNode.radius);
    }

    const sliceAngle = 360 / pillarOrder.length;
    (tree.children ?? []).forEach((pillarBranch, idx) => {
      const midA = idx * sliceAngle + sliceAngle / 2;
      const clusterCenter = polarToCanvas(cx, cy, CLUSTER_ORBIT_RADIUS, midA);
      targets[pillarBranch.data.id] = clampNodePosition(
        clusterCenter.x,
        clusterCenter.y,
        pillarBranch.data.radius
      );

      const partBranches = pillarBranch.children ?? [];
      if (partBranches.length <= 8) {
        const ringR = 44;
        partBranches.forEach((child, cIdx) => {
          const angle = midA - 90 + (cIdx / Math.max(1, partBranches.length)) * 360;
          const pos = polarToCanvas(clusterCenter.x, clusterCenter.y, ringR, angle);
          targets[child.data.id] = clampNodePosition(pos.x, pos.y, child.data.radius);
        });
      } else {
        const innerCount = Math.floor(partBranches.length / 2);
        const outerCount = partBranches.length - innerCount;
        const innerR = 41;
        const outerR = 60;
        const stepOuter = 360 / Math.max(1, outerCount);

        partBranches.forEach((child, cIdx) => {
          if (cIdx < innerCount) {
            const angle = midA - 90 + (cIdx / innerCount) * 360;
            const pos = polarToCanvas(clusterCenter.x, clusterCenter.y, innerR, angle);
            targets[child.data.id] = clampNodePosition(pos.x, pos.y, child.data.radius);
          } else {
            const oIdx = cIdx - innerCount;
            const angle = midA - 90 + (oIdx + 0.5) * stepOuter;
            const pos = polarToCanvas(clusterCenter.x, clusterCenter.y, outerR, angle);
            targets[child.data.id] = clampNodePosition(pos.x, pos.y, child.data.radius);
          }
        });
      }
    });

    return targets;
  }

  // Balanced Grid Layout:
  // - Brand Heart centered at top
  // - 8 Pillar hubs in a clean 4x2 grid
  // - Each pillar's Seed Parts arranged in a compact 4-column mini-grid beneath its pillar hub
  const colXs = [92, 258, 424, 590];
  const rowPillarYs = [186, 434];

  if (heartNode) {
    targets[heartNode.id] = clampNodePosition(cx, 66, heartNode.radius);
  }

  const miniCols = 4;
  const cellX = 26;
  const cellY = 24;

  pillarOrder.forEach((pid, pIdx) => {
    const row = Math.floor(pIdx / 4);
    const col = pIdx % 4;
    const baseX = colXs[col];
    const pNode = pillarNodeById.get(pid);
    if (pNode) {
      targets[pNode.id] = clampNodePosition(baseX, rowPillarYs[row], pNode.radius);
    }

    const startY = rowPillarYs[row] + 48;
    const parts = partsByPillar.get(pid) ?? [];

    parts.forEach((part, idx) => {
      const r = Math.floor(idx / miniCols);
      const c = idx % miniCols;
      const itemsInRow = Math.min(miniCols, parts.length - r * miniCols);
      const rowWidth = (itemsInRow - 1) * cellX;
      const x = baseX - rowWidth / 2 + c * cellX;
      const y = startY + r * cellY;
      targets[part.id] = clampNodePosition(x, y, part.radius);
    });
  });

  return targets;
}

/**
 * Computes live enclosing circle boundaries for each of the 8 Pillar clusters based on the
 * current coordinates of all member nodes (Pillar hub + Seed Parts), dynamically adapting
 * during force simulations and 60fps node dragging.
 */
export function computePillarClusters(
  nodes: ReadonlyArray<Pick<D3BrandNode, 'id' | 'kind' | 'x' | 'y' | 'radius' | 'pillarId'>>
): PillarClusterGroup[] {
  const byPillar = new Map<PillarId, Array<Pick<D3BrandNode, 'id' | 'kind' | 'x' | 'y' | 'radius' | 'pillarId'>>>();
  for (const p of PILLARS) {
    byPillar.set(p.id, []);
  }

  for (const node of nodes) {
    if (node.pillarId && (node.kind === 'pillar' || node.kind === 'part')) {
      byPillar.get(node.pillarId)?.push(node);
    }
  }

  const padding = 11;
  const clusters: PillarClusterGroup[] = [];

  for (const pillar of PILLARS) {
    const members = byPillar.get(pillar.id) ?? [];
    if (members.length === 0) continue;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let partCount = 0;

    for (const m of members) {
      if (m.kind === 'part') partCount += 1;
      minX = Math.min(minX, m.x - m.radius);
      maxX = Math.max(maxX, m.x + m.radius);
      minY = Math.min(minY, m.y - m.radius);
      maxY = Math.max(maxY, m.y + m.radius);
    }

    const cx = Number(((minX + maxX) / 2).toFixed(2));
    const cy = Number(((minY + maxY) / 2).toFixed(2));

    let maxReach = 46;
    for (const m of members) {
      const reach = Math.hypot(m.x - cx, m.y - cy) + m.radius;
      if (reach > maxReach) maxReach = reach;
    }

    clusters.push({
      pillarId: pillar.id,
      label: pillar.shortName,
      shortLabel: PILLAR_COMPACT_CLUSTER_LABEL[pillar.id],
      force: pillar.force,
      cx,
      cy,
      radius: Number((maxReach + padding).toFixed(2)),
      memberIds: members.map((m) => m.id),
      partCount,
    });
  }

  return clusters;
}

export interface ForceLayoutSimNode extends SimulationNodeDatum {
  id: string;
  kind: D3NodeKind;
  radius: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
}

/**
 * Runs a deterministic d3-force simulation to organize cluttered or repositioned nodes
 * into a collision-free balanced circular, hierarchical cluster, or grid layout.
 */
export function runForceAutoLayout(
  nodes: ReadonlyArray<
    Pick<D3BrandNode, 'id' | 'kind' | 'x' | 'y' | 'defaultX' | 'defaultY' | 'pillarId' | 'radius'>
  >,
  links: ReadonlyArray<Pick<D3BrandLink, 'id' | 'kind' | 'sourceId' | 'targetId'>>,
  mode: AutoLayoutMode,
  ticks = 140
): Record<string, NodePosition> {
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

  const structuralLinks: SimulationLinkDatum<ForceLayoutSimNode>[] = links
    .filter((l) => l.kind !== 'dependency')
    .map((l) => ({
      source: l.sourceId,
      target: l.targetId,
    }));

  const posStrength = mode === 'grid' ? 0.45 : mode === 'cluster' ? 0.44 : 0.42;
  const chargeStrength = mode === 'grid' ? -6 : mode === 'cluster' ? -8 : -14;

  const sim = forceSimulation<ForceLayoutSimNode>(simNodes)
    .force('x', forceX<ForceLayoutSimNode>((d) => d.targetX).strength(posStrength))
    .force('y', forceY<ForceLayoutSimNode>((d) => d.targetY).strength(posStrength))
    .force(
      'collide',
      forceCollide<ForceLayoutSimNode>((d) => d.radius + (d.kind === 'part' ? 3 : 6)).iterations(3)
    )
    .force('charge', forceManyBody<ForceLayoutSimNode>().strength(chargeStrength))
    .stop();

  if (mode === 'circular' || mode === 'cluster') {
    sim.force(
      'link',
      forceLink<ForceLayoutSimNode, SimulationLinkDatum<ForceLayoutSimNode>>(structuralLinks)
        .id((d) => d.id)
        .distance((l) => {
          const src = l.source as ForceLayoutSimNode;
          if (mode === 'cluster') {
            return src.kind === 'heart' ? CLUSTER_ORBIT_RADIUS : 48;
          }
          return src.kind === 'heart' ? 138 : 88;
        })
        .strength(mode === 'cluster' ? 0.08 : 0.06)
    );
  }

  for (let i = 0; i < ticks; i++) {
    sim.tick();
  }

  const result: Record<string, NodePosition> = {};
  for (const n of simNodes) {
    result[n.id] = clampNodePosition(n.x, n.y, n.radius);
  }
  return result;
}

/**
 * Computes the zoom & pan transform that centers the entire Brand Map (guide rings + all nodes)
 * neatly within the SVG viewBox. Returns exact identity { x: 0, y: 0, k: 1 } when all nodes fit
 * inside the centered radial map bounds, or fits & centers expanded bounds cleanly.
 */
export function computeCenterViewTransform(
  nodes: ReadonlyArray<Pick<D3BrandNode, 'x' | 'y' | 'radius'>>
): ZoomTransformLike {
  const { minX, minY, width, height, cx, cy } = D3_CANVAS_VIEWBOX;
  const outerRingR = 318;

  let bMinX = cx - outerRingR;
  let bMaxX = cx + outerRingR;
  let bMinY = cy - outerRingR;
  let bMaxY = cy + outerRingR;

  for (const n of nodes) {
    bMinX = Math.min(bMinX, n.x - n.radius);
    bMaxX = Math.max(bMaxX, n.x + n.radius);
    bMinY = Math.min(bMinY, n.y - n.radius);
    bMaxY = Math.max(bMaxY, n.y + n.radius);
  }

  const fitsDefaultViewport =
    bMinX >= minX + 4 &&
    bMaxX <= minX + width - 4 &&
    bMinY >= minY + 4 &&
    bMaxY <= minY + height - 4;

  if (fitsDefaultViewport) {
    return { x: 0, y: 0, k: 1 };
  }

  const pad = 20;
  const contentW = Math.max(1, bMaxX - bMinX + pad * 2);
  const contentH = Math.max(1, bMaxY - bMinY + pad * 2);
  const k = clampZoomScale(Math.min(1, width / contentW, height / contentH));
  const contentCx = (bMinX + bMaxX) / 2;
  const contentCy = (bMinY + bMaxY) / 2;
  const x = Number((cx - contentCx * k).toFixed(2));
  const y = Number((cy - contentCy * k).toFixed(2));
  return { x, y, k };
}

export interface BrandMapSearchResult {
  query: string;
  normalizedQuery: string;
  matchedNodeIds: Set<string>;
  orderedMatches: D3BrandNode[];
  matchedPillarIds: Set<PillarId>;
}

const PILLAR_NAME_SEARCH_TEXT = new Map<PillarId, string>(
  PILLARS.map((p) => [p.id, `${p.name} ${p.shortName} ${p.force}`.toLowerCase()])
);

const PILLAR_SUMMARY_SEARCH_TEXT = new Map<PillarId, string>(
  PILLARS.map((p) => [p.id, p.summary.toLowerCase()])
);

const STATE_SEARCH_LABEL: Record<PartState, string> = {
  proven: 'proven verified',
  claimed: 'claimed self reported',
  missing: 'missing',
  expired: 'expired',
  not_for_us: 'not for us excluded',
};

/**
 * Performs deterministic case-insensitive multi-token keyword search across all Brand Map nodes
 * (Brand Heart, 8 Pillar hubs, and 85 Seed Parts) and ranks matches by relevance.
 */
export function searchBrandMapNodes(
  nodes: ReadonlyArray<D3BrandNode>,
  query: string
): BrandMapSearchResult {
  const normalizedQuery = query.trim().toLowerCase();
  const matchedNodeIds = new Set<string>();
  const matchedPillarIds = new Set<PillarId>();

  if (!normalizedQuery) {
    return {
      query,
      normalizedQuery: '',
      matchedNodeIds,
      orderedMatches: [],
      matchedPillarIds,
    };
  }

  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const scored: Array<{ node: D3BrandNode; score: number }> = [];

  for (const node of nodes) {
    const labelLower = node.label.toLowerCase();
    const subLower = (node.subLabel ?? '').toLowerCase();
    const pillarNameLower = node.pillarId ? (PILLAR_NAME_SEARCH_TEXT.get(node.pillarId) ?? '') : '';
    const pillarSummaryLower =
      node.kind === 'pillar' && node.pillarId
        ? (PILLAR_SUMMARY_SEARCH_TEXT.get(node.pillarId) ?? '')
        : '';
    const pillarLower = `${pillarNameLower} ${pillarSummaryLower}`.trim();
    const stateLower = node.state ? STATE_SEARCH_LABEL[node.state] : '';
    const kindLower =
      node.kind === 'heart'
        ? 'brand heart core score truth'
        : node.kind === 'pillar'
          ? 'pillar hub'
          : 'seed part item';

    const haystack = `${labelLower} ${subLower} ${pillarLower} ${stateLower} ${kindLower}`;

    let allTokensMatch = true;
    for (const token of tokens) {
      if (!haystack.includes(token)) {
        allTokensMatch = false;
        break;
      }
    }
    if (!allTokensMatch) continue;

    let rank = 40;
    if (labelLower === normalizedQuery) {
      rank += 300;
    } else if (labelLower.startsWith(normalizedQuery)) {
      rank += 220;
    } else if (labelLower.includes(normalizedQuery)) {
      rank += 150;
    } else if (tokens.every((t) => labelLower.includes(t))) {
      rank += 120;
    } else if (subLower.includes(normalizedQuery)) {
      rank += 90;
    } else if (pillarLower.includes(normalizedQuery)) {
      rank += 60;
    }

    if (node.kind === 'heart') rank += 12;
    else if (node.kind === 'pillar') rank += 8;

    scored.push({ node, score: rank });
    matchedNodeIds.add(node.id);
    if (node.pillarId) {
      matchedPillarIds.add(node.pillarId);
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.node.label.localeCompare(b.node.label);
  });

  return {
    query,
    normalizedQuery,
    matchedNodeIds,
    orderedMatches: scored.map((s) => s.node),
    matchedPillarIds,
  };
}

/**
 * Computes the exact d3-zoom transform that smoothly centers a target node in the viewport
 * at a readable focus zoom scale.
 */
export function computeFocusNodeTransform(
  node: Pick<D3BrandNode, 'x' | 'y'>,
  targetScale = 1.85
): ZoomTransformLike {
  const { cx, cy } = D3_CANVAS_VIEWBOX;
  const k = clampZoomScale(targetScale);
  const x = Number((cx - node.x * k).toFixed(2));
  const y = Number((cy - node.y * k).toFixed(2));
  return { x, y, k };
}

export interface MinimapViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
  clampedX: number;
  clampedY: number;
  clampedWidth: number;
  clampedHeight: number;
  centerX: number;
  centerY: number;
  visiblePercent: number;
}

/**
 * Computes the exact world-space rectangle currently visible inside the main D3 SVG viewport
 * for a given d3-zoom transform and rendered SVG pixel dimensions (accounting for xMidYMid meet).
 */
export function computeMinimapViewportRect(
  transform: ZoomTransformLike,
  svgPixelSize?: { width: number; height: number } | null
): MinimapViewportRect {
  const { minX: vbMinX, minY: vbMinY, width: vbWidth, height: vbHeight } = D3_CANVAS_VIEWBOX;
  const safeK = clampZoomScale(transform.k);

  let visMinX: number = vbMinX;
  let visMinY: number = vbMinY;
  let visW: number = vbWidth;
  let visH: number = vbHeight;

  if (svgPixelSize && svgPixelSize.width > 0 && svgPixelSize.height > 0) {
    const meetScale = Math.min(svgPixelSize.width / vbWidth, svgPixelSize.height / vbHeight);
    if (meetScale > 0) {
      visW = svgPixelSize.width / meetScale;
      visH = svgPixelSize.height / meetScale;
      visMinX = vbMinX - (visW - vbWidth) / 2;
      visMinY = vbMinY - (visH - vbHeight) / 2;
    }
  }

  const x = (visMinX - transform.x) / safeK;
  const y = (visMinY - transform.y) / safeK;
  const width = visW / safeK;
  const height = visH / safeK;
  const centerX = x + width / 2;
  const centerY = y + height / 2;

  const vbMaxX = vbMinX + vbWidth;
  const vbMaxY = vbMinY + vbHeight;
  const interLeft = Math.max(vbMinX, x);
  const interRight = Math.min(vbMaxX, x + width);
  const interTop = Math.max(vbMinY, y);
  const interBottom = Math.min(vbMaxY, y + height);

  const minIndicator = 24;
  const hasHorizOverlap = interRight > interLeft;
  const hasVertOverlap = interBottom > interTop;

  const clampedWidth = hasHorizOverlap
    ? Math.max(minIndicator, interRight - interLeft)
    : minIndicator;
  const clampedHeight = hasVertOverlap
    ? Math.max(minIndicator, interBottom - interTop)
    : minIndicator;

  const clampedX = hasHorizOverlap
    ? Math.min(vbMaxX - clampedWidth, interLeft)
    : Math.min(vbMaxX - clampedWidth, Math.max(vbMinX, x));
  const clampedY = hasVertOverlap
    ? Math.min(vbMaxY - clampedHeight, interTop)
    : Math.min(vbMaxY - clampedHeight, Math.max(vbMinY, y));

  const visibleArea =
    Math.max(0, interRight - interLeft) * Math.max(0, interBottom - interTop);
  const totalArea = vbWidth * vbHeight;
  const visiblePercent = Math.round(Math.min(100, Math.max(0, (visibleArea / totalArea) * 100)));

  return {
    x: Number(x.toFixed(2)),
    y: Number(y.toFixed(2)),
    width: Number(width.toFixed(2)),
    height: Number(height.toFixed(2)),
    clampedX: Number(clampedX.toFixed(2)),
    clampedY: Number(clampedY.toFixed(2)),
    clampedWidth: Number(clampedWidth.toFixed(2)),
    clampedHeight: Number(clampedHeight.toFixed(2)),
    centerX: Number(centerX.toFixed(2)),
    centerY: Number(centerY.toFixed(2)),
    visiblePercent,
  };
}

/**
 * Computes the d3-zoom transform that centers the main viewport on a world coordinate clicked
 * or dragged inside the Mini-Map thumbnail while preserving the current zoom scale.
 */
export function computeZoomTransformForMinimapPoint(
  worldTargetX: number,
  worldTargetY: number,
  currentScale: number
): ZoomTransformLike {
  const { minX, minY, width, height, cx, cy } = D3_CANVAS_VIEWBOX;
  const clampedX = Math.min(minX + width, Math.max(minX, worldTargetX));
  const clampedY = Math.min(minY + height, Math.max(minY, worldTargetY));
  const k = clampZoomScale(currentScale);
  return {
    x: Number((cx - clampedX * k).toFixed(2)),
    y: Number((cy - clampedY * k).toFixed(2)),
    k,
  };
}

const HEART_RADIUS = 52;
const PILLAR_ORBIT_RADIUS = 138;
const PILLAR_NODE_RADIUS = 26;
const PART_INNER_ORBIT = 212;
const PART_OUTER_ORBIT = 262;
const PART_NODE_RADIUS = 8;

export function polarToCanvas(cx: number, cy: number, r: number, angleDeg: number): NodePosition {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: Number((cx + r * Math.cos(rad)).toFixed(2)),
    y: Number((cy + r * Math.sin(rad)).toFixed(2)),
  };
}

/**
 * Clamps a dragged node position inside the visible SVG viewBox with comfortable margin.
 */
export function clampNodePosition(x: number, y: number, radius: number): NodePosition {
  const pad = Math.max(12, radius + 8);
  const minX = D3_CANVAS_VIEWBOX.minX + pad;
  const maxX = D3_CANVAS_VIEWBOX.minX + D3_CANVAS_VIEWBOX.width - pad;
  const minY = D3_CANVAS_VIEWBOX.minY + pad;
  const maxY = D3_CANVAS_VIEWBOX.minY + D3_CANVAS_VIEWBOX.height - pad;
  return {
    x: Number(Math.min(maxX, Math.max(minX, x)).toFixed(2)),
    y: Number(Math.min(maxY, Math.max(minY, y)).toFixed(2)),
  };
}

/**
 * Generates a gentle curved quadratic Bezier SVG path for cross-pillar Joist dependency edges.
 */
export function buildDependencyArcPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): string {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy) || 1;
  const bow = Math.min(64, Math.max(20, dist * 0.22));
  const nx = -dy / dist;
  const ny = dx / dist;
  const cx = Number((mx + nx * bow).toFixed(2));
  const cy = Number((my + ny * bow).toFixed(2));
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} Q ${cx} ${cy} ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

/**
 * Builds the deterministic D3 interactive node-link graph for BrandMapView.
 * Includes 1 Brand Heart Hub + 8 Pillar Hubs + 85 Seed Part nodes (94 draggable nodes total).
 */
export function buildBrandMapD3Graph(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  partStates: Record<string, PartState>,
  positionOverrides: Record<string, NodePosition> = {},
  layoutMode: AutoLayoutMode = 'circular'
): BrandMapD3Graph {
  const { cx, cy } = D3_CANVAS_VIEWBOX;
  const nodes: D3BrandNode[] = [];
  const nodeById = new Map<string, D3BrandNode>();
  const links: D3BrandLink[] = [];

  // 1. Center Brand Heart Hub Node (draggable)
  const heartOverride = positionOverrides['brand-heart'];
  const heartPos = heartOverride
    ? clampNodePosition(heartOverride.x, heartOverride.y, HEART_RADIUS)
    : { x: cx, y: cy };
  const heartNode: D3BrandNode = {
    id: 'brand-heart',
    kind: 'heart',
    x: heartPos.x,
    y: heartPos.y,
    defaultX: cx,
    defaultY: cy,
    radius: HEART_RADIUS,
    label: `BRAND HEART v${workspace.heartVersion}`,
    subLabel: `${score.ibeScore.toFixed(1)} IBE · ${score.truthIndex.toFixed(1)}% Truth`,
    repositioned: Boolean(heartOverride),
  };
  nodes.push(heartNode);
  nodeById.set(heartNode.id, heartNode);

  // 2. 8 Pillar Hub Nodes + 85 Seed Part Nodes
  const sliceAngle = 360 / PILLARS.length;

  PILLARS.forEach((pillar, idx) => {
    const startA = idx * sliceAngle + 2.5;
    const endA = (idx + 1) * sliceAngle - 2.5;
    const midA = (startA + endA) / 2;
    const pScore = score.pillars.find((p) => p.pillarId === pillar.id);
    const points = pScore?.points ?? 0;
    const pointsMax = pScore?.pointsMax ?? pillar.points;

    const defaultPillarPos = polarToCanvas(cx, cy, PILLAR_ORBIT_RADIUS, midA);
    const pillarNodeId = `pillar-${pillar.id}`;
    const pOverride = positionOverrides[pillarNodeId];
    const pPos = pOverride
      ? clampNodePosition(pOverride.x, pOverride.y, PILLAR_NODE_RADIUS)
      : defaultPillarPos;

    const pillarNode: D3BrandNode = {
      id: pillarNodeId,
      kind: 'pillar',
      x: pPos.x,
      y: pPos.y,
      defaultX: defaultPillarPos.x,
      defaultY: defaultPillarPos.y,
      radius: PILLAR_NODE_RADIUS,
      label: pillar.shortName,
      subLabel: `${points.toFixed(1)}/${pointsMax}`,
      pillarId: pillar.id,
      force: pillar.force,
      points,
      pointsMax,
      repositioned: Boolean(pOverride),
    };
    nodes.push(pillarNode);
    nodeById.set(pillarNode.id, pillarNode);

    links.push({
      id: `link-heart-${pillar.id}`,
      kind: 'pillar_spoke',
      sourceId: heartNode.id,
      targetId: pillarNode.id,
      sourceX: heartNode.x,
      sourceY: heartNode.y,
      targetX: pillarNode.x,
      targetY: pillarNode.y,
      pillarId: pillar.id,
    });

    const pillarItems = getSeedItemsByPillar(pillar.id);
    const half = Math.ceil(pillarItems.length / 2);

    pillarItems.forEach((item, itemIdx) => {
      const row = itemIdx < half ? 0 : 1;
      const col = row === 0 ? itemIdx : itemIdx - half;
      const rowCount = row === 0 ? half : pillarItems.length - half;
      const r = row === 0 ? PART_INNER_ORBIT : PART_OUTER_ORBIT;
      const pad = 4.5;
      const span = endA - startA - pad * 2;
      const angle =
        rowCount === 1
          ? midA
          : startA + pad + (col / (rowCount - 1)) * span;

      const defaultPartPos = polarToCanvas(cx, cy, r, angle);
      const partOverride = positionOverrides[item.id];
      const partPos = partOverride
        ? clampNodePosition(partOverride.x, partOverride.y, PART_NODE_RADIUS)
        : defaultPartPos;
      const state = partStates[item.id] ?? 'missing';

      const partNode: D3BrandNode = {
        id: item.id,
        kind: 'part',
        x: partPos.x,
        y: partPos.y,
        defaultX: defaultPartPos.x,
        defaultY: defaultPartPos.y,
        radius: PART_NODE_RADIUS,
        label: item.title,
        subLabel: item.subSection,
        pillarId: pillar.id,
        itemId: item.id,
        state,
        force: pillar.force,
        repositioned: Boolean(partOverride),
      };
      nodes.push(partNode);
      nodeById.set(partNode.id, partNode);

      links.push({
        id: `link-${pillar.id}-${item.id}`,
        kind: 'part_spoke',
        sourceId: pillarNode.id,
        targetId: partNode.id,
        sourceX: pillarNode.x,
        sourceY: pillarNode.y,
        targetX: partNode.x,
        targetY: partNode.y,
        pillarId: pillar.id,
        state,
      });
    });
  });

  // 3. Cross-pillar Joist dependency edges
  const overrides = workspace.planOverrides ?? {};
  for (const [targetItemId, override] of Object.entries(overrides)) {
    const depStepId = override?.dependsOnStepId;
    if (!depStepId) continue;
    const sourceItemId = depStepId.startsWith('step-') ? depStepId.slice(5) : depStepId;
    const fromNode = nodeById.get(sourceItemId);
    const toNode = nodeById.get(targetItemId);
    if (!fromNode || !toNode || fromNode.id === toNode.id) continue;

    links.push({
      id: `dep-${sourceItemId}-${targetItemId}`,
      kind: 'dependency',
      sourceId: fromNode.id,
      targetId: toNode.id,
      sourceX: fromNode.x,
      sourceY: fromNode.y,
      targetX: toNode.x,
      targetY: toNode.y,
      label: `${fromNode.label} -> ${toNode.label}`,
    });
  }

  // Apply non-circular base layout coordinates cleanly when layoutMode is 'cluster' or 'grid'
  if (layoutMode !== 'circular') {
    const modeTargets = computeLayoutTargets(nodes, layoutMode);
    for (const node of nodes) {
      if (!positionOverrides[node.id]) {
        const target = modeTargets[node.id];
        if (target) {
          node.x = target.x;
          node.y = target.y;
        }
      }
    }
    for (const link of links) {
      const src = nodeById.get(link.sourceId);
      const tgt = nodeById.get(link.targetId);
      if (src) {
        link.sourceX = src.x;
        link.sourceY = src.y;
      }
      if (tgt) {
        link.targetX = tgt.x;
        link.targetY = tgt.y;
      }
    }
  }

  return {
    nodes,
    links,
    clusters: computePillarClusters(nodes),
    floorRings: [
      {
        id: 'sprout',
        label: 'Sprout (41+)',
        radius: 282,
        unlocked: score.earnedFloor !== 'seed',
      },
      {
        id: 'star',
        label: 'Star (71+)',
        radius: 300,
        unlocked: score.earnedFloor === 'star' || score.earnedFloor === 'superbrand',
      },
      {
        id: 'superbrand',
        label: 'Superbrand (86+)',
        radius: 318,
        unlocked: score.earnedFloor === 'superbrand',
      },
    ],
    heartMeta: {
      version: workspace.heartVersion,
      ibeScore: score.ibeScore,
      truthIndex: score.truthIndex,
      floorLabel: FLOOR_LABELS[score.earnedFloor],
    },
  };
}
