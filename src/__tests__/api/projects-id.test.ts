import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const { mockQuery, mockRelease } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockRelease: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  sql: vi.fn(),
  pool: { query: vi.fn(), connect: vi.fn(async () => ({ query: mockQuery, release: mockRelease })) },
}));

vi.mock('@/lib/email', () => ({ sendApplicationClosedEmail: vi.fn() }));

vi.mock('@/lib/auth', () => ({
  authOptions: {},
}));

vi.mock('next-auth', () => ({
  getServerSession: vi.fn(),
}));

import { GET, PUT, PATCH, DELETE } from '@/app/api/projects/[id]/route';
import { sql } from '@/lib/db';
import { getServerSession } from 'next-auth';
import { pool } from '@/lib/db';
import { sendApplicationClosedEmail } from '@/lib/email';

const mockSql = sql as unknown as ReturnType<typeof vi.fn>;
const mockClosedEmail = sendApplicationClosedEmail as unknown as ReturnType<typeof vi.fn>;
const mockGetServerSession = getServerSession as ReturnType<typeof vi.fn>;

function createRequest(url: string, options?: RequestInit): NextRequest {
  return new NextRequest(new URL(url, 'http://localhost:3000'), options);
}

const mockParams = { params: Promise.resolve({ id: '1' }) };

describe('GET /api/projects/[id]', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns project by id', async () => {
    mockSql.mockResolvedValueOnce({
      rows: [{ id: 1, title: 'Test Project', employer_name: 'User' }],
    });

    const request = createRequest('http://localhost:3000/api/projects/1');
    const response = await GET(request, mockParams);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.project.title).toBe('Test Project');
  });

  it('returns 404 when project not found', async () => {
    mockSql.mockResolvedValueOnce({ rows: [] });

    const request = createRequest('http://localhost:3000/api/projects/999');
    const response = await GET(request, { params: Promise.resolve({ id: '999' }) });
    const data = await response.json();

    expect(response.status).toBe(404);
    expect(data.success).toBe(false);
  });

  it('returns 400 for invalid id', async () => {
    const request = createRequest('http://localhost:3000/api/projects/abc');
    const response = await GET(request, { params: Promise.resolve({ id: 'abc' }) });

    expect(response.status).toBe(400);
  });
});

describe('PUT /api/projects/[id]', () => {
  beforeEach(() => vi.clearAllMocks());

  const validBody = {
    title: 'Proyecto actualizado',
    description: 'Descripción lo suficientemente larga para validar correctamente',
    category: 'Desarrollo Web',
    budget: 600000,
    skills_required: ['TypeScript', 'Next.js'],
    work_mode: 'remote',
  };

  it('updates project with valid data', async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: 'owner@example.com' } });
    mockSql
      .mockResolvedValueOnce({ rows: [{ id: 1 }] }) // user lookup
      .mockResolvedValueOnce({ rows: [{ employer_id: 1, status: 'open' }] }) // project ownership
      .mockResolvedValueOnce({ rows: [{ id: 1, ...validBody }] }); // update

    const request = createRequest('http://localhost:3000/api/projects/1', {
      method: 'PUT',
      body: JSON.stringify(validBody),
    });
    const response = await PUT(request, mockParams);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.project).toBeDefined();
  });

  it('returns 401 without session', async () => {
    mockGetServerSession.mockResolvedValue(null);

    const request = createRequest('http://localhost:3000/api/projects/1', {
      method: 'PUT',
      body: JSON.stringify(validBody),
    });
    const response = await PUT(request, mockParams);

    expect(response.status).toBe(401);
  });

  it('returns 403 when not owner', async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: 'other@example.com' } });
    mockSql
      .mockResolvedValueOnce({ rows: [{ id: 2 }] }) // user lookup (different user)
      .mockResolvedValueOnce({ rows: [{ employer_id: 1, status: 'open' }] }); // project belongs to user 1

    const request = createRequest('http://localhost:3000/api/projects/1', {
      method: 'PUT',
      body: JSON.stringify(validBody),
    });
    const response = await PUT(request, mockParams);

    expect(response.status).toBe(403);
  });

  it('returns 400 with invalid data', async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: 'owner@example.com' } });
    mockSql
      .mockResolvedValueOnce({ rows: [{ id: 1 }] })
      .mockResolvedValueOnce({ rows: [{ employer_id: 1, status: 'open' }] });

    const request = createRequest('http://localhost:3000/api/projects/1', {
      method: 'PUT',
      body: JSON.stringify({ title: 'Ab', description: 'Short', budget: -1, skills_required: [] }),
    });
    const response = await PUT(request, mockParams);

    expect(response.status).toBe(400);
  });
});

