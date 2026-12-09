import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { json } from './scratch';

export interface ImportRenderData {
  silhouette: { palette: Record<string, string>; proportions: Record<string, number> };
  camera: { near: number; far: number };
}

export function readRenderData(cwd: string): ImportRenderData {
  expect(existsSync(join(cwd, 'data/import-render.json')), 'data/import-render.json must exist').toBe(true);
  return json(cwd, 'data/import-render.json') as ImportRenderData;
}

// Used only for malformed-data probes when the base commit has no file to corrupt.
// Once the data file exists, probes always mutate the actual product data instead.
export function renderProbeData(cwd: string): ImportRenderData {
  return existsSync(join(cwd, 'data/import-render.json')) ? readRenderData(cwd) : {
    silhouette: { palette: { body: '#f0d8b0', mark: '#2a2420' }, proportions: { bodyCentreY: 0.58, bodyRadiusX: 0.28 } },
    camera: { near: 0.01, far: 100 },
  };
}
