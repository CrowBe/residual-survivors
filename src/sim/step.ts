import type { GameData } from '../data/types';
import { cloneState } from './create';
import { nextUnit } from './rng';
import { spawnRateAt } from './spawn-curve';
import { applyPowerUp, assumeMainVerb, mainVerbTier } from './progression';
import { combatStats } from './stats';
import type { HostileKind, HostileState, InputFrame, PickupState, SimState } from './types';

function takeId(state: SimState): number {
  const id = state.nextId;
  state.nextId += 1;
  return id;
}

function roll(state: SimState, data: GameData): number {
  const next = nextUnit(state.rngState, data.sim.rng);
  state.rngState = next.state;
  return next.value;
}

function clampToArena(x: number, y: number, radius: number, data: GameData): { x: number; y: number } {
  const limit = data.sim.arenaRadius - radius;
  const dist = Math.hypot(x, y);
  if (dist > limit && dist > data.sim.epsilon) {
    const scale = limit / dist;
    return { x: x * scale, y: y * scale };
  }
  return { x, y };
}

function placeHostile(state: SimState, data: GameData, radius: number): { x: number; y: number } | null {
  let attempt = 0;
  while (attempt < data.spawn.placementAttempts) {
    attempt += 1;
    const angle = roll(state, data) * data.sim.tau;
    const reach = data.sim.arenaRadius - radius - data.spawn.spawnInset;
    const x = Math.cos(angle) * reach;
    const y = Math.sin(angle) * reach;
    const dist = Math.hypot(x - state.player.x, y - state.player.y);
    if (dist >= data.spawn.minPlayerDistance) return { x, y };
  }
  return null;
}

function makeHostile(
  state: SimState,
  kind: HostileKind,
  stats: { speed: number; radius: number; stability: number; contactDamage: number },
  at: { x: number; y: number },
): HostileState {
  return {
    id: takeId(state),
    kind,
    x: at.x,
    y: at.y,
    vx: 0,
    vy: 0,
    stability: stats.stability,
    maxStability: stats.stability,
    radius: stats.radius,
    speed: stats.speed,
    contactDamage: stats.contactDamage,
    knockVx: 0,
    knockVy: 0,
  };
}

/**
 * Player, hostiles and pickups. Slice 1 has no other live entities.
 * The leading 1 is the player.
 */
export function liveEntityCount(state: SimState): number {
  return 1 + state.hostiles.length + state.pickups.length;
}

function furthestIndex(points: { x: number; y: number }[], skip?: (index: number) => boolean): number {
  let index = -1;
  let best = -1;
  for (let i = 0; i < points.length; i += 1) {
    if (skip?.(i)) continue;
    const point = points[i];
    if (!point) continue;
    const dist = point.x * point.x + point.y * point.y;
    if (index === -1 || dist > best) {
      index = i;
      best = dist;
    }
  }
  return index;
}

function evictFurthestNonBoss(state: SimState): void {
  const index = furthestIndex(state.hostiles, (i) => state.hostiles[i]?.kind === 'boss');
  if (index === -1) return;
  const kept: HostileState[] = [];
  for (let i = 0; i < state.hostiles.length; i += 1) {
    if (i === index) continue;
    const hostile = state.hostiles[i];
    if (hostile) kept.push(hostile);
  }
  state.hostiles = kept;
}

function evictFurthestPickup(state: SimState): void {
  const index = furthestIndex(state.pickups);
  if (index === -1) return;
  const kept: PickupState[] = [];
  for (let i = 0; i < state.pickups.length; i += 1) {
    if (i === index) continue;
    const pickup = state.pickups[i];
    if (pickup) kept.push(pickup);
  }
  state.pickups = kept;
}

function makeRoomForBoss(state: SimState, data: GameData): boolean {
  while (liveEntityCount(state) >= data.spawn.entityCap) {
    const before = state.hostiles.length + state.pickups.length;
    evictFurthestNonBoss(state);
    if (state.hostiles.length + state.pickups.length === before) evictFurthestPickup(state);
    if (state.hostiles.length + state.pickups.length === before) return false;
  }
  return true;
}

function spawnBoss(state: SimState, data: GameData): void {
  if (!makeRoomForBoss(state, data)) return;
  const radius = data.enemies.boss.radius;
  const at = placeHostile(state, data, radius) ?? {
    x: data.sim.arenaRadius - radius - data.spawn.spawnInset,
    y: 0,
  };
  state.hostiles.push(makeHostile(state, 'boss', data.enemies.boss, at));
  state.bossSpawnTicks.push(state.tick);
}

