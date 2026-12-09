import { mkdirSync, writeFileSync } from 'node:fs';
import { loadGameData } from '../src/data/load';
import { adverbMultipliers } from '../src/sim/stats';

const data = loadGameData();
const circle = data.gates.circle;
const ticks = circle.runSeconds * data.sim.tickHz;
const speed = data.player.speed * adverbMultipliers(data, data.adverbs.offered).moveSpeed;
const radius = data.sim.arenaRadius * circle.radiusFraction;
const omega = speed / radius / data.sim.tickHz;
const inputs = [];
for (let tick = 0; tick < ticks; tick += 1) {
  const angle = tick * omega;
  inputs.push({
    n: 1,
    moveX: Math.cos(angle),
    moveY: Math.sin(angle),
    punch: tick % data.punch.cooldownTicks === 0,
  });
}
mkdirSync('replays', { recursive: true });
const replay = {
  seed: circle.seed,
  runSeconds: circle.runSeconds,
  inputs,
};
writeFileSync('replays/survive-60s.json', `${JSON.stringify(replay)}\n`);
console.log(`wrote replays/survive-60s.json (${inputs.length} frames)`);
