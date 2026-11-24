import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  FORCE_HEX,
  PART_STATE_HEX,
  type BrandMap3DGraph,
  type PillarNode3D,
} from '../domain/brandMap3d';
import type { FloorId, PartState, PillarId } from '../domain/types';

// Pre-allocated module-level scratch objects (zero GC in render/update loops)
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _mutedColor = new THREE.Color('#D4D5E4');

export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(20, 18, 58, 0.65)');
  grad.addColorStop(0.5, 'rgba(20, 18, 58, 0.24)');
  grad.addColorStop(1, 'rgba(20, 18, 58, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStudioFloorTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 1024;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  // Soft architectural alabaster-cool studio floor
  const bgGrad = ctx.createRadialGradient(size / 2, size / 2, 40, size / 2, size / 2, size / 2);
  bgGrad.addColorStop(0, '#F7F8FC');
  bgGrad.addColorStop(0.65, '#EFEFF8');
  bgGrad.addColorStop(1, '#E6E7F2');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle architectural drafting compass lines
  const cx = size / 2;
  const cy = size / 2;
  ctx.strokeStyle = 'rgba(27, 20, 100, 0.065)';
  ctx.lineWidth = 1.25;
  for (const r of [110, 185, 255, 320, 390, 455]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 8 pillar radial sector guides
  ctx.strokeStyle = 'rgba(27, 20, 100, 0.055)';
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI * 2) / 8 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 72, cy + Math.sin(a) * 72);
    ctx.lineTo(cx + Math.cos(a) * 475, cy + Math.sin(a) * 475);
    ctx.stroke();
  }

  // Fine mineral studio micro-grain
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bCtx = bumpCanvas.getContext('2d')!;
  const imgData = bCtx.createImageData(256, 256);
  let seed = 4219;
  for (let i = 0; i < imgData.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = 120 + (seed % 26);
    imgData.data[i] = v;
    imgData.data[i + 1] = v;
    imgData.data[i + 2] = v;
    imgData.data[i + 3] = 255;
  }
  bCtx.putImageData(imgData, 0, 0);

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.anisotropy = maxAnisotropy;

  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(8, 8);
  bump.anisotropy = maxAnisotropy;

  return { albedo, bump };
}

