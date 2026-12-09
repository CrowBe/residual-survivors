import { describe, expect, it } from 'vitest';
import { classifyBaselineError } from '../../scripts/lib/baseline';

describe('balance baseline errors', () => {
  it('treats a missing origin/main file as absent and any other git error as an error', () => {
    expect(
      classifyBaselineError("fatal: path 'balance/baseline.json' exists on disk, but not in 'origin/main'"),
    ).toBe('missing');
    expect(classifyBaselineError("fatal: path 'balance/baseline.json' does not exist in 'origin/main'")).toBe('missing');
    expect(classifyBaselineError('fatal: not a git repository')).toBe('error');
  });
});