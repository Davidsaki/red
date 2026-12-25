// src/lib/profile-db.ts — solo servidor
import { PROFILE_SELECT, type ProfileCategory, type ProfileResponse, type ProfileSkill } from '@/lib/profile';

export interface Queryable {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: (text: string, values?: any[]) => Promise<{ rows: any[] }>;
}

async function loadProfileWhere(
  client: Queryable,
  column: 'id' | 'email',
  value: number | string
): Promise<ProfileResponse | null> {
  const userResult = await client.query(`SELECT id, ${PROFILE_SELECT} FROM users WHERE ${column} = $1`, [value]);
  if (userResult.rows.length === 0) return null;
  const { id, ...row } = userResult.rows[0];

  const categories = await client.query(
    `SELECT c.id, c.name
       FROM user_categories uc
       JOIN categories c ON c.id = uc.category_id
      WHERE uc.user_id = $1
      ORDER BY uc.position, uc.created_at, c.id`,
    [id]
  );
  const skills = await client.query(
    `SELECT cs.id, cs.name, cs.category_id, cs.status
       FROM user_skills us
       JOIN category_skills cs ON cs.id = us.category_skill_id
      WHERE us.user_id = $1
      ORDER BY cs.name, cs.id`,
    [id]
  );

  return {
    ...row,
    phone_consent_at: row.phone_consent_at ? new Date(row.phone_consent_at).toISOString() : null,
    created_at: new Date(row.created_at).toISOString(),
    categories: categories.rows as ProfileCategory[],
    skills: skills.rows as ProfileSkill[],
  };
}

export function loadProfile(client: Queryable, userId: number): Promise<ProfileResponse | null> {
  return loadProfileWhere(client, 'id', userId);
}

export function loadProfileByEmail(client: Queryable, email: string): Promise<ProfileResponse | null> {
  return loadProfileWhere(client, 'email', email);
}
