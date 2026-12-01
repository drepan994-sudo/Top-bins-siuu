import * as THREE from 'three';
import { KickConfig } from '../types/game';

export const BALL_RADIUS = 0.11;
export const BALL_MASS = 0.43;
export const AIR_DENSITY = 1.225;
export const GRAVITY = 9.81;
export const CROSS_SECTION = Math.PI * BALL_RADIUS * BALL_RADIUS;

// Goal geometry centered at x=0, z=0, mouth facing +Z
export const GOAL_HALF_WIDTH = 3.66; // 7.32m total width
export const GOAL_HEIGHT = 2.44;
export const POST_RADIUS = 0.06;
export const GOAL_DEPTH = 2.25;

export interface KnucklePulse {
  tStart: number;
  duration: number;
  impulseX: number;
  impulseY: number;
  triggered: boolean;
}

export interface BallFlightState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  flightTime: number;
  initialLaunchDir: THREE.Vector3;
  straightBaselineX: number;
  maxLateralBend: number;
  maxVerticalDip: number;
  knuckleSnaps: number;
  knuckleSeed: number;
  knucklePulses: KnucklePulse[];
  lastFlutterSign: number;
  seamAngle: number;
  hasHitPost: boolean;
  hasCrossedGoalLine: boolean;
  inNet: boolean;
}

const _vRel = new THREE.Vector3();
const _dragForce = new THREE.Vector3();
const _magnusForce = new THREE.Vector3();
const _vortexForce = new THREE.Vector3();
const _netForce = new THREE.Vector3();
const _deltaQuat = new THREE.Quaternion();
const _spinAxis = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);

/**
 * Computes initial velocity & spin vector from KickConfig.
 * Goal center is at (0, 0, 0); ball starts at (spot.xOffsetMeters, BALL_RADIUS, spot.distanceMeters).
 */
export function computeInitialKickVectors(config: KickConfig): {
  startPos: THREE.Vector3;
  velocity: THREE.Vector3;
  angularVelocity: THREE.Vector3;
  launchSpeedMs: number;
  spinRpm: number;
} {
  const startPos = new THREE.Vector3(
    config.spot.xOffsetMeters,
    BALL_RADIUS,
    config.spot.distanceMeters
  );

  // Base direction points from ball spot toward goal center (0, 0, 0)
  const toGoal = new THREE.Vector3(-startPos.x, 0, -startPos.z).normalize();
  const baseYaw = Math.atan2(toGoal.x, toGoal.z); // angle in XZ plane (roughly PI)

  // Apply user aim yaw (negative = left on screen, positive = right on screen)
  // Looking toward -Z: rotating right (+X) decreases yaw angle from PI toward PI - delta
  const yawRad = THREE.MathUtils.degToRad(config.aimYawDeg);
  const pitchRad = THREE.MathUtils.degToRad(config.aimPitchDeg);
  const finalYaw = baseYaw - yawRad;

  // Map power (0.35..1.0) to blistering 170–250 km/h ranges depending on shot type
  let minSpeedMs = 38.89; // 140 km/h
  let maxSpeedMs = 48.61; // 175 km/h

  if (config.mode === 'power') {
    minSpeedMs = 47.22; // 170 km/h
    maxSpeedMs = 69.44; // 250 km/h
  } else if (config.mode === 'low_driven') {
    minSpeedMs = 44.44; // 160 km/h
    maxSpeedMs = 63.89; // 230 km/h
  } else if (config.mode === 'knuckle') {
    minSpeedMs = 43.06; // 155 km/h
    maxSpeedMs = 61.11; // 220 km/h
  } else if (config.mode === 'custom') {
    minSpeedMs = 41.67; // 150 km/h
    maxSpeedMs = 56.94; // 205 km/h
  } else if (config.mode === 'trivela') {
    minSpeedMs = 40.28; // 145 km/h
    maxSpeedMs = 54.17; // 195 km/h
  } else {
    // curve
    minSpeedMs = 38.89; // 140 km/h
    maxSpeedMs = 48.61; // 175 km/h
  }

  const launchSpeedMs = THREE.MathUtils.lerp(minSpeedMs, maxSpeedMs, (config.power - 0.35) / 0.65);

  const cosPitch = Math.cos(pitchRad);
  const velocity = new THREE.Vector3(
    Math.sin(finalYaw) * cosPitch * launchSpeedMs,
    Math.sin(pitchRad) * launchSpeedMs,
    Math.cos(finalYaw) * cosPitch * launchSpeedMs
  );

  // Compute spin vector omega (rad/s)
  // Note: for flight along forwardXZ, cross(rightXZ, forwardXZ) = -up (DOWN),
  // so adding +rightXZ to omega produces UPWARD Magnus lift (backspin),
  // and adding -rightXZ to omega produces DOWNWARD Magnus dip (topspin).
  let sideSpinRadSec = 0;
  let vertDipRadSec = 0; // + = downward topspin dip, - = upward backspin lift

  if (config.mode === 'knuckle') {
    sideSpinRadSec = -config.curveAmount * 1.4;
    vertDipRadSec = config.topspinDip * 34;
  } else if (config.mode === 'trivela') {
    // Outside-of-boot trivela imparts fierce late-whip sidespin even at 195 km/h
    const maxSideSpin = config.curveOverdrive ? 265 : 145;
    sideSpinRadSec = -config.curveAmount * maxSideSpin;
    vertDipRadSec = config.topspinDip * 135;
  } else if (config.mode === 'power') {
    // Power rocket supports strong downward dip or rising upward rocket at 250 km/h
    sideSpinRadSec = -config.curveAmount * 52;
    vertDipRadSec = config.topspinDip * 125;
  } else if (config.mode === 'low_driven') {
    // Low driven skims flat or rises sharply with negative topspinDip
    sideSpinRadSec = -config.curveAmount * 76;
    vertDipRadSec = config.topspinDip * 112;
  } else {
    const maxSideSpin = config.curveOverdrive ? 240 : 110;
    sideSpinRadSec = -config.curveAmount * maxSideSpin;
    const maxVertSpin = config.curveOverdrive ? 150 : 108;
    vertDipRadSec = config.topspinDip * maxVertSpin;
  }

  // Construct spin in flight-aligned frame so curve & vertical dip/lift act cleanly relative to shot direction
  const forwardXZ = new THREE.Vector3(velocity.x, 0, velocity.z).normalize();
  const rightXZ = new THREE.Vector3().crossVectors(forwardXZ, _upVec).normalize();

  const angularVelocity = new THREE.Vector3()
    .addScaledVector(_upVec, sideSpinRadSec)
    .addScaledVector(rightXZ, -vertDipRadSec);

  const spinRpm = (angularVelocity.length() * 60) / (2 * Math.PI);

  return {
    startPos,
    velocity,
    angularVelocity,
    launchSpeedMs,
    spinRpm,
  };
}

