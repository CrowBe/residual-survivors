import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('verify skill', () => {
  it('proves a preview from the Vercel check and the build stamp', () => {
    const skill = readFileSync('.agents/skills/verify-residual-survivors/SKILL.md', 'utf8');
    expect(skill).toContain('HTTP 422');
    expect(skill).toContain('EXPECT_SHA');
    expect(skill).toContain('name="build-sha"');
    expect(skill).toContain('git fetch origin main');
    expect(skill).toContain('git diff origin/main');
    expect(skill).toContain('--cache');
    expect(skill).not.toContain('commits/<sha>/deployments');
  });
});
