import type { SimState } from '../sim/types';

export interface RsDebug {
  getSnapshot: () => SimState;
  frameDeltas: number[];
}

declare global {
  interface Window {
    __rs?: RsDebug;
  }
}
