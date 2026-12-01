import * as THREE from 'three';
import {
  BALL_RADIUS,
  GOAL_DEPTH,
  GOAL_HALF_WIDTH,
  GOAL_HEIGHT,
  POST_RADIUS,
} from '../physics/ballPhysics';
import {
  createFootballTextures,
  createJumbotronTexture,
  createLedBoardTexture,
  createRealMadridBannerTexture,
} from './proceduralTextures';

export interface PlayerRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftShin: THREE.Group;
  rightShin: THREE.Group;
  jerseyMat: THREE.MeshStandardMaterial;
  shortsMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  sockMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  basePosition: THREE.Vector3;
  height: number;
  shoulderWidth: number;
}

export interface GoalRig {
  root: THREE.Group;
  netGeometry: THREE.BufferGeometry;
  netBasePositions: Float32Array;
  netVelocities: Float32Array;
  netDisplacements: Float32Array;
  netLinks: Uint32Array;
}

/**
 * Builds a multi-part composite Football with leather panel texture, bump relief,
 * clearcoat shell, and valve accent.
 */
export function createFootballModel(maxAnisotropy: number): {
  group: THREE.Group;
  ballMesh: THREE.Mesh;
  spinRing: THREE.Mesh;
} {
  const group = new THREE.Group();
  const { map, bumpMap } = createFootballTextures(maxAnisotropy);

  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 40, 32);
  const ballMat = new THREE.MeshPhysicalMaterial({
    map,
    bumpMap,
    bumpScale: 0.003,
    roughness: 0.22,
    metalness: 0.02,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  });
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  ballMesh.receiveShadow = true;
  group.add(ballMesh);

  // Subtle brass air-valve detail on pole
  const valveGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.006, 12);
  const valveMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.75,
    roughness: 0.25,
  });
  const valve = new THREE.Mesh(valveGeo, valveMat);
  valve.position.set(0, BALL_RADIUS - 0.001, 0);
  ballMesh.add(valve);

  // Subtle translucent spin axis ring shown during aiming
  const ringGeo = new THREE.TorusGeometry(BALL_RADIUS * 1.48, 0.007, 10, 48);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const spinRing = new THREE.Mesh(ringGeo, ringMat);
  spinRing.rotation.x = Math.PI / 2;
  group.add(spinRing);

  return { group, ballMesh, spinRing };
}

/**
 * Builds composite 8-part Goal Frame + deformable spring-mesh Net centered at (0, 0, 0).
 */
