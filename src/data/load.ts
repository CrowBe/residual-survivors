import adverbs from '../../data/adverb.json';
import bot from '../../data/bot.json';
import echoes from '../../data/echoes.json';
import enemies from '../../data/enemies.json';
import gates from '../../data/gates.json';
import loop from '../../data/loop.json';
import pickups from '../../data/pickups.json';
import player from '../../data/player.json';
import powerup from '../../data/powerup.json';
import punch from '../../data/punch.json';
import render from '../../data/render.json';
import run from '../../data/run.json';
import sim from '../../data/sim.json';
import spawn from '../../data/spawn.json';
import terrain from '../../data/terrain.json';
import verb from '../../data/verb.json';
import view from '../../data/view.json';
import { GameDataSchema, type GameData } from '../../schemas/game';

export function parseGameData(raw: unknown): GameData {
  const parsed = GameDataSchema.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid game data\n${message}`);
  }
  return parsed.data;
}

export function loadGameData(): GameData {
  return parseGameData({
    sim,
    player,
    adverbs,
    echoes,
    punch,
    verb,
    powerup,
    enemies,
    spawn,
    pickups,
    run,
    bot,
    loop,
    gates,
    view,
    render,
    terrain,
  });
}
