// src/lib/taxonomy-search.ts
// Búsqueda tolerante a tildes y errores de dedo sobre oficios (categorías) y especialidades.
// Módulo puro: sin dependencias, seguro para usar en cliente y servidor.

export interface TaxonomySkill {
  id: number;
  name: string;
  aliases: string[];
}

export interface TaxonomyCategory {
  id: number;
  name: string;
  aliases: string[];
  skills: TaxonomySkill[];
}

export interface SearchTerm {
  /** Texto original (para mostrar). */
  text: string;
  /** Texto normalizado (para comparar). */
  key: string;
  isAlias: boolean;
}

export interface SearchEntry {
  kind: 'category' | 'skill';
  id: number;
  categoryId: number;
  categoryName: string;
  label: string;
  terms: SearchTerm[];
}

export interface SearchResult {
  entry: SearchEntry;
  matchedAlias: string | null;
}

/** Minúsculas, sin tildes ni signos: solo [a-z0-9] separados por un espacio. */
export function normalizeTerm(input: string): string {
  const decomposed = input.normalize('NFD');
  let out = '';
  for (const ch of decomposed) {
    const code = ch.charCodeAt(0);
    // Marcas combinantes U+0300 a U+036F
    if (code >= 0x300 && code <= 0x36f) continue;
    out += ch.toLowerCase();
  }
  let result = '';
  let lastWasSpace = true;
  for (const ch of out) {
    const code = ch.charCodeAt(0);
    const isAlnum = (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
    if (isAlnum) {
      result += ch;
      lastWasSpace = false;
    } else if (!lastWasSpace) {
      result += ' ';
      lastWasSpace = true;
    }
  }
  return result.trimEnd();
}

export function buildSearchIndex(categories: TaxonomyCategory[]): SearchEntry[] {
  const entries: SearchEntry[] = [];
  const makeTerms = (name: string, aliases: string[]): SearchTerm[] => [
    { text: name, key: normalizeTerm(name), isAlias: false },
    ...aliases.map((a) => ({ text: a, key: normalizeTerm(a), isAlias: true })),
  ];
  for (const cat of categories) {
    entries.push({
      kind: 'category',
      id: cat.id,
      categoryId: cat.id,
      categoryName: cat.name,
      label: cat.name,
      terms: makeTerms(cat.name, cat.aliases),
    });
    for (const skill of cat.skills) {
      entries.push({
        kind: 'skill',
        id: skill.id,
        categoryId: cat.id,
        categoryName: cat.name,
        label: skill.name,
        terms: makeTerms(skill.name, skill.aliases),
      });
    }
  }
  return entries;
}

/** Distancia Damerau-Levenshtein (alineamiento óptimo de cadenas, con transposiciones adyacentes). */
function osaDistance(a: string, b: string): number {
  const n = a.length;
  const m = b.length;
  if (n === 0) return m;
  if (m === 0) return n;
  const d: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= n; i++) d[i][0] = i;
  for (let j = 0; j <= m; j++) d[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[n][m];
}

function allowedDistance(tokenLength: number): number {
  if (tokenLength >= 7) return 2;
  if (tokenLength >= 4) return 1;
  return 0;
}

/** Costo de que `token` coincida con alguna palabra: 0 = prefijo, n = n errores, -1 = no coincide. */
function tokenCost(token: string, words: string[]): number {
  let best = -1;
  const allowed = allowedDistance(token.length);
  for (const word of words) {
    if (word.startsWith(token)) return 0;
    if (allowed > 0) {
      const dist = osaDistance(token, word.slice(0, token.length));
      if (dist <= allowed && (best === -1 || dist < best)) best = dist;
    }
  }
  return best;
}

const SCORE_EXACT = 100;
const SCORE_STARTS_WITH = 90;
const SCORE_ALL_PREFIX = 80;
const SCORE_FUZZY_BASE = 60;
const FUZZY_PENALTY = 6;
const ALIAS_PENALTY = 2;

function scoreTerm(term: SearchTerm, query: string, tokens: string[]): number {
  if (!term.key) return -1;
  const penalty = term.isAlias ? ALIAS_PENALTY : 0;
  if (term.key === query) return SCORE_EXACT - penalty;
  if (term.key.startsWith(query)) return SCORE_STARTS_WITH - penalty;

  const words = term.key.split(' ');
  let totalDistance = 0;
  for (const token of tokens) {
    const cost = tokenCost(token, words);
    if (cost < 0) return -1;
    totalDistance += cost;
  }
  if (totalDistance === 0) return SCORE_ALL_PREFIX - penalty;
  return SCORE_FUZZY_BASE - FUZZY_PENALTY * totalDistance - penalty;
}

export function searchTaxonomy(index: SearchEntry[], query: string, limit = 8): SearchResult[] {
  const q = normalizeTerm(query);
  if (q.length < 2) return [];
  const tokens = q.split(' ');

  const scored: { result: SearchResult; score: number }[] = [];
  for (const entry of index) {
    let bestScore = -1;
    let bestTerm: SearchTerm | null = null;
    for (const term of entry.terms) {
      const score = scoreTerm(term, q, tokens);
      if (score > bestScore) {
        bestScore = score;
        bestTerm = term;
      }
    }
    if (bestTerm && bestScore >= 0) {
      scored.push({
        result: { entry, matchedAlias: bestTerm.isAlias ? bestTerm.text : null },
        score: bestScore,
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.result.entry.kind !== b.result.entry.kind) return a.result.entry.kind === 'category' ? -1 : 1;
    return a.result.entry.label.localeCompare(b.result.entry.label, 'es');
  });
  return scored.slice(0, limit).map((s) => s.result);
}
