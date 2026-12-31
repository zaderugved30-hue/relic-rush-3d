import * as THREE from 'three';
import { GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CharacterId } from './types';
import { loadStoredModel } from './modelStore';
import { ProceduralTextureSet } from './textures';
import { computeRunAnimTimeScale } from './physics';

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
    'mixamorigSpine1',
    'mixamorig:Spine1',
    'Spine1',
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
): { spineBone: THREE.Object3D | null; ribbons: ClothRibbon[]; backRelicCore: THREE.Object3D | null } {
  const ribbons: ClothRibbon[] = [];
  let backRelicCore: THREE.Object3D | null = null;

  model.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = !isSoftwareGl;
    obj.receiveShadow = !isSoftwareGl;
    obj.frustumCulled = false;

    if (rigKind === 'custom') return;

    const meshName = obj.name.toLowerCase();
    // Clone material before tinting so Kael, Zara, and Bram keep independent PBR looks
    const origMat = obj.material;
    const mats = Array.isArray(origMat) ? origMat : [origMat];
    const clonedMats = mats.map((m) => {
      const cloned = trackMat(m.clone());
      if (cloned instanceof THREE.MeshStandardMaterial) {
        if (charId === 'kael') {
          // Warm khaki/tan weathered explorer outfit tint
          cloned.color.multiply(new THREE.Color(0xdab882));
          cloned.roughness = Math.min(1, Math.max(0.58, cloned.roughness + 0.14));
          cloned.metalness = 0.08;
        } else if (charId === 'zara') {
          // Xbot.glb: Beta_Surface = sleek armor plates; Beta_Joints = glowing emerald accents!
          const isAccentPart = meshName.includes('joint') || cloned.name.toLowerCase().includes('joint');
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
          // BRAM: Heavy dark bronze/iron armor tint
          cloned.color.multiply(new THREE.Color(0x9a6d3c));
          cloned.emissive = new THREE.Color(0x2d1806);
          cloned.emissiveIntensity = 0.2;
          cloned.roughness = 0.34;
          cloned.metalness = 0.82;
        }
        cloned.needsUpdate = true;
      }
      return cloned;
    });
    obj.material = Array.isArray(origMat) ? clonedMats : clonedMats[0];
  });

  const spineBone = findSpineBone(model);
  if (spineBone && rigKind !== 'custom') {
    const worldScale = new THREE.Vector3();
    spineBone.getWorldScale(worldScale);
    const inv = worldScale.x > 0.0001 ? 1 / worldScale.x : 1;

    const gearAnchor = new THREE.Group();
    gearAnchor.scale.setScalar(inv);
    spineBone.add(gearAnchor);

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
      gearAnchor.add(pouch);

      const strapGeo = trackGeo(new THREE.TorusGeometry(0.19, 0.016, 6, 20));
      const strap = new THREE.Mesh(strapGeo, leatherMat);
      strap.position.set(0, 0.02, backSign * 0.02);
      strap.rotation.set(0.08, 0.06, 0.62);
      strap.scale.set(0.92, 1.12, 0.85);
      gearAnchor.add(strap);

      const clasp = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.028, 0)), brassMat);
      clasp.position.set(0.12, -0.11, backSign * 0.27);
      gearAnchor.add(clasp);
    } else if (charId === 'zara') {
      // Glowing emerald tactical motion ribbons behind upper back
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
        gearAnchor.add(ribbonMesh);
        ribbons.push({ mesh: ribbonMesh, baseRotX: 0, phase: i * 1.4 });
      }
    } else {
      // BRAM: Glowing golden-amber (#F5B82E) emissive CHEST core + spinning bronze astrolabe BACK core!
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

      // Compact glowing golden-amber chest core framed by bronze ring on front (+Z)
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
      gearAnchor.add(chestCoreGroup);

      // Ornate spinning bronze astrolabe relic with golden-amber core on back (-Z)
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
      gearAnchor.add(relicGroup);
    }
  }

  return { spineBone, ribbons, backRelicCore };
}

function buildRigFromGltf(
  charId: CharacterId,
  clonedScene: THREE.Object3D,
  animations: THREE.AnimationClip[],
  sourceLabel: string,
  rigKind: RigStyleKind,
  textures: ProceduralTextureSet | null,
  isSoftwareGl: boolean,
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

  // Soldier.glb faces -Z by default; Xbot.glb and external Mixamo/glTF models typically face +Z.
  // Flip non-Soldier rigs by PI so all 3 heroes face forward down -Z during gameplay
  // and toward the camera (+Z) when rotated PI on the Main Menu podium.
  if (rigKind !== 'soldier') {
    modelHolder.rotation.y = Math.PI;
  }

  const { spineBone, ribbons, backRelicCore } = styleCharacterAndAttachGear(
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

  // Bind skeletal animations via THREE.AnimationMixer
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

  return {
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
    ribbons,
    backRelicCore,
    ...auras,
    dispose: () => {
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(clonedScene);
      }
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}

/**
 * Loads a rigged 3D humanoid (.glb) following strict priority:
 *  1) Explicit ArrayBuffer (fresh upload)
 *  2) IndexedDB saved model for this character
 *  3) /models/<charId>.glb if hosted in public/models/
 *  4) Default realistic rigged Soldier.glb cloned via SkeletonUtils.clone()
 */
export async function loadCharacterRig(
  charId: CharacterId,
  isSoftwareGl: boolean,
  textures: ProceduralTextureSet | null,
  override?: { fileName: string; buffer: ArrayBuffer },
): Promise<CharacterRigHandle> {
  // 1) Fresh user-uploaded ArrayBuffer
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
    );
  }

  // 2) IndexedDB persisted custom .glb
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
      );
    } catch {
      // Corrupt stored file; continue down load priority
    }
  }

  // 3) Local /models/<charId>.glb (HEAD check avoids Vite SPA index.html parse error!)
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
      );
    }
  } catch {
    // Not hosted locally; continue to default realistic humanoid
  }

  // 4) Default real rigged .glb models cloned independently via SkeletonUtils.clone()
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

  // Animate Zara's flowing emerald motion ribbons
  for (const r of rig.ribbons) {
    const waveSpeed = input.mode === 'menu' ? 2.4 : 9.0 * input.speedMult;
    const waveAmp = input.mode === 'menu' ? 0.08 : 0.22;
    r.mesh.rotation.x = r.baseRotX + Math.sin(input.elapsed * waveSpeed + r.phase) * waveAmp;
    r.mesh.rotation.y = Math.cos(input.elapsed * waveSpeed * 0.7 + r.phase) * waveAmp * 0.65;
  }

  // Rotate Bram's glowing amber astrolabe relic smoothly on his back
  if (rig.backRelicCore) {
    rig.backRelicCore.rotation.z += dt * (input.mode === 'menu' ? 0.7 : 2.1);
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
