import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterId } from './types';
import { loadStoredModel } from './modelStore';
import { ProceduralTextureSet } from './textures';
import { computeRunAnimTimeScale } from './physics';
import { CharacterLoadout, GearId, OUTFIT_MAP, OutfitId } from './storeCatalog';

export type AnimationPoseMode = 'menu' | 'run' | 'jump' | 'slide' | 'crash';
export type GlbAnimSlot = 'idle' | 'run' | 'jump' | 'slide' | 'fall';
export type ModelLoadStatus = 'loading' | 'ready' | 'error';

export const DEFAULT_SOLDIER_URL =
  'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb';
export const DEFAULT_XBOT_URL =
  'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Xbot.glb';

type RigStyleKind = 'soldier' | 'xbot' | 'custom';

export interface ClothRibbon {
  mesh: THREE.Object3D;
  baseRotX: number;
  phase: number;
}

export interface StyledMaterialEntry {
  material: THREE.MeshStandardMaterial;
  origColor: THREE.Color;
  origRoughness: number;
  origMetalness: number;
  origEmissive: THREE.Color;
  origEmissiveIntensity: number;
  origBumpMap: THREE.Texture | null;
  origBumpScale: number;
  isAccentPart: boolean;
}

export interface StoreGearState {
  ribbons: ClothRibbon[];
  sunRelic: THREE.Object3D | null;
  torchFlames: THREE.Mesh[];
  geos: THREE.BufferGeometry[];
  mats: THREE.Material[];
}

export interface CharacterRigHandle {
  charId: CharacterId;
  root: THREE.Group;
  pivot: THREE.Group;
  sourceLabel: string;
  isLoaded: boolean;
  mixer: THREE.AnimationMixer | null;
  actions: Partial<Record<GlbAnimSlot, THREE.AnimationAction>>;
  activeSlot: GlbAnimSlot | null;
  spineBone: THREE.Object3D | null;
  spineBaseRot: THREE.Euler | null;
  gearAnchor: THREE.Group | null;
  baseGearGroup: THREE.Group | null;
  storeGearSlot: THREE.Group | null;
  styledMaterials: StyledMaterialEntry[];
  storeGearState: StoreGearState;
  currentOutfitId: OutfitId;
  currentGearId: GearId;
  pulseEmber: boolean;
  ribbons: ClothRibbon[];
  backRelicCore: THREE.Object3D | null;
  shieldDome: THREE.Mesh;
  magnetRing: THREE.Mesh;
  doubleHalo: THREE.Mesh;
  dashTrail: THREE.Mesh;
  dispose: () => void;
}

export interface CharacterAnimInput {
  mode: AnimationPoseMode;
  elapsed: number;
  runCycle: number;
  speedMult: number;
  lateralVelocity: number;
  verticalVelocity: number;
  landingCompression: number;
  crashElapsed: number;
  fallingInGap: boolean;
  dashActive: boolean;
  shieldActive: boolean;
  magnetActive: boolean;
  doubleActive: boolean;
  invulnVisible: boolean;
}

export interface SkeletalPhysicsSample {
  pivotY: number;
  pivotRotX: number;
  pivotRotZ: number;
  spinePitchOffset: number;
  spineRollOffset: number;
}

/**
 * Pure fuzzy matcher for glTF animation clip names (decoupled for node:test).
 */
export function matchAnimationClipSlots(
  clipNames: string[],
): Partial<Record<GlbAnimSlot, string>> {
  const lower = clipNames.map((name) => ({ name, l: name.toLowerCase() }));
  const findFirst = (patterns: RegExp[]): string | undefined => {
    for (const pat of patterns) {
      const hit = lower.find((c) => pat.test(c.l));
      if (hit) return hit.name;
    }
    return undefined;
  };

  const result: Partial<Record<GlbAnimSlot, string>> = {};
  const idle = findFirst([/\bidle\b/, /idle/, /stand/, /breath/]);
  const run = findFirst([/\brun\b/, /sprint/, /run/, /jog/, /dash/, /walk/]);
  const jump = findFirst([/\bjump\b/, /jump/, /leap/, /hop/, /air/]);
  const slide = findFirst([/\bslide\b/, /slide/, /roll/, /crouch/, /duck/, /dodge/]);
  const fall = findFirst([/\bfall\b/, /stumble/, /death/, /die/, /hit/, /crash/, /fall/]);

  if (idle) result.idle = idle;
  if (run) result.run = run;
  if (jump) result.jump = jump;
  if (slide) result.slide = slide;
  if (fall) result.fall = fall;
  return result;
}

/**
 * Pure kinematic physics blend layered on top of real skeletal animations.
 * Keeps models that only ship Idle + Run (such as Soldier.glb) snappy and expressive
 * during Jump, Slide, Lane Switch, and Crash states.
 */