export function createDialRingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1B1464';
  ctx.fillRect(0, 0, w, h);

  // Calibrated tick marks around the Brand Heart bezel
  for (let i = 0; i < 64; i++) {
    const x = (i / 64) * w;
    const isMajor = i % 8 === 0;
    ctx.fillStyle = isMajor ? '#FBB03B' : 'rgba(232, 232, 248, 0.5)';
    ctx.fillRect(x, isMajor ? 10 : 20, isMajor ? 3 : 1.5, isMajor ? 44 : 24);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Composite 7-part architectural Brand Heart core grounded at y = 0.
 */
function buildBrandHeartCore(
  dialTex: THREE.CanvasTexture,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean
): {
  group: THREE.Group;
  crystalMesh: THREE.Mesh;
  crystalMaterial: THREE.MeshPhysicalMaterial;
  gimbalGroup: THREE.Group;
} {
  const group = new THREE.Group();
  group.name = 'brand-heart-core';

  // 1. Soft radial contact shadow grounded at y = 0.015
  const shadowPlane = new THREE.Mesh(
    new THREE.CircleGeometry(2.5, 36),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = 0.015;
  group.add(shadowPlane);

  // 2. Stepped architectural lathe pedestal (matte indigo-obsidian)
  const plinthPoints = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(1.85, 0),
    new THREE.Vector2(1.85, 0.14),
    new THREE.Vector2(1.62, 0.28),
    new THREE.Vector2(1.52, 0.28),
    new THREE.Vector2(1.42, 0.56),
    new THREE.Vector2(1.02, 0.72),
    new THREE.Vector2(0.95, 0.92),
    new THREE.Vector2(0.01, 0.92),
  ];
  const plinthGeo = new THREE.LatheGeometry(plinthPoints, 24);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: '#1B1464',
    roughness: 0.76,
    metalness: 0.14,
  });
  const plinthMesh = new THREE.Mesh(plinthGeo, plinthMat);
  plinthMesh.castShadow = !isSoftwareGl;
  plinthMesh.receiveShadow = !isSoftwareGl;
  group.add(plinthMesh);

  // 3. Calibrated compass dial band (medium sheen)
  const dialBand = new THREE.Mesh(
    new THREE.CylinderGeometry(1.45, 1.54, 0.26, 32, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: dialTex,
      roughness: 0.38,
      metalness: 0.45,
    })
  );
  dialBand.position.y = 0.43;
  group.add(dialBand);

  // 4. Brushed-brass equatorial collar ring (high metalness contrast)
  const brassMat = new THREE.MeshStandardMaterial({
    color: '#DCA844',
    roughness: 0.22,
    metalness: 0.9,
  });
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(1.64, 0.065, 14, 48), brassMat);
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.28;
  group.add(baseRing);

  // 5. Meridian gimbal assembly (3 curved ribs + equatorial ring)
  const gimbalGroup = new THREE.Group();
  gimbalGroup.position.y = 2.08;
  const titaniumMat = new THREE.MeshStandardMaterial({
    color: '#C7CAE2',
    roughness: 0.24,
    metalness: 0.86,
  });
  const eqRing = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.042, 12, 48), titaniumMat);
  eqRing.rotation.x = Math.PI / 2;
  gimbalGroup.add(eqRing);

  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI) / 3;
    const arcPts: THREE.Vector3[] = [];
    for (let s = 0; s <= 18; s++) {
      const t = (s / 18) * Math.PI - Math.PI / 2;
      const r = 1.24;
      arcPts.push(new THREE.Vector3(Math.cos(t) * Math.cos(angle) * r, Math.sin(t) * r, Math.cos(t) * Math.sin(angle) * r));
    }
    const curve = new THREE.CatmullRomCurve3(arcPts);
    const rib = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.028, 8, false), brassMat);
    gimbalGroup.add(rib);
  }
  group.add(gimbalGroup);

  // 6. Sculpted faceted Brand Heart crystal core
  const crystalMaterial = new THREE.MeshPhysicalMaterial({
    color: '#2B2296',
    roughness: 0.14,
    metalness: 0.24,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
    emissive: '#1B1464',
    emissiveIntensity: 0.32,
  });
  const crystalMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.86, 0), crystalMaterial);
  crystalMesh.position.y = 2.08;
  crystalMesh.castShadow = !isSoftwareGl;
  group.add(crystalMesh);

  // 7. Crown finial spire at top of gimbal
  const finialPts = [
    new THREE.Vector2(0.01, 0),
    new THREE.Vector2(0.22, 0),
    new THREE.Vector2(0.14, 0.14),
    new THREE.Vector2(0.05, 0.36),
    new THREE.Vector2(0.0, 0.44),
  ];
  const finial = new THREE.Mesh(new THREE.LatheGeometry(finialPts, 16), brassMat);
  finial.position.y = 3.24;
  group.add(finial);

  return { group, crystalMesh, crystalMaterial, gimbalGroup };
}

export interface PillarVisualHandle {
  pillarId: PillarId;
  group: THREE.Group;
  shaftMesh: THREE.Mesh;
  collarMesh: THREE.Mesh;
  capMesh: THREE.Mesh;
  capMaterial: THREE.MeshStandardMaterial;
  hitMesh: THREE.Mesh;
  currentHeight: number;
  targetHeight: number;
}

/**
 * Composite 5-part Pillar Hub tower anchored bottom-center at y = 0.
 */
