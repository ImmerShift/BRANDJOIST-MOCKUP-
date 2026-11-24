import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBrandMapD3Graph,
  buildDependencyArcPath,
  clampNodePosition,
  clampZoomScale,
  computeCenterViewTransform,
  computeContextMenuPosition,
  computeFocusNodeTransform,
  computeHoverNeighborhood,
  computeLayoutTargets,
  computeMinimapViewportRect,
  computePillarClusters,
  computeZoomTransformForMinimapPoint,
  D3_CANVAS_VIEWBOX,
  D3_ZOOM_MAX,
  D3_ZOOM_MIN,
  formatZoomPercent,
  getNodeContextActions,
  isZoomIdentity,
  runForceAutoLayout,
  searchBrandMapNodes,
} from './brandMapD3';
import { createRumahMadeWorkspace } from './sampleData';
import { evaluateWorkspace, getPartState } from './scoring';
import { SEED_CATALOG } from './seedCatalog';
import type { PartState } from './types';

function computePartStates(workspace: ReturnType<typeof createRumahMadeWorkspace>) {
  const map: Record<string, PartState> = {};
  for (const item of SEED_CATALOG) {
    const rec = workspace.items[item.id];
    if (rec === undefined && !item.appliesTo.includes(workspace.brandType)) {
      map[item.id] = 'not_for_us';
    } else {
      map[item.id] = getPartState(rec);
    }
  }
  return map;
}

test('buildBrandMapD3Graph produces 94 draggable nodes (1 heart + 8 pillars + 85 parts) and links', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const states = computePartStates(ws);
  const graph = buildBrandMapD3Graph(ws, score, states);

  const hearts = graph.nodes.filter((n) => n.kind === 'heart');
  const pillars = graph.nodes.filter((n) => n.kind === 'pillar');
  const parts = graph.nodes.filter((n) => n.kind === 'part');
  const deps = graph.links.filter((l) => l.kind === 'dependency');

  assert.equal(hearts.length, 1);
  assert.equal(pillars.length, 8);
  assert.equal(parts.length, 85);
  assert.equal(graph.nodes.length, 94);
  assert.equal(graph.links.filter((l) => l.kind === 'pillar_spoke').length, 8);
  assert.equal(graph.links.filter((l) => l.kind === 'part_spoke').length, 85);
  assert.ok(deps.length >= 1, 'Expected at least 1 cross-pillar Joist dependency edge');
});

test('clampNodePosition keeps dragged nodes strictly inside canvas viewBox bounds', () => {
  const clampedLow = clampNodePosition(-5000, -5000, 23);
  const clampedHigh = clampNodePosition(5000, 5000, 23);

  assert.ok(clampedLow.x >= D3_CANVAS_VIEWBOX.minX + 23);
  assert.ok(clampedLow.y >= D3_CANVAS_VIEWBOX.minY + 23);
  assert.ok(clampedHigh.x <= D3_CANVAS_VIEWBOX.minX + D3_CANVAS_VIEWBOX.width - 23);
  assert.ok(clampedHigh.y <= D3_CANVAS_VIEWBOX.minY + D3_CANVAS_VIEWBOX.height - 23);
});

test('positionOverrides reposition heart, pillar, and part nodes and sync connected links', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const states = computePartStates(ws);
  const graph = buildBrandMapD3Graph(ws, score, states, {
    'brand-heart': { x: 420, y: 290 },
    'pillar-core_story': { x: 510, y: 180 },
    'p1-01': { x: 580, y: 120 },
  });

  const heart = graph.nodes.find((n) => n.id === 'brand-heart')!;
  const pillar = graph.nodes.find((n) => n.id === 'pillar-core_story')!;
  const part = graph.nodes.find((n) => n.id === 'p1-01')!;
  const spoke = graph.links.find((l) => l.id === 'link-heart-core_story')!;
  const partSpoke = graph.links.find((l) => l.id === 'link-core_story-p1-01')!;

  assert.equal(heart.x, 420);
  assert.equal(heart.y, 290);
  assert.equal(heart.repositioned, true);
  assert.equal(pillar.x, 510);
  assert.equal(pillar.y, 180);
  assert.equal(part.x, 580);
  assert.equal(part.y, 120);

  // Links must follow the repositioned endpoints
  assert.equal(spoke.sourceX, 420);
  assert.equal(spoke.sourceY, 290);
  assert.equal(spoke.targetX, 510);
  assert.equal(spoke.targetY, 180);
  assert.equal(partSpoke.sourceX, 510);
  assert.equal(partSpoke.sourceY, 180);
  assert.equal(partSpoke.targetX, 580);
  assert.equal(partSpoke.targetY, 120);
});

