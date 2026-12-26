import { describe, it, expect } from 'vitest';
import { safeCallbackUrl } from '@/lib/callback-url';

describe('safeCallbackUrl', () => {
  it('accepts relative paths, keeping query strings', () => {
    expect(safeCallbackUrl('/projects/5?postular=1')).toBe('/projects/5?postular=1');
    expect(safeCallbackUrl('/dashboard')).toBe('/dashboard');
  });

  it('falls back when missing or empty', () => {
    expect(safeCallbackUrl(null)).toBe('/dashboard');
    expect(safeCallbackUrl(undefined)).toBe('/dashboard');
    expect(safeCallbackUrl('')).toBe('/dashboard');
  });

  it.each([
    'https://evil.com',
    '//evil.com',
    '/\\evil.com',
    'javascript:alert(1)',
    'projects/5',
    '/\t/evil.com',
    '/\n/evil.com',
  ])('rejects %j', (value) => {
    expect(safeCallbackUrl(value)).toBe('/dashboard');
  });

  it('uses a custom fallback', () => {
    expect(safeCallbackUrl('//x', '/')).toBe('/');
  });
});