export function createGoalStructure(): GoalRig {
  const root = new THREE.Group();

  const postMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc,
    roughness: 0.22,
    metalness: 0.45,
    clearcoat: 0.55,
    clearcoatRoughness: 0.2,
  });

  const bracketMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.45,
    metalness: 0.78,
  });

  // Left & Right Upright Posts
  const postGeo = new THREE.CylinderGeometry(POST_RADIUS, POST_RADIUS, GOAL_HEIGHT, 20);
  const leftPost = new THREE.Mesh(postGeo, postMat);
  leftPost.position.set(-GOAL_HALF_WIDTH, GOAL_HEIGHT / 2, 0);
  leftPost.castShadow = true;
  root.add(leftPost);

  const rightPost = new THREE.Mesh(postGeo, postMat);
  rightPost.position.set(GOAL_HALF_WIDTH, GOAL_HEIGHT / 2, 0);
  rightPost.castShadow = true;
  root.add(rightPost);

  // Crossbar
  const crossbarLen = GOAL_HALF_WIDTH * 2 + POST_RADIUS * 2;
  const crossbarGeo = new THREE.CylinderGeometry(POST_RADIUS, POST_RADIUS, crossbarLen, 20);
  const crossbar = new THREE.Mesh(crossbarGeo, postMat);
  crossbar.rotation.z = Math.PI / 2;
  crossbar.position.set(0, GOAL_HEIGHT, 0);
  crossbar.castShadow = true;
  root.add(crossbar);

  // Corner Joint Collars
  const jointGeo = new THREE.SphereGeometry(POST_RADIUS * 1.15, 16, 16);
  [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH].forEach((x) => {
    const joint = new THREE.Mesh(jointGeo, bracketMat);
    joint.position.set(x, GOAL_HEIGHT, 0);
    root.add(joint);
  });

  // Rear Stanchions & Ground Frame
  const stanchionMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.35,
    metalness: 0.72,
  });
  const backBarGeo = new THREE.CylinderGeometry(0.032, 0.032, GOAL_HALF_WIDTH * 2, 12);
  const backGroundBar = new THREE.Mesh(backBarGeo, stanchionMat);
  backGroundBar.rotation.z = Math.PI / 2;
  backGroundBar.position.set(0, 0.032, -GOAL_DEPTH);
  root.add(backGroundBar);

  const backTopBar = new THREE.Mesh(backBarGeo, stanchionMat);
  backTopBar.rotation.z = Math.PI / 2;
  backTopBar.position.set(0, GOAL_HEIGHT - 0.12, -GOAL_DEPTH * 0.72);
  root.add(backTopBar);

  // Side support arms
  [-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH].forEach((x) => {
    const sideBottomGeo = new THREE.CylinderGeometry(0.032, 0.032, GOAL_DEPTH, 12);
    const sideBottom = new THREE.Mesh(sideBottomGeo, stanchionMat);
    sideBottom.rotation.x = Math.PI / 2;
    sideBottom.position.set(x, 0.032, -GOAL_DEPTH / 2);
    root.add(sideBottom);

    const curve = new THREE.LineCurve3(
      new THREE.Vector3(x, GOAL_HEIGHT, 0),
      new THREE.Vector3(x, GOAL_HEIGHT - 0.12, -GOAL_DEPTH * 0.72)
    );
    const topArmGeo = new THREE.TubeGeometry(curve, 4, 0.028, 10, false);
    const topArm = new THREE.Mesh(topArmGeo, stanchionMat);
    root.add(topArm);

    const slantCurve = new THREE.LineCurve3(
      new THREE.Vector3(x, GOAL_HEIGHT - 0.12, -GOAL_DEPTH * 0.72),
      new THREE.Vector3(x, 0.032, -GOAL_DEPTH)
    );
    const slantGeo = new THREE.TubeGeometry(slantCurve, 4, 0.028, 10, false);
    const slant = new THREE.Mesh(slantGeo, stanchionMat);
    root.add(slant);
  });

  // Dynamic Deformable Net (Back + Top + Left + Right panels merged into a single spring mesh)
  // Build custom grid buffer geometry for the back, top, left, and right panels
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const pinned: number[] = []; // 1 = pinned to frame, 0 = free to ripple
  const links: number[] = []; // coupled neighbor spring pairs

  const addGridPanel = (
    cols: number,
    rows: number,
    getPos: (u: number, v: number) => [number, number, number],
    isPinned: (c: number, r: number) => boolean
  ) => {
    const baseIdx = positions.length / 3;
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const v = r / rows;
        const [x, y, z] = getPos(u, v);
        positions.push(x, y, z);
        uvs.push(u * cols * 0.45, v * rows * 0.45);
        pinned.push(isPinned(c, r) ? 1 : 0);

        const cur = baseIdx + r * (cols + 1) + c;
        if (c > 0) links.push(cur, cur - 1);
        if (r > 0) links.push(cur, cur - (cols + 1));
      }
    }
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = baseIdx + r * (cols + 1) + c;
        const b = a + 1;
        const d = a + (cols + 1);
        const e = d + 1;
        indices.push(a, b, d, b, e, d);
      }
    }
  };

  // Back net panel (slopes gently down to -GOAL_DEPTH)
  addGridPanel(
    24,
    12,
    (u, v) => {
      const x = THREE.MathUtils.lerp(-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH, u);
      const y = THREE.MathUtils.lerp(0.04, GOAL_HEIGHT - 0.12, v);
      const z = THREE.MathUtils.lerp(-GOAL_DEPTH, -GOAL_DEPTH * 0.72, v);
      return [x, y, z];
    },
    (c, r) => c === 0 || c === 24 || r === 0 || r === 12
  );

  // Top roof net panel
  addGridPanel(
    24,
    8,
    (u, v) => {
      const x = THREE.MathUtils.lerp(-GOAL_HALF_WIDTH, GOAL_HALF_WIDTH, u);
      const y = THREE.MathUtils.lerp(GOAL_HEIGHT, GOAL_HEIGHT - 0.12, v);
      const z = THREE.MathUtils.lerp(-0.04, -GOAL_DEPTH * 0.72, v);
      return [x, y, z];
    },
    (c, r) => c === 0 || c === 24 || r === 0 || r === 8
  );

  // Left side net panel
  addGridPanel(
    8,
    12,
    (u, v) => {
      const x = -GOAL_HALF_WIDTH + 0.02;
      const y = THREE.MathUtils.lerp(0.04, GOAL_HEIGHT - 0.12 * u, v);
      const z = THREE.MathUtils.lerp(-0.04, v > 0.85 ? -GOAL_DEPTH * 0.72 : -GOAL_DEPTH, u);
      return [x, y, z];
    },
    (c, r) => c === 0 || c === 8 || r === 0 || r === 12
  );

  // Right side net panel
  addGridPanel(
    8,
    12,
    (u, v) => {
      const x = GOAL_HALF_WIDTH - 0.02;
      const y = THREE.MathUtils.lerp(0.04, GOAL_HEIGHT - 0.12 * u, v);
      const z = THREE.MathUtils.lerp(-0.04, v > 0.85 ? -GOAL_DEPTH * 0.72 : -GOAL_DEPTH, u);
      return [x, y, z];
    },
    (c, r) => c === 0 || c === 8 || r === 0 || r === 12
  );

  const netGeometry = new THREE.BufferGeometry();
  const posArr = new Float32Array(positions);
  netGeometry.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  netGeometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  netGeometry.setAttribute('pinned', new THREE.BufferAttribute(new Float32Array(pinned), 1));
  netGeometry.setIndex(indices);
  netGeometry.computeVertexNormals();

  // Procedural diamond-weave stadium net cord texture
  const netCanvas = document.createElement('canvas');
  netCanvas.width = 64;
  netCanvas.height = 64;
  const nCtx = netCanvas.getContext('2d')!;
  nCtx.clearRect(0, 0, 64, 64);
  nCtx.strokeStyle = 'rgba(248, 250, 252, 0.94)';
  nCtx.lineWidth = 3.5;
  nCtx.beginPath();
  nCtx.moveTo(32, 0);
  nCtx.lineTo(64, 32);
  nCtx.lineTo(32, 64);
  nCtx.lineTo(0, 32);
  nCtx.closePath();
  nCtx.stroke();

  const netTex = new THREE.CanvasTexture(netCanvas);
  netTex.wrapS = THREE.RepeatWrapping;
  netTex.wrapT = THREE.RepeatWrapping;
  netTex.colorSpace = THREE.SRGBColorSpace;

  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    alphaTest: 0.12,
    opacity: 0.82,
    side: THREE.DoubleSide,
    roughness: 0.72,
    depthWrite: false,
  });

  const netMesh = new THREE.Mesh(netGeometry, netMat);
  root.add(netMesh);

  return {
    root,
    netGeometry,
    netBasePositions: new Float32Array(posArr),
    netVelocities: new Float32Array(posArr.length),
    netDisplacements: new Float32Array(posArr.length),
    netLinks: new Uint32Array(links),
  };
}