test('buildDependencyArcPath returns a valid quadratic SVG curve between two points', () => {
  const path = buildDependencyArcPath(100, 120, 420, 260);
  assert.match(path, /^M 100\.00 120\.00 Q -?\d+\.\d{2} -?\d+\.\d{2} 420\.00 260\.00$/);
});

test('d3-zoom helpers clamp scale bounds, format percentages, and detect identity transforms', () => {
  assert.equal(clampZoomScale(0.05), D3_ZOOM_MIN);
  assert.equal(clampZoomScale(12), D3_ZOOM_MAX);
  assert.equal(clampZoomScale(Number.NaN), 1);
  assert.equal(formatZoomPercent(1.25), '125%');
  assert.equal(formatZoomPercent(0.5), '50%');
  assert.equal(isZoomIdentity({ x: 0, y: 0, k: 1 }), true);
  assert.equal(isZoomIdentity({ x: 40, y: 0, k: 1 }), false);
  assert.equal(isZoomIdentity({ x: 0, y: 0, k: 1.5 }), false);
});

test('computeCenterViewTransform returns centered identity transform for standard map and fits extended nodes', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const states = computePartStates(ws);
  const graph = buildBrandMapD3Graph(ws, score, states);

  const standard = computeCenterViewTransform(graph.nodes);
  assert.deepEqual(standard, { x: 0, y: 0, k: 1 });

  const extended = computeCenterViewTransform([
    ...graph.nodes,
    { x: 900, y: 340, radius: 10 },
  ]);
  assert.ok(extended.k < 1 && extended.k >= D3_ZOOM_MIN);
  assert.ok(Number.isFinite(extended.x) && Number.isFinite(extended.y));
});

test('computeHoverNeighborhood identifies connected links and neighboring nodes for heart, pillar, and dependency parts', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const states = computePartStates(ws);
  const graph = buildBrandMapD3Graph(ws, score, states);

  // 1. Null hover returns empty neighborhood
  const empty = computeHoverNeighborhood(null, graph.links);
  assert.equal(empty.hoveredNodeId, null);
  assert.equal(empty.neighborNodeIds.size, 0);
  assert.equal(empty.connectedLinkIds.size, 0);

  // 2. Hovering Brand Heart highlights all 8 pillar hubs and 8 pillar spokes
  const heartHover = computeHoverNeighborhood('brand-heart', graph.links);
  assert.equal(heartHover.neighborNodeIds.size, 8);
  assert.equal(heartHover.connectedLinkIds.size, 8);
  assert.equal(heartHover.neighborNodeIds.has('pillar-core_story'), true);
  assert.equal(heartHover.connectedLinkIds.has('link-heart-core_story'), true);

  // 3. Hovering a Pillar Hub highlights Brand Heart + all child Seed Parts of that pillar
  const coreStoryParts = graph.nodes.filter((n) => n.kind === 'part' && n.pillarId === 'core_story');
  const pillarHover = computeHoverNeighborhood('pillar-core_story', graph.links);
  assert.equal(pillarHover.neighborNodeIds.has('brand-heart'), true);
  assert.equal(pillarHover.neighborNodeIds.size, coreStoryParts.length + 1);
  assert.equal(pillarHover.connectedLinkIds.size, coreStoryParts.length + 1);
  assert.equal(pillarHover.connectedLinkIds.has('link-heart-core_story'), true);

  // 4. Hovering a Seed Part with a Joist dependency highlights its pillar hub, dependency partner, and both links
  const depLink = graph.links.find((l) => l.kind === 'dependency')!;
  assert.ok(depLink, 'Expected sample workspace to include a dependency link');
  const depSourceHover = computeHoverNeighborhood(depLink.sourceId, graph.links);
  assert.equal(depSourceHover.connectedLinkIds.has(depLink.id), true);
  assert.equal(depSourceHover.neighborNodeIds.has(depLink.targetId), true);
  assert.equal(depSourceHover.dependencyNeighborIds.has(depLink.targetId), true);
  // Also connected to its parent pillar hub
  const sourcePart = graph.nodes.find((n) => n.id === depLink.sourceId)!;
  assert.equal(depSourceHover.neighborNodeIds.has(`pillar-${sourcePart.pillarId}`), true);
});

