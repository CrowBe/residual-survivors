import type { GameData } from '../data/types';
import type { HostileState, InputFrame, SimState } from '../sim/types';

function nearestHostile(state: SimState): { hostile: HostileState; dist: number } | null {
  let hostile: HostileState | undefined;
  let dist = 0;
  for (const candidate of state.hostiles) {
    const gap = Math.hypot(candidate.x - state.player.x, candidate.y - state.player.y);
    if (!hostile || gap < dist) {
      hostile = candidate;
      dist = gap;
    }
  }
  if (!hostile) return null;
  return { hostile, dist };
}

/** Deterministic kite: move away from the nearest hostile. The punch fires on its own, so this policy never requests one. */
export function kitePolicy(state: SimState, data: GameData): InputFrame {
  const nearest = nearestHostile(state);
  let moveX = 0;
  let moveY = 0;
  if (!nearest) {
    const angle = state.tick * data.bot.orbitRadiansPerTick;
    moveX = Math.cos(angle);
    moveY = Math.sin(angle);
  } else {
    const dx = state.player.x - nearest.hostile.x;
    const dy = state.player.y - nearest.hostile.y;
    const len = Math.hypot(dx, dy);
    if (len > data.sim.epsilon) {
      moveX = dx / len;
      moveY = dy / len;
    } else {
      moveX = state.player.facingX;
      moveY = state.player.facingY;
    }
    const fromOrigin = Math.hypot(state.player.x, state.player.y);
    const halfW = (data.sim.arena.width / 2) * data.bot.edgeFraction;
    const halfH = (data.sim.arena.height / 2) * data.bot.edgeFraction;
    const outside = Math.abs(state.player.x) > halfW || Math.abs(state.player.y) > halfH;
    if (outside && fromOrigin > data.sim.epsilon) {
      moveX += (-state.player.x / fromOrigin) * data.bot.edgeWeight;
      moveY += (-state.player.y / fromOrigin) * data.bot.edgeWeight;
      const blended = Math.hypot(moveX, moveY);
      if (blended > data.sim.epsilon) {
        moveX /= blended;
        moveY /= blended;
      }
    }
  }
  return { moveX, moveY, punch: false };
}
