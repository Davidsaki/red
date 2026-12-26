import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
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
vi.mock('@/lib/email', () => ({ sendGuestApplicationConfirmEmail: vi.fn() }));
vi.mock('@/lib/tokens', () => ({
  generateToken: vi.fn(() => 'rawtoken123'),
  validateTurnstile: vi.fn(),
  createMagicLinkToken: vi.fn(),
}));

import { POST as requestPOST } from '@/app/api/applications/guest/route';
import { POST as confirmPOST } from '@/app/api/applications/guest/confirm/route';
import { sql, pool } from '@/lib/db';
import { isRateLimited } from '@/lib/rate-limit';
import { sendGuestApplicationConfirmEmail } from '@/lib/email';
import { validateTurnstile, createMagicLinkToken } from '@/lib/tokens';

const mockSql = sql as unknown as ReturnType<typeof vi.fn>;
const mockPoolQuery = pool.query as unknown as ReturnType<typeof vi.fn>;
const mockLimited = isRateLimited as ReturnType<typeof vi.fn>;
const mockMail = sendGuestApplicationConfirmEmail as ReturnType<typeof vi.fn>;
const mockTurnstile = validateTurnstile as ReturnType<typeof vi.fn>;
const mockMagic = createMagicLinkToken as ReturnType<typeof vi.fn>;

function req(path: string, body: unknown): NextRequest {
  return new NextRequest(new URL(`http://localhost:3000${path}`), {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

const validBody = {
  project_id: 7,
  proposal: 'Tengo diez años de experiencia en este tipo de obras.',
  bid: 500000,
  name: 'Ana Pérez',
  email: 'ana@example.com',
  cfToken: 'tok',
};

beforeEach(() => {
  vi.resetAllMocks();
  (pool.connect as unknown as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
    query: mockClientQuery,
    release: mockRelease,
  }));
  mockLimited.mockResolvedValue(false);
  mockTurnstile.mockResolvedValue(true);
  mockMail.mockResolvedValue(undefined);
  mockMagic.mockResolvedValue('magic-abc');
  mockPoolQuery.mockResolvedValue({ rows: [] });
  mockSql.mockResolvedValue({ rows: [{ id: 7, title: 'Pintar fachada', status: 'open' }] });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/applications/guest', () => {
  it('returns 400 on invalid body', async () => {
    const res = await requestPOST(req('/api/applications/guest', { ...validBody, email: 'nope' }));
    expect(res.status).toBe(400);
    expect(mockPoolQuery).not.toHaveBeenCalled();
  });

  it('returns 400 when the proposal is too short', async () => {
    const res = await requestPOST(req('/api/applications/guest', { ...validBody, proposal: 'corta' }));
    expect(res.status).toBe(400);
  });

  it('returns 429 when rate limited, keyed by ip and email', async () => {
    mockLimited.mockResolvedValue(true);
    const res = await requestPOST(req('/api/applications/guest', validBody));
    expect(res.status).toBe(429);
    expect(mockLimited).toHaveBeenCalledWith('guest-apply:ip:1.2.3.4', 'guest-apply:email:ana@example.com');
    expect(mockMail).not.toHaveBeenCalled();
  });

  it('requires the Turnstile token in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const { cfToken: _omit, ...withoutToken } = validBody;
    const res = await requestPOST(req('/api/applications/guest', withoutToken));
    expect(res.status).toBe(400);
    expect(mockTurnstile).not.toHaveBeenCalled();
    expect(mockMail).not.toHaveBeenCalled();
  });

  it('rejects a failed Turnstile verification in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    mockTurnstile.mockResolvedValue(false);
    const res = await requestPOST(req('/api/applications/guest', validBody));
    expect(res.status).toBe(400);
    expect(mockMail).not.toHaveBeenCalled();
  });

  it('returns 404 when the project does not exist', async () => {
    mockSql.mockResolvedValue({ rows: [] });
    const res = await requestPOST(req('/api/applications/guest', validBody));
    expect(res.status).toBe(404);
  });

  it('returns 400 when the project is closed', async () => {
    mockSql.mockResolvedValue({ rows: [{ id: 7, title: 'X', status: 'in_progress' }] });
    const res = await requestPOST(req('/api/applications/guest', validBody));
    expect(res.status).toBe(400);
    expect(mockPoolQuery).not.toHaveBeenCalled();
  });

  it('stores the token hash (never the raw token) and sends the email', async () => {
    const res = await requestPOST(req('/api/applications/guest', validBody));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });

    const [text, params] = mockPoolQuery.mock.calls[0] as [string, unknown[]];
    expect(text).toContain('INSERT INTO guest_applications');
    expect(params[0]).toBe(crypto.createHash('sha256').update('rawtoken123').digest('hex'));
    expect(params).not.toContain('rawtoken123');
    expect(params[1]).toBe('ana@example.com');
    expect(mockMail).toHaveBeenCalledWith('ana@example.com', 'rawtoken123', 'Pintar fachada');
  });
});

