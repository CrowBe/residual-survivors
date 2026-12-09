import type { SimState } from '../sim/types';

export interface RsDebug {
  getSnapshot: () => SimState & { buildSha: string };
  frameDeltas: number[];
  buildSha: string;
  nanFree: boolean;
  maxEntities: number;
  observedTicks: number;
  entityCap: number;
  entityCapRespected: boolean;
  frameSampleCap: number;
}

declare global {
  interface Window {
    __rs?: RsDebug;
  }
}
