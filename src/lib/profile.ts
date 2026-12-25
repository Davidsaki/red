// src/lib/profile.ts
import { z } from 'zod';
import { getMunicipality, isMunicipalityInDepartment } from '@/lib/colombia';

export const MAX_PROFILE_CATEGORIES = 5;
export const MAX_PROFILE_SKILLS = 15;
export const MAX_SKILL_NAME_LENGTH = 40;
export const MAX_BIO_LENGTH = 500;

/** Devuelve el celular colombiano en formato E.164 (+573001234567) o null si no es válido. */
export function normalizeColombianMobile(input: string): string | null {
  let digits = input.replace(/[\s\-.()]/g, '');
  if (digits.startsWith('+')) digits = digits.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (digits.length === 12 && digits.startsWith('57')) digits = digits.slice(2);
  if (digits.length !== 10 || !digits.startsWith('3')) return null;
  return `+57${digits}`;
}

function isLetter(ch: string): boolean {
  return ch.toLowerCase() !== ch.toUpperCase();
}

/**
 * Limpia el nombre de una especialidad sugerida: solo letras (con tildes, ñ, ü), dígitos,
 * espacio, guion y diagonal; espacios colapsados y primera letra en mayúscula.
 */
export function cleanSkillName(raw: string): string {
  let out = '';
  for (const ch of raw.normalize('NFC')) {
    if (isLetter(ch) || (ch >= '0' && ch <= '9') || ch === ' ' || ch === '-' || ch === '/') out += ch;
    else if (/\s/.test(ch)) out += ' ';
  }
  out = out.replace(/ +/g, ' ').trim();
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : out;
}

function dedupeIds(ids: number[]): number[] {
  return [...new Set(ids)];
}

const idList = (max: number, message: string) =>
  z
    .array(z.number().int().positive())
    .max(50, message)
    .optional()
    .transform((ids) => dedupeIds(ids ?? []))
    .pipe(z.array(z.number().int().positive()).max(max, message));

const newSkillSchema = z.object({
  category_id: z.number().int().positive(),
  name: z
    .string()
    .trim()
    .min(2, 'La especialidad debe tener al menos 2 caracteres')
    .max(MAX_SKILL_NAME_LENGTH, `Cada especialidad puede tener máximo ${MAX_SKILL_NAME_LENGTH} caracteres`),
});

export const profileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'El nombre debe tener al menos 2 caracteres')
      .max(80, 'El nombre es demasiado largo (máximo 80 caracteres)'),
    bio: z
      .string()
      .trim()
      .max(MAX_BIO_LENGTH, `Máximo ${MAX_BIO_LENGTH} caracteres`)
      .nullish()
      .transform((v) => v || null),
    department_code: z.string().max(2).nullish(),
    municipality_code: z.string().max(5).nullish(),
    categories: idList(MAX_PROFILE_CATEGORIES, `Máximo ${MAX_PROFILE_CATEGORIES} oficios`),
    skills: idList(MAX_PROFILE_SKILLS, `Máximo ${MAX_PROFILE_SKILLS} especialidades`),
    new_skills: z.array(newSkillSchema).max(5, 'Máximo 5 especialidades nuevas a la vez').optional(),
    phone: z.string().max(40, 'Número demasiado largo').nullish(),
    phone_consent: z.boolean().default(false),
  })
  .superRefine((data, ctx) => {
    const dept = data.department_code || undefined;
    const mpio = data.municipality_code || undefined;

    if (dept && !mpio) {
      ctx.addIssue({ code: 'custom', path: ['municipality_code'], message: 'Selecciona un municipio' });
    } else if (mpio) {
      if (!getMunicipality(mpio)) {
        ctx.addIssue({ code: 'custom', path: ['municipality_code'], message: 'Municipio inválido' });
      } else if (!dept || !isMunicipalityInDepartment(dept, mpio)) {
        ctx.addIssue({
          code: 'custom',
          path: ['municipality_code'],
          message: 'El municipio no pertenece al departamento seleccionado',
        });
      }
    }

    if (data.skills.length + (data.new_skills?.length ?? 0) > MAX_PROFILE_SKILLS) {
      ctx.addIssue({
        code: 'custom',
        path: ['skills'],
        message: `Máximo ${MAX_PROFILE_SKILLS} especialidades`,
      });
    }

    const phone = data.phone?.trim();
    if (phone) {
      if (!normalizeColombianMobile(phone)) {
        ctx.addIssue({
          code: 'custom',
          path: ['phone'],
          message: 'Ingresa un celular colombiano válido, por ejemplo 300 123 4567',
        });
      } else if (data.phone_consent !== true) {
        ctx.addIssue({
          code: 'custom',
          path: ['phone_consent'],
          message: 'Debes autorizar el uso de tu número para poder guardarlo',
        });
      }
    }
  })
  .transform((data) => ({
    name: data.name,
    bio: data.bio,
    department_code: data.municipality_code ? data.department_code || null : null,
    municipality_code: data.municipality_code || null,
    categories: data.categories,
    skills: data.skills,
    new_skills: data.new_skills ?? [],
    phone: data.phone?.trim() ? normalizeColombianMobile(data.phone.trim()) : null,
    phone_consent: data.phone_consent,
  }));

export type ProfileInput = z.input<typeof profileSchema>;
export type ProfileData = z.output<typeof profileSchema>;

export interface ProfileCategory {
  id: number;
  name: string;
}

export interface ProfileSkill {
  id: number;
  name: string;
  category_id: number;
  status: 'approved' | 'pending';
}

export interface ProfileResponse {
  name: string | null;
  email: string;
  image: string | null;
  bio: string | null;
  phone: string | null;
  phone_consent_at: string | null;
  department_code: string | null;
  municipality_code: string | null;
  categories: ProfileCategory[];
  skills: ProfileSkill[];
  created_at: string;
  has_password: boolean;
}

export const PROFILE_SELECT = `
  name, email, image, bio, phone, phone_consent_at, department_code, municipality_code,
  created_at, (password_hash IS NOT NULL) AS has_password
`;
