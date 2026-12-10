import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadGameData } from '../../src/data/load';
import type { GameData } from '../../src/data/types';
import {
  assumeMainVerb,
  combatStats,
  createState,
  grantAdverb,
  grantEcho,
  liveEntityCount,
  neutralInput,
  nextUnit,
  spawnRateAt,
  step,
} from '../../src/sim';
import type { HostileState, InputFrame, SimState } from '../../src/sim/types';

const data = loadGameData();
const punch = { moveX: 0, moveY: 0, punch: true } satisfies InputFrame;

function quiet(base: GameData = data): GameData {
  const copy = structuredClone(base);
  copy.spawn.samples = copy.spawn.samples.map((sample) => ({ ...sample, perSecond: 0, count: 0 }));
  copy.spawn.poweredChance = 0;
  copy.enemies.boss.scheduleSeconds = [];
  return copy;
}

function withHostile(state: SimState, patch: Partial<HostileState> & Pick<HostileState, 'kind'>): SimState {
  const next = structuredClone(state);
  const hostile: HostileState = {
    id: next.nextId,
    x: next.player.x + 40,
    y: next.player.y,
    vx: 0,
    vy: 0,
    stability: 100,
    maxStability: 100,
    radius: 13,
    speed: 0,
    contactDamage: 0,
    knockVx: 0,
    knockVy: 0,
    ...patch,
  };
  next.nextId += 1;
  next.hostiles = [hostile];
  return next;
}

function heldBurn(rules: GameData): SimState['player']['verb'] {
  return { id: rules.verb.id, tier: 1, cooldown: 0 };
}

function adverbOf(rules: GameData, id: string) {
  const row = rules.adverbs.modifiers.find((modifier) => modifier.id === id);
  if (!row) throw new Error(`Missing adverb ${id}`);
  return row;
}

function burnTier(rules: GameData) {
  const row = rules.verb.tiers[0];
  if (!row) throw new Error('Missing BURN tier');
  return row;
}

function run(state: SimState, frames: number, input: InputFrame, rules: GameData): SimState {
  let next = state;
  for (let i = 0; i < frames; i += 1) next = step(next, input, rules);
  return next;
}

describe('seeded rng', () => {
  it('matches the mulberry32 sequence for seed 1', () => {
    const first = nextUnit(1, data.sim.rng);
    expect(first.value).toBeCloseTo(0.6270739405881613, 12);
    const second = nextUnit(first.state, data.sim.rng);
    expect(second.value).toBeCloseTo(0.002735721180215478, 12);
  });
});

describe('determinism', () => {
  it('repeats a run from the same seed and inputs', () => {
    const left = createState(data, 11, 20);
    const right = createState(data, 11, 20);
    let a = left;
    let b = right;
    for (let i = 0; i < 240; i += 1) {
      const angle = i * 0.02;
      const input = { moveX: Math.cos(angle), moveY: Math.sin(angle), punch: i % 20 === 0 };
      a = step(a, input, data);
      b = step(b, input, data);
    }
    expect(a).toEqual(b);
  });

  it('continues identically after a JSON round trip', () => {
    let original = createState(data, 4, 30);
    for (let i = 0; i < 90; i += 1) {
      original = step(original, { moveX: 1, moveY: 0, punch: i % 15 === 0 }, data);
    }
    let restored = JSON.parse(JSON.stringify(original)) as SimState;
    expect(restored).toEqual(original);
    for (let i = 0; i < 40; i += 1) {
      const input = { moveX: 0, moveY: 1, punch: false };
      original = step(original, input, data);
      restored = step(restored, input, data);
    }
    expect(restored).toEqual(original);
  });

  it('does not mutate the previous state', () => {
    const start = createState(data, 1, 10);
    const snapshot = structuredClone(start);
    step(start, punch, data);
    expect(start).toEqual(snapshot);
  });
});