export function computeSkeletalMotionBlend(
  input: CharacterAnimInput,
  hasJumpClip: boolean,
  hasSlideClip: boolean,
  hasFallClip: boolean,
): SkeletalPhysicsSample {
  const laneBank = THREE.MathUtils.clamp(-input.lateralVelocity * 0.032, -0.26, 0.26);

  if (input.mode === 'menu') {
    return {
      pivotY: 0,
      pivotRotX: 0,
      pivotRotZ: Math.sin(input.elapsed * 0.9) * 0.015,
      spinePitchOffset: Math.sin(input.elapsed * 1.6) * 0.02,
      spineRollOffset: 0,
    };
  }

  if (input.mode === 'crash') {
    if (hasFallClip) {
      return {
        pivotY: input.fallingInGap ? -0.45 * Math.min(1, input.crashElapsed * 2.2) : 0,
        pivotRotX: 0,
        pivotRotZ: 0,
        spinePitchOffset: 0,
        spineRollOffset: 0,
      };
    }
    const t = Math.min(1, input.crashElapsed * 2.4);
    const ease = 1 - Math.pow(1 - t, 3);
    if (input.fallingInGap) {
      return {
        pivotY: -0.25 * ease,
        pivotRotX: -1.15 * ease,
        pivotRotZ: Math.sin(input.crashElapsed * 7) * 0.16,
        spinePitchOffset: -0.35 * ease,
        spineRollOffset: 0,
      };
    }
    return {
      pivotY: -0.18 * ease,
      pivotRotX: -1.32 * ease,
      pivotRotZ: 0.22 * ease,
      spinePitchOffset: -0.2 * ease,
      spineRollOffset: 0.15 * ease,
    };
  }

  if (input.mode === 'jump') {
    const pitch = THREE.MathUtils.clamp(input.verticalVelocity * 0.016, -0.22, 0.28);
    return {
      pivotY: hasJumpClip ? 0 : Math.max(0, input.verticalVelocity * 0.01),
      pivotRotX: hasJumpClip ? pitch * 0.25 : -pitch,
      pivotRotZ: laneBank * 0.85,
      spinePitchOffset: hasJumpClip ? 0 : 0.22,
      spineRollOffset: laneBank * 0.4,
    };
  }

  if (input.mode === 'slide') {
    return {
      pivotY: hasSlideClip ? -0.05 : -0.46,
      pivotRotX: hasSlideClip ? -0.12 : -0.78,
      pivotRotZ: laneBank * 0.55,
      spinePitchOffset: hasSlideClip ? 0 : -0.28,
      spineRollOffset: 0,
    };
  }

  // Run state with landing compression & dynamic forward sprint lean
  const sprintLean = input.dashActive ? 0.22 : Math.min(0.14, 0.05 + (input.speedMult - 1) * 0.055);
  return {
    pivotY: -input.landingCompression * 0.18,
    pivotRotX: sprintLean,
    pivotRotZ: laneBank,
    spinePitchOffset: input.dashActive ? 0.16 : 0.05,
    spineRollOffset: laneBank * 0.48,
  };
}

function attachSuperpowerAuras(
  root: THREE.Group,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
) {
  const shieldDome = new THREE.Mesh(
    trackGeo(new THREE.IcosahedronGeometry(1.36, 1)),
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x34d399,
        emissive: new THREE.Color(0x059669),
        emissiveIntensity: 0.75,
        roughness: 0.12,
        transparent: true,
        opacity: 0.28,
        wireframe: false,
      }),
    ),
  );
  const shieldWire = new THREE.Mesh(
    trackGeo(new THREE.IcosahedronGeometry(1.39, 1)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x6ee7b7,
        wireframe: true,
        transparent: true,
        opacity: 0.65,
      }),
    ),
  );
  shieldDome.add(shieldWire);
  shieldDome.position.y = 0.98;
  shieldDome.visible = false;
  root.add(shieldDome);

  const magnetRing = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.06, 0.05, 8, 28)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
      }),
    ),
  );
  magnetRing.rotation.x = Math.PI / 2;
  magnetRing.position.y = 0.92;
  magnetRing.visible = false;
  root.add(magnetRing);

  const doubleHalo = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.68, 0.04, 8, 26)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffd268,
        transparent: true,
        opacity: 0.88,
      }),
    ),
  );
  doubleHalo.rotation.x = Math.PI / 2;
  doubleHalo.position.y = 0.12;
  doubleHalo.visible = false;
  root.add(doubleHalo);

  const dashTrail = new THREE.Mesh(
    trackGeo(new THREE.ConeGeometry(0.75, 2.3, 14, 1, true)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff8a2b,
        transparent: true,
        opacity: 0.36,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    ),
  );
  dashTrail.rotation.x = Math.PI / 2;
  dashTrail.position.set(0, 1.0, 1.45);
  dashTrail.visible = false;
  root.add(dashTrail);

  return { shieldDome, magnetRing, doubleHalo, dashTrail };
}

function createEmptyStoreGearState(): StoreGearState {
  return {
    ribbons: [],
    sunRelic: null,
    torchFlames: [],
    geos: [],
    mats: [],
  };
}

function disposeStoreGearState(state: StoreGearState): void {
  state.geos.forEach((g) => g.dispose());
  state.mats.forEach((m) => m.dispose());
  state.geos = [];
  state.mats = [];
  state.ribbons = [];
  state.sunRelic = null;
  state.torchFlames = [];
}

let cachedOutfitBumps: { fabric: THREE.CanvasTexture; armor: THREE.CanvasTexture } | null = null;

function getOutfitBumpTextures(): { fabric: THREE.CanvasTexture; armor: THREE.CanvasTexture } | null {
  if (typeof document === 'undefined') return null;
  if (cachedOutfitBumps) return cachedOutfitBumps;

  // Procedural woven tactical fabric bump map
  const fabCanvas = document.createElement('canvas');
  fabCanvas.width = 128;
  fabCanvas.height = 128;
  const fctx = fabCanvas.getContext('2d');
  if (fctx) {
    fctx.fillStyle = '#808080';
    fctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 4) {
        const alt = ((x / 4 + y / 4) % 2) === 0;
        fctx.fillStyle = alt ? '#b4b4b4' : '#585858';
        fctx.fillRect(x, y, 3, 2);
        fctx.fillStyle = alt ? '#666666' : '#a8a8a8';
        fctx.fillRect(x + 1, y + 2, 2, 2);
      }
    }
  }
  const fabric = new THREE.CanvasTexture(fabCanvas);
  fabric.wrapS = THREE.RepeatWrapping;
  fabric.wrapT = THREE.RepeatWrapping;
  fabric.repeat.set(4, 4);

  // Procedural forged hammered armor plate bump map
  const armCanvas = document.createElement('canvas');
  armCanvas.width = 128;
  armCanvas.height = 128;
  const actx = armCanvas.getContext('2d');
  if (actx) {
    actx.fillStyle = '#888888';
    actx.fillRect(0, 0, 128, 128);
    actx.strokeStyle = '#363636';
    actx.lineWidth = 3;
    for (let y = 0; y <= 128; y += 32) {
      actx.beginPath();
      actx.moveTo(0, y);
      actx.lineTo(128, y);
      actx.stroke();
    }
    for (let x = 0; x <= 128; x += 32) {
      actx.beginPath();
      actx.moveTo(x, 0);
      actx.lineTo(x, 128);
      actx.stroke();
    }
    for (let i = 0; i < 64; i++) {
      const rx = ((i * 37) % 120) + 4;
      const ry = ((i * 73) % 120) + 4;
      actx.fillStyle = i % 2 === 0 ? '#a4a4a4' : '#6c6c6c';
      actx.fillRect(rx, ry, 6, 4);
    }
  }
  const armor = new THREE.CanvasTexture(armCanvas);
  armor.wrapS = THREE.RepeatWrapping;
  armor.wrapT = THREE.RepeatWrapping;
  armor.repeat.set(3, 3);

  cachedOutfitBumps = { fabric, armor };
  return cachedOutfitBumps;
}

