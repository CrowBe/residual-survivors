import type { GameData } from '../data/types';
import { verbTier } from './stats';
import type { HeldVerb, SimState } from './types';

function knownAdverb(data: GameData, id: string): boolean {
  return data.adverbs.modifiers.some((row) => row.id === id);
}

function echoDefinition(data: GameData, id: string): GameData['echoes']['catalogue'][number] | undefined {
  return data.echoes.catalogue.find((row) => row.id === id);
}

export function grantAdverb(state: SimState, data: GameData, id: string): boolean {
  if (state.player.adverbs.includes(id)) return false;
  if (state.player.adverbs.length >= data.adverbs.cap) return false;
  if (!knownAdverb(data, id)) return false;
  state.player.adverbs.push(id);
  return true;
}

export function grantEcho(state: SimState, data: GameData, id: string): boolean {
  if (state.player.echoVerbs.some((held) => held.id === id)) return false;
  if (state.player.echoVerbs.length >= data.echoes.cap) return false;
  if (!echoDefinition(data, id)) return false;
  const held: HeldVerb = { id, tier: 1, cooldown: 0 };
  state.player.echoVerbs.push(held);
  return true;
}

/**
 * A power-up advances the main Verb one tier when a later tier exists.
 * On the last tier it adds a stack to that tier's damage and radius.
 * With no Verb held, the power-up is banked until Assumption.
 */
export function applyPowerUp(state: SimState, data: GameData): void {
  const held = state.player.verb;
  if (!held) {
    state.player.bankedPowerUps += 1;
    return;
  }
  if (held.tier < data.verb.tiers.length) {
    held.tier += 1;
    return;
  }
  state.player.powerStacks += 1;
}

export function assumeMainVerb(state: SimState, data: GameData): void {
  if (state.player.verb === null) {
    state.player.verb = { id: data.verb.id, tier: 1, cooldown: 0 };
    const banked = state.player.bankedPowerUps;
    state.player.bankedPowerUps = 0;
    let i = 0;
    while (i < banked) {
      applyPowerUp(state, data);
      i += 1;
    }
    return;
  }
  applyPowerUp(state, data);
}

export function mainVerbTier(data: GameData, state: SimState): ReturnType<typeof verbTier> | null {
  const held = state.player.verb;
  if (!held || held.id !== data.verb.id) return null;
  return verbTier(data, held.tier);
}