describe('adverb and verbs', () => {
  it('applies VIOLENTLY to movement, punch and BURN', () => {
    const rules = quiet();
    const moved = step(createState(rules, 1, 30), { moveX: 1, moveY: 0, punch: false }, rules);
    const violent = adverbOf(rules, 'VIOLENTLY');
    expect(moved.player.adverbs).toEqual(['VIOLENTLY']);
    expect(moved.player.echoVerbs).toEqual([]);
    expect(moved.player.x).toBe((rules.player.speed * violent.moveSpeedMultiplier) / rules.sim.tickHz);

    const punched = step(withHostile(createState(rules, 1, 30), { kind: 'common', stability: 80, maxStability: 80 }), punch, rules);
    const expectedPunch = rules.punch.damage * violent.punchDamageMultiplier;
    expect(punched.damageDealt).toBe(expectedPunch);
    expect(punched.hostiles[0]?.knockVx).toBe(rules.punch.knockback * violent.knockbackMultiplier);

    let burning = withHostile(createState(rules, 1, 30), { kind: 'common' });
    burning.player.verb = heldBurn(rules);
    burning.player.powerStacks = 2;
    burning.player.punchCooldown = rules.punch.cooldownTicks;
    burning = step(burning, neutralInput, rules);
    const tier = burnTier(rules);
    const expectedBurn = (tier.damage + 2 * rules.powerup.damagePerStack) * violent.verbDamageMultiplier;
    expect(burning.damageDealt).toBe(expectedBurn);
  });

  it('assumes BURN once, banks power-ups, and stacks them', () => {
    const rules = quiet();
    const first = step(withHostile(createState(rules, 1, 30), { kind: 'boss', stability: 1, maxStability: 1 }), punch, rules);
    expect(first.player.verb).toEqual({ id: 'BURN', tier: 1, cooldown: 0 });
    expect(first.player.powerStacks).toBe(0);
    expect(first.kills).toBe(1);

    let again = createState(rules, 1, 30);
    again.player.verb = heldBurn(rules);
    again.player.powerStacks = 2;
    again = step(withHostile(again, { kind: 'boss', stability: 1, maxStability: 1 }), punch, rules);
    expect(again.player.verb?.id).toBe('BURN');
    expect(again.player.verb?.tier).toBe(1);
    expect(again.player.powerStacks).toBe(3);

    let banked = createState(rules, 1, 30);
    banked.player.bankedPowerUps = 2;
    banked = step(withHostile(banked, { kind: 'boss', stability: 1, maxStability: 1 }), punch, rules);
    expect(banked.player.verb).toEqual({ id: 'BURN', tier: 1, cooldown: 0 });
    expect(banked.player.powerStacks).toBe(2);
    expect(banked.player.bankedPowerUps).toBe(0);

    const held = createState(rules, 3, 30);
    held.player.verb = heldBurn(rules);
    const collected = step(
      withHostile(held, { kind: 'powered', stability: 1, maxStability: 1, x: held.player.x + 10 }),
      punch,
      rules,
    );
    expect(collected.player.powerStacks).toBe(1);
    expect(collected.pickups.some((pickup) => pickup.kind === 'powerup')).toBe(false);
  });

  it('advances a later tier before adding a stack, and refuses past the caps', () => {
    const rules = quiet();
    const first = burnTier(rules);
    rules.verb.tiers = [first, { id: 'SCORCH', cooldownTicks: first.cooldownTicks, damage: first.damage * 2, radius: first.radius }];
    let banked = createState(rules, 1, 30);
    banked.player.bankedPowerUps = 2;
    banked = step(withHostile(banked, { kind: 'boss', stability: 1, maxStability: 1 }), punch, rules);
    expect(banked.player.verb?.tier).toBe(2);
    expect(banked.player.powerStacks).toBe(1);

    const violent = adverbOf(rules, 'VIOLENTLY');
    rules.adverbs.cap = 2;
    rules.adverbs.modifiers = [...rules.adverbs.modifiers, { ...violent, id: 'WILDLY', moveSpeedMultiplier: 2 }];
    const stacked = createState(rules, 1, 30);
    expect(grantAdverb(stacked, rules, 'WILDLY')).toBe(true);
    expect(grantAdverb(stacked, rules, 'WILDLY')).toBe(false);
    const moved = step(stacked, { moveX: 1, moveY: 0, punch: false }, rules);
    expect(moved.player.x).toBe((rules.player.speed * violent.moveSpeedMultiplier * 2) / rules.sim.tickHz);

    rules.adverbs.cap = 1;
    const capped = createState(rules, 1, 30);
    expect(grantAdverb(capped, rules, 'WILDLY')).toBe(false);
    expect(capped.player.adverbs).toEqual(['VIOLENTLY']);

    const echoTier = { id: 'FREEZE', cooldownTicks: 40, damage: 1, radius: 20 };
    rules.echoes.cap = 2;
    rules.echoes.catalogue = [
      { id: 'FREEZE', tiers: [echoTier] },
      { id: 'GROW', tiers: [{ ...echoTier, id: 'GROW' }] },
    ];
    const echoes = createState(rules, 1, 30);
    expect(grantEcho(echoes, rules, 'FREEZE')).toBe(true);
    expect(grantEcho(echoes, rules, 'FREEZE')).toBe(false);
    expect(grantEcho(echoes, rules, 'GROW')).toBe(true);
    expect(grantEcho(echoes, rules, 'BURN')).toBe(false);
    expect(echoes.player.echoVerbs.map((echo) => echo.id)).toEqual(['FREEZE', 'GROW']);
  });
});