export function impulseGoalNet(
  goal: GoalRig,
  impactPos: THREE.Vector3,
  impactVel: THREE.Vector3,
  strength = 1.0
): void {
  const base = goal.netBasePositions;
  const vel = goal.netVelocities;
  const disp = goal.netDisplacements;
  const count = base.length / 3;
  const pinnedAttr = goal.netGeometry.attributes.pinned as THREE.BufferAttribute;

  for (let i = 0; i < count; i++) {
    if (pinnedAttr.getX(i) > 0.5) continue;
    const vx = base[i * 3] + disp[i * 3];
    const vy = base[i * 3 + 1] + disp[i * 3 + 1];
    const vz = base[i * 3 + 2] + disp[i * 3 + 2];

    const dx = vx - impactPos.x;
    const dy = vy - impactPos.y;
    const dz = vz - impactPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < 2.8) {
      const falloff = Math.exp(-distSq * 1.75) * strength;
      vel[i * 3] += impactVel.x * 0.34 * falloff;
      vel[i * 3 + 1] += impactVel.y * 0.28 * falloff;
      vel[i * 3 + 2] += impactVel.z * 0.48 * falloff;
    }
  }
}

/**
 * Realistic soft-body ball-to-net pocket interaction:
 * stretches the net outward, applies tension & fabric drag to catch the ball naturally.
 */
export function interactBallWithNet(
  goal: GoalRig,
  ballPos: THREE.Vector3,
  ballVel: THREE.Vector3,
  dt: number
): boolean {
  let impacted = false;

  // Back sloped net Z boundary as function of ball Y
  const heightNorm = THREE.MathUtils.clamp(ballPos.y / GOAL_HEIGHT, 0, 1);
  const backPlaneZ = THREE.MathUtils.lerp(-GOAL_DEPTH, -GOAL_DEPTH * 0.72, heightNorm);
  const maxStretch = 0.52;

  // 1. Back net pocket
  if (ballPos.z < backPlaneZ + BALL_RADIUS + 0.08) {
    const penetration = backPlaneZ + BALL_RADIUS + 0.08 - ballPos.z;
    if (ballVel.z < -0.6) {
      impacted = true;
      impulseGoalNet(goal, ballPos, ballVel, 0.85);
    }
    // Elastic fabric restoring force + heavy cloth damping
    const springK = 115;
    ballVel.z += springK * Math.min(penetration, maxStretch) * dt;
    ballVel.multiplyScalar(Math.exp(-5.8 * dt));
    if (ballPos.z < backPlaneZ - maxStretch) {
      ballPos.z = backPlaneZ - maxStretch;
      ballVel.z = Math.max(0.4, -ballVel.z * 0.25);
    }
  }

  // 2. Side nets (left & right)
  const sideLimit = GOAL_HALF_WIDTH - BALL_RADIUS - 0.06;
  if (Math.abs(ballPos.x) > sideLimit) {
    const sign = Math.sign(ballPos.x);
    const penetration = Math.abs(ballPos.x) - sideLimit;
    if (ballVel.x * sign > 0.6) {
      impacted = true;
      impulseGoalNet(goal, ballPos, ballVel, 0.75);
    }
    ballVel.x -= sign * 110 * Math.min(penetration, 0.4) * dt;
    ballVel.multiplyScalar(Math.exp(-4.5 * dt));
    if (Math.abs(ballPos.x) > GOAL_HALF_WIDTH + 0.22) {
      ballPos.x = sign * (GOAL_HALF_WIDTH + 0.22);
      ballVel.x = -sign * Math.abs(ballVel.x) * 0.22;
    }
  }

  // 3. Top roof net
  const roofLimit = GOAL_HEIGHT - BALL_RADIUS - 0.08;
  if (ballPos.y > roofLimit) {
    const penetration = ballPos.y - roofLimit;
    if (ballVel.y > 0.6) {
      impacted = true;
      impulseGoalNet(goal, ballPos, ballVel, 0.75);
    }
    ballVel.y -= 110 * Math.min(penetration, 0.35) * dt;
    ballVel.multiplyScalar(Math.exp(-4.0 * dt));
    if (ballPos.y > GOAL_HEIGHT + 0.2) {
      ballPos.y = GOAL_HEIGHT + 0.2;
      ballVel.y = -Math.abs(ballVel.y) * 0.22;
    }
  }

  return impacted;
}

