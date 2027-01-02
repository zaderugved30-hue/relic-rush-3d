import * as THREE from 'three';
import {
  ActivePowerUpState,
  CHARACTER_MAP,
  CharacterId,
  GraphicsQuality,
  HudSnapshot,
  POWER_UP_META,
  PowerUpType,
  RunSummary,
} from './types';
import { templeAudio } from './audio';
import {
  createJungleEnvironmentMap,
  createProceduralTextures,
  ProceduralTextureSet,
} from './textures';
import {
  applyCharacterAnimation,
  applyGearToRig,
  applyOutfitToRig,
  buildTemplePodium,
  CharacterRigHandle,
  createEmptyCharacterRig,
  loadCharacterRig,
  ModelLoadStatus,
} from './characterRig';
import {
  BASE_SPEED,
  clampFrameDelta,
  computeObstacleSpacingFactor,
  computeSpeedStep,
  computeTargetFov,
  DASH_SPEED_MULT,
  GRAVITY,
  interpolateSpeedStep,
  JUMP_VELOCITY,
  LANE_SWITCH_DAMP,
  SLIDE_DURATION,
  SPEED_STEP_TRANSITION_SEC,
} from './physics';
import {
  CharacterLoadout,
  ConsumableId,
  createDefaultConsumables,
  createDefaultPowerUpLevels,
  DEFAULT_LOADOUT,
  getPowerUpLevelBonusSec,
  TRAIL_MAP,
} from './storeCatalog';
import { deleteStoredModel, saveStoredModel } from './modelStore';

type EngineMode = 'menu' | 'playing' | 'paused' | 'revive_prompt' | 'gameover';

type ObstacleKind = 'low_log' | 'low_stone' | 'vine_arch' | 'broken_pillar' | 'temple_gap';

interface PooledObstacle {
  group: THREE.Group;
  kind: ObstacleKind;
  lane: number; // 0, 1, 2
  baseY: number;
  z: number;
  active: boolean;
  hit: boolean;
  isHighRisk: boolean;
  emblemMesh?: THREE.Mesh;
}

interface PooledRelic {
  group: THREE.Group;
  coinMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  lane: number;
  baseY: number;
  x: number;
  y: number;
  z: number;
  active: boolean;
  magnetized: boolean;
  isHighRisk: boolean;
  phase: number;
  trailAccum: number;
}

interface PowerUpEntity {
  group: THREE.Group;
  type: PowerUpType;
  lane: number;
  baseY: number;
  z: number;
  collected: boolean;
  phase: number;
}

interface TrackSegment {
  group: THREE.Group;
  floorMesh: THREE.Mesh;
  leftFlame: THREE.Sprite;
  rightFlame: THREE.Sprite;
  leftRimStrip: THREE.Mesh;
  rightRimStrip: THREE.Mesh;
  riskBridgeGroup: THREE.Group;
  riskRampMesh: THREE.Mesh;
  riskDeckMesh: THREE.Mesh;
  riskLanternGlows: THREE.Mesh[];
  z: number;
  isHighRisk: boolean;
  riskLane: number;
  hasRamp: boolean;
}

interface BurstParticle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const LANE_WIDTH = 2.65;
const LANE_CENTERS = [-LANE_WIDTH, 0, LANE_WIDTH];
const SEGMENT_LENGTH = 20;
const SEGMENT_COUNT = 10;

const RISK_ELEVATION = 1.65;
const RISK_RAMP_START_Z = SEGMENT_LENGTH * 0.5;
const RISK_RAMP_END_Z = 2.0;

const _tmpVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onGameOver: (summary: RunSummary) => void;
  onModelStatusChange?: (charId: CharacterId, status: ModelLoadStatus, sourceLabel?: string) => void;
  onRevivePrompt?: () => void;
  onConsumableUsed?: (id: ConsumableId) => void;
}

