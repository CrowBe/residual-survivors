/**
 * Plain serialisable simulation state.
 * `punch` remains so older replays still parse. `step` ignores it: the punch fires when its cooldown is ready.
 * Express (a swipe in a later slice) is intentionally not an input yet.
 * Add `express: boolean` to InputFrame when that slice lands.
 */
export interface InputFrame {
  moveX: number;
  moveY: number;
  punch: boolean;
}

export type Phase = 'playing' | 'won' | 'lost';
export type HostileKind = 'common' | 'powered' | 'boss';
export type PickupKind = 'material' | 'powerup';

/** A held main Verb or echo Verb. `tier` is the 1-based index into that Verb's tier list. */
export interface HeldVerb {
  id: string;
  tier: number;
  cooldown: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facingX: number;
  facingY: number;
  stability: number;
  maxStability: number;
  radius: number;
  invulnTicks: number;
  material: number;
  adverbs: string[];
  verb: HeldVerb | null;
  echoVerbs: HeldVerb[];
  powerStacks: number;
  bankedPowerUps: number;
  punchCooldown: number;
  /** Ticks left in the visible swing. Zero means no swing is showing. */
  punchSwingTicks: number;
}

export interface HostileState {
  id: number;
  kind: HostileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  stability: number;
  maxStability: number;
  radius: number;
  speed: number;
  contactDamage: number;
  knockVx: number;
  knockVy: number;
}

export interface PickupState {
  id: number;
  kind: PickupKind;
  x: number;
  y: number;
  amount: number;
}

/** A rock. Plain data, chosen once in `createState` and never changed by `step`. */
export interface ObstacleState {
  x: number;
  y: number;
  radius: number;
}

export interface SimState {
  tick: number;
  seed: number;
  rngState: number;
  phase: Phase;
  outcomeTick: number | null;
  runTicks: number;
  spawnAccumulator: number;
  nextId: number;
  bossSpawnTicks: number[];
  kills: number;
  damageDealt: number;
  /** Damage applied by the held Verb. Punch damage stays in damageDealt only. */
  burnDamageDealt: number;
  player: PlayerState;
  hostiles: HostileState[];
  pickups: PickupState[];
  obstacles: ObstacleState[];
}

export const neutralInput: InputFrame = { moveX: 0, moveY: 0, punch: false };
