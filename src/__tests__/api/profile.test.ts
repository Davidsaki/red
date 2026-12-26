import { describe, it, expect, vi, beforeEach } from 'vitest';
import crypto from 'crypto';
import { NextRequest } from 'next/server';

const { mockQuery, mockClientQuery, mockRelease } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockClientQuery: vi.fn(),
  mockRelease: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  sql: vi.fn(),
  pool: {
    query: mockQuery,
    connect: vi.fn(async () => ({ query: mockClientQuery, release: mockRelease })),
  },
}));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('next-auth', () => ({ getServerSession: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ isRateLimited: vi.fn() }));
vi.mock('@/lib/email', () => ({
  sendAccountDeletionConfirmEmail: vi.fn(),
}));

import { GET, PUT } from '@/app/api/profile/route';
import { POST as deletionPOST } from '@/app/api/profile/deletion-request/route';
import { sql, pool } from '@/lib/db';
import { getServerSession } from 'next-auth';
import { isRateLimited } from '@/lib/rate-limit';
import { sendAccountDeletionConfirmEmail } from '@/lib/email';

const mockSql = sql as unknown as ReturnType<typeof vi.fn>;
const mockSession = getServerSession as ReturnType<typeof vi.fn>;
const mockLimited = isRateLimited as ReturnType<typeof vi.fn>;
const mockSend = sendAccountDeletionConfirmEmail as ReturnType<typeof vi.fn>;

function putReq(body: unknown): NextRequest {
  return new NextRequest(new URL('http://localhost:3000/api/profile'), {
    method: 'PUT',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  (pool.connect as unknown as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
    query: mockClientQuery,
    release: mockRelease,
  }));
});

const USER_ROW = {
  id: 7,
  name: 'Ana',
  email: 'me@example.com',
  image: null,
  bio: null,
  phone: null,
  phone_consent_at: null,
  department_code: null,
  municipality_code: null,
  created_at: new Date('2026-01-01T00:00:00Z'),
  has_password: false,
};

interface DbFixture {
  /** Rows returned by the "SELECT id, name FROM categories" validation query. */
  categories?: { id: number; name: string }[];
  /** Rows returned by the "FROM category_skills cs WHERE cs.id = ANY" validation query. */
  skillsById?: Record<string, unknown>[];
  /** Rows returned by the category-wide skill lookup used for new skills. */
  categorySkills?: Record<string, unknown>[];
  aliases?: Record<string, unknown>[];
  pendingCount?: number;
  insertedId?: number;
}

function sqlCalls(): string[] {
  return mockClientQuery.mock.calls.map((c) => String(c[0]).replace(/\s+/g, ' ').trim());
}

function setupDb(fixture: DbFixture = {}): void {
  mockClientQuery.mockImplementation(async (text: string) => {
    const t = text.replace(/\s+/g, ' ').trim();
    if (t.startsWith('UPDATE users')) return { rows: [{ id: 7 }] };
    if (t.startsWith('SELECT id, name FROM categories')) return { rows: fixture.categories ?? [] };
    if (t.includes('FROM category_skills cs WHERE cs.id = ANY')) return { rows: fixture.skillsById ?? [] };
    if (t.includes('FROM category_skills cs WHERE cs.category_id = ANY')) return { rows: fixture.categorySkills ?? [] };
    if (t.includes('FROM taxonomy_aliases')) return { rows: fixture.aliases ?? [] };
    if (t.startsWith('SELECT count(*)')) return { rows: [{ n: fixture.pendingCount ?? 0 }] };
    if (t.startsWith('INSERT INTO category_skills')) return { rows: [{ id: fixture.insertedId ?? 900 }] };
    if (t.includes('FROM users WHERE id')) return { rows: [USER_ROW] };
    if (t.includes('FROM user_categories uc')) return { rows: (fixture.categories ?? []).map((c) => ({ id: c.id, name: c.name })) };
    if (t.includes('FROM user_skills us')) return { rows: [] };
    return { rows: [] };
  });
}

function setupSession(): void {
  mockSession.mockResolvedValue({ user: { email: 'me@example.com' } });
}

