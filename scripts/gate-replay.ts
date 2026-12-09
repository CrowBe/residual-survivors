import { runReplayGate } from './lib/replay-gate';

const code = runReplayGate();
if (code !== 0) process.exit(code);
