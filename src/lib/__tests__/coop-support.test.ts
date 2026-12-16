import { describe, expect, it } from 'vitest';
import { DEFAULT_COOP_SUPPORT_PROGRAMS, normalizeCoopSupportPrograms } from '../coop-support';

describe('coop-support', () => {
  it('returns default Moroccan cooperative support programs when empty or null', () => {
    const programs = normalizeCoopSupportPrograms(null);
    expect(programs.length).toBeGreaterThanOrEqual(4);
    expect(programs.every((p) => p.steps.length > 0)).toBe(true);
    expect(programs.some((p) => p.id === 'fda_green_generation')).toBe(true);
  });

  it('clones custom programs safely without mutating defaults', () => {
    const first = normalizeCoopSupportPrograms(undefined);
    first[0].steps[0].done = !DEFAULT_COOP_SUPPORT_PROGRAMS[0].steps[0].done;
    const second = normalizeCoopSupportPrograms(undefined);
    expect(second[0].steps[0].done).toBe(DEFAULT_COOP_SUPPORT_PROGRAMS[0].steps[0].done);
  });
});