export function stepGoalNet(goal: GoalRig, dt: number): void {
  const posAttr = goal.netGeometry.attributes.position as THREE.BufferAttribute;
  const arr = posAttr.array as Float32Array;
  const base = goal.netBasePositions;
  const vel = goal.netVelocities;
  const disp = goal.netDisplacements;
  const links = goal.netLinks;
  const pinnedAttr = goal.netGeometry.attributes.pinned as THREE.BufferAttribute;

  // 1. Propagate cloth wave tension across neighboring mesh links
  const neighborStiffness = 135;
  for (let l = 0; l < links.length; l += 2) {
    const a = links[l];
    const b = links[l + 1];
    const aPinned = pinnedAttr.getX(a) > 0.5;
    const bPinned = pinnedAttr.getX(b) > 0.5;
    if (aPinned && bPinned) continue;

    const a3 = a * 3;
    const b3 = b * 3;
    for (let k = 0; k < 3; k++) {
      const diff = disp[b3 + k] - disp[a3 + k];
      if (Math.abs(diff) > 0.0005) {
        const force = diff * neighborStiffness * dt;
        if (!aPinned) vel[a3 + k] += force;
        if (!bPinned) vel[b3 + k] -= force;
      }
    }
  }

  // 2. Integrate anchor springs & damping
  let dirty = false;
  const anchorStiffness = 56;
  const damping = 4.6;

  for (let i = 0; i < arr.length; i += 3) {
    const idx = i / 3;
    if (pinnedAttr.getX(idx) > 0.5) continue;

    for (let k = 0; k < 3; k++) {
      const d = disp[i + k];
      const v = vel[i + k];
      if (Math.abs(d) > 0.0004 || Math.abs(v) > 0.0004) {
        const accel = -anchorStiffness * d - damping * v;
        vel[i + k] = v + accel * dt;
        disp[i + k] = THREE.MathUtils.clamp(d + vel[i + k] * dt, -0.78, 0.78);
        arr[i + k] = base[i + k] + disp[i + k];
        dirty = true;
      }
    }
  }

  if (dirty) {
    posAttr.needsUpdate = true;
  }
}

/**
 * Builds an articulated 11-part 3D Player Rig (Goalkeeper or Wall Defender)
 * pivoted cleanly at bottom-center (0, 0, 0).
 */