function spawnCommons(state: SimState, data: GameData): void {
  const rate = spawnRateAt(data.spawn.samples, state.tick / data.sim.tickHz);
  state.spawnAccumulator += rate.perSecond / data.sim.tickHz;
  let bursts = 0;
  while (state.spawnAccumulator >= 1 && bursts < data.spawn.maxSpawnPerTick) {
    state.spawnAccumulator -= 1;
    bursts += 1;
    let spawned = 0;
    while (spawned < rate.count) {
      spawned += 1;
      if (liveEntityCount(state) >= data.spawn.entityCap) break;
      const powered = roll(state, data) < data.spawn.poweredChance;
      const stats = powered ? data.enemies.powered : data.enemies.common;
      const at = placeHostile(state, data, stats.radius);
      if (!at) continue;
      state.hostiles.push(makeHostile(state, powered ? 'powered' : 'common', stats, at));
    }
  }
}

function spawnScheduledBosses(state: SimState, data: GameData): void {
  for (const second of data.enemies.boss.scheduleSeconds) {
    if (second * data.sim.tickHz === state.tick) spawnBoss(state, data);
  }
}

function movePlayer(state: SimState, input: InputFrame, data: GameData): void {
  const stats = combatStats(data, state.player);
  let moveX = input.moveX;
  let moveY = input.moveY;
  const mag = Math.hypot(moveX, moveY);
  if (mag > 1) {
    moveX /= mag;
    moveY /= mag;
  }
  const used = Math.hypot(moveX, moveY);
  if (used > data.sim.epsilon) {
    state.player.facingX = moveX / used;
    state.player.facingY = moveY / used;
  }
  state.player.vx = moveX * stats.moveSpeed;
  state.player.vy = moveY * stats.moveSpeed;
  state.player.x += state.player.vx / data.sim.tickHz;
  state.player.y += state.player.vy / data.sim.tickHz;
  const clamped = clampToArena(state.player.x, state.player.y, state.player.radius, data);
  state.player.x = clamped.x;
  state.player.y = clamped.y;
}

function moveHostiles(state: SimState, data: GameData): void {
  for (const hostile of state.hostiles) {
    const dx = state.player.x - hostile.x;
    const dy = state.player.y - hostile.y;
    const dist = Math.hypot(dx, dy);
    let dirX = 0;
    let dirY = 0;
    if (dist > data.sim.epsilon) {
      dirX = dx / dist;
      dirY = dy / dist;
    }
    hostile.vx = dirX * hostile.speed + hostile.knockVx;
    hostile.vy = dirY * hostile.speed + hostile.knockVy;
    hostile.x += hostile.vx / data.sim.tickHz;
    hostile.y += hostile.vy / data.sim.tickHz;
    hostile.knockVx *= data.punch.knockbackDecay;
    hostile.knockVy *= data.punch.knockbackDecay;
    const clamped = clampToArena(hostile.x, hostile.y, hostile.radius, data);
    hostile.x = clamped.x;
    hostile.y = clamped.y;
  }
}

function applyDamage(state: SimState, hostile: HostileState, amount: number): number {
  const applied = Math.min(amount, hostile.stability);
  hostile.stability -= applied;
  state.damageDealt += applied;
  return applied;
}

function punchHits(state: SimState, hostile: HostileState, data: GameData): boolean {
  const dx = hostile.x - state.player.x;
  const dy = hostile.y - state.player.y;
  const dist = Math.hypot(dx, dy);
  if (dist > data.punch.range + hostile.radius) return false;
  if (dist <= data.sim.epsilon) return true;
  const inv = 1 / dist;
  const dot = state.player.facingX * dx * inv + state.player.facingY * dy * inv;
  return dot >= Math.cos(data.punch.halfArcRadians);
}

function applyPunch(state: SimState, data: GameData): void {
  if (state.player.punchCooldown > 0) state.player.punchCooldown -= 1;
  if (state.player.punchCooldown !== 0) return;
  const stats = combatStats(data, state.player);
  for (const hostile of state.hostiles) {
    if (!punchHits(state, hostile, data)) continue;
    applyDamage(state, hostile, stats.punchDamage);
    let sx = hostile.x - state.player.x;
    let sy = hostile.y - state.player.y;
    let scale = Math.hypot(sx, sy);
    if (scale <= data.sim.epsilon) {
      sx = state.player.facingX;
      sy = state.player.facingY;
      scale = 1;
    }
    hostile.knockVx += (sx / scale) * stats.knockback;
    hostile.knockVy += (sy / scale) * stats.knockback;
  }
  state.player.punchCooldown = data.punch.cooldownTicks;
}