export class RelicRushEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;
  private isSoftwareGl: boolean;
  private envRenderTarget: THREE.WebGLRenderTarget;

  private mode: EngineMode = 'menu';
  private characterId: CharacterId = 'kael';
  private hapticsEnabled = true;
  private storeOpen = false;
  private activeLoadout: CharacterLoadout = { ...DEFAULT_LOADOUT };
  private powerUpLevels: Record<PowerUpType, number> = createDefaultPowerUpLevels();
  private consumables: Record<ConsumableId, number> = createDefaultConsumables();
  private usedReviveThisRun = false;
  private pendingGapCrash = false;

  private frameId = 0;
  private isDisposed = false;
  private lastTimestamp = 0;
  private elapsed = 0;
  private runElapsed = 0;
  private hudEmitAccum = 0;

  // Player state
  private rig: CharacterRigHandle;
  private modelLoadSeq = 0;
  private podium: { group: THREE.Group; ring: THREE.Mesh; dispose: () => void };
  private showcaseAngle = 0;
  private ambientDust!: THREE.Points;
  private ambientDustPositions!: Float32Array;
  private playerLane = 1; // 0, 1, 2
  private playerX = 0;
  private playerY = 0;
  private playerVy = 0;
  private isGrounded = true;
  private wasGrounded = true;
  private landingCompression = 0;
  private crashElapsed = 0;
  private dustAccum = 0;
  private trailAccum = 0;
  private fallingInGap = false;
  private slideTimer = 0;
  private invulnTimer = 0;
  private runCycle = 0;
  private playerShadow: THREE.Mesh;

  // Run telemetry
  private speed = BASE_SPEED;
  private topSpeedMult = 1.0;
  private distance = 0;
  private score = 0;
  private relicsCollected = 0;
  private highRiskRelics = 0;
  private highScoreRef = 0;
  private shakeIntensity = 0;
  private speedLines: THREE.InstancedMesh;
  private speedLineData: Array<{ x: number; y: number; z: number; speed: number }> = [];
  private _dummy = new THREE.Object3D();

  // High-risk path rhythm (spawns every 4–6 chunks)
  private segmentCounter = 0;
  private chunksSinceLastRisk = 0;
  private nextRiskInterval = 5;
  private highRiskRemainingSegments = 0;
  private currentRiskLane = 1;
  private highRiskActive = false;
  private announcedRiskToast = false;
  private currentSpeedStep = 1;
  private baseSpeedCurrent = BASE_SPEED;
  private stepFromSpeed = BASE_SPEED;
  private stepTransitionElapsed = SPEED_STEP_TRANSITION_SEC;
  private dashMultCurrent = 1.0;
  private lastObstacleWorldZ = -12;

  // Active power-ups
  private powerUpTimers: Record<PowerUpType, { remaining: number; duration: number }> = {
    magnet: { remaining: 0, duration: 1 },
    shield: { remaining: 0, duration: 1 },
    dash: { remaining: 0, duration: 1 },
    double: { remaining: 0, duration: 1 },
  };

  // Toast notification
  private toastSeq = 0;
  private toast: { id: number; text: string; tone: 'gold' | 'emerald' | 'blue'; ttl: number } | null = null;

  // Pre-allocated World Object Pools (zero allocation during gameplay!)
  private segments: TrackSegment[] = [];
  private obstaclePool: PooledObstacle[] = [];
  private relicPool: PooledRelic[] = [];
  private powerUps: PowerUpEntity[] = [];
  private particles: BurstParticle[] = [];

  // Shared PBR materials
  private matFloorNormal!: THREE.MeshStandardMaterial;
  private matFloorHighRisk!: THREE.MeshStandardMaterial;
  private matPillar!: THREE.MeshStandardMaterial;
  private matCurb!: THREE.MeshStandardMaterial;
  private matGround!: THREE.MeshStandardMaterial;
  private matTrimNormal!: THREE.MeshStandardMaterial;
  private matTrimHighRisk!: THREE.MeshStandardMaterial;
  private matGoldRelic!: THREE.MeshPhysicalMaterial;
  private matBronze!: THREE.MeshStandardMaterial;
  private matLog!: THREE.MeshStandardMaterial;
  private matMoss!: THREE.MeshStandardMaterial;
  private matCanopyLight!: THREE.MeshStandardMaterial;
  private matBark!: THREE.MeshStandardMaterial;
  private matPalmFrond!: THREE.MeshStandardMaterial;
  private matFern!: THREE.MeshStandardMaterial;
  private matGodRay!: THREE.MeshBasicMaterial;
  private matAbyss!: THREE.MeshBasicMaterial;
  private matGlowEmerald!: THREE.MeshStandardMaterial;
  private matGlowAmber!: THREE.MeshStandardMaterial;
  private matGlowBlue!: THREE.MeshStandardMaterial;
  private matGlowGold!: THREE.MeshStandardMaterial;

  // Shared reusable geometries across pooled chunks
  private geoCoin!: THREE.CylinderGeometry;
  private geoCoinRing!: THREE.TorusGeometry;
  private geoPalmFrond!: THREE.BufferGeometry;
  private geoFernBlade!: THREE.BufferGeometry;
  private geoVineArc!: THREE.TubeGeometry;
  private geoRootCurve!: THREE.TubeGeometry;
  private geoGodRay!: THREE.PlaneGeometry;
  private keyLight!: THREE.DirectionalLight;
  private brazierLightL!: THREE.PointLight;
  private brazierLightR!: THREE.PointLight;
  private showcaseLight!: THREE.PointLight;

  // Resize & WebGL context listeners
  private resizeObserver: ResizeObserver;
  private contextLostHandler: (e: Event) => void;
  private contextRestoredHandler: () => void;

  constructor(
    container: HTMLElement,
    callbacks: EngineCallbacks,
    initialCharacter: CharacterId,
    initialHighScore: number,
    initialLoadout?: CharacterLoadout,
    initialPowerUpLevels?: Record<PowerUpType, number>,
    initialConsumables?: Record<ConsumableId, number>,
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.characterId = initialCharacter;
    this.highScoreRef = initialHighScore;
    if (initialLoadout) this.activeLoadout = { ...initialLoadout };
    if (initialPowerUpLevels) this.powerUpLevels = { ...initialPowerUpLevels };
    if (initialConsumables) this.consumables = { ...initialConsumables };
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    // Moody dark-jungle mist (#1D2B22) for dramatic torch & stone contrast
    this.scene.background = new THREE.Color(0x1d2b22);
    this.scene.fog = new THREE.FogExp2(0x1d2b22, 0.022);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.2, 230);
    this.camera.position.set(0, 5.2, 9.6);
    this.camera.lookAt(0, 1.8, -14);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this.contextLostHandler = (e: Event) => {
      e.preventDefault();
      this.cancelScheduledFrame();
    };
    this.contextRestoredHandler = () => {
      this.lastTimestamp = 0;
      this.scheduleNextFrame();
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.contextRestoredHandler);

    // Procedural sunlit jungle sky/canopy PMREM environment map for gold, wet stone, leather & bronze
    this.envRenderTarget = createJungleEnvironmentMap(this.renderer);
    this.scene.environment = this.envRenderTarget.texture;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);

    this.initMaterials();
    this.initLights();
    this.initTrackPool();
    this.initObstaclePool();
    this.initRelicPool();

    // Build ornate stone podium & empty real-GLB rig container (NO cartoon fallback dolls!)
    this.podium = buildTemplePodium(this.matCurb, this.matBronze, this.matGlowGold);
    this.podium.group.position.set(0, 0, 0);
    this.scene.add(this.podium.group);

    this.rig = createEmptyCharacterRig(this.characterId);
    this.scene.add(this.rig.root);
    void this.loadActiveCharacterModel(this.characterId);

    const shadowGeo = new THREE.PlaneGeometry(1.75, 1.75);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    this.playerShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.playerShadow.rotation.x = -Math.PI / 2;
    this.playerShadow.position.y = 0.03;
    this.scene.add(this.playerShadow);

    // Ambient floating golden dust motes & torch embers
    this.ambientDust = this.buildAmbientDust();
    this.scene.add(this.ambientDust);

    // Build speed-line instanced particles (activates at 1.5x and intensifies at 2.0x)
    this.speedLines = this.buildSpeedLines();
    this.scene.add(this.speedLines);

    this.populateInitialRunway();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.lastTimestamp = 0;
    this.scheduleNextFrame();
  }

  private initMaterials(): void {
    // Dark weathered temple flagstones with deep stone cracks (bumpScale: 0.15) & damp moss roughness
    this.matFloorNormal = new THREE.MeshStandardMaterial({
      map: this.textures.floorAlbedo,
      bumpMap: this.textures.floorBump,
      bumpScale: 0.15,
      roughnessMap: this.textures.floorRoughness,
      roughness: 1.0,
      metalness: 0.1,
    });

    // High-Risk crumbling warm amber-and-gold carved bridge stone
    this.matFloorHighRisk = new THREE.MeshStandardMaterial({
      map: this.textures.floorHighRiskAlbedo,
      bumpMap: this.textures.floorBump,
      bumpScale: 0.15,
      roughnessMap: this.textures.floorHighRiskRoughness,
      roughness: 1.0,
      metalness: 0.24,
      emissive: new THREE.Color(0x4a2f08),
      emissiveIntensity: 0.35,
    });

    // Stacked dark slate ruin stone pillars, walls & arches (bumpScale: 0.15)
    this.matPillar = new THREE.MeshStandardMaterial({
      map: this.textures.pillarAlbedo,
      bumpMap: this.textures.pillarBump,
      bumpScale: 0.15,
      roughnessMap: this.textures.pillarRoughness,
      roughness: 1.0,
      metalness: 0.08,
    });

    this.matCurb = new THREE.MeshStandardMaterial({
      map: this.textures.curbAlbedo,
      bumpMap: this.textures.floorBump,
      bumpScale: 0.15,
      roughness: 0.86,
      metalness: 0.06,
    });

    this.matGround = new THREE.MeshStandardMaterial({
      map: this.textures.groundAlbedo,
      bumpMap: this.textures.logBump,
      bumpScale: 0.1,
      roughness: 0.96,
      metalness: 0.02,
    });

    this.matTrimNormal = new THREE.MeshStandardMaterial({
      color: 0xb88f3d,
      map: this.textures.bronzeAlbedo,
      bumpMap: this.textures.bronzeBump,
      bumpScale: 0.04,
      roughnessMap: this.textures.bronzeRoughness,
      roughness: 0.42,
      metalness: 0.82,
    });

    this.matTrimHighRisk = new THREE.MeshStandardMaterial({
      color: 0xf5b82e,
      emissive: new THREE.Color(0xd97706),
      emissiveIntensity: 1.15,
      roughness: 0.28,
      metalness: 0.72,
    });

    // Tarnished embossed ancient gold (metalness: 0.9, roughness: 0.25)
    this.matGoldRelic = new THREE.MeshPhysicalMaterial({
      color: 0xe6b94c,
      map: this.textures.goldAlbedo,
      roughnessMap: this.textures.goldRoughness,
      emissive: new THREE.Color(0x523400),
      emissiveIntensity: 0.35,
      metalness: 0.9,
      roughness: 0.25,
      clearcoat: 0.35,
    });

    this.matBronze = new THREE.MeshStandardMaterial({
      color: 0x8f6b36,
      map: this.textures.bronzeAlbedo,
      bumpMap: this.textures.bronzeBump,
      bumpScale: 0.045,
      roughnessMap: this.textures.bronzeRoughness,
      metalness: 0.8,
      roughness: 0.4,
    });

    this.matLog = new THREE.MeshStandardMaterial({
      map: this.textures.logAlbedo,
      bumpMap: this.textures.logBump,
      bumpScale: 0.18,
      roughness: 0.94,
      metalness: 0.02,
    });

    this.matBark = new THREE.MeshStandardMaterial({
      color: 0x8e7d6c,
      map: this.textures.logAlbedo,
      bumpMap: this.textures.logBump,
      bumpScale: 0.2,
      roughness: 0.96,
      metalness: 0.02,
    });

    this.matMoss = new THREE.MeshStandardMaterial({
      color: 0x3b5c2e,
      map: this.textures.groundAlbedo,
      bumpMap: this.textures.logBump,
      bumpScale: 0.16,
      roughnessMap: this.textures.floorRoughness,
      roughness: 1.0,
      metalness: 0.04,
    });

    this.matCanopyLight = new THREE.MeshStandardMaterial({
      color: 0x4e7a3b,
      map: this.textures.curbAlbedo,
      roughness: 0.88,
      metalness: 0.02,
    });

    this.matPalmFrond = new THREE.MeshStandardMaterial({
      map: this.textures.palmFrondAlbedo,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.04,
    });

    this.matFern = new THREE.MeshStandardMaterial({
      map: this.textures.fernAlbedo,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
    });

    this.matGodRay = new THREE.MeshBasicMaterial({
      map: this.textures.godRayTexture,
      color: 0xffe4a8,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.matAbyss = new THREE.MeshBasicMaterial({
      color: 0x0b100d,
    });

    this.matGlowEmerald = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: new THREE.Color(0x10b981),
      emissiveIntensity: 1.2,
      roughness: 0.25,
      metalness: 0.5,
    });

    this.matGlowAmber = new THREE.MeshStandardMaterial({
      color: 0xffa638,
      emissive: new THREE.Color(0xff8c2b),
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.55,
    });

    this.matGlowBlue = new THREE.MeshStandardMaterial({
      color: 0x2cb8e6,
      emissive: new THREE.Color(0x2cb8e6),
      emissiveIntensity: 1.3,
      roughness: 0.2,
      metalness: 0.5,
    });

    this.matGlowGold = new THREE.MeshStandardMaterial({
      color: 0xffdf7a,
      emissive: new THREE.Color(0xd99b26),
      emissiveIntensity: 1.15,
      roughness: 0.24,
      metalness: 0.85,
    });

    // Shared reusable geometries (pooled across all track chunks!)
    this.geoCoin = new THREE.CylinderGeometry(0.42, 0.42, 0.12, 16);
    this.geoCoin.rotateX(Math.PI / 2);
    this.geoCoinRing = new THREE.TorusGeometry(0.44, 0.055, 8, 20);

    // Arched curved palm frond geometry
    const palmGeo = new THREE.PlaneGeometry(1.75, 4.6, 2, 7);
    const pp = palmGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const x = pp.getX(i);
      const y = pp.getY(i);
      const t = (y + 2.3) / 4.6; // 0 = stem base, 1 = drooping tip
      const archZ = -t * t * 1.45;
      const cupZ = -Math.abs(x) * 0.22;
      pp.setY(i, t * 4.2);
      pp.setZ(i, archZ + cupZ);
    }
    palmGeo.computeVertexNormals();
    this.geoPalmFrond = palmGeo;

    // Curved fern blade geometry
    const fernGeo = new THREE.PlaneGeometry(1.1, 1.5, 2, 5);
    const fp = fernGeo.attributes.position;
    for (let i = 0; i < fp.count; i++) {
      const y = fp.getY(i);
      const t = (y + 0.75) / 1.5;
      fp.setY(i, t * 1.2);
      fp.setZ(i, t * t * 0.78);
    }
    fernGeo.computeVertexNormals();
    this.geoFernBlade = fernGeo;

    // Curved hanging liana vine
    const vineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.28, -1.2, 0.18),
      new THREE.Vector3(-0.22, -2.35, -0.1),
      new THREE.Vector3(0.14, -3.5, 0.22),
    ]);
    this.geoVineArc = new THREE.TubeGeometry(vineCurve, 12, 0.045, 5, false);

    // Twisted strangler-fig root cascading down temple pillar base
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 4.6, 0),
      new THREE.Vector3(0.45, 3.1, 0.32),
      new THREE.Vector3(0.2, 1.7, 0.65),
      new THREE.Vector3(0.85, 0.6, 0.92),
      new THREE.Vector3(1.65, 0.08, 1.2),
    ]);
    this.geoRootCurve = new THREE.TubeGeometry(rootCurve, 14, 0.14, 6, false);

    // Volumetric sunbeam shaft plane
    this.geoGodRay = new THREE.PlaneGeometry(9.5, 24);
  }

  private initLights(): void {
    // Deep moody jungle hemisphere shadows (#121A15 ground fill)
    const hemi = new THREE.HemisphereLight(0x3a5244, 0x121a15, 0.65);
    this.scene.add(hemi);

    // Warm angled golden sunlight piercing dark temple mist with crisp soft shadows
    this.keyLight = new THREE.DirectionalLight(0xffd280, 2.2);
    this.keyLight.position.set(12, 22, 10);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 75;
    this.keyLight.shadow.camera.left = -16;
    this.keyLight.shadow.camera.right = 16;
    this.keyLight.shadow.camera.top = 26;
    this.keyLight.shadow.camera.bottom = -12;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    // Subtle cool emerald mist rim light separating rigged hero silhouette from dark fog
    const rim = new THREE.DirectionalLight(0x6e9d82, 0.9);
    rim.position.set(-10, 11, -24);
    this.scene.add(rim);

    // Warm flickering orange torch lights (#FF8A2B) casting real dynamic shadows across stone!
    this.brazierLightL = new THREE.PointLight(0xff8a2b, 28, 26, 1.45);
    this.brazierLightL.position.set(-4.8, 3.0, -2.5);
    if (!this.isSoftwareGl) {
      this.brazierLightL.castShadow = true;
      this.brazierLightL.shadow.mapSize.set(512, 512);
      this.brazierLightL.shadow.bias = -0.001;
    }
    this.scene.add(this.brazierLightL);

    this.brazierLightR = new THREE.PointLight(0xff8a2b, 28, 26, 1.45);
    this.brazierLightR.position.set(4.8, 3.0, -2.5);
    if (!this.isSoftwareGl) {
      this.brazierLightR.castShadow = true;
      this.brazierLightR.shadow.mapSize.set(512, 512);
      this.brazierLightR.shadow.bias = -0.001;
    }
    this.scene.add(this.brazierLightR);

    // Dramatic 3/4 golden showcase key light illuminating the real rigged humanoid on the Main Menu podium
    this.showcaseLight = new THREE.PointLight(0xffe4b5, 7.6, 15, 1.55);
    this.showcaseLight.position.set(2.1, 3.3, 4.0);
    this.scene.add(this.showcaseLight);
  }

  private buildAmbientDust(): THREE.Points {
    const count = 90;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = 0.5 + Math.random() * 8.5;
      positions[i * 3 + 2] = -Math.random() * 55 + 10;
    }
    this.ambientDustPositions = positions;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      map: this.textures.dustSprite,
      color: 0xffe19e,
      size: 0.28,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  private buildSpeedLines(): THREE.InstancedMesh {
    const count = 48;
    const geo = new THREE.BoxGeometry(0.05, 0.05, 4.2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd268,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    this.speedLineData = [];
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const x = side * (3.6 + Math.random() * 5.6);
      const y = 0.7 + Math.random() * 6.8;
      const z = -Math.random() * 75 + 10;
      this.speedLineData.push({ x, y, z, speed: 1.0 + Math.random() * 0.7 });
      this._dummy.position.set(x, y, z);
      this._dummy.updateMatrix();
      mesh.setMatrixAt(i, this._dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.visible = false;
    return mesh;
  }

  private addFernCluster(group: THREE.Group, x: number, y: number, z: number, scale = 1): void {
    const cluster = new THREE.Group();
    cluster.position.set(x, y, z);
    cluster.scale.setScalar(scale);
    for (let i = 0; i < 6; i++) {
      const blade = new THREE.Mesh(this.geoFernBlade, this.matFern);
      blade.rotation.y = (i / 6) * Math.PI * 2 + (x * 0.3);
      blade.rotation.x = 0.35 + (i % 2) * 0.18;
      cluster.add(blade);
    }
    group.add(cluster);
  }

  private addOverhangingJungleTree(group: THREE.Group, side: number, localZ: number): void {
    const tree = new THREE.Group();
    const baseX = side * (LANE_WIDTH * 1.5 + 4.4);
    tree.position.set(baseX, -0.1, localZ);

    // Tall curved organic mossy rainforest trunk
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-side * 0.65, 3.2, 0.2),
      new THREE.Vector3(-side * 1.6, 6.8, -0.15),
      new THREE.Vector3(-side * 2.5, 9.6, 0.1),
    ]);
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 10, 0.42, 7, false), this.matBark);
    trunk.castShadow = !this.isSoftwareGl;
    tree.add(trunk);

    // Lush radiating crown of curved alpha-cutout palm fronds (ZERO cone/box foliage!)
    const crown = new THREE.Group();
    crown.position.set(-side * 2.5, 9.3, 0.1);
    const frondCount = 8;
    for (let i = 0; i < frondCount; i++) {
      const frond = new THREE.Mesh(this.geoPalmFrond, this.matPalmFrond);
      frond.rotation.y = (i / frondCount) * Math.PI * 2 + localZ * 0.1;
      frond.rotation.x = 0.72 + (i % 3) * 0.14;
      crown.add(frond);
    }
    tree.add(crown);

    // Curved hanging liana vines draping down from canopy edge
    for (let v = 0; v < 2; v++) {
      const vine = new THREE.Mesh(this.geoVineArc, this.matMoss);
      vine.position.set(-side * (2.6 + v * 1.3), 8.8 - v * 0.35, v * 0.9 - 0.4);
      vine.rotation.y = v * 1.5;
      tree.add(vine);
    }

    group.add(tree);
  }

  private buildTrackSegment(index: number): TrackSegment {
    const group = new THREE.Group();
    const z = 14 - index * SEGMENT_LENGTH;
    group.position.z = z;

    // 3-lane weathered mossy flagstone roadway with damp reflective puddles
    const floorGeo = new THREE.BoxGeometry(LANE_WIDTH * 3 + 1.4, 0.8, SEGMENT_LENGTH);
    const floorMesh = new THREE.Mesh(floorGeo, this.matFloorNormal);
    floorMesh.position.y = -0.4;
    floorMesh.receiveShadow = true;
    group.add(floorMesh);

    // Side raised weathered stone curbs
    const curbGeo = new THREE.BoxGeometry(0.95, 0.75, SEGMENT_LENGTH);
    const leftCurb = new THREE.Mesh(curbGeo, this.matCurb);
    leftCurb.position.set(-(LANE_WIDTH * 1.5 + 0.95), 0.2, 0);
    leftCurb.receiveShadow = true;
    group.add(leftCurb);

    const rightCurb = new THREE.Mesh(curbGeo, this.matCurb);
    rightCurb.position.set(LANE_WIDTH * 1.5 + 0.95, 0.2, 0);
    rightCurb.receiveShadow = true;
    group.add(rightCurb);

    // Weathered bronze/gold trim strips along curbs (glow warm amber on Risk Path chunks)
    const stripGeo = new THREE.BoxGeometry(0.18, 0.14, SEGMENT_LENGTH - 0.1);
    const leftRimStrip = new THREE.Mesh(stripGeo, this.matTrimNormal);
    leftRimStrip.position.set(-(LANE_WIDTH * 1.5 + 0.56), 0.59, 0);
    group.add(leftRimStrip);

    const rightRimStrip = new THREE.Mesh(stripGeo, this.matTrimNormal);
    rightRimStrip.position.set(LANE_WIDTH * 1.5 + 0.56, 0.59, 0);
    group.add(rightRimStrip);

    // Outer jungle leaf-litter & damp mossy earth extending seamlessly into #4E6152 haze
    const sideBankGeo = new THREE.BoxGeometry(28, 1.2, SEGMENT_LENGTH + 0.4);
    const leftBank = new THREE.Mesh(sideBankGeo, this.matGround);
    leftBank.position.set(-19.2, -0.72, 0);
    leftBank.receiveShadow = true;
    group.add(leftBank);
    const rightBank = new THREE.Mesh(sideBankGeo, this.matGround);
    rightBank.position.set(19.2, -0.72, 0);
    rightBank.receiveShadow = true;
    group.add(rightBank);

    // Flanking carved stone ruin pillars, twisted roots, jungle ferns & iron tripod fire braziers
    const pillarGeo = new THREE.BoxGeometry(1.55, 9.2, 1.55);
    const capGeo = new THREE.BoxGeometry(2.15, 0.65, 2.15);
    const brazierBowlGeo = new THREE.CylinderGeometry(0.56, 0.26, 0.36, 12);
    const legGeo = new THREE.CylinderGeometry(0.045, 0.04, 1.48, 6);

    for (const side of [-1, 1]) {
      const pX = side * (LANE_WIDTH * 1.5 + 1.9);
      const pillar = new THREE.Mesh(pillarGeo, this.matPillar);
      pillar.position.set(pX, 4.6, 0);
      pillar.castShadow = !this.isSoftwareGl;
      pillar.receiveShadow = true;
      group.add(pillar);

      const cap = new THREE.Mesh(capGeo, this.matCurb);
      cap.position.set(pX, 9.2, 0);
      group.add(cap);

      const base = new THREE.Mesh(capGeo, this.matCurb);
      base.position.set(pX, 0.32, 0);
      base.receiveShadow = true;
      group.add(base);

      // Twisted strangler-fig root cascading cleanly down the outer pillar face (never poking through curb!)
      const rootMesh = new THREE.Mesh(this.geoRootCurve, this.matBark);
      rootMesh.position.set(pX + side * 0.38, 0.05, -0.35);
      rootMesh.scale.x = side * 0.9;
      group.add(rootMesh);

      // Low mossy carved temple courtyard flanking wall connecting pillars (matches concept image!)
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.35, SEGMENT_LENGTH), this.matPillar);
      sideWall.position.set(side * (LANE_WIDTH * 1.5 + 4.3), 1.15, 0);
      sideWall.receiveShadow = true;
      group.add(sideWall);

      const sideWallCap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.32, SEGMENT_LENGTH), this.matCurb);
      sideWallCap.position.set(side * (LANE_WIDTH * 1.5 + 4.3), 2.38, 0);
      group.add(sideWallCap);

      // Iron/bronze tripod fire brazier matching concept image
      const bX = side * (LANE_WIDTH * 1.5 + 0.96);
      const brazierGroup = new THREE.Group();
      brazierGroup.position.set(bX, 0.6, 0);
      for (let li = 0; li < 3; li++) {
        const ang = (li / 3) * Math.PI * 2;
        const leg = new THREE.Mesh(legGeo, this.matBronze);
        leg.position.set(Math.cos(ang) * 0.24, 0.72, Math.sin(ang) * 0.24);
        leg.rotation.z = Math.cos(ang) * 0.16;
        leg.rotation.x = -Math.sin(ang) * 0.16;
        brazierGroup.add(leg);
      }
      const bowl = new THREE.Mesh(brazierBowlGeo, this.matBronze);
      bowl.position.set(0, 1.52, 0);
      brazierGroup.add(bowl);
      group.add(brazierGroup);

      // Lush jungle fern clusters along curbs, walls & outer bank
      this.addFernCluster(group, side * (LANE_WIDTH * 1.5 + 1.55), 0.56, -4.5, 1.12);
      this.addFernCluster(group, side * (LANE_WIDTH * 1.5 + 1.55), 0.56, 5.2, 1.0);
      this.addFernCluster(group, side * (LANE_WIDTH * 1.5 + 3.05), 0.0, -2.5, 1.55);
      this.addFernCluster(group, side * (LANE_WIDTH * 1.5 + 3.05), 0.0, 3.8, 1.42);
      this.addFernCluster(group, side * (LANE_WIDTH * 1.5 + 4.35), 2.48, -5.2, 1.15);
    }

    // Overhead carved stone archway lintel + draped curved liana vines
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(LANE_WIDTH * 3 + 6.0, 1.25, 1.85), this.matPillar);
    lintel.position.set(0, 9.55, 0);
    lintel.castShadow = !this.isSoftwareGl;
    group.add(lintel);

    const crest = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.09, 8, 18), this.matTrimNormal);
    crest.position.set(0, 9.25, 0.96);
    group.add(crest);

    for (let v = -2; v <= 2; v++) {
      if (v === 0) continue;
      const vine = new THREE.Mesh(this.geoVineArc, this.matMoss);
      vine.position.set(v * 2.05, 9.0, 0.86);
      vine.scale.setScalar(0.8 + (Math.abs(v) % 2) * 0.25);
      vine.rotation.y = v * 0.9;
      group.add(vine);

      // Organic leafy moss tufts along each hanging liana so vines never read as smooth tubes
      const leafTuft = new THREE.Mesh(this.geoFernBlade, this.matFern);
      leafTuft.position.set(v * 2.05, 8.75 - (Math.abs(v) % 2) * 0.7, 0.95);
      leafTuft.rotation.set(Math.PI * 0.84, v * 0.6, (v > 0 ? -1 : 1) * 0.25);
      leafTuft.scale.set(0.45, 0.45, 0.45);
      group.add(leafTuft);
    }

    // Volumetric golden sunbeam shafts piercing diagonally through the jungle canopy
    if (index % 2 === 0) {
      const ray = new THREE.Mesh(this.geoGodRay, this.matGodRay);
      ray.position.set(-1.6, 8.6, -4.0);
      ray.rotation.z = -0.44;
      ray.rotation.y = 0.22;
      group.add(ray);
    }
    if (index % 4 === 1) {
      const ray2 = new THREE.Mesh(this.geoGodRay, this.matGodRay);
      ray2.position.set(2.4, 9.0, -2.5);
      ray2.rotation.z = -0.36;
      ray2.rotation.y = -0.18;
      ray2.scale.set(0.75, 1.0, 1.0);
      group.add(ray2);
    }

    // Overhanging rainforest palms on alternating sides
    this.addOverhangingJungleTree(group, index % 2 === 0 ? -1 : 1, -6.5);
    this.addOverhangingJungleTree(group, index % 2 === 0 ? 1 : -1, 6.2);

    // Torch flame sprites
    const flameMatL = new THREE.SpriteMaterial({
      map: this.textures.flameSprite,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const leftFlame = new THREE.Sprite(flameMatL);
    leftFlame.position.set(-(LANE_WIDTH * 1.5 + 0.96), 2.75, 0);
    leftFlame.scale.set(1.35, 1.65, 1);
    group.add(leftFlame);

    const rightFlame = new THREE.Sprite(flameMatL.clone());
    rightFlame.position.set(LANE_WIDTH * 1.5 + 0.96, 2.75, 0);
    rightFlame.scale.set(1.35, 1.65, 1);
    group.add(rightFlame);

    // Elevated Risk-vs-Reward mossy stone ledge & warm amber lantern bridge (reused via visibility toggle)
    const riskBridgeGroup = new THREE.Group();
    const deckMat = this.matFloorHighRisk;
    const deckLengthFull = SEGMENT_LENGTH;
    const deckWidth = 2.18;

    const riskDeckMesh = new THREE.Mesh(
      new THREE.BoxGeometry(deckWidth, 0.34, deckLengthFull),
      deckMat,
    );
    riskDeckMesh.position.set(0, RISK_ELEVATION - 0.17, 0);
    riskDeckMesh.castShadow = !this.isSoftwareGl;
    riskDeckMesh.receiveShadow = true;
    riskBridgeGroup.add(riskDeckMesh);

    // Entry sloped ramp for the first chunk of a Risk section (z = +10 down to +2)
    const rampLen = Math.hypot(RISK_RAMP_START_Z - RISK_RAMP_END_Z, RISK_ELEVATION);
    const riskRampMesh = new THREE.Mesh(
      new THREE.BoxGeometry(deckWidth, 0.28, rampLen),
      deckMat,
    );
    const rampAngle = Math.atan2(RISK_ELEVATION, RISK_RAMP_START_Z - RISK_RAMP_END_Z);
    riskRampMesh.rotation.x = rampAngle;
    riskRampMesh.position.set(
      0,
      RISK_ELEVATION * 0.5 - 0.14,
      (RISK_RAMP_START_Z + RISK_RAMP_END_Z) * 0.5,
    );
    riskRampMesh.receiveShadow = true;
    riskBridgeGroup.add(riskRampMesh);

    // Support pillars & glowing warm amber lanterns flanking the elevated bridge
    const riskLanternGlows: THREE.Mesh[] = [];
    const postGeo = new THREE.CylinderGeometry(0.1, 0.12, 1.05, 6);
    const lanternGeo = new THREE.OctahedronGeometry(0.22, 0);
    const bridgeLegGeo = new THREE.BoxGeometry(0.28, RISK_ELEVATION, 0.45);
    for (const lz of [-7.0, 0.0, 6.5]) {
      for (const side of [-1, 1]) {
        const lx = side * (deckWidth * 0.5 + 0.08);
        const leg = new THREE.Mesh(bridgeLegGeo, this.matCurb);
        leg.position.set(lx, RISK_ELEVATION * 0.5, lz);
        riskBridgeGroup.add(leg);

        const post = new THREE.Mesh(postGeo, this.matBronze);
        post.position.set(lx, RISK_ELEVATION + 0.52, lz);
        riskBridgeGroup.add(post);

        const glow = new THREE.Mesh(lanternGeo, this.matGlowAmber);
        glow.position.set(lx, RISK_ELEVATION + 1.12, lz);
        riskBridgeGroup.add(glow);
        riskLanternGlows.push(glow);
      }
    }

    riskBridgeGroup.visible = false;
    group.add(riskBridgeGroup);

    this.scene.add(group);
    return {
      group,
      floorMesh,
      leftFlame,
      rightFlame,
      leftRimStrip,
      rightRimStrip,
      riskBridgeGroup,
      riskRampMesh,
      riskDeckMesh,
      riskLanternGlows,
      z,
      isHighRisk: false,
      riskLane: 1,
      hasRamp: false,
    };
  }

  private initTrackPool(): void {
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      this.segments.push(this.buildTrackSegment(i));
    }
  }

  private buildObstacleObject(kind: ObstacleKind): PooledObstacle {
    const group = new THREE.Group();
    let emblemMesh: THREE.Mesh | undefined;

    if (kind === 'low_log') {
      // Fallen mossy jungle log (jump over)
      const logGeo = new THREE.CylinderGeometry(0.46, 0.49, 2.35, 10);
      logGeo.rotateZ(Math.PI / 2);
      const log = new THREE.Mesh(logGeo, this.matLog);
      log.position.y = 0.48;
      log.castShadow = !this.isSoftwareGl;
      log.receiveShadow = true;
      group.add(log);

      const mossPatch = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.16, 0.5), this.matCanopyLight);
      mossPatch.position.set(-0.35, 0.92, 0.05);
      group.add(mossPatch);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.14), this.matGlowAmber);
      stripe.position.set(0, 0.96, 0.42);
      group.add(stripe);
    } else if (kind === 'low_stone') {
      // Low carved stone barrier (jump over)
      const block = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.96, 0.95), this.matPillar);
      block.position.y = 0.48;
      block.castShadow = !this.isSoftwareGl;
      block.receiveShadow = true;
      group.add(block);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.16, 1.08), this.matCurb);
      cap.position.y = 0.98;
      group.add(cap);

      const warn = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.12, 0.14), this.matGlowAmber);
      warn.position.set(0, 0.92, 0.52);
      group.add(warn);
    } else if (kind === 'vine_arch') {
      // Overhanging vine arch & ancient temple beam (slide under)
      const sideGeo = new THREE.BoxGeometry(0.32, 3.05, 0.45);
      for (const sx of [-1.06, 1.06]) {
        const post = new THREE.Mesh(sideGeo, this.matPillar);
        post.position.set(sx, 1.52, 0);
        post.castShadow = !this.isSoftwareGl;
        group.add(post);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.58, 1.15, 0.58), this.matPillar);
      beam.position.set(0, 2.28, 0);
      beam.castShadow = !this.isSoftwareGl;
      group.add(beam);

      // Draped organic hanging fern fronds over ancient beam (ZERO cones!)
      for (const vx of [-0.75, 0, 0.75]) {
        const frond = new THREE.Mesh(this.geoFernBlade, this.matFern);
        frond.rotation.x = Math.PI * 0.88;
        frond.scale.set(0.65, 0.55, 0.65);
        frond.position.set(vx, 1.88, 0.34);
        group.add(frond);
      }

      const warningStrip = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.14, 0.62), this.matGlowEmerald);
      warningStrip.position.set(0, 1.68, 0);
      group.add(warningStrip);
    } else if (kind === 'broken_pillar') {
      // Full-lane broken pillar monolith (switch lanes)
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.15, 3.55, 1.48), this.matPillar);
      body.position.y = 1.78;
      body.castShadow = !this.isSoftwareGl;
      body.receiveShadow = true;
      group.add(body);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.38, 1.68), this.matCurb);
      cap.position.y = 3.55;
      group.add(cap);

      emblemMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.4, 0), this.matTrimNormal);
      emblemMesh.position.set(0, 2.15, 0.8);
      group.add(emblemMesh);
    } else {
      // Deep glowing temple gap / chasm pit across 1 lane (switch lanes or jump!)
      const pit = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.16, 4.4), this.matAbyss);
      pit.position.y = 0.02;
      group.add(pit);

      // Glowing emerald warning rim borders so players instantly read the chasm edge
      const edgeGeo = new THREE.BoxGeometry(2.46, 0.18, 0.22);
      const frontEdge = new THREE.Mesh(edgeGeo, this.matGlowAmber);
      frontEdge.position.set(0, 0.06, 2.15);
      group.add(frontEdge);
      const backEdge = new THREE.Mesh(edgeGeo, this.matGlowAmber);
      backEdge.position.set(0, 0.06, -2.15);
      group.add(backEdge);

      const sideEdgeGeo = new THREE.BoxGeometry(0.18, 0.18, 4.4);
      for (const sx of [-1.2, 1.2]) {
        const se = new THREE.Mesh(sideEdgeGeo, this.matGlowEmerald);
        se.position.set(sx, 0.05, 0);
        group.add(se);
      }
    }

    group.visible = false;
    this.scene.add(group);
    return {
      group,
      kind,
      lane: 1,
      baseY: 0,
      z: 0,
      active: false,
      hit: false,
      isHighRisk: false,
      emblemMesh,
    };
  }

  private initObstaclePool(): void {
    // Pre-allocate 7 of each obstacle type (35 total pooled instances)
    const kinds: ObstacleKind[] = ['low_log', 'low_stone', 'vine_arch', 'broken_pillar', 'temple_gap'];
    for (const kind of kinds) {
      for (let i = 0; i < 7; i++) {
        this.obstaclePool.push(this.buildObstacleObject(kind));
      }
    }
  }

  private acquireObstacle(
    kind: ObstacleKind,
    lane: number,
    z: number,
    isHighRisk: boolean,
    baseY = 0,
  ): PooledObstacle | null {
    const item = this.obstaclePool.find((o) => !o.active && o.kind === kind);
    if (!item) return null;
    item.active = true;
    item.hit = false;
    item.lane = lane;
    item.baseY = baseY;
    item.z = z;
    item.isHighRisk = isHighRisk;
    item.group.position.set(LANE_CENTERS[lane], baseY, z);
    item.group.visible = true;
    if (item.emblemMesh) {
      item.emblemMesh.material = isHighRisk ? this.matTrimHighRisk : this.matTrimNormal;
    }
    return item;
  }

  private initRelicPool(): void {
    // Pre-allocate 110 reusable spinning gold/emerald relics for dense 3x Risk streams
    for (let i = 0; i < 110; i++) {
      const group = new THREE.Group();
      const coinMesh = new THREE.Mesh(this.geoCoin, this.matGoldRelic);
      const ringMesh = new THREE.Mesh(this.geoCoinRing, this.matGoldRelic);
      group.add(coinMesh, ringMesh);
      group.visible = false;
      this.scene.add(group);
      this.relicPool.push({
        group,
        coinMesh,
        ringMesh,
        lane: 1,
        baseY: 1.05,
        x: 0,
        y: 1.05,
        z: 0,
        active: false,
        magnetized: false,
        isHighRisk: false,
        phase: i * 0.25,
        trailAccum: 0,
      });
    }
  }

  private acquireRelic(lane: number, y: number, z: number, isHighRisk: boolean): void {
    const item = this.relicPool.find((r) => !r.active);
    if (!item) return;
    item.active = true;
    item.magnetized = false;
    item.isHighRisk = isHighRisk;
    item.lane = lane;
    item.baseY = y;
    item.x = LANE_CENTERS[lane];
    item.y = y;
    item.z = z;
    item.phase = z * 0.15 + lane;
    item.trailAccum = 0;
    item.coinMesh.material = isHighRisk ? this.matGlowGold : this.matGoldRelic;
    item.group.position.set(item.x, item.y, item.z);
    item.group.visible = true;
  }



  private spawnPowerUp(type: PowerUpType, lane: number, z: number, baseY = 1.35): void {
    const group = new THREE.Group();
    const ringColor = POWER_UP_META[type].hex;
    let core: THREE.Mesh;

    if (type === 'magnet') {
      core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 12), this.matGlowBlue);
    } else if (type === 'shield') {
      core = new THREE.Mesh(new THREE.OctahedronGeometry(0.48, 0), this.matGlowEmerald);
    } else if (type === 'dash') {
      core = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.94, 4), this.matGlowAmber);
      core.rotation.z = -0.35;
    } else {
      core = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46, 0), this.matGlowGold);
    }
    group.add(core);

    const haloMat = new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.05, 6, 20), haloMat);
    group.add(halo);

    group.position.set(LANE_CENTERS[lane], baseY, z);
    this.scene.add(group);
    this.powerUps.push({ group, type, lane, baseY, z, collected: false, phase: z * 0.2 });
  }

  private spawnSegmentContent(
    segmentZ: number,
    isHighRisk: boolean,
    allowObstacles: boolean,
    riskLane = 1,
    hasRamp = false,
    isRiskEnd = false,
  ): void {
    if (!allowObstacles) {
      for (let i = 0; i < 4; i++) {
        this.acquireRelic(1, 1.1, segmentZ + 5 - i * 3.1, false);
      }
      return;
    }

    const lanes = [0, 1, 2];

    if (isHighRisk) {
      // === ELEVATED HIGH-RISK 3X PATH ===
      // Dense 3x golden relic stream along top of the elevated ledge
      const relicStartZ = hasRamp ? 1.5 : 8.0;
      for (let z = relicStartZ; z >= -6.5; z -= 2.3) {
        this.acquireRelic(riskLane, RISK_ELEVATION + 1.05, segmentZ + z, true);
      }

      // Higher obstacle density right on top of the elevated ledge (spaced for comfortable reaction)
      const riskKinds: ObstacleKind[] = ['low_log', 'low_stone', 'vine_arch'];
      const obsPositions = hasRamp ? [-4.2] : [4.8, -5.2];
      for (const localOz of obsPositions) {
        const kind = riskKinds[Math.floor(Math.random() * riskKinds.length)];
        this.acquireObstacle(kind, riskLane, segmentZ + localOz, true, RISK_ELEVATION);
      }

      // Guaranteed floating Superpower Orb at the end of the Risk Path!
      if (isRiskEnd) {
        const types: PowerUpType[] = ['magnet', 'shield', 'dash', 'double'];
        const chosen = types[Math.floor(Math.random() * types.length)];
        this.spawnPowerUp(chosen, riskLane, segmentZ - 7.8, RISK_ELEVATION + 1.35);
      }

      // === LOWER SAFE PATH (forgiving obstacles + normal gold coins) ===
      const safeLanes = lanes.filter((l) => l !== riskLane);
      const safeCoinLane = safeLanes[Math.floor(Math.random() * safeLanes.length)];
      for (let c = 0; c < 3; c++) {
        this.acquireRelic(safeCoinLane, 1.05, segmentZ + 5.5 - c * 3.4, false);
      }
      // At most 1 forgiving obstacle on the other safe lane
      const safeObsLane = safeLanes.find((l) => l !== safeCoinLane);
      if (safeObsLane !== undefined && Math.random() < 0.6) {
        this.acquireObstacle('low_stone', safeObsLane, segmentZ - 1.5, false, 0);
      }
      return;
    }

    // === STANDARD 3-LANE SEGMENT ===
    const spacingFactor = computeObstacleSpacingFactor(this.baseSpeedCurrent);
    const difficulty = Math.min(1, (this.currentSpeedStep - 1) / 6);
    const obstacleCount = Math.random() < 0.28 + difficulty * 0.44 ? 2 : 1;
    const usedLanes = new Set<number>();
    const allKinds: ObstacleKind[] = ['low_log', 'low_stone', 'vine_arch', 'broken_pillar', 'temple_gap'];
    const minChunkGap = 9.5 * spacingFactor;

    for (let i = 0; i < obstacleCount; i++) {
      const available = lanes.filter((l) => !usedLanes.has(l));
      if (available.length <= 1 && i > 0) break;
      const lane = available[Math.floor(Math.random() * available.length)];
      const kind = allKinds[Math.floor(Math.random() * allKinds.length)];
      const localOffset = i === 0 ? -6.2 : Math.min(7.8, 5.2 + (spacingFactor - 1) * 3.8 - Math.random() * 0.8);
      const oz = segmentZ + localOffset;

      // Ensure consecutive obstacles across segments stay physically dodgeable at higher speed tiers
      if (i === 1 && Math.abs(oz - (segmentZ - 6.2)) < Math.min(13.2, minChunkGap)) continue;
      if (i === 0 && Math.abs(oz - this.lastObstacleWorldZ) < minChunkGap * 0.65) continue;

      usedLanes.add(lane);
      const spawned = this.acquireObstacle(kind, lane, oz, false, 0);

      if (spawned) {
        this.lastObstacleWorldZ = oz;
        if ((kind === 'low_log' || kind === 'low_stone') && Math.random() < 0.72) {
          this.acquireRelic(lane, 2.38, oz, false);
          this.acquireRelic(lane, 1.55, oz + 2.4, false);
          this.acquireRelic(lane, 1.55, oz - 2.4, false);
        } else if (kind === 'vine_arch' && Math.random() < 0.65) {
          this.acquireRelic(lane, 0.72, oz, false);
        } else if (kind === 'temple_gap' && Math.random() < 0.55) {
          this.acquireRelic(lane, 2.55, oz, false);
        }
      }
    }

    const freeLanes = lanes.filter((l) => !usedLanes.has(l));
    if (freeLanes.length > 0) {
      const coinLane = freeLanes[Math.floor(Math.random() * freeLanes.length)];
      for (let c = 0; c < 4; c++) {
        this.acquireRelic(coinLane, 1.05, segmentZ + 6 - c * 2.75, false);
      }

      if (Math.random() < 0.22) {
        const types: PowerUpType[] = ['magnet', 'shield', 'dash', 'double'];
        const chosen = types[Math.floor(Math.random() * types.length)];
        const pLane = freeLanes[Math.floor(Math.random() * freeLanes.length)];
        this.spawnPowerUp(chosen, pLane, segmentZ - 6.8, 1.35);
      }
    }
  }

  private resetPools(): void {
    for (const o of this.obstaclePool) {
      o.active = false;
      o.hit = false;
      o.group.visible = false;
    }
    for (const r of this.relicPool) {
      r.active = false;
      r.magnetized = false;
      r.group.visible = false;
    }
    for (const p of this.powerUps) {
      this.scene.remove(p.group);
    }
    this.powerUps = [];
    for (const pt of this.particles) {
      this.scene.remove(pt.sprite);
      (pt.sprite.material as THREE.SpriteMaterial).dispose();
    }
    this.particles = [];
  }

  private populateInitialRunway(): void {
    this.resetPools();
    this.segmentCounter = 0;
    this.chunksSinceLastRisk = 0;
    this.nextRiskInterval = 4 + Math.floor(Math.random() * 3); // 4-6 chunks
    this.highRiskRemainingSegments = 0;
    this.highRiskActive = false;
    this.announcedRiskToast = false;

    this.segments.forEach((seg, idx) => {
      seg.z = 14 - idx * SEGMENT_LENGTH;
      seg.group.position.z = seg.z;
      this.applySegmentTheme(seg, false, 1, false);
      if (idx >= 2) {
        this.spawnSegmentContent(seg.z, false, idx >= 3);
      }
    });
  }

  private applySegmentTheme(
    seg: TrackSegment,
    isHighRisk: boolean,
    riskLane: number,
    hasRamp: boolean,
  ): void {
    seg.isHighRisk = isHighRisk;
    seg.riskLane = riskLane;
    seg.hasRamp = hasRamp;
    seg.floorMesh.material = this.matFloorNormal;
    seg.leftRimStrip.material = isHighRisk ? this.matGlowAmber : this.matTrimNormal;
    seg.rightRimStrip.material = isHighRisk ? this.matGlowAmber : this.matTrimNormal;

    seg.riskBridgeGroup.visible = isHighRisk;
    if (isHighRisk) {
      seg.riskBridgeGroup.position.x = LANE_CENTERS[riskLane];
      seg.riskRampMesh.visible = hasRamp;
      if (hasRamp) {
        // Deck covers rear half from z = +2 back to -10
        seg.riskDeckMesh.scale.z = 0.6;
        seg.riskDeckMesh.position.z = -4.0;
      } else {
        // Full 20-unit elevated bridge deck
        seg.riskDeckMesh.scale.z = 1.0;
        seg.riskDeckMesh.position.z = 0;
      }
    }
  }

  private emitBurst(x: number, y: number, z: number, colorHex: number, count = 12, speedScale = 1): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.sparkSprite,
        color: colorHex,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(x, y, z);
      const size = 0.14 + Math.random() * 0.18;
      sprite.scale.set(size, size, 1);
      const angle = Math.random() * Math.PI * 2;
      const spd = (2.8 + Math.random() * 5.2) * speedScale;
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        (2.5 + Math.random() * 4.8) * speedScale,
        (Math.random() - 0.5) * spd,
      );
      this.scene.add(sprite);
      this.particles.push({ sprite, vel, life: 0, maxLife: 0.42 + Math.random() * 0.24 });
    }
  }

  private showToast(text: string, tone: 'gold' | 'emerald' | 'blue', ttl = 2.6): void {
    this.toastSeq += 1;
    this.toast = { id: this.toastSeq, text, tone, ttl };
  }

  private triggerHaptic(ms: number): void {
    if (this.hapticsEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore unsupported haptic calls
      }
    }
  }

  private async loadActiveCharacterModel(
    id: CharacterId,
    override?: { fileName: string; buffer: ArrayBuffer },
  ): Promise<boolean> {
    const seq = ++this.modelLoadSeq;
    this.callbacks.onModelStatusChange?.(id, 'loading');
    try {
      const loaded = await loadCharacterRig(
        id,
        this.isSoftwareGl,
        this.textures,
        override,
        this.activeLoadout,
      );
      if (this.isDisposed || seq !== this.modelLoadSeq || this.characterId !== id) {
        loaded.dispose();
        return false;
      }
      const oldPos = this.rig.root.position.clone();
      const oldRot = this.rig.root.rotation.clone();
      this.scene.remove(this.rig.root);
      this.rig.dispose();
      this.rig = loaded;
      this.rig.root.position.copy(oldPos);
      this.rig.root.rotation.copy(oldRot);
      this.scene.add(this.rig.root);
      this.callbacks.onModelStatusChange?.(id, 'ready', loaded.sourceLabel);
      return true;
    } catch {
      if (!this.isDisposed && seq === this.modelLoadSeq && this.characterId === id) {
        // Keep clean empty rig container — never show a capsule/blocky fallback!
        if (this.rig.isLoaded) {
          const oldPos = this.rig.root.position.clone();
          const oldRot = this.rig.root.rotation.clone();
          this.scene.remove(this.rig.root);
          this.rig.dispose();
          this.rig = createEmptyCharacterRig(id);
          this.rig.root.position.copy(oldPos);
          this.rig.root.rotation.copy(oldRot);
          this.scene.add(this.rig.root);
        }
        this.callbacks.onModelStatusChange?.(id, 'error');
      }
      return false;
    }
  }

  public async loadCustomCharacterModel(
    id: CharacterId,
    fileName: string,
    buffer: ArrayBuffer,
  ): Promise<boolean> {
    // Validate & save straight into IndexedDB so uploaded models persist across reloads
    if (this.characterId === id) {
      const ok = await this.loadActiveCharacterModel(id, { fileName, buffer });
      if (ok) {
        await saveStoredModel(id, fileName, buffer);
      }
      return ok;
    }
    // Validate parse before persisting inactive character slot
    try {
      const tempRig = await loadCharacterRig(id, this.isSoftwareGl, this.textures, {
        fileName,
        buffer,
      });
      tempRig.dispose();
      await saveStoredModel(id, fileName, buffer);
      return true;
    } catch {
      return false;
    }
  }

  public async clearCustomCharacterModel(id: CharacterId): Promise<void> {
    await deleteStoredModel(id);
    if (this.characterId === id) {
      await this.loadActiveCharacterModel(id);
    }
  }

  // Public API for React UI
  public setCharacter(id: CharacterId, loadout?: CharacterLoadout): void {
    if (loadout) {
      this.activeLoadout = { ...loadout };
    }
    if (this.characterId === id) {
      if (loadout) this.setLoadoutPreview(loadout);
      return;
    }
    this.characterId = id;
    const oldPos = this.rig.root.position.clone();
    const oldRot = this.rig.root.rotation.clone();
    this.scene.remove(this.rig.root);
    this.rig.dispose();
    this.rig = createEmptyCharacterRig(id);
    this.rig.root.position.copy(oldPos);
    this.rig.root.rotation.copy(oldRot);
    this.scene.add(this.rig.root);
    void this.loadActiveCharacterModel(id);
    if (this.mode === 'menu' || this.mode === 'gameover') {
      const burstColor = id === 'zara' ? 0x10b981 : 0xf5b82e;
      this.emitBurst(oldPos.x, oldPos.y + 1.1, oldPos.z, burstColor, 14, 0.9);
    }
  }

  public setLoadoutPreview(loadout: CharacterLoadout): void {
    const trailChanged = loadout.trailId !== this.activeLoadout.trailId;
    const outfitChanged = loadout.outfitId !== this.activeLoadout.outfitId;
    const gearChanged = loadout.gearId !== this.activeLoadout.gearId;
    this.activeLoadout = { ...loadout };

    if (this.rig.isLoaded) {
      if (outfitChanged || this.rig.currentOutfitId !== loadout.outfitId) {
        applyOutfitToRig(this.rig, loadout.outfitId);
      }
      if (gearChanged || this.rig.currentGearId !== loadout.gearId) {
        applyGearToRig(this.rig, loadout.gearId, this.textures, this.isSoftwareGl);
      }
    }

    if (this.mode === 'menu' && (outfitChanged || gearChanged)) {
      this.emitBurst(0, 1.35, 0.1, 0xf5b82e, 10, 0.72);
    }
    if (this.mode === 'menu' && trailChanged) {
      const t = TRAIL_MAP[loadout.trailId];
      this.emitTrailParticle(0, 0.65, -0.15, t.particleHex, t.scale * 1.2, t.riseSpeed);
      this.emitBurst(0, 0.65, -0.15, t.secondaryHex, 10, 0.65);
    }
  }

  public setStoreOpen(open: boolean): void {
    this.storeOpen = open;
  }

  public setStoreConfig(
    levels: Record<PowerUpType, number>,
    consumables: Record<ConsumableId, number>,
  ): void {
    this.powerUpLevels = { ...levels };
    this.consumables = { ...consumables };
  }

  public setHighScoreReference(highScore: number): void {
    this.highScoreRef = highScore;
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    if (this.isSoftwareGl) return;
    if (quality === 'ultra') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
      this.keyLight.castShadow = true;
    } else if (quality === 'high') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.keyLight.castShadow = true;
    } else {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.keyLight.castShadow = false;
    }
    this.handleResize();
  }

  public setHapticsEnabled(enabled: boolean): void {
    this.hapticsEnabled = enabled;
  }

  public startRun(): void {
    templeAudio.unlock();
    this.mode = 'playing';
    this.runElapsed = 0;
    this.playerLane = 1;
    this.playerX = 0;
    this.playerY = 0;
    this.playerVy = 0;
    this.isGrounded = true;
    this.wasGrounded = true;
    this.landingCompression = 0;
    this.crashElapsed = 0;
    this.dustAccum = 0;
    this.trailAccum = 0;
    this.fallingInGap = false;
    this.usedReviveThisRun = false;
    this.pendingGapCrash = false;
    this.slideTimer = 0;
    this.invulnTimer = 0;
    this.speed = BASE_SPEED;
    this.currentSpeedStep = 1;
    this.baseSpeedCurrent = BASE_SPEED;
    this.stepFromSpeed = BASE_SPEED;
    this.stepTransitionElapsed = SPEED_STEP_TRANSITION_SEC;
    this.dashMultCurrent = 1.0;
    this.lastObstacleWorldZ = 0;
    this.topSpeedMult = 1.0;
    this.distance = 0;
    this.score = 0;
    this.relicsCollected = 0;
    this.highRiskRelics = 0;
    this.shakeIntensity = 0;
    this.toast = null;

    (['magnet', 'shield', 'dash', 'double'] as PowerUpType[]).forEach((t) => {
      this.powerUpTimers[t].remaining = 0;
      this.powerUpTimers[t].duration = 1;
    });

    this.populateInitialRunway();
    this.podium.group.visible = false;
    this.rig.root.position.set(0, 0, 0);
    this.rig.root.rotation.set(0, 0, 0);
    this.rig.pivot.visible = true;
    this.rig.pivot.position.set(0, 0, 0);
    this.rig.pivot.rotation.set(0, 0, 0);

    // Apply owned start-of-run consumables cleanly
    if ((this.consumables.start_shield ?? 0) > 0) {
      this.consumables.start_shield = Math.max(0, this.consumables.start_shield - 1);
      this.callbacks.onConsumableUsed?.('start_shield');
      this.activatePowerUp('shield');
    }
    if ((this.consumables.head_start_dash ?? 0) > 0) {
      this.consumables.head_start_dash = Math.max(0, this.consumables.head_start_dash - 1);
      this.callbacks.onConsumableUsed?.('head_start_dash');
      this.activatePowerUp('dash');
    }

    this.emitHud();
  }

  public pause(): void {
    if (this.mode === 'playing') {
      this.mode = 'paused';
    }
  }

  public resume(): void {
    if (this.mode === 'paused') {
      this.mode = 'playing';
      this.lastTimestamp = 0;
    }
  }

  public returnToMenu(): void {
    this.mode = 'menu';
    this.playerLane = 1;
    this.playerX = 0;
    this.playerY = 0;
    this.isGrounded = true;
    this.wasGrounded = true;
    this.landingCompression = 0;
    this.crashElapsed = 0;
    this.fallingInGap = false;
    this.slideTimer = 0;
    this.speed = BASE_SPEED * 0.55;
    this.toast = null;
    (['magnet', 'shield', 'dash', 'double'] as PowerUpType[]).forEach((t) => {
      this.powerUpTimers[t].remaining = 0;
    });
    this.populateInitialRunway();
    this.podium.group.visible = true;
    this.rig.pivot.visible = true;
    this.rig.pivot.position.set(0, 0, 0);
    this.rig.pivot.rotation.set(0, 0, 0);
  }

  // Controls
  public shiftLane(dir: -1 | 1): void {
    if (this.mode !== 'playing' || this.fallingInGap) return;
    const next = Math.max(0, Math.min(2, this.playerLane + dir));
    if (next !== this.playerLane) {
      this.playerLane = next;
      templeAudio.playLaneShift();
      this.triggerHaptic(12);
    }
  }

  public jump(): void {
    if (this.mode !== 'playing' || this.fallingInGap) return;
    if (this.isGrounded) {
      this.isGrounded = false;
      this.playerVy = JUMP_VELOCITY;
      this.slideTimer = 0;
      templeAudio.playJump();
      this.triggerHaptic(16);
      this.emitBurst(this.playerX, 0.2, 0.2, 0x99d9be, 6, 0.5);
    }
  }

  public slide(): void {
    if (this.mode !== 'playing' || this.fallingInGap) return;
    if (!this.isGrounded) {
      this.playerVy = -32;
    }
    this.slideTimer = SLIDE_DURATION;
    templeAudio.playSlide();
    this.triggerHaptic(16);
  }

  private emitTrailParticle(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    scale: number,
    riseSpeed: number,
  ): void {
    const mat = new THREE.SpriteMaterial({
      map: this.textures.sparkSprite,
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(scale, scale, 1);
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 1.1,
      riseSpeed + Math.random() * 0.55,
      this.mode === 'playing' ? this.speed * 0.25 : 0.8,
    );
    this.scene.add(sprite);
    this.particles.push({ sprite, vel, life: 0, maxLife: 0.45 + Math.random() * 0.22 });
  }

  private activatePowerUp(type: PowerUpType): void {
    const cfg = CHARACTER_MAP[this.characterId];
    const meta = POWER_UP_META[type];
    const levelBonus = getPowerUpLevelBonusSec(this.powerUpLevels[type] ?? 1);
    let dur = meta.baseDuration + levelBonus;
    if (type === 'magnet') dur = Math.round(dur * cfg.magnetDurationBonus);
    if (type === 'shield') dur = dur + cfg.shieldDurationBonus;

    this.powerUpTimers[type] = { remaining: dur, duration: dur };
    templeAudio.playPowerUp();
    this.triggerHaptic(28);
    this.emitBurst(this.playerX, this.playerY + 1.15, 0, meta.hex, 18, 1.25);

    const tone = type === 'shield' ? 'emerald' : type === 'magnet' ? 'blue' : 'gold';
    const labelMap: Record<PowerUpType, string> = {
      magnet: `RELIC MAGNET ACTIVE (${dur}s)`,
      shield: `STONE SHIELD ACTIVE (${dur}s)`,
      dash: `TEMPLE DASH ACTIVE! (${dur}s)`,
      double: `2X MULTIPLIER ACTIVE (${dur}s)`,
    };
    this.showToast(labelMap[type], tone, 2.2);
  }

  public reviveFromAnkh(): void {
    if (this.mode !== 'revive_prompt') return;
    this.usedReviveThisRun = true;
    this.consumables.revive_ankh = Math.max(0, (this.consumables.revive_ankh ?? 0) - 1);
    this.callbacks.onConsumableUsed?.('revive_ankh');

    this.mode = 'playing';
    this.fallingInGap = false;
    this.pendingGapCrash = false;
    this.playerY = 0;
    this.playerVy = 0;
    this.isGrounded = true;
    this.wasGrounded = true;
    this.invulnTimer = 2.6;
    this.lastTimestamp = 0;

    // Clear nearby obstacles so the revival never double-hits
    for (const obs of this.obstaclePool) {
      if (obs.active && obs.z > -12 && obs.z < 5) {
        obs.active = false;
        obs.hit = false;
        obs.group.visible = false;
      }
    }

    this.rig.pivot.position.set(0, 0, 0);
    this.rig.pivot.rotation.set(0, 0, 0);
    this.emitBurst(this.playerX, 1.1, 0, 0x2cb8e6, 28, 1.6);
    templeAudio.playPowerUp();
    this.showToast('REVIVE ANKH ACTIVATED!', 'blue', 2.4);
    this.emitHud();
  }

  public declineRevive(): void {
    if (this.mode !== 'revive_prompt') return;
    this.finalizeGameOver(this.pendingGapCrash);
  }

  private finalizeGameOver(isGap: boolean): void {
    if (isGap) {
      this.fallingInGap = true;
      this.isGrounded = false;
      this.playerVy = -6;
    }

    this.mode = 'gameover';
    this.crashElapsed = 0;
    this.shakeIntensity = 0.85;
    templeAudio.playCrash();
    this.triggerHaptic(85);
    this.emitBurst(this.playerX, this.playerY + 1.0, 0, 0xff5449, 28, 1.45);

    const finalScore = Math.floor(this.score);
    const isNewBest = finalScore > this.highScoreRef;
    const summary: RunSummary = {
      score: finalScore,
      distance: Math.floor(this.distance),
      relics: this.relicsCollected,
      topSpeed: Number(this.topSpeedMult.toFixed(1)),
      highRiskRelics: this.highRiskRelics,
      isNewBest,
      previousBest: this.highScoreRef,
      characterId: this.characterId,
    };
    if (isNewBest) {
      this.highScoreRef = finalScore;
    }
    this.callbacks.onGameOver(summary);
  }

  private handleCrash(isGap = false, hitObstacle?: PooledObstacle): void {
    if (this.invulnTimer > 0) return;

    // Dash hovers across gaps and smashes straight through obstacles cleanly
    if (this.powerUpTimers.dash.remaining > 0) {
      if (!isGap) {
        this.score += 180;
        this.shakeIntensity = 0.28;
        this.emitBurst(this.playerX, this.playerY + 1.1, -0.5, 0xf5b82e, 18, 1.4);
        templeAudio.playShieldBreak();
        if (hitObstacle) {
          hitObstacle.active = false;
          hitObstacle.group.visible = false;
        }
      }
      return;
    }

    // Stone Shield absorbs 1 fatal hit & shatters the obstacle into particles!
    if (this.powerUpTimers.shield.remaining > 0) {
      this.powerUpTimers.shield.remaining = 0;
      this.invulnTimer = 1.25;
      this.shakeIntensity = 0.58;
      if (isGap) {
        this.isGrounded = false;
        this.playerVy = JUMP_VELOCITY * 0.92;
      } else if (hitObstacle) {
        this.emitBurst(
          LANE_CENTERS[hitObstacle.lane],
          hitObstacle.baseY + 1.1,
          hitObstacle.z,
          0x94a39c,
          20,
          1.4,
        );
        hitObstacle.active = false;
        hitObstacle.group.visible = false;
      }
      templeAudio.playShieldBreak();
      this.triggerHaptic(45);
      this.emitBurst(this.playerX, this.playerY + 1.15, 0, 0x10b981, 26, 1.55);
      this.showToast('SHIELD SHATTERED OBSTACLE!', 'emerald', 2.0);
      return;
    }

    // Revive Ankh consumable triggers dramatic 5-second prompt before Game Over
    if (!this.usedReviveThisRun && (this.consumables.revive_ankh ?? 0) > 0) {
      this.mode = 'revive_prompt';
      this.pendingGapCrash = isGap;
      this.shakeIntensity = 0.55;
      templeAudio.playCrash();
      this.triggerHaptic(55);
      this.emitBurst(this.playerX, this.playerY + 1.0, 0, 0x2cb8e6, 20, 1.3);
      this.callbacks.onRevivePrompt?.();
      return;
    }

    this.finalizeGameOver(isGap);
  }

  private emitHud(): void {
    const activePowerUps: ActivePowerUpState[] = (['magnet', 'shield', 'dash', 'double'] as PowerUpType[])
      .filter((t) => this.powerUpTimers[t].remaining > 0)
      .map((t) => ({
        type: t,
        remaining: this.powerUpTimers[t].remaining,
        duration: this.powerUpTimers[t].duration,
      }));

    this.callbacks.onHudUpdate({
      score: Math.floor(this.score),
      distance: Math.floor(this.distance),
      relics: this.relicsCollected,
      speedMultiplier: Number((this.speed / BASE_SPEED).toFixed(1)),
      highRiskActive: this.highRiskActive,
      highRiskRelics: this.highRiskRelics,
      activePowerUps,
      toast: this.toast ? { id: this.toast.id, text: this.toast.text, tone: this.toast.tone } : null,
    });
  }

  private updateWorld(dt: number): void {
    this.elapsed += dt;

    // Flickering warm amber brazier point lights (#FF8C2B)
    this.brazierLightL.intensity = 28 + Math.sin(this.elapsed * 14.5) * 6.5;
    this.brazierLightR.intensity = 28 + Math.cos(this.elapsed * 12.8) * 6.5;

    // Gently rising sunlit dust motes & torch embers
    const dustArr = this.ambientDustPositions;
    for (let i = 0; i < dustArr.length; i += 3) {
      dustArr[i + 1] += dt * 0.42;
      dustArr[i] += Math.sin(this.elapsed * 0.9 + i) * dt * 0.14;
      if (this.mode === 'playing') {
        dustArr[i + 2] += this.speed * dt * 0.35;
        if (dustArr[i + 2] > 12) dustArr[i + 2] = -52;
      }
      if (dustArr[i + 1] > 9.5) dustArr[i + 1] = 0.6;
    }
    this.ambientDust.geometry.attributes.position.needsUpdate = true;

    if (this.mode === 'menu') {
      const glide = BASE_SPEED * 0.24 * dt;
      for (const seg of this.segments) {
        seg.z += glide;
        if (seg.z > 24) {
          const minZ = this.segments.reduce((acc, s) => Math.min(acc, s.z), 0);
          seg.z = minZ - SEGMENT_LENGTH;
        }
        seg.group.position.z = seg.z;
        const flick = 1 + Math.sin(this.elapsed * 16 + seg.z) * 0.14;
        seg.leftFlame.scale.set(1.35 * flick, 1.65 * flick, 1);
        seg.rightFlame.scale.set(1.35 * flick, 1.65 * flick, 1);
      }

      // Live rotating 3D hero showcase standing on the carved glowing stone podium!
      this.podium.group.visible = true;
      this.podium.ring.scale.setScalar(1 + Math.sin(this.elapsed * 2.8) * 0.03);
      this.showcaseLight.intensity = 4.4 + Math.sin(this.elapsed * 2.5) * 0.5;

      this.showcaseAngle += dt * 0.55;
      this.rig.root.visible = true;
      this.rig.root.position.set(0, 0.46, 0);
      // Character faces -Z by default; add PI to face the menu camera + gentle showcase turntable spin
      this.rig.root.rotation.set(0, Math.PI + Math.sin(this.showcaseAngle * 0.72) * 0.65, 0);

      applyCharacterAnimation(
        this.rig,
        {
          mode: 'menu',
          elapsed: this.elapsed,
          runCycle: 0,
          speedMult: 1,
          lateralVelocity: 0,
          verticalVelocity: 0,
          landingCompression: 0,
          crashElapsed: 0,
          fallingInGap: false,
          dashActive: false,
          shieldActive: false,
          magnetActive: false,
          doubleActive: false,
          invulnVisible: true,
        },
        dt,
      );

      // Subtle ambient podium preview of equipped/previewed running trail while store is open
      if (this.storeOpen && this.activeLoadout.trailId !== 'dust') {
        const trail = TRAIL_MAP[this.activeLoadout.trailId];
        this.trailAccum += dt;
        if (this.trailAccum >= Math.max(0.11, trail.emitInterval * 1.4)) {
          this.trailAccum = 0;
          this.emitTrailParticle(
            (Math.random() - 0.5) * 0.55,
            0.55 + Math.random() * 0.25,
            -0.25 + (Math.random() - 0.5) * 0.35,
            Math.random() < 0.5 ? trail.particleHex : trail.secondaryHex,
            trail.scale * 0.9,
            trail.riseSpeed * 0.85,
          );
        }
      }

      this.updateParticles(dt);

      const aspect = this.camera.aspect || 1.6;
      const portraitPullback = aspect < 0.9 ? (0.9 - aspect) * 5.2 : 0;
      const isMobilePortrait = aspect < 1.0;
      const storeCamY = this.storeOpen && isMobilePortrait ? 1.52 : 1.88;
      const storeCamZ = this.storeOpen
        ? isMobilePortrait
          ? 7.8 + portraitPullback
          : 6.85
        : 7.1 + portraitPullback;
      const storeLookX = this.storeOpen && !isMobilePortrait ? 1.25 : 0;
      const storeLookY = this.storeOpen && isMobilePortrait ? -0.35 : 0.88;

      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 46, 8, dt);
      this.camera.updateProjectionMatrix();
      this.camera.position.set(
        Math.sin(this.elapsed * 0.35) * 0.28 + (this.storeOpen && !isMobilePortrait ? 0.55 : 0),
        storeCamY + Math.cos(this.elapsed * 0.4) * 0.06,
        storeCamZ,
      );
      this.camera.lookAt(storeLookX, storeLookY, -1.6);
      this.playerShadow.visible = false;
      this.speedLines.visible = false;
      return;
    }

    this.podium.group.visible = false;
    this.showcaseLight.intensity = 0;
    this.rig.root.visible = true;
    this.rig.root.rotation.y = THREE.MathUtils.damp(this.rig.root.rotation.y, 0, 14, dt);
    this.playerShadow.visible = !this.fallingInGap;

    if (this.mode === 'paused' || this.mode === 'revive_prompt') {
      this.updateParticles(dt);
      return;
    }

    if (this.mode === 'gameover') {
      this.crashElapsed += dt;
      if (this.fallingInGap && this.playerY > -10) {
        this.playerVy += GRAVITY * dt;
        this.playerY += this.playerVy * dt;
        this.rig.root.position.y = this.playerY;
      }
      applyCharacterAnimation(
        this.rig,
        {
          mode: 'crash',
          elapsed: this.elapsed,
          runCycle: this.runCycle,
          speedMult: this.speed / BASE_SPEED,
          lateralVelocity: 0,
          verticalVelocity: this.playerVy,
          landingCompression: 0,
          crashElapsed: this.crashElapsed,
          fallingInGap: this.fallingInGap,
          dashActive: false,
          shieldActive: false,
          magnetActive: false,
          doubleActive: false,
          invulnVisible: true,
        },
        dt,
      );
      this.updateParticles(dt);
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 8, dt);
      this.camera.position.x = THREE.MathUtils.damp(
        this.camera.position.x,
        this.playerX * 0.55 + (Math.random() - 0.5) * this.shakeIntensity,
        6,
        dt,
      );
      this.camera.lookAt(this.playerX * 0.4, Math.max(0.4, this.playerY + 0.9), -2.5);
      return;
    }

    // Discrete 7-step speed tiers (every 12s, Step 7 at 75s+); timer stays frozen when paused
    this.runElapsed += dt;
    const dashActive = this.powerUpTimers.dash.remaining > 0;
    const doubleActive = this.powerUpTimers.double.remaining > 0;
    const magnetActive = this.powerUpTimers.magnet.remaining > 0;
    const shieldActive = this.powerUpTimers.shield.remaining > 0;

    const tier = computeSpeedStep(this.runElapsed);
    if (tier.step > this.currentSpeedStep) {
      this.stepFromSpeed = this.baseSpeedCurrent;
      this.stepTransitionElapsed = 0;
      this.currentSpeedStep = tier.step;
      templeAudio.playSpeedUp();
      this.showToast(`SPEED UP! ${tier.hudMult.toFixed(1)}x`, 'gold', 1.4);
    }

    this.stepTransitionElapsed = Math.min(SPEED_STEP_TRANSITION_SEC, this.stepTransitionElapsed + dt);
    this.baseSpeedCurrent = interpolateSpeedStep(
      this.stepFromSpeed,
      tier.targetSpeed,
      this.stepTransitionElapsed,
    );

    // Temple Dash multiplies current speed by 1.45x
    this.dashMultCurrent = THREE.MathUtils.damp(
      this.dashMultCurrent,
      dashActive ? DASH_SPEED_MULT : 1.0,
      7.5,
      dt,
    );
    this.speed = this.baseSpeedCurrent * this.dashMultCurrent;
    const speedMult = this.speed / BASE_SPEED;
    if (speedMult > this.topSpeedMult) this.topSpeedMult = speedMult;

    const dz = this.speed * dt;
    this.lastObstacleWorldZ += dz;
    this.distance += dz * 0.55;
    const scoreMult =
      (doubleActive ? 2 : 1) * (this.highRiskActive ? 3 : 1) * CHARACTER_MAP[this.characterId].speedBonus;
    this.score += dz * 3.1 * scoreMult;

    // Timers
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    (['magnet', 'shield', 'dash', 'double'] as PowerUpType[]).forEach((t) => {
      if (this.powerUpTimers[t].remaining > 0) {
        this.powerUpTimers[t].remaining = Math.max(0, this.powerUpTimers[t].remaining - dt);
      }
    });
    if (this.toast) {
      this.toast.ttl -= dt;
      if (this.toast.ttl <= 0) this.toast = null;
    }

    // Snappy lane switching (~0.14s settle) with character banking/tilt
    const targetX = LANE_CENTERS[this.playerLane];
    const prevX = this.playerX;
    this.playerX = THREE.MathUtils.damp(this.playerX, targetX, LANE_SWITCH_DAMP, dt);
    const vx = (this.playerX - prevX) / Math.max(dt, 0.001);

    // Determine ground height directly beneath the player (elevated Risk Bridge vs lower Safe Path)
    let groundY = 0;
    let onElevatedRiskLane = false;
    for (const seg of this.segments) {
      if (seg.z >= -SEGMENT_LENGTH * 0.5 && seg.z <= SEGMENT_LENGTH * 0.5 && seg.isHighRisk) {
        const localZ = -seg.z; // player sits at world z = 0
        const onLane = Math.abs(this.playerX - LANE_CENTERS[seg.riskLane]) < 1.18;
        if (onLane) {
          if (seg.hasRamp && localZ > RISK_RAMP_END_Z) {
            const t = THREE.MathUtils.clamp(
              (RISK_RAMP_START_Z - localZ) / (RISK_RAMP_START_Z - RISK_RAMP_END_Z),
              0,
              1,
            );
            groundY = t * RISK_ELEVATION;
            onElevatedRiskLane = t > 0.35;
          } else if (this.playerY >= RISK_ELEVATION - 0.65) {
            // Only stay/land on the elevated bridge if player climbed the ramp or jumped up to ledge height
            groundY = RISK_ELEVATION;
            onElevatedRiskLane = true;
          }
        }
        break;
      }
    }

    // Jump, gravity, and smooth ledge landing/drop-off
    if (!this.isGrounded || this.playerY > groundY + 0.06) {
      this.isGrounded = false;
      this.playerVy += GRAVITY * dt;
      this.playerY += this.playerVy * dt;
      if (this.playerY <= groundY && this.playerVy <= 0) {
        this.playerY = groundY;
        this.playerVy = 0;
        this.isGrounded = true;
      }
    } else {
      this.playerY = THREE.MathUtils.damp(this.playerY, groundY, 22, dt);
      this.playerVy = 0;
      this.isGrounded = true;
    }

    // Slide timer
    if (this.slideTimer > 0) {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
    }
    const isSliding = this.slideTimer > 0 && this.isGrounded;

    // Landing compression trigger + dust puff!
    if (!this.wasGrounded && this.isGrounded) {
      this.landingCompression = 0.88;
      this.emitBurst(this.playerX, this.playerY + 0.1, 0.1, 0xa89f86, 8, 0.65);
    }
    this.wasGrounded = this.isGrounded;
    this.landingCompression = THREE.MathUtils.damp(this.landingCompression, 0, 11, dt);

    // Slide dust particles
    if (isSliding) {
      this.dustAccum += dt;
      if (this.dustAccum >= 0.055) {
        this.dustAccum = 0;
        this.emitBurst(this.playerX, this.playerY + 0.14, 0.35, 0xb8aa8a, 3, 0.48);
      }
    } else {
      this.dustAccum = 0;
    }

    // Selected Relic Store running trail particles
    if (this.isGrounded) {
      const trail = TRAIL_MAP[this.activeLoadout.trailId];
      this.trailAccum += dt;
      if (this.trailAccum >= trail.emitInterval) {
        this.trailAccum = 0;
        const spreadX = (Math.random() - 0.5) * 0.55;
        this.emitTrailParticle(
          this.playerX + spreadX,
          this.playerY + 0.16,
          0.35,
          Math.random() < 0.55 ? trail.particleHex : trail.secondaryHex,
          trail.scale,
          trail.riseSpeed,
        );
      }
    }

    // Dynamic articulated character kinematics (run / jump / slide / bank / cloth physics)
    this.runCycle += dt * (6.8 + speedMult * 3.8);
    this.rig.root.position.set(this.playerX, this.playerY, 0);

    const animMode = isSliding ? 'slide' : !this.isGrounded ? 'jump' : 'run';
    applyCharacterAnimation(
      this.rig,
      {
        mode: animMode,
        elapsed: this.elapsed,
        runCycle: this.runCycle,
        speedMult,
        lateralVelocity: vx,
        verticalVelocity: this.playerVy,
        landingCompression: this.landingCompression,
        crashElapsed: 0,
        fallingInGap: false,
        dashActive,
        shieldActive,
        magnetActive,
        doubleActive,
        invulnVisible: this.invulnTimer <= 0 || Math.floor(this.invulnTimer * 18) % 2 === 0,
      },
      dt,
    );

    // Ground contact shadow tracks groundY directly below explorer (either bridge or safe floor)
    this.playerShadow.position.set(this.playerX, groundY + 0.03, 0);
    const heightAboveGround = Math.max(0, this.playerY - groundY);
    const shadowScale = Math.max(0.42, 1 - heightAboveGround * 0.16);
    this.playerShadow.scale.set(shadowScale, shadowScale, 1);
    (this.playerShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.18, 0.65 - heightAboveGround * 0.12);

    // Speed-line / wind particles activate from Step 3 onward and intensify up to Step 7
    const showLines = dashActive || this.currentSpeedStep >= 3;
    this.speedLines.visible = showLines;
    if (showLines) {
      const mat = this.speedLines.material as THREE.MeshBasicMaterial;
      const stepIntensity = Math.max(0, (this.currentSpeedStep - 2) / 5); // 0.2 at Step 3 -> 1.0 at Step 7
      mat.opacity = dashActive ? 0.62 : 0.16 + stepIntensity * 0.42;
      const streakMult = dashActive ? 2.4 : 1.45 + stepIntensity * 1.1;
      for (let i = 0; i < this.speedLineData.length; i++) {
        const d = this.speedLineData[i];
        d.z += dz * d.speed * streakMult;
        if (d.z > 14) d.z = -68 - Math.random() * 14;
        this._dummy.position.set(d.x, d.y, d.z);
        this._dummy.updateMatrix();
        this.speedLines.setMatrixAt(i, this._dummy.matrix);
      }
      this.speedLines.instanceMatrix.needsUpdate = true;
    }

    // Recycle track segments seamlessly with Risk-vs-Reward sections every 4–6 chunks
    for (const seg of this.segments) {
      seg.z += dz;
      if (seg.z > 24) {
        const minZ = this.segments.reduce((acc, s) => Math.min(acc, s.z), 0);
        seg.z = minZ - SEGMENT_LENGTH;
        this.segmentCounter += 1;

        if (this.highRiskRemainingSegments > 0) {
          // Second chunk of elevated Risk Path (ends with guaranteed Superpower Orb!)
          this.highRiskRemainingSegments -= 1;
          this.applySegmentTheme(seg, true, this.currentRiskLane, false);
          this.spawnSegmentContent(seg.z, true, true, this.currentRiskLane, false, this.highRiskRemainingSegments === 0);
        } else {
          this.chunksSinceLastRisk += 1;
          if (this.chunksSinceLastRisk >= this.nextRiskInterval) {
            this.chunksSinceLastRisk = 0;
            this.nextRiskInterval = 4 + Math.floor(Math.random() * 3); // 4–6 chunks
            this.currentRiskLane = Math.floor(Math.random() * 3);
            this.highRiskRemainingSegments = 1; // 2 consecutive chunks total
            this.applySegmentTheme(seg, true, this.currentRiskLane, true);
            this.spawnSegmentContent(seg.z, true, true, this.currentRiskLane, true, false);
          } else {
            this.applySegmentTheme(seg, false, 1, false);
            this.spawnSegmentContent(seg.z, false, true);
          }
        }
      }
      seg.group.position.z = seg.z;
      const flick = 1 + Math.sin(this.elapsed * 16 + seg.z) * 0.14;
      seg.leftFlame.scale.set(1.35 * flick, 1.65 * flick, 1);
      seg.rightFlame.scale.set(1.35 * flick, 1.65 * flick, 1);
      if (seg.isHighRisk) {
        const lPulse = 0.85 + Math.sin(this.elapsed * 8 + seg.z) * 0.25;
        for (const glow of seg.riskLanternGlows) {
          glow.scale.setScalar(lPulse);
        }
      }
    }

    // Trigger non-blocking toast as a Risk Path comes into view (~32 units ahead)
    let approachingRisk = false;
    for (const seg of this.segments) {
      if (seg.isHighRisk && seg.hasRamp && seg.z > -38 && seg.z < 12) {
        approachingRisk = true;
        break;
      }
    }
    if (approachingRisk && !this.announcedRiskToast) {
      this.announcedRiskToast = true;
      templeAudio.playHighRiskEnter();
      this.showToast('HIGH RISK PATH — 3X REWARDS', 'gold', 3.2);
    } else if (!approachingRisk && !onElevatedRiskLane) {
      this.announcedRiskToast = false;
    }

    this.highRiskActive = onElevatedRiskLane;

    // Move & collide pooled obstacles (respects vertical elevation!)
    for (const obs of this.obstaclePool) {
      if (!obs.active) continue;
      obs.z += dz;
      obs.group.position.z = obs.z;

      const zHitWindow = obs.kind === 'temple_gap' ? 1.75 : 0.74;
      if (!obs.hit && Math.abs(obs.z) < zHitWindow) {
        const dx = Math.abs(this.playerX - LANE_CENTERS[obs.lane]);
        const relY = this.playerY - obs.baseY;
        const onSameDeck = relY >= -0.35 && relY < 2.2;
        if (dx < 0.92 && onSameDeck) {
          let collided = false;
          if (obs.kind === 'low_log' || obs.kind === 'low_stone') {
            collided = relY < 0.88;
          } else if (obs.kind === 'vine_arch') {
            collided = !isSliding && relY + 1.85 > 1.56;
          } else if (obs.kind === 'temple_gap') {
            collided = relY < 0.22;
          } else {
            collided = true;
          }

          if (collided) {
            obs.hit = true;
            this.handleCrash(obs.kind === 'temple_gap', obs);
          }
        }
      }

      if (obs.z > 18) {
        obs.active = false;
        obs.group.visible = false;
      }
    }

    // Move & collect pooled relics with electric-blue Magnet pull trails!
    const magnetRadius = (magnetActive ? 15.5 : 0) * CHARACTER_MAP[this.characterId].magnetRadiusBonus;
    for (const relic of this.relicPool) {
      if (!relic.active) continue;
      relic.z += dz;
      relic.group.rotation.y += dt * 3.8;

      if (magnetActive) {
        const distSq = (relic.x - this.playerX) ** 2 + relic.z * relic.z;
        if (distSq < magnetRadius * magnetRadius && relic.z < 3 && relic.z > -20) {
          relic.magnetized = true;
        }
      }

      if (relic.magnetized) {
        relic.x = THREE.MathUtils.damp(relic.x, this.playerX, 15, dt);
        relic.y = THREE.MathUtils.damp(relic.y, this.playerY + 1.15, 15, dt);
        relic.z = THREE.MathUtils.damp(relic.z, 0, 13, dt);
        relic.trailAccum += dt;
        if (relic.trailAccum >= 0.045) {
          relic.trailAccum = 0;
          this.emitBurst(relic.x, relic.y, relic.z, 0x2cb8e6, 1, 0.28);
        }
      } else {
        relic.y = relic.baseY + Math.sin(this.elapsed * 4.5 + relic.phase) * 0.14;
      }

      relic.group.position.set(relic.x, relic.y, relic.z);

      _tmpVec.set(relic.x - this.playerX, relic.y - (this.playerY + 1.05), relic.z);
      if (_tmpVec.lengthSq() < 1.65) {
        const mult = (doubleActive ? 2 : 1) * (relic.isHighRisk ? 3 : 1);
        this.relicsCollected += mult;
        if (relic.isHighRisk) this.highRiskRelics += mult;
        this.score += 50 * mult;
        templeAudio.playRelic(relic.isHighRisk);
        this.emitBurst(relic.x, relic.y, relic.z, relic.isHighRisk ? 0xffdf7a : 0xf5b82e, 7, 0.72);
        relic.active = false;
        relic.group.visible = false;
        continue;
      }

      if (relic.z > 14) {
        relic.active = false;
        relic.group.visible = false;
      }
    }

    // Power-ups (supports elevated Risk Path orbs!)
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const pu = this.powerUps[i];
      pu.z += dz;
      const py = pu.baseY + Math.sin(this.elapsed * 4 + pu.phase) * 0.18;
      pu.group.position.set(LANE_CENTERS[pu.lane], py, pu.z);
      pu.group.rotation.y += dt * 2.5;

      const vertDiff = Math.abs(py - (this.playerY + 1.1));
      if (!pu.collected && Math.abs(pu.z) < 1.15 && Math.abs(LANE_CENTERS[pu.lane] - this.playerX) < 1.3 && vertDiff < 1.65) {
        pu.collected = true;
        this.activatePowerUp(pu.type);
        this.scene.remove(pu.group);
        this.powerUps.splice(i, 1);
        continue;
      }

      if (pu.z > 14) {
        this.scene.remove(pu.group);
        this.powerUps.splice(i, 1);
      }
    }

    this.updateParticles(dt);

    // Dynamic chase camera widening FOV per step (60 at Step 1 -> 72 at Step 7)
    this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 9, dt);
    const desiredFov = computeTargetFov(this.currentSpeedStep, dashActive);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredFov, 5.5, dt);
    this.camera.updateProjectionMatrix();

    const headBobY = this.isGrounded && !isSliding ? Math.abs(Math.sin(this.runCycle)) * 0.08 : 0;
    const headSwayX = this.isGrounded && !isSliding ? Math.cos(this.runCycle * 0.5) * 0.04 : 0;
    const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.playerX * 0.62 + headSwayX, 8, dt) + shakeX;
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, 4.95 + this.playerY * 0.32 + headBobY, 7, dt) + shakeY;
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, dashActive ? 10.6 : 9.1, 5, dt);
    this.camera.lookAt(this.playerX * 0.38, 1.8 + this.playerY * 0.25, -14);

    // Emit HUD snapshot (~20 Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.sprite);
        (p.sprite.material as THREE.SpriteMaterial).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= 14 * dt;
      p.sprite.position.addScaledVector(p.vel, dt);
      const t = 1 - p.life / p.maxLife;
      (p.sprite.material as THREE.SpriteMaterial).opacity = t;
    }
  }

  private tick = (timestamp?: number): void => {
    if (this.isDisposed) return;
    const now = typeof timestamp === 'number' ? timestamp : performance.now();
    const rawDt = this.lastTimestamp > 0 ? (now - this.lastTimestamp) / 1000 : 1 / 60;
    this.lastTimestamp = now;
    const dt = clampFrameDelta(rawDt);

    if (dt > 0) {
      this.updateWorld(dt);
    }
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextFrame(): void {
    if (this.isDisposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private cancelScheduledFrame(): void {
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
      this.frameId = 0;
    }
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    const aspect = width / height;
    this.camera.aspect = aspect;
    if (this.mode === 'menu') {
      const portraitPullback = aspect < 0.9 ? (0.9 - aspect) * 5.2 : 0;
      const isMobilePortrait = aspect < 1.0;
      const storeCamY = this.storeOpen && isMobilePortrait ? 1.52 : 1.88;
      const storeCamZ = this.storeOpen
        ? isMobilePortrait
          ? 7.8 + portraitPullback
          : 6.85
        : 7.1 + portraitPullback;
      const storeLookX = this.storeOpen && !isMobilePortrait ? 1.25 : 0;
      const storeLookY = this.storeOpen && isMobilePortrait ? -0.35 : 0.88;
      this.camera.position.set(
        this.storeOpen && !isMobilePortrait ? 0.55 : 0,
        storeCamY,
        storeCamZ,
      );
      this.camera.lookAt(storeLookX, storeLookY, -1.6);
    }
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (!this.isDisposed) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  public dispose(): void {
    this.isDisposed = true;
    this.cancelScheduledFrame();
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.contextRestoredHandler);

    this.resetPools();
    this.rig.dispose();
    this.podium.dispose();
    this.textures.dispose();
    this.envRenderTarget.dispose();
    this.geoCoin.dispose();
    this.geoCoinRing.dispose();
    this.geoPalmFrond.dispose();
    this.geoFernBlade.dispose();
    this.geoVineArc.dispose();
    this.geoRootCurve.dispose();
    this.geoGodRay.dispose();
    this.ambientDust.geometry.dispose();
    (this.ambientDust.material as THREE.Material).dispose();

    const mats = [
      this.matFloorNormal,
      this.matFloorHighRisk,
      this.matPillar,
      this.matCurb,
      this.matGround,
      this.matTrimNormal,
      this.matTrimHighRisk,
      this.matGoldRelic,
      this.matBronze,
      this.matLog,
      this.matMoss,
      this.matCanopyLight,
      this.matBark,
      this.matPalmFrond,
      this.matFern,
      this.matGodRay,
      this.matAbyss,
      this.matGlowEmerald,
      this.matGlowAmber,
      this.matGlowBlue,
      this.matGlowGold,
    ];
    mats.forEach((m) => m.dispose());

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
