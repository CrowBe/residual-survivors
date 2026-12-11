import { expect, test } from 'vitest';
import { completed, data, put, raw, read, run, withScratch } from './helpers';
import { json } from '../helpers/scratch';

test('V5.01 gates are byte-identical to restored 35a1eaf fixture',()=>{
  expect(read('data/gates.json'),'data/gates.json must exactly equal restored 35a1eaf gates').toBe(read('tests/acceptance/view/fixtures/gates.restored.json'));
});
test('V5.02 balance baseline is byte-identical to main fixture [control: true]',()=>{
  expect(read('balance/baseline.json'),'balance baseline must remain byte-identical to main').toBe(read('tests/acceptance/view/fixtures/balance.baseline.main.json'));
});
test('V5.03 replay gate passes with restored thresholds installed in scratch',async()=>{
  await withScratch(async({dir})=>{
    put(dir,'data/gates.json',read('tests/acceptance/view/fixtures/gates.restored.json'));
    const result=await run(dir,['run','gate:replay'],{},25000); completed(result);
    const verdict=json(dir,'artifacts/replay/verdict.json') as {verdict:string;findings:unknown};
    expect(result.code,`restored replay gate must exit 0: ${JSON.stringify(verdict.findings)}\n${result.output}`).toBe(0);
    expect(verdict.verdict,'restored replay gate must write a pass verdict').toBe('pass');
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
