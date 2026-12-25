import { describe, it, expect } from 'vitest';
import { parseBudget } from '@/lib/budget';

describe('parseBudget', () => {
  it('returns null for empty values', () => {
    expect(parseBudget(null)).toBeNull();
    expect(parseBudget(undefined)).toBeNull();
    expect(parseBudget('')).toBeNull();
  });

  it('returns null for non-numeric values', () => {
    expect(parseBudget('abc')).toBeNull();
    expect(parseBudget(NaN)).toBeNull();
    expect(parseBudget(Infinity)).toBeNull();
  });

  it('parses numbers and pg decimal strings', () => {
    expect(parseBudget('500000.00')).toBe(500000);
    expect(parseBudget(150000000)).toBe(150000000);
    expect(parseBudget('0')).toBe(0);
  });
});