function statements(): string[] {
  return mockQuery.mock.calls.map((c) => String(c[0]).trim().split(/\s+/)[0]);
}

function resetTx(): void {
  vi.resetAllMocks();
  (pool.connect as unknown as ReturnType<typeof vi.fn>).mockImplementation(async () => ({
    query: mockQuery,
    release: mockRelease,
  }));
  mockQuery.mockResolvedValue({ rows: [] });
}

describe('PATCH /api/projects/[id]', () => {
  beforeEach(resetTx);

  function patch(status: string): Promise<Response> {
    return PATCH(
      createRequest('http://localhost:3000/api/projects/1', { method: 'PATCH', body: JSON.stringify({ status }) }),
      mockParams
    );
  }

  function flow(projectStatus: string, newStatus: string, closedRows: unknown[] = []): void {
    mockGetServerSession.mockResolvedValue({ user: { email: 'owner@example.com' } });
    mockSql.mockResolvedValueOnce({ rows: [{ id: 1 }] });
    mockQuery
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [{ employer_id: 1, status: projectStatus }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, status: newStatus }] }) // UPDATE projects
      .mockResolvedValueOnce({ rows: closedRows }); // close pending applications
  }

  const closedRow = { email: 'free@example.com', name: 'Ana', project_id: 1, title: 'Obra', status: 'cancelled' };

  it('changes project status', async () => {
    flow('open', 'closed');
    const response = await patch('closed');
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(statements()).toEqual(['BEGIN', 'SELECT', 'UPDATE', 'WITH', 'COMMIT']);
    expect(String(mockQuery.mock.calls[1][0])).toContain('FOR UPDATE');
    expect(String(mockQuery.mock.calls[2][0])).toContain("status <> 'in_progress'");
    expect(mockRelease).toHaveBeenCalled();
  });

  it('cancelling closes pending applications and notifies after COMMIT', async () => {
    flow('open', 'cancelled', [closedRow]);
    mockQuery.mockReset();
    mockSql.mockReset();
    mockSql.mockResolvedValueOnce({ rows: [{ id: 1 }] });
    mockQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ employer_id: 1, status: 'open' }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, status: 'cancelled' }] })
      .mockResolvedValueOnce({ rows: [closedRow] })
      .mockImplementationOnce(async () => {
        expect(mockClosedEmail).not.toHaveBeenCalled(); // COMMIT happens before any email
        return { rows: [] };
      });
    mockClosedEmail.mockResolvedValue(undefined);

    const response = await patch('cancelled');

    expect(response.status).toBe(200);
    expect(statements()).toContain('COMMIT');
    expect(mockClosedEmail).toHaveBeenCalledTimes(1); // and only after the COMMIT callback ran
    expect(mockClosedEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'free@example.com', projectTitle: 'Obra', reason: 'cancelled' })
    );
  });

  it('does not notify and rolls back when the closing step fails', async () => {
    flow('open', 'closed');
    mockQuery.mockReset();
    mockQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ employer_id: 1, status: 'open' }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, status: 'closed' }] })
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValue({ rows: [] });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await patch('closed');

    expect(response.status).toBe(500);
    expect(statements()).toContain('ROLLBACK');
    expect(statements()).not.toContain('COMMIT');
    expect(mockClosedEmail).not.toHaveBeenCalled();
    expect(mockRelease).toHaveBeenCalled();
  });

  it('still succeeds when the notification email fails', async () => {
    flow('open', 'cancelled', [closedRow]);
    mockClosedEmail.mockRejectedValue(new Error('resend down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await patch('cancelled');

    expect(response.status).toBe(200);
    expect(statements()).toContain('COMMIT');
  });

  it('returns 409 for an in-progress project without touching applications', async () => {
    flow('in_progress', 'closed');
    const response = await patch('closed');

    expect(response.status).toBe(409);
    expect(statements()).toEqual(['BEGIN', 'SELECT', 'ROLLBACK']);
    expect(mockClosedEmail).not.toHaveBeenCalled();
  });

  it('returns 403 for a non-owner', async () => {
    flow('open', 'closed');
    mockSql.mockReset();
    mockSql.mockResolvedValueOnce({ rows: [{ id: 2 }] });
    const response = await patch('closed');

    expect(response.status).toBe(403);
    expect(statements()).toContain('ROLLBACK');
  });

  it('returns 400 with invalid status', async () => {
    mockGetServerSession.mockResolvedValue({ user: { email: 'owner@example.com' } });
    mockSql.mockResolvedValueOnce({ rows: [{ id: 1 }] });

    const response = await patch('invalid');

    expect(response.status).toBe(400);
    expect(pool.connect).not.toHaveBeenCalled();
  });

  it('returns 401 without session', async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect((await patch('closed')).status).toBe(401);
  });
});

