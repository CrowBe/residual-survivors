import { expect, test } from 'vitest';
import { completed, data, put, raw, read, run, withScratch } from './helpers';
import { json } from '../helpers/scratch';

// Benjamin Crow's decision (11 Dec 2026 16:23 AEDT): standing still and aiming is fine; an AFK player must die
// before the first boss. Every gate other than the idle-dies row stays exactly as in 35a1eaf (gates.restored.json).
const idleRow={file:'idle-dies.json',requirePhase:'lost',maxSurvivedSeconds:120,dpsMin:0,dpsMax:1000000};
function approvedGates(): Record<string, unknown> & {replays:Record<string, unknown>[]} {
  const gates=JSON.parse(read('tests/acceptance/view/fixtures/gates.restored.json')) as Record<string, unknown> & {replays:Record<string, unknown>[]};
  gates.idleMaxSurvivedSeconds=120;
  gates.replays=gates.replays.map(row=>row.file==='idle-dies.json'?idleRow:row);
  return gates;
}
test('V5.01 gates equal the restored 35a1eaf gates except the one authorised idle-dies row',()=>{
  expect(raw('data/gates.json'),'data/gates.json must equal 35a1eaf gates with only idleMaxSurvivedSeconds 120 and the idle-dies row (dies by 120 s, no dps requirement) changed').toEqual(approvedGates());
});
test('V5.07 idle deadline equals the first boss time [control: true]',async()=>{
  expect(idleRow.maxSurvivedSeconds,'AFK deadline is the first boss schedule time').toBe((await data()).enemies.boss.scheduleSeconds[0]);
});
test('V5.02 balance baseline is byte-identical to main fixture [control: true]',()=>{
  expect(read('balance/baseline.json'),'balance baseline must remain byte-identical to main').toBe(read('tests/acceptance/view/fixtures/balance.baseline.main.json'));
});
test('V5.03 replay gate passes with approved thresholds installed in scratch',async()=>{
  await withScratch(async({dir})=>{
    put(dir,'data/gates.json',`${JSON.stringify(approvedGates(),null,2)}\n`);
    const result=await run(dir,['run','gate:replay'],{},25000); completed(result);
    const verdict=json(dir,'artifacts/replay/verdict.json') as {verdict:string;findings:unknown};
    expect(result.code,`approved replay gate must exit 0: ${JSON.stringify(verdict.findings)}\n${result.output}`).toBe(0);
    expect(verdict.verdict,'approved replay gate must write a pass verdict').toBe('pass');
  });
});
test('V5.04 idle replay contains only zero movement and no punch requests [control: true]',()=>{
  const replay=raw('replays/idle-dies.json');
  expect(replay.policy,'idle replay must not use a movement policy').toBeUndefined();
  const frames=replay.inputs as {moveX:number;moveY:number;punch?:boolean}[];
  expect(Array.isArray(frames),'idle replay must contain input spans').toBe(true);
  for(const frame of frames) {expect(frame.moveX,'idle moveX must stay zero').toBe(0);expect(frame.moveY,'idle moveY must stay zero').toBe(0);expect(frame.punch,'idle replay must not request punches').not.toBe(true);}
});
test('V5.05 replay run lengths stay sixty seconds and full run [control: true]',async()=>{
  expect(raw('replays/survive-60s.json').runSeconds,'survive replay must run sixty seconds').toBe(60);
  expect(raw('replays/full-run-bot.json').runSeconds,'full-run replay must match data.run.seconds').toBe((await data()).run.seconds);
});