test('computeContextMenuPosition keeps menus inside container bounds and flips near edges', () => {
  const center = computeContextMenuPosition(240, 200, 680, 456, 232, 204, 12);
  assert.equal(center.left, 254);
  assert.equal(center.top, 182);

  // Clicking near right and bottom edges must flip left and clamp upward
  const bottomRight = computeContextMenuPosition(660, 440, 680, 456, 232, 204, 12);
  assert.ok(bottomRight.left >= 12 && bottomRight.left + 232 <= 668);
  assert.ok(bottomRight.top >= 12 && bottomRight.top + 204 <= 444);

  // Clicking near top-left edge must stay padded inside container
  const topLeft = computeContextMenuPosition(4, 4, 680, 456, 232, 204, 12);
  assert.ok(topLeft.left >= 12);
  assert.ok(topLeft.top >= 12);
});

test('getNodeContextActions returns tailored quick actions for part, not_for_us part, pillar, and heart nodes', () => {
  const partActions = getNodeContextActions({ kind: 'part', state: 'proven', repositioned: false });
  assert.deepEqual(
    partActions.map((a) => a.label),
    ['Edit Item', 'View Mission', 'Mark as Not For Us']
  );

  const notForUsPart = getNodeContextActions({ kind: 'part', state: 'not_for_us', repositioned: true });
  assert.deepEqual(
    notForUsPart.map((a) => a.label),
    ['Edit Item', 'View Mission', 'Include in Seed Map', 'Reset Node Position']
  );

  const pillarActions = getNodeContextActions({ kind: 'pillar', repositioned: false });
  assert.deepEqual(
    pillarActions.map((a) => a.label),
    ['View Mission', 'Inspect Pillar']
  );

  const heartActions = getNodeContextActions({ kind: 'heart', repositioned: false });
  assert.deepEqual(
    heartActions.map((a) => a.label),
    ['Open Brand Heart', 'Center Map']
  );
});

test('runForceAutoLayout untangles cluttered nodes into collision-free circular and grid layouts', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const states = computePartStates(ws);
  const graph = buildBrandMapD3Graph(ws, score, states);

  // Simulate severely cluttered canvas by piling nodes together
  const clutteredNodes = graph.nodes.map((n, i) => ({
    ...n,
    x: 120 + (i % 5) * 4,
    y: 140 + Math.floor(i / 5) * 3,
  }));

  // 1. Balanced circular d3-force layout
  const circularPos = runForceAutoLayout(clutteredNodes, graph.links, 'circular');
  assert.equal(Object.keys(circularPos).length, 94);
  const heartCircular = circularPos['brand-heart'];
  assert.ok(
    Math.hypot(heartCircular.x - D3_CANVAS_VIEWBOX.cx, heartCircular.y - D3_CANVAS_VIEWBOX.cy) < 12,
    'Brand Heart should settle centered in circular layout'
  );

  // Verify no pair of nodes overlaps in circular layout
  for (let i = 0; i < graph.nodes.length; i++) {
    for (let j = i + 1; j < graph.nodes.length; j++) {
      const a = graph.nodes[i];
      const b = graph.nodes[j];
      const dist = Math.hypot(circularPos[a.id].x - circularPos[b.id].x, circularPos[a.id].y - circularPos[b.id].y);
      assert.ok(
        dist >= a.radius + b.radius - 1,
        `Circular layout overlap between ${a.id} and ${b.id} (dist=${dist.toFixed(1)})`
      );
    }
  }

  // 2. Balanced 4x2 pillar-grouped grid d3-force layout
  const gridTargets = computeLayoutTargets(graph.nodes, 'grid');
  assert.ok(gridTargets['brand-heart'].y < 100, 'Brand Heart targets top center in grid layout');

  const gridPos = runForceAutoLayout(clutteredNodes, graph.links, 'grid');
  assert.equal(Object.keys(gridPos).length, 94);
  assert.ok(gridPos['brand-heart'].y < 110, 'Brand Heart should settle near top center in grid layout');

  // Verify all 8 pillars sit cleanly in two balanced rows inside viewBox bounds
  const pillarYs = graph.nodes
    .filter((n) => n.kind === 'pillar')
    .map((n) => gridPos[n.id].y);
  const topRowCount = pillarYs.filter((y) => y > 130 && y < 260).length;
  const bottomRowCount = pillarYs.filter((y) => y > 360 && y < 500).length;
  assert.equal(topRowCount, 4);
  assert.equal(bottomRowCount, 4);

  // Verify zero node overlaps in grid layout
  for (let i = 0; i < graph.nodes.length; i++) {
    for (let j = i + 1; j < graph.nodes.length; j++) {
      const a = graph.nodes[i];
      const b = graph.nodes[j];
      const dist = Math.hypot(gridPos[a.id].x - gridPos[b.id].x, gridPos[a.id].y - gridPos[b.id].y);
      assert.ok(
        dist >= a.radius + b.radius - 1,
        `Grid layout overlap between ${a.id} and ${b.id} (dist=${dist.toFixed(1)})`
      );
    }
  }
});