describe('drops', () => {
  it('keeps common Material drops inside a seeded statistical band', () => {
    const rules = quiet();
    const trials = 400;
    let drops = 0;
    let state = createState(rules, 9, 600);
    for (let i = 0; i < trials; i += 1) {
      state.player.punchCooldown = 0;
      state.pickups = [];
      state = step(
        withHostile(state, { kind: 'common', stability: 1, maxStability: 1, x: state.player.x + 40 }),
        punch,
        rules,
      );
      drops += state.pickups.filter((pickup) => pickup.kind === 'material').length;
      expect(state.pickups.some((pickup) => pickup.kind === 'powerup')).toBe(false);
    }
    const chance = rules.enemies.common.materialChance;
    const mean = trials * chance;
    const deviation = 5 * Math.sqrt(trials * chance * (1 - chance));
    expect(drops).toBeGreaterThan(mean - deviation);
    expect(drops).toBeLessThan(mean + deviation);
    expect(drops).toBeGreaterThan(0);
    expect(drops).toBeLessThan(trials);
  });

  it('always drops a power-up from a powered-up Residual', () => {
    const rules = quiet();
    for (let i = 0; i < 25; i += 1) {
      const state = step(
        withHostile(createState(rules, i + 1, 30), { kind: 'powered', stability: 1, maxStability: 1 }),
        punch,
        rules,
      );
      expect(state.pickups.filter((pickup) => pickup.kind === 'powerup')).toHaveLength(1);
      expect(state.player.verb).toBeNull();
    }
  });
});

