import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBrandMap3DGraph,
  computeCameraTarget,
  INNER_PART_RADIUS,
  OUTER_PART_RADIUS,
  PART_STATE_ELEVATION,
  PILLAR_RING_RADIUS,
} from './brandMap3d';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace, getPartState } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import type { PartState } from './types';

function computePartStates(ws: ReturnType<typeof createRumahMadeWorkspace>): Record<string, PartState> {
  const map: Record<string, PartState> = {};
  for (const item of SEED_CATALOG) {
    const rec = ws.items[item.id];
    if (rec === undefined && !item.appliesTo.includes(ws.brandType)) {
      map[item.id] = 'not_for_us';
    } else {
      map[item.id] = getPartState(rec);
    }
  }
  return map;
}

test('1. buildBrandMap3DGraph maps all 8 pillars and 85 Seed parts with state-encoded elevations', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG, new Date('2026-11-22T06:00:00Z'));
  const states = computePartStates(ws);

  const graph = buildBrandMap3DGraph(ws, score, states);

  assert.equal(graph.pillars.length, 8);
  assert.equal(graph.parts.length, 85);
  assert.equal(graph.floorRings.length, 3);

  // Every pillar sits at PILLAR_RING_RADIUS on ground y = 0
  for (const p of graph.pillars) {
    const dist = Math.hypot(p.position.x, p.position.z);
    assert.ok(Math.abs(dist - PILLAR_RING_RADIUS) < 0.05);
    assert.equal(p.position.y, 0);
    assert.ok(p.towerHeight >= 0.95 && p.towerHeight <= 3.15);
  }

  // Proven nodes sit higher than Missing nodes, and radii match dual concentric tiers
  const provenNode = graph.parts.find((n) => n.state === 'proven');
  const missingNode = graph.parts.find((n) => n.state === 'missing');
  assert.ok(provenNode && missingNode);
  assert.equal(provenNode.position.y, PART_STATE_ELEVATION.proven);
  assert.equal(missingNode.position.y, PART_STATE_ELEVATION.missing);
  assert.ok(provenNode.position.y > missingNode.position.y);

  for (const n of graph.parts) {
    const r = Math.hypot(n.position.x, n.position.z);
    const expectedR = n.ringTier === 0 ? INNER_PART_RADIUS : OUTER_PART_RADIUS;
    assert.ok(Math.abs(r - expectedR) < 0.05);
  }
});

test('2. buildBrandMap3DGraph extracts cross-pillar Joist dependency bridges from planOverrides', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG, new Date('2026-11-22T06:00:00Z'));
  const states = computePartStates(ws);

  const graph = buildBrandMap3DGraph(ws, score, states);

  assert.ok(graph.dependencies.length >= 1);
  const guidelineDep = graph.dependencies.find(
    (d) => d.fromItemId === 'p1-14' && d.toItemId === 'p2-16'
  );
  assert.ok(guidelineDep, 'Expected p1-14 -> p2-16 dependency arc');
  assert.ok(
    guidelineDep.controlPoint.y > Math.max(guidelineDep.fromPos.y, guidelineDep.toPos.y)
  );
});

test('3. Pillar tower heights rise deterministically between Rumah Made Start and Round 2', () => {
  const wsStart = createRumahMadeWorkspace(0);
  const wsRound2 = createRumahMadeWorkspace(2);
  const scoreStart = evaluateWorkspace(wsStart, SEED_CATALOG, new Date('2026-11-22T06:00:00Z'));
  const scoreRound2 = evaluateWorkspace(wsRound2, SEED_CATALOG, new Date('2026-11-22T06:00:00Z'));

  const gStart = buildBrandMap3DGraph(wsStart, scoreStart, computePartStates(wsStart));
  const gRound2 = buildBrandMap3DGraph(wsRound2, scoreRound2, computePartStates(wsRound2));

  const teamStart = gStart.pillars.find((p) => p.pillarId === 'team_branding')!;
  const teamRound2 = gRound2.pillars.find((p) => p.pillarId === 'team_branding')!;
  assert.ok(teamRound2.towerHeight > teamStart.towerHeight);
});

test('4. computeCameraTarget returns valid finite framing for overview, top, pillar, node, and dependencies', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG, new Date('2026-11-22T06:00:00Z'));
  const graph = buildBrandMap3DGraph(ws, score, computePartStates(ws));

  const overview = computeCameraTarget(graph, 'overview');
  const top = computeCameraTarget(graph, 'top');
  const focusPillar = computeCameraTarget(graph, 'pillar', 'visual_identity', null);
  const focusNode = computeCameraTarget(graph, 'pillar', 'visual_identity', 'p2-16');
  const deps = computeCameraTarget(graph, 'dependencies');

  for (const spec of [overview, top, focusPillar, focusNode, deps]) {
    assert.ok(Number.isFinite(spec.position.x) && Number.isFinite(spec.position.y) && Number.isFinite(spec.position.z));
    assert.ok(Number.isFinite(spec.target.x) && Number.isFinite(spec.target.y) && Number.isFinite(spec.target.z));
    assert.ok(spec.position.y > 0);
  }

  assert.ok(top.position.y > overview.position.y);
  const node = graph.parts.find((p) => p.itemId === 'p2-16')!;
  assert.equal(focusNode.target.x, node.position.x);
  assert.equal(focusNode.target.z, node.position.z);
});
