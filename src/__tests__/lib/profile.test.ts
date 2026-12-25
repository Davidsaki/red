import { describe, it, expect } from 'vitest';
import { cleanSkillName, normalizeColombianMobile, profileSchema } from '@/lib/profile';

describe('normalizeColombianMobile', () => {
  it.each([
    ['3001234567', '+573001234567'],
    ['573001234567', '+573001234567'],
    ['+573001234567', '+573001234567'],
    ['+57 (300) 123-4567', '+573001234567'],
    ['300.123.4567', '+573001234567'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeColombianMobile(input)).toBe(expected);
  });

  it.each(['6012345678', '300123456', '30012345678', '+14155552671', '2001234567', 'abc', '', '+5760123456789'])(
    'rejects %s',
    (input) => {
      expect(normalizeColombianMobile(input)).toBeNull();
    }
  );
});

describe('profileSchema', () => {
  const base = { name: 'Ana Pérez' };

  it('trims name and enforces 2-80 characters', () => {
    expect(profileSchema.safeParse({ name: '  Ana  ' }).data?.name).toBe('Ana');
    expect(profileSchema.safeParse({ name: 'A' }).success).toBe(false);
    expect(profileSchema.safeParse({ name: ' A ' }).success).toBe(false);
    expect(profileSchema.safeParse({ name: 'a'.repeat(81) }).success).toBe(false);
    expect(profileSchema.safeParse({ name: 'a'.repeat(80) }).success).toBe(true);
  });

  it('rejects bio over 500 and turns empty bio into null', () => {
    expect(profileSchema.safeParse({ ...base, bio: 'x'.repeat(501) }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, bio: 'x'.repeat(500) }).success).toBe(true);
    expect(profileSchema.safeParse({ ...base, bio: '   ' }).data?.bio).toBeNull();
  });

  it('dedupes category and skill ids and defaults to empty lists', () => {
    const r = profileSchema.safeParse({ ...base, categories: [1, 2, 1], skills: [5, 5, 6] });
    expect(r.data?.categories).toEqual([1, 2]);
    expect(r.data?.skills).toEqual([5, 6]);
    const empty = profileSchema.safeParse(base);
    expect(empty.data?.categories).toEqual([]);
    expect(empty.data?.skills).toEqual([]);
    expect(empty.data?.new_skills).toEqual([]);
  });

  it('limits to 5 oficios and 15 especialidades', () => {
    expect(profileSchema.safeParse({ ...base, categories: [1, 2, 3, 4, 5] }).success).toBe(true);
    const six = profileSchema.safeParse({ ...base, categories: [1, 2, 3, 4, 5, 6] });
    expect(six.success).toBe(false);
    expect(six.error?.issues[0].message).toBe('Máximo 5 oficios');

    const ids = Array.from({ length: 16 }, (_, i) => i + 1);
    expect(profileSchema.safeParse({ ...base, skills: ids.slice(0, 15) }).success).toBe(true);
    expect(profileSchema.safeParse({ ...base, skills: ids }).success).toBe(false);
  });

  it('counts new skills toward the 15 especialidades limit', () => {
    const skills = Array.from({ length: 15 }, (_, i) => i + 1);
    const r = profileSchema.safeParse({ ...base, skills, new_skills: [{ category_id: 1, name: 'Enchape' }] });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].message).toBe('Máximo 15 especialidades');
  });

  it('validates new skills', () => {
    expect(profileSchema.safeParse({ ...base, new_skills: [{ category_id: 1, name: 'x' }] }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, new_skills: [{ category_id: 1, name: 'x'.repeat(41) }] }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, new_skills: [{ category_id: 0, name: 'Enchape' }] }).success).toBe(false);
    const six = Array.from({ length: 6 }, (_, i) => ({ category_id: 1, name: `Especial ${i}` }));
    expect(profileSchema.safeParse({ ...base, new_skills: six }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, categories: [1.5] }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, skills: ['a'] }).success).toBe(false);
  });

  it('validates the location pair', () => {
    expect(profileSchema.safeParse({ ...base, department_code: '05', municipality_code: '05001' }).success).toBe(true);
    expect(profileSchema.safeParse({ ...base, department_code: '05' }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, municipality_code: '05001' }).success).toBe(false);
    expect(profileSchema.safeParse({ ...base, department_code: '11', municipality_code: '05001' }).success).toBe(false);
    const empty = profileSchema.safeParse({ ...base, department_code: '', municipality_code: '' });
    expect(empty.data?.municipality_code).toBeNull();
  });

  it('requires consent for a phone and normalizes it', () => {
    const noConsent = profileSchema.safeParse({ ...base, phone: '300 123 4567', phone_consent: false });
    expect(noConsent.success).toBe(false);
    expect(noConsent.error?.issues[0].path).toEqual(['phone_consent']);

    const ok = profileSchema.safeParse({ ...base, phone: '300 123 4567', phone_consent: true });
    expect(ok.data?.phone).toBe('+573001234567');

    const bad = profileSchema.safeParse({ ...base, phone: '12345', phone_consent: true });
    expect(bad.error?.issues[0].path).toEqual(['phone']);

    expect(profileSchema.safeParse({ ...base, phone: '' }).data?.phone).toBeNull();
  });
});

describe('cleanSkillName', () => {
  it('trims, collapses spaces and capitalizes', () => {
    expect(cleanSkillName('  enchape   de   pisos ')).toBe('Enchape de pisos');
  });

  it('keeps accents, ñ, digits, hyphen and slash; strips other characters', () => {
    expect(cleanSkillName('cañería <b>3/4</b> - ñandú')).toBe('Cañería b3/4/b - ñandú');
    expect(cleanSkillName('ünico!!')).toBe('Ünico');
    expect(cleanSkillName('@#$%')).toBe('');
  });
});