/**
 * Generates unpredictable mid-flight vortex shedding pulses for Jabulani knuckleball mode.
 */
export function generateKnucklePulses(config: KickConfig): {
  seed: number;
  pulses: KnucklePulse[];
} {
  const seed = Math.random() * 1000;
  const pulses: KnucklePulse[] = [];

  const chaos = config.mode === 'knuckle' ? Math.max(0.35, config.knuckleChaos) : config.knuckleChaos * 0.5;
  if (chaos < 0.08) {
    return { seed, pulses };
  }

  // 3 to 5 unpredictable mid-flight aerodynamic snaps!
  const count = config.mode === 'knuckle' ? 3 + Math.floor(Math.random() * 3) : 2;
  let tCursor = 0.14 + Math.random() * 0.08;

  for (let i = 0; i < count; i++) {
    const duration = 0.14 + Math.random() * 0.14;
    // Alternate or randomly flip direction so the ball snakes unpredictably in 3D space
    const dirSign = i % 2 === 0 ? (Math.random() > 0.5 ? 1 : -1) : -Math.sign(pulses[i - 1]?.impulseX || 1);
    const lateralMag = (14 + Math.random() * 19) * chaos;
    const verticalMag = (Math.random() * 18 - 10.5) * chaos; // slight bias toward sudden drop on late snaps

    pulses.push({
      tStart: tCursor,
      duration,
      impulseX: dirSign * lateralMag,
      impulseY: i >= count - 1 ? -Math.abs(verticalMag) - 6 * chaos : verticalMag,
      triggered: false,
    });

    tCursor += duration * (0.75 + Math.random() * 0.5);
  }

  return { seed, pulses };
}

export function createInitialFlightState(config: KickConfig): BallFlightState {
  const { startPos, velocity, angularVelocity } = computeInitialKickVectors(config);
  const { seed, pulses } = generateKnucklePulses(config);

  const initialLaunchDir = new THREE.Vector3(velocity.x, 0, velocity.z).normalize();

  return {
    position: startPos.clone(),
    velocity: velocity.clone(),
    angularVelocity: angularVelocity.clone(),
    quaternion: new THREE.Quaternion(),
    flightTime: 0,
    initialLaunchDir,
    straightBaselineX: startPos.x,
    maxLateralBend: 0,
    maxVerticalDip: 0,
    knuckleSnaps: 0,
    knuckleSeed: seed,
    knucklePulses: pulses,
    lastFlutterSign: 0,
    seamAngle: Math.random() * Math.PI * 2,
    hasHitPost: false,
    hasCrossedGoalLine: false,
    inNet: false,
  };
}

