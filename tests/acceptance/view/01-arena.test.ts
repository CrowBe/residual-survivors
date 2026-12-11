import { expect, test } from 'vitest';
import { arena, data, files, identifiers, input, layout, quiet, raw, read, sim, start } from './helpers';

test('V1.01 rectangle data replaces circular arena and camera lift', async () => {
  arena(await data());
  expect(raw('data/sim.json'), 'sim data must remove arenaRadius').not.toHaveProperty('arenaRadius');
  for (const key of ['arenaRing', 'cameraLift']) expect(raw('data/view.json'), `view data must remove ${key}`).not.toHaveProperty(key);
});
test('V1.02 arenaRadius is removed from src, scripts, schemas and data', () => {
  const matches = ['src', 'scripts', 'schemas', 'data'].flatMap(files).filter(path => read(path).includes('arenaRadius'));
  expect(matches, 'arenaRadius must be removed everywhere in product code and data').toEqual([]);
});
test('V1.03 render has no mask or floorMask identifiers', () => {
  const matches = files('src/render').filter(path => identifiers(path).some(name => /^(mask|floorMask)$/.test(name)));
  expect(matches, 'render must remove mask and floorMask identifiers').toEqual([]);
});
test('V1.04 no fog or vision identifiers or data keys [control: true]', () => {
  expect(files('src').filter(path => /\.[cm]?tsx?$/.test(path)).flatMap(path => identifiers(path).filter(name => /vision|fog/i.test(name))), 'src must have no fog or vision identifiers').toEqual([]);
  const keys = (value: unknown): string[] => value && typeof value === 'object' ? Object.entries(value).flatMap(([key, child]) => [key, ...keys(child)]) : [];
  expect(files('data').flatMap(path => keys(raw(path))).filter(key => /vision|fog/i.test(key)), 'data must have no fog or vision keys').toEqual([]);
});
for (const [index, width, height, coverage] of [[5,390,844,.9],[6,360,800,.9],[7,412,915,.9],[8,375,667,.75],[9,1280,720,0],[10,800,1280,0]]) {
  test(`V1.${String(index).padStart(2,'0')} contain-fit centred arena at ${width}x${height}`, async () => {
    const compute = await layout(); const d = await data(); const world = arena(d);
    const result = compute({ width: width!, height: height! }, d); const a = result.arena;
    expect(result.scale, 'layout scale must be positive').toBeGreaterThan(0);
    expect(Math.abs(a.width - world.width * result.scale), 'screen arena width must equal world width times scale').toBeLessThanOrEqual(1e-6);
    expect(Math.abs(a.height - world.height * result.scale), 'screen arena height must equal world height times scale').toBeLessThanOrEqual(1e-6);
    expect(a.x, 'arena left must be in viewport').toBeGreaterThanOrEqual(-1e-6);
    expect(a.y, 'arena top must be in viewport').toBeGreaterThanOrEqual(-1e-6);
    expect(a.x + a.width, 'arena right must be in viewport').toBeLessThanOrEqual(width! + 1e-6);
    expect(a.y + a.height, 'arena bottom must be in viewport').toBeLessThanOrEqual(height! + 1e-6);
    expect(Math.abs(a.x + a.width/2 - width!/2), 'arena must be horizontally centred').toBeLessThanOrEqual(1);
    expect(Math.abs(a.y + a.height/2 - height!/2), 'arena must be vertically centred').toBeLessThanOrEqual(1);
    expect(a.width*a.height/(width!*height!), 'phone arena must meet viewport coverage').toBeGreaterThanOrEqual(coverage! - 1e-6);
    expect(Math.abs(result.originX - (a.x+a.width/2)), 'world zero must map to arena centre X').toBeLessThanOrEqual(1e-6);
    expect(Math.abs(result.originY - (a.y+a.height/2)), 'world zero must map to arena centre Y').toBeLessThanOrEqual(1e-6);
    expect(Math.abs(result.scale - Math.min(width!/world.width, height!/world.height)), 'layout must contain-fit').toBeLessThanOrEqual(1e-6);
  });
}
for (const [i, x, y] of [[11,1,0],[12,-1,0],[13,0,-1],[14,0,1],[15,1,1]]) {
  test(`V1.${i} player reaches rectangular boundary moving ${x},${y}`, async () => {
    const d = await quiet(); const a = arena(d); const api = await sim(); let s = await start(d); s.obstacles = [];
    const maxX = a.width/2-s.player.radius; const maxY = a.height/2-s.player.radius;
    const ticks = Math.ceil(Math.hypot(a.width,a.height)/d.player.speed*d.sim.tickHz*4);
    s.runTicks = ticks + 1;
    let previousX = s.player.x;
    for (let t=0;t<ticks;t++) {
      s = api.step(s,input(x!,y!),d) as typeof s;
      expect(Math.abs(s.player.x), 'player circle must stay inside rectangle X on every tick').toBeLessThanOrEqual(maxX+1e-6);
      expect(Math.abs(s.player.y), 'player circle must stay inside rectangle Y on every tick').toBeLessThanOrEqual(maxY+1e-6);
      if (x===1) expect(s.player.x, 'rightward movement must be monotonic').toBeGreaterThanOrEqual(previousX-1e-6);
      previousX=s.player.x;
    }
    expect(Math.abs(s.player.x-x!*maxX), 'player must reach the exact rectangle X boundary').toBeLessThanOrEqual(1e-6);
    expect(Math.abs(s.player.y-y!*maxY), 'player must reach the exact rectangle Y boundary').toBeLessThanOrEqual(1e-6);
    // Main's old circular limit was 340. Only require crossing it if the new rectangle permits it.
    if (x===1 && y===1 && Math.hypot(maxX,maxY)>340) expect(Math.hypot(s.player.x,s.player.y), 'free rectangle corner must extend beyond old radius when allowed').toBeGreaterThan(340);
  });
}
test('V1.16 sim functions remain independent of viewport [control: true]', async () => {
  const api = await sim();
  expect(api.step.length, 'step has only state, input and data parameters').toBeLessThanOrEqual(3);
  expect(api.createState.length, 'createState has no viewport parameter').toBeLessThanOrEqual(3);
  expect(files('src/sim').filter(path => /\b(window|innerWidth|innerHeight|document|viewport|screen)\b/.test(read(path))), 'sim must not read viewport or DOM').toEqual([]);
});
