import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BALL_RADIUS,
  BallFlightState,
  GOAL_DEPTH,
  GOAL_HALF_WIDTH,
  GOAL_HEIGHT,
  POST_RADIUS,
  computeInitialKickVectors,
  createInitialFlightState,
  simulateAimTrajectory,
  stepBallPhysics,
} from '../physics/ballPhysics';
import {
  CameraMode,
  CelebrationType,
  KEEPER_NAME,
  KickConfig,
  KickOutcome,
  ReplayAngle,
  ShotMode,
  ShotTelemetry,
} from '../types/game';
import { soundEngine } from '../audio/soundEngine';
import {
  GoalRig,
  PlayerRig,
  createFootballModel,
  createGoalStructure,
  createPlayerModel,
  createPlayerNameplate,
  createStadiumEnvironment,
  impulseGoalNet,
  interactBallWithNet,
  stepGoalNet,
} from './proceduralModels';
import { createContactShadowTexture, createPitchTextures } from './proceduralTextures';

interface ReplayFrame {
  t: number;
  ballPos: THREE.Vector3;
  ballQuat: THREE.Quaternion;
  strikerPos: THREE.Vector3;
  strikerRotY: number;
  strikerLegRot: number;
  strikerBodyTilt: number;
  keeperPos: THREE.Vector3;
  keeperRotZ: number;
  keeperArmRot: number;
  wallJumpYs: number[];
  wallBodyTilts: number[];
  snapped: boolean;
  netImpulse: boolean;
  exploded: boolean;
  onFire: boolean;
  impactVel: THREE.Vector3;
}

interface SnapRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
}

const MAX_TRAIL_POINTS = 140;

// Reusable module-scope math helpers (Zero GC in loop)
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _curLookAt = new THREE.Vector3(0, 1.2, 0);
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();
const _goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const _planeHit = new THREE.Vector3();
const _tmpVec = new THREE.Vector3();
const _dummy = new THREE.Object3D();

export interface StadiumCallbacks {
  onTelemetry: (telemetry: ShotTelemetry) => void;
  onOutcome: (telemetry: ShotTelemetry) => void;
  onAimChange?: (yawDeg: number, pitchDeg: number) => void;
  onReplayChange?: (active: boolean) => void;
  onContextLost?: (lost: boolean) => void;
}

export class StadiumScene {
  private container: HTMLElement;
  private callbacks: StadiumCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private frameId = 0;
  private destroyed = false;
  private clock = new THREE.Clock();

  // Models & rigs
  private ballGroup: THREE.Group;
  private ballMesh: THREE.Mesh;
  private spinRing: THREE.Mesh;
  private ballShadow: THREE.Mesh;
  private goalRig: GoalRig;
  private striker: PlayerRig;
  private strikerShadow: THREE.Mesh;
  private keeper: PlayerRig;
  private keeperShadow: THREE.Mesh;
  private keeperNameplate: THREE.Sprite;
  private wallPlayers: PlayerRig[] = [];
  private wallShadows: THREE.Mesh[] = [];
  private crowdMesh: THREE.InstancedMesh;
  private crowdBaseTransforms: Array<{
    pos: THREE.Vector3;
    rotY: number;
    scaleY: number;
    phase: number;
  }>;
  private flashMesh: THREE.InstancedMesh;
  private flashPositions: THREE.Vector3[];
  private flashAges: Float32Array;
  private confettiMesh: THREE.InstancedMesh;
  private confettiParticles: Array<{
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    rot: THREE.Euler;
    rotVel: THREE.Vector3;
  }> = [];
  private confettiTimer = 0;
  private fireworksMesh: THREE.InstancedMesh;
  private fireworkParticles: Array<{
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    rot: THREE.Euler;
    rotVel: THREE.Vector3;
  }> = [];
  private fireworksTimer = 0;
  private cornerFlags: THREE.Mesh[] = [];
  private ledTex: THREE.CanvasTexture;

  // Aiming visuals
  private aimLine: THREE.Line;
  private aimLineGeo: THREE.BufferGeometry;
  private aimBeadMesh: THREE.InstancedMesh;
  private aimReticle: THREE.Group;
  private aimGroundRing: THREE.Mesh;
  private aimGroundDropLine: THREE.Line;
  private aimGroundDropGeo: THREE.BufferGeometry;
  private knuckleConeGroup: THREE.Group;

  // Flight trail & snap rings
  private trailLine: THREE.Line;
  private trailGeo: THREE.BufferGeometry;
  private trailPositions: Float32Array;
  private trailMesh: THREE.InstancedMesh;
  private trailCount = 0;
  private snapRings: SnapRing[] = [];
  private ringGeo: THREE.TorusGeometry;
  private explosionMesh: THREE.InstancedMesh;
  private explosionParticles: Array<{
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    rot: THREE.Euler;
    rotVel: THREE.Vector3;
  }> = [];
  private explosionTimer = 0;
  private turfSprayMesh: THREE.InstancedMesh;
  private turfSprayParticles: Array<{
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    rot: THREE.Euler;
  }> = [];
  private turfSprayTimer = 0;
  private fireAuraMesh: THREE.Mesh;
  private fireParticlesMesh: THREE.InstancedMesh;
  private fireParticles: Array<{
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    age: number;
    maxAge: number;
    scale: number;
  }> = [];

  // Simulation state
  private config: KickConfig;
  private cameraMode: CameraMode = 'striker';
  private replayAngle: ReplayAngle = 'auto';
  private phase: 'ready' | 'runup' | 'flight' | 'settled' | 'replay' = 'ready';
  private runupTimer = 0;
  private runupDuration = 0.36;
  private strikerStartPos = new THREE.Vector3();
  private strikerImpactPos = new THREE.Vector3();
  private flightState: BallFlightState;
  private outcome: KickOutcome = 'ready';
  private outcomeTimer = 0;
  private crowdCelebrateTimer = 0;
  private celebrationTimer = 0;
  private celebrationMode: CelebrationType | 'none' = 'none';
  private celebrationStartPos = new THREE.Vector3();
  private celebrationDir = new THREE.Vector3();
  private readonly celebrationDuration = 4.2;
  private willExplode = false;
  private explodeAtTime = 0;
  private hasExploded = false;
  private willCatchFire = false;
  private isOnFire = false;

  // Keeper & vulnerable wall animation state
  private keeperTargetX = 0;
  private keeperTargetY = 0;
  private keeperDiveDir = 0;
  private keeperReactionTimer = 0;
  private keeperDiving = false;
  private keeperDiveProgress = 0;
  private wallJumpYs: number[] = [0, 0, 0, 0, 0, 0];
  private wallJumpVels: number[] = [0, 0, 0, 0, 0, 0];
  private wallJumped: boolean[] = [false, false, false, false, false, false];
  private wallJumpDelays: number[] = [0.14, 0.16, 0.19, 0.15, 0.17, 0.14];
  private wallJumpPowers: number[] = [4.1, 3.85, 2.15, 4.2, 3.9, 4.0];
  private wallFlinchTilts: number[] = [0, 0, 0, 0, 0, 0];
  private wallStaggerZ: number[] = [0, 0, 0, 0, 0, 0];
  private wallVulnerableIdx = 2;

  // Replay buffer
  private replayFrames: ReplayFrame[] = [];
  private replayIndex = 0;
  private replaySpeed = 0.32;
  private replayTimer = 0;

  // Pointer aiming on canvas
  private isDraggingAim = false;