/**
 * Creates a clean empty rig handle (zero fallback dolls or cartoon shapes!).
 * Used briefly while async .glb loads or when offline load fails.
 */
export function createEmptyCharacterRig(charId: CharacterId): CharacterRigHandle {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const auras = attachSuperpowerAuras(root, trackGeo, trackMat);

  return {
    charId,
    root,
    pivot,
    sourceLabel: '',
    isLoaded: false,
    mixer: null,
    actions: {},
    activeSlot: null,
    spineBone: null,
    spineBaseRot: null,
    gearAnchor: null,
    baseGearGroup: null,
    storeGearSlot: null,
    styledMaterials: [],
    storeGearState: createEmptyStoreGearState(),
    currentOutfitId: 'classic',
    currentGearId: 'none',
    pulseEmber: false,
    ribbons: [],
    backRelicCore: null,
    ...auras,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

let cachedSoldierGltfPromise: Promise<GLTF> | null = null;
let cachedXbotGltfPromise: Promise<GLTF> | null = null;
const sharedLoader = new GLTFLoader();
sharedLoader.setCrossOrigin('anonymous');

function loadDefaultSoldierGltf(): Promise<GLTF> {
  if (!cachedSoldierGltfPromise) {
    cachedSoldierGltfPromise = sharedLoader.loadAsync(DEFAULT_SOLDIER_URL).catch((err) => {
      cachedSoldierGltfPromise = null;
      throw err;
    });
  }
  return cachedSoldierGltfPromise;
}

function loadDefaultXbotGltf(): Promise<GLTF> {
  if (!cachedXbotGltfPromise) {
    cachedXbotGltfPromise = sharedLoader.loadAsync(DEFAULT_XBOT_URL).catch((err) => {
      cachedXbotGltfPromise = null;
      throw err;
    });
  }
  return cachedXbotGltfPromise;
}

function findSpineBone(root: THREE.Object3D): THREE.Object3D | null {
  const preferredNames = [
    'mixamorigSpine2',
    'mixamorig:Spine2',
    'Spine2',
    'UpperChest',
    'upperchest',
    'mixamorigSpine1',
    'mixamorig:Spine1',
    'Spine1',
    'Chest',
    'chest',
    'mixamorigSpine',
    'mixamorig:Spine',
    'Spine',
    'spine',
  ];
  for (const name of preferredNames) {
    const found = root.getObjectByName(name);
    if (found) return found;
  }
  let fallback: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!fallback && obj instanceof THREE.Bone && /spine|chest|torso/i.test(obj.name)) {
      fallback = obj;
    }
  });
  return fallback;
}

/**
 * Customizes PBR material palette & mounts bone-attached gear props to differentiate
 * Kael, Zara, and Bram on the shared rigged humanoid skeleton.
 */
