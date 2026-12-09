export function classifyBaselineError(message: string): 'missing' | 'error' {
  if (/does not exist in|exists on disk, but not in|did not match/i.test(message)) return 'missing';
  return 'error';
}

export function errorText(error: unknown): string {
  if (error instanceof Error) {
    const extra = error as Error & { stderr?: string | Buffer; stdout?: string | Buffer };
    const stderr = extra.stderr ? String(extra.stderr) : '';
    return `${error.message}\n${stderr}`.trim();
  }
  return String(error);
}