/**
 * Advances Jabulani aerodynamic simulation by dt seconds.
 * Returns { snapped: boolean } if a sharp knuckleball aerodynamic snap just occurred this step.
 */
export function stepBallPhysics(
  state: BallFlightState,
  config: KickConfig,
  dt: number,
  isPreview = false
): { snapped: boolean } {
  let snapped = false;

  // Relative air velocity (wind blows along X axis)
  _vRel.set(state.velocity.x - config.windSpeedMs, state.velocity.y, state.velocity.z);
  const speed = _vRel.length();

  if (speed > 0.05) {
    // 1. Jabulani Drag Crisis Model:
    // Thermally bonded smooth panels have ultra-low drag (Cd ~ 0.165) above ~26 m/s,
    // jumping sharply to Cd ~ 0.46 below ~18 m/s for dramatic late "Jabulani drop" & knuckle instability.
    const dragTransition = THREE.MathUtils.smoothstep(speed, 17.5, 27.5);
    const cd = THREE.MathUtils.lerp(0.46, 0.165, dragTransition);
    const dragMag = 0.5 * AIR_DENSITY * CROSS_SECTION * cd * speed * speed;
    _dragForce.copy(_vRel).normalize().multiplyScalar(-dragMag);

    // 2. Magnus Force (Curve + Downwards Topspin Dip / Upwards Backspin Lift):
    const omegaMag = state.angularVelocity.length();
    const spinParam = (BALL_RADIUS * omegaMag) / Math.max(speed, 1.0);
    const overdriveScale =
      config.mode === 'trivela'
        ? config.curveOverdrive
          ? 1.72
          : 1.2
        : config.curveOverdrive && config.mode !== 'knuckle' && config.mode !== 'power'
          ? 1.58
          : 1.12;
    const cl = overdriveScale * Math.min(0.84, 0.48 * Math.pow(spinParam, 0.72) + 0.16 * spinParam);

    // Direction of Magnus force: omega x v_rel
    _magnusForce.crossVectors(state.angularVelocity, _vRel);
    if (_magnusForce.lengthSq() > 1e-8) {
      _magnusForce.normalize();
      const magnusMag = 0.5 * AIR_DENSITY * CROSS_SECTION * cl * speed * speed;
      _magnusForce.multiplyScalar(magnusMag);
    } else {
      _magnusForce.set(0, 0, 0);
    }

    // 3. Unpredictable Knuckleball Vortex Shedding & Seam Asymmetry:
    _vortexForce.set(0, 0, 0);
    const chaos =
      config.mode === 'knuckle'
        ? Math.max(0.35, config.knuckleChaos)
        : config.mode === 'custom'
          ? config.knuckleChaos * 0.85
          : config.knuckleChaos * 0.25;

    // Spin suppresses vortex shedding (spin-stabilized ball curves smoothly; zero-spin ball knuckles!)
    const spinSuppression = 1.0 / (1.0 + (omegaMag / 14.0) * (omegaMag / 14.0));

    if (chaos > 0.04 && spinSuppression > 0.15 && speed > 10.0) {
      // Advance seam orientation slightly
      state.seamAngle += (0.8 + omegaMag * 0.35) * dt;

      // Continuous dual-frequency incommensurate Karman vortex flutter
      const t = state.flightTime;
      const f1 = Math.sin(t * 17.5 + state.knuckleSeed) * Math.cos(t * 9.3 + state.seamAngle);
      const f2 = Math.cos(t * 23.1 + state.knuckleSeed * 1.7) * Math.sin(t * 12.7);
      const aeroPressure = 0.5 * AIR_DENSITY * CROSS_SECTION * speed * speed;

      // Lateral & vertical continuous wobble
      _rightVec.set(-_vRel.z, 0, _vRel.x).normalize();
      const continuousLat = f1 * 0.32 * chaos * spinSuppression * aeroPressure;
      const continuousVert = f2 * 0.24 * chaos * spinSuppression * aeroPressure;

      _vortexForce.addScaledVector(_rightVec, continuousLat);
      _vortexForce.y += continuousVert;

      // Discrete chaotic aerodynamic snaps (mid-air sudden jinks!)
      if (!isPreview) {
        for (const pulse of state.knucklePulses) {
          if (t >= pulse.tStart && t <= pulse.tStart + pulse.duration) {
            if (!pulse.triggered) {
              pulse.triggered = true;
              state.knuckleSnaps += 1;
              snapped = true;
            }
            const phase = (t - pulse.tStart) / pulse.duration;
            const envelope = Math.sin(phase * Math.PI); // smooth bell curve
            const speedFactor = THREE.MathUtils.clamp(speed / 28.0, 0.4, 1.35);
            _vortexForce.addScaledVector(_rightVec, pulse.impulseX * envelope * speedFactor * spinSuppression);
            _vortexForce.y += pulse.impulseY * envelope * speedFactor * spinSuppression;
          }
        }
      }
    }

    _netForce.copy(_dragForce).add(_magnusForce).add(_vortexForce);
    _netForce.y -= BALL_MASS * GRAVITY;
  } else {
    _netForce.set(0, -BALL_MASS * GRAVITY, 0);
  }

  // Symplectic Euler integration
  const invMass = 1 / BALL_MASS;
  state.velocity.addScaledVector(_netForce, invMass * dt);
  state.position.addScaledVector(state.velocity, dt);
  state.flightTime += dt;

  // Spin decay in air
  const spinDecay = Math.exp(-0.18 * dt);
  state.angularVelocity.multiplyScalar(spinDecay);

  // Update visual ball rotation from angular velocity
  const angSpeed = state.angularVelocity.length();
  if (angSpeed > 0.001) {
    _spinAxis.copy(state.angularVelocity).divideScalar(angSpeed);
    _deltaQuat.setFromAxisAngle(_spinAxis, angSpeed * dt);
    state.quaternion.premultiply(_deltaQuat).normalize();
  }

  // Track peak lateral bend relative to initial straight launch line in XZ
  if (state.position.z > -0.5) {
    const startX = config.spot.xOffsetMeters;
    const startZ = config.spot.distanceMeters;
    const dz = startZ - state.position.z;
    const dirZ = Math.abs(state.initialLaunchDir.z) > 0.05 ? -state.initialLaunchDir.z : 1;
    const straightX = startX + (state.initialLaunchDir.x / dirZ) * dz;
    const bend = Math.abs(state.position.x - straightX);
    if (bend > state.maxLateralBend) {
      state.maxLateralBend = bend;
    }

    // Track late drop relative to ballistic tangent
    if (state.velocity.y < -3.5) {
      state.maxVerticalDip = Math.max(state.maxVerticalDip, Math.abs(state.velocity.y) * 0.12);
    }
  }

  // Ground bounce (low driven shots skim across wet turf with minimal speed loss!)
  if (state.position.y < BALL_RADIUS) {
    state.position.y = BALL_RADIUS;
    if (state.velocity.y < -0.5) {
      const isLowDriven = config.mode === 'low_driven';
      state.velocity.y = -state.velocity.y * (isLowDriven ? 0.62 : 0.56);
      const horizKeep = isLowDriven ? 0.94 : 0.84;
      state.velocity.x *= horizKeep;
      state.velocity.z *= horizKeep;
      state.angularVelocity.multiplyScalar(0.75);
    } else {
      state.velocity.y = 0;
      // Turf rolling friction
      const rollFriction = Math.exp(-1.8 * dt);
      state.velocity.x *= rollFriction;
      state.velocity.z *= rollFriction;
    }
  }

  return { snapped };
}

/**
 * Simulates a deterministic preview curve for the aiming ribbon.
 * In knuckleball mode, returns a center line + oscillation envelope radius.
 */
export function simulateAimTrajectory(config: KickConfig, steps = 62): {
  points: THREE.Vector3[];
  uncertaintyRadii: number[];
} {
  const simState = createInitialFlightState(config);
  const points: THREE.Vector3[] = [simState.position.clone()];
  const uncertaintyRadii: number[] = [0];

  const dt = 0.012;
  const isKnuckle = config.mode === 'knuckle';
  const chaos = isKnuckle ? Math.max(0.35, config.knuckleChaos) : config.knuckleChaos * 0.4;

  for (let i = 0; i < steps; i++) {
    stepBallPhysics(simState, config, dt, true);
    points.push(simState.position.clone());
    const t = simState.flightTime;
    const radius = isKnuckle ? 0.08 + t * t * 3.8 * chaos : 0.03 + t * t * 0.65 * chaos;
    uncertaintyRadii.push(radius);

    if (simState.position.z <= 0.05) {
      break;
    }
    if (config.mode !== 'low_driven' && simState.position.y <= BALL_RADIUS + 0.01 && i > 4) {
      break;
    }
  }

  return { points, uncertaintyRadii };
}
