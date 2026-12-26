import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { NextRequest } from 'next/server';

const { mockClientQuery, mockRelease } = vi.hoisted(() => ({
  mockClientQuery: vi.fn(),
  mockRelease: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  sql: vi.fn(),
  pool: {
    query: vi.fn(),
    connect: vi.fn(async () => ({ query: mockClientQuery, release: mockRelease })),
  },
}));
vi.mock('@/lib/rate-limit', () => ({ isRateLimited: vi.fn(), getClientIp: vi.fn(() => '1.2.3.4') }));
vi.mock('@/lib/email', () => ({
  getAdminEmails: vi.fn(),
  sendAccountDeletedAdminEmail: vi.fn(),
  sendApplicationClosedEmail: vi.fn(),
}));

import { POST } from '@/app/api/account/delete/route';
import { anonymizeUser, AccountDeletionNotAllowedError } from '@/lib/account-deletion';
import { pool } from '@/lib/db';
import { isRateLimited } from '@/lib/rate-limit';
import { getAdminEmails, sendAccountDeletedAdminEmail, sendApplicationClosedEmail } from '@/lib/email';

const mockLimited = isRateLimited as ReturnType<typeof vi.fn>;
const mockAdmins = getAdminEmails as ReturnType<typeof vi.fn>;
const mockClosedMail = sendApplicationClosedEmail as ReturnType<typeof vi.fn>;
const mockAdminMail = sendAccountDeletedAdminEmail as ReturnType<typeof vi.fn>;

