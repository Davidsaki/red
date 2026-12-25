import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { pool } from '@/lib/db';
import { MAX_PROFILE_SKILLS, cleanSkillName, profileSchema } from '@/lib/profile';
import { loadProfile, loadProfileByEmail } from '@/lib/profile-db';
import { normalizeTerm } from '@/lib/taxonomy-search';

const MAX_PENDING_SKILLS_PER_USER = 10;

class ProfileInputError extends Error {}

interface SkillRow {
  id: number;
  category_id: number;
  name: string;
  status: 'approved' | 'pending';
  suggested_by: number | null;
  mine: boolean;
}

interface AliasRow {
  alias_key: string;
  category_id: number | null;
  category_skill_id: number | null;
}

export async function GET(): Promise<NextResponse> {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const profile = await loadProfileByEmail(pool, session.user.email);
    if (!profile) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, profile });
  } catch (error) {
    console.error('Error fetching profile:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const validation = profileSchema.safeParse(body);
    if (!validation.success) {
      const issue = validation.error.issues[0];
      return NextResponse.json(
        {
          success: false,
          error: issue.message,
          fieldErrors: validation.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
        { status: 400 }
      );
    }
    const data = validation.data;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // La fila de users queda bloqueada hasta el COMMIT: serializa guardados simultáneos del mismo usuario.
      const updated = await client.query(
        `UPDATE users SET
           name = $1,
           bio = $2,
           department_code = $3,
           municipality_code = $4,
           phone_consent_at = CASE
             WHEN $5::varchar IS NULL THEN NULL
             WHEN phone = $5::varchar AND phone_consent_at IS NOT NULL THEN phone_consent_at
             ELSE NOW()
           END,
           phone = $5::varchar
         WHERE email = $6
         RETURNING id`,
        [data.name, data.bio, data.department_code, data.municipality_code, data.phone, session.user.email]
      );
      if (updated.rows.length === 0) {
        await client.query('ROLLBACK');
        return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
      }
      const userId: number = updated.rows[0].id;

      // Oficios: deben existir, estar aprobados y no ser "Otro".
      const categoryIds = data.categories;
      const categoryNames = new Map<number, string>();
      if (categoryIds.length > 0) {
        const cats = await client.query(
          "SELECT id, name FROM categories WHERE id = ANY($1::int[]) AND status = 'approved' AND slug <> 'otro'",
          [categoryIds]
        );
        if (cats.rows.length !== categoryIds.length) throw new ProfileInputError('Oficio inválido');
        for (const row of cats.rows) categoryNames.set(row.id, row.name);
      }
      const selectedCategories = new Set(categoryIds);

      // Especialidades existentes: de un oficio elegido; las pendientes solo si son mías.
      if (data.skills.length > 0) {
        const found = await client.query(
          `SELECT cs.id, cs.category_id, cs.status, cs.suggested_by,
                  EXISTS (SELECT 1 FROM user_skills us WHERE us.user_id = $2 AND us.category_skill_id = cs.id) AS mine
             FROM category_skills cs
            WHERE cs.id = ANY($1::int[])`,
          [data.skills, userId]
        );
        if (found.rows.length !== data.skills.length) throw new ProfileInputError('Especialidad inválida');
        for (const row of found.rows as SkillRow[]) {
          const allowed =
            selectedCategories.has(row.category_id) &&
            (row.status === 'approved' || (row.status === 'pending' && (row.suggested_by === userId || row.mine)));
          if (!allowed) throw new ProfileInputError('Especialidad inválida');
        }
      }

      // Especialidades nuevas: reutiliza coincidencias del catálogo, o crea una sugerencia pendiente.
      const finalSkillIds = new Set<number>(data.skills);
      if (data.new_skills.length > 0) {
        for (const ns of data.new_skills) {
          if (!selectedCategories.has(ns.category_id)) throw new ProfileInputError('Oficio inválido');
        }
        const involved = [...new Set(data.new_skills.map((ns) => ns.category_id))];
        const existing = await client.query(
          `SELECT cs.id, cs.category_id, cs.name, cs.status, cs.suggested_by
             FROM category_skills cs
            WHERE cs.category_id = ANY($1::int[])`,
          [involved]
        );
        const aliases = await client.query(
          `SELECT ta.alias_key, ta.category_id, ta.category_skill_id
             FROM taxonomy_aliases ta
            WHERE ta.category_id = ANY($1::int[])
               OR ta.category_skill_id IN (SELECT id FROM category_skills WHERE category_id = ANY($1::int[]))`,
          [involved]
        );
        const skillRows = existing.rows as SkillRow[];
        const aliasRows = aliases.rows as AliasRow[];
        const categoryOfSkill = new Map<number, number>(skillRows.map((s) => [s.id, s.category_id]));

        const pendingCount = await client.query(
          "SELECT count(*)::int AS n FROM category_skills WHERE suggested_by = $1 AND status = 'pending'",
          [userId]
        );
        let pendingTotal: number = pendingCount.rows[0]?.n ?? 0;
        const handled = new Set<string>();

        for (const ns of data.new_skills) {
          const name = cleanSkillName(ns.name);
          if (name.length < 2) throw new ProfileInputError('Especialidad inválida');
          const key = normalizeTerm(name);
          if (key.length < 2) throw new ProfileInputError('Especialidad inválida');
          const dedupeKey = `${ns.category_id}:${key}`;
          if (handled.has(dedupeKey)) continue;
          handled.add(dedupeKey);

          const approved = skillRows.find(
            (s) => s.category_id === ns.category_id && s.status === 'approved' && normalizeTerm(s.name) === key
          );
          if (approved) {
            finalSkillIds.add(approved.id);
            continue;
          }
          const viaAlias = aliasRows.find(
            (a) =>
              a.alias_key === key &&
              a.category_skill_id !== null &&
              categoryOfSkill.get(a.category_skill_id) === ns.category_id
          );
          if (viaAlias?.category_skill_id) {
            finalSkillIds.add(viaAlias.category_skill_id);
            continue;
          }
          const pending = skillRows.find(
            (s) => s.category_id === ns.category_id && s.status === 'pending' && normalizeTerm(s.name) === key
          );
          if (pending) {
            finalSkillIds.add(pending.id);
            continue;
          }
          const redundant =
            normalizeTerm(categoryNames.get(ns.category_id) ?? '') === key ||
            aliasRows.some((a) => a.alias_key === key && a.category_id === ns.category_id);
          if (redundant) continue;

          if (pendingTotal + 1 > MAX_PENDING_SKILLS_PER_USER) {
            throw new ProfileInputError('Tienes demasiadas especialidades en revisión');
          }
          const inserted = await client.query(
            `INSERT INTO category_skills (category_id, name, status, suggested_by)
             VALUES ($1, $2, 'pending', $3)
             ON CONFLICT (category_id, name) DO UPDATE SET name = EXCLUDED.name
             RETURNING id`,
            [ns.category_id, name, userId]
          );
          pendingTotal += 1;
          finalSkillIds.add(inserted.rows[0].id);
        }
      }

      if (finalSkillIds.size > MAX_PROFILE_SKILLS) {
        throw new ProfileInputError(`Máximo ${MAX_PROFILE_SKILLS} especialidades`);
      }

      // Reemplaza las selecciones del usuario (en orden).
      await client.query('DELETE FROM user_categories WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM user_skills WHERE user_id = $1', [userId]);
      if (categoryIds.length > 0) {
        await client.query(
          `INSERT INTO user_categories (user_id, category_id, position)
           SELECT $1, t.category_id, (t.ord - 1)::smallint
             FROM unnest($2::int[]) WITH ORDINALITY AS t(category_id, ord)`,
          [userId, categoryIds]
        );
      }
      if (finalSkillIds.size > 0) {
        await client.query(
          'INSERT INTO user_skills (user_id, category_skill_id) SELECT $1, unnest($2::int[])',
          [userId, [...finalSkillIds]]
        );
      }

      const profile = await loadProfile(client, userId);
      await client.query('COMMIT');
      return NextResponse.json({ success: true, profile });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof ProfileInputError) {
        return NextResponse.json({ success: false, error: error.message }, { status: 400 });
      }
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    console.error('Error updating profile:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
