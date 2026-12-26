import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/email', () => ({ sendApplicationClosedEmail: vi.fn() }));

import {
  closePendingApplications,
  getPendingApplicantNotices,
  notifyClosedApplications,
  type ClosedApplicationNotice,
} from '@/lib/application-closing';
import { sendApplicationClosedEmail } from '@/lib/email';
import { applicationRejectedReason, applicationStatusStyle } from '@/lib/status';

const mockEmail = sendApplicationClosedEmail as unknown as ReturnType<typeof vi.fn>;

beforeEach(() => vi.resetAllMocks());

describe('closePendingApplications', () => {
  it('does nothing for an empty project list', async () => {
    const query = vi.fn();
    expect(await closePendingApplications({ query } as never, [])).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('only touches pending rows and only notifies non-deleted applicants', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ email: 'a@x.co', name: 'Ana', project_id: 4, title: 'Obra', status: 'closed' }],
    });
    const notices = await closePendingApplications({ query } as never, [4, 5]);

    const [text, params] = query.mock.calls[0];
    expect(text).toContain("status = 'pending'");
    expect(text).toContain("SET status = 'rejected'");
    expect(text).toContain('deleted_at IS NULL');
    expect(params).toEqual([[4, 5]]);
    expect(notices).toEqual([
      { email: 'a@x.co', name: 'Ana', projectId: 4, projectTitle: 'Obra', reason: 'closed' },
    ]);
  });

  it('derives the reason from the project status and skips non-terminal ones', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [
        { email: 'a@x.co', name: null, project_id: 1, title: 'A', status: 'cancelled' },
        { email: 'b@x.co', name: null, project_id: 2, title: 'B', status: 'completed' },
        { email: 'c@x.co', name: null, project_id: 3, title: 'C', status: 'open' },
      ],
    });
    const notices = await closePendingApplications({ query } as never, [1, 2, 3]);
    expect(notices.map((n) => n.reason)).toEqual(['cancelled', 'completed']);
  });
});

describe('getPendingApplicantNotices', () => {
  it('returns cancelled notices for pending, non-deleted applicants', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [{ email: 'a@x.co', name: 'Ana', title: 'Obra' }] });
    const notices = await getPendingApplicantNotices({ query } as never, 9);
    expect(String(query.mock.calls[0][0])).toContain('deleted_at IS NULL');
    expect(notices).toEqual([{ email: 'a@x.co', name: 'Ana', projectId: 9, projectTitle: 'Obra', reason: 'cancelled' }]);
  });
});

describe('notifyClosedApplications', () => {
  const notice = (email: string): ClosedApplicationNotice => ({
    email, name: null, projectId: 1, projectTitle: 'Obra', reason: 'closed',
  });

  it('sends one email per notice and never throws when some fail', async () => {
    mockEmail.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('boom'));
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(notifyClosedApplications([notice('a@x.co'), notice('b@x.co')])).resolves.toBeUndefined();
    expect(mockEmail).toHaveBeenCalledTimes(2);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('does nothing without notices', async () => {
    await notifyClosedApplications([]);
    expect(mockEmail).not.toHaveBeenCalled();
  });
});

describe('applicationRejectedReason / status labels', () => {
  it('maps the project status to a reason only for rejected applications', () => {
    expect(applicationRejectedReason('rejected', 'cancelled')).toBe('Proyecto cancelado');
    expect(applicationRejectedReason('rejected', 'closed')).toBe('Proyecto cerrado');
    expect(applicationRejectedReason('rejected', 'completed')).toBe('Se eligió a otro contratista');
    expect(applicationRejectedReason('rejected', 'open')).toBeNull();
    expect(applicationRejectedReason('rejected', undefined)).toBeNull();
    expect(applicationRejectedReason('pending', 'cancelled')).toBeNull();
  });

  it('labels rejected as a neutral "No seleccionada"', () => {
    const style = applicationStatusStyle('rejected');
    expect(style.label).toBe('No seleccionada');
    expect(style.badge).not.toContain('red');
  });
});