function req(body: unknown): NextRequest {
  return new NextRequest(new URL('http://localhost:3000/api/account/delete'), {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

function norm(text: unknown): string {
  return String(text).replace(/\s+/g, ' ').trim();
}

function sqlCalls(): string[] {
  return mockClientQuery.mock.calls.map((c) => norm(c[0]));
}

interface Fixture {
  claim?: boolean;
  role?: string | null;
  deletedAt?: Date | null;
  inProgressProject?: boolean;
  applicants?: boolean;
}

function setupDb(f: Fixture = {}): void {
  const { claim = true, role = null, deletedAt = null, inProgressProject = false, applicants = false } = f;
  mockClientQuery.mockImplementation(async (text: string) => {
    const t = norm(text);
    if (t.startsWith('UPDATE account_deletion_tokens')) return { rows: claim ? [{ user_id: 9 }] : [] };
    if (t.startsWith('SELECT email, role, deleted_at FROM users')) {
      return { rows: [{ email: 'real@example.com', role, deleted_at: deletedAt }] };
    }
    if (t.startsWith("UPDATE projects SET status = 'cancelled'")) return { rows: [{ id: 41 }, { id: 42 }] };
    if (t.startsWith('WITH closed AS')) {
      return {
        rows: applicants
          ? [{ email: 'free@example.com', name: 'Ana', project_id: 41, title: 'Obra', status: 'cancelled' }]
          : [],
      };
    }
    if (t.includes("status = 'in_progress'")) return { rows: inProgressProject ? [{ title: 'Obra' }] : [] };
    return { rows: [] };
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  (pool.connect as unknown as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
    query: mockClientQuery,
    release: mockRelease,
  }));
  mockLimited.mockResolvedValue(false);
  mockAdmins.mockReturnValue(['admin@example.com']);
  mockAdminMail.mockResolvedValue(undefined);
  mockClosedMail.mockResolvedValue(undefined);
});

describe('POST /api/account/delete', () => {
  it('returns 400 on an invalid body without touching the DB', async () => {
    const res = await POST(req({}));
    expect(res.status).toBe(400);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('returns 429 when rate limited', async () => {
    mockLimited.mockResolvedValue(true);
    const res = await POST(req({ token: 'abc' }));
    expect(res.status).toBe(429);
    expect(mockLimited).toHaveBeenCalledWith('account-delete:ip:1.2.3.4');
  });

  it('returns 400 for an invalid/expired/used token and does not anonymize', async () => {
    setupDb({ claim: false });
    const res = await POST(req({ token: 'abc' }));
    expect(res.status).toBe(400);
    const calls = sqlCalls();
    expect(calls).toContain('ROLLBACK');
    expect(calls).not.toContain('COMMIT');
    expect(calls.some((c) => c.startsWith('UPDATE users'))).toBe(false);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it('claims the token by its SHA-256 hash with the atomic UPDATE', async () => {
    setupDb({ claim: false });
    await POST(req({ token: 'abc' }));
    const claimCall = mockClientQuery.mock.calls.find((c) => norm(c[0]).startsWith('UPDATE account_deletion_tokens'))!;
    expect(norm(claimCall[0])).toContain('used_at IS NULL');
    expect(claimCall[1]).toEqual([crypto.createHash('sha256').update('abc').digest('hex')]);
  });

  it('returns 409 and rolls back (token not consumed) when blocked', async () => {
    setupDb({ inProgressProject: true });
    const res = await POST(req({ token: 'abc' }));
    const data = await res.json();
    expect(res.status).toBe(409);
    expect(data.blockers[0]).toContain('Obra');
    const calls = sqlCalls();
    expect(calls).toContain('ROLLBACK');
    expect(calls).not.toContain('COMMIT');
    expect(calls.some((c) => c.startsWith('UPDATE users'))).toBe(false);
    expect(mockAdminMail).not.toHaveBeenCalled();
  });

  it('anonymizes, commits and notifies admins on success', async () => {
    setupDb();
    const res = await POST(req({ token: 'abc' }));
    expect(res.status).toBe(200);
    const calls = sqlCalls();
    expect(calls[0]).toBe('BEGIN');
    expect(calls.some((c) => c.startsWith('UPDATE users SET name = \'Usuario eliminado\''))).toBe(true);
    expect(calls.some((c) => c.startsWith('DELETE FROM magic_link_tokens'))).toBe(true);
    expect(calls.some((c) => c.startsWith("UPDATE projects SET status = 'cancelled'"))).toBe(true);
    expect(calls.some((c) => c.startsWith('DELETE FROM applications'))).toBe(true);
    expect(calls[calls.length - 1]).toBe('COMMIT');
    expect(mockAdminMail).toHaveBeenCalledWith(['admin@example.com'], 9, expect.any(Date));
    // magic links are removed by the ORIGINAL email
    const magic = mockClientQuery.mock.calls.find((c) => norm(c[0]).startsWith('DELETE FROM magic_link_tokens'))!;
    expect(magic[1]).toEqual(['real@example.com']);
  });

  it('closes applications of the cancelled projects and emails applicants after COMMIT', async () => {
    setupDb({ applicants: true });
    mockClosedMail.mockImplementation(async () => {
      expect(sqlCalls()).toContain('COMMIT');
    });
    const res = await POST(req({ token: 'abc' }));
    expect(res.status).toBe(200);
    const closing = mockClientQuery.mock.calls.find((c) => norm(c[0]).startsWith('WITH closed AS'))!;
    expect(closing[1]).toEqual([[41, 42]]);
    expect(mockClosedMail).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'free@example.com', projectTitle: 'Obra', reason: 'cancelled' })
    );
  });

  it('does not email applicants when the deletion is blocked', async () => {
    setupDb({ inProgressProject: true, applicants: true });
    await POST(req({ token: 'abc' }));
    expect(mockClosedMail).not.toHaveBeenCalled();
  });

  it('still succeeds when the applicant email fails', async () => {
    setupDb({ applicants: true });
    mockClosedMail.mockRejectedValue(new Error('Resend: boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(req({ token: 'abc' }));
    expect(res.status).toBe(200);
    expect(mockAdminMail).toHaveBeenCalled();
  });

  it('still succeeds when the admin email fails', async () => {
    setupDb();
    mockAdminMail.mockRejectedValue(new Error('Resend: boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await POST(req({ token: 'abc' }));
    expect(res.status).toBe(200);
    expect(sqlCalls()).toContain('COMMIT');
  });
});

describe('anonymizeUser', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('refuses admin accounts without modifying anything', async () => {
    setupDb({ role: 'admin' });
    await expect(anonymizeUser({ query: mockClientQuery } as never, 1)).rejects.toBeInstanceOf(AccountDeletionNotAllowedError);
    expect(sqlCalls().some((c) => c.startsWith('UPDATE') || c.startsWith('DELETE'))).toBe(false);
  });

  it('returns notices for applicants of the cancelled open projects of the owner', async () => {
    setupDb({ applicants: true });
    const notices = await anonymizeUser({ query: mockClientQuery } as never, 9);
    expect(notices).toEqual([
      { email: 'free@example.com', name: 'Ana', projectId: 41, projectTitle: 'Obra', reason: 'cancelled' },
    ]);
  });

  it('refuses already-deleted accounts', async () => {
    setupDb({ deletedAt: new Date() });
    await expect(anonymizeUser({ query: mockClientQuery } as never, 1)).rejects.toBeInstanceOf(AccountDeletionNotAllowedError);
    expect(sqlCalls().some((c) => c.startsWith('UPDATE') || c.startsWith('DELETE'))).toBe(false);
  });
});