function buildPillarTower(
  pillar: PillarNode3D,
  shadowTex: THREE.CanvasTexture,
  isSoftwareGl: boolean
): PillarVisualHandle {
  const group = new THREE.Group();
  group.position.set(pillar.position.x, 0, pillar.position.z);
  group.name = `pillar-${pillar.pillarId}`;

  // 1. Grounded contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.18, 24),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  group.add(shadow);

  // 2. Hexagonal matte architectural stone foundation
  const baseMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.72, 0.84, 0.24, 6),
    new THREE.MeshStandardMaterial({
      color: '#E6E7F2',
      roughness: 0.82,
      metalness: 0.08,
    })
  );
  baseMesh.position.y = 0.12;
  baseMesh.castShadow = !isSoftwareGl;
  baseMesh.receiveShadow = !isSoftwareGl;
  group.add(baseMesh);

  // 3. Tapered fluted lathe shaft (unit height = 1, scaled smoothly by towerHeight)
  const shaftPts = [
    new THREE.Vector2(0.46, 0),
    new THREE.Vector2(0.44, 0.12),
    new THREE.Vector2(0.36, 0.88),
    new THREE.Vector2(0.42, 1.0),
  ];
  const forceColor = FORCE_HEX[pillar.force] ?? '#4338B8';
  const shaftMesh = new THREE.Mesh(
    new THREE.LatheGeometry(shaftPts, 12),
    new THREE.MeshStandardMaterial({
      color: forceColor,
      roughness: 0.44,
      metalness: 0.22,
    })
  );
  shaftMesh.position.y = 0.24;
  shaftMesh.scale.y = pillar.towerHeight;
  shaftMesh.castShadow = !isSoftwareGl;
  shaftMesh.receiveShadow = !isSoftwareGl;
  group.add(shaftMesh);

  // 4. Brushed metallic collar ring tracking top of shaft
  const collarMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.46, 0.052, 12, 28),
    new THREE.MeshStandardMaterial({
      color: '#D7DAEC',
      roughness: 0.22,
      metalness: 0.88,
    })
  );
  collarMesh.rotation.x = Math.PI / 2;
  collarMesh.position.y = 0.24 + pillar.towerHeight;
  group.add(collarMesh);

  // 5. Beveled hexagonal beacon crown
  const capMaterial = new THREE.MeshStandardMaterial({
    color: '#FFFFFF',
    roughness: 0.18,
    metalness: 0.3,
    emissive: forceColor,
    emissiveIntensity: 0.18,
  });
  const capMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, 0.18, 6), capMaterial);
  capMesh.position.y = 0.24 + pillar.towerHeight + 0.11;
  capMesh.castShadow = !isSoftwareGl;
  group.add(capMesh);

  // Invisible simplified raycast proxy cylinder
  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.86, 0.86, 3.6, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 1.8;
  hitMesh.userData = { kind: 'pillar', pillarId: pillar.pillarId };
  group.add(hitMesh);

  return {
    pillarId: pillar.pillarId,
    group,
    shaftMesh,
    collarMesh,
    capMesh,
    capMaterial,
    hitMesh,
    currentHeight: pillar.towerHeight,
    targetHeight: pillar.towerHeight,
  };
}

export interface BrandMap3DSceneController {
  scene: THREE.Scene;
  pillarHandles: Map<PillarId, PillarVisualHandle>;
  pillarHitMeshes: THREE.Object3D[];
  partHitInstanced: THREE.InstancedMesh;
  updateGraph: (params: {
    graph: BrandMap3DGraph;
    earnedFloor: FloorId;
    stateFilter: PartState | 'all';
    selectedPillarId: PillarId;
    selectedItemId: string | null;
    hoveredItemId: string | null;
    hoveredPillarId: PillarId | null;
  }) => void;
  stepVisuals: (dt: number) => boolean;
  dispose: () => void;
}

