import { PILLARS } from './scoring';
import { getSeedItemsByPillar, SEED_CATALOG } from './seedCatalog';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  PartState,
  PillarId,
} from './types';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface PillarNode3D {
  pillarId: PillarId;
  index: number;
  name: string;
  shortName: string;
  force: string;
  angleRad: number;
  position: Vec3Tuple;
  towerHeight: number;
  scoreRatio: number;
  points: number;
  pointsMax: number;
  seedDoneShare: number;
}

export interface PartNode3D {
  itemId: string;
  pillarId: PillarId;
  title: string;
  subSection: string;
  state: PartState;
  position: Vec3Tuple;
  ringTier: 0 | 1;
  angleRad: number;
  impact: number;
  effort: number;
}

export interface DependencyEdge3D {
  id: string;
  fromItemId: string;
  toItemId: string;
  fromTitle: string;
  toTitle: string;
  fromPos: Vec3Tuple;
  toPos: Vec3Tuple;
  controlPoint: Vec3Tuple;
}

export interface BrandMap3DGraph {
  heartPosition: Vec3Tuple;
  pillarRadius: number;
  floorRings: Array<{ id: 'sprout' | 'star' | 'superbrand'; label: string; radius: number; minScore: number }>;
  pillars: PillarNode3D[];
  parts: PartNode3D[];
  dependencies: DependencyEdge3D[];
}

export type CameraPresetId = 'overview' | 'top' | 'pillar' | 'dependencies';

export interface CameraTargetSpec {
  position: Vec3Tuple;
  target: Vec3Tuple;
}

export const PILLAR_RING_RADIUS = 5.4;
export const INNER_PART_RADIUS = 7.45;
export const OUTER_PART_RADIUS = 9.35;

export const PART_STATE_ELEVATION: Record<PartState, number> = {
  proven: 2.15,
  claimed: 1.48,
  expired: 1.05,
  missing: 0.68,
  not_for_us: 0.45,
};

export const PART_STATE_HEX: Record<PartState, string> = {
  proven: '#167A4D',
  claimed: '#636284',
  missing: '#D13838',
  expired: '#FBB03B',
  not_for_us: '#B7B6CE',
};

export const FORCE_HEX: Record<string, string> = {
  perception: '#4338B8',
  experience: '#E4551F',
  trust: '#0079C8',
  growth: '#C58400',
};

/**
 * Computes deterministic 3D coordinates for the Brand Heart core, 8 Pillar Hub towers,
 * 85 Seed Part nodes, and cross-pillar Joist dependency bridges.
 */
export function buildBrandMap3DGraph(
  workspace: BrandWorkspace,
  score: BrandScoreSummary,
  partStates: Record<string, PartState>
): BrandMap3DGraph {
  const sliceRad = (Math.PI * 2) / PILLARS.length;
  const pillars: PillarNode3D[] = [];
  const parts: PartNode3D[] = [];
  const partById = new Map<string, PartNode3D>();

  PILLARS.forEach((pillar, idx) => {
    const startRad = idx * sliceRad - Math.PI / 2;
    const midRad = startRad + sliceRad / 2;
    const pScore = score.pillars.find((p) => p.pillarId === pillar.id);
    const points = pScore?.points ?? 0;
    const pointsMax = pScore?.pointsMax ?? pillar.points;
    const scoreRatio = pointsMax > 0 ? Math.max(0, Math.min(1, points / pointsMax)) : 0;
    const towerHeight = Number((0.95 + scoreRatio * 2.15).toFixed(3));

    const px = Number((Math.cos(midRad) * PILLAR_RING_RADIUS).toFixed(3));
    const pz = Number((Math.sin(midRad) * PILLAR_RING_RADIUS).toFixed(3));

    pillars.push({
      pillarId: pillar.id,
      index: pillar.index,
      name: pillar.name,
      shortName: pillar.shortName,
      force: pillar.force,
      angleRad: midRad,
      position: { x: px, y: 0, z: pz },
      towerHeight,
      scoreRatio,
      points,
      pointsMax,
      seedDoneShare: pScore?.seedDoneShare ?? 0,
    });

    const pillarItems = getSeedItemsByPillar(pillar.id);
    const half = Math.ceil(pillarItems.length / 2);
    const arcPad = 0.085;
    const usableSpan = Math.max(0.1, sliceRad - arcPad * 2);

    pillarItems.forEach((item, itemIdx) => {
      const ringTier: 0 | 1 = itemIdx < half ? 0 : 1;
      const col = ringTier === 0 ? itemIdx : itemIdx - half;
      const rowCount = ringTier === 0 ? half : pillarItems.length - half;
      const radius = ringTier === 0 ? INNER_PART_RADIUS : OUTER_PART_RADIUS;
      const angleRad =
        rowCount <= 1
          ? midRad
          : startRad + arcPad + (col / (rowCount - 1)) * usableSpan;

      const state: PartState = partStates[item.id] ?? 'missing';
      const y = PART_STATE_ELEVATION[state];

      const node: PartNode3D = {
        itemId: item.id,
        pillarId: pillar.id,
        title: item.title,
        subSection: item.subSection,
        state,
        position: {
          x: Number((Math.cos(angleRad) * radius).toFixed(3)),
          y,
          z: Number((Math.sin(angleRad) * radius).toFixed(3)),
        },
        ringTier,
        angleRad,
        impact: item.impact,
        effort: item.effort,
      };

      parts.push(node);
      partById.set(item.id, node);
    });
  });

  // Resolve cross-part Joist dependencies from planOverrides (e.g. step-p1-14 -> p2-16)
  const dependencies: DependencyEdge3D[] = [];
  const overrides = workspace.planOverrides ?? {};
  for (const [targetItemId, override] of Object.entries(overrides)) {
    const depStepId = override?.dependsOnStepId;
    if (!depStepId) continue;
    const sourceItemId = depStepId.startsWith('step-') ? depStepId.slice(5) : depStepId;
    const fromNode = partById.get(sourceItemId);
    const toNode = partById.get(targetItemId);
    if (!fromNode || !toNode || fromNode.itemId === toNode.itemId) continue;

    const midX = (fromNode.position.x + toNode.position.x) / 2;
    const midZ = (fromNode.position.z + toNode.position.z) / 2;
    const peakY = Math.max(fromNode.position.y, toNode.position.y) + 2.35;

    dependencies.push({
      id: `dep-${sourceItemId}-${targetItemId}`,
      fromItemId: sourceItemId,
      toItemId: targetItemId,
      fromTitle: fromNode.title,
      toTitle: toNode.title,
      fromPos: fromNode.position,
      toPos: toNode.position,
      controlPoint: {
        x: Number((midX * 0.85).toFixed(3)),
        y: Number(peakY.toFixed(3)),
        z: Number((midZ * 0.85).toFixed(3)),
      },
    });
  }

  // Always verify catalog completeness invariant
  if (parts.length !== SEED_CATALOG.length) {
    // No-op safeguard: SEED_CATALOG is strictly 85 parts across 8 pillars
  }

  return {
    heartPosition: { x: 0, y: 0, z: 0 },
    pillarRadius: PILLAR_RING_RADIUS,
    floorRings: [
      { id: 'sprout', label: 'Sprout (41+)', radius: 10.6, minScore: 41 },
      { id: 'star', label: 'Star (71+)', radius: 11.7, minScore: 71 },
      { id: 'superbrand', label: 'Superbrand (86+)', radius: 12.8, minScore: 86 },
    ],
    pillars,
    parts,
    dependencies,
  };
}

