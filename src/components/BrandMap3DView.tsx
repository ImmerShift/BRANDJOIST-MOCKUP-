import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Eye,
  GitBranch,
  Maximize2,
  Minimize2,
  RotateCcw,
} from 'lucide-react';
import {
  buildBrandMap3DGraph,
  computeCameraTarget,
  type BrandMap3DGraph,
  type CameraPresetId,
} from '../domain/brandMap3d';
import { FLOOR_LABELS } from '../domain/scoring';
import type {
  BrandScoreSummary,
  BrandWorkspace,
  PartState,
  PillarId,
} from '../domain/types';
import {
  createBrandMap3DScene,
  detectSoftwareWebGL,
  type BrandMap3DSceneController,
} from './brandMap3dScene';

interface BrandMap3DViewProps {
  workspace: BrandWorkspace;
  score: BrandScoreSummary;
  partStates: Record<string, PartState>;
  stateCounts: Record<PartState, number>;
  stateFilter: PartState | 'all';
  selectedPillarId: PillarId;
  selectedItemId: string | null;
  hoveredNodeId?: string | null;
  onHoverNode?: (nodeId: string | null) => void;
  isFullscreen: boolean;
  resetViewSignal?: number;
  onToggleFullscreen: () => void;
  onChangeStateFilter: (filter: PartState | 'all') => void;
  onSelectPillar: (pillarId: PillarId) => void;
  onSelectPart: (pillarId: PillarId, itemId: string) => void;
  onJumpToMission: (pillarId: PillarId, itemId?: string) => void;
}

interface ProjectedPillarLabel {
  pillarId: PillarId;
  shortName: string;
  scoreText: string;
  x: number;
  y: number;
  visible: boolean;
}

interface HoverReadout {
  title: string;
  subtitle: string;
  stateLabel?: string;
  x: number;
  y: number;
}

const STATE_LABELS: Record<PartState, string> = {
  proven: 'Proven',
  claimed: 'Claimed',
  missing: 'Missing',
  expired: 'Expired',
  not_for_us: 'Not for us',
};

// Pre-allocated scratch vectors for 3D->2D projection & raycasting
const _projVec = new THREE.Vector3();
const _ndc = new THREE.Vector2();