  constructor(
    container: HTMLElement,
    initialConfig: KickConfig,
    callbacks: StadiumCallbacks
  ) {
    this.container = container;
    this.config = { ...initialConfig, spot: { ...initialConfig.spot } };
    this.callbacks = callbacks;

    // Detect software WebGL
    this.isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x7cc6f8);
    this.scene.fog = new THREE.FogExp2(0xa8dcfb, 0.0042);

    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.15, 220);

    // Studio environment reflection
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04
    ).texture;
    pmremGenerator.dispose();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Lighting rig (warm stadium floodlight key + cool hemisphere + crisp rim)
    this.setupLighting();

    // Pitch plane (width 76m, length 72m covering z=-12 to z=+60)
    const {
      map: pitchMap,
      normalMap: pitchNormal,
      roughnessMap: pitchRough,
    } = createPitchTextures(maxAniso);
    const pitchGeo = new THREE.PlaneGeometry(76, 72);
    const pitchMat = new THREE.MeshStandardMaterial({
      map: pitchMap,
      normalMap: pitchNormal,
      normalScale: new THREE.Vector2(0.36, 0.36),
      roughnessMap: pitchRough,
      roughness: 0.86,
      metalness: 0.02,
    });
    const pitch = new THREE.Mesh(pitchGeo, pitchMat);
    pitch.rotation.x = -Math.PI / 2;
    pitch.position.set(0, 0, 24);
    pitch.receiveShadow = true;
    this.scene.add(pitch);

    // Stadium environment
    const stadium = createStadiumEnvironment(maxAniso);
    this.crowdMesh = stadium.crowdMesh;
    this.crowdBaseTransforms = stadium.crowdBaseTransforms;
    this.flashMesh = stadium.flashMesh;
    this.flashPositions = stadium.flashPositions;
    this.flashAges = new Float32Array(this.flashPositions.length);
    this.confettiMesh = stadium.confettiMesh;
    this.fireworksMesh = stadium.fireworksMesh;
    this.cornerFlags = stadium.cornerFlags;
    this.ledTex = stadium.ledTex;
    this.scene.add(stadium.group);

    // Goal & Net
    this.goalRig = createGoalStructure();
    this.scene.add(this.goalRig.root);

    // Contact shadow texture
    const shadowTex = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });

    // Football
    const ballParts = createFootballModel(maxAniso);
    this.ballGroup = ballParts.group;
    this.ballMesh = ballParts.ballMesh;
    this.spinRing = ballParts.spinRing;
    this.scene.add(this.ballGroup);

    this.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.45), shadowMat.clone());
    this.ballShadow.rotation.x = -Math.PI / 2;
    this.ballShadow.position.y = 0.015;
    this.scene.add(this.ballShadow);

    // Striker (Kicker)
    this.striker = createPlayerModel({
      jerseyColor: this.config.kicker.jerseyColor,
      shortsColor: this.config.kicker.shortsColor,
      skinColor: this.config.kicker.skinColor,
      hairColor: this.config.kicker.hairColor,
      isKeeper: false,
      scale: 1.0,
    });
    this.scene.add(this.striker.root);
    this.strikerShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.92), shadowMat.clone());
    this.strikerShadow.rotation.x = -Math.PI / 2;
    this.strikerShadow.position.y = 0.015;
    this.scene.add(this.strikerShadow);

    // Goalkeeper + floating nameplate
    this.keeper = createPlayerModel({
      jerseyColor: 0xf59e0b,
      shortsColor: 0x111827,
      skinColor: 0xd9a077,
      isKeeper: true,
      scale: 1.03,
    });
    this.scene.add(this.keeper.root);
    this.keeperNameplate = createPlayerNameplate(`GK · ${KEEPER_NAME}`, '#f59e0b');
    this.keeperNameplate.position.set(0, 2.25, 0);
    this.keeper.root.add(this.keeperNameplate);

    this.keeperShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), shadowMat.clone());
    this.keeperShadow.rotation.x = -Math.PI / 2;
    this.keeperShadow.position.y = 0.015;
    this.scene.add(this.keeperShadow);

    // Wall players (pool of 6, shown based on spot.wallCount from 0 to 6)
    const skinTones = [0xe0ac88, 0x8d5524, 0xc68642, 0xf1c27d, 0x9c6238, 0xd49b72];
    for (let i = 0; i < 6; i++) {
      const defender = createPlayerModel({
        jerseyColor: 0xdc2626,
        shortsColor: 0xf8fafc,
        skinColor: skinTones[i % skinTones.length],
        isKeeper: false,
        scale: 0.98 + (i % 2) * 0.03,
      });
      this.wallPlayers.push(defender);
      this.scene.add(defender.root);

      const ws = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.85), shadowMat.clone());
      ws.rotation.x = -Math.PI / 2;
      ws.position.y = 0.015;
      this.wallShadows.push(ws);
      this.scene.add(ws);
    }

    // High-visibility aim trajectory line, glowing 3D aim beads & bold target reticle
    this.aimLineGeo = new THREE.BufferGeometry();
    const aimMat = new THREE.LineBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.95,
    });
    this.aimLine = new THREE.Line(this.aimLineGeo, aimMat);
    this.scene.add(this.aimLine);

    const aimBeadGeo = new THREE.SphereGeometry(0.068, 10, 10);
    const aimBeadMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.aimBeadMesh = new THREE.InstancedMesh(aimBeadGeo, aimBeadMat, 64);
    this.aimBeadMesh.count = 0;
    this.aimBeadMesh.frustumCulled = false;
    this.scene.add(this.aimBeadMesh);

    this.aimReticle = new THREE.Group();
    const outerReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.50, 36),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      })
    );
    const midReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.22, 24),
      new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    const innerDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.08, 16),
      new THREE.MeshBasicMaterial({
        color: 0xf8fafc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
      })
    );
    this.aimReticle.add(outerReticle, midReticle, innerDot);

    // 4 crisp crosshair ticks around reticle
    const tickMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const tickGeo = new THREE.PlaneGeometry(0.045, 0.18);
    const tickOffsets: Array<[number, number, number]> = [
      [0, 0.56, 0],
      [0, -0.56, 0],
      [0.56, 0, Math.PI / 2],
      [-0.56, 0, Math.PI / 2],
    ];
    tickOffsets.forEach(([tx, ty, rz]) => {
      const tick = new THREE.Mesh(tickGeo, tickMat);
      tick.position.set(tx, ty, 0.01);
      tick.rotation.z = rz;
      this.aimReticle.add(tick);
    });
    this.scene.add(this.aimReticle);

    // Ground projection ring + drop stem beneath aim reticle for depth clarity
    this.aimGroundRing = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.40, 28),
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      })
    );
    this.aimGroundRing.rotation.x = -Math.PI / 2;
    this.aimGroundRing.position.y = 0.025;
    this.scene.add(this.aimGroundRing);

    this.aimGroundDropGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.025, 0),
      new THREE.Vector3(0, 1, 0),
    ]);
    this.aimGroundDropLine = new THREE.Line(
      this.aimGroundDropGeo,
      new THREE.LineBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0.45,
      })
    );
    this.scene.add(this.aimGroundDropLine);

    // Knuckleball uncertainty cone rings
    this.knuckleConeGroup = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const coneRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.5, 0.018, 8, 32),
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.32 - i * 0.05,
          depthWrite: false,
        })
      );
      this.knuckleConeGroup.add(coneRing);
    }
    this.scene.add(this.knuckleConeGroup);

    // Flight trail
    this.trailPositions = new Float32Array(MAX_TRAIL_POINTS * 3);
    this.trailGeo = new THREE.BufferGeometry();
    this.trailGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.trailPositions, 3)
    );
    this.trailGeo.setDrawRange(0, 0);
    const trailMat = new THREE.LineBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.9,
    });
    this.trailLine = new THREE.Line(this.trailGeo, trailMat);
    this.trailLine.frustumCulled = false;
    this.scene.add(this.trailLine);

    const beadGeo = new THREE.SphereGeometry(0.052, 8, 8);
    const beadMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.trailMesh = new THREE.InstancedMesh(beadGeo, beadMat, MAX_TRAIL_POINTS);
    this.trailMesh.count = 0;
    this.trailMesh.frustumCulled = false;
    this.scene.add(this.trailMesh);

    this.ringGeo = new THREE.TorusGeometry(0.28, 0.022, 8, 28);

    // Ball explosion Jabulani shard burst
    const shardGeo = new THREE.TetrahedronGeometry(0.085, 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.12,
    });
    const shardCount = 56;
    this.explosionMesh = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    this.explosionMesh.count = 0;
    this.explosionMesh.frustumCulled = false;
    const shardPalette = [
      new THREE.Color(0xf8fafc),
      new THREE.Color(0xdc2626),
      new THREE.Color(0xf59e0b),
      new THREE.Color(0x0f172a),
      new THREE.Color(0x2563eb),
      new THREE.Color(0xf97316),
    ];
    for (let i = 0; i < shardCount; i++) {
      this.explosionMesh.setColorAt(i, shardPalette[i % shardPalette.length]);
    }
    if (this.explosionMesh.instanceColor) {
      this.explosionMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.explosionMesh);

    // Turf divot & grass spray particles (boot impact & knee-slide celebration)
    const turfGeo = new THREE.BoxGeometry(0.06, 0.03, 0.09);
    const turfMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
    });
    const turfCount = 48;
    this.turfSprayMesh = new THREE.InstancedMesh(turfGeo, turfMat, turfCount);
    this.turfSprayMesh.count = 0;
    this.turfSprayMesh.frustumCulled = false;
    const turfPalette = [
      new THREE.Color(0x22c55e),
      new THREE.Color(0x15803d),
      new THREE.Color(0x4ade80),
      new THREE.Color(0xe2e8f0),
    ];
    for (let i = 0; i < turfCount; i++) {
      this.turfSprayMesh.setColorAt(i, turfPalette[i % turfPalette.length]);
    }
    if (this.turfSprayMesh.instanceColor) {
      this.turfSprayMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.turfSprayMesh);

    // Fireball glowing plasma aura + trailing ember flame particles (45% on Power shots)
    const fireAuraGeo = new THREE.SphereGeometry(BALL_RADIUS * 1.42, 18, 18);
    const fireAuraMat = new THREE.MeshBasicMaterial({
      color: 0xff6b00,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.fireAuraMesh = new THREE.Mesh(fireAuraGeo, fireAuraMat);
    this.fireAuraMesh.visible = false;
    this.ballGroup.add(this.fireAuraMesh);

    const fireGeo = new THREE.OctahedronGeometry(0.075, 0);
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const fireCount = 96;
    this.fireParticlesMesh = new THREE.InstancedMesh(fireGeo, fireMat, fireCount);
    this.fireParticlesMesh.count = 0;
    this.fireParticlesMesh.frustumCulled = false;
    const firePalette = [
      new THREE.Color(0xff4500),
      new THREE.Color(0xff8c00),
      new THREE.Color(0xfacc15),
      new THREE.Color(0xdc2626),
    ];
    for (let i = 0; i < fireCount; i++) {
      this.fireParticlesMesh.setColorAt(i, firePalette[i % firePalette.length]);
    }
    if (this.fireParticlesMesh.instanceColor) {
      this.fireParticlesMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.fireParticlesMesh);

    // Initialize flight state & layout
    this.flightState = createInitialFlightState(this.config);
    this.resetKick(false);
    this.snapCameraImmediate();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Listeners
    this.bindEvents();
    this.clock.start();
    this.tick();
  }

  private setupLighting(): void {
    // Bright outdoor daytime sky/grass hemisphere fill
    const hemi = new THREE.HemisphereLight(0xc2e6ff, 0x2f6b36, 1.15);
    this.scene.add(hemi);

    // Warm afternoon sun directional key light
    const keyLight = new THREE.DirectionalLight(0xfff7e6, 2.75);
    keyLight.position.set(32, 46, 28);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 110;
    keyLight.shadow.camera.left = -28;
    keyLight.shadow.camera.right = 28;
    keyLight.shadow.camera.top = 28;
    keyLight.shadow.camera.bottom = -28;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    keyLight.target.position.set(0, 0, 14);
    this.scene.add(keyLight.target);
    this.scene.add(keyLight);

    // Cool sky bounce fill from opposite stands
    const rimLight = new THREE.DirectionalLight(0xc7e4ff, 0.95);
    rimLight.position.set(-24, 24, -16);
    rimLight.target.position.set(0, 1, 14);
    this.scene.add(rimLight.target);
    this.scene.add(rimLight);
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    const onResize = () => {
      if (this.destroyed) return;
      const w = Math.max(this.container.clientWidth, 1);
      const h = Math.max(this.container.clientHeight, 1);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    const updateAimFromPointer = (clientX: number, clientY: number) => {
      if (this.phase !== 'ready') return;
      const rect = canvas.getBoundingClientRect();
      _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      _raycaster.setFromCamera(_pointerNdc, this.camera);
      if (_raycaster.ray.intersectPlane(_goalPlane, _planeHit)) {
        // Compute yaw/pitch from ball spot toward planeHit
        const startX = this.config.spot.xOffsetMeters;
        const startZ = this.config.spot.distanceMeters;
        const baseToGoal = new THREE.Vector3(-startX, 0, -startZ).normalize();
        const baseYaw = Math.atan2(baseToGoal.x, baseToGoal.z);

        const toTarget = new THREE.Vector3(
          THREE.MathUtils.clamp(_planeHit.x, -12, 12) - startX,
          0,
          -startZ
        ).normalize();
        const targetYaw = Math.atan2(toTarget.x, toTarget.z);
        let deltaYawDeg = THREE.MathUtils.radToDeg(baseYaw - targetYaw);
        deltaYawDeg = THREE.MathUtils.clamp(deltaYawDeg, -36, 36);

        const clampedY = THREE.MathUtils.clamp(_planeHit.y, 0.25, 8.2);
        const dist = Math.hypot(_planeHit.x - startX, startZ);
        let pitchDeg = THREE.MathUtils.radToDeg(Math.atan2(clampedY, dist)) + 6.0;
        pitchDeg = THREE.MathUtils.clamp(pitchDeg, 3, 32);

        this.config.aimYawDeg = Math.round(deltaYawDeg * 10) / 10;
        this.config.aimPitchDeg = Math.round(pitchDeg * 10) / 10;
        this.updateAimVisuals();
        this.callbacks.onAimChange?.(this.config.aimYawDeg, this.config.aimPitchDeg);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (this.phase !== 'ready') return;
      this.isDraggingAim = true;
      canvas.setPointerCapture(e.pointerId);
      updateAimFromPointer(e.clientX, e.clientY);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.isDraggingAim) return;
      updateAimFromPointer(e.clientX, e.clientY);
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!this.isDraggingAim) return;
      this.isDraggingAim = false;
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost?.(true);
    };
    const onContextRestored = () => {
      this.callbacks.onContextLost?.(false);
    };

    window.addEventListener('resize', onResize);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    this.cleanupListeners = () => {
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
    };
  }

  private cleanupListeners: () => void = () => {};

  public setConfig(next: KickConfig): void {
    const spotChanged =
      next.spot.id !== this.config.spot.id ||
      next.spot.distanceMeters !== this.config.spot.distanceMeters ||
      next.spot.xOffsetMeters !== this.config.spot.xOffsetMeters ||
      next.spot.wallCount !== this.config.spot.wallCount;
    const kickerChanged = next.kicker.id !== this.config.kicker.id;
    const modeChanged = next.mode !== this.config.mode;
    this.config = { ...next, spot: { ...next.spot }, kicker: { ...next.kicker } };

    if (kickerChanged) {
      this.striker.jerseyMat.color.setHex(this.config.kicker.jerseyColor);
      this.striker.sockMat.color.setHex(this.config.kicker.jerseyColor);
      this.striker.shortsMat.color.setHex(this.config.kicker.shortsColor);
      this.striker.skinMat.color.setHex(this.config.kicker.skinColor);
      this.striker.hairMat.color.setHex(this.config.kicker.hairColor);
    }

    if (this.phase === 'ready') {
      if (spotChanged || kickerChanged || modeChanged) {
        this.positionPlayersForSpot();
      }
      this.updateBallReadyVisuals();
      this.updateAimVisuals();

      const { launchSpeedMs, spinRpm } = computeInitialKickVectors(this.config);
      this.callbacks.onTelemetry({
        launchSpeedKmh: Math.round(launchSpeedMs * 3.6),
        currentSpeedKmh: 0,
        spinRpm: Math.round(spinRpm),
        lateralBendMeters: 0,
        verticalDipMeters: 0,
        knuckleSnaps: 0,
        flightTimeSec: 0,
        isOnFire: false,
        outcome: 'ready',
        outcomeTitle: '',
        outcomeSubtitle: '',
        pointsAwarded: 0,
      });
    }
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  public setReplayAngle(angle: ReplayAngle): void {
    this.replayAngle = angle;
  }

  public strikeKick(): void {
    if (this.phase === 'flight' || this.phase === 'runup') {
      return;
    }
    if (this.phase === 'settled' || this.phase === 'replay') {
      this.resetKick(false);
    }

    // Begin signature kicker run-up animation before ball impact
    this.phase = 'runup';
    this.runupTimer = 0;
    this.runupDuration =
      this.config.kicker.signatureStyle === 'outside_trivela'
        ? 0.44
        : this.config.kicker.signatureStyle === 'thunderbolt'
          ? 0.40
          : this.config.kicker.signatureStyle === 'low_curl'
            ? 0.30
            : 0.36;
    this.outcome = 'flight';
    this.outcomeTimer = 0;
    this.flightState = createInitialFlightState(this.config);

    // 100% power carries a 40% chance the Jabulani explodes mid-flight!
    this.hasExploded = false;
    this.willExplode = this.config.power >= 0.995 && Math.random() < 0.40;
    this.explodeAtTime = 0.13 + Math.random() * 0.16;

    // Power shots carry a 45% chance the ball catches blazing fire on impact!
    this.isOnFire = false;
    this.willCatchFire = this.config.mode === 'power' && Math.random() < 0.45;
    this.fireAuraMesh.visible = false;
    this.fireParticles = [];
    this.fireParticlesMesh.count = 0;

    // Clear trail, explosion & snap rings
    this.ballMesh.visible = true;
    this.ballShadow.visible = true;
    this.explosionMesh.count = 0;
    this.explosionTimer = 0;
    this.fireworksMesh.count = 0;
    this.fireworksTimer = 0;
    this.fireworkParticles = [];
    this.turfSprayMesh.count = 0;
    this.turfSprayTimer = 0;
    this.turfSprayParticles = [];
    this.celebrationTimer = 0;
    this.celebrationMode = 'none';
    this.trailCount = 0;
    this.trailGeo.setDrawRange(0, 0);
    this.trailMesh.count = 0;
    this.clearSnapRings();

    // Trail color reflects mode
    const modeColor = this.getModeColor(this.config.mode);
    const trailMat = this.trailLine.material as THREE.LineBasicMaterial;
    const beadMat = this.trailMesh.material as THREE.MeshBasicMaterial;
    trailMat.color.setHex(modeColor);
    beadMat.color.setHex(modeColor);

    // Hide aiming guides during runup & flight
    this.aimLine.visible = false;
    this.aimBeadMesh.visible = false;
    this.aimReticle.visible = false;
    this.aimGroundRing.visible = false;
    this.aimGroundDropLine.visible = false;
    this.knuckleConeGroup.visible = false;
    this.spinRing.visible = false;

    // Reset keeper & vulnerable wall reaction
    this.keeperDiving = false;
    this.keeperDiveProgress = 0;
    this.keeperReactionTimer = 0;
    this.keeperDiveDir = 0;
    for (let i = 0; i < 6; i++) {
      this.wallJumped[i] = false;
      this.wallJumpYs[i] = 0;
      this.wallJumpVels[i] = 0;
      this.wallFlinchTilts[i] = 0;
      this.wallStaggerZ[i] = 0;
    }

    // Reset replay buffer
    this.replayFrames = [];
  }

  public resetKick(playWhistle = true): void {
    this.phase = 'ready';
    this.outcome = 'ready';
    this.outcomeTimer = 0;
    this.runupTimer = 0;
    this.celebrationTimer = 0;
    this.celebrationMode = 'none';
    this.callbacks.onReplayChange?.(false);
    this.flightState = createInitialFlightState(this.config);

    this.trailCount = 0;
    this.trailGeo.setDrawRange(0, 0);
    this.trailMesh.count = 0;
    this.clearSnapRings();
    this.hasExploded = false;
    this.willExplode = false;
    this.isOnFire = false;
    this.willCatchFire = false;
    this.fireAuraMesh.visible = false;
    this.fireParticles = [];
    this.fireParticlesMesh.count = 0;
    this.ballMesh.visible = true;
    this.ballShadow.visible = true;
    this.explosionMesh.count = 0;
    this.explosionTimer = 0;
    this.fireworksMesh.count = 0;
    this.fireworksTimer = 0;
    this.fireworkParticles = [];
    this.turfSprayMesh.count = 0;
    this.turfSprayTimer = 0;
    this.turfSprayParticles = [];

    this.aimLine.visible = true;
    this.aimBeadMesh.visible = true;
    this.aimReticle.visible = true;
    this.aimGroundRing.visible = true;
    this.aimGroundDropLine.visible = true;
    this.spinRing.visible = true;

    this.positionPlayersForSpot();
    this.updateBallReadyVisuals();
    this.updateAimVisuals();

    const { launchSpeedMs, spinRpm } = computeInitialKickVectors(this.config);
    this.callbacks.onTelemetry({
      launchSpeedKmh: Math.round(launchSpeedMs * 3.6),
      currentSpeedKmh: 0,
      spinRpm: Math.round(spinRpm),
      lateralBendMeters: 0,
      verticalDipMeters: 0,
      knuckleSnaps: 0,
      flightTimeSec: 0,
      isOnFire: false,
      outcome: 'ready',
      outcomeTitle: '',
      outcomeSubtitle: '',
      pointsAwarded: 0,
    });

    if (playWhistle) {
      soundEngine.playWhistle();
    }
  }

  public startSlowMoReplay(angle?: ReplayAngle): boolean {
    if (this.replayFrames.length < 5) return false;
    if (angle) this.replayAngle = angle;
    this.phase = 'replay';
    this.replayIndex = 0;
    this.replayTimer = 0;
    this.trailCount = 0;
    this.trailGeo.setDrawRange(0, 0);
    this.trailMesh.count = 0;
    this.clearSnapRings();
    this.isOnFire = false;
    this.fireAuraMesh.visible = false;
    this.fireParticles = [];
    this.fireParticlesMesh.count = 0;
    const modeColor = this.getModeColor(this.config.mode);
    (this.trailLine.material as THREE.LineBasicMaterial).color.setHex(modeColor);
    (this.trailMesh.material as THREE.MeshBasicMaterial).color.setHex(modeColor);
    this.ballMesh.visible = true;
    this.ballShadow.visible = true;
    this.explosionMesh.count = 0;
    this.explosionTimer = 0;
    this.celebrationTimer = 0;
    this.celebrationMode = 'none';
    this.striker.headGroup.rotation.set(0, 0, 0);
    this.striker.bodyGroup.rotation.set(0, 0, 0);
    this.striker.leftShin.rotation.set(0, 0, 0);
    this.striker.rightShin.rotation.set(0, 0, 0);
    this.keeper.leftShin.rotation.set(0, 0, 0);
    this.keeper.rightShin.rotation.set(0, 0, 0);
    this.aimLine.visible = false;
    this.aimBeadMesh.visible = false;
    this.aimReticle.visible = false;
    this.aimGroundRing.visible = false;
    this.aimGroundDropLine.visible = false;
    this.knuckleConeGroup.visible = false;
    this.spinRing.visible = false;
    this.callbacks.onReplayChange?.(true);
    return true;
  }

  public hasReplay(): boolean {
    return this.replayFrames.length > 8;
  }

  private positionPlayersForSpot(): void {
    const startX = this.config.spot.xOffsetMeters;
    const startZ = this.config.spot.distanceMeters;
    const toGoal = new THREE.Vector3(-startX, 0, -startZ).normalize();

    // Position wall 9.15m from ball toward goal, shifted slightly to cover near post
    const wallCenter = new THREE.Vector3(startX, 0, startZ).addScaledVector(toGoal, 9.15);
    const rightOfWall = new THREE.Vector3(-toGoal.z, 0, toGoal.x).normalize();

    // Bias wall slightly toward the near-post side with human spacing seams & one vulnerable defender
    const nearPostBias = -Math.sign(startX || 1) * 0.42;
    const wallCount = this.config.spot.wallCount;
    const spacing = 0.69;
    this.wallVulnerableIdx = Math.min(wallCount - 1, Math.max(0, Math.floor(wallCount / 2)));

    for (let i = 0; i < this.wallPlayers.length; i++) {
      const p = this.wallPlayers[i];
      const sh = this.wallShadows[i];
      this.wallJumpYs[i] = 0;
      this.wallJumpVels[i] = 0;
      this.wallJumped[i] = false;
      this.wallFlinchTilts[i] = 0;
      this.wallStaggerZ[i] = 0;

      if (i < wallCount) {
        p.root.visible = true;
        sh.visible = true;
        const isVuln = i === this.wallVulnerableIdx;
        // Slight seam gap around the vulnerable defender + varied jump timing/power
        const gapShift = i > this.wallVulnerableIdx ? 0.08 : i < this.wallVulnerableIdx ? -0.05 : 0.03;
        const offset = (i - (wallCount - 1) / 2) * spacing + nearPostBias + gapShift;

        this.wallJumpDelays[i] = isVuln ? 0.25 : 0.12 + (i % 3) * 0.025;
        this.wallJumpPowers[i] = isVuln ? 1.85 : 3.75 + (i % 2) * 0.45;

        p.basePosition.copy(wallCenter).addScaledVector(rightOfWall, offset);
        p.root.position.copy(p.basePosition);
        p.root.lookAt(startX, 0, startZ);
        // Wall stance: vulnerable defender leans slightly nervously
        p.bodyGroup.rotation.set(isVuln ? 0.14 : 0, isVuln ? 0.18 : 0, 0);
        p.bodyGroup.position.y = 0.92;
        p.leftArm.rotation.set(-0.9, 0, -0.35);
        p.rightArm.rotation.set(-0.9, 0, 0.35);
        p.leftLeg.rotation.set(0, 0, 0);
        p.rightLeg.rotation.set(0, 0, 0);

        sh.position.set(p.basePosition.x, 0.015, p.basePosition.z);
      } else {
        p.root.visible = false;
        sh.visible = false;
      }
    }

    // Position Goalkeeper near goal line (z = 0.48), shaded slightly opposite the wall
    const keeperBiasX = THREE.MathUtils.clamp(-Math.sign(startX || -1) * 0.85, -1.35, 1.35);
    this.keeper.basePosition.set(keeperBiasX, 0, 0.48);
    this.keeper.root.position.copy(this.keeper.basePosition);
    this.keeper.root.rotation.set(0, 0, 0);
    this.keeper.bodyGroup.position.set(0, 0.92, 0);
    this.keeper.bodyGroup.rotation.set(0, 0, 0);
    this.keeper.leftArm.rotation.set(-0.4, 0, 0.55);
    this.keeper.rightArm.rotation.set(-0.4, 0, -0.55);
    this.keeper.leftLeg.rotation.set(0, 0, 0.12);
    this.keeper.rightLeg.rotation.set(0, 0, -0.12);
    this.keeper.leftShin.rotation.set(0, 0, 0);
    this.keeper.rightShin.rotation.set(0, 0, 0);
    this.keeperShadow.position.set(keeperBiasX, 0.015, 0.48);

    // Position Striker behind & angled according to kicker's signature free-kick style!
    const sideOffset = new THREE.Vector3(-toGoal.z, 0, toGoal.x).normalize();
    const trivelaFlip =
      this.config.mode === 'trivela' ? (this.config.curveAmount >= 0 ? -1 : 1) : 1;
    const style = this.config.kicker.signatureStyle;

    let backDist = 2.55;
    let latDist = -1.15 * trivelaFlip;
    if (style === 'thunderbolt') {
      backDist = 3.15;
      latDist = -0.75 * trivelaFlip;
    } else if (style === 'whip_bend') {
      backDist = 2.4;
      latDist = -1.85 * trivelaFlip;
    } else if (style === 'outside_trivela') {
      backDist = 3.95;
      latDist = 0.95;
    } else if (style === 'low_curl') {
      backDist = 2.15;
      latDist = 1.25;
    } else if (style === 'knuckle_drop') {
      backDist = 2.35;
      latDist = -0.22;
    } else if (style === 'driven_laser') {
      backDist = 2.8;
      latDist = -1.05 * trivelaFlip;
    }

    this.strikerImpactPos
      .set(startX, 0, startZ)
      .addScaledVector(toGoal, -0.35)
      .addScaledVector(sideOffset, -0.26 * trivelaFlip);
    this.strikerStartPos
      .set(startX, 0, startZ)
      .addScaledVector(toGoal, -backDist)
      .addScaledVector(sideOffset, latDist);

    this.striker.root.position.copy(this.strikerStartPos);
    this.striker.root.lookAt(startX, 0, startZ);
    this.striker.headGroup.rotation.set(0, 0, 0);
    this.striker.bodyGroup.position.y = 0.92;
    this.striker.leftShin.rotation.set(0, 0, 0);
    this.striker.rightShin.rotation.set(0, 0, 0);

    if (style === 'thunderbolt') {
      // Iconic wide-leg chest-out pause before tomahawk strike
      this.striker.bodyGroup.rotation.set(-0.06, 0, 0);
      this.striker.leftLeg.rotation.set(0.04, 0, -0.22);
      this.striker.rightLeg.rotation.set(-0.04, 0, 0.22);
      this.striker.leftArm.rotation.set(-0.1, 0, -0.55);
      this.striker.rightArm.rotation.set(-0.1, 0, 0.55);
    } else if (style === 'whip_bend') {
      // Wide Beckham diagonal poise
      this.striker.bodyGroup.rotation.set(0.08, 0.16, 0.08);
      this.striker.leftLeg.rotation.set(0.1, 0, -0.08);
      this.striker.rightLeg.rotation.set(-0.15, 0, 0.08);
      this.striker.leftArm.rotation.set(-0.35, 0, -0.68);
      this.striker.rightArm.rotation.set(0.2, 0, 0.3);
    } else if (style === 'driven_laser') {
      this.striker.bodyGroup.rotation.set(0.2, 0, 0);
      this.striker.leftLeg.rotation.set(0.14, 0, 0);
      this.striker.rightLeg.rotation.set(-0.18, 0, 0);
      this.striker.leftArm.rotation.set(0.25, 0, -0.35);
      this.striker.rightArm.rotation.set(-0.25, 0, 0.35);
    } else {
      this.striker.bodyGroup.rotation.set(0.06, 0, 0);
      this.striker.leftArm.rotation.set(0.15, 0, -0.22);
      this.striker.rightArm.rotation.set(-0.2, 0, 0.22);
      this.striker.leftLeg.rotation.set(0.08, 0, 0);
      this.striker.rightLeg.rotation.set(-0.12, 0, 0);
    }
    this.strikerShadow.position.set(this.strikerStartPos.x, 0.015, this.strikerStartPos.z);
  }

  private updateBallReadyVisuals(): void {
    const startX = this.config.spot.xOffsetMeters;
    const startZ = this.config.spot.distanceMeters;
    this.ballGroup.position.set(startX, BALL_RADIUS, startZ);
    this.ballMesh.quaternion.identity();
    this.ballShadow.position.set(startX, 0.015, startZ);
    this.ballShadow.scale.setScalar(1);

    // Orient spin axis ring to visualize spin plane
    const { angularVelocity } = computeInitialKickVectors(this.config);
    const modeColor = this.getModeColor(this.config.mode);
    const ringMat = this.spinRing.material as THREE.MeshBasicMaterial;
    if (this.config.mode === 'knuckle') {
      ringMat.color.setHex(0xf59e0b);
      ringMat.opacity = 0.34;
      this.spinRing.rotation.set(Math.PI / 2, 0, 0);
    } else {
      ringMat.color.setHex(modeColor);
      ringMat.opacity = Math.min(0.88, 0.3 + angularVelocity.length() / 150);
      if (angularVelocity.lengthSq() > 0.01) {
        const axis = angularVelocity.clone().normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 0, 1),
          axis
        );
        this.spinRing.quaternion.copy(quat);
      }
    }
  }

  private updateAimVisuals(): void {
    const { points, uncertaintyRadii } = simulateAimTrajectory(this.config, 56);
    if (points.length < 2) return;

    this.aimLineGeo.setFromPoints(points);

    const modeColor = this.getModeColor(this.config.mode);
    const lineMat = this.aimLine.material as THREE.LineBasicMaterial;
    const isKnuckle = this.config.mode === 'knuckle';
    lineMat.color.setHex(modeColor);

    // Populate thick 3D glowing aim beads along trajectory
    const beadMat = this.aimBeadMesh.material as THREE.MeshBasicMaterial;
    beadMat.color.setHex(modeColor);
    const beadCount = Math.min(64, points.length);
    this.aimBeadMesh.count = beadCount;
    for (let i = 0; i < beadCount; i++) {
      const pt = points[i];
      const tNorm = i / Math.max(1, beadCount - 1);
      _dummy.position.copy(pt);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(0.75 + tNorm * 0.7);
      _dummy.updateMatrix();
      this.aimBeadMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.aimBeadMesh.instanceMatrix.needsUpdate = true;

    // Place aim reticle at end of projected trajectory
    const targetPt = points[points.length - 1];
    const retX = targetPt.x;
    const retY = Math.max(BALL_RADIUS, targetPt.y);
    const retZ = Math.max(-0.5, targetPt.z);

    this.aimReticle.position.set(retX, retY, retZ);
    this.aimReticle.lookAt(
      this.config.spot.xOffsetMeters,
      1.2,
      this.config.spot.distanceMeters
    );

    const retRing = this.aimReticle.children[0] as THREE.Mesh;
    (retRing.material as THREE.MeshBasicMaterial).color.setHex(modeColor);

    this.aimGroundRing.position.set(retX, 0.025, retZ);
    (this.aimGroundRing.material as THREE.MeshBasicMaterial).color.setHex(modeColor);
    this.aimGroundDropGeo.setFromPoints([
      new THREE.Vector3(retX, 0.025, retZ),
      new THREE.Vector3(retX, retY, retZ),
    ]);

    // Knuckle uncertainty cone rings along second half of flight
    this.knuckleConeGroup.visible = isKnuckle || this.config.knuckleChaos > 0.35;
    if (this.knuckleConeGroup.visible) {
      const sampleIndices = [
        Math.floor(points.length * 0.4),
        Math.floor(points.length * 0.6),
        Math.floor(points.length * 0.8),
        points.length - 1,
      ];
      this.knuckleConeGroup.children.forEach((child, idx) => {
        const sIdx = Math.min(sampleIndices[idx], points.length - 1);
        const pt = points[sIdx];
        const r = uncertaintyRadii[sIdx] || 0.2;
        child.position.copy(pt);
        child.scale.setScalar(r * 2.1);
        child.lookAt(
          this.config.spot.xOffsetMeters,
          1.2,
          this.config.spot.distanceMeters
        );
      });
    }
  }

  private appendTrailPoint(pos: THREE.Vector3): void {
    if (this.trailCount < MAX_TRAIL_POINTS) {
      this.trailPositions[this.trailCount * 3] = pos.x;
      this.trailPositions[this.trailCount * 3 + 1] = pos.y;
      this.trailPositions[this.trailCount * 3 + 2] = pos.z;
      this.trailCount++;
    } else {
      this.trailPositions.copyWithin(0, 3);
      const last = (MAX_TRAIL_POINTS - 1) * 3;
      this.trailPositions[last] = pos.x;
      this.trailPositions[last + 1] = pos.y;
      this.trailPositions[last + 2] = pos.z;
    }
    (this.trailGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.trailGeo.setDrawRange(0, this.trailCount);

    // Update glowing 3D trail beads
    this.trailMesh.count = this.trailCount;
    for (let i = 0; i < this.trailCount; i++) {
      const tNorm = (i + 1) / this.trailCount;
      _dummy.position.set(
        this.trailPositions[i * 3],
        this.trailPositions[i * 3 + 1],
        this.trailPositions[i * 3 + 2]
      );
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(0.28 + tNorm * 0.95);
      _dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnSnapRing(pos: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.copy(pos);
    mesh.lookAt(this.camera.position);
    this.scene.add(mesh);
    this.snapRings.push({ mesh, age: 0, maxAge: 0.48 });
  }

  private clearSnapRings(): void {
    for (const sr of this.snapRings) {
      this.scene.remove(sr.mesh);
      (sr.mesh.material as THREE.Material).dispose();
    }
    this.snapRings = [];
  }

  private stepSnapRings(dt: number): void {
    for (let i = this.snapRings.length - 1; i >= 0; i--) {
      const sr = this.snapRings[i];
      sr.age += dt;
      if (sr.age >= sr.maxAge) {
        this.scene.remove(sr.mesh);
        (sr.mesh.material as THREE.Material).dispose();
        this.snapRings.splice(i, 1);
      } else {
        const p = sr.age / sr.maxAge;
        sr.mesh.scale.setScalar(1 + p * 2.8);
        (sr.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - p);
      }
    }
  }

  private triggerBallExplosion(pos: THREE.Vector3, vel: THREE.Vector3): void {
    const shardCount = 56;
    this.explosionParticles = [];
    this.explosionTimer = 1.9;
    this.explosionMesh.count = shardCount;

    // Two concentric shockwave rings at the blast point
    this.spawnSnapRing(pos);
    this.spawnSnapRing(pos);

    for (let i = 0; i < shardCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const burstSpeed = 9 + Math.random() * 19;
      const dirX = Math.sin(phi) * Math.cos(theta);
      const dirY = Math.cos(phi);
      const dirZ = Math.sin(phi) * Math.sin(theta);

      this.explosionParticles.push({
        pos: pos.clone().add(new THREE.Vector3(dirX * 0.08, dirY * 0.08, dirZ * 0.08)),
        vel: new THREE.Vector3(
          dirX * burstSpeed + vel.x * 0.28,
          dirY * burstSpeed + 3.2 + vel.y * 0.28,
          dirZ * burstSpeed + vel.z * 0.28
        ),
        rot: new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 26,
          (Math.random() - 0.5) * 26,
          (Math.random() - 0.5) * 26
        ),
      });
    }
  }

  private stepExplosion(dt: number): void {
    if (this.explosionTimer <= 0 || this.explosionParticles.length === 0) return;

    this.explosionTimer = Math.max(0, this.explosionTimer - dt);
    const fadeScale = this.explosionTimer > 0.45 ? 1 : this.explosionTimer / 0.45;

    for (let i = 0; i < this.explosionParticles.length; i++) {
      const p = this.explosionParticles[i];
      p.vel.y -= 14.5 * dt;
      p.vel.multiplyScalar(0.985);
      p.pos.addScaledVector(p.vel, dt);

      if (p.pos.y < 0.05) {
        p.pos.y = 0.05;
        p.vel.y = Math.abs(p.vel.y) * 0.35;
        p.vel.x *= 0.72;
        p.vel.z *= 0.72;
      }

      p.rot.x += p.rotVel.x * dt;
      p.rot.y += p.rotVel.y * dt;
      p.rot.z += p.rotVel.z * dt;

      _dummy.position.copy(p.pos);
      _dummy.rotation.copy(p.rot);
      _dummy.scale.setScalar(Math.max(0.001, fadeScale * (0.75 + (i % 5) * 0.14)));
      _dummy.updateMatrix();
      this.explosionMesh.setMatrixAt(i, _dummy.matrix);
    }

    this.explosionMesh.instanceMatrix.needsUpdate = true;
    if (this.explosionTimer <= 0) {
      this.explosionMesh.count = 0;
      this.explosionParticles = [];
    }
  }

  private emitFireParticles(origin: THREE.Vector3, vel: THREE.Vector3, count = 4): void {
    const maxCount = this.fireParticlesMesh.instanceMatrix.count;
    for (let i = 0; i < count && this.fireParticles.length < maxCount; i++) {
      this.fireParticles.push({
        pos: new THREE.Vector3(
          origin.x + (Math.random() - 0.5) * 0.24,
          origin.y + (Math.random() - 0.5) * 0.24,
          origin.z + (Math.random() - 0.5) * 0.24
        ),
        vel: new THREE.Vector3(
          -vel.x * 0.08 + (Math.random() - 0.5) * 2.2,
          1.4 + Math.random() * 2.8,
          -vel.z * 0.08 + (Math.random() - 0.5) * 2.2
        ),
        age: 0,
        maxAge: 0.26 + Math.random() * 0.24,
        scale: 0.75 + Math.random() * 1.15,
      });
    }
  }

  private stepFireParticles(dt: number): void {
    if (this.fireParticles.length === 0) {
      this.fireParticlesMesh.count = 0;
      return;
    }

    for (let i = this.fireParticles.length - 1; i >= 0; i--) {
      const p = this.fireParticles[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.fireParticles.splice(i, 1);
      } else {
        p.pos.addScaledVector(p.vel, dt);
        p.vel.y += 2.6 * dt;
      }
    }

    const total = this.fireParticles.length;
    this.fireParticlesMesh.count = total;
    for (let i = 0; i < total; i++) {
      const p = this.fireParticles[i];
      const life = 1 - p.age / p.maxAge;
      _dummy.position.copy(p.pos);
      _dummy.rotation.set(p.age * 7, p.age * 5, i);
      _dummy.scale.setScalar(Math.max(0.01, p.scale * life));
      _dummy.updateMatrix();
      this.fireParticlesMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.fireParticlesMesh.instanceMatrix.needsUpdate = true;
  }

  private checkGoalAndCollisions(prevPos: THREE.Vector3): { netImpact: boolean } {
    const pos = this.flightState.position;
    const vel = this.flightState.velocity;
    let netImpact = false;

    // 1. Vulnerable Defensive Wall collision (supports under-wall low shots, seam gaps, flinching & edge deflections)
    for (let i = 0; i < this.config.spot.wallCount; i++) {
      const p = this.wallPlayers[i];
      if (!p.root.visible) continue;
      const px = p.root.position.x;
      const pz = p.root.position.z;
      const isVuln = i === this.wallVulnerableIdx;
      const jumpFloor = this.wallJumpYs[i];
      const flinchFactor = Math.max(0, this.wallFlinchTilts[i]);
      const wallTop = p.height * (1 - flinchFactor * 0.24) + jumpFloor;
      const dx = pos.x - px;
      const dz = pos.z - pz;
      const horizDist = Math.hypot(dx, dz);

      const coreRadius = isVuln ? 0.21 : 0.26;
      const shoulderRadius = isVuln ? 0.28 : 0.34;

      if (
        horizDist < shoulderRadius + BALL_RADIUS &&
        pos.y >= jumpFloor + (isVuln ? 0.08 : 0) &&
        pos.y <= wallTop + BALL_RADIUS
      ) {
        const nx = horizDist > 0.01 ? dx / horizDist : 0;
        const nz = horizDist > 0.01 ? dz / horizDist : 1;
        const dot = vel.x * nx + vel.z * nz;
        if (dot < 0) {
          const speed = vel.length();
          const isGlancing = horizDist > coreRadius || (isVuln && speed > 31.5);
          if (isGlancing) {
            // Vulnerable edge graze or fierce shot blasts/glances past the shoulder toward goal!
            vel.x += Math.sign(dx || 1) * 2.6;
            vel.z *= 0.76;
            vel.y += 1.4;
            this.wallStaggerZ[i] = -0.35;
            this.wallFlinchTilts[i] = 0.65;
            pos.x = px + nx * (shoulderRadius + BALL_RADIUS + 0.03);
            soundEngine.playSaveOrBlock();
          } else {
            // Solid body block
            vel.x = (vel.x - 2 * dot * nx) * 0.45;
            vel.z = (vel.z - 2 * dot * nz) * 0.45;
            vel.y = Math.max(vel.y * 0.4, 2.2);
            pos.x = px + nx * (shoulderRadius + BALL_RADIUS);
            pos.z = pz + nz * (shoulderRadius + BALL_RADIUS);
            if (this.outcome === 'flight') {
              this.finishKick('wall_blocked');
              soundEngine.playSaveOrBlock();
            }
          }
        }
      }
    }

    // 2. Goalposts & Crossbar exact cylinder checks (at z = 0)
    if (Math.abs(pos.z) < POST_RADIUS + BALL_RADIUS + 0.15) {
      // Left post: x = -GOAL_HALF_WIDTH, y in [0, GOAL_HEIGHT], z = 0
      // Right post: x = +GOAL_HALF_WIDTH, y in [0, GOAL_HEIGHT], z = 0
      const postXList = [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH];
      for (const postX of postXList) {
        if (pos.y <= GOAL_HEIGHT + BALL_RADIUS) {
          const dx = pos.x - postX;
          const dz = pos.z;
          const d = Math.hypot(dx, dz);
          const minD = POST_RADIUS + BALL_RADIUS;
          if (d < minD && d > 0.0001) {
            const nx = dx / d;
            const nz = dz / d;
            const dot = vel.x * nx + vel.z * nz;
            if (dot < 0) {
              vel.x = (vel.x - 1.75 * dot * nx);
              vel.z = (vel.z - 1.75 * dot * nz);
              pos.x = postX + nx * minD;
              pos.z = nz * minD;
              this.flightState.hasHitPost = true;
              this.crowdCelebrateTimer = Math.max(this.crowdCelebrateTimer, 1.5);
              soundEngine.playPostHit();
            }
          }
        }
      }

      // Crossbar: y = GOAL_HEIGHT, z = 0, x in [-GOAL_HALF_WIDTH, +GOAL_HALF_WIDTH]
      if (Math.abs(pos.x) <= GOAL_HALF_WIDTH + POST_RADIUS) {
        const dy = pos.y - GOAL_HEIGHT;
        const dz = pos.z;
        const d = Math.hypot(dy, dz);
        const minD = POST_RADIUS + BALL_RADIUS;
        if (d < minD && d > 0.0001) {
          const ny = dy / d;
          const nz = dz / d;
          const dot = vel.y * ny + vel.z * nz;
          if (dot < 0) {
            vel.y = vel.y - 1.75 * dot * ny;
            vel.z = vel.z - 1.75 * dot * nz;
            pos.y = GOAL_HEIGHT + ny * minD;
            pos.z = nz * minD;
            this.flightState.hasHitPost = true;
            this.crowdCelebrateTimer = Math.max(this.crowdCelebrateTimer, 1.5);
            soundEngine.playPostHit();
          }
        }
      }
    }

    // 3. Goalkeeper reach collision (near z = 0.48)
    if (!this.flightState.hasCrossedGoalLine && Math.abs(pos.z - this.keeper.root.position.z) < 0.45) {
      const kPos = this.keeper.root.position;
      // Keeper body center + outstretched dive reach
      const bodyCenterX = kPos.x + Math.sin(-this.keeper.bodyGroup.rotation.z) * 0.85;
      const bodyCenterY = kPos.y + 1.05 + Math.cos(this.keeper.bodyGroup.rotation.z) * 0.15;
      const dx = pos.x - bodyCenterX;
      const dy = pos.y - bodyCenterY;
      const reachRadius = this.keeperDiving ? 0.72 : 0.54;
      if (Math.hypot(dx, dy) < reachRadius + BALL_RADIUS && vel.z < 0) {
        // Keeper saves / parries the ball!
        vel.z = Math.abs(vel.z) * 0.42 + 2.5;
        vel.x += Math.sign(dx || 1) * 3.8;
        vel.y = Math.max(vel.y * 0.3, 3.2);
        if (this.outcome === 'flight') {
          this.finishKick('saved');
          this.crowdCelebrateTimer = Math.max(this.crowdCelebrateTimer, 1.6);
          soundEngine.playSaveOrBlock();
        }
      }
    }

    // 4. Goal line crossing check
    if (!this.flightState.hasCrossedGoalLine && prevPos.z > 0 && pos.z <= 0) {
      // Interpolate exact crossing X, Y at z = 0
      const frac = prevPos.z / (prevPos.z - pos.z);
      const crossX = THREE.MathUtils.lerp(prevPos.x, pos.x, frac);
      const crossY = THREE.MathUtils.lerp(prevPos.y, pos.y, frac);

      if (
        Math.abs(crossX) < GOAL_HALF_WIDTH - POST_RADIUS - BALL_RADIUS * 0.4 &&
        crossY < GOAL_HEIGHT - POST_RADIUS - BALL_RADIUS * 0.4 &&
        crossY >= 0
      ) {
        this.flightState.hasCrossedGoalLine = true;
        this.flightState.inNet = true;

        const isTopBins =
          Math.abs(crossX) > 2.15 && crossY > 1.52;
        this.finishKick(isTopBins ? 'top_bins' : 'goal');
        this.crowdCelebrateTimer = 4.2;
        this.startGoalCelebration(isTopBins);
        this.spawnConfettiBurst();
        this.spawnFireworksBurst();
        soundEngine.playNetSwish();
        soundEngine.playCrowdCheer(isTopBins);
      }
    }

    // 5. Realistic coupled soft-body Net pocket interaction & containment
    if (this.flightState.inNet) {
      if (interactBallWithNet(this.goalRig, pos, vel, 0.004)) {
        netImpact = true;
      }
    }

    // 6. Miss detection (passed goal line outside frame or slowed to halt)
    if (this.outcome === 'flight') {
      const speed = this.flightState.velocity.length();
      if (
        pos.z < -3.2 ||
        (this.flightState.flightTime > 1.15 && speed < 1.8) ||
        this.flightState.flightTime > 3.6
      ) {
        this.finishKick(this.flightState.hasHitPost ? 'woodwork' : 'missed');
      }
    }

    return { netImpact };
  }

  private finishKick(result: KickOutcome): void {
    this.outcome = result;
    const tel = this.buildTelemetry(result);
    this.callbacks.onOutcome(tel);
  }

  private buildTelemetry(outcomeOverride?: KickOutcome): ShotTelemetry {
    const out = outcomeOverride ?? this.outcome;
    const { launchSpeedMs, spinRpm } = computeInitialKickVectors(this.config);
    const speedKmh = Math.round(this.flightState.velocity.length() * 3.6);
    const launchKmh = Math.round(launchSpeedMs * 3.6);
    const bend = Number(this.flightState.maxLateralBend.toFixed(2));
    const snaps = this.flightState.knuckleSnaps;

    let title = '';
    let subtitle = '';
    let points = 0;
    const firePrefix = this.isOnFire ? 'BLAZING FIREBALL! · ' : '';

    switch (out) {
      case 'top_bins':
        title = this.isOnFire ? 'INFERNO TOP BINS!' : 'TOP BINS!';
        subtitle =
          firePrefix +
          (this.config.mode === 'knuckle'
            ? `Unstoppable knuckle stunner · ${snaps} mid-air snaps · ${launchKmh} km/h`
            : this.config.mode === 'trivela'
              ? `Outside-boot Trivela postage stamp · ${bend.toFixed(1)}m whip · ${launchKmh} km/h`
              : this.config.mode === 'power'
                ? `Unstoppable ${launchKmh} km/h thunderbolt into the top corner`
                : this.config.mode === 'low_driven'
                  ? `Clinical driven laser · ${launchKmh} km/h · ${bend.toFixed(1)}m bend`
                  : `Postage stamp finish · ${bend.toFixed(1)}m lateral whip · ${Math.round(spinRpm)} RPM`);
        points = 250 + Math.round(bend * 25) + snaps * 40 + (this.isOnFire ? 50 : 0);
        break;
      case 'goal':
        title = this.isOnFire ? 'FIREBALL GOAL!' : 'GOAL!';
        subtitle =
          firePrefix +
          (this.config.mode === 'knuckle'
            ? `Keeper fooled by late wobble · ${snaps} snaps · ${launchKmh} km/h`
            : this.config.mode === 'trivela'
              ? `Swinging Trivela around the wall · ${bend.toFixed(1)}m bend · ${launchKmh} km/h`
              : this.config.mode === 'low_driven'
                ? `Skimmed low past the keeper · ${launchKmh} km/h`
                : this.config.mode === 'power'
                  ? `Pure velocity rocket · ${launchKmh} km/h`
                  : `Bent around the wall · ${bend.toFixed(1)}m curve · ${launchKmh} km/h`);
        points = 140 + Math.round(bend * 20) + snaps * 30 + (this.isOnFire ? 50 : 0);
        break;
      case 'woodwork':
        title = 'OFF THE WOODWORK!';
        subtitle = `${firePrefix}Inches away at ${launchKmh} km/h · ${bend.toFixed(1)}m bend`;
        points = 35;
        break;
      case 'saved':
        title = 'KEEPER SAVE!';
        subtitle = `${firePrefix}Fingertip stop at the line · ${launchKmh} km/h`;
        points = 10;
        break;
      case 'wall_blocked':
        title = 'BLOCKED BY THE WALL';
        subtitle = 'Aim for the vulnerable gap, curl around, or drive under the jumping wall';
        points = 0;
        break;
      case 'exploded':
        title = 'BALL EXPLODED!';
        subtitle = `100% power (${launchKmh} km/h) blew the Jabulani apart mid-flight!`;
        points = 25;
        break;
      case 'missed':
        title = 'WIDE / OVER';
        subtitle = `${firePrefix}${bend.toFixed(1)}m bend · Adjust yaw or dial back power`;
        points = 0;
        break;
      default:
        break;
    }

    return {
      launchSpeedKmh: launchKmh,
      currentSpeedKmh: speedKmh,
      spinRpm: Math.round(spinRpm),
      lateralBendMeters: bend,
      verticalDipMeters: Number(this.flightState.maxVerticalDip.toFixed(2)),
      knuckleSnaps: snaps,
      flightTimeSec: Number(this.flightState.flightTime.toFixed(2)),
      isOnFire: this.isOnFire,
      outcome: out,
      outcomeTitle: title,
      outcomeSubtitle: subtitle,
      pointsAwarded: points,
    };
  }

  private updateKeeperAndWall(dt: number): void {
    const pos = this.flightState.position;
    const vel = this.flightState.velocity;

    // Per-defender vulnerable wall jump, flinch & stagger
    const ballSpeed = vel.length();
    for (let i = 0; i < this.config.spot.wallCount; i++) {
      const p = this.wallPlayers[i];
      if (!this.wallJumped[i] && this.flightState.flightTime > this.wallJumpDelays[i]) {
        this.wallJumped[i] = true;
        this.wallJumpVels[i] = this.wallJumpPowers[i];
      }
      if (this.wallJumped[i]) {
        this.wallJumpVels[i] -= 9.81 * dt;
        this.wallJumpYs[i] = Math.max(0, this.wallJumpYs[i] + this.wallJumpVels[i] * dt);
      }

      // Vulnerable defender ducks/flinches if a fast shot flies right at them
      if (i === this.wallVulnerableIdx && ballSpeed > 28 && vel.z < 0) {
        const distToPlayer = Math.hypot(pos.x - p.basePosition.x, pos.z - p.basePosition.z);
        if (distToPlayer < 4.5 && pos.z > p.basePosition.z) {
          this.wallFlinchTilts[i] = THREE.MathUtils.damp(this.wallFlinchTilts[i], 0.55, 10, dt);
        }
      }

      p.root.position.y = this.wallJumpYs[i];
      p.root.position.z = p.basePosition.z + this.wallStaggerZ[i];
      p.bodyGroup.rotation.x = this.wallFlinchTilts[i];
    }

    // Goalkeeper reaction AI (fast reaction for 170–250 km/h shots)
    this.keeperReactionTimer += dt;
    if (this.keeperReactionTimer > 0.11 && vel.z < -4 && pos.z > 0.4) {
      const timeToGoal = Math.max(0.05, (pos.z - 0.5) / Math.abs(vel.z));
      // Keeper estimates landing X linearly from current velocity (so extreme curve & knuckle snaps fool them!)
      const estX = THREE.MathUtils.clamp(
        pos.x + vel.x * timeToGoal * 0.78,
        -GOAL_HALF_WIDTH + 0.45,
        GOAL_HALF_WIDTH - 0.45
      );
      const estY = THREE.MathUtils.clamp(
        pos.y + vel.y * timeToGoal - 0.5 * 9.81 * timeToGoal * timeToGoal * 0.65,
        0.4,
        GOAL_HEIGHT - 0.3
      );

      this.keeperTargetX = estX;
      this.keeperTargetY = estY;

      if (!this.keeperDiving && timeToGoal < 0.52) {
        this.keeperDiving = true;
        const dx = estX - this.keeper.root.position.x;
        this.keeperDiveDir = Math.abs(dx) > 0.35 ? Math.sign(dx) : 0;
      }
    }

    if (this.keeperDiving) {
      this.keeperDiveProgress = Math.min(1, this.keeperDiveProgress + dt * 3.55);
      const curX = this.keeper.root.position.x;
      this.keeper.root.position.x = THREE.MathUtils.damp(
        curX,
        this.keeperTargetX,
        7.4,
        dt
      );
      const jumpArc = Math.sin(this.keeperDiveProgress * Math.PI) * Math.max(0, (this.keeperTargetY - 0.9) * 0.72);
      this.keeper.root.position.y = jumpArc;

      // Dive body tilt & outstretched arms
      const targetTilt = -this.keeperDiveDir * 1.18;
      this.keeper.bodyGroup.rotation.z = THREE.MathUtils.damp(
        this.keeper.bodyGroup.rotation.z,
        targetTilt,
        8.5,
        dt
      );
      this.keeper.leftArm.rotation.z = THREE.MathUtils.damp(
        this.keeper.leftArm.rotation.z,
        2.65,
        9,
        dt
      );
      this.keeper.rightArm.rotation.z = THREE.MathUtils.damp(
        this.keeper.rightArm.rotation.z,
        -2.65,
        9,
        dt
      );
    } else {
      // Keeper shuffles laterally before committing
      this.keeper.root.position.x = THREE.MathUtils.damp(
        this.keeper.root.position.x,
        this.keeperTargetX,
        2.6,
        dt
      );
    }

    this.keeperShadow.position.x = this.keeper.root.position.x;
    this.keeperShadow.scale.setScalar(
      Math.max(0.55, 1 - this.keeper.root.position.y * 0.25)
    );
  }

  private animateStrikerPose(p: number): void {
    const style = this.config.kicker.signatureStyle;
    const armScale = style === 'whip_bend' ? 1.55 : style === 'thunderbolt' ? 1.3 : 1.0;
    const leanMult = style === 'whip_bend' ? 0.42 : style === 'low_curl' ? 0.28 : 0.18;

    // p in [0, 1] is run-up to impact; p > 1 is follow-through
    if (p <= 1.0) {
      this.striker.root.position.lerpVectors(this.strikerStartPos, this.strikerImpactPos, p);
      this.striker.root.lookAt(
        this.config.spot.xOffsetMeters,
        0,
        this.config.spot.distanceMeters
      );

      const kickScale = style === 'outside_trivela' || style === 'thunderbolt' ? 1.32 : 1.15;
      const windup =
        p < 0.72
          ? Math.sin((p / 0.72) * Math.PI) * 0.98
          : -((p - 0.72) / 0.28) * kickScale;
      this.striker.rightLeg.rotation.x = windup;
      this.striker.leftLeg.rotation.x = -windup * 0.45;
      this.striker.rightShin.rotation.x = p < 0.72 ? 0.55 : 0.05;
      this.striker.bodyGroup.rotation.z = p * (this.config.curveAmount >= 0 ? leanMult : -leanMult);
      this.striker.bodyGroup.rotation.x = (style === 'driven_laser' ? 0.24 : 0.12) - p * 0.22;
      this.striker.leftArm.rotation.set(-0.55 - p * 0.45, 0, -0.55 * armScale);
      this.striker.rightArm.rotation.set(0.35, 0, 0.35 * armScale);
    } else {
      const follow = Math.min(1, p - 1.0);
      const endLeg = style === 'knuckle_drop' ? -0.1 : -0.28;
      this.striker.rightLeg.rotation.x = THREE.MathUtils.lerp(-1.15, endLeg, follow);
      this.striker.leftLeg.rotation.x = THREE.MathUtils.lerp(0.45, 0.1, follow);
      this.striker.rightShin.rotation.x = THREE.MathUtils.lerp(0.1, 0, follow);
      this.striker.bodyGroup.rotation.x = THREE.MathUtils.lerp(-0.1, 0.05, follow);
      this.striker.leftArm.rotation.set(-0.4, 0, -0.35 * armScale);
    }
    this.strikerShadow.position.set(
      this.striker.root.position.x,
      0.015,
      this.striker.root.position.z
    );
  }

  private resolveActiveCameraMode(): CameraMode {
    if (this.phase !== 'replay') {
      return this.cameraMode;
    }
    if (this.replayAngle !== 'auto') {
      return this.replayAngle;
    }
    // Auto-Director cuts between Striker -> Follow Ball -> Post Cam!
    const totalT = this.replayFrames[this.replayFrames.length - 1]?.t || 1;
    const progress = this.replayTimer / Math.max(0.1, totalT);
    if (progress < 0.24) return 'striker';
    if (progress < 0.65) return 'follow';
    return 'postcam';
  }

  private updateCamera(dt: number): void {
    // Dynamic wider field of view (60° baseline -> 64° during scorching fireball / power flight)
    const targetFov =
      this.phase === 'flight' && (this.isOnFire || this.config.mode === 'power') ? 64 : 60;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, dt);
      this.camera.updateProjectionMatrix();
    }

    const startX = this.config.spot.xOffsetMeters;
    const startZ = this.config.spot.distanceMeters;
    const ballPos = this.ballGroup.position;
    const activeMode = this.resolveActiveCameraMode();

    // Broadcast Goal Celebration Hero Camera after net ripple moment (0.65s - 4.2s)
    if (
      this.phase !== 'replay' &&
      this.celebrationTimer > 0.65 &&
      (this.outcome === 'goal' || this.outcome === 'top_bins')
    ) {
      const sPos = this.striker.root.position;
      const orbitAngle = (this.celebrationTimer - 0.65) * 0.28;
      const forward = _tmpVec.copy(this.celebrationDir).normalize();
      const side = new THREE.Vector3(-forward.z, 0, forward.x);
      _camTargetPos
        .copy(sPos)
        .addScaledVector(forward, 3.35 * Math.cos(orbitAngle))
        .addScaledVector(side, 2.35 + Math.sin(orbitAngle) * 1.4);
      _camTargetPos.y = 1.48;
      _camTargetLook.set(sPos.x, 1.15, sPos.z);

      const dampLambda = 4.6;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, dampLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, dampLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, dampLambda, dt);

      _curLookAt.x = THREE.MathUtils.damp(_curLookAt.x, _camTargetLook.x, dampLambda * 1.2, dt);
      _curLookAt.y = THREE.MathUtils.damp(_curLookAt.y, _camTargetLook.y, dampLambda * 1.2, dt);
      _curLookAt.z = THREE.MathUtils.damp(_curLookAt.z, _camTargetLook.z, dampLambda * 1.2, dt);
      this.camera.lookAt(_curLookAt);
      return;
    }

    if (activeMode === 'striker') {
      const toGoal = new THREE.Vector3(-startX, 0, -startZ).normalize();
      _camTargetPos
        .set(startX, 1.9, startZ)
        .addScaledVector(toGoal, -5.8);
      if (this.phase === 'flight' || this.phase === 'settled' || this.phase === 'replay') {
        const panT = this.phase === 'replay' ? this.replayTimer : this.flightState.flightTime;
        _camTargetPos.y = THREE.MathUtils.lerp(1.9, 3.0, Math.min(1, panT * 0.8));
        _camTargetLook.set(
          THREE.MathUtils.lerp(0, ballPos.x * 0.45, 0.5),
          THREE.MathUtils.lerp(1.25, Math.max(0.8, ballPos.y * 0.7), 0.5),
          THREE.MathUtils.lerp(0, ballPos.z * 0.3, 0.4)
        );
      } else {
        _camTargetLook.set(0, 1.35, 0);
      }
    } else if (activeMode === 'follow') {
      if (this.phase === 'ready' || this.phase === 'runup') {
        const toGoal = new THREE.Vector3(-startX, 0, -startZ).normalize();
        _camTargetPos.set(startX, 1.55, startZ).addScaledVector(toGoal, -3.6);
        _camTargetLook.set(0, 1.3, 0);
      } else {
        const velDir = _tmpVec.copy(this.flightState.velocity);
        if (this.phase === 'replay' && this.replayIndex > 0) {
          const prevF = this.replayFrames[Math.max(0, this.replayIndex - 1)];
          const curF = this.replayFrames[this.replayIndex];
          velDir.subVectors(curF.ballPos, prevF.ballPos);
        }
        velDir.y = 0;
        if (velDir.lengthSq() < 1e-5) {
          velDir.set(-startX, 0, -startZ);
        }
        velDir.normalize();
        _camTargetPos
          .copy(ballPos)
          .addScaledVector(velDir, -3.4)
          .add(new THREE.Vector3(0, 1.05, 0));
        _camTargetPos.z = Math.max(_camTargetPos.z, -2.5);
        _camTargetLook.copy(ballPos).addScaledVector(velDir, 4.0);
        _camTargetLook.y = Math.max(0.8, ballPos.y * 0.8);
      }
    } else if (activeMode === 'keeper') {
      _camTargetPos.set(0, 1.68, -1.65);
      _camTargetLook.copy(ballPos);
    } else if (activeMode === 'postcam') {
      // Dramatic goal-line corner post camera watching the ball bend around the wall into the net!
      const side = startX >= 0 ? -1 : 1;
      _camTargetPos.set(side * (GOAL_HALF_WIDTH + 1.15), 1.55, -0.45);
      _camTargetLook.set(
        THREE.MathUtils.lerp(0, ballPos.x, 0.55),
        Math.max(1.0, ballPos.y * 0.75),
        Math.max(-0.8, ballPos.z * 0.65)
      );
    } else {
      // Broadcast elevated side angle
      _camTargetPos.set(
        startX >= 0 ? -18.5 : 18.5,
        8.2,
        Math.min(24, startZ * 0.65)
      );
      _camTargetLook.set(
        THREE.MathUtils.lerp(0, ballPos.x, 0.35),
        1.1,
        THREE.MathUtils.lerp(4, ballPos.z, 0.45)
      );
    }

    const dampLambda = this.phase === 'replay' ? 7.8 : 5.4;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, dampLambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, dampLambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, dampLambda, dt);

    _curLookAt.x = THREE.MathUtils.damp(_curLookAt.x, _camTargetLook.x, dampLambda * 1.2, dt);
    _curLookAt.y = THREE.MathUtils.damp(_curLookAt.y, _camTargetLook.y, dampLambda * 1.2, dt);
    _curLookAt.z = THREE.MathUtils.damp(_curLookAt.z, _camTargetLook.z, dampLambda * 1.2, dt);
    this.camera.lookAt(_curLookAt);
  }

  private snapCameraImmediate(): void {
    const startX = this.config.spot.xOffsetMeters;
    const startZ = this.config.spot.distanceMeters;
    const toGoal = new THREE.Vector3(-startX, 0, -startZ).normalize();
    this.camera.position
      .set(startX, 1.9, startZ)
      .addScaledVector(toGoal, -5.8);
    _curLookAt.set(0, 1.35, 0);
    this.camera.lookAt(_curLookAt);
  }

  private getModeColor(mode: ShotMode): number {
    switch (mode) {
      case 'curve':
        return 0x10b981;
      case 'knuckle':
        return 0xf59e0b;
      case 'trivela':
        return 0x06b6d4;
      case 'low_driven':
        return 0x38bdf8;
      case 'power':
        return 0xef4444;
      default:
        return 0x818cf8;
    }
  }

  private startGoalCelebration(_isTopBins: boolean): void {
    this.celebrationTimer = 0.001;
    this.celebrationMode = this.config.kicker.celebration;
    this.celebrationStartPos.copy(this.striker.root.position);
    const wingSign = this.config.spot.xOffsetMeters >= 0 ? -1 : 1;
    this.celebrationDir
      .set(wingSign * 6.2 - this.celebrationStartPos.x, 0, 9.5 - this.celebrationStartPos.z)
      .normalize();
  }

  private animateGoalCelebration(dt: number): void {
    if (this.celebrationTimer <= 0 || this.celebrationMode === 'none') return;
    this.celebrationTimer = Math.min(this.celebrationDuration, this.celebrationTimer + dt);
    const t = this.celebrationTimer;

    // 1. Goalkeeper slumps onto knees in disbelief
    if (t > 0.35) {
      this.keeper.bodyGroup.rotation.z = THREE.MathUtils.damp(this.keeper.bodyGroup.rotation.z, 0, 5, dt);
      this.keeper.bodyGroup.rotation.x = THREE.MathUtils.damp(this.keeper.bodyGroup.rotation.x, 0.28, 5, dt);
      this.keeper.bodyGroup.position.y = THREE.MathUtils.damp(this.keeper.bodyGroup.position.y, 0.52, 5, dt);
      this.keeper.root.position.y = THREE.MathUtils.damp(this.keeper.root.position.y, 0, 7, dt);
      this.keeper.leftLeg.rotation.x = THREE.MathUtils.damp(this.keeper.leftLeg.rotation.x, -0.35, 6, dt);
      this.keeper.rightLeg.rotation.x = THREE.MathUtils.damp(this.keeper.rightLeg.rotation.x, -0.35, 6, dt);
      this.keeper.leftShin.rotation.x = THREE.MathUtils.damp(this.keeper.leftShin.rotation.x, 1.52, 6, dt);
      this.keeper.rightShin.rotation.x = THREE.MathUtils.damp(this.keeper.rightShin.rotation.x, 1.52, 6, dt);
      this.keeper.leftArm.rotation.set(-0.4, 0, 0.3);
      this.keeper.rightArm.rotation.set(-0.4, 0, -0.3);
    }

    // 2. Signature kicker celebration choreography
    const dir = this.celebrationDir;
    const baseHeading = Math.atan2(dir.x, dir.z);

    if (t < 0.9) {
      // Phase 1: Sprint away pumping fists toward the corner flag
      const runDist = t * 5.6;
      this.striker.root.position
        .copy(this.celebrationStartPos)
        .addScaledVector(dir, runDist);
      this.striker.root.position.y = Math.abs(Math.sin(t * 14)) * 0.14;
      this.striker.root.rotation.set(0, baseHeading, 0);

      const stride = Math.sin(t * 15) * 0.72;
      this.striker.leftLeg.rotation.x = stride;
      this.striker.rightLeg.rotation.x = -stride;
      this.striker.leftShin.rotation.x = Math.max(0, -stride * 0.7);
      this.striker.rightShin.rotation.x = Math.max(0, stride * 0.7);
      this.striker.bodyGroup.position.y = 0.92;
      this.striker.bodyGroup.rotation.set(0.14, 0, 0);
      this.striker.headGroup.rotation.set(0, 0, 0);
      this.striker.leftArm.rotation.set(-2.35 + Math.sin(t * 12) * 0.25, 0, -0.45);
      this.striker.rightArm.rotation.set(-2.35 - Math.sin(t * 12) * 0.25, 0, 0.45);
    } else if (this.celebrationMode === 'siuuu') {
      // Ronaldo: Jump-Spin + Wide-Armed Power Roar
      if (t < 1.85) {
        const jumpP = (t - 0.9) / 0.95;
        const arc = Math.sin(jumpP * Math.PI);
        const runDist = 0.9 * 5.6 + (t - 0.9) * 2.2;
        this.striker.root.position
          .copy(this.celebrationStartPos)
          .addScaledVector(dir, runDist);
        this.striker.root.position.y = arc * 0.95;
        this.striker.root.rotation.set(0, baseHeading + Math.min(1, jumpP * 1.15) * Math.PI, 0);

        this.striker.bodyGroup.position.y = 0.92;
        this.striker.bodyGroup.rotation.set(-0.18 * arc, 0, 0);
        this.striker.leftLeg.rotation.set(-0.15, 0, -0.25 * arc);
        this.striker.rightLeg.rotation.set(-0.15, 0, 0.25 * arc);
        this.striker.leftShin.rotation.x = 0.35 * arc;
        this.striker.rightShin.rotation.x = 0.35 * arc;
        const armSpread = jumpP < 0.55 ? -2.6 : -0.35;
        this.striker.leftArm.rotation.set(armSpread, 0, -1.35 * (jumpP > 0.45 ? 1 : 0.4));
        this.striker.rightArm.rotation.set(armSpread, 0, 1.35 * (jumpP > 0.45 ? 1 : 0.4));
      } else {
        const pulse = Math.sin((t - 1.85) * 6) * 0.1;
        this.striker.root.position.y = 0;
        this.striker.root.rotation.set(0, baseHeading + Math.PI, 0);
        this.striker.bodyGroup.position.y = 0.92;
        this.striker.bodyGroup.rotation.set(-0.14, 0, 0);
        this.striker.leftLeg.rotation.set(0.05, 0, -0.26);
        this.striker.rightLeg.rotation.set(0.05, 0, 0.26);
        this.striker.leftShin.rotation.x = 0;
        this.striker.rightShin.rotation.x = 0;
        this.striker.leftArm.rotation.set(-0.25, 0, -1.45 + pulse);
        this.striker.rightArm.rotation.set(-0.25, 0, 1.45 - pulse);
      }
    } else if (this.celebrationMode === 'kneeslide') {
      // Beckham: Dramatic Knee Slide kicking up grass spray + stand salute
      if (t < 2.25) {
        const slideP = (t - 0.9) / 1.35;
        const slideEase = 1 - Math.pow(1 - slideP, 2.2);
        const runDist = 0.9 * 5.6 + slideEase * 3.8;
        this.striker.root.position
          .copy(this.celebrationStartPos)
          .addScaledVector(dir, runDist);
        this.striker.root.position.y = 0;
        this.striker.root.rotation.set(0, baseHeading, 0);

        this.striker.bodyGroup.position.y = 0.44;
        this.striker.bodyGroup.rotation.set(-0.26, 0, 0);
        this.striker.leftLeg.rotation.set(-0.32, 0, -0.1);
        this.striker.rightLeg.rotation.set(-0.32, 0, 0.1);
        this.striker.leftShin.rotation.x = 1.56;
        this.striker.rightShin.rotation.x = 1.56;
        this.striker.leftArm.rotation.set(-1.35, 0, -1.15);
        this.striker.rightArm.rotation.set(-1.35, 0, 1.15);

        if (slideP < 0.72 && Math.random() < 0.45) {
          this.spawnTurfSpray(this.striker.root.position, 4);
        }
      } else {
        const riseP = Math.min(1, (t - 2.25) / 0.45);
        this.striker.bodyGroup.position.y = THREE.MathUtils.lerp(0.44, 0.92, riseP);
        this.striker.bodyGroup.rotation.set(THREE.MathUtils.lerp(-0.26, -0.06, riseP), 0, 0);
        this.striker.leftLeg.rotation.set(0, 0, -0.08);
        this.striker.rightLeg.rotation.set(0, 0, 0.08);
        this.striker.leftShin.rotation.x = THREE.MathUtils.lerp(1.56, 0, riseP);
        this.striker.rightShin.rotation.x = THREE.MathUtils.lerp(1.56, 0, riseP);
        const pump = Math.sin(t * 9) * 0.25;
        this.striker.leftArm.rotation.set(-2.45 + pump, 0, -0.4);
        this.striker.rightArm.rotation.set(-2.45 - pump, 0, 0.4);
      }
    } else if (this.celebrationMode === 'backflip') {
      // Carlos: Acrobatic Full Mid-Air Backflip + Victorious V-Pose!
      if (t < 1.95) {
        const flipP = (t - 0.9) / 1.05;
        const arc = Math.sin(flipP * Math.PI);
        const runDist = 0.9 * 5.6 + (t - 0.9) * 1.9;
        this.striker.root.position
          .copy(this.celebrationStartPos)
          .addScaledVector(dir, runDist);
        this.striker.root.position.y = arc * 1.38;
        this.striker.root.rotation.set(0, baseHeading, 0);
        this.striker.bodyGroup.position.y = 0.92;
        this.striker.bodyGroup.rotation.set(-flipP * Math.PI * 2, 0, 0);
        this.striker.leftLeg.rotation.set(-0.9 * arc, 0, -0.08);
        this.striker.rightLeg.rotation.set(-0.9 * arc, 0, 0.08);
        this.striker.leftShin.rotation.x = 1.3 * arc;
        this.striker.rightShin.rotation.x = 1.3 * arc;
        this.striker.leftArm.rotation.set(-1.1, 0, -0.75);
        this.striker.rightArm.rotation.set(-1.1, 0, 0.75);
      } else {
        this.striker.root.position.y = 0;
        this.striker.bodyGroup.position.y = 0.92;
        this.striker.bodyGroup.rotation.set(-0.08, 0, 0);
        this.striker.leftLeg.rotation.set(0, 0, -0.14);
        this.striker.rightLeg.rotation.set(0, 0, 0.14);
        this.striker.leftShin.rotation.x = 0;
        this.striker.rightShin.rotation.x = 0;
        this.striker.leftArm.rotation.set(-2.75, 0, -0.65);
        this.striker.rightArm.rotation.set(-2.75, 0, 0.65);
      }
    } else if (this.celebrationMode === 'skypoint') {
      // Messi: Calm Slow Walk + Both Hands Pointing Skyward
      const walkDist = 0.9 * 5.6 + Math.min(1.6, (t - 0.9) * 1.4);
      this.striker.root.position
        .copy(this.celebrationStartPos)
        .addScaledVector(dir, walkDist);
      this.striker.root.position.y = 0;
      this.striker.root.rotation.set(0, baseHeading + Math.PI * 0.85, 0);

      const walkAmp = t < 2.1 ? Math.sin(t * 7) * 0.28 : 0;
      this.striker.bodyGroup.position.y = 0.92;
      this.striker.bodyGroup.rotation.set(-0.1, 0, 0);
      this.striker.headGroup.rotation.x = -0.45;
      this.striker.leftLeg.rotation.set(walkAmp, 0, -0.06);
      this.striker.rightLeg.rotation.set(-walkAmp, 0, 0.06);
      this.striker.leftShin.rotation.x = 0;
      this.striker.rightShin.rotation.x = 0;
      this.striker.leftArm.rotation.set(-2.95, 0, -0.18);
      this.striker.rightArm.rotation.set(-2.95, 0, 0.18);
    } else if (this.celebrationMode === 'coldpose') {
      // Juninho: Sharp Stop + Arms Crossed Cold Celebration
      this.striker.root.position.y = 0;
      this.striker.root.rotation.set(0, baseHeading + Math.PI, 0);
      this.striker.bodyGroup.position.y = 0.92;
      this.striker.bodyGroup.rotation.set(0.02, 0, 0);
      this.striker.headGroup.rotation.set(Math.sin(t * 2.5) * 0.08, 0, 0);
      this.striker.leftLeg.rotation.set(0, 0, -0.12);
      this.striker.rightLeg.rotation.set(0, 0, 0.12);
      this.striker.leftShin.rotation.x = 0;
      this.striker.rightShin.rotation.x = 0;
      this.striker.leftArm.rotation.set(-1.32, 0.65, 0.72);
      this.striker.rightArm.rotation.set(-1.32, -0.65, -0.72);
    } else {
      // Valverde ('archer'): Archer Bow-Draw Pose Aiming Skyward!
      const drawP = Math.min(1, (t - 0.9) / 0.85);
      const released = t > 2.35;
      this.striker.root.position.y = 0;
      this.striker.root.rotation.set(0, baseHeading + Math.PI * 0.55, 0);
      this.striker.bodyGroup.position.y = 0.92;
      this.striker.bodyGroup.rotation.set(-0.08, -0.45, 0);
      this.striker.leftLeg.rotation.set(-0.18, 0, -0.22);
      this.striker.rightLeg.rotation.set(0.18, 0, 0.22);
      this.striker.leftShin.rotation.x = 0.15;
      this.striker.rightShin.rotation.x = 0;
      this.striker.leftArm.rotation.set(-1.75, 0, -1.25);
      this.striker.rightArm.rotation.set(
        released ? -2.75 : -1.55,
        0,
        released ? 0.55 : -0.15 + drawP * 0.35
      );
    }

    this.strikerShadow.position.set(
      this.striker.root.position.x,
      0.015,
      this.striker.root.position.z
    );
    this.strikerShadow.scale.setScalar(
      Math.max(0.55, 1 - this.striker.root.position.y * 0.28)
    );
  }

  private spawnConfettiBurst(): void {
    this.confettiTimer = 3.8;
    this.confettiParticles = [];
    const total = this.confettiMesh.instanceMatrix.count;
    for (let i = 0; i < total; i++) {
      const sideX = (Math.random() - 0.5) * 9.5;
      this.confettiParticles.push({
        pos: new THREE.Vector3(sideX, 0.25 + Math.random() * 1.1, -1.8 - Math.random() * 1.8),
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 5.2,
          5.8 + Math.random() * 5.2,
          (Math.random() - 0.5) * 3.8
        ),
        rot: new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, 0),
        rotVel: new THREE.Vector3(
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9,
          (Math.random() - 0.5) * 9
        ),
      });
    }
    this.confettiMesh.count = total;
  }

  private spawnFireworksBurst(): void {
    this.fireworksTimer = 3.2;
    this.fireworkParticles = [];
    const total = this.fireworksMesh.instanceMatrix.count;
    const centers = [
      new THREE.Vector3(-12, 11.5, -10.5),
      new THREE.Vector3(0, 13.5, -11.5),
      new THREE.Vector3(12, 11.5, -10.5),
    ];
    for (let i = 0; i < total; i++) {
      const center = centers[i % centers.length];
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 5.5 + Math.random() * 10.5;
      this.fireworkParticles.push({
        pos: center.clone(),
        vel: new THREE.Vector3(
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.cos(phi) * speed + 2.5,
          Math.sin(phi) * Math.sin(theta) * speed * 0.65
        ),
        rot: new THREE.Euler(Math.random() * Math.PI, Math.random() * Math.PI, 0),
        rotVel: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, 0),
      });
    }
    this.fireworksMesh.count = total;
  }

  private spawnTurfSpray(origin: THREE.Vector3, count = 16): void {
    this.turfSprayTimer = 0.75;
    const maxCount = this.turfSprayMesh.instanceMatrix.count;
    for (let i = 0; i < count && this.turfSprayParticles.length < maxCount; i++) {
      this.turfSprayParticles.push({
        pos: new THREE.Vector3(
          origin.x + (Math.random() - 0.5) * 0.25,
          0.04 + Math.random() * 0.06,
          origin.z + (Math.random() - 0.5) * 0.25
        ),
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 3.8,
          2.2 + Math.random() * 3.4,
          (Math.random() - 0.5) * 3.8
        ),
        rot: new THREE.Euler(Math.random() * 3, Math.random() * 3, Math.random() * 3),
      });
    }
    this.turfSprayMesh.count = this.turfSprayParticles.length;
  }

  private updateStadiumAmbience(dt: number, elapsed: number): void {
    // Scroll perimeter LED ad boards continuously
    this.ledTex.offset.x = (this.ledTex.offset.x + dt * 0.055) % 1;

    // Gentle wind flutter on corner flags
    for (let i = 0; i < this.cornerFlags.length; i++) {
      const flag = this.cornerFlags[i];
      flag.rotation.y = Math.sin(elapsed * 5.2 + i * 1.4) * 0.28;
    }

    // Continuous chaotic stadium crowd energy (baseline chatter + flight tension + goal eruption)
    if (this.crowdCelebrateTimer > 0) {
      this.crowdCelebrateTimer = Math.max(0, this.crowdCelebrateTimer - dt);
    }

    const isGoalBurst = this.crowdCelebrateTimer > 0;
    const isFlight = this.phase === 'flight' || this.phase === 'runup';
    const baseAmp = isGoalBurst
      ? 0.09 + Math.min(1, this.crowdCelebrateTimer / 0.85) * 0.44
      : isFlight
        ? 0.14
        : 0.065;
    const speed = isGoalBurst ? 11.5 : isFlight ? 7.2 : 4.2;

    for (let i = 0; i < this.crowdBaseTransforms.length; i++) {
      const base = this.crowdBaseTransforms[i];
      const wave = Math.sin(elapsed * speed + base.phase);
      const jump = Math.max(0, wave) * baseAmp;
      const sway = Math.sin(elapsed * 3.4 + base.phase * 1.7) * (isGoalBurst ? 0.14 : 0.05);
      _dummy.position.set(base.pos.x, base.pos.y + jump, base.pos.z);
      _dummy.rotation.set(0, base.rotY, sway);
      _dummy.scale.set(1, base.scaleY, 1);
      _dummy.updateMatrix();
      this.crowdMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.crowdMesh.instanceMatrix.needsUpdate = true;

    // Chaotic photographer camera flashes around the stands
    const flashChance = isGoalBurst ? 0.36 : isFlight ? 0.18 : 0.07;
    for (let i = 0; i < this.flashPositions.length; i++) {
      if (this.flashAges[i] > 0) {
        this.flashAges[i] = Math.max(0, this.flashAges[i] - dt * 5.2);
      } else if (Math.random() < flashChance * dt * 10) {
        this.flashAges[i] = 1.0;
      }
      const s = this.flashAges[i];
      _dummy.position.copy(this.flashPositions[i]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(s > 0.05 ? s * 1.45 : 0);
      _dummy.updateMatrix();
      this.flashMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.flashMesh.instanceMatrix.needsUpdate = true;

    // Goal celebration confetti physics
    if (this.confettiTimer > 0 && this.confettiParticles.length > 0) {
      this.confettiTimer = Math.max(0, this.confettiTimer - dt);
      for (let i = 0; i < this.confettiParticles.length; i++) {
        const p = this.confettiParticles[i];
        p.vel.y -= 6.5 * dt;
        p.vel.x += Math.sin(elapsed * 6 + i) * 0.4 * dt;
        p.vel.multiplyScalar(0.992);
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < 0.04) {
          p.pos.y = 0.04;
          p.vel.set(0, 0, 0);
        }
        p.rot.x += p.rotVel.x * dt;
        p.rot.y += p.rotVel.y * dt;
        p.rot.z += p.rotVel.z * dt;
        _dummy.position.copy(p.pos);
        _dummy.rotation.copy(p.rot);
        _dummy.scale.setScalar(this.confettiTimer > 0.4 ? 1 : this.confettiTimer / 0.4);
        _dummy.updateMatrix();
        this.confettiMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.confettiMesh.instanceMatrix.needsUpdate = true;
      if (this.confettiTimer <= 0) {
        this.confettiMesh.count = 0;
      }
    }

    // Aerial stadium fireworks starburst physics
    if (this.fireworksTimer > 0 && this.fireworkParticles.length > 0) {
      this.fireworksTimer = Math.max(0, this.fireworksTimer - dt);
      const fwScale = this.fireworksTimer > 0.7 ? 1 : this.fireworksTimer / 0.7;
      for (let i = 0; i < this.fireworkParticles.length; i++) {
        const p = this.fireworkParticles[i];
        p.vel.y -= 4.2 * dt;
        p.vel.multiplyScalar(0.975);
        p.pos.addScaledVector(p.vel, dt);
        p.rot.x += p.rotVel.x * dt;
        p.rot.y += p.rotVel.y * dt;
        _dummy.position.copy(p.pos);
        _dummy.rotation.copy(p.rot);
        _dummy.scale.setScalar(Math.max(0.001, fwScale * (0.7 + (i % 3) * 0.25)));
        _dummy.updateMatrix();
        this.fireworksMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.fireworksMesh.instanceMatrix.needsUpdate = true;
      if (this.fireworksTimer <= 0) {
        this.fireworksMesh.count = 0;
        this.fireworkParticles = [];
      }
    }

    // Turf divot & grass spray particles
    if (this.turfSprayTimer > 0 && this.turfSprayParticles.length > 0) {
      this.turfSprayTimer = Math.max(0, this.turfSprayTimer - dt);
      const turfScale = this.turfSprayTimer > 0.2 ? 1 : this.turfSprayTimer / 0.2;
      for (let i = 0; i < this.turfSprayParticles.length; i++) {
        const p = this.turfSprayParticles[i];
        p.vel.y -= 13.5 * dt;
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < 0.02) {
          p.pos.y = 0.02;
          p.vel.set(0, 0, 0);
        }
        p.rot.x += dt * 7;
        p.rot.z += dt * 5;
        _dummy.position.copy(p.pos);
        _dummy.rotation.copy(p.rot);
        _dummy.scale.setScalar(Math.max(0.001, turfScale));
        _dummy.updateMatrix();
        this.turfSprayMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.turfSprayMesh.instanceMatrix.needsUpdate = true;
      if (this.turfSprayTimer <= 0) {
        this.turfSprayMesh.count = 0;
        this.turfSprayParticles = [];
      }
    }
  }

  private tick = (): void => {
    if (this.destroyed) return;
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.045);
    const elapsed = this.clock.elapsedTime;

    if (this.phase === 'ready') {
      this.spinRing.rotation.z += dt * 1.2;
      const pulse = 1 + Math.sin(elapsed * 4.2) * 0.06;
      this.aimReticle.scale.setScalar(pulse);
    } else if (this.phase === 'runup') {
      this.runupTimer += dt;
      const p = Math.min(1, this.runupTimer / this.runupDuration);
      this.animateStrikerPose(p);

      this.replayFrames.push({
        t: this.runupTimer,
        ballPos: this.ballGroup.position.clone(),
        ballQuat: this.ballMesh.quaternion.clone(),
        strikerPos: this.striker.root.position.clone(),
        strikerRotY: this.striker.root.rotation.y,
        strikerLegRot: this.striker.rightLeg.rotation.x,
        strikerBodyTilt: this.striker.bodyGroup.rotation.x,
        keeperPos: this.keeper.root.position.clone(),
        keeperRotZ: this.keeper.bodyGroup.rotation.z,
        keeperArmRot: this.keeper.leftArm.rotation.z,
        wallJumpYs: [0, 0, 0, 0, 0, 0],
        wallBodyTilts: [0, 0, 0, 0, 0, 0],
        snapped: false,
        netImpulse: false,
        exploded: false,
        onFire: false,
        impactVel: new THREE.Vector3(),
      });

      if (p >= 1) {
        this.phase = 'flight';
        this.spawnTurfSpray(this.ballGroup.position, 20);
        soundEngine.playKick(
          this.config.power,
          this.config.mode === 'knuckle',
          this.config.mode === 'power'
        );

        if (this.willCatchFire) {
          this.isOnFire = true;
          this.fireAuraMesh.visible = true;
          (this.trailLine.material as THREE.LineBasicMaterial).color.setHex(0xff5500);
          (this.trailMesh.material as THREE.MeshBasicMaterial).color.setHex(0xff6b00);
          soundEngine.playFireIgnite();
        }
      }
    } else if (this.phase === 'flight') {
      // Striker follow-through (or immediate celebration once goal is scored!)
      if (this.celebrationTimer > 0) {
        this.animateGoalCelebration(dt);
      } else {
        this.animateStrikerPose(1 + Math.min(1, this.flightState.flightTime * 2.5));
      }

      let explodedNow = false;
      const preExplodeVel = _tmpVec;
      if (
        this.willExplode &&
        !this.hasExploded &&
        this.outcome === 'flight' &&
        this.flightState.flightTime >= this.explodeAtTime
      ) {
        this.hasExploded = true;
        explodedNow = true;
        preExplodeVel.copy(this.flightState.velocity);
        this.triggerBallExplosion(this.flightState.position, preExplodeVel);
        this.ballMesh.visible = false;
        this.fireAuraMesh.visible = false;
        this.ballShadow.visible = false;
        this.flightState.velocity.set(0, 0, 0);
        this.crowdCelebrateTimer = 2.1;
        this.finishKick('exploded');
        soundEngine.playBallExplosion();
      }

      let anySnap = false;
      let anyNetImpact = false;

      if (!this.hasExploded) {
        // Sub-step physics at 480Hz for razor-sharp collision & Magnus curve fidelity up to 250 km/h
        const subSteps = 8;
        const subDt = dt / subSteps;
        const prevPos = _tmpVec.copy(this.flightState.position);

        for (let s = 0; s < subSteps; s++) {
          prevPos.copy(this.flightState.position);
          const { snapped } = stepBallPhysics(this.flightState, this.config, subDt, false);
          if (snapped) anySnap = true;
          const { netImpact } = this.checkGoalAndCollisions(prevPos);
          if (netImpact) anyNetImpact = true;
        }

        if (anySnap) {
          this.spawnSnapRing(this.flightState.position);
          soundEngine.playKnuckleSnap();
        }

        if (this.isOnFire) {
          const pulse = 1 + Math.sin(elapsed * 28) * 0.14;
          this.fireAuraMesh.scale.setScalar(pulse);
          this.fireAuraMesh.rotation.y += dt * 9;
          this.emitFireParticles(this.flightState.position, this.flightState.velocity, 5);
        }
      }

      this.updateKeeperAndWall(dt);

      // Sync visual ball & shadow
      this.ballGroup.position.copy(this.flightState.position);
      this.ballMesh.quaternion.copy(this.flightState.quaternion);
      this.ballShadow.position.set(
        this.flightState.position.x,
        0.015,
        this.flightState.position.z
      );
      const heightFade = Math.max(0.25, 1 - this.flightState.position.y * 0.14);
      this.ballShadow.scale.setScalar(0.8 + this.flightState.position.y * 0.08);
      (this.ballShadow.material as THREE.MeshBasicMaterial).opacity = 0.55 * heightFade;

      if (!this.hasExploded) {
        this.appendTrailPoint(this.flightState.position);
      }

      // Record frame for instant slow-mo replay
      this.replayFrames.push({
        t: this.runupDuration + this.flightState.flightTime,
        ballPos: this.flightState.position.clone(),
        ballQuat: this.flightState.quaternion.clone(),
        strikerPos: this.striker.root.position.clone(),
        strikerRotY: this.striker.root.rotation.y,
        strikerLegRot: this.striker.rightLeg.rotation.x,
        strikerBodyTilt: this.striker.bodyGroup.rotation.x,
        keeperPos: this.keeper.root.position.clone(),
        keeperRotZ: this.keeper.bodyGroup.rotation.z,
        keeperArmRot: this.keeper.leftArm.rotation.z,
        wallJumpYs: [...this.wallJumpYs],
        wallBodyTilts: [...this.wallFlinchTilts],
        snapped: anySnap,
        netImpulse: anyNetImpact,
        exploded: explodedNow,
        onFire: this.isOnFire,
        impactVel: explodedNow ? preExplodeVel.clone() : this.flightState.velocity.clone(),
      });

      this.callbacks.onTelemetry(this.buildTelemetry());

      if (this.outcome !== 'flight') {
        this.outcomeTimer += dt;
        if (this.outcomeTimer > 1.35) {
          this.phase = 'settled';
        }
      }
    } else if (this.phase === 'replay') {
      this.replayTimer += dt * this.replaySpeed;
      while (
        this.replayIndex < this.replayFrames.length - 1 &&
        this.replayFrames[this.replayIndex + 1].t <= this.replayTimer
      ) {
        const prevFire = this.replayFrames[this.replayIndex]?.onFire ?? false;
        this.replayIndex++;
        const f = this.replayFrames[this.replayIndex];
        if (f.t > this.runupDuration && f.onFire && !prevFire) {
          (this.trailLine.material as THREE.LineBasicMaterial).color.setHex(0xff5500);
          (this.trailMesh.material as THREE.MeshBasicMaterial).color.setHex(0xff6b00);
          soundEngine.playFireIgnite();
        }
        if (f.t > this.runupDuration && !f.exploded) {
          this.appendTrailPoint(f.ballPos);
        }
        if (f.snapped) {
          this.spawnSnapRing(f.ballPos);
          soundEngine.playKnuckleSnap();
        }
        if (f.netImpulse) {
          impulseGoalNet(this.goalRig, f.ballPos, f.impactVel);
          soundEngine.playNetSwish();
        }
        if (f.exploded) {
          this.ballMesh.visible = false;
          this.fireAuraMesh.visible = false;
          this.ballShadow.visible = false;
          this.triggerBallExplosion(f.ballPos, f.impactVel);
          soundEngine.playBallExplosion();
        }
      }

      const frame = this.replayFrames[this.replayIndex];
      if (frame) {
        this.ballGroup.position.copy(frame.ballPos);
        this.ballMesh.quaternion.copy(frame.ballQuat);
        this.ballShadow.position.set(frame.ballPos.x, 0.015, frame.ballPos.z);

        const activeReplayFire = frame.onFire && !frame.exploded;
        this.isOnFire = activeReplayFire;
        this.fireAuraMesh.visible = activeReplayFire;
        if (activeReplayFire) {
          this.fireAuraMesh.scale.setScalar(1 + Math.sin(elapsed * 24) * 0.14);
          this.emitFireParticles(frame.ballPos, frame.impactVel, 2);
        }

        this.striker.root.position.copy(frame.strikerPos);
        this.striker.root.rotation.y = frame.strikerRotY;
        this.striker.rightLeg.rotation.x = frame.strikerLegRot;
        this.striker.bodyGroup.rotation.x = frame.strikerBodyTilt;
        this.strikerShadow.position.set(frame.strikerPos.x, 0.015, frame.strikerPos.z);

        this.keeper.root.position.copy(frame.keeperPos);
        this.keeper.bodyGroup.rotation.z = frame.keeperRotZ;
        this.keeper.leftArm.rotation.z = frame.keeperArmRot;
        this.keeper.rightArm.rotation.z = -frame.keeperArmRot;
        this.keeperShadow.position.x = frame.keeperPos.x;
        for (let i = 0; i < this.config.spot.wallCount; i++) {
          this.wallPlayers[i].root.position.y = frame.wallJumpYs[i] ?? 0;
          this.wallPlayers[i].bodyGroup.rotation.x = frame.wallBodyTilts[i] ?? 0;
        }
        this.flightState.position.copy(frame.ballPos);
      }

      if (this.replayIndex >= this.replayFrames.length - 1) {
        this.phase = 'settled';
        this.callbacks.onReplayChange?.(false);
      }
    } else if (this.phase === 'settled' && this.celebrationTimer > 0) {
      this.animateGoalCelebration(dt);
    }

    stepGoalNet(this.goalRig, dt);
    this.stepSnapRings(dt);
    this.stepExplosion(dt);
    this.stepFireParticles(dt);
    this.updateStadiumAmbience(dt, elapsed);
    this.updateCamera(dt);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) return;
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

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();
    this.clearSnapRings();

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