test('searchBrandMapNodes matches keywords across labels, pillars, states, and ranks relevant matches first', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const partStates = computePartStates(ws);
  const graph = buildBrandMapD3Graph(ws, score, partStates);

  // Empty query returns zero matches
  const empty = searchBrandMapNodes(graph.nodes, '   ');
  assert.equal(empty.matchedNodeIds.size, 0);
  assert.equal(empty.orderedMatches.length, 0);

  // Keyword "logo" finds logo Seed Parts cleanly
  const primaryLogoNode = graph.nodes.find((n) =>
    n.label.toLowerCase().includes('primary logo master file')
  );
  assert.ok(primaryLogoNode, 'Expected Primary logo master file node to exist in catalog');
  const logoRes = searchBrandMapNodes(graph.nodes, 'logo');
  assert.ok(logoRes.orderedMatches.length >= 3, 'Expected at least 3 logo matches');
  assert.ok(logoRes.matchedNodeIds.has(primaryLogoNode.id), 'Expected Primary logo master file to match');
  assert.ok(logoRes.matchedPillarIds.has('visual_identity'));

  // Multi-token search narrows cleanly (case-insensitive)
  const multi = searchBrandMapNodes(graph.nodes, 'LOGO vector');
  assert.equal(multi.orderedMatches.length, 1);
  assert.equal(multi.orderedMatches[0].id, primaryLogoNode.id);

  // Brand Heart matches "heart"
  const heartRes = searchBrandMapNodes(graph.nodes, 'heart');
  assert.ok(heartRes.matchedNodeIds.has('brand-heart'));
  assert.equal(heartRes.orderedMatches[0].id, 'brand-heart');

  // Pillar name matches the Pillar hub plus its Seed Parts
  const marketRes = searchBrandMapNodes(graph.nodes, 'Market Plan');
  assert.ok(marketRes.matchedNodeIds.has('pillar-market_plan'));
  assert.equal(marketRes.orderedMatches[0].id, 'pillar-market_plan');

  // State keyword "expired" finds expired items
  const expiredRes = searchBrandMapNodes(graph.nodes, 'expired');
  assert.ok(expiredRes.orderedMatches.length >= 1);
  assert.ok(expiredRes.orderedMatches.every((n) => n.state === 'expired'));

  // Nonsense query returns 0 matches
  const none = searchBrandMapNodes(graph.nodes, 'zzzxxyyynomatch');
  assert.equal(none.orderedMatches.length, 0);
  assert.equal(none.matchedNodeIds.size, 0);
});

