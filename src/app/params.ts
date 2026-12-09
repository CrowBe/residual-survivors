export interface LaunchParams {
  seed: number | undefined;
  runSeconds: number | undefined;
  debug: boolean;
}

export function readLaunchParams(search: string): LaunchParams {
  const params = new URLSearchParams(search);
  const seedRaw = params.get('seed');
  const runRaw = params.get('runSeconds');
  const seed = seedRaw === null ? Number.NaN : Number(seedRaw);
  const runSeconds = runRaw === null ? Number.NaN : Number(runRaw);
  return {
    seed: Number.isInteger(seed) ? seed : undefined,
    runSeconds: Number.isFinite(runSeconds) && runSeconds > 0 ? runSeconds : undefined,
    debug: params.get('debug') === '1',
  };
}