function styleCharacterAndAttachGear(
  charId: CharacterId,
  model: THREE.Object3D,
  rigKind: RigStyleKind,
  textures: ProceduralTextureSet | null,
  isSoftwareGl: boolean,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
): {
  spineBone: THREE.Object3D | null;
  gearAnchor: THREE.Group;
  baseGearGroup: THREE.Group;
  storeGearSlot: THREE.Group;
  styledMaterials: StyledMaterialEntry[];
  ribbons: ClothRibbon[];
  backRelicCore: THREE.Object3D | null;
} {
  const ribbons: ClothRibbon[] = [];
  const styledMaterials: StyledMaterialEntry[] = [];
  let backRelicCore: THREE.Object3D | null = null;

  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = !isSoftwareGl;
    obj.receiveShadow = !isSoftwareGl;
    obj.frustumCulled = false;

    if (rigKind === 'custom') return;

    const meshName = obj.name.toLowerCase();
    // Clone material once on load so outfits & heroes swap live without touching skinning
    const origMat = obj.material;
    const mats = Array.isArray(origMat) ? origMat : [origMat];
    const clonedMats = mats.map((m) => {
      const cloned = trackMat(m.clone());
      if (cloned instanceof THREE.MeshStandardMaterial) {
        const isAccentPart = meshName.includes('joint') || cloned.name.toLowerCase().includes('joint');
        if (charId === 'kael') {
          cloned.color.multiply(new THREE.Color(0xdab882));
          cloned.roughness = Math.min(1, Math.max(0.58, cloned.roughness + 0.14));
          cloned.metalness = 0.08;
        } else if (charId === 'zara') {
          if (isAccentPart) {
            cloned.color.set(0x10b981);
            cloned.emissive = new THREE.Color(0x10b981);
            cloned.emissiveIntensity = 1.65;
            cloned.roughness = 0.25;
            cloned.metalness = 0.4;
          } else {
            cloned.color.set(0x1a2224);
            cloned.emissive = new THREE.Color(0x064e3b);
            cloned.emissiveIntensity = 0.14;
            cloned.roughness = 0.28;
            cloned.metalness = 0.8;
          }
        } else {
          cloned.color.multiply(new THREE.Color(0x9a6d3c));
          cloned.emissive = new THREE.Color(0x2d1806);
          cloned.emissiveIntensity = 0.2;
          cloned.roughness = 0.34;
          cloned.metalness = 0.82;
        }
        cloned.needsUpdate = true;

        styledMaterials.push({
          material: cloned,
          origColor: cloned.color.clone(),
          origRoughness: cloned.roughness,
          origMetalness: cloned.metalness,
          origEmissive: cloned.emissive.clone(),
          origEmissiveIntensity: cloned.emissiveIntensity,
          origBumpMap: cloned.bumpMap,
          origBumpScale: cloned.bumpScale,
          isAccentPart,
        });
      }
      return cloned;
    });
    obj.material = Array.isArray(origMat) ? clonedMats : clonedMats[0];
  });

  const spineBone = findSpineBone(model);
  const gearAnchor = new THREE.Group();
  const baseGearGroup = new THREE.Group();
  const storeGearSlot = new THREE.Group();
  gearAnchor.add(baseGearGroup);
  gearAnchor.add(storeGearSlot);

  if (spineBone) {
    const worldScale = new THREE.Vector3();
    spineBone.getWorldScale(worldScale);
    const inv = worldScale.x > 0.0001 ? 1 / worldScale.x : 1;
    gearAnchor.scale.setScalar(inv);
    spineBone.add(gearAnchor);
  } else {
    // Fallback torso group when a rig has no spine/chest bone
    gearAnchor.position.set(0, 1.24, 0);
    model.add(gearAnchor);
  }

  if (rigKind !== 'custom') {
    // Soldier.glb local +Z faces forward, so back is -Z.
    // Xbot.glb local +Z also faces forward (rotated PI on modelHolder), so back is -Z!
    const backSign = -1;

    if (charId === 'kael') {
      const leatherMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x6f4324,
          map: textures?.leatherAlbedo ?? null,
          bumpMap: textures?.leatherBump ?? null,
          bumpScale: 0.03,
          roughness: 0.74,
          metalness: 0.08,
        }),
      );
      const brassMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xc9963a,
          roughness: 0.32,
          metalness: 0.85,
        }),
      );

      const pouchShape = new THREE.Shape();
      pouchShape.moveTo(-0.13, -0.1);
      pouchShape.quadraticCurveTo(0, -0.14, 0.13, -0.1);
      pouchShape.lineTo(0.14, 0.09);
      pouchShape.quadraticCurveTo(0, 0.13, -0.14, 0.09);
      pouchShape.closePath();

      const pouchGeo = trackGeo(
        new THREE.ExtrudeGeometry(pouchShape, {
          depth: 0.09,
          bevelEnabled: true,
          bevelThickness: 0.022,
          bevelSize: 0.018,
          bevelSegments: 2,
        }),
      );
      pouchGeo.center();
      const pouch = new THREE.Mesh(pouchGeo, leatherMat);
      pouch.position.set(0.12, -0.14, backSign * 0.2);
      pouch.rotation.y = Math.PI - 0.18;
      pouch.castShadow = !isSoftwareGl;
      baseGearGroup.add(pouch);

      const strapGeo = trackGeo(new THREE.TorusGeometry(0.19, 0.016, 6, 20));
      const strap = new THREE.Mesh(strapGeo, leatherMat);
      strap.position.set(0, 0.02, backSign * 0.02);
      strap.rotation.set(0.08, 0.06, 0.62);
      strap.scale.set(0.92, 1.12, 0.85);
      baseGearGroup.add(strap);

      const clasp = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.028, 0)), brassMat);
      clasp.position.set(0.12, -0.11, backSign * 0.27);
      baseGearGroup.add(clasp);
    } else if (charId === 'zara') {
      const ribbonMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );

      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? -1 : 1;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.07, 0.12, backSign * 0.12),
          new THREE.Vector3(side * 0.15, -0.04, backSign * 0.29),
          new THREE.Vector3(side * 0.1, -0.26, backSign * 0.46),
          new THREE.Vector3(side * 0.18, -0.46, backSign * 0.64),
        ]);
        const ribbonGeo = trackGeo(new THREE.TubeGeometry(curve, 14, 0.014 - i * 0.002, 5, false));
        const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
        baseGearGroup.add(ribbonMesh);
        ribbons.push({ mesh: ribbonMesh, baseRotX: 0, phase: i * 1.4 });
      }
    } else {
      const bronzeMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xa67c3e,
          map: textures?.bronzeAlbedo ?? null,
          bumpMap: textures?.bronzeBump ?? null,
          bumpScale: 0.04,
          roughnessMap: textures?.bronzeRoughness ?? null,
          metalness: 0.85,
          roughness: 0.32,
        }),
      );
      const amberCoreMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xf5b82e,
          emissive: new THREE.Color(0xf5b82e),
          emissiveIntensity: 2.0,
          roughness: 0.15,
          metalness: 0.25,
        }),
      );

      const chestCoreGroup = new THREE.Group();
      chestCoreGroup.position.set(0, 0.05, 0.22);
      const chestRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.088, 0.015, 8, 22)),
        bronzeMat,
      );
      chestCoreGroup.add(chestRing);
      const chestGem = new THREE.Mesh(
        trackGeo(new THREE.OctahedronGeometry(0.056, 0)),
        amberCoreMat,
      );
      chestCoreGroup.add(chestGem);
      baseGearGroup.add(chestCoreGroup);

      const relicGroup = new THREE.Group();
      relicGroup.position.set(0, 0.06, backSign * 0.27);
      const outerRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.22, 0.022, 8, 28)),
        bronzeMat,
      );
      relicGroup.add(outerRing);
      const innerRing = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(0.15, 0.016, 8, 24)),
        bronzeMat,
      );
      innerRing.rotation.y = Math.PI * 0.35;
      relicGroup.add(innerRing);
      const core = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.082, 0)), amberCoreMat);
      relicGroup.add(core);
      backRelicCore = relicGroup;
      baseGearGroup.add(relicGroup);
    }
  }

  return { spineBone, gearAnchor, baseGearGroup, storeGearSlot, styledMaterials, ribbons, backRelicCore };
}

/**
 * Applies a Relic Store outfit skin cleanly to cloned SkinnedMesh materials
 * without breaking skeletal animation bindings or allocations.
 */
