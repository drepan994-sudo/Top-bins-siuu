export type ShotMode = 'curve' | 'knuckle' | 'trivela' | 'low_driven' | 'power' | 'custom';

export type CameraMode = 'striker' | 'follow' | 'keeper' | 'broadcast' | 'postcam';

export type ReplayAngle = 'auto' | 'follow' | 'postcam' | 'keeper' | 'broadcast' | 'striker';

export type CelebrationType =
  | 'siuuu'
  | 'kneeslide'
  | 'backflip'
  | 'skypoint'
  | 'coldpose'
  | 'archer';

export type SignatureStyleType =
  | 'thunderbolt'
  | 'outside_trivela'
  | 'whip_bend'
  | 'low_curl'
  | 'knuckle_drop'
  | 'driven_laser';

export type KickOutcome =
  | 'ready'
  | 'charging'
  | 'flight'
  | 'top_bins'
  | 'goal'
  | 'woodwork'
  | 'saved'
  | 'wall_blocked'
  | 'exploded'
  | 'missed';

export interface SpotPreset {
  id: string;
  label: string;
  distanceMeters: number;
  xOffsetMeters: number;
  wallCount: number;
}

export interface KickerProfile {
  id: string;
  name: string;
  shortLabel: string;
  defaultMode: ShotMode;
  signatureStyle: SignatureStyleType;
  signatureLabel: string;
  celebration: CelebrationType;
  celebrationLabel: string;
  jerseyColor: number;
  shortsColor: number;
  skinColor: number;
  hairColor: number;
}

export const KICKER_ROSTER: KickerProfile[] = [
  {
    id: 'ronaldo',
    name: 'Ronaldo',
    shortLabel: 'Ronaldo · Power',
    defaultMode: 'power',
    signatureStyle: 'thunderbolt',
    signatureLabel: 'Tomahawk Rocket',
    celebration: 'siuuu',
    celebrationLabel: 'Siuuu Leap',
    jerseyColor: 0xf8fafc,
    shortsColor: 0xf8fafc,
    skinColor: 0xd9a077,
    hairColor: 0x111827,
  },
  {
    id: 'beckham',
    name: 'Beckham',
    shortLabel: 'Beckham · Whip',
    defaultMode: 'curve',
    signatureStyle: 'whip_bend',
    signatureLabel: 'Wide Banana Whip',
    celebration: 'kneeslide',
    celebrationLabel: 'Knee Slide',
    jerseyColor: 0xe11d48,
    shortsColor: 0xf8fafc,
    skinColor: 0xf1c27d,
    hairColor: 0x92400e,
  },
  {
    id: 'carlos',
    name: 'Carlos',
    shortLabel: 'Carlos · Trivela',
    defaultMode: 'trivela',
    signatureStyle: 'outside_trivela',
    signatureLabel: 'Outside-Boot Cannon',
    celebration: 'backflip',
    celebrationLabel: 'Acrobatic Flip',
    jerseyColor: 0x059669,
    shortsColor: 0xf8fafc,
    skinColor: 0xa66b3c,
    hairColor: 0x111827,
  },
  {
    id: 'messi',
    name: 'Messi',
    shortLabel: 'Messi · Curl',
    defaultMode: 'curve',
    signatureStyle: 'low_curl',
    signatureLabel: 'Top-Bin Curl',
    celebration: 'skypoint',
    celebrationLabel: 'Sky Salute',
    jerseyColor: 0x0284c7,
    shortsColor: 0x0f172a,
    skinColor: 0xe0ac88,
    hairColor: 0x292524,
  },
  {
    id: 'juninho',
    name: 'Juninho',
    shortLabel: 'Juninho · Knuckle',
    defaultMode: 'knuckle',
    signatureStyle: 'knuckle_drop',
    signatureLabel: 'Dead-Ball Knuckle',
    celebration: 'coldpose',
    celebrationLabel: 'Arms Crossed',
    jerseyColor: 0x4f46e5,
    shortsColor: 0xf8fafc,
    skinColor: 0xd49b72,
    hairColor: 0x1c1917,
  },
  {
    id: 'valverde',
    name: 'Valverde',
    shortLabel: 'Valverde · Driven',
    defaultMode: 'low_driven',
    signatureStyle: 'driven_laser',
    signatureLabel: 'Low Driven Laser',
    celebration: 'archer',
    celebrationLabel: 'Archer Shot',
    jerseyColor: 0x1e3a8a,
    shortsColor: 0x0f172a,
    skinColor: 0xe6b58f,
    hairColor: 0x292524,
  },
];

export const KEEPER_NAME = 'Lukas Vance';

export interface KickConfig {
  mode: ShotMode;
  kicker: KickerProfile;
  spot: SpotPreset;
  aimYawDeg: number; // -36 to +36 deg
  aimPitchDeg: number; // 3 to 32 deg
  power: number; // 0.35 to 1.0
  curveAmount: number; // -1.0 to +1.0
  curveOverdrive: boolean;
  topspinDip: number; // -1.0 (Upwards lift) to +1.0 (Downwards dip)
  knuckleChaos: number; // 0.0 to 1.0
  windSpeedMs: number; // -7 to +7 m/s
  strikeOffsetX: number; // -1 to +1
  strikeOffsetY: number; // -1 to +1
}

export interface ShotTelemetry {
  launchSpeedKmh: number;
  currentSpeedKmh: number;
  spinRpm: number;
  lateralBendMeters: number;
  verticalDipMeters: number;
  knuckleSnaps: number;
  flightTimeSec: number;
  isOnFire?: boolean;
  outcome: KickOutcome;
  outcomeTitle: string;
  outcomeSubtitle: string;
  pointsAwarded: number;
}

export interface ScoreboardState {
  totalScore: number;
  goals: number;
  attempts: number;
  streak: number;
  bestStreak: number;
  topBinsCount: number;
}

export const SPOT_PRESETS: SpotPreset[] = [
  {
    id: '20m',
    label: '20m',
    distanceMeters: 20,
    xOffsetMeters: 0,
    wallCount: 4,
  },
  {
    id: '26m',
    label: '26m',
    distanceMeters: 26,
    xOffsetMeters: -8.5,
    wallCount: 4,
  },
  {
    id: '33m',
    label: '33m',
    distanceMeters: 33,
    xOffsetMeters: 8.5,
    wallCount: 3,
  },
  {
    id: '40m',
    label: '40m',
    distanceMeters: 40,
    xOffsetMeters: 0,
    wallCount: 3,
  },
  {
    id: '47m',
    label: '47m',
    distanceMeters: 47,
    xOffsetMeters: -6.0,
    wallCount: 3,
  },
];
