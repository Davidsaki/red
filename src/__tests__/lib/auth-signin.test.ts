import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/db', () => ({ sql: vi.fn(), pool: { query: vi.fn() } }));
vi.mock('@/lib/rate-limit', () => ({ isRateLimited: vi.fn() }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));
vi.mock('next-auth/providers/google', () => ({ default: () => ({ id: 'google' }) }));
vi.mock('next-auth/providers/credentials', () => ({ default: () => ({ id: 'credentials' }) }));

import { authOptions } from '@/lib/auth';
import { sql } from '@/lib/db';

const mockSql = sql as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => vi.resetAllMocks());

describe('signIn callback for an existing Google user', () => {
  it('only overwrites the name when it is empty or the placeholder, and still refreshes image', async () => {
    mockSql.mockResolvedValueOnce({ rows: [{ id: 1 }] }).mockResolvedValueOnce({ rows: [] });

    const ok = await authOptions.callbacks!.signIn!({
      user: { id: 'x', email: 'a@b.co', name: 'Google Name', image: 'https://img/1' },
      account: { provider: 'google', type: 'oauth', providerAccountId: '1' },
    } as never);

    expect(ok).toBe(true);
    const [strings, ...values] = mockSql.mock.calls[1];
    const text = strings.join('?');
    expect(text).toContain("WHEN name IS NULL OR name = '' OR name = 'User' THEN");
    expect(text).toContain('ELSE name');
    expect(text).toContain('image =');
    expect(text).toContain('email_verified = true');
    expect(values).toEqual(['Google Name', 'https://img/1', 'a@b.co']);
  });
});