export function applyOutfitToRig(rig: CharacterRigHandle, outfitId: OutfitId): void {
  rig.currentOutfitId = outfitId;
  const def = OUTFIT_MAP[outfitId];
  rig.pulseEmber = Boolean(def.pulseEmber);
  if (!rig.isLoaded || rig.styledMaterials.length === 0) return;

  const bumps = getOutfitBumpTextures();

  for (const entry of rig.styledMaterials) {
    const mat = entry.material;
    if (outfitId === 'classic') {
      mat.color.copy(entry.origColor);
      mat.roughness = entry.origRoughness;
      mat.metalness = entry.origMetalness;
      mat.emissive.copy(entry.origEmissive);
      mat.emissiveIntensity = entry.origEmissiveIntensity;
      mat.bumpMap = entry.origBumpMap;
      mat.bumpScale = entry.origBumpScale;
    } else if (entry.isAccentPart) {
      mat.color.setHex(def.accentHex);
      mat.emissive.setHex(def.accentHex);
      mat.emissiveIntensity = outfitId === 'molten_torch' ? 2.1 : outfitId === 'obsidian_shadow' ? 1.8 : 0.65;
      mat.roughness = 0.25;
      mat.metalness = 0.55;
      mat.bumpMap = null;
    } else {
      mat.color.setHex(def.primaryHex);
      mat.roughness = def.roughness;
      mat.metalness = def.metalness;
      mat.emissive.setHex(def.emissiveHex);
      mat.emissiveIntensity = def.emissiveIntensity;
      mat.bumpMap = bumps ? bumps[def.bumpKind] : entry.origBumpMap;
      mat.bumpScale = def.bumpKind === 'armor' ? 0.032 : 0.018;
    }
    mat.needsUpdate = true;
  }
}

/**
 * Dynamically mounts a Relic Store 3D gear prop onto the rig's spine/chest bone
 * (or fallback root torso group), swapping cleanly on live 3D try-on previews.
 */
export function applyGearToRig(
  rig: CharacterRigHandle,
  gearId: GearId,
  textures: ProceduralTextureSet | null,
  isSoftwareGl: boolean,
): void {
  rig.currentGearId = gearId;
  if (!rig.storeGearSlot) return;

  // Clear previous store gear children & GPU resources
  while (rig.storeGearSlot.children.length > 0) {
    rig.storeGearSlot.remove(rig.storeGearSlot.children[0]);
  }
  disposeStoreGearState(rig.storeGearState);

  if (rig.baseGearGroup) {
    rig.baseGearGroup.visible = gearId === 'none';
  }
  if (gearId === 'none') return;

  const state = rig.storeGearState;
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    state.geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    state.mats.push(m);
    return m;
  };
  const backSign = -1;
  const slot = rig.storeGearSlot;

  const makeBronzeMat = () =>
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb6843c,
        map: textures?.bronzeAlbedo ?? null,
        bumpMap: textures?.bronzeBump ?? null,
        bumpScale: 0.04,
        metalness: 0.86,
        roughness: 0.28,
      }),
    );

  if (gearId === 'satchel_compass') {
    const leatherMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6f4022,
        map: textures?.leatherAlbedo ?? null,
        bumpMap: textures?.leatherBump ?? null,
        bumpScale: 0.032,
        roughness: 0.72,
        metalness: 0.08,
      }),
    );
    const goldMat = makeBronzeMat();
    const glowDialMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffe49c,
        emissive: new THREE.Color(0xd99b26),
        emissiveIntensity: 0.75,
        roughness: 0.25,
        metalness: 0.4,
      }),
    );

    const bagShape = new THREE.Shape();
    bagShape.moveTo(-0.18, -0.14);
    bagShape.quadraticCurveTo(0, -0.18, 0.18, -0.14);
    bagShape.lineTo(0.19, 0.14);
    bagShape.quadraticCurveTo(0, 0.18, -0.19, 0.14);
    bagShape.closePath();

    const bagGeo = trackGeo(
      new THREE.ExtrudeGeometry(bagShape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelThickness: 0.026,
        bevelSize: 0.02,
        bevelSegments: 2,
      }),
    );
    bagGeo.center();
    const bag = new THREE.Mesh(bagGeo, leatherMat);
    bag.position.set(0.08, -0.08, backSign * 0.24);
    bag.rotation.y = Math.PI - 0.1;
    bag.castShadow = !isSoftwareGl;
    slot.add(bag);

    const strap = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.21, 0.02, 7, 22)), leatherMat);
    strap.position.set(0, 0.02, backSign * 0.02);
    strap.rotation.set(0.1, 0.08, 0.58);
    strap.scale.set(0.95, 1.18, 0.88);
    slot.add(strap);

    // Oversized antique brass compass hanging on the back satchel
    const compassGroup = new THREE.Group();
    compassGroup.position.set(-0.08, -0.02, backSign * 0.33);
    const bezel = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.095, 0.018, 8, 22)), goldMat);
    const dial = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.082, 0.082, 0.022, 18)), glowDialMat);
    dial.rotation.x = Math.PI / 2;
    const needle = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.026, 0)), goldMat);
    needle.scale.set(0.55, 2.2, 0.55);
    needle.position.z = backSign * 0.018;
    compassGroup.add(bezel, dial, needle);
    slot.add(compassGroup);

    // Small chest buckle compass glint visible from front
    const frontPin = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.055, 0.012, 8, 18)), goldMat);
    frontPin.position.set(-0.1, 0.06, 0.22);
    const frontDial = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.032, 0)), glowDialMat);
    frontPin.add(frontDial);
    slot.add(frontPin);
  } else if (gearId === 'sun_relic') {
    const goldMat = makeBronzeMat();
    const sunCoreMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffd668,
        emissive: new THREE.Color(0xf5b82e),
        emissiveIntensity: 2.2,
        roughness: 0.14,
        metalness: 0.35,
      }),
    );

    const haloGroup = new THREE.Group();
    haloGroup.position.set(0, 0.14, backSign * 0.31);
    const outer = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.27, 0.022, 8, 30)), goldMat);
    const inner = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.17, 0.016, 8, 24)), goldMat);
    inner.rotation.y = Math.PI * 0.35;
    const core = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.092, 0)), sunCoreMat);
    haloGroup.add(outer, inner, core);

    const rayGeo = trackGeo(new THREE.ConeGeometry(0.034, 0.16, 4));
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const ray = new THREE.Mesh(rayGeo, sunCoreMat);
      ray.position.set(Math.cos(ang) * 0.33, Math.sin(ang) * 0.33, 0);
      ray.rotation.z = ang - Math.PI / 2;
      haloGroup.add(ray);
    }
    state.sunRelic = haloGroup;
    slot.add(haloGroup);
  } else if (gearId === 'spirit_scarf') {
    const scarfMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x10b981,
        emissive: new THREE.Color(0x059669),
        emissiveIntensity: 1.05,
        roughness: 0.45,
        metalness: 0.1,
        side: THREE.DoubleSide,
      }),
    );
    const trimMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x6ffbbe,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    const collar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.19, 0.042, 8, 24)), scarfMat);
    collar.rotation.x = Math.PI / 2 - 0.18;
    collar.position.set(0, 0.22, 0.01);
    slot.add(collar);

    const tailConfigs = [
      { x: -0.09, len: 0.72, w: 0.028 },
      { x: 0.0, len: 0.86, w: 0.034 },
      { x: 0.1, len: 0.68, w: 0.026 },
    ];
    tailConfigs.forEach((tc, idx) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(tc.x, 0.2, backSign * 0.14),
        new THREE.Vector3(tc.x * 1.4, 0.0, backSign * 0.34),
        new THREE.Vector3(tc.x * 0.9, -0.34 * tc.len, backSign * 0.54),
        new THREE.Vector3(tc.x * 1.6, -0.68 * tc.len, backSign * 0.76),
      ]);
      const geo = trackGeo(new THREE.TubeGeometry(curve, 14, tc.w, 5, false));
      const mesh = new THREE.Mesh(geo, idx === 1 ? trimMat : scarfMat);
      slot.add(mesh);
      state.ribbons.push({ mesh, baseRotX: 0, phase: idx * 1.15 });
    });
  } else if (gearId === 'guardian_pauldrons') {
    const bronzeMat = makeBronzeMat();
    const trimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf5b82e,
        emissive: new THREE.Color(0xb47908),
        emissiveIntensity: 0.55,
        metalness: 0.9,
        roughness: 0.22,
      }),
    );

    const plateGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 0.16, 6, 1, false, 0, Math.PI));
    const crestGeo = trackGeo(new THREE.TorusGeometry(0.18, 0.024, 6, 14, Math.PI));
    const spikeGeo = trackGeo(new THREE.OctahedronGeometry(0.055, 0));

    for (const side of [-1, 1]) {
      const pGroup = new THREE.Group();
      pGroup.position.set(side * 0.27, 0.2, 0.0);
      pGroup.rotation.z = side * -0.45;
      pGroup.rotation.y = side * (Math.PI * 0.5);

      const plate = new THREE.Mesh(plateGeo, bronzeMat);
      plate.castShadow = !isSoftwareGl;
      pGroup.add(plate);

      const trim = new THREE.Mesh(crestGeo, trimMat);
      trim.position.y = 0.08;
      trim.rotation.x = Math.PI / 2;
      pGroup.add(trim);

      const spike = new THREE.Mesh(spikeGeo, trimMat);
      spike.position.set(0, 0.13, 0.1);
      spike.scale.set(0.6, 1.5, 0.6);
      pGroup.add(spike);

      slot.add(pGroup);
    }

    // Center bronze gorget badge on front chest
    const badge = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.075, 0)), trimMat);
    badge.position.set(0, 0.08, 0.23);
    badge.scale.set(1.1, 1.3, 0.45);
    slot.add(badge);
  } else if (gearId === 'torch_pack') {
    const ironMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b3530,
        metalness: 0.78,
        roughness: 0.42,
      }),
    );
    const bronzeMat = makeBronzeMat();
    const flameMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff8a2b,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const coreFlameMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe480,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    const frame = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.18, 0.022, 6, 18)), ironMat);
    frame.position.set(0, 0.06, backSign * 0.22);
    slot.add(frame);

    const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.022, 0.48, 8));
    const bowlGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.036, 0.085, 8));
    const outerFlameGeo = trackGeo(new THREE.ConeGeometry(0.072, 0.26, 7));
    const innerFlameGeo = trackGeo(new THREE.ConeGeometry(0.04, 0.16, 6));

    for (const side of [-1, 1]) {
      const torch = new THREE.Group();
      torch.position.set(side * 0.18, 0.16, backSign * 0.25);
      torch.rotation.z = side * -0.22;
      torch.rotation.x = -0.18;

      const shaft = new THREE.Mesh(shaftGeo, ironMat);
      shaft.position.y = 0.06;
      const bowl = new THREE.Mesh(bowlGeo, bronzeMat);
      bowl.position.y = 0.31;

      const flameOuter = new THREE.Mesh(outerFlameGeo, flameMat);
      flameOuter.position.y = 0.44;
      const flameInner = new THREE.Mesh(innerFlameGeo, coreFlameMat);
      flameInner.position.y = -0.04;
      flameOuter.add(flameInner);

      torch.add(shaft, bowl, flameOuter);
      slot.add(torch);
      state.torchFlames.push(flameOuter);
    }
  }
}

