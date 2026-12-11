import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { arena, completed, data, gap, hostile, immortal, input, moduleContract, noOverlap, obstacles, quiet, read, run, schemaProbe, sim, start, terrain, withScratch, type Data, type Shapes, type State, type Terrain } from './helpers';

test('V4.01 terrain data has the contracted tile and obstacle fields', async () => {
  const t=await terrain(await data());
  expect(t.tile.size, 'tile.size must be positive').toBeGreaterThan(0);
  for(const colour of [t.tile.colourA,t.tile.colourB]) expect(colour,'tile colours must be #rrggbb').toMatch(/^#[\da-f]{6}$/i);
  const o=t.obstacles;
  expect(Number.isInteger(o.countMin)&&o.countMin>=1,'obstacle countMin must be an integer >=1').toBe(true);
  expect(Number.isInteger(o.countMax)&&o.countMax>=o.countMin,'countMax must be an integer >= countMin').toBe(true);
  expect(o.radiusMin,'radiusMin must be positive').toBeGreaterThan(0);
  expect(o.radiusMax,'radiusMax must be >= radiusMin').toBeGreaterThanOrEqual(o.radiusMin);
  for(const key of ['startClearRadius','spacing','edgeInset'] as const) expect(o[key],`${key} must be non-negative`).toBeGreaterThanOrEqual(0);
});
const invalids: [string,(t:Terrain)=>void][]=[
  ['radiusMin exceeds radiusMax',t=>{t.obstacles.radiusMin=t.obstacles.radiusMax+1;}],
  ['countMin zero',t=>{t.obstacles.countMin=0;}],
  ['countMax below countMin',t=>{t.obstacles.countMax=t.obstacles.countMin-1;}],
  ['invalid tile colour',t=>{t.tile.colourA='red';}],
  ['tile size zero',t=>{t.tile.size=0;}],
  ['negative spacing',t=>{t.obstacles.spacing=-1;}],
];
for(const [index,[label,mutate]] of invalids.entries()) test(`V4.${String(index+2).padStart(2,'0')} check:data rejects ${label}`, async()=>{
  await terrain(await data()); await schemaProbe('data/terrain.json',value=>mutate(value as unknown as Terrain));
});
test('V4.08 check:data accepts terrain and rejects a missing terrain file',async()=>{
  await terrain(await data());
  await withScratch(async({dir})=>{
    const valid=await run(dir,['run','check:data']); completed(valid); expect(valid.code,`valid terrain must pass: ${valid.output}`).toBe(0);
    rmSync(join(dir,'data/terrain.json'));
    const missing=await run(dir,['run','check:data']); completed(missing); expect(missing.code,'check:data must require data/terrain.json').not.toBe(0);
  });
});
test('V4.09 seeds 1 to 30 generate bounded, spaced, plain JSON obstacles',async()=>{
  const d=await data(); const config=(await terrain(d)).obstacles; const a=arena(d);
  for(let seed=1;seed<=30;seed++) {
    const s=await start(d,seed); const rocks=obstacles(s);
    expect(rocks.length,'obstacle count must reach countMin').toBeGreaterThanOrEqual(config.countMin);
    expect(rocks.length,'obstacle count must not exceed countMax').toBeLessThanOrEqual(config.countMax);
    expect(JSON.parse(JSON.stringify(rocks)),'obstacles must be plain JSON circles').toEqual(rocks);
    for(const [i,r] of rocks.entries()) {
      expect(Object.keys(r).sort(),'obstacle has only circle data').toEqual(['radius','x','y']);
      expect(r.radius,'obstacle radius lower bound').toBeGreaterThanOrEqual(config.radiusMin);
      expect(r.radius,'obstacle radius upper bound').toBeLessThanOrEqual(config.radiusMax);
      expect(Math.abs(r.x)+r.radius+config.edgeInset,'obstacle must fit arena X with inset').toBeLessThanOrEqual(a.width/2+1e-6);
      expect(Math.abs(r.y)+r.radius+config.edgeInset,'obstacle must fit arena Y with inset').toBeLessThanOrEqual(a.height/2+1e-6);
      expect(gap(r,s.player),'obstacle must clear player start').toBeGreaterThanOrEqual(config.startClearRadius-1e-6);
      for(const other of rocks.slice(i+1)) expect(gap(r,other),'pairwise obstacle gap must meet spacing').toBeGreaterThanOrEqual(config.spacing-1e-6);
    }
  }
});
test('V4.10 same seed repeats terrain and ten seeds give at least five layouts',async()=>{
  const d=await data(); await terrain(d); const layouts=new Set<string>();
  for(let seed=1;seed<=10;seed++) {
    const first=await start(d,seed); obstacles(first);
    expect(await start(d,seed),'same seed must repeat entire initial state').toEqual(first);
    layouts.add(JSON.stringify(first.obstacles));
  }
  expect(layouts.size,'ten seeds must produce at least five terrain layouts').toBeGreaterThanOrEqual(5);
});
test('V4.11 obstacles remain unchanged over 600 steps and clone independently',async()=>{
  const d=await quiet(); const api=await sim(); let s=await start(d); const original=structuredClone(obstacles(s));
  for(let t=0;t<600;t++) {s=api.step(s,input(1,1),d) as State; expect(s.obstacles,'step must never change terrain').toEqual(original);}
  const clone=api.cloneState(s) as State; expect(clone.obstacles,'cloneState must copy obstacles').toEqual(original);
  clone.obstacles[0]!.x+=1;
  expect(s.obstacles,'mutating cloned obstacles must not affect original').toEqual(original);
});
test('V4.12 JSON mid-run state continues identically with obstacles present',async()=>{
  const d=await quiet(); const api=await sim(); let s=await start(d); expect(obstacles(s).length,'replay must contain obstacles').toBeGreaterThan(0);
  for(let t=0;t<300;t++) s=api.step(s,input(1,0),d) as State;
  let restored=JSON.parse(JSON.stringify(s)) as State;
  for(let t=0;t<600;t++) {const frame=input(Math.sin(t/60),Math.cos(t/60)); s=api.step(s,frame,d) as State; restored=api.step(restored,frame,d) as State;}
  expect(restored,'JSON-restored state must continue identically').toEqual(s);
});
test('V4.13 player blocks against a rock without overlap or stopping far away',async()=>{
  const d=await quiet(); const api=await sim(); let s=await start(d); obstacles(s); const rock={x:100,y:0,radius:20}; s.obstacles=[rock];
  for(let t=0;t<300;t++) {s=api.step(s,input(1,0),d) as State; noOverlap(s.player,rock,'player must never overlap blocking obstacle');}
  expect(gap(s.player,rock),'player must finish adjacent to blocking obstacle').toBeLessThanOrEqual(2);
});
for(const [id,y] of [[14,10],[15,-10]]) test(`V4.${id} player slides past obstacle offset ${y}`,async()=>{
  const d=await quiet(); const api=await sim(); let s=await start(d); obstacles(s); const rock={x:100,y:y!,radius:20}; s.obstacles=[rock];
  for(let t=0;t<300;t++) {s=api.step(s,input(1,0),d) as State; noOverlap(s.player,rock,'sliding player must never overlap obstacle');}
  expect(s.player.x,'player must slide past rock from either side').toBeGreaterThan(134);
});
test('V4.16 hostile navigates around an inline obstacle to reach the player',async()=>{
  const d=await quiet(); const api=await sim(); let s=await start(d); obstacles(s); const rock={x:100,y:0,radius:20}; s.obstacles=[rock];
  const h=hostile(s,d,200,0,{speed:d.enemies.common.speed}); let closest=Infinity;
  for(let t=0;t<1200;t++) {
    immortal(s); s=api.step(s,input(),d) as State; const current=s.hostiles.find(row=>row.id===h.id)!;
    noOverlap(current,rock,'approaching hostile must never overlap obstacle'); closest=Math.min(closest,Math.hypot(current.x-s.player.x,current.y-s.player.y));
  }
  expect(closest,'hostile must get around inline rock and reach player').toBeLessThanOrEqual(h.radius+s.player.radius+2);
});
test('V4.17 knockback into a rock cannot leave a hostile overlapping',async()=>{
  const d=await quiet(); const api=await sim(); let s=await start(d); obstacles(s); const rock={x:100,y:0,radius:20}; s.obstacles=[rock];
  const h=hostile(s,d,100-20-d.enemies.common.radius-1,0,{knockVx:d.punch.knockback});
  for(let t=0;t<120;t++) {immortal(s); s=api.step(s,input(),d) as State; noOverlap(s.hostiles.find(row=>row.id===h.id)!,rock,'knockback must not penetrate rock');}
});
test('V4.18 quiet run still collects pickups and wins at run length [control: true]',async()=>{
  const d=await quiet(); const api=await sim(); let s=await start(d,17,d.run.seconds);
  const material=s.player.material; s.pickups.push({id:s.nextId++,kind:'material',x:0,y:0,amount:d.pickups.materialAmount});
  s=api.step(s,input(),d) as State; expect(s.player.material,'terrain must not prevent pickup collection').toBe(material+d.pickups.materialAmount);
  for(let t=s.tick;t<s.runTicks;t++) s=api.step(s,input(),d) as State;
  expect(s.phase,'quiet run must still win').toBe('won'); expect(s.outcomeTick,'win occurs at run length').toBe(s.runTicks);
});
test('V4.19 checkerboard parity works at positive and negative coordinates with data colours',async()=>{
  const {tileColourAt}=await moduleContract<{tileColourAt:(col:number,row:number,d:Data)=>string}>('src/render/terrain.ts',['tileColourAt']);
  const d=await data(); await terrain(d); d.terrain.tile.colourA='#123456'; d.terrain.tile.colourB='#abcdef';
  for(const [x,y] of [[0,0],[1,0],[0,1],[1,1],[-1,0],[-1,-1],[5,7]]) expect(tileColourAt(x!,y!,d),`tile parity at ${x},${y} must use data colours`).toBe((x!+y!)%2===0?d.terrain.tile.colourA:d.terrain.tile.colourB);
});
test('V4.20 hitbox shapes expose terrain circles and world arena bounds',async()=>{
  const d=await data(); const a=arena(d); const s=await start(d); obstacles(s);
  const {hitboxShapes}=await moduleContract<{hitboxShapes:(s:State,d:Data)=>Shapes}>('src/render/hitboxes.ts',['hitboxShapes']);
  const shapes=hitboxShapes(s,d); expect(shapes.obstacles,'debug obstacles must equal state obstacles').toEqual(s.obstacles);
  expect(shapes.bounds,'debug bounds must equal world rectangle').toEqual({x:-a.width/2,y:-a.height/2,width:a.width,height:a.height});
});
test('V4.21 terrain renderer has no hardcoded hex colours [control: true]',()=>{
  // Missing module is asserted by V4.19; this guard only bans colour literals if present.
  let source=''; try {source=read('src/render/terrain.ts');} catch { /* Module contract checked separately. */ }
  expect(source.match(/#[\da-f]{6}\b/gi)??[],'terrain colours must come from data').toEqual([]);
});