export function createBrandMap3DScene(
  renderer: THREE.WebGLRenderer,
  initialGraph: BrandMap3DGraph,
  isSoftwareGl: boolean
): BrandMap3DSceneController {
  const scene = new THREE.Scene();
  const bgColor = new THREE.Color('#ECEEF6');
  scene.background = bgColor;
  scene.fog = new THREE.FogExp2('#ECEEF6', 0.0155);

  // Studio PBR Environment Reflections (on every device so GPU & software WebGL match)
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  pmremGenerator.dispose();

  // Balanced 3-Point Warm/Cool Studio Rig
  const hemiLight = new THREE.HemisphereLight('#DCE8FF', '#C4C2D8', 0.95);
  hemiLight.position.set(0, 26, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#FFF3DC', 1.85);
  keyLight.position.set(13, 21, 12);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 4;
    keyLight.shadow.camera.far = 48;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 16;
    keyLight.shadow.camera.bottom = -16;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#8FA2FF', 0.58);
  rimLight.position.set(-14, 10, -14);
  scene.add(rimLight);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const floorTextures = createStudioFloorTextures(maxAniso);
  const dialTex = createDialRingTexture(maxAniso);
  const shadowTex = createContactShadowTexture();

  // Expansive studio ground disc fading smoothly into horizon fog
  const floorMesh = new THREE.Mesh(
    new THREE.CircleGeometry(42, 64),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTextures.albedo,
      bumpMap: floorTextures.bump,
      bumpScale: 0.015,
      roughness: 0.88,
      metalness: 0.04,
    })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = !isSoftwareGl;
  scene.add(floorMesh);

  // Raised metallic floor threshold rings (Sprout 41+, Star 71+, Superbrand 86+)
  const floorRingMats = new Map<string, THREE.MeshStandardMaterial>();
  for (const ring of initialGraph.floorRings) {
    const ringMat = new THREE.MeshStandardMaterial({
      color: ring.id === 'sprout' ? '#8C8EB8' : '#C2C4DA',
      roughness: 0.32,
      metalness: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    floorRingMats.set(ring.id, ringMat);
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(ring.radius - 0.045, ring.radius + 0.045, 96),
      ringMat
    );
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.024;
    scene.add(ringMesh);
  }

  // Hero Composite Brand Heart Core (7 parts)
  const heartCore = buildBrandHeartCore(dialTex, shadowTex, isSoftwareGl);
  scene.add(heartCore.group);

  // 8 Composite Pillar Hub Towers + Heart-to-Pillar Architectural Bridge Arcs
  const pillarHandles = new Map<PillarId, PillarVisualHandle>();
  const pillarHitMeshes: THREE.Object3D[] = [];
  const bridgeMat = new THREE.MeshStandardMaterial({
    color: '#9D9EC2',
    roughness: 0.34,
    metalness: 0.72,
  });

  for (const pillar of initialGraph.pillars) {
    const handle = buildPillarTower(pillar, shadowTex, isSoftwareGl);
    scene.add(handle.group);
    pillarHandles.set(pillar.pillarId, handle);
    pillarHitMeshes.push(handle.hitMesh);

    // Subtle arched structural joist from Brand Heart plinth to Pillar Hub base
    const dirX = Math.cos(pillar.angleRad);
    const dirZ = Math.sin(pillar.angleRad);
    const bridgeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dirX * 1.68, 0.24, dirZ * 1.68),
      new THREE.Vector3(dirX * 3.35, 0.56, dirZ * 3.35),
      new THREE.Vector3(dirX * (initialGraph.pillarRadius - 0.68), 0.22, dirZ * (initialGraph.pillarRadius - 0.68)),
    ]);
    const bridgeMesh = new THREE.Mesh(
      new THREE.TubeGeometry(bridgeCurve, 18, 0.038, 8, false),
      bridgeMat
    );
    bridgeMesh.castShadow = !isSoftwareGl;
    scene.add(bridgeMesh);
  }

  // 85 Interactive Seed Part Nodes — 2-part InstancedMesh (faceted core + brushed collar) + hit proxy
  const partCount = initialGraph.parts.length;
  const partCoreGeo = new THREE.OctahedronGeometry(0.24, 1);
  const partCoreMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.26,
    metalness: 0.32,
  });
  const partCoreInstanced = new THREE.InstancedMesh(partCoreGeo, partCoreMat, partCount);
  partCoreInstanced.castShadow = !isSoftwareGl;
  partCoreInstanced.frustumCulled = false;
  scene.add(partCoreInstanced);

  const partCollarGeo = new THREE.TorusGeometry(0.3, 0.036, 10, 24);
  partCollarGeo.rotateX(Math.PI / 2);
  const partCollarMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.84,
  });
  const partCollarInstanced = new THREE.InstancedMesh(partCollarGeo, partCollarMat, partCount);
  partCollarInstanced.frustumCulled = false;
  scene.add(partCollarInstanced);

  const partHitGeo = new THREE.SphereGeometry(0.46, 10, 10);
  const partHitMat = new THREE.MeshBasicMaterial({ visible: false });
  const partHitInstanced = new THREE.InstancedMesh(partHitGeo, partHitMat, partCount);
  partHitInstanced.frustumCulled = false;
  partHitInstanced.userData = { kind: 'part_instanced' };
  scene.add(partHitInstanced);

  // Structural filaments: (1) Pillar crown -> Node spoke + (2) Node -> Floor elevation drop stem
  const linePositions = new Float32Array(partCount * 4 * 3);
  const lineColors = new Float32Array(partCount * 4 * 3);
  const filamentsGeo = new THREE.BufferGeometry();
  filamentsGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
  filamentsGeo.setAttribute('color', new THREE.BufferAttribute(lineColors, 3));
  const filamentsMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.52,
  });
  const filamentsLines = new THREE.LineSegments(filamentsGeo, filamentsMat);
  filamentsLines.frustumCulled = false;
  scene.add(filamentsLines);

  // Cross-pillar Joist Dependency Bridge group (rebuilt when dependencies change)
  const dependencyGroup = new THREE.Group();
  dependencyGroup.name = 'joist-dependencies';
  scene.add(dependencyGroup);

  const depMaterial = new THREE.MeshStandardMaterial({
    color: '#FBB03B',
    roughness: 0.22,
    metalness: 0.78,
    emissive: '#9A6400',
    emissiveIntensity: 0.28,
  });
  let lastDepSignature = '';

  // Active selection & hover orbital halo rings
  const selectionHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.046, 12, 36),
    new THREE.MeshStandardMaterial({
      color: '#F15A24',
      roughness: 0.22,
      metalness: 0.45,
      emissive: '#F15A24',
      emissiveIntensity: 0.35,
    })
  );
  selectionHalo.rotation.x = Math.PI / 2;
  selectionHalo.visible = false;
  scene.add(selectionHalo);

  const hoverHalo = new THREE.Mesh(
    new THREE.TorusGeometry(0.44, 0.032, 10, 32),
    new THREE.MeshStandardMaterial({
      color: '#1B1464',
      roughness: 0.25,
      metalness: 0.5,
      emissive: '#4338B8',
      emissiveIntensity: 0.25,
    })
  );
  hoverHalo.rotation.x = Math.PI / 2;
  hoverHalo.visible = false;
  scene.add(hoverHalo);

  function rebuildDependencies(graph: BrandMap3DGraph) {
    const sig = graph.dependencies
      .map((d) => `${d.id}:${d.fromPos.y}:${d.toPos.y}`)
      .join('|');
    if (sig === lastDepSignature) return;
    lastDepSignature = sig;

    while (dependencyGroup.children.length > 0) {
      const child = dependencyGroup.children[0] as THREE.Mesh;
      dependencyGroup.remove(child);
      child.geometry.dispose();
    }

    for (const dep of graph.dependencies) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(dep.fromPos.x, dep.fromPos.y, dep.fromPos.z),
        new THREE.Vector3(dep.controlPoint.x, dep.controlPoint.y, dep.controlPoint.z),
        new THREE.Vector3(dep.toPos.x, dep.toPos.y, dep.toPos.z),
      ]);
      const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.048, 10, false);
      const mesh = new THREE.Mesh(tubeGeo, depMaterial);
      dependencyGroup.add(mesh);
    }
  }

  function updateGraph({
    graph,
    earnedFloor,
    stateFilter,
    selectedPillarId,
    selectedItemId,
    hoveredItemId,
    hoveredPillarId,
  }: {
    graph: BrandMap3DGraph;
    earnedFloor: FloorId;
    stateFilter: PartState | 'all';
    selectedPillarId: PillarId;
    selectedItemId: string | null;
    hoveredItemId: string | null;
    hoveredPillarId: PillarId | null;
  }) {
    // Update Brand Heart crystal accent based on earned floor
    if (earnedFloor === 'superbrand') {
      heartCore.crystalMaterial.color.set('#D98B14');
      heartCore.crystalMaterial.emissive.set('#8A5A00');
    } else if (earnedFloor === 'star') {
      heartCore.crystalMaterial.color.set('#0071BC');
      heartCore.crystalMaterial.emissive.set('#004A7A');
    } else if (earnedFloor === 'sprout') {
      heartCore.crystalMaterial.color.set('#167A4D');
      heartCore.crystalMaterial.emissive.set('#0C4D2F');
    } else {
      heartCore.crystalMaterial.color.set('#2B2296');
      heartCore.crystalMaterial.emissive.set('#1B1464');
    }

    // Highlight earned floor threshold ring
    const sproutMat = floorRingMats.get('sprout');
    if (sproutMat) {
      sproutMat.color.set(earnedFloor !== 'seed' ? '#167A4D' : '#9698BE');
    }

    // Compute 3D hover neighborhood (parent pillar, child parts, and dependency partners)
    const hoveredPartObj = hoveredItemId
      ? graph.parts.find((p) => p.itemId === hoveredItemId) ?? null
      : null;
    const hoverConnectedPartIds = new Set<string>();
    const hoverConnectedPillarIds = new Set<PillarId>();

    if (hoveredPartObj) {
      hoverConnectedPillarIds.add(hoveredPartObj.pillarId);
      for (const dep of graph.dependencies) {
        if (dep.fromItemId === hoveredPartObj.itemId) {
          hoverConnectedPartIds.add(dep.toItemId);
        } else if (dep.toItemId === hoveredPartObj.itemId) {
          hoverConnectedPartIds.add(dep.fromItemId);
        }
      }
    } else if (hoveredPillarId) {
      hoverConnectedPillarIds.add(hoveredPillarId);
      for (const part of graph.parts) {
        if (part.pillarId === hoveredPillarId) {
          hoverConnectedPartIds.add(part.itemId);
        }
      }
    }
    const isHoverActive = Boolean(hoveredItemId || hoveredPillarId);

    // Update 8 Pillar Hub target heights and selection/hover glow
    const pillarTopMap = new Map<PillarId, THREE.Vector3>();
    for (const pillar of graph.pillars) {
      const handle = pillarHandles.get(pillar.pillarId);
      if (!handle) continue;
      handle.targetHeight = pillar.towerHeight;
      const isSelected = pillar.pillarId === selectedPillarId;
      const isHovered = pillar.pillarId === hoveredPillarId;
      const isHoverNeighbor = hoverConnectedPillarIds.has(pillar.pillarId);
      handle.capMaterial.emissiveIntensity = isSelected
        ? 0.65
        : isHovered || isHoverNeighbor
          ? 0.52
          : isHoverActive
            ? 0.06
            : 0.14;
      handle.capMaterial.color.set(
        isSelected ? '#FFF4D6' : isHovered || isHoverNeighbor ? '#E8F3FF' : '#FFFFFF'
      );
      pillarTopMap.set(
        pillar.pillarId,
        new THREE.Vector3(pillar.position.x, 0.24 + pillar.towerHeight + 0.08, pillar.position.z)
      );
    }

    // Update 85 instanced Seed Part nodes & filament lines
    const posAttr = filamentsGeo.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = filamentsGeo.getAttribute('color') as THREE.BufferAttribute;

    let selectedPartPos: { x: number; y: number; z: number } | null = null;
    let hoveredPartPos: { x: number; y: number; z: number } | null = null;

    for (let i = 0; i < graph.parts.length; i++) {
      const part = graph.parts[i];
      const matches = stateFilter === 'all' || part.state === stateFilter;
      const isSelected = selectedItemId === part.itemId;
      const isHovered = hoveredItemId === part.itemId;
      const isHoverNeighbor = hoverConnectedPartIds.has(part.itemId);
      const inSelectedPillar = part.pillarId === selectedPillarId;

      const baseScale = !matches
        ? 0.48
        : isSelected
          ? 1.42
          : isHovered
            ? 1.32
            : isHoverNeighbor
              ? 1.18
              : isHoverActive
                ? 0.72
                : inSelectedPillar
                  ? 1.06
                  : 0.94;

      _pos.set(part.position.x, part.position.y, part.position.z);
      _euler.set(0, part.angleRad, 0);
      _quat.setFromEuler(_euler);
      _scale.set(baseScale, baseScale, baseScale);
      _mat4.compose(_pos, _quat, _scale);

      partCoreInstanced.setMatrixAt(i, _mat4);
      partCollarInstanced.setMatrixAt(i, _mat4);

      // Keep hit proxy full size for matching nodes, tiny for dimmed nodes
      const hitScale = matches ? 1.0 : 0.35;
      _scale.set(hitScale, hitScale, hitScale);
      _mat4.compose(_pos, _quat, _scale);
      partHitInstanced.setMatrixAt(i, _mat4);

      if (matches && (!isHoverActive || isHovered || isHoverNeighbor)) {
        _color.set(PART_STATE_HEX[part.state]);
        partCoreInstanced.setColorAt(i, _color);
        _color.set(
          isSelected
            ? '#F15A24'
            : isHovered
              ? '#1B1464'
              : isHoverNeighbor
                ? '#0071BC'
                : inSelectedPillar
                  ? '#D8A94B'
                  : '#C4C6DC'
        );
        partCollarInstanced.setColorAt(i, _color);
      } else {
        partCoreInstanced.setColorAt(i, _mutedColor);
        partCollarInstanced.setColorAt(i, _mutedColor);
      }

      if (isSelected) selectedPartPos = part.position;
      if (isHovered) hoveredPartPos = part.position;

      // Filament 1: Pillar Crown -> Node
      const pTop = pillarTopMap.get(part.pillarId);
      const baseVertex = i * 4;
      if (pTop) {
        posAttr.setXYZ(baseVertex, pTop.x, pTop.y, pTop.z);
        posAttr.setXYZ(baseVertex + 1, part.position.x, part.position.y, part.position.z);
      }
      // Filament 2: Node -> Floor elevation stem
      posAttr.setXYZ(baseVertex + 2, part.position.x, part.position.y, part.position.z);
      posAttr.setXYZ(baseVertex + 3, part.position.x, 0.03, part.position.z);

      const isConnectedFilament =
        isHovered || (hoveredPillarId !== null && part.pillarId === hoveredPillarId);
      const lineHex = !matches
        ? '#E0E1EC'
        : isHoverActive && !isConnectedFilament
          ? '#E4E5F0'
          : isConnectedFilament
            ? '#0071BC'
            : isSelected
              ? '#F15A24'
              : PART_STATE_HEX[part.state];
      _color.set(lineHex);
      for (let v = 0; v < 4; v++) {
        colAttr.setXYZ(baseVertex + v, _color.r, _color.g, _color.b);
      }
    }

    partCoreInstanced.instanceMatrix.needsUpdate = true;
    partCollarInstanced.instanceMatrix.needsUpdate = true;
    partHitInstanced.instanceMatrix.needsUpdate = true;
    if (partCoreInstanced.instanceColor) partCoreInstanced.instanceColor.needsUpdate = true;
    if (partCollarInstanced.instanceColor) partCollarInstanced.instanceColor.needsUpdate = true;
    partCoreInstanced.computeBoundingSphere();
    partCollarInstanced.computeBoundingSphere();
    partHitInstanced.computeBoundingSphere();

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;

    // Position Selection Halo (either around selected Seed Part or selected Pillar Hub)
    if (selectedPartPos) {
      selectionHalo.visible = true;
      selectionHalo.position.set(selectedPartPos.x, selectedPartPos.y, selectedPartPos.z);
      selectionHalo.scale.set(1.15, 1.15, 1.15);
    } else {
      const selPillar = graph.pillars.find((p) => p.pillarId === selectedPillarId);
      if (selPillar) {
        selectionHalo.visible = true;
        selectionHalo.position.set(selPillar.position.x, 0.24 + selPillar.towerHeight + 0.1, selPillar.position.z);
        selectionHalo.scale.set(1.65, 1.65, 1.65);
      } else {
        selectionHalo.visible = false;
      }
    }

    // Position Hover Halo
    if (hoveredPartPos && hoveredItemId !== selectedItemId) {
      hoverHalo.visible = true;
      hoverHalo.position.set(hoveredPartPos.x, hoveredPartPos.y, hoveredPartPos.z);
      hoverHalo.scale.set(1.1, 1.1, 1.1);
    } else if (hoveredPillarId && hoveredPillarId !== selectedPillarId) {
      const hPillar = graph.pillars.find((p) => p.pillarId === hoveredPillarId);
      if (hPillar) {
        hoverHalo.visible = true;
        hoverHalo.position.set(hPillar.position.x, 0.24 + hPillar.towerHeight + 0.1, hPillar.position.z);
        hoverHalo.scale.set(1.6, 1.6, 1.6);
      } else {
        hoverHalo.visible = false;
      }
    } else {
      hoverHalo.visible = false;
    }

    rebuildDependencies(graph);
  }

  /**
   * Smoothly damps pillar tower heights toward targetHeight. Returns true while still animating.
   */
  function stepVisuals(dt: number): boolean {
    const alpha = 1 - Math.exp(-8 * Math.min(dt, 0.1));
    let stillMoving = false;

    for (const handle of pillarHandles.values()) {
      const diff = handle.targetHeight - handle.currentHeight;
      if (Math.abs(diff) > 0.004) {
        handle.currentHeight += diff * alpha;
        handle.shaftMesh.scale.y = handle.currentHeight;
        handle.collarMesh.position.y = 0.24 + handle.currentHeight;
        handle.capMesh.position.y = 0.24 + handle.currentHeight + 0.11;
        stillMoving = true;
      } else if (handle.currentHeight !== handle.targetHeight) {
        handle.currentHeight = handle.targetHeight;
        handle.shaftMesh.scale.y = handle.currentHeight;
        handle.collarMesh.position.y = 0.24 + handle.currentHeight;
        handle.capMesh.position.y = 0.24 + handle.currentHeight + 0.11;
      }
    }

    return stillMoving;
  }

  function dispose() {
    envTarget.dispose();
    floorTextures.albedo.dispose();
    floorTextures.bump.dispose();
    dialTex.dispose();
    shadowTex.dispose();
    depMaterial.dispose();

    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.LineSegments).isLineSegments) {
        const renderable = obj as THREE.Mesh;
        renderable.geometry?.dispose();
        if (Array.isArray(renderable.material)) {
          renderable.material.forEach((m) => m.dispose());
        } else {
          renderable.material?.dispose();
        }
      }
    });
  }

  return {
    scene,
    pillarHandles,
    pillarHitMeshes,
    partHitInstanced,
    updateGraph,
    stepVisuals,
    dispose,
  };
}