export function createPlayerModel(options: {
  jerseyColor: number;
  shortsColor: number;
  skinColor: number;
  hairColor?: number;
  isKeeper?: boolean;
  scale?: number;
}): PlayerRig {
  const {
    jerseyColor,
    shortsColor,
    skinColor,
    hairColor = 0x1c1917,
    isKeeper = false,
    scale = 1.0,
  } = options;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  bodyGroup.position.set(0, 0.92, 0); // hip center
  root.add(bodyGroup);

  const jerseyMat = new THREE.MeshStandardMaterial({
    color: jerseyColor,
    roughness: 0.72,
    metalness: 0.04,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: shortsColor,
    roughness: 0.78,
    metalness: 0.03,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.55,
    metalness: 0.02,
  });
  const sockMat = new THREE.MeshStandardMaterial({
    color: isKeeper ? 0x0f172a : jerseyColor,
    roughness: 0.8,
  });
  const cleatMat = new THREE.MeshStandardMaterial({
    color: isKeeper ? 0xf59e0b : 0x111827,
    roughness: 0.32,
    metalness: 0.18,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.42,
    metalness: 0.05,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: 0.85,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: isKeeper ? 0x111827 : 0xd4af37,
    roughness: 0.48,
    metalness: 0.25,
  });

  // Torso (Jersey + Collar Trim + Athletic Chest Band)
  const torsoGeo = new THREE.CapsuleGeometry(0.18, 0.34, 6, 12);
  const torso = new THREE.Mesh(torsoGeo, jerseyMat);
  torso.scale.set(1.18, 1.0, 0.76);
  torso.position.set(0, 0.28, 0);
  torso.castShadow = true;
  bodyGroup.add(torso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.018, 8, 18), trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.56, 0.01);
  bodyGroup.add(collar);

  const chestBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.186, 0.184, 0.055, 14),
    trimMat
  );
  chestBand.scale.set(1.18, 1.0, 0.77);
  chestBand.position.set(0, 0.36, 0);
  bodyGroup.add(chestBand);

  // Pelvis / Shorts block + hem stripe
  const pelvisGeo = new THREE.CylinderGeometry(0.16, 0.18, 0.16, 12);
  const pelvis = new THREE.Mesh(pelvisGeo, shortsMat);
  pelvis.scale.set(1.1, 1.0, 0.82);
  pelvis.position.set(0, 0.02, 0);
  pelvis.castShadow = true;
  bodyGroup.add(pelvis);

  // Head Group with sculpted hair & subtle eye/brow detail
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.64, 0);
  bodyGroup.add(headGroup);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.08, 10), skinMat);
  neck.position.set(0, -0.02, 0);
  headGroup.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 16, 14), skinMat);
  head.position.set(0, 0.1, 0);
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.121, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.set(0, 0.115, -0.012);
  headGroup.add(hair);

  // Facial brow & eye accents for celebration close-ups
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });
  [-0.038, 0.038].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), eyeMat);
    eye.position.set(ex, 0.11, 0.104);
    headGroup.add(eye);
  });

  // Helper for Arms
  const buildArm = (side: -1 | 1): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.26, 0.48, 0);

    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.16, 4, 8), jerseyMat);
    sleeve.position.set(0, -0.1, 0);
    sleeve.castShadow = true;
    armPivot.add(sleeve);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.059, 0.059, 0.026, 10), trimMat);
    cuff.position.set(0, -0.19, 0);
    armPivot.add(cuff);

    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.22, 4, 8), skinMat);
    forearm.position.set(0, -0.32, 0);
    forearm.castShadow = true;
    armPivot.add(forearm);

    if (isKeeper) {
      const strap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.049, 0.047, 0.045, 10),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 })
      );
      strap.position.set(0, -0.41, 0);
      armPivot.add(strap);

      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.135, 0.065), gloveMat);
      glove.position.set(0, -0.49, 0.01);
      glove.castShadow = true;
      armPivot.add(glove);
    } else {
      if (side === -1) {
        const armband = new THREE.Mesh(
          new THREE.CylinderGeometry(0.061, 0.061, 0.04, 10),
          new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.45 })
        );
        armband.position.set(0, -0.13, 0);
        armPivot.add(armband);
      }
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
      hand.position.set(0, -0.46, 0);
      armPivot.add(hand);
    }

    bodyGroup.add(armPivot);
    return armPivot;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Helper for Articulated Legs (Hip + Knee Joint for Realistic Knee Slides & Strides)
  const buildLeg = (side: -1 | 1): { hip: THREE.Group; knee: THREE.Group } => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.105, -0.04, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.24, 4, 10), shortsMat);
    thigh.position.set(0, -0.18, 0);
    thigh.castShadow = true;
    legPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.35, 0);
    legPivot.add(kneePivot);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.34, 4, 10), sockMat);
    shin.position.set(0, -0.19, 0);
    shin.castShadow = true;
    kneePivot.add(shin);

    const sockTop = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 10), trimMat);
    sockTop.position.set(0, -0.03, 0);
    kneePivot.add(sockTop);

    const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.22), cleatMat);
    cleat.position.set(0, -0.48, 0.045);
    cleat.castShadow = true;
    kneePivot.add(cleat);

    const sole = new THREE.Mesh(
      new THREE.BoxGeometry(0.104, 0.018, 0.226),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4, metalness: 0.2 })
    );
    sole.position.set(0, -0.52, 0.045);
    kneePivot.add(sole);

    bodyGroup.add(legPivot);
    return { hip: legPivot, knee: kneePivot };
  };

  const leftLegParts = buildLeg(-1);
  const rightLegParts = buildLeg(1);

  root.scale.setScalar(scale);

  return {
    root,
    bodyGroup,
    headGroup,
    leftArm,
    rightArm,
    leftLeg: leftLegParts.hip,
    rightLeg: rightLegParts.hip,
    leftShin: leftLegParts.knee,
    rightShin: rightLegParts.knee,
    jerseyMat,
    shortsMat,
    skinMat,
    sockMat,
    hairMat,
    basePosition: new THREE.Vector3(),
    height: 1.84 * scale,
    shoulderWidth: 0.56 * scale,
  };
}

/**
 * Creates a crisp overhead floating nameplate sprite for the goalkeeper or kicker.
 */
export function createPlayerNameplate(label: string, accentHex = '#f59e0b'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 76;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Dark rounded card backing
  ctx.fillStyle = 'rgba(7, 11, 18, 0.86)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(12, 10, 360, 56, 12);
  ctx.fill();
  ctx.stroke();

  // Accent bar on bottom edge
  ctx.fillStyle = accentHex;
  ctx.fillRect(36, 61, 312, 4);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, canvas.width / 2, 38);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.65, 0.34, 1);
  return sprite;
}

/**
 * Builds a bright sunny daytime stadium bowl with sky dome, LED boards, floodlight towers, and instanced crowd.
 */
