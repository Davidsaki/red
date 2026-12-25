// src/lib/taxonomy-db.ts — solo servidor
import { pool } from '@/lib/db';
import type { TaxonomyCategory } from '@/lib/taxonomy-search';

interface CategoryRow {
  id: number;
  name: string;
}
interface SkillRow {
  id: number;
  category_id: number;
  name: string;
}
interface AliasRow {
  alias: string;
  category_id: number | null;
  category_skill_id: number | null;
}

/** Oficios aprobados (sin "Otro") con sus especialidades aprobadas y sinónimos. */
export async function loadTaxonomy(): Promise<TaxonomyCategory[]> {
  const [categories, skills, aliases] = await Promise.all([
    pool.query<CategoryRow>("SELECT id, name FROM categories WHERE status = 'approved' AND slug <> 'otro'"),
    pool.query<SkillRow>("SELECT id, category_id, name FROM category_skills WHERE status = 'approved'"),
    pool.query<AliasRow>('SELECT alias, category_id, category_skill_id FROM taxonomy_aliases ORDER BY id'),
  ]);

  const categoryAliases = new Map<number, string[]>();
  const skillAliases = new Map<number, string[]>();
  for (const row of aliases.rows) {
    const target = row.category_id !== null ? categoryAliases : skillAliases;
    const id = row.category_id ?? row.category_skill_id;
    if (id === null) continue;
    const list = target.get(id) ?? [];
    list.push(row.alias);
    target.set(id, list);
  }

  const skillsByCategory = new Map<number, SkillRow[]>();
  for (const skill of skills.rows) {
    const list = skillsByCategory.get(skill.category_id) ?? [];
    list.push(skill);
    skillsByCategory.set(skill.category_id, list);
  }

  const byName = (a: { name: string }, b: { name: string }): number => a.name.localeCompare(b.name, 'es');
  return categories.rows
    .map((cat) => ({
      id: cat.id,
      name: cat.name,
      aliases: categoryAliases.get(cat.id) ?? [],
      skills: (skillsByCategory.get(cat.id) ?? [])
        .map((s) => ({ id: s.id, name: s.name, aliases: skillAliases.get(s.id) ?? [] }))
        .sort(byName),
    }))
    .sort(byName);
}
