import type { GameData } from '../data/types';
import type { PlayerState } from './types';

export interface CombatStats {
  moveSpeed: number;
  punchDamage: number;
  knockback: number;
  burnDamage: number;
  burnRadius: number;
}

export interface AdverbMultipliers {
  moveSpeed: number;
  punchDamage: number;
  punchRange: number;
  punchArc: number;
  knockback: number;
  verbDamage: number;
}

export function verbTier(data: GameData, tier: number): GameData['verb']['tiers'][number] {
  const row = data.verb.tiers[tier - 1];
  if (row) return row;
  const fallback = data.verb.tiers[0];
  if (!fallback) throw new Error('Verb tier list is empty');
  return fallback;
}

export function adverbMultipliers(data: GameData, ids: readonly string[]): AdverbMultipliers {
  let moveSpeed = 1;
  let punchDamage = 1;
  let punchRange = 1;
  let punchArc = 1;
  let knockback = 1;
  let verbDamage = 1;
  for (const id of ids) {
    const modifier = data.adverbs.modifiers.find((row) => row.id === id);
    if (!modifier) continue;
    moveSpeed *= modifier.moveSpeedMultiplier;
    punchDamage *= modifier.punchDamageMultiplier;
    punchRange *= modifier.punchRangeMultiplier;
    punchArc *= modifier.punchArcMultiplier;
    knockback *= modifier.knockbackMultiplier;
    verbDamage *= modifier.verbDamageMultiplier;
  }
  return { moveSpeed, punchDamage, punchRange, punchArc, knockback, verbDamage };
}

export function combatStats(data: GameData, player: PlayerState): CombatStats {
  const adverb = adverbMultipliers(data, player.adverbs);
  const tier = verbTier(data, player.verb?.tier ?? 1);
  const stacks = player.powerStacks;
  return {
    moveSpeed: data.player.speed * adverb.moveSpeed,
    punchDamage: data.punch.damage * adverb.punchDamage,
    knockback: data.punch.knockback * adverb.knockback,
    burnDamage: (tier.damage + stacks * data.powerup.damagePerStack) * adverb.verbDamage,
    burnRadius: tier.radius + stacks * data.powerup.radiusPerStack,
  };
}
