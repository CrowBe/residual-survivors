import { expect, test } from 'vitest';
import { data, files, hostile, layout, moduleContract, read, schemaProbe, sim, start, type Shapes, type State, type Data } from './helpers';

for(const [id,width,height] of [[1,390,844],[2,360,800],[3,412,915]]) {
  test(`V3.0${id} sprites, pickup and punch scale up at ${width}x${height}`, async () => {
    const compute=await layout(); const d=await data(); const s=await start(d); const scale=compute({width:width!,height:height!},d).scale;
    const ratio=(actual:number, baseline:number, label:string):void=>{
      expect(actual/baseline, `${label} drawn pixels must be at least 1.5x main`).toBeGreaterThanOrEqual(1.5);
      expect(actual/baseline, `${label} drawn pixels must be at most 2.5x main`).toBeLessThanOrEqual(2.5);
    };
    // Main 71b856a used spriteScale 2.4 and worldScale 0.5; radii 14/13/15/26, pickup 8, punch range 58.
    for(const [label,radius,base] of [['player',d.player.radius,14],['common',d.enemies.common.radius,13],['powered',d.enemies.powered.radius,15],['boss',d.enemies.boss.radius,26]] as const)
      ratio(radius*2*d.view.spriteScale*scale,base*2*2.4*0.5,label);
    ratio(d.view.pickupSize*scale,8*0.5,'pickup');
    ratio((await sim()).punchGeometry(s,d).range*scale,58*0.5,'punch');
  });
}
test('V3.04 hudScale is 1.5 to 2.5 and schema rejects zero, negative and strings', async () => {
  const d=await data(); expect(typeof d.view.hudScale, 'view.hudScale must be a number').toBe('number');
  expect(d.view.hudScale, 'HUD scale must be at least 1.5').toBeGreaterThanOrEqual(1.5);
  expect(d.view.hudScale, 'HUD scale must be at most 2.5').toBeLessThanOrEqual(2.5);
  for(const value of [0,-1,'2']) await schemaProbe('data/view.json', row=>{row.hudScale=value;});
});
test('V3.05 app applies data hudScale through the CSS variable', () => {
  expect(read('src/app/style.css'), 'app CSS must read var(--hud-scale)').toContain('var(--hud-scale)');
  expect(files('src/app').filter(path=>/\.ts$/.test(path)).some(path=>read(path).includes('--hud-scale')&&read(path).includes('hudScale')), 'app TypeScript must set --hud-scale from hudScale').toBe(true);
});
test('V3.06 hitbox radii and arc retain sim geometry [control: true]', async () => {
  const d=await data(); const s=await start(d);
  for(const kind of ['common','powered','boss'] as const) hostile(s,d,100,100,{radius:d.enemies[kind].radius});
  const {hitboxShapes}=await moduleContract<{hitboxShapes:(s:State,d:Data)=>Shapes}>('src/render/hitboxes.ts',['hitboxShapes']);
  const shapes=hitboxShapes(s,d);
  expect(shapes.player.radius, 'player hitbox must equal entity radius').toBe(s.player.radius);
  expect(shapes.hostiles.map(h=>h.radius), 'hostile hitboxes must equal entity radii').toEqual(s.hostiles.map(h=>h.radius));
  expect(shapes.arc, 'debug arc must equal punchGeometry').toEqual((await sim()).punchGeometry(s,d));
});