export function BrandMap3DView({
  workspace,
  score,
  partStates,
  stateCounts,
  stateFilter,
  selectedPillarId,
  selectedItemId,
  hoveredNodeId = null,
  onHoverNode,
  isFullscreen,
  resetViewSignal = 0,
  onToggleFullscreen,
  onChangeStateFilter,
  onSelectPillar,
  onSelectPart,
  onJumpToMission,
}: BrandMap3DViewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [pillarLabels, setPillarLabels] = useState<ProjectedPillarLabel[]>([]);
  const [hoverReadout, setHoverReadout] = useState<HoverReadout | null>(null);

  const graph = useMemo(
    () => buildBrandMap3DGraph(workspace, score, partStates),
    [workspace, score, partStates]
  );

  // Refs for stable WebGL lifecycle without tearing down canvas on React updates
  const graphRef = useRef<BrandMap3DGraph>(graph);
  graphRef.current = graph;

  const propsRef = useRef({
    earnedFloor: score.earnedFloor,
    stateFilter,
    selectedPillarId,
    selectedItemId,
    onSelectPillar,
    onSelectPart,
    onHoverNode,
  });
  propsRef.current = {
    earnedFloor: score.earnedFloor,
    stateFilter,
    selectedPillarId,
    selectedItemId,
    onSelectPillar,
    onSelectPart,
    onHoverNode,
  };

  const hoveredRef = useRef<{ itemId: string | null; pillarId: PillarId | null }>({
    itemId: null,
    pillarId: null,
  });

  const sceneCtrlRef = useRef<BrandMap3DSceneController | null>(null);
  const requestRenderRef = useRef<() => void>(() => {});
  const cameraGoalRef = useRef<{
    pos: THREE.Vector3;
    target: THREE.Vector3;
    active: boolean;
  }>({
    pos: new THREE.Vector3(16.0, 14.2, 16.8),
    target: new THREE.Vector3(0, 0.7, 0),
    active: false,
  });

  // Keyboard shortcuts (H to collapse/expand bottom dock, Esc to exit fullscreen)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'Escape' && isFullscreen) {
        onToggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, onToggleFullscreen]);

  // Initialize Three.js WebGLRenderer, OrbitControls, Raycaster, and on-demand render loop ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const rect = container.getBoundingClientRect();
    const initW = Math.max(320, Math.floor(rect.width || 680));
    const initH = Math.max(360, Math.floor(rect.height || 540));
    renderer.setSize(initW, initH);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.2, 140);
    const initialCam = computeCameraTarget(graphRef.current, 'overview');
    camera.position.set(initialCam.position.x, initialCam.position.y, initialCam.position.z);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(initialCam.target.x, initialCam.target.y, initialCam.target.z);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 5.5;
    controls.maxDistance = 32;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.update();

    const ctrl = createBrandMap3DScene(renderer, graphRef.current, isSoftwareGl);
    sceneCtrlRef.current = ctrl;

    ctrl.updateGraph({
      graph: graphRef.current,
      earnedFloor: propsRef.current.earnedFloor,
      stateFilter: propsRef.current.stateFilter,
      selectedPillarId: propsRef.current.selectedPillarId,
      selectedItemId: propsRef.current.selectedItemId,
      hoveredItemId: null,
      hoveredPillarId: null,
    });

    if (!isSoftwareGl) {
      renderer.compile(ctrl.scene, camera);
    }

    // Coalesced on-demand renderer with WebGL2 fence sync on software WebGL
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTickMs = performance.now();
    let lastLabelSyncMs = 0;

    function syncProjectedLabels(force = false) {
      const now = performance.now();
      if (!force && now - lastLabelSyncMs < 90) return;
      lastLabelSyncMs = now;
      const w = renderer.domElement.clientWidth;
      const h = renderer.domElement.clientHeight;
      if (w <= 0 || h <= 0) return;

      const next: ProjectedPillarLabel[] = [];
      for (const p of graphRef.current.pillars) {
        const handle = ctrl.pillarHandles.get(p.pillarId);
        const topY = 0.24 + (handle ? handle.currentHeight : p.towerHeight) + 0.62;
        _projVec.set(p.position.x, topY, p.position.z).project(camera);
        const visible = _projVec.z < 1 && _projVec.z > -1;
        const sx = (_projVec.x * 0.5 + 0.5) * w;
        const sy = (-_projVec.y * 0.5 + 0.5) * h;
        next.push({
          pillarId: p.pillarId,
          shortName: p.shortName,
          scoreText: `${p.points.toFixed(1)}/${p.pointsMax}`,
          x: Math.round(sx),
          y: Math.round(sy),
          visible: visible && sx > 28 && sx < w - 28 && sy > 24 && sy < h - 24,
        });
      }
      setPillarLabels(next);
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        const now = performance.now();
        const dt = Math.min(0.1, Math.max(0.001, (now - lastTickMs) / 1000));
        lastTickMs = now;

        let needsMoreFrames = false;

        // Exponentially damped scripted camera transitions
        if (cameraGoalRef.current.active) {
          if (isSoftwareGl) {
            camera.position.copy(cameraGoalRef.current.pos);
            controls.target.copy(cameraGoalRef.current.target);
            cameraGoalRef.current.active = false;
          } else {
            const alpha = 1 - Math.exp(-7.5 * dt);
            camera.position.lerp(cameraGoalRef.current.pos, alpha);
            controls.target.lerp(cameraGoalRef.current.target, alpha);
            const posDist = camera.position.distanceTo(cameraGoalRef.current.pos);
            const tgtDist = controls.target.distanceTo(cameraGoalRef.current.target);
            if (posDist < 0.03 && tgtDist < 0.03) {
              camera.position.copy(cameraGoalRef.current.pos);
              controls.target.copy(cameraGoalRef.current.target);
              cameraGoalRef.current.active = false;
            } else {
              needsMoreFrames = true;
            }
          }
        }

        const controlsChanged = controls.update();
        if (controlsChanged && controls.enableDamping) {
          needsMoreFrames = true;
        }

        const visualsMoving = ctrl.stepVisuals(isSoftwareGl ? 1.0 : dt);
        if (visualsMoving) {
          needsMoreFrames = true;
        }

        renderer.render(ctrl.scene, camera);
        syncProjectedLabels(!needsMoreFrames);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || needsMoreFrames)) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    requestRenderRef.current = requestRender;

    // User dragging cancels scripted camera glide immediately
    const onControlStart = () => {
      cameraGoalRef.current.active = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    // Raycasting on dedicated proxy targets (throttled pointermove + crisp click)
    const raycaster = new THREE.Raycaster();
    let lastHoverCheck = 0;
    let pointerDownPos = { x: 0, y: 0 };

    function pickTarget(clientX: number, clientY: number) {
      const bounds = renderer.domElement.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return null;
      _ndc.x = ((clientX - bounds.left) / bounds.width) * 2 - 1;
      _ndc.y = -((clientY - bounds.top) / bounds.height) * 2 + 1;
      raycaster.setFromCamera(_ndc, camera);

      // Check 85 instanced Seed Parts first (front-most interactive nodes)
      const partHits = raycaster.intersectObject(ctrl.partHitInstanced, false);
      if (partHits.length > 0 && typeof partHits[0].instanceId === 'number') {
        const part = graphRef.current.parts[partHits[0].instanceId];
        if (part) {
          return {
            kind: 'part' as const,
            part,
            screenX: clientX - bounds.left,
            screenY: clientY - bounds.top,
          };
        }
      }

      // Check 8 Pillar Hub towers
      const pillarHits = raycaster.intersectObjects(ctrl.pillarHitMeshes, false);
      if (pillarHits.length > 0) {
        const pid = pillarHits[0].object.userData?.pillarId as PillarId | undefined;
        const pillar = pid ? graphRef.current.pillars.find((p) => p.pillarId === pid) : undefined;
        if (pillar) {
          return {
            kind: 'pillar' as const,
            pillar,
            screenX: clientX - bounds.left,
            screenY: clientY - bounds.top,
          };
        }
      }

      return null;
    }

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 45) return;
      lastHoverCheck = now;

      const hit = pickTarget(e.clientX, e.clientY);
      const nextItemId = hit?.kind === 'part' ? hit.part.itemId : null;
      const nextPillarId = hit?.kind === 'pillar' ? hit.pillar.pillarId : null;

      renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';

      if (hit?.kind === 'part') {
        setHoverReadout({
          title: hit.part.title,
          subtitle: hit.part.subSection,
          stateLabel: STATE_LABELS[hit.part.state],
          x: hit.screenX,
          y: hit.screenY,
        });
      } else if (hit?.kind === 'pillar') {
        setHoverReadout({
          title: hit.pillar.name,
          subtitle: `${hit.pillar.points.toFixed(1)} / ${hit.pillar.pointsMax} pts`,
          x: hit.screenX,
          y: hit.screenY,
        });
      } else {
        setHoverReadout(null);
      }

      if (hoveredRef.current.itemId !== nextItemId || hoveredRef.current.pillarId !== nextPillarId) {
        hoveredRef.current = { itemId: nextItemId, pillarId: nextPillarId };
        propsRef.current.onHoverNode?.(
          nextItemId ?? (nextPillarId ? `pillar-${nextPillarId}` : null)
        );
        ctrl.updateGraph({
          graph: graphRef.current,
          earnedFloor: propsRef.current.earnedFloor,
          stateFilter: propsRef.current.stateFilter,
          selectedPillarId: propsRef.current.selectedPillarId,
          selectedItemId: propsRef.current.selectedItemId,
          hoveredItemId: nextItemId,
          hoveredPillarId: nextPillarId,
        });
        requestRender();
      }
    };

    const onPointerLeave = () => {
      setHoverReadout(null);
      if (hoveredRef.current.itemId || hoveredRef.current.pillarId) {
        hoveredRef.current = { itemId: null, pillarId: null };
        propsRef.current.onHoverNode?.(null);
        ctrl.updateGraph({
          graph: graphRef.current,
          earnedFloor: propsRef.current.earnedFloor,
          stateFilter: propsRef.current.stateFilter,
          selectedPillarId: propsRef.current.selectedPillarId,
          selectedItemId: propsRef.current.selectedItemId,
          hoveredItemId: null,
          hoveredPillarId: null,
        });
        requestRender();
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const onPointerUp = (e: PointerEvent) => {
      const dragDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dragDist > 6) return; // User was orbiting, not clicking a node

      const hit = pickTarget(e.clientX, e.clientY);
      if (!hit) return;

      if (hit.kind === 'part') {
        propsRef.current.onSelectPart(hit.part.pillarId, hit.part.itemId);
        const goal = computeCameraTarget(graphRef.current, 'pillar', hit.part.pillarId, hit.part.itemId);
        cameraGoalRef.current.pos.set(goal.position.x, goal.position.y, goal.position.z);
        cameraGoalRef.current.target.set(goal.target.x, goal.target.y, goal.target.z);
        cameraGoalRef.current.active = true;
        setCameraPreset('pillar');
        requestRender();
      } else if (hit.kind === 'pillar') {
        propsRef.current.onSelectPillar(hit.pillar.pillarId);
        const goal = computeCameraTarget(graphRef.current, 'pillar', hit.pillar.pillarId, null);
        cameraGoalRef.current.pos.set(goal.position.x, goal.position.y, goal.position.z);
        cameraGoalRef.current.target.set(goal.target.x, goal.target.y, goal.target.z);
        cameraGoalRef.current.active = true;
        setCameraPreset('pillar');
        requestRender();
      }
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // WebGL context loss safety
    const onContextLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
    };
    const onContextRestored = () => {
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Responsive ResizeObserver
    const resizeObserver = new ResizeObserver(() => {
      if (disposed) return;
      const r = container.getBoundingClientRect();
      const w = Math.max(300, Math.floor(r.width));
      const h = Math.max(320, Math.floor(r.height));
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      ctrl.dispose();
      sceneCtrlRef.current = null;
      renderer.dispose();
      container.innerHTML = '';
    };
  }, []);

  // Push React state/graph/hover updates into the existing Three.js scene without remounting
  useEffect(() => {
    const ctrl = sceneCtrlRef.current;
    if (!ctrl) return;

    let resolvedHoveredItemId = hoveredRef.current.itemId;
    let resolvedHoveredPillarId = hoveredRef.current.pillarId;
    if (hoveredNodeId) {
      if (hoveredNodeId.startsWith('pillar-')) {
        resolvedHoveredItemId = null;
        resolvedHoveredPillarId = hoveredNodeId.slice(7) as PillarId;
      } else if (hoveredNodeId !== 'brand-heart') {
        resolvedHoveredItemId = hoveredNodeId;
        resolvedHoveredPillarId = null;
      }
    } else if (!hoveredRef.current.itemId && !hoveredRef.current.pillarId) {
      resolvedHoveredItemId = null;
      resolvedHoveredPillarId = null;
    } else if (hoveredNodeId === null) {
      resolvedHoveredItemId = null;
      resolvedHoveredPillarId = null;
    }

    ctrl.updateGraph({
      graph,
      earnedFloor: score.earnedFloor,
      stateFilter,
      selectedPillarId,
      selectedItemId,
      hoveredItemId: resolvedHoveredItemId,
      hoveredPillarId: resolvedHoveredPillarId,
    });
    requestRenderRef.current();
  }, [graph, score.earnedFloor, stateFilter, selectedPillarId, selectedItemId, hoveredNodeId]);

  // Glide camera when user selects a specific item from the right-hand Inspector list
  useEffect(() => {
    if (!selectedItemId) return;
    const goal = computeCameraTarget(graphRef.current, 'pillar', selectedPillarId, selectedItemId);
    cameraGoalRef.current.pos.set(goal.position.x, goal.position.y, goal.position.z);
    cameraGoalRef.current.target.set(goal.target.x, goal.target.y, goal.target.z);
    cameraGoalRef.current.active = true;
    setCameraPreset('pillar');
    requestRenderRef.current();
  }, [selectedItemId, selectedPillarId]);

  function applyCameraPreset(preset: CameraPresetId) {
    setCameraPreset(preset);
    const goal = computeCameraTarget(graph, preset, selectedPillarId, selectedItemId);
    cameraGoalRef.current.pos.set(goal.position.x, goal.position.y, goal.position.z);
    cameraGoalRef.current.target.set(goal.target.x, goal.target.y, goal.target.z);
    cameraGoalRef.current.active = true;
    requestRenderRef.current();
  }

  const lastResetSignalRef = useRef(resetViewSignal);
  useEffect(() => {
    if (resetViewSignal !== lastResetSignalRef.current) {
      lastResetSignalRef.current = resetViewSignal;
      applyCameraPreset('overview');
    }
  }, [resetViewSignal]);

  const selectedPartNode = selectedItemId
    ? graph.parts.find((p) => p.itemId === selectedItemId) ?? null
    : null;
  const selectedPillarNode = graph.pillars.find((p) => p.pillarId === selectedPillarId) ?? graph.pillars[0];

  const wrapperClass = isFullscreen
    ? 'fixed inset-0 z-50 w-screen h-screen bg-[#ECEEF6] overflow-hidden'
    : 'relative w-full h-[490px] rounded-xl border border-[#D9D9E7] bg-[#ECEEF6] overflow-hidden';

  if (webglUnavailable) {
    return (
      <div className="w-full h-[460px] rounded-xl border border-[#D9D9E7] bg-[#F5F5FA] flex flex-col items-center justify-center p-6 text-center space-y-2">
        <p className="font-display text-base font-bold text-[#17163F]">
          3D Interactive Brand Map requires WebGL
        </p>
        <p className="text-xs text-[#55547A] max-w-md">
          Your browser could not start a WebGL context. Switch to the 2D Radial Map above to explore all 8 pillars and 85 Seed parts.
        </p>
      </div>
    );
  }

  return (
    <div
      className={wrapperClass}
      data-testid="brand-map-3d-viewport"
      data-selected-pillar={selectedPillarId}
      data-selected-part={selectedItemId ?? ''}
      data-camera-preset={cameraPreset}
    >
      {/* Isolated WebGL Mount Container (never re-rendered with sibling overlays) */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Projected Semantic Pillar Labels (sharp DOM text, clickable, non-blocking) */}
      {showLabels && (
        <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
          {pillarLabels.map((lbl) => {
            if (!lbl.visible) return null;
            const isSel = lbl.pillarId === selectedPillarId;
            return (
              <button
                key={lbl.pillarId}
                type="button"
                onClick={() => {
                  onSelectPillar(lbl.pillarId);
                  const goal = computeCameraTarget(graph, 'pillar', lbl.pillarId, null);
                  cameraGoalRef.current.pos.set(goal.position.x, goal.position.y, goal.position.z);
                  cameraGoalRef.current.target.set(goal.target.x, goal.target.y, goal.target.z);
                  cameraGoalRef.current.active = true;
                  setCameraPreset('pillar');
                  requestRenderRef.current();
                }}
                style={{
                  transform: `translate3d(${lbl.x}px, ${lbl.y}px, 0) translate(-50%, -100%)`,
                }}
                className={`pointer-events-auto absolute top-0 left-0 rounded-md font-semibold whitespace-nowrap transition-colors ${
                  isFullscreen ? 'px-2 py-0.5 text-[11px]' : 'px-1.5 py-0.5 text-[10px]'
                } ${
                  isSel
                    ? 'bg-[#1B1464] text-white border border-[#1B1464]'
                    : 'bg-[rgba(255,255,255,0.92)] text-[#17163F] border border-[#D9D9E7] hover:border-[#1B1464]'
                }`}
              >
                <span>{lbl.shortName}</span>{' '}
                <span className={`font-mono ${isSel ? 'text-[#FBB03B]' : 'text-[#55547A]'}`}>
                  {lbl.scoreText}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Compact Top-Left Minimal Spec Bar (solid rgba, zero backdrop-filter over WebGL) */}
      <div className="absolute top-3 left-3 z-20 flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[rgba(255,255,255,0.94)] border border-[#D9D9E7] text-xs tabular-nums">
        {isFullscreen && (
          <>
            <span className="font-display font-bold text-[#17163F] whitespace-nowrap">
              {workspace.name}
            </span>
            <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
          </>
        )}
        <span className="font-mono font-semibold text-[#1B1464] whitespace-nowrap">
          IBE {score.ibeScore.toFixed(1)}
        </span>
        <span aria-hidden="true" className="text-[#9E9DB8]">·</span>
        <span className="font-mono font-semibold text-[#167A4D] whitespace-nowrap">
          Truth {score.truthIndex.toFixed(1)}%
        </span>
        {isFullscreen && (
          <>
            <span aria-hidden="true" className="text-[#9E9DB8] hidden sm:inline">·</span>
            <span className="text-[#55547A] whitespace-nowrap hidden sm:inline">
              {FLOOR_LABELS[score.earnedFloor]} floor
            </span>
          </>
        )}
      </div>

      {/* Top-Right Fullscreen Expand/Exit Button */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setShowLabels((prev) => !prev)}
          aria-pressed={showLabels}
          title={showLabels ? 'Hide 3D pillar labels' : 'Show 3D pillar labels'}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[rgba(255,255,255,0.94)] border border-[#D9D9E7] text-[#17163F] hover:border-[#1B1464] whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{showLabels ? 'Labels On' : 'Labels Off'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
        >
          {isFullscreen ? (
            <>
              <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              Exit Fullscreen
            </>
          ) : (
            <>
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              Expand 3D
            </>
          )}
        </button>
      </div>

      {/* Pointer Hover Readout (follows hovered node cleanly without covering center) */}
      {hoverReadout && (
        <div
          style={{
            transform: `translate3d(${Math.min(Math.max(16, hoverReadout.x + 14), 560)}px, ${Math.max(54, hoverReadout.y - 44)}px, 0)`,
          }}
          className="pointer-events-none absolute top-0 left-0 z-30 px-3 py-2 rounded-lg bg-[rgba(23,22,63,0.95)] text-white text-xs max-w-[260px]"
        >
          <p className="font-semibold leading-snug">{hoverReadout.title}</p>
          <p className="text-[11px] text-[#C9CAE8] mt-0.5">
            {hoverReadout.subtitle}
            {hoverReadout.stateLabel ? ` · ${hoverReadout.stateLabel}` : ''}
          </p>
        </div>
      )}

      {/* Unified Collapsible Bottom Control Dock (Zero Mid-Side Occlusion, <= 15% Viewport Height) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center max-w-[min(920px,96%)] w-auto">
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          aria-expanded={!dockCollapsed}
          className="inline-flex items-center gap-1.5 px-3 py-1 mb-1 text-[11px] font-semibold rounded-md bg-[rgba(255,255,255,0.94)] border border-[#D9D9E7] text-[#55547A] hover:text-[#17163F] whitespace-nowrap"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              Show Controls (H)
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              Hide Controls (H)
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="w-full px-3.5 py-2.5 rounded-xl bg-[rgba(255,255,255,0.96)] border border-[#D9D9E7] flex flex-wrap items-center justify-center gap-2.5 text-xs">
            {/* Camera View Presets */}
            <div
              role="group"
              aria-label="3D camera presets"
              className="inline-flex items-center gap-0.5 p-0.5 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg"
            >
              <button
                type="button"
                onClick={() => applyCameraPreset('overview')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 font-semibold rounded-md whitespace-nowrap ${
                  cameraPreset === 'overview'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                Overview
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('top')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 font-semibold rounded-md whitespace-nowrap ${
                  cameraPreset === 'top'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                <Compass className="w-3 h-3" aria-hidden="true" />
                Top-Down
              </button>
              <button
                type="button"
                onClick={() => applyCameraPreset('pillar')}
                className={`px-2.5 py-1 font-semibold rounded-md whitespace-nowrap ${
                  cameraPreset === 'pillar'
                    ? 'bg-[#1B1464] text-white'
                    : 'text-[#55547A] hover:text-[#17163F]'
                }`}
              >
                Focus Selected
              </button>
              {graph.dependencies.length > 0 && (
                <button
                  type="button"
                  onClick={() => applyCameraPreset('dependencies')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 font-semibold rounded-md whitespace-nowrap ${
                    cameraPreset === 'dependencies'
                      ? 'bg-[#FBB03B] text-[#1B1464]'
                      : 'text-[#55547A] hover:text-[#17163F]'
                  }`}
                >
                  <GitBranch className="w-3 h-3" aria-hidden="true" />
                  Dependencies ({graph.dependencies.length})
                </button>
              )}
            </div>

            {/* State Filter Controls (visible directly in fullscreen dock) */}
            {isFullscreen && (
              <div
                role="group"
                aria-label="Filter 3D nodes by proof state"
                className="inline-flex items-center gap-0.5 p-0.5 bg-[#F5F5FA] border border-[#D9D9E7] rounded-lg"
              >
                {(
                  [
                    ['all', 'All'],
                    ['proven', `Proven (${stateCounts.proven})`],
                    ['claimed', `Claimed (${stateCounts.claimed})`],
                    ['missing', `Missing (${stateCounts.missing})`],
                    ['expired', `Expired (${stateCounts.expired})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onChangeStateFilter(key)}
                    className={`px-2 py-1 font-semibold rounded-md whitespace-nowrap ${
                      stateFilter === key
                        ? 'bg-white text-[#1B1464]'
                        : 'text-[#55547A] hover:text-[#17163F]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* Quick Action for Selected Node in Fullscreen Mode */}
            {isFullscreen && (
              <div className="flex items-center gap-2 pl-2 border-l border-[#D9D9E7]">
                <span className="text-[#17163F] font-semibold max-w-[200px] truncate">
                  {selectedPartNode ? selectedPartNode.title : selectedPillarNode.shortName}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onToggleFullscreen();
                    onJumpToMission(selectedPillarId, selectedPartNode?.itemId);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 font-semibold rounded-md bg-[#1B1464] text-white hover:bg-[#130e4a] whitespace-nowrap"
                >
                  Open Mission
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