export function createStadiumEnvironment(maxAnisotropy: number): {
  group: THREE.Group;
  crowdMesh: THREE.InstancedMesh;
  crowdBaseTransforms: Array<{ pos: THREE.Vector3; rotY: number; scaleY: number; phase: number }>;
  flashMesh: THREE.InstancedMesh;
  flashPositions: THREE.Vector3[];
  confettiMesh: THREE.InstancedMesh;
  fireworksMesh: THREE.InstancedMesh;
  cornerFlags: THREE.Mesh[];
  ledTex: THREE.CanvasTexture;
} {
  const group = new THREE.Group();

  // 0. Daytime Sky Dome with crisp blue zenith, warm horizon, afternoon sun halo, and soft clouds
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 1024;
  skyCanvas.height = 512;
  const sCtx = skyCanvas.getContext('2d')!;
  const skyGrad = sCtx.createLinearGradient(0, 0, 0, 512);
  skyGrad.addColorStop(0.0, '#1863cc');
  skyGrad.addColorStop(0.32, '#4ba8f2');
  skyGrad.addColorStop(0.54, '#a2d9fb');
  skyGrad.addColorStop(1.0, '#dff2fe');
  sCtx.fillStyle = skyGrad;
  sCtx.fillRect(0, 0, 1024, 512);

  // Soft warm afternoon sun bloom in upper-right sky
  const sunGlow = sCtx.createRadialGradient(690, 128, 6, 690, 128, 120);
  sunGlow.addColorStop(0, 'rgba(255, 252, 232, 0.92)');
  sunGlow.addColorStop(0.22, 'rgba(255, 240, 195, 0.42)');
  sunGlow.addColorStop(1, 'rgba(255, 240, 195, 0)');
  sCtx.fillStyle = sunGlow;
  sCtx.beginPath();
  sCtx.arc(690, 128, 120, 0, Math.PI * 2);
  sCtx.fill();

  // Wispy daylight cumulus clouds along upper-horizon band
  for (let i = 0; i < 48; i++) {
    const cx = Math.random() * 1024;
    const cy = 112 + Math.random() * 130;
    const rx = 45 + Math.random() * 98;
    const ry = 14 + Math.random() * 26;
    const cg = sCtx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cg.addColorStop(0, 'rgba(255, 255, 255, 0.46)');
    cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    sCtx.fillStyle = cg;
    sCtx.beginPath();
    sCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    sCtx.fill();
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(148, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
  );
  skyDome.position.set(0, 0, 20);
  group.add(skyDome);

  // 1. Extended sunlit turf apron surrounding pitch so there's zero floating void
  const apronGeo = new THREE.PlaneGeometry(180, 180);
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x1c5e30,
    roughness: 0.9,
    metalness: 0.0,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -0.02, 22);
  apron.receiveShadow = true;
  group.add(apron);

  // 2. Perimeter LED Advertising Boards along goal end & wings
  const ledTex = createLedBoardTexture(maxAnisotropy);
  const ledMat = new THREE.MeshStandardMaterial({
    map: ledTex,
    emissive: 0x0f3b2a,
    emissiveMap: ledTex,
    emissiveIntensity: 0.42,
    roughness: 0.35,
  });

  const backLed = new THREE.Mesh(new THREE.BoxGeometry(68, 1.05, 0.35), ledMat);
  backLed.position.set(0, 0.525, -4.6);
  group.add(backLed);

  [-36.5, 36.5].forEach((x) => {
    const sideLed = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.05, 68), ledMat);
    sideLed.position.set(x, 0.525, 29);
    group.add(sideLed);
  });

  // 3. Multi-tier Stadium Grandstands (Sunlit concrete & steel roof)
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x5c6b7e,
    roughness: 0.85,
    metalness: 0.08,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.5,
    metalness: 0.42,
  });

  // Behind-goal stand + steel roof trusses & overhead stadium Jumbotron
  for (let tier = 0; tier < 2; tier++) {
    const stand = new THREE.Mesh(new THREE.BoxGeometry(82, 6.5, 10), concreteMat);
    stand.position.set(0, 3.2 + tier * 5.6, -12 - tier * 8.5);
    stand.rotation.x = 0.22;
    group.add(stand);
  }
  const northRoof = new THREE.Mesh(new THREE.BoxGeometry(86, 0.9, 20), roofMat);
  northRoof.position.set(0, 17.5, -18);
  northRoof.rotation.x = 0.08;
  group.add(northRoof);

  // Cantilevered steel roof ribs along North Stand
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.35,
    metalness: 0.72,
  });
  for (let tx = -36; tx <= 36; tx += 12) {
    const truss = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.7, 21), trussMat);
    truss.position.set(tx, 16.95, -18);
    truss.rotation.x = 0.08;
    group.add(truss);
  }

  // Overhead Stadium Jumbotron Screen
  const jumboTex = createJumbotronTexture(maxAnisotropy);
  const jumboMat = new THREE.MeshStandardMaterial({
    map: jumboTex,
    emissive: 0x0f172a,
    emissiveMap: jumboTex,
    emissiveIntensity: 0.55,
    roughness: 0.28,
  });
  const jumboGroup = new THREE.Group();
  jumboGroup.position.set(0, 14.3, -15.6);
  const jumboHousing = new THREE.Mesh(new THREE.BoxGeometry(20.6, 4.9, 0.55), roofMat);
  const jumboScreen = new THREE.Mesh(new THREE.PlaneGeometry(19.8, 4.4), jumboMat);
  jumboScreen.position.z = 0.3;
  jumboGroup.add(jumboHousing, jumboScreen);
  group.add(jumboGroup);

  // Real Madrid Stadium Banners (Grandstand Fascia + Flanking Goal-End Wings)
  const rmTex = createRealMadridBannerTexture(maxAnisotropy);
  const rmMat = new THREE.MeshStandardMaterial({
    map: rmTex,
    roughness: 0.42,
    metalness: 0.08,
  });
  const rmFrameMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.3,
    metalness: 0.65,
  });

  // Grand upper-tier fascia banner directly visible behind the goal
  const mainBannerGroup = new THREE.Group();
  mainBannerGroup.position.set(0, 7.2, -14.2);
  const mainBannerBack = new THREE.Mesh(new THREE.BoxGeometry(28.4, 3.1, 0.24), rmFrameMat);
  const mainBannerFace = new THREE.Mesh(new THREE.PlaneGeometry(27.8, 2.75), rmMat);
  mainBannerFace.position.z = 0.14;
  mainBannerGroup.add(mainBannerBack, mainBannerFace);
  group.add(mainBannerGroup);

  // Left & Right pitch-side Real Madrid supporter banners
  [-14.5, 14.5].forEach((bx) => {
    const wingBanner = new THREE.Group();
    wingBanner.position.set(bx, 1.9, -5.2);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.55, 0.18), rmFrameMat);
    const face = new THREE.Mesh(new THREE.PlaneGeometry(10.0, 1.35), rmMat);
    face.position.z = 0.11;
    wingBanner.add(frame, face);
    group.add(wingBanner);
  });

  // Corner Flags at goal-line touchline intersections (+-34, 0, 0)
  const cornerFlags: THREE.Mesh[] = [];
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3, metalness: 0.2 });
  const flagMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });
  [-34, 34].forEach((fx) => {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 1.5, 8), poleMat);
    pole.position.set(fx, 0.75, 0);
    group.add(pole);

    const pennant = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28, 4, 1), flagMat);
    pennant.position.set(fx + (fx < 0 ? 0.22 : -0.22), 1.34, 0);
    group.add(pennant);
    cornerFlags.push(pennant);
  });

  // Broadcast camera rigs & tripods behind goal line
  const camBodyMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.6 });
  [-11.2, 11.2].forEach((cx) => {
    const tripod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.28, 1.15, 6), trussMat);
    tripod.position.set(cx, 0.58, -3.2);
    const camHead = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.56), camBodyMat);
    camHead.position.set(cx, 1.24, -3.2);
    group.add(tripod, camHead);
  });

  // Side stands
  [-46, 46].forEach((x) => {
    const sideStand = new THREE.Mesh(new THREE.BoxGeometry(12, 8.5, 86), concreteMat);
    sideStand.position.set(x, 4.2, 26);
    sideStand.rotation.z = x < 0 ? -0.24 : 0.24;
    group.add(sideStand);

    const sideRoof = new THREE.Mesh(new THREE.BoxGeometry(16, 0.9, 88), roofMat);
    sideRoof.position.set(x * 1.02, 16.5, 26);
    group.add(sideRoof);
  });

  // 4. Four Towering Stadium Floodlight Pylons (daytime subtle sheen)
  const pylonMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.45,
    metalness: 0.68,
  });
  const lampEmissiveMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    emissive: 0xfff8e7,
    emissiveIntensity: 0.22,
    roughness: 0.2,
  });

  const pylonCoords: Array<[number, number]> = [
    [-42, -14],
    [42, -14],
    [-44, 54],
    [44, 54],
  ];
  pylonCoords.forEach(([px, pz]) => {
    const pylonGroup = new THREE.Group();
    pylonGroup.position.set(px, 0, pz);

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 29, 10), pylonMat);
    mast.position.set(0, 14.5, 0);
    pylonGroup.add(mast);

    const head = new THREE.Mesh(new THREE.BoxGeometry(6.2, 3.1, 0.8), pylonMat);
    head.position.set(0, 29.2, 0);
    head.lookAt(0, 0, 12);
    pylonGroup.add(head);

    const lampFace = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.5), lampEmissiveMat);
    lampFace.position.set(0, 0, 0.42);
    head.add(lampFace);

    group.add(pylonGroup);
  });

  // 5. Instanced Crowd Spectators (1,600 fans across stands)
  const fanGeo = new THREE.CapsuleGeometry(0.21, 0.36, 4, 6);
  const fanMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  });
  const fanCount = 1500;
  const crowdMesh = new THREE.InstancedMesh(fanGeo, fanMat, fanCount);
  crowdMesh.frustumCulled = false;

  const palette = [
    new THREE.Color(0x10b981),
    new THREE.Color(0xf8fafc),
    new THREE.Color(0x1e293b),
    new THREE.Color(0xef4444),
    new THREE.Color(0xf59e0b),
    new THREE.Color(0x38bdf8),
  ];

  const crowdBaseTransforms: Array<{
    pos: THREE.Vector3;
    rotY: number;
    scaleY: number;
    phase: number;
  }> = [];
  const dummy = new THREE.Object3D();

  for (let i = 0; i < fanCount; i++) {
    let x = 0;
    let y = 1.5;
    let z = -8;
    let rotY = 0;

    if (i < 750) {
      // North behind-goal stand
      const row = Math.floor(Math.random() * 14);
      x = THREE.MathUtils.randFloat(-38, 38);
      y = 1.8 + row * 0.78;
      z = -7.8 - row * 1.15;
      rotY = 0;
    } else if (i < 1125) {
      // West stand
      const row = Math.floor(Math.random() * 10);
      x = -41 - row * 1.1;
      y = 2.0 + row * 0.75;
      z = THREE.MathUtils.randFloat(-4, 52);
      rotY = Math.PI / 2;
    } else {
      // East stand
      const row = Math.floor(Math.random() * 10);
      x = 41 + row * 1.1;
      y = 2.0 + row * 0.75;
      z = THREE.MathUtils.randFloat(-4, 52);
      rotY = -Math.PI / 2;
    }

    const scaleY = THREE.MathUtils.randFloat(0.88, 1.14);
    const pos = new THREE.Vector3(x, y, z);
    crowdBaseTransforms.push({
      pos,
      rotY,
      scaleY,
      phase: Math.random() * Math.PI * 2,
    });

    dummy.position.copy(pos);
    dummy.rotation.set(0, rotY, 0);
    dummy.scale.set(1, scaleY, 1);
    dummy.updateMatrix();
    crowdMesh.setMatrixAt(i, dummy.matrix);

    const tint = palette[Math.floor(Math.random() * palette.length)].clone();
    tint.offsetHSL(0, 0, (Math.random() - 0.5) * 0.12);
    crowdMesh.setColorAt(i, tint);
  }
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  crowdMesh.computeBoundingSphere();

  group.add(crowdMesh);

  // 6. Stadium Photographer Camera Flashes across stands
  const flashGeo = new THREE.SphereGeometry(0.28, 6, 6);
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const flashCount = 72;
  const flashMesh = new THREE.InstancedMesh(flashGeo, flashMat, flashCount);
  flashMesh.frustumCulled = false;
  const flashPositions: THREE.Vector3[] = [];
  for (let i = 0; i < flashCount; i++) {
    const pick = crowdBaseTransforms[Math.floor(Math.random() * crowdBaseTransforms.length)];
    const fp = pick.pos.clone().add(new THREE.Vector3(0, 0.55, 0.35));
    flashPositions.push(fp);
    dummy.position.copy(fp);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    flashMesh.setMatrixAt(i, dummy.matrix);
  }
  flashMesh.instanceMatrix.needsUpdate = true;
  group.add(flashMesh);

  // 7. Goal Celebration Pyro & Confetti Burst (behind goal line)
  const confGeo = new THREE.BoxGeometry(0.14, 0.14, 0.04);
  const confMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
  });
  const confCount = 160;
  const confettiMesh = new THREE.InstancedMesh(confGeo, confMat, confCount);
  confettiMesh.frustumCulled = false;
  confettiMesh.count = 0;
  const confColors = [
    new THREE.Color(0x10b981),
    new THREE.Color(0xf59e0b),
    new THREE.Color(0xf8fafc),
    new THREE.Color(0x38bdf8),
  ];
  for (let i = 0; i < confCount; i++) {
    confettiMesh.setColorAt(i, confColors[i % confColors.length]);
  }
  if (confettiMesh.instanceColor) confettiMesh.instanceColor.needsUpdate = true;
  group.add(confettiMesh);

  // 8. Aerial Stadium Goal Fireworks Starburst Mesh
  const fwGeo = new THREE.OctahedronGeometry(0.24, 0);
  const fwMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
  });
  const fwCount = 120;
  const fireworksMesh = new THREE.InstancedMesh(fwGeo, fwMat, fwCount);
  fireworksMesh.frustumCulled = false;
  fireworksMesh.count = 0;
  const fwColors = [
    new THREE.Color(0xfbbf24),
    new THREE.Color(0xf8fafc),
    new THREE.Color(0x34d399),
    new THREE.Color(0x38bdf8),
  ];
  for (let i = 0; i < fwCount; i++) {
    fireworksMesh.setColorAt(i, fwColors[i % fwColors.length]);
  }
  if (fireworksMesh.instanceColor) fireworksMesh.instanceColor.needsUpdate = true;
  group.add(fireworksMesh);

  return {
    group,
    crowdMesh,
    crowdBaseTransforms,
    flashMesh,
    flashPositions,
    confettiMesh,
    fireworksMesh,
    cornerFlags,
    ledTex,
  };
}
