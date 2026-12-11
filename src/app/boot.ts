import type { GameData } from '../data/types';
import { loadGameData } from '../data/load';
import { InputController } from '../input/controller';
import { GameView } from '../render/view';
import { createState, step } from '../sim';
import { verbTier } from '../sim/stats';
import type { SimState } from '../sim/types';
import { isHitboxOverlayEnabled, type RsDebug } from './debug';
import { observeSim } from './observe';
import { readLaunchParams } from './params';

function must<T extends Element>(id: string): T {
  const node = document.querySelector(id);
  if (!(node instanceof Element)) throw new Error(`Missing ${id}`);
  return node as T;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function formatTime(ticks: number, data: GameData): string {
  const seconds = Math.floor(ticks / data.sim.tickHz);
  const minutes = Math.floor(seconds / data.view.secondsPerMinute);
  const remain = seconds % data.view.secondsPerMinute;
  return `${minutes}:${pad(remain)}`;
}

export async function boot(): Promise<void> {
  const data = loadGameData();
  document.documentElement.style.setProperty('--hud-scale', String(data.view.hudScale));
  const params = readLaunchParams(window.location.search);
  const canvas = must<HTMLCanvasElement>('#view');
  const hud = must<HTMLElement>('#hud');
  const adverbScreen = must<HTMLElement>('#screen-adverb');
  const endScreen = must<HTMLElement>('#screen-end');
  const endTitle = must<HTMLElement>('#end-title');
  const endStats = must<HTMLElement>('#end-stats');
  const stick = must<HTMLElement>('#stick');
  const stickBase = must<HTMLElement>('#stick-base');
  const stickKnob = must<HTMLElement>('#stick-knob');
  const adverbButton = must<HTMLButtonElement>('#adverb-button');
  const restartButton = must<HTMLButtonElement>('#restart');
  const timer = must<HTMLElement>('#timer');
  const material = must<HTMLElement>('#material-count');
  const verb = must<HTMLElement>('#verb-label');
  const adverbLabel = must<HTMLElement>('#adverb-label');
  const adverbBlurb = must<HTMLElement>('#adverb-blurb');
  const offered = data.adverbs.offered[0] ?? '';
  adverbButton.textContent = `Take ${offered}`;
  adverbBlurb.textContent = `${offered} modifies every action: movement, Punch and any Verb you assume.`;
  const stabilityFill = must<HTMLElement>('#stability-fill');
  const stabilityText = must<HTMLElement>('#stability-text');

  const view = new GameView();
  await view.mount(canvas, data);
  const input = new InputController(canvas, stickBase, stickKnob, data.loop.dragRadiusPx);
  view.setHitboxOverlay(isHitboxOverlayEnabled(window.location.search));

  let restarts = 0;
  const seedFor = (): number => {
    if (params.seed !== undefined) return params.seed;
    return data.run.defaultSeed + restarts;
  };
  let state: SimState = createState(data, seedFor(), params.runSeconds ?? data.run.seconds);
  let running = false;

  const debug: RsDebug = {
    getSnapshot: () => ({ ...structuredClone(state), buildSha: __BUILD_SHA__ }),
    frameDeltas: [],
    buildSha: __BUILD_SHA__,
    nanFree: true,
    maxEntities: 0,
    observedTicks: 0,
    entityCap: data.spawn.entityCap,
    entityCapRespected: true,
    frameSampleCap: data.gates.frameSampleCap,
  };
  if (params.debug) window.__rs = debug;

  const showRun = (on: boolean): void => {
    hud.hidden = !on;
    stick.hidden = !on;
  };

  const syncHud = (): void => {
    const fraction = state.player.maxStability > 0 ? state.player.stability / state.player.maxStability : 0;
    stabilityFill.style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
    stabilityFill.style.background = fraction < data.view.stabilityLowFraction ? data.view.stabilityLow : data.view.stabilityHigh;
    stabilityText.textContent = `${Math.ceil(state.player.stability)}/${state.player.maxStability}`;
    material.textContent = String(state.player.material);
    adverbLabel.textContent = state.player.adverbs.join(' ');
    const held = state.player.verb;
    verb.textContent = held ? verbTier(data, held.tier).id : 'No Verb';
    timer.textContent = formatTime(state.outcomeTick ?? state.tick, data);
  };

  const showEnd = (): void => {
    running = false;
    showRun(false);
    endTitle.textContent = state.phase === 'won' ? 'Run complete' : 'Destabilised';
    const ticks = state.outcomeTick ?? state.tick;
    endStats.textContent = `Time ${formatTime(ticks, data)}\nDestabilised ${state.kills}\nMaterial ${state.player.material}`;
    endScreen.hidden = false;
    syncHud();
  };

  adverbButton.addEventListener('click', () => {
    adverbScreen.hidden = true;
    endScreen.hidden = true;
    showRun(true);
    running = true;
    syncHud();
  });

  restartButton.addEventListener('click', () => {
    if (params.seed === undefined) restarts += 1;
    state = createState(data, seedFor(), params.runSeconds ?? data.run.seconds);
    running = false;
    endScreen.hidden = true;
    adverbScreen.hidden = false;
    showRun(false);
    view.draw(state, data);
  });

  showRun(false);
  view.draw(state, data);

  let last = performance.now();
  let accumulator = 0;
  const stepMs = data.loop.msPerSecond / data.sim.tickHz;

  const frame = (now: number): void => {
    const delta = now - last;
    last = now;
    if (params.debug && running && delta > 0) {
      debug.frameDeltas.push(delta);
      if (debug.frameDeltas.length > data.gates.frameSampleCap) debug.frameDeltas.shift();
    }
    accumulator += delta;
    let steps = 0;
    while (accumulator >= stepMs && steps < data.loop.maxSubsteps) {
      if (running && state.phase === 'playing') {
        state = step(state, input.frame(), data);
        if (params.debug) observeSim(debug, state);
      }
      accumulator -= stepMs;
      steps += 1;
    }
    if (steps >= data.loop.maxSubsteps) accumulator = 0;
    if (running && state.phase !== 'playing') showEnd();
    view.draw(state, data);
    if (running) syncHud();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  document.documentElement.dataset.rsReady = '1';
}