describe('spawn', () => {
  it('matches the curve at sample times and halfway between them', () => {
    const samples = data.spawn.samples;
    for (const sample of samples) {
      const rate = spawnRateAt(samples, sample.t);
      expect(rate.perSecond).toBe(sample.perSecond);
      expect(rate.count).toBe(sample.count);
    }
    const left = samples[0];
    const right = samples[1];
    if (!left || !right) throw new Error('curve needs two samples');
    const mid = spawnRateAt(samples, (left.t + right.t) / 2);
    expect(mid.perSecond).toBe(left.perSecond + (right.perSecond - left.perSecond) * 0.5);
    expect(mid.count).toBe(left.count);
  });

  it('holds the cap when hostiles or pickups would flood it', () => {
    const rules = quiet(data);
    rules.spawn.entityCap = 3;
    rules.spawn.samples = [{ t: 0, perSecond: rules.sim.tickHz, count: 3 }];
    rules.spawn.minPlayerDistance = 0;
    rules.spawn.placementAttempts = 1;
    rules.spawn.poweredChance = 0;
    rules.enemies.common.materialChance = 0;
    let state = createState(rules, 5, 8);
    let maxHostiles = 0;
    for (let i = 0; i < 8 * rules.sim.tickHz; i += 1) {
      state = step(state, neutralInput, rules);
      maxHostiles = Math.max(maxHostiles, state.hostiles.length);
      expect(liveEntityCount(state)).toBeLessThanOrEqual(rules.spawn.entityCap);
    }
    expect(maxHostiles).toBe(rules.spawn.entityCap - 1);
    expect(liveEntityCount(state)).toBe(rules.spawn.entityCap);

    const flooded = quiet();
    flooded.spawn.entityCap = 3;
    flooded.enemies.common.materialChance = 1;
    let packed = createState(flooded, 2, 4);
    packed.pickups = [{ id: packed.nextId, kind: 'material', x: 120, y: 0, amount: 1 }];
    packed.nextId += 1;
    for (let n = 0; n < 2; n += 1) {
      packed.hostiles.push({
        id: packed.nextId,
        kind: 'common',
        x: 90,
        y: 40 + n,
        vx: 0,
        vy: 0,
        stability: 0,
        maxStability: 1,
        radius: 8,
        speed: 0,
        contactDamage: 0,
        knockVx: 0,
        knockVy: 0,
      });
      packed.nextId += 1;
    }
    packed = step(packed, neutralInput, flooded);
    expect(liveEntityCount(packed)).toBeLessThanOrEqual(flooded.spawn.entityCap);
    expect(packed.pickups.length).toBe(flooded.spawn.entityCap - 1);
    expect(packed.hostiles).toHaveLength(0);
  });

  it('counts the player and a material pickup toward the cap', () => {
    const rules = quiet();
    rules.spawn.entityCap = 2;
    rules.spawn.poweredChance = 0;
    rules.spawn.minPlayerDistance = 0;
    rules.spawn.placementAttempts = 1;
    rules.spawn.samples = [{ t: 0, perSecond: 0, count: 0 }];
    rules.enemies.common.materialChance = 1;
    rules.enemies.boss.scheduleSeconds = [1];
    rules.pickups.magnetRadius = rules.pickups.collectRadius;
    let state = withHostile(createState(rules, 1, 4), {
      kind: 'common',
      stability: 1,
      maxStability: 1,
      x: 40,
    });
    state = step(state, punch, rules);
    expect(state.pickups).toHaveLength(1);
    expect(liveEntityCount(state)).toBe(rules.spawn.entityCap);
    rules.spawn.samples = [{ t: 0, perSecond: rules.sim.tickHz, count: 1 }];
    state = step(state, neutralInput, rules);
    expect(state.hostiles).toHaveLength(0);
    expect(liveEntityCount(state)).toBeLessThanOrEqual(rules.spawn.entityCap);
    state = run(state, rules.sim.tickHz - state.tick, neutralInput, rules);
    expect(state.bossSpawnTicks).toEqual([rules.sim.tickHz]);
    expect(state.hostiles.some((hostile) => hostile.kind === 'boss')).toBe(true);
    expect(state.pickups).toHaveLength(0);
    expect(liveEntityCount(state)).toBeLessThanOrEqual(rules.spawn.entityCap);
  });

  it('fires the boss schedule once each, including after Destabilisation', () => {
    const rules = quiet();
    rules.enemies.boss.scheduleSeconds = [1, 2, 3];
    let state = withHostile(createState(rules, 1, 4), {
      kind: 'common',
      x: 0,
      y: 0,
      contactDamage: 500,
      stability: 1000,
      maxStability: 1000,
    });
    state = step(state, neutralInput, rules);
    expect(state.phase).toBe('lost');
    state = run(state, 4 * rules.sim.tickHz - 1, neutralInput, rules);
    expect(state.bossSpawnTicks).toEqual([1, 2, 3].map((second) => second * rules.sim.tickHz));
    expect(state.outcomeTick).toBe(1);
  });

  it('fires the committed boss schedule at its configured ticks', () => {
    const rules = structuredClone(data);
    rules.spawn.samples = rules.spawn.samples.map((sample) => ({ ...sample, perSecond: 0, count: 0 }));
    const expected = rules.enemies.boss.scheduleSeconds.map((second) => second * rules.sim.tickHz);
    let state = createState(rules, 1, rules.run.seconds);
    const steps = rules.run.seconds * rules.sim.tickHz;
    for (let i = 0; i < steps; i += 1) state = step(state, neutralInput, rules);
    expect(state.bossSpawnTicks).toEqual(expected);
  }, 60_000);
});