test('computeFocusNodeTransform centers any target node precisely in the SVG viewBox', () => {
  const targetNode = { x: 148, y: 520 };
  const tf = computeFocusNodeTransform(targetNode, 1.85);
  assert.equal(tf.k, 1.85);
  const projectedX = targetNode.x * tf.k + tf.x;
  const projectedY = targetNode.y * tf.k + tf.y;
  assert.ok(Math.abs(projectedX - D3_CANVAS_VIEWBOX.cx) < 0.05);
  assert.ok(Math.abs(projectedY - D3_CANVAS_VIEWBOX.cy) < 0.05);

  // Clamps excessive scale to D3_ZOOM_MAX
  const clamped = computeFocusNodeTransform(targetNode, 99);
  assert.equal(clamped.k, D3_ZOOM_MAX);
});

test('hierarchical pillar clustering groups nodes by pillarId into 8 disjoint enclosing clusters and adapts to drag', () => {
  const ws = createRumahMadeWorkspace(0);
  const score = evaluateWorkspace(ws, SEED_CATALOG);
  const partStates = computePartStates(ws);
  const graph = buildBrandMapD3Graph(ws, score, partStates, {}, 'cluster');

  assert.equal(graph.clusters.length, 8);
  const totalPartsInClusters = graph.clusters.reduce((sum, c) => sum + c.partCount, 0);
  assert.equal(totalPartsInClusters, 85);

  // Every pillar member (pillar hub + its Seed Parts) must lie cleanly inside its cluster boundary
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  for (const cluster of graph.clusters) {
    assert.ok(cluster.memberIds.length >= 8, `Expected hub + parts in ${cluster.pillarId}`);
    for (const memberId of cluster.memberIds) {
      const m = nodeById.get(memberId);
      assert.ok(m, `Missing member node ${memberId}`);
      assert.equal(m.pillarId, cluster.pillarId);
      const distFromClusterCenter = Math.hypot(m.x - cluster.cx, m.y - cluster.cy) + m.radius;
      assert.ok(
        distFromClusterCenter <= cluster.radius,
        `Node ${m.id} exceeds cluster ${cluster.pillarId} boundary (${distFromClusterCenter.toFixed(1)} > ${cluster.radius})`
      );
    }
  }

  // Adjacent cluster pods must not overlap each other
  for (let i = 0; i < graph.clusters.length; i++) {
    for (let j = i + 1; j < graph.clusters.length; j++) {
      const a = graph.clusters[i];
      const b = graph.clusters[j];
      const dist = Math.hypot(a.cx - b.cx, a.cy - b.cy);
      assert.ok(
        dist >= a.radius + b.radius - 2,
        `Cluster pods ${a.pillarId} and ${b.pillarId} overlap (dist=${dist.toFixed(1)}, rSum=${(a.radius + b.radius).toFixed(1)})`
      );
    }
  }

  // Zero pairwise node collisions inside hierarchical cluster layout
  for (let i = 0; i < graph.nodes.length; i++) {
    for (let j = i + 1; j < graph.nodes.length; j++) {
      const a = graph.nodes[i];
      const b = graph.nodes[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      assert.ok(
        dist >= a.radius + b.radius - 1,
        `Cluster layout node overlap between ${a.id} and ${b.id} (dist=${dist.toFixed(1)})`
      );
    }
  }

  // Dragging a Seed Part expands its pillar cluster boundary to continue enclosing it
  const samplePart = graph.nodes.find((n) => n.kind === 'part' && n.pillarId === 'core_story')!;
  const beforeCluster = graph.clusters.find((c) => c.pillarId === 'core_story')!;
  const draggedNodes = graph.nodes.map((n) =>
    n.id === samplePart.id ? { ...n, x: n.x + 85, y: n.y - 40 } : n
  );
  const afterClusters = computePillarClusters(draggedNodes);
  const afterCluster = afterClusters.find((c) => c.pillarId === 'core_story')!;
  assert.ok(
    afterCluster.radius > beforeCluster.radius,
    'Dragging a member node should grow its cluster enclosure'
  );
  const movedPart = draggedNodes.find((n) => n.id === samplePart.id)!;
  assert.ok(
    Math.hypot(movedPart.x - afterCluster.cx, movedPart.y - afterCluster.cy) + movedPart.radius <=
      afterCluster.radius,
    'Dragged member node should stay enclosed inside updated pillar cluster boundary'
  );

  // Force auto-layout in cluster mode untangles cluttered nodes cleanly
  const cluttered = graph.nodes.map((n, idx) => ({
    ...n,
    x: D3_CANVAS_VIEWBOX.cx + ((idx % 9) - 4) * 14,
    y: D3_CANVAS_VIEWBOX.cy + (Math.floor(idx / 9) - 5) * 14,
  }));
  const settled = runForceAutoLayout(cluttered, graph.links, 'cluster');
  assert.equal(Object.keys(settled).length, 94);
  for (let i = 0; i < graph.nodes.length; i++) {
    for (let j = i + 1; j < graph.nodes.length; j++) {
      const a = graph.nodes[i];
      const b = graph.nodes[j];
      const dist = Math.hypot(settled[a.id].x - settled[b.id].x, settled[a.id].y - settled[b.id].y);
      assert.ok(
        dist >= a.radius + b.radius - 1,
        `Force cluster layout overlap between ${a.id} and ${b.id} (dist=${dist.toFixed(1)})`
      );
    }
  }
});

test('mini-map viewport rect accurately tracks identity, zoom, pan, focus, and click-to-pan navigation', () => {
  // 1. Identity transform on canonical aspect covers 100% of the Brand Map viewBox
  const identityVp = computeMinimapViewportRect({ x: 0, y: 0, k: 1 });
  assert.equal(identityVp.clampedX, D3_CANVAS_VIEWBOX.minX);
  assert.equal(identityVp.clampedY, D3_CANVAS_VIEWBOX.minY);
  assert.equal(identityVp.clampedWidth, D3_CANVAS_VIEWBOX.width);
  assert.equal(identityVp.clampedHeight, D3_CANVAS_VIEWBOX.height);
  assert.equal(identityVp.visiblePercent, 100);

  // 2. Zooming in 2x halves the visible viewport bounds cleanly around the center
  const centered2x = computeFocusNodeTransform({ x: D3_CANVAS_VIEWBOX.cx, y: D3_CANVAS_VIEWBOX.cy }, 2);
  const zoomedVp = computeMinimapViewportRect(centered2x);
  assert.ok(Math.abs(zoomedVp.width - D3_CANVAS_VIEWBOX.width / 2) < 0.2);
  assert.ok(Math.abs(zoomedVp.height - D3_CANVAS_VIEWBOX.height / 2) < 0.2);
  assert.ok(Math.abs(zoomedVp.centerX - D3_CANVAS_VIEWBOX.cx) < 0.2);
  assert.ok(Math.abs(zoomedVp.centerY - D3_CANVAS_VIEWBOX.cy) < 0.2);
  assert.equal(zoomedVp.visiblePercent, 25);

  // 3. Focusing an off-center node aligns the mini-map viewport center directly onto that node
  //    even on a wide non-square SVG container (660x456)
  const target = { x: 515, y: 190 };
  const focusTf = computeFocusNodeTransform(target, 1.85);
  const wideVp = computeMinimapViewportRect(focusTf, { width: 660, height: 456 });
  assert.ok(Math.abs(wideVp.centerX - target.x) < 0.2);
  assert.ok(Math.abs(wideVp.centerY - target.y) < 0.2);
  assert.ok(wideVp.clampedWidth < D3_CANVAS_VIEWBOX.width);
  assert.ok(wideVp.clampedHeight < D3_CANVAS_VIEWBOX.height);

  // 4. Panning content right (positive transform.x) shifts visible world viewport left
  const pannedRight = computeMinimapViewportRect({ x: 120, y: -80, k: 1.5 });
  const base15 = computeMinimapViewportRect({ x: 0, y: 0, k: 1.5 });
  assert.ok(pannedRight.centerX < base15.centerX);
  assert.ok(pannedRight.centerY > base15.centerY);

  // 5. Clicking a point in the mini-map computes a transform that centers the viewport on that point
  const navTf = computeZoomTransformForMinimapPoint(180, 490, 2.0);
  const navVp = computeMinimapViewportRect(navTf, { width: 660, height: 456 });
  assert.equal(navTf.k, 2);
  assert.ok(Math.abs(navVp.centerX - 180) < 0.2);
  assert.ok(Math.abs(navVp.centerY - 490) < 0.2);
});



