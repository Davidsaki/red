import { describe, it, expect, vi, beforeEach } from 'vitest';

const { send } = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('resend', () => ({
  Resend: class {
    emails = { send };
  },
}));

import { sendContractorSelectedEmail } from '@/lib/email';

describe('sendContractorSelectedEmail', () => {
  beforeEach(() => vi.clearAllMocks());

  it('escapes the project title and links to the project', async () => {
    send.mockResolvedValue({ data: { id: 'x' }, error: null });

    await sendContractorSelectedEmail('a@b.co', 7, `<script>alert("x")</script> & 'q'`);

    const arg = send.mock.calls[0][0];
    expect(arg.html).not.toContain('<script>');
    expect(arg.html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;');
    expect(arg.html).toContain('/projects/7');
    expect(arg.subject).toBe('Te seleccionaron para un proyecto — Red de Contratistas');
    expect(arg.subject).not.toMatch(/[\r\n]/);
  });

  it('throws when Resend returns an error', async () => {
    send.mockResolvedValue({ data: null, error: { message: 'bad', name: 'x' } });
    await expect(sendContractorSelectedEmail('a@b.co', 1, 'T')).rejects.toThrow();
  });
});

import { sendApplicationClosedEmail } from '@/lib/email';

describe('sendApplicationClosedEmail', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    ['cancelled', 'fue cancelado por quien lo publicó.'],
    ['closed', 'se cerró sin seleccionar contratista.'],
    ['completed', 'se completó con otro contratista.'],
  ] as const)('uses the %s copy, escapes the title and links to /projects', async (reason, copy) => {
    send.mockResolvedValue({ data: { id: 'x' }, error: null });
    await sendApplicationClosedEmail({ email: 'a@b.co', projectTitle: '<b>Obra</b>', reason });
    const arg = send.mock.calls[0][0];
    expect(arg.html).toContain(`«&lt;b&gt;Obra&lt;/b&gt;» ${copy}`);
    expect(arg.html).not.toContain('<b>Obra');
    expect(arg.html).toContain('Gracias por postularte. Hay más proyectos esperándote:');
    expect(arg.html).toContain('/projects"');
    expect(arg.subject).toContain('Actualización sobre tu postulación a «');
  });

  it('throws when Resend returns an error', async () => {
    send.mockResolvedValue({ data: null, error: { message: 'bad', name: 'x' } });
    await expect(
      sendApplicationClosedEmail({ email: 'a@b.co', projectTitle: 'T', reason: 'closed' })
    ).rejects.toThrow();
  });
});