describe('combat and the run clock', () => {
  it('hits a punch arc, knocks back, and misses behind the Residual', () => {
    const rules = quiet();
    const ahead = step(withHostile(createState(rules, 1, 20), { kind: 'common', stability: 90, maxStability: 90 }), punch, rules);
    expect(ahead.hostiles[0]?.stability).toBe(90 - rules.punch.damage * adverbOf(rules, 'VIOLENTLY').punchDamageMultiplier);
    expect(ahead.hostiles[0]?.knockVx).toBeGreaterThan(0);

    const behind = step(
      withHostile(createState(rules, 1, 20), { kind: 'common', x: -40, stability: 90, maxStability: 90 }),
      punch,
      rules,
    );
    expect(behind.damageDealt).toBe(0);
    expect(behind.hostiles[0]?.stability).toBe(90);
  });

  it('grants invulnerability frames and Destabilises at zero Stability', () => {
    const rules = quiet();
    const body = 13;
    const behind = -(rules.player.radius + body - 1);
    let state = step(
      withHostile(createState(rules, 1, 30), {
        kind: 'common',
        x: behind,
        y: 0,
        radius: body,
        contactDamage: 8,
        stability: 1000,
        maxStability: 1000,
      }),
      neutralInput,
      rules,
    );
    expect(state.player.stability).toBe(rules.player.stability - 8);
    const held = state.player.stability;
    state = run(state, rules.player.invulnTicks - 1, neutralInput, rules);
    expect(state.player.stability).toBe(held);
    state = step(state, neutralInput, rules);
    expect(state.player.stability).toBe(held - 8);

    const lost = step(
      withHostile(createState(rules, 1, 30), {
        kind: 'common',
        x: behind,
        y: 0,
        radius: body,
        contactDamage: 500,
        stability: 1000,
        maxStability: 1000,
      }),
      neutralInput,
      rules,
    );
    expect(lost.phase).toBe('lost');
    expect(lost.player.stability).toBe(0);
    expect(lost.outcomeTick).toBe(1);
  });

  it('a powered-up drop strengthens the held Verb', () => {
    const rules = quiet();
    let state = createState(rules, 1, 8);
    assumeMainVerb(state, rules);
    const before = combatStats(rules, state.player);
    state = withHostile(state, { kind: 'powered', stability: 1, maxStability: 1, x: 10, radius: 8 });
    state = step(state, punch, rules);
    expect(state.player.powerStacks).toBe(1);
    const after = combatStats(rules, state.player);
    const adverb = adverbOf(rules, 'VIOLENTLY');
    expect(after.burnDamage - before.burnDamage).toBeCloseTo(rules.powerup.damagePerStack * adverb.verbDamageMultiplier);
    expect(after.burnRadius - before.burnRadius).toBe(rules.powerup.radiusPerStack);
  });

  it('wins on the run-length tick', () => {
    const won = run(createState(data, 1, 1), data.sim.tickHz, neutralInput, data);
    expect(won.phase).toBe('won');
    expect(won.outcomeTick).toBe(data.sim.tickHz);
    expect(won.tick).toBe(data.sim.tickHz);
  });
});

describe('sim source restrictions', () => {
  it('has no nondeterministic APIs and no numeric literals other than 0, 1 and -1', () => {
    const files = readdirSync('src/sim').filter((file) => file.endsWith('.ts'));
    const numberPattern = /(?<![A-Za-z0-9_])(-?\d+(?:\.\d+)?)(?![A-Za-z0-9_])/g;
    const banned = ['Date', 'performance', 'Math.random', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'crypto', 'pixi.js'];
    for (const file of files) {
      const raw = readFileSync(`src/sim/${file}`, 'utf8');
      const stripped = raw
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/\/\/.*$/gm, ' ')
        .replace(/'(?:\\.|[^'\\])*'/g, ' ')
        .replace(/"(?:\\.|[^"\\])*"/g, ' ')
        .replace(/`(?:\\.|[^`\\])*`/g, ' ');
      for (const token of banned) expect(stripped.includes(token), `${file} contains ${token}`).toBe(false);
      for (const match of stripped.matchAll(numberPattern)) {
        expect(['0', '1', '-1']).toContain(match[1]);
      }
    }
  });
});