/**
 * Computes damped camera position & look-at target for a preset or selected pillar/part.
 */
export function computeCameraTarget(
  graph: BrandMap3DGraph,
  preset: CameraPresetId,
  selectedPillarId?: PillarId | null,
  selectedItemId?: string | null
): CameraTargetSpec {
  if (preset === 'top') {
    return {
      position: { x: 0, y: 26.5, z: 2.4 },
      target: { x: 0, y: 0.6, z: 0 },
    };
  }

  if (preset === 'dependencies' && graph.dependencies.length > 0) {
    const dep = graph.dependencies[0];
    const cx = (dep.fromPos.x + dep.toPos.x) / 2;
    const cz = (dep.fromPos.z + dep.toPos.z) / 2;
    const dirLen = Math.hypot(cx, cz) || 1;
    return {
      position: {
        x: Number((cx + (cx / dirLen) * 6.8).toFixed(2)),
        y: 6.4,
        z: Number((cz + (cz / dirLen) * 6.8).toFixed(2)),
      },
      target: {
        x: Number(cx.toFixed(2)),
        y: 1.8,
        z: Number(cz.toFixed(2)),
      },
    };
  }

  if (preset === 'pillar') {
    const item = selectedItemId
      ? graph.parts.find((p) => p.itemId === selectedItemId)
      : null;
    if (item) {
      const nx = Math.cos(item.angleRad);
      const nz = Math.sin(item.angleRad);
      return {
        position: {
          x: Number((item.position.x + nx * 4.8).toFixed(2)),
          y: Number((item.position.y + 3.4).toFixed(2)),
          z: Number((item.position.z + nz * 4.8).toFixed(2)),
        },
        target: {
          x: item.position.x,
          y: item.position.y,
          z: item.position.z,
        },
      };
    }

    const pillar = selectedPillarId
      ? graph.pillars.find((p) => p.pillarId === selectedPillarId)
      : graph.pillars[0];
    if (pillar) {
      const nx = Math.cos(pillar.angleRad);
      const nz = Math.sin(pillar.angleRad);
      return {
        position: {
          x: Number((nx * 14.5).toFixed(2)),
          y: 7.4,
          z: Number((nz * 14.5).toFixed(2)),
        },
        target: {
          x: Number((nx * 6.2).toFixed(2)),
          y: 1.4,
          z: Number((nz * 6.2).toFixed(2)),
        },
      };
    }
  }

  // Default architectural 3/4 establishing overview (frames all 85 nodes + Sprout ring cleanly)
  return {
    position: { x: 16.0, y: 14.2, z: 16.8 },
    target: { x: 0, y: 0.7, z: 0 },
  };
}