function norm(text: unknown): string {
  return String(text).replace(/\s+/g, ' ').trim();
}
function sqlCalls(): string[] {
  return mockClientQuery.mock.calls.map((c) => norm(c[0]));
}

interface ConfirmFixture {
  claim?: boolean;
  existingUser?: boolean;
  existingEmail?: string;
  projectStatus?: string | null;
  employerId?: number;
  inserted?: boolean;
}

function setupConfirm(f: ConfirmFixture = {}): void {
  const { claim = true, existingUser = false, existingEmail = 'ana@example.com', projectStatus = 'open', employerId = 99, inserted = true } = f;
  mockClientQuery.mockImplementation(async (text: string) => {
    const t = norm(text);
    if (t.startsWith('UPDATE guest_applications')) {
      return {
        rows: claim
          ? [{ email: 'ana@example.com', name: 'Ana Pérez', project_id: 7, proposal: 'propuesta', bid: '500000.00' }]
          : [],
      };
    }
    if (t.startsWith('SELECT id, email FROM users')) return { rows: existingUser ? [{ id: 5, email: existingEmail }] : [] };
    if (t.startsWith('INSERT INTO users')) return { rows: [{ id: 6 }] };
    if (t.startsWith('SELECT status, employer_id FROM projects')) {
      return { rows: projectStatus === null ? [] : [{ status: projectStatus, employer_id: employerId }] };
    }
    if (t.startsWith('INSERT INTO applications')) return { rows: inserted ? [{ id: 1 }] : [] };
    return { rows: [] };
  });
}

