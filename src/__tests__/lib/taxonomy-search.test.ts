import { describe, it, expect } from 'vitest';
import { buildSearchIndex, normalizeTerm, searchTaxonomy, type TaxonomyCategory } from '@/lib/taxonomy-search';

const taxonomy: TaxonomyCategory[] = [
  {
    id: 1,
    name: 'Albañilería',
    aliases: ['maestro de obra', 'obra civil', 'albañil'],
    skills: [
      { id: 11, name: 'Enchapado', aliases: ['enchape', 'enchapes'] },
      { id: 12, name: 'Estucado', aliases: ['estuco'] },
    ],
  },
  {
    id: 2,
    name: 'Plomería',
    aliases: ['plomero', 'fontanero'],
    skills: [{ id: 21, name: 'Destape de cañerías', aliases: [] }],
  },
  {
    id: 3,
    name: 'Electricidad',
    aliases: ['electricista'],
    skills: [{ id: 31, name: 'Electricidad automotriz', aliases: [] }],
  },
];

const index = buildSearchIndex(taxonomy);
const labels = (q: string): string[] => searchTaxonomy(index, q).map((r) => r.entry.label);

describe('normalizeTerm', () => {
  it('lowercases, strips accents and punctuation, collapses spaces', () => {
    expect(normalizeTerm('  Albañilería ')).toBe('albanileria');
    expect(normalizeTerm('Diseño   Gráfico!')).toBe('diseno grafico');
    expect(normalizeTerm('UI/UX')).toBe('ui ux');
    expect(normalizeTerm('Cañerías')).toBe('canerias');
  });

  it('strips combining marks through a real escape (source sanity check)', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/lib/taxonomy-search.ts', 'utf8');
    expect(src).toContain('0x300');
    expect('á'.normalize('NFD')).toHaveLength(2);
    expect(normalizeTerm('á')).toBe('a');
  });
});

describe('searchTaxonomy', () => {
  it('matches by prefix', () => {
    expect(labels('plom')[0]).toBe('Plomería');
  });

  it('matches an alias and reports it', () => {
    const r = searchTaxonomy(index, 'fontanero');
    expect(r[0].entry.label).toBe('Plomería');
    expect(r[0].matchedAlias).toBe('fontanero');
  });

  it('does not report an alias when the name matched', () => {
    expect(searchTaxonomy(index, 'plomeria')[0].matchedAlias).toBeNull();
  });

  it('ignores accents on either side', () => {
    expect(labels('albañileria')[0]).toBe('Albañilería');
    expect(labels('albanileria')[0]).toBe('Albañilería');
  });

  it('tolerates typos', () => {
    expect(labels('pomeria')[0]).toBe('Plomería');
    const r = searchTaxonomy(index, 'electrisista');
    expect(r[0].entry.label).toBe('Electricidad');
    expect(r[0].matchedAlias).toBe('electricista');
  });

  it('finds skills through aliases', () => {
    const r = searchTaxonomy(index, 'enchape');
    expect(r[0].entry.kind).toBe('skill');
    expect(r[0].entry.label).toBe('Enchapado');
    expect(r[0].matchedAlias).toBe('enchape');
  });

  it('matches multi-word aliases', () => {
    const r = searchTaxonomy(index, 'maestro de obra');
    expect(r[0].entry.label).toBe('Albañilería');
    expect(r[0].matchedAlias).toBe('maestro de obra');
  });

  it('returns nothing for nonsense and too-short queries', () => {
    expect(searchTaxonomy(index, 'xq')).toEqual([]);
    expect(searchTaxonomy(index, 'a')).toEqual([]);
    expect(searchTaxonomy(index, '')).toEqual([]);
  });

  it('ranks categories before skills on ties', () => {
    const r = searchTaxonomy(index, 'electricidad');
    expect(r.map((x) => x.entry.kind)).toEqual(['category', 'skill']);
  });

  it('respects the limit and returns one result per entry', () => {
    const r = searchTaxonomy(index, 'es', 1);
    expect(r).toHaveLength(1);
    const all = searchTaxonomy(index, 'electri');
    expect(new Set(all.map((x) => `${x.entry.kind}:${x.entry.id}`)).size).toBe(all.length);
  });
});
