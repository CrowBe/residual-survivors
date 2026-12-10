import type { SimState } from '../sim/types';

/** Hitbox overlay for `?debug=1` only. Other debug values, including a prefixed key, stay off. */
export function isHitboxOverlayEnabled(search: string): boolean {
  return new URLSearchParams(search).get('debug') === '1';
}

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