describe('POST /api/applications/guest/confirm', () => {
  it('returns 400 when the token is missing or too long', async () => {
    expect((await confirmPOST(req('/api/applications/guest/confirm', {}))).status).toBe(400);
    expect((await confirmPOST(req('/api/applications/guest/confirm', { token: 'a'.repeat(129) }))).status).toBe(400);
  });

  it('returns 429 when rate limited', async () => {
    mockLimited.mockResolvedValue(true);
    const res = await confirmPOST(req('/api/applications/guest/confirm', { token: 'abc' }));
    expect(res.status).toBe(429);
  });

  it('rejects an invalid, used or expired token and rolls back', async () => {
    setupConfirm({ claim: false });
    const res = await confirmPOST(req('/api/applications/guest/confirm', { token: 'abc' }));
    expect(res.status).toBe(400);
    expect(sqlCalls()).toContain('ROLLBACK');
    expect(sqlCalls()).not.toContain('COMMIT');
    expect(mockMagic).not.toHaveBeenCalled();
  });

  it('claims atomically by hash, creates a verified user and sends the application', async () => {
    setupConfirm();
    const res = await confirmPOST(req('/api/applications/guest/confirm', { token: 'abc' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, outcome: 'sent', projectId: 7, magicToken: 'magic-abc' });

    const claimCall = mockClientQuery.mock.calls.find((c) => norm(c[0]).startsWith('UPDATE guest_applications'))!;
    expect(norm(claimCall[0])).toContain('used_at IS NULL');
    expect(norm(claimCall[0])).toContain('expires_at > NOW()');
    expect(claimCall[1]).toEqual([crypto.createHash('sha256').update('abc').digest('hex')]);

    const calls = sqlCalls();
    expect(calls.some((c) => c.startsWith('INSERT INTO users') && c.includes('email_verified'))).toBe(true);
    expect(calls).toContain('COMMIT');
    expect(mockMagic).toHaveBeenCalledWith('ana@example.com');
    expect(mockRelease).toHaveBeenCalled();
  });

  it('verifies an existing user without creating one', async () => {
    setupConfirm({ existingUser: true });
    const res = await confirmPOST(req('/api/applications/guest/confirm', { token: 'abc' }));
    expect((await res.json()).outcome).toBe('sent');
    const calls = sqlCalls();
    expect(calls.some((c) => c.startsWith('INSERT INTO users'))).toBe(false);
    expect(calls.some((c) => c.startsWith('UPDATE users SET email_verified = true'))).toBe(true);
  });

  it('matches an existing account case-insensitively and logs in with its stored email', async () => {
    setupConfirm({ existingUser: true, existingEmail: 'Ana@Example.com' });
    const res = await confirmPOST(req('/api/applications/guest/confirm', { token: 'abc' }));
    expect((await res.json()).outcome).toBe('sent');
    const lookup = sqlCalls().find((c) => c.startsWith('SELECT id, email FROM users'))!;
    expect(lookup).toContain('LOWER(email) = LOWER($1)');
    expect(mockMagic).toHaveBeenCalledWith('Ana@Example.com');
  });

  it('reports own_project without inserting an application', async () => {
    setupConfirm({ existingUser: true, employerId: 5 });
    const res = await confirmPOST(req('/api/applications/guest/confirm', { token: 'abc' }));
    expect((await res.json()).outcome).toBe('own_project');
    expect(sqlCalls().some((c) => c.startsWith('INSERT INTO applications'))).toBe(false);
    expect(sqlCalls()).toContain('COMMIT');
  });

  it('reports already_applied when ON CONFLICT inserts nothing', async () => {
    setupConfirm({ existingUser: true, inserted: false });
    const res = await confirmPOST(req('/api/applications/guest/confirm', { token: 'abc' }));
    expect((await res.json()).outcome).toBe('already_applied');
    expect(sqlCalls().find((c) => c.startsWith('INSERT INTO applications'))).toContain('ON CONFLICT (project_id, freelancer_id) DO NOTHING');
  });

  it('reports project_closed but still creates the account', async () => {
    setupConfirm({ projectStatus: 'completed' });
    const res = await confirmPOST(req('/api/applications/guest/confirm', { token: 'abc' }));
    const data = await res.json();
    expect(data.outcome).toBe('project_closed');
    expect(data.magicToken).toBe('magic-abc');
    expect(sqlCalls().some((c) => c.startsWith('INSERT INTO users'))).toBe(true);
    expect(sqlCalls().some((c) => c.startsWith('INSERT INTO applications'))).toBe(false);
  });

  it('rolls back and returns 500 on a database error', async () => {
    setupConfirm();
    mockClientQuery.mockImplementation(async (text: string) => {
      const t = norm(text);
      if (t.startsWith('UPDATE guest_applications')) {
        return { rows: [{ email: 'a@b.co', name: 'Ana', project_id: 7, proposal: 'p', bid: null }] };
      }
      if (t.startsWith('SELECT id, email FROM users')) throw new Error('boom');
      return { rows: [] };
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await confirmPOST(req('/api/applications/guest/confirm', { token: 'abc' }));
    expect(res.status).toBe(500);
    expect(sqlCalls()).toContain('ROLLBACK');
    expect(sqlCalls()).not.toContain('COMMIT');
    expect(mockMagic).not.toHaveBeenCalled();
    expect(mockRelease).toHaveBeenCalled();
    spy.mockRestore();
  });
});
