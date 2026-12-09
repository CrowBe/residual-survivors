import { execSync } from 'node:child_process';

export function headSha(): string {
  return execSync('git rev-parse HEAD', { encoding: 'utf8' }).trim();
}