describe('GET /api/profile', () => {
  it('returns 401 without session', async () => {
    mockSession.mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
  });

  it('selects by the session email, includes oficios and never selects the hash itself', async () => {
    setupSession();
    mockQuery.mockImplementation(async (text: string) => {
      if (text.includes('FROM users')) return { rows: [{ ...USER_ROW, has_password: true }] };
      if (text.includes('FROM user_categories')) return { rows: [{ id: 1, name: 'Plomería' }] };
      return { rows: [{ id: 5, name: 'Enchapado', category_id: 1, status: 'pending' }] };
    });

    const res = await GET();
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.profile.has_password).toBe(true);
    expect(data.profile).not.toHaveProperty('password_hash');
    expect(data.profile).not.toHaveProperty('id');
    expect(data.profile.categories).toEqual([{ id: 1, name: 'Plomería' }]);
    expect(data.profile.skills[0].status).toBe('pending');
    const [text, params] = mockQuery.mock.calls[0];
    expect(params).toEqual(['me@example.com']);
    expect(text).toContain('password_hash IS NOT NULL) AS has_password');
    expect(text).not.toMatch(/SELECT[^)]*\bpassword_hash\b\s*,/);
  });
});

describe('PUT /api/profile', () => {
  it('returns 401 without session', async () => {
    mockSession.mockResolvedValue(null);
    expect((await PUT(putReq({ name: 'Ana' }))).status).toBe(401);
  });

  it('returns 400 on invalid body without touching the database', async () => {
    setupSession();
    const res = await PUT(putReq({ name: 'A' }));
    expect(res.status).toBe(400);
    expect(mockClientQuery).not.toHaveBeenCalled();
  });

  it('rejects a phone without consent', async () => {
    setupSession();
    const res = await PUT(putReq({ name: 'Ana', phone: '3001234567', phone_consent: false }));
    expect(res.status).toBe(400);
    expect(mockClientQuery).not.toHaveBeenCalled();
  });

  it('updates only the caller row with the consent CASE, in a committed transaction', async () => {
    setupSession();
    setupDb();

    const res = await PUT(
      putReq({ name: 'Ana', phone: '300 123 4567', phone_consent: true, email: 'other@example.com', id: 9 })
    );

    expect(res.status).toBe(200);
    const calls = sqlCalls();
    expect(calls[0]).toBe('BEGIN');
    expect(calls).toContain('COMMIT');
    expect(calls).not.toContain('ROLLBACK');
    const updateCall = mockClientQuery.mock.calls.find((c) => String(c[0]).includes('UPDATE users'));
    expect(updateCall).toBeDefined();
    const [text, params] = updateCall as [string, unknown[]];
    expect(text).toContain('WHERE email = $6');
    expect(text).toContain('WHEN phone = $5::varchar AND phone_consent_at IS NOT NULL THEN phone_consent_at');
    expect(text).toContain('ELSE NOW()');
    expect(text).toMatch(/RETURNING id\s*$/);
    expect(params[4]).toBe('+573001234567');
    expect(params[5]).toBe('me@example.com');
    const data = await res.json();
    expect(data.profile).not.toHaveProperty('password_hash');
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it('rejects an invalid oficio and rolls back', async () => {
    setupSession();
    setupDb({ categories: [] });

    const res = await PUT(putReq({ name: 'Ana', categories: [3] }));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Oficio inválido');
    expect(sqlCalls()).toContain('ROLLBACK');
    expect(sqlCalls()).not.toContain('COMMIT');
    expect(sqlCalls().some((c) => c.startsWith('DELETE'))).toBe(false);
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });

  it('rejects a skill that belongs to an unselected oficio', async () => {
    setupSession();
    setupDb({
      categories: [{ id: 1, name: 'Plomería' }],
      skillsById: [{ id: 20, category_id: 2, status: 'approved', suggested_by: null, mine: false }],
    });

    const res = await PUT(putReq({ name: 'Ana', categories: [1], skills: [20] }));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Especialidad inválida');
    expect(sqlCalls()).toContain('ROLLBACK');
  });

  it('rejects an unknown skill id', async () => {
    setupSession();
    setupDb({ categories: [{ id: 1, name: 'Plomería' }], skillsById: [] });

    const res = await PUT(putReq({ name: 'Ana', categories: [1], skills: [99] }));

    expect(res.status).toBe(400);
  });

  it("rejects another user's pending skill", async () => {
    setupSession();
    setupDb({
      categories: [{ id: 1, name: 'Plomería' }],
      skillsById: [{ id: 20, category_id: 1, status: 'pending', suggested_by: 99, mine: false }],
    });

    const res = await PUT(putReq({ name: 'Ana', categories: [1], skills: [20] }));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Especialidad inválida');
  });

  it('accepts my own pending skill', async () => {
    setupSession();
    setupDb({
      categories: [{ id: 1, name: 'Plomería' }],
      skillsById: [{ id: 20, category_id: 1, status: 'pending', suggested_by: 7, mine: false }],
    });

    const res = await PUT(putReq({ name: 'Ana', categories: [1], skills: [20] }));

    expect(res.status).toBe(200);
  });

  it('rejects a new skill for an oficio that is not selected', async () => {
    setupSession();
    setupDb({ categories: [{ id: 1, name: 'Plomería' }] });

    const res = await PUT(putReq({ name: 'Ana', categories: [1], new_skills: [{ category_id: 2, name: 'Enchape' }] }));

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Oficio inválido');
  });

  it('reuses an approved skill whose name differs only by case and accents (no INSERT)', async () => {
    setupSession();
    setupDb({
      categories: [{ id: 1, name: 'Plomería' }],
      categorySkills: [{ id: 30, category_id: 1, name: 'Destape de cañerías', status: 'approved', suggested_by: null }],
    });

    const res = await PUT(
      putReq({ name: 'Ana', categories: [1], new_skills: [{ category_id: 1, name: 'DESTAPE DE CANERIAS' }] })
    );

    expect(res.status).toBe(200);
    expect(sqlCalls().some((c) => c.startsWith('INSERT INTO category_skills'))).toBe(false);
    const linkCall = mockClientQuery.mock.calls.find((c) => String(c[0]).includes('INSERT INTO user_skills'));
    expect(linkCall?.[1]).toEqual([7, [30]]);
  });

  it('reuses a skill through an alias without inserting', async () => {
    setupSession();
    setupDb({
      categories: [{ id: 1, name: 'Albañilería' }],
      categorySkills: [{ id: 31, category_id: 1, name: 'Enchapado', status: 'approved', suggested_by: null }],
      aliases: [{ alias_key: 'enchape', category_id: null, category_skill_id: 31 }],
    });

    const res = await PUT(putReq({ name: 'Ana', categories: [1], new_skills: [{ category_id: 1, name: 'Enchape' }] }));

    expect(res.status).toBe(200);
    expect(sqlCalls().some((c) => c.startsWith('INSERT INTO category_skills'))).toBe(false);
    const linkCall = mockClientQuery.mock.calls.find((c) => String(c[0]).includes('INSERT INTO user_skills'));
    expect(linkCall?.[1]).toEqual([7, [31]]);
  });

  it('skips a new skill that is just an alias of the oficio itself', async () => {
    setupSession();
    setupDb({
      categories: [{ id: 1, name: 'Plomería' }],
      aliases: [{ alias_key: 'plomero', category_id: 1, category_skill_id: null }],
    });

    const res = await PUT(putReq({ name: 'Ana', categories: [1], new_skills: [{ category_id: 1, name: 'Plomero' }] }));

    expect(res.status).toBe(200);
    expect(sqlCalls().some((c) => c.startsWith('INSERT INTO category_skills'))).toBe(false);
    expect(sqlCalls().some((c) => c.includes('INSERT INTO user_skills'))).toBe(false);
  });

  it('rejects a new skill when I already have 10 pending suggestions', async () => {
    setupSession();
    setupDb({ categories: [{ id: 1, name: 'Plomería' }], pendingCount: 10 });

    const res = await PUT(
      putReq({ name: 'Ana', categories: [1], new_skills: [{ category_id: 1, name: 'Soldadura de cobre' }] })
    );

    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Tienes demasiadas especialidades en revisión');
    expect(sqlCalls()).toContain('ROLLBACK');
    expect(sqlCalls().some((c) => c.startsWith('INSERT INTO category_skills'))).toBe(false);
  });

  it('inserts a pending skill and links oficios and skills in order', async () => {
    setupSession();
    setupDb({ categories: [{ id: 2, name: 'Pintura' }, { id: 1, name: 'Plomería' }], pendingCount: 9, insertedId: 55 });

    const res = await PUT(
      putReq({ name: 'Ana', categories: [2, 1], new_skills: [{ category_id: 1, name: '  soldadura   de cobre ' }] })
    );

    expect(res.status).toBe(200);
    const insert = mockClientQuery.mock.calls.find((c) => String(c[0]).includes('INSERT INTO category_skills'));
    expect(String(insert?.[0])).toContain("'pending'");
    expect(String(insert?.[0])).toContain('ON CONFLICT (category_id, name) DO UPDATE SET name = EXCLUDED.name');
    expect(insert?.[1]).toEqual([1, 'Soldadura de cobre', 7]);
    const cats = mockClientQuery.mock.calls.find((c) => String(c[0]).includes('INSERT INTO user_categories'));
    expect(cats?.[1]).toEqual([7, [2, 1]]);
    const skills = mockClientQuery.mock.calls.find((c) => String(c[0]).includes('INSERT INTO user_skills'));
    expect(skills?.[1]).toEqual([7, [55]]);
    expect(sqlCalls()).toContain('COMMIT');
  });

  it('rolls back and returns 500 when a statement fails', async () => {
    setupSession();
    mockClientQuery.mockImplementation(async (text: string) => {
      if (String(text).startsWith('UPDATE users')) throw new Error('db down');
      return { rows: [] };
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await PUT(putReq({ name: 'Ana' }));

    expect(res.status).toBe(500);
    expect(sqlCalls()).toContain('ROLLBACK');
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/profile/deletion-request', () => {
  function setupUser(role: string | null = null): void {
    mockSession.mockResolvedValue({ user: { email: 'me@example.com' } });
    mockSql.mockResolvedValue({ rows: [{ id: 4, email: 'me@example.com', role }] });
  }

  it('returns 401 without session', async () => {
    mockSession.mockResolvedValue(null);
    expect((await deletionPOST()).status).toBe(401);
  });

  it('returns 429 when rate limited', async () => {
    setupUser();
    mockLimited.mockResolvedValue(true);
    const res = await deletionPOST();
    expect(res.status).toBe(429);
    expect(mockLimited).toHaveBeenCalledWith('deletion:user:4');
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('returns 403 for admin accounts and sends nothing', async () => {
    setupUser('admin');
    mockLimited.mockResolvedValue(false);
    const res = await deletionPOST();
    expect(res.status).toBe(403);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it('returns 409 with blockers and sends nothing', async () => {
    setupUser();
    mockLimited.mockResolvedValue(false);
    mockQuery.mockImplementation(async (text: string) => {
      if (text.includes("status = 'in_progress'")) return { rows: [{ title: 'Pintar casa' }] };
      return { rows: [] };
    });

    const res = await deletionPOST();
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.blockers).toHaveLength(1);
    expect(data.blockers[0]).toContain('Pintar casa');
    expect(mockSend).not.toHaveBeenCalled();
    expect(mockQuery.mock.calls.some((c) => String(c[0]).includes('INSERT INTO account_deletion_tokens'))).toBe(false);
  });

  it('stores a hash of the token (not the raw token) and emails the user', async () => {
    setupUser();
    mockLimited.mockResolvedValue(false);
    mockQuery.mockResolvedValue({ rows: [] });
    mockSend.mockResolvedValue(undefined);

    const res = await deletionPOST();

    expect(res.status).toBe(200);
    expect(mockSend).toHaveBeenCalledTimes(1);
    const [to, rawToken] = mockSend.mock.calls[0] as [string, string];
    expect(to).toBe('me@example.com');
    const insert = mockQuery.mock.calls.find((c) => String(c[0]).includes('INSERT INTO account_deletion_tokens'));
    expect(insert).toBeDefined();
    const params = insert![1] as unknown[];
    expect(params[0]).toBe(4);
    expect(params[1]).toBe(crypto.createHash('sha256').update(rawToken).digest('hex'));
    expect(params).not.toContain(rawToken);
  });

  it('returns 500 when sending fails', async () => {
    setupUser();
    mockLimited.mockResolvedValue(false);
    mockQuery.mockResolvedValue({ rows: [] });
    mockSend.mockRejectedValue(new Error('Resend: boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    expect((await deletionPOST()).status).toBe(500);
  });
});