function applyBurn(state: SimState, data: GameData): void {
  const held = state.player.verb;
  const tier = mainVerbTier(data, state);
  if (!held || !tier) return;
  if (held.cooldown > 0) held.cooldown -= 1;
  if (held.cooldown !== 0) return;
  const stats = combatStats(data, state.player);
  for (const hostile of state.hostiles) {
    const dist = Math.hypot(hostile.x - state.player.x, hostile.y - state.player.y);
    if (dist <= stats.burnRadius + hostile.radius) {
      state.burnDamageDealt += applyDamage(state, hostile, stats.burnDamage);
    }
  }
  held.cooldown = tier.cooldownTicks;
}

function resolveDeaths(state: SimState, data: GameData): void {
  const alive: HostileState[] = [];
  const drops: PickupState[] = [];
  for (const hostile of state.hostiles) {
    if (hostile.stability > 0) {
      alive.push(hostile);
      continue;
    }
    state.kills += 1;
    if (hostile.kind === 'common') {
      if (roll(state, data) < data.enemies.common.materialChance) {
        drops.push({
          id: 0,
          kind: 'material',
          x: hostile.x,
          y: hostile.y,
          amount: data.pickups.materialAmount,
        });
      }
    } else if (hostile.kind === 'powered') {
      drops.push({
        id: 0,
        kind: 'powerup',
        x: hostile.x,
        y: hostile.y,
        amount: 1,
      });
    } else {
      assumeMainVerb(state, data);
    }
  }
  state.hostiles = alive;
  for (const drop of drops) {
    const atCap = liveEntityCount(state) >= data.spawn.entityCap;
    if (atCap && data.spawn.pickupAtCap === 'discard') continue;
    drop.id = takeId(state);
    state.pickups.push(drop);
  }
}

function resolvePickups(state: SimState, data: GameData): void {
  const kept: PickupState[] = [];
  for (const pickup of state.pickups) {
    const dx = state.player.x - pickup.x;
    const dy = state.player.y - pickup.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= data.pickups.collectRadius) {
      if (pickup.kind === 'material') state.player.material += pickup.amount;
      else applyPowerUp(state, data);
      continue;
    }
    if (dist <= data.pickups.magnetRadius && dist > data.sim.epsilon) {
      const stepDist = Math.min(data.pickups.magnetSpeed / data.sim.tickHz, dist);
      pickup.x += (dx / dist) * stepDist;
      pickup.y += (dy / dist) * stepDist;
    }
    kept.push(pickup);
  }
  state.pickups = kept;
}

function applyContact(state: SimState, data: GameData): void {
  if (state.player.invulnTicks > 0) return;
  for (const hostile of state.hostiles) {
    const dist = Math.hypot(hostile.x - state.player.x, hostile.y - state.player.y);
    if (dist > state.player.radius + hostile.radius) continue;
    state.player.stability -= hostile.contactDamage;
    if (state.player.stability < 0) state.player.stability = 0;
    state.player.invulnTicks = data.player.invulnTicks;
    return;
  }
}

/**
 * Advance one fixed tick.
 * After Destabilisation or a win the caller may keep stepping until runTicks.
 * The player stops acting once the outcome is set; spawns and hostiles continue
 * so a full-length replay can still observe the boss schedule.
 * The browser stops calling step when phase is no longer playing.
 */
export function step(prev: SimState, input: InputFrame, data: GameData): SimState {
  if (prev.tick >= prev.runTicks) return prev;
  const state = cloneState(prev);
  state.tick += 1;
  const active = state.phase === 'playing';

  if (active && state.player.invulnTicks > 0) state.player.invulnTicks -= 1;

  if (active) movePlayer(state, input, data);
  else {
    state.player.vx = 0;
    state.player.vy = 0;
  }
  moveHostiles(state, data);
  spawnScheduledBosses(state, data);
  spawnCommons(state, data);

  if (active && input.punch) applyPunch(state, data);
  else if (active && state.player.punchCooldown > 0) state.player.punchCooldown -= 1;

  if (active) applyBurn(state, data);
  resolveDeaths(state, data);
  if (active) resolvePickups(state, data);
  if (active) applyContact(state, data);

  if (state.phase === 'playing' && state.player.stability <= 0) {
    state.player.stability = 0;
    state.phase = 'lost';
    state.outcomeTick = state.tick;
  } else if (state.phase === 'playing' && state.tick >= state.runTicks) {
    state.phase = 'won';
    state.outcomeTick = state.tick;
  }
  return state;
}
