import type { GameData } from '../data/types';
import { grantAdverb } from './progression';
import { buildObstacles } from './terrain';
import type { HeldVerb, HostileState, ObstacleState, PickupState, SimState } from './types';

export function createState(data: GameData, seed: number, runSeconds = data.run.seconds): SimState {
  const state: SimState = {
    tick: 0,
    seed,
    rngState: seed >>> 0,
    phase: 'playing',
    outcomeTick: null,
    runTicks: runSeconds * data.sim.tickHz,
    spawnAccumulator: 0,
    nextId: 1,
    bossSpawnTicks: [],
    kills: 0,
    damageDealt: 0,
    burnDamageDealt: 0,
    player: {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      facingX: data.player.initialFacingX,
      facingY: data.player.initialFacingY,
      stability: data.player.stability,
      maxStability: data.player.stability,
      radius: data.player.radius,
      invulnTicks: 0,
      material: 0,
      adverbs: [],
      verb: null,
      echoVerbs: [],
      powerStacks: 0,
      bankedPowerUps: 0,
      punchCooldown: 0,
      punchSwingTicks: 0,
    },
    hostiles: [],
    pickups: [],
    obstacles: [],
  };
  for (const id of data.adverbs.offered) grantAdverb(state, data, id);
  const terrain = buildObstacles(data, state.rngState);
  state.rngState = terrain.rngState;
  state.obstacles = terrain.obstacles;
  return state;
}

function copyHeld(held: HeldVerb): HeldVerb {
  return { id: held.id, tier: held.tier, cooldown: held.cooldown };
}

function copyHostile(hostile: HostileState): HostileState {
  return { ...hostile };
}

function copyPickup(pickup: PickupState): PickupState {
  return { ...pickup };
}

function copyObstacle(obstacle: ObstacleState): ObstacleState {
  return { x: obstacle.x, y: obstacle.y, radius: obstacle.radius };
}

export function cloneState(state: SimState): SimState {
  return {
    tick: state.tick,
    seed: state.seed,
    rngState: state.rngState,
    phase: state.phase,
    outcomeTick: state.outcomeTick,
    runTicks: state.runTicks,
    spawnAccumulator: state.spawnAccumulator,
    nextId: state.nextId,
    bossSpawnTicks: state.bossSpawnTicks.slice(),
    kills: state.kills,
    damageDealt: state.damageDealt,
    burnDamageDealt: state.burnDamageDealt,
    player: {
      ...state.player,
      adverbs: state.player.adverbs.slice(),
      verb: state.player.verb ? copyHeld(state.player.verb) : null,
      echoVerbs: state.player.echoVerbs.map(copyHeld),
    },
    hostiles: state.hostiles.map(copyHostile),
    pickups: state.pickups.map(copyPickup),
    obstacles: state.obstacles.map(copyObstacle),
  };
}