function buildRigFromGltf(
  charId: CharacterId,
  clonedScene: THREE.Object3D,
  animations: THREE.AnimationClip[],
  sourceLabel: string,
  rigKind: RigStyleKind,
  textures: ProceduralTextureSet | null,
  isSoftwareGl: boolean,
  initialLoadout?: CharacterLoadout,
): CharacterRigHandle {
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // Normalize scale to exactly 1.85 units tall and plant feet cleanly on y = 0
  const modelHolder = new THREE.Group();
  modelHolder.add(clonedScene);
  clonedScene.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(clonedScene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const targetHeight = 1.85;
  const scaleFactor = size.y > 0.001 ? targetHeight / size.y : 1;
  clonedScene.scale.multiplyScalar(scaleFactor);
  clonedScene.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(clonedScene);
  const normCenter = new THREE.Vector3();
  normBox.getCenter(normCenter);
  clonedScene.position.set(-normCenter.x, -normBox.min.y, -normCenter.z);
  clonedScene.updateMatrixWorld(true);

  if (rigKind !== 'soldier') {
    modelHolder.rotation.y = Math.PI;
  }

  const {
    spineBone,
    gearAnchor,
    baseGearGroup,
    storeGearSlot,
    styledMaterials,
    ribbons,
    backRelicCore,
  } = styleCharacterAndAttachGear(
    charId,
    clonedScene,
    rigKind,
    textures,
    isSoftwareGl,
    trackGeo,
    trackMat,
  );
  const spineBaseRot = spineBone ? spineBone.rotation.clone() : null;

  pivot.add(modelHolder);

  const mixer = animations.length > 0 ? new THREE.AnimationMixer(clonedScene) : null;
  const actions: Partial<Record<GlbAnimSlot, THREE.AnimationAction>> = {};
  if (mixer && animations.length > 0) {
    const slotMap = matchAnimationClipSlots(animations.map((c) => c.name));
    (Object.keys(slotMap) as GlbAnimSlot[]).forEach((slot) => {
      const clipName = slotMap[slot];
      const clip = animations.find((c) => c.name === clipName);
      if (clip) {
        const action = mixer.clipAction(clip);
        if (slot === 'jump' || slot === 'fall') {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = true;
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
        }
        actions[slot] = action;
      }
    });
  }

  const initialSlot: GlbAnimSlot | null = actions.idle
    ? 'idle'
    : actions.run
    ? 'run'
    : null;
  if (initialSlot && actions[initialSlot]) {
    actions[initialSlot]!.play();
  }

  const auras = attachSuperpowerAuras(root, trackGeo, trackMat);
  const storeGearState = createEmptyStoreGearState();

  const handle: CharacterRigHandle = {
    charId,
    root,
    pivot,
    sourceLabel,
    isLoaded: true,
    mixer,
    actions,
    activeSlot: initialSlot,
    spineBone,
    spineBaseRot,
    gearAnchor,
    baseGearGroup,
    storeGearSlot,
    styledMaterials,
    storeGearState,
    currentOutfitId: 'classic',
    currentGearId: 'none',
    pulseEmber: false,
    ribbons,
    backRelicCore,
    ...auras,
    dispose: () => {
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(clonedScene);
      }
      disposeStoreGearState(storeGearState);
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };

  if (initialLoadout) {
    applyOutfitToRig(handle, initialLoadout.outfitId);
    applyGearToRig(handle, initialLoadout.gearId, textures, isSoftwareGl);
  }

  return handle;
}

/**
 * Loads a rigged 3D humanoid (.glb) following strict priority:
 *  1) Explicit ArrayBuffer (fresh upload)
 *  2) IndexedDB saved model for this character
 *  3) /models/<charId>.glb if hosted in public/models/
 *  4) Default realistic rigged Soldier.glb / Xbot.glb cloned via SkeletonUtils.clone()
 */
export async function loadCharacterRig(
  charId: CharacterId,
  isSoftwareGl: boolean,
  textures: ProceduralTextureSet | null,
  override?: { fileName: string; buffer: ArrayBuffer },
  initialLoadout?: CharacterLoadout,
): Promise<CharacterRigHandle> {
  if (override) {
    const gltf = await sharedLoader.parseAsync(override.buffer.slice(0), '');
    return buildRigFromGltf(
      charId,
      gltf.scene,
      gltf.animations,
      override.fileName,
      'custom',
      textures,
      isSoftwareGl,
      initialLoadout,
    );
  }

  const stored = await loadStoredModel(charId);
  if (stored) {
    try {
      const gltf = await sharedLoader.parseAsync(stored.buffer.slice(0), '');
      return buildRigFromGltf(
        charId,
        gltf.scene,
        gltf.animations,
        stored.fileName,
        'custom',
        textures,
        isSoftwareGl,
        initialLoadout,
      );
    } catch {
      // Corrupt stored file; continue down load priority
    }
  }

  const localUrl = `/models/${charId}.glb`;
  try {
    const head = await fetch(localUrl, { method: 'HEAD' });
    const ct = head.headers.get('content-type') || '';
    if (head.ok && !ct.includes('text/html')) {
      const gltf = await sharedLoader.loadAsync(localUrl);
      return buildRigFromGltf(
        charId,
        gltf.scene,
        gltf.animations,
        `${charId}.glb`,
        'custom',
        textures,
        isSoftwareGl,
        initialLoadout,
      );
    }
  } catch {
    // Not hosted locally; continue to default realistic humanoid
  }

  if (charId === 'zara') {
    const xbotGltf = await loadDefaultXbotGltf();
    const clonedScene = SkeletonUtils.clone(xbotGltf.scene);
    return buildRigFromGltf(
      charId,
      clonedScene,
      xbotGltf.animations,
      'Default Rig',
      'xbot',
      textures,
      isSoftwareGl,
      initialLoadout,
    );
  }

  const baseGltf = await loadDefaultSoldierGltf();
  const clonedScene = SkeletonUtils.clone(baseGltf.scene);
  return buildRigFromGltf(
    charId,
    clonedScene,
    baseGltf.animations,
    'Default Rig',
    'soldier',
    textures,
    isSoftwareGl,
    initialLoadout,
  );
}

/**
 * Updates skeletal AnimationMixer crossfades (0.12s), game-speed timeScale,
 * bone-attached props, superpower auras, and kinematic physics blend.
 */
export function applyCharacterAnimation(
  rig: CharacterRigHandle,
  input: CharacterAnimInput,
  dt: number,
): void {
  rig.root.visible = input.invulnVisible;

  // Update superpower aura shells even while loading
  rig.shieldDome.visible = input.shieldActive;
  if (input.shieldActive) {
    rig.shieldDome.rotation.y += dt * 1.4;
    rig.shieldDome.rotation.x = Math.sin(input.elapsed * 2.2) * 0.14;
    const pulse = 1 + Math.sin(input.elapsed * 6.5) * 0.04;
    rig.shieldDome.scale.setScalar(pulse);
  }

  rig.magnetRing.visible = input.magnetActive;
  if (input.magnetActive) {
    rig.magnetRing.rotation.z += dt * 4.5;
    rig.magnetRing.position.y = 0.92 + Math.sin(input.elapsed * 5.2) * 0.14;
  }

  rig.doubleHalo.visible = input.doubleActive;
  if (input.doubleActive) {
    rig.doubleHalo.rotation.z -= dt * 3.8;
    const s = 1 + Math.sin(input.elapsed * 6.0) * 0.08;
    rig.doubleHalo.scale.setScalar(s);
  }

  rig.dashTrail.visible = input.dashActive;
  if (input.dashActive) {
    rig.dashTrail.rotation.z += dt * 12;
    rig.dashTrail.scale.set(1, 0.9 + Math.sin(input.elapsed * 24) * 0.18, 1);
  }

  if (!rig.isLoaded) return;

  // Pick desired skeletal clip slot
  const desiredSlot: GlbAnimSlot =
    input.mode === 'menu'
      ? rig.actions.idle
        ? 'idle'
        : 'run'
      : input.mode === 'jump'
      ? rig.actions.jump
        ? 'jump'
        : 'run'
      : input.mode === 'slide'
      ? rig.actions.slide
        ? 'slide'
        : 'run'
      : input.mode === 'crash'
      ? rig.actions.fall
        ? 'fall'
        : 'idle'
      : rig.actions.run
      ? 'run'
      : 'idle';

  const targetAction = rig.actions[desiredSlot];
  if (rig.mixer && targetAction) {
    if (rig.activeSlot !== desiredSlot) {
      const prevAction = rig.activeSlot ? rig.actions[rig.activeSlot] : null;
      targetAction.reset().play();
      if (prevAction && prevAction !== targetAction) {
        prevAction.crossFadeTo(targetAction, 0.12, true);
      }
      rig.activeSlot = desiredSlot;
    }

    // Smoothly scale animation speed with runner speed (0.9 at start -> 1.55 at max speed)
    if (desiredSlot === 'run') {
      rig.mixer.timeScale = computeRunAnimTimeScale(input.speedMult);
    } else if (desiredSlot === 'idle') {
      rig.mixer.timeScale = 1.0;
    } else {
      rig.mixer.timeScale = Math.max(0.9, Math.min(1.55, computeRunAnimTimeScale(input.speedMult)));
    }

    rig.mixer.update(dt);
  }

  // Layer responsive skeletal crouch / tilt / leap / bank physics over the animation
  const physics = computeSkeletalMotionBlend(
    input,
    Boolean(rig.actions.jump),
    Boolean(rig.actions.slide),
    Boolean(rig.actions.fall),
  );
  const lerpK = Math.min(1, dt * 16);
  rig.pivot.position.y = THREE.MathUtils.lerp(rig.pivot.position.y, physics.pivotY, lerpK);
  rig.pivot.rotation.x = THREE.MathUtils.lerp(rig.pivot.rotation.x, physics.pivotRotX, lerpK);
  rig.pivot.rotation.z = THREE.MathUtils.lerp(rig.pivot.rotation.z, physics.pivotRotZ, lerpK);

  if (rig.spineBone && rig.spineBaseRot) {
    rig.spineBone.rotation.x = rig.spineBaseRot.x + physics.spinePitchOffset;
    rig.spineBone.rotation.z = rig.spineBaseRot.z + physics.spineRollOffset;
  }

  // Animate base gear ribbons (Zara default)
  if (!rig.baseGearGroup || rig.baseGearGroup.visible) {
    for (const r of rig.ribbons) {
      const waveSpeed = input.mode === 'menu' ? 2.4 : 9.0 * input.speedMult;
      const waveAmp = input.mode === 'menu' ? 0.08 : 0.22;
      r.mesh.rotation.x = r.baseRotX + Math.sin(input.elapsed * waveSpeed + r.phase) * waveAmp;
      r.mesh.rotation.y = Math.cos(input.elapsed * waveSpeed * 0.7 + r.phase) * waveAmp * 0.65;
    }

    if (rig.backRelicCore) {
      rig.backRelicCore.rotation.z += dt * (input.mode === 'menu' ? 0.7 : 2.1);
    }
  }

  // Animate store gear props (Spirit Scarf, Sun Relic, Ancient Torch Pack)
  for (const r of rig.storeGearState.ribbons) {
    const waveSpeed = input.mode === 'menu' ? 2.8 : 9.5 * input.speedMult;
    const waveAmp = input.mode === 'menu' ? 0.1 : 0.25;
    r.mesh.rotation.x = r.baseRotX + Math.sin(input.elapsed * waveSpeed + r.phase) * waveAmp;
    r.mesh.rotation.y = Math.cos(input.elapsed * waveSpeed * 0.65 + r.phase) * waveAmp * 0.72;
  }
  if (rig.storeGearState.sunRelic) {
    rig.storeGearState.sunRelic.rotation.z += dt * (input.mode === 'menu' ? 0.9 : 2.6);
  }
  for (let i = 0; i < rig.storeGearState.torchFlames.length; i++) {
    const fl = rig.storeGearState.torchFlames[i];
    const flick = 0.85 + Math.sin(input.elapsed * 18 + i * 2.1) * 0.2;
    fl.scale.set(0.95 + Math.cos(input.elapsed * 14 + i) * 0.1, flick, 0.95);
  }

  // Pulse amber embers on Molten Torchbearer outfit
  if (rig.pulseEmber) {
    const pulse = 0.42 + (Math.sin(input.elapsed * 4.2) * 0.5 + 0.5) * 0.58;
    for (const entry of rig.styledMaterials) {
      entry.material.emissiveIntensity = entry.isAccentPart ? 1.5 + pulse * 1.1 : pulse;
    }
  }
}

/**
 * Ornate weathered circular temple stone dais matching the concept mood.
 */
export function buildTemplePodium(
  matStone: THREE.Material,
  matBronze: THREE.Material,
  matGlowGold: THREE.Material,
): { group: THREE.Group; ring: THREE.Mesh; dispose: () => void } {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  const baseStep = new THREE.Mesh(track(new THREE.CylinderGeometry(1.95, 2.28, 0.24, 24)), matStone);
  baseStep.position.y = 0.12;
  baseStep.receiveShadow = true;
  group.add(baseStep);

  const upperStep = new THREE.Mesh(track(new THREE.CylinderGeometry(1.48, 1.72, 0.22, 24)), matStone);
  upperStep.position.y = 0.35;
  upperStep.receiveShadow = true;
  group.add(upperStep);

  const bronzeRim = new THREE.Mesh(track(new THREE.TorusGeometry(1.5, 0.055, 10, 32)), matBronze);
  bronzeRim.rotation.x = Math.PI / 2;
  bronzeRim.position.y = 0.455;
  group.add(bronzeRim);

  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(1.36, 0.028, 8, 32)), matGlowGold);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.47;
  group.add(ring);

  const footAoMat = new THREE.MeshBasicMaterial({
    color: 0x050907,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const footAo = new THREE.Mesh(track(new THREE.CircleGeometry(0.68, 24)), footAoMat);
  footAo.rotation.x = -Math.PI / 2;
  footAo.position.y = 0.466;
  group.add(footAo);

  return {
    group,
    ring,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      footAoMat.dispose();
    },
  };
}