describe('DELETE /api/projects/[id]', () => {
  beforeEach(resetTx);

  function del(): Promise<Response> {
    return DELETE(createRequest('http://localhost:3000/api/projects/1', { method: 'DELETE' }), mockParams);
  }

  function flow(project: Record<string, unknown>, pendingRows: unknown[] = []): void {
    mockGetServerSession.mockResolvedValue({ user: { email: 'owner@example.com' } });
    mockSql.mockResolvedValueOnce({ rows: [{ id: 1 }] });
    mockQuery
      .mockResolvedValueOnce({ rows: [] }) // BEGIN
      .mockResolvedValueOnce({ rows: [project] })
      .mockResolvedValueOnce({ rows: pendingRows }); // pending applicants
  }

  it('deletes project as owner and notifies pending applicants as cancelled', async () => {
    flow({ employer_id: 1, status: 'open' }, [{ email: 'free@example.com', name: 'Ana', title: 'Obra' }]);
    mockClosedEmail.mockResolvedValue(undefined);

    const response = await del();
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.success).toBe(true);
    expect(statements()).toEqual(['BEGIN', 'SELECT', 'SELECT', 'DELETE', 'DELETE', 'COMMIT']);
    expect(mockClosedEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'free@example.com', projectTitle: 'Obra', reason: 'cancelled' })
    );
  });

  it('returns 409 when the project has finished applications', async () => {
    flow({ employer_id: 1, status: 'completed', has_finished: true });
    const response = await del();
    const data = await response.json();

    expect(response.status).toBe(409);
    expect(data.error).toContain('contrataciones finalizadas');
    expect(statements()).toEqual(['BEGIN', 'SELECT', 'ROLLBACK']);
    expect(mockClosedEmail).not.toHaveBeenCalled();
  });

  it('returns 401 without session', async () => {
    mockGetServerSession.mockResolvedValue(null);
    expect((await del()).status).toBe(401);
  });

  it('returns 403 when not owner', async () => {
    flow({ employer_id: 1, status: 'open' });
    mockSql.mockReset();
    mockSql.mockResolvedValueOnce({ rows: [{ id: 2 }] });
    expect((await del()).status).toBe(403);
    expect(statements()).not.toContain('COMMIT');
  });
});
