import { expect, test } from 'vitest';
import { arena, data, hostile, immortal, input, quiet, schemaProbe, sim, start, type Data, type State } from './helpers';

async function spawning(still = true): Promise<Data> {
  const d = await quiet();
  d.spawn.samples = [{ t: 0, perSecond: 1, count: 1 }];
  d.enemies.boss.scheduleSeconds = [5];
  if (still) for (const kind of ['common','powered','boss'] as const) d.enemies[kind].speed=0;
  return d;
}
async function positions(seed: number) {
  const d=await spawning(); const api=await sim(); let s=await start(d,seed); s.obstacles=[];
  const seen=new Set<number>(); const result: { id:number; kind:string; x:number; y:number; radius:number }[]=[];
  for(let t=0;t<3600;t++) {
    immortal(s); s=api.step(s,input(),d) as State;
    for(const h of s.hostiles) if(!seen.has(h.id)) { seen.add(h.id); result.push({id:h.id,kind:h.kind,x:h.x,y:h.y,radius:h.radius}); }
  }
  return result;
}
test('V2.01 positive edgeMargin is data and rejects non-positive values', async () => {
  const d=await data(); expect(typeof d.spawn.edgeMargin, 'spawn.edgeMargin must be a number').toBe('number'); expect(d.spawn.edgeMargin, 'spawn.edgeMargin must be positive').toBeGreaterThan(0);
  for(const value of [0,-1]) await schemaProbe('data/spawn.json', row => {row.edgeMargin=value;});
});
test('V2.02 all hostile kinds spawn wholly off-edge within the margin and use four sides', async () => {
  const d=await data(); const a=arena(d); const kinds=new Set<string>(); const sides=new Set<string>();
  for(const seed of [1,2,3]) for(const h of await positions(seed)) {
    kinds.add(h.kind);
    const dx=Math.max(Math.abs(h.x)-a.width/2,0); const dy=Math.max(Math.abs(h.y)-a.height/2,0);
    expect(dx+dy, `${h.kind} spawn centre must be outside rectangle`).toBeGreaterThan(0);
    const gap=Math.hypot(dx,dy)-h.radius;
    expect(gap, `${h.kind} spawn circle must be fully outside rectangle`).toBeGreaterThanOrEqual(-1e-6);
    expect(gap, `${h.kind} spawn gap must not exceed edgeMargin`).toBeLessThanOrEqual(d.spawn.edgeMargin+1e-6);
    if(h.x < -a.width/2) sides.add('left'); if(h.x > a.width/2) sides.add('right');
    if(h.y < -a.height/2) sides.add('top'); if(h.y > a.height/2) sides.add('bottom');
  }
  expect([...kinds].sort(), 'common, powered and boss must all be observed').toEqual(['boss','common','powered']);
  expect([...sides].sort(), 'seeded spawns must use all four sides').toEqual(['bottom','left','right','top']);
});
test('V2.03 seeded spawn positions repeat and differ between seeds [control: true]', async () => {
  const one=await positions(1); expect(one.length, 'spawn probe must observe hostiles').toBeGreaterThan(0);
  expect(await positions(1), 'same seed must repeat spawn positions').toEqual(one);
  expect(await positions(2), 'different seeds must differ in spawn positions').not.toEqual(one);
});
test('V2.04 real-speed off-edge hostiles approach in straight lines and enter within forty seconds', async () => {
  const d=await spawning(false); const a=arena(d); const api=await sim(); let s=await start(d); s.obstacles=[];
  let firstId: number|undefined; let previous=Infinity; let samples=0; let inside=false;
  for(let t=0;t<40*d.sim.tickHz;t++) {
    immortal(s); s=api.step(s,input(),d) as State;
    if(firstId===undefined && s.hostiles[0]) {
      firstId=s.hostiles[0].id;
      expect(Math.abs(s.hostiles[0].x)>a.width/2 || Math.abs(s.hostiles[0].y)>a.height/2, 'first approaching hostile must start off-edge').toBe(true);
    }
    const first=s.hostiles.find(h=>h.id===firstId);
    if(first && samples<121) {
      const distance=Math.hypot(first.x,first.y);
      expect(distance, 'first hostile distance must strictly decrease for its first 120 movement ticks').toBeLessThan(previous);
      expect(Math.abs(first.x*first.vy-first.y*first.vx), 'unobstructed approach must be straight toward player').toBeLessThanOrEqual(1e-6);
      previous=distance; samples++;
    }
    inside ||= s.hostiles.some(h=>Math.abs(h.x)<a.width/2 && Math.abs(h.y)<a.height/2);
  }
  expect(samples, 'must observe 120 ticks of first hostile approach').toBe(121);
  expect(inside, 'a hostile must enter rectangle within forty seconds').toBe(true);
});
test('V2.05 an outside hostile is never clamped into the arena', async () => {
  const d=await quiet(); const a=arena(d); let s=await start(d); s.obstacles=[];
  const h=hostile(s,d,a.width/2+300,0); immortal(s); s=(await sim()).step(s,input(),d) as State;
  expect(s.hostiles.find(row=>row.id===h.id)?.x, 'stationary off-edge hostile must keep its outside X').toBe(h.x);
});
test('V2.06 entity cap holds over 3600 ticks [control: true]', async () => {
  const d=await spawning(); const api=await sim(); let s=await start(d); s.obstacles=[];
  for(let t=0;t<3600;t++) { immortal(s); s=api.step(s,input(),d) as State; expect(api.liveEntityCount(s), 'live entity cap must hold').toBeLessThanOrEqual(d.spawn.entityCap); }
});
