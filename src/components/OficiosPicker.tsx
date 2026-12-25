'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  MAX_PROFILE_CATEGORIES,
  MAX_PROFILE_SKILLS,
  MAX_SKILL_NAME_LENGTH,
  cleanSkillName,
  type ProfileCategory,
  type ProfileSkill,
} from '@/lib/profile';
import {
  buildSearchIndex,
  normalizeTerm,
  searchTaxonomy,
  type SearchResult,
  type TaxonomyCategory,
} from '@/lib/taxonomy-search';

export interface NewSkillDraft {
  category_id: number;
  name: string;
}

export interface OficiosSelection {
  categoryIds: number[];
  skillIds: number[];
  newSkills: NewSkillDraft[];
}

interface OficiosPickerProps {
  taxonomy: TaxonomyCategory[];
  selection: OficiosSelection;
  /** Oficios ya guardados (por si ya no están en el catálogo público). */
  knownCategories: ProfileCategory[];
  /** Especialidades ya guardadas, incluidas las pendientes de revisión. */
  knownSkills: ProfileSkill[];
  onChange: (selection: OficiosSelection) => void;
  error?: string;
}

type Option = { type: 'result'; result: SearchResult; selected: boolean } | { type: 'add' };

const MAX_RESULTS = 8;
const MAX_QUICK_ADD = 8;

export default function OficiosPicker({
  taxonomy,
  selection,
  knownCategories,
  knownSkills,
  onChange,
  error,
}: OficiosPickerProps) {
  const reactId = useId();
  const inputId = `${reactId}-input`;
  const listboxId = `${reactId}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [chosenAddCategory, setChosenAddCategory] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const index = useMemo(() => buildSearchIndex(taxonomy), [taxonomy]);

  const categoryName = (id: number): string =>
    taxonomy.find((c) => c.id === id)?.name ?? knownCategories.find((c) => c.id === id)?.name ?? 'Oficio';

  const skillInfo = (id: number): ProfileSkill | null => {
    for (const cat of taxonomy) {
      const skill = cat.skills.find((s) => s.id === id);
      if (skill) return { id: skill.id, name: skill.name, category_id: cat.id, status: 'approved' };
    }
    return knownSkills.find((s) => s.id === id) ?? null;
  };

  const { categoryIds, skillIds, newSkills } = selection;
  const skillCount = skillIds.length + newSkills.length;
  const q = normalizeTerm(query);

  const results = useMemo<SearchResult[]>(() => searchTaxonomy(index, query, MAX_RESULTS), [index, query]);

  const hasExact = results.some((r) => r.entry.terms.some((t) => t.key === q));
  const canSuggest = q.length >= 3 && !hasExact;
  const defaultAddCategory =
    results.map((r) => r.entry.categoryId).find((id) => categoryIds.includes(id)) ?? categoryIds[0] ?? null;
  const addCategory =
    chosenAddCategory !== null && categoryIds.includes(chosenAddCategory) ? chosenAddCategory : defaultAddCategory;

  const options: Option[] = results.map((result) => ({
    type: 'result',
    result,
    selected:
      result.entry.kind === 'category'
        ? categoryIds.includes(result.entry.id)
        : skillIds.includes(result.entry.id),
  }));
  if (canSuggest) options.push({ type: 'add' });

  useEffect(() => {
    function handleClickOutside(e: MouseEvent): void {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.children[activeIndex] as HTMLElement | undefined;
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, open]);

  function finish(next: OficiosSelection): void {
    setNotice(null);
    onChange(next);
    setQuery('');
    setActiveIndex(0);
    setChosenAddCategory(null);
  }

  function addCategoryToSelection(id: number): void {
    if (categoryIds.includes(id)) return;
    if (categoryIds.length >= MAX_PROFILE_CATEGORIES) {
      setNotice(`Máximo ${MAX_PROFILE_CATEGORIES} oficios`);
      return;
    }
    finish({ ...selection, categoryIds: [...categoryIds, id] });
  }

  function addSkillToSelection(skillId: number, parentId: number): void {
    if (skillIds.includes(skillId)) return;
    if (skillCount >= MAX_PROFILE_SKILLS) {
      setNotice(`Máximo ${MAX_PROFILE_SKILLS} especialidades`);
      return;
    }
    let nextCategories = categoryIds;
    if (!categoryIds.includes(parentId)) {
      if (categoryIds.length >= MAX_PROFILE_CATEGORIES) {
        setNotice(`Máximo ${MAX_PROFILE_CATEGORIES} oficios`);
        return;
      }
      nextCategories = [...categoryIds, parentId];
    }
    finish({ ...selection, categoryIds: nextCategories, skillIds: [...skillIds, skillId] });
  }

  function addNewSkill(): void {
    if (addCategory === null) return;
    const name = cleanSkillName(query);
    if (name.length < 2) return;
    if (name.length > MAX_SKILL_NAME_LENGTH) {
      setNotice(`Cada especialidad puede tener máximo ${MAX_SKILL_NAME_LENGTH} caracteres`);
      return;
    }
    const key = normalizeTerm(name);
    if (newSkills.some((s) => s.category_id === addCategory && normalizeTerm(s.name) === key)) {
      setNotice('Ya agregaste esa especialidad');
      return;
    }
    if (skillCount >= MAX_PROFILE_SKILLS) {
      setNotice(`Máximo ${MAX_PROFILE_SKILLS} especialidades`);
      return;
    }
    finish({ ...selection, newSkills: [...newSkills, { category_id: addCategory, name }] });
  }

  function activate(option: Option | undefined): void {
    if (!option) return;
    if (option.type === 'add') {
      addNewSkill();
      return;
    }
    if (option.selected) return;
    const { entry } = option.result;
    if (entry.kind === 'category') addCategoryToSelection(entry.id);
    else addSkillToSelection(entry.id, entry.categoryId);
  }

  function removeCategory(id: number): void {
    setNotice(null);
    onChange({
      categoryIds: categoryIds.filter((c) => c !== id),
      skillIds: skillIds.filter((s) => skillInfo(s)?.category_id !== id),
      newSkills: newSkills.filter((s) => s.category_id !== id),
    });
  }

  function removeSkill(id: number): void {
    setNotice(null);
    onChange({ ...selection, skillIds: skillIds.filter((s) => s !== id) });
  }

  function removeNewSkill(position: number): void {
    setNotice(null);
    onChange({ ...selection, newSkills: newSkills.filter((_, i) => i !== position) });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        return;
      }
      setActiveIndex((i) => Math.min(i + 1, Math.max(options.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      // Nunca envía el formulario desde este campo.
      e.preventDefault();
      if (open) activate(options[activeIndex]);
    } else if (e.key === 'Escape') {
      if (open) {
        e.preventDefault();
        setOpen(false);
        setQuery('');
      }
    }
  }

  const showList = open && q.length >= 2;
  const activeOptionId = showList && options[activeIndex] ? `${listboxId}-${activeIndex}` : undefined;
  const rowClass = (active: boolean, disabled: boolean): string =>
    `px-3 py-2 ${disabled ? 'text-gray-400 cursor-default' : 'cursor-pointer text-gray-700'} ${
      active && !disabled ? 'bg-blue-50 text-blue-700' : ''
    }`;

  return (
    <div className="space-y-3">
      <div>
        <div className="flex items-baseline justify-between gap-3 mb-1">
          <label htmlFor={inputId} className="block text-sm font-medium text-gray-700">
            Oficios ({categoryIds.length}/{MAX_PROFILE_CATEGORIES}) · Especialidades ({skillCount}/{MAX_PROFILE_SKILLS})
          </label>
        </div>
        <div ref={containerRef} className="relative">
          <input
            id={inputId}
            type="text"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptionId}
            autoComplete="off"
            value={query}
            placeholder="Busca tu oficio: plomería, enchape, maestro de obra…"
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={handleKeyDown}
            className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
          {showList && (
            <ul
              ref={listRef}
              id={listboxId}
              role="listbox"
              className="absolute z-20 mt-1 w-full max-h-72 overflow-auto bg-white border border-gray-200 rounded-md shadow-lg py-1 text-sm"
            >
              {options.length === 0 && (
                <li role="presentation" className="px-3 py-2 text-gray-500">
                  No encontramos coincidencias
                </li>
              )}
              {options.map((option, i) => {
                const active = i === activeIndex;
                const optionId = `${listboxId}-${i}`;
                if (option.type === 'add') {
                  const disabled = addCategory === null;
                  return (
                    <li
                      key="add"
                      id={optionId}
                      role="option"
                      aria-selected={false}
                      aria-disabled={disabled}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => activate(option)}
                      onMouseEnter={() => setActiveIndex(i)}
                      className={`${rowClass(active, disabled)} border-t border-gray-100`}
                    >
                      {disabled ? (
                        <span>Primero elige un oficio</span>
                      ) : (
                        <span>
                          Agregar «{cleanSkillName(query)}» como especialidad nueva
                        </span>
                      )}
                      {!disabled && categoryIds.length > 1 && (
                        <span className="mt-1 flex items-center gap-2 text-xs text-gray-500">
                          en
                          <select
                            aria-label="Oficio de la especialidad nueva"
                            value={addCategory ?? ''}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setChosenAddCategory(Number(e.target.value))}
                            className="border border-gray-300 rounded px-1 py-0.5 text-xs text-gray-700 bg-white"
                          >
                            {categoryIds.map((id) => (
                              <option key={id} value={id}>
                                {categoryName(id)}
                              </option>
                            ))}
                          </select>
                        </span>
                      )}
                    </li>
                  );
                }
                const { entry, matchedAlias } = option.result;
                return (
                  <li
                    key={`${entry.kind}-${entry.id}`}
                    id={optionId}
                    role="option"
                    aria-selected={option.selected}
                    aria-disabled={option.selected}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => activate(option)}
                    onMouseEnter={() => setActiveIndex(i)}
                    className={rowClass(active, option.selected)}
                  >
                    <div className="flex items-center gap-2">
                      {option.selected && <span aria-hidden="true">✓</span>}
                      <span className={entry.kind === 'category' ? 'font-medium' : ''}>{entry.label}</span>
                      {entry.kind === 'category' ? (
                        <span className="rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500">Oficio</span>
                      ) : (
                        <span className="text-xs text-gray-500">en {entry.categoryName}</span>
                      )}
                    </div>
                    {matchedAlias && <div className="text-xs text-gray-500">coincide con «{matchedAlias}»</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <p className="mt-1 text-xs text-gray-500">Si no encuentras tu especialidad, escríbela y la revisaremos.</p>
        {notice && (
          <p role="alert" className="mt-1 text-sm text-red-600">
            {notice}
          </p>
        )}
        {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      </div>

      {categoryIds.map((categoryId) => {
        const catSkills = skillIds
          .map((id) => skillInfo(id))
          .filter((s): s is ProfileSkill => s !== null && s.category_id === categoryId);
        const quickAdd = (taxonomy.find((c) => c.id === categoryId)?.skills ?? [])
          .filter((s) => !skillIds.includes(s.id))
          .slice(0, MAX_QUICK_ADD);
        const drafts = newSkills
          .map((s, position) => ({ ...s, position }))
          .filter((s) => s.category_id === categoryId);
        return (
          <div key={categoryId} className="rounded-md border border-gray-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-gray-900">{categoryName(categoryId)}</span>
              <button
                type="button"
                onClick={() => removeCategory(categoryId)}
                aria-label={`Quitar oficio ${categoryName(categoryId)}`}
                className="text-gray-400 hover:text-gray-700"
              >
                ×
              </button>
            </div>
            {(catSkills.length > 0 || drafts.length > 0) && (
              <div className="mt-2 flex flex-wrap gap-2">
                {catSkills.map((skill) => (
                  <span
                    key={skill.id}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-sm ${
                      skill.status === 'pending'
                        ? 'border border-dashed border-gray-400 text-gray-600'
                        : 'bg-blue-50 text-blue-700'
                    }`}
                  >
                    {skill.name}
                    {skill.status === 'pending' && <span className="text-xs">(en revisión)</span>}
                    <button
                      type="button"
                      onClick={() => removeSkill(skill.id)}
                      aria-label={`Quitar ${skill.name}`}
                      className="text-gray-400 hover:text-gray-700"
                    >
                      ×
                    </button>
                  </span>
                ))}
                {drafts.map((draft) => (
                  <span
                    key={`new-${draft.position}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-sm border border-dashed border-gray-400 text-gray-600"
                  >
                    {draft.name}
                    <span className="text-xs">(en revisión)</span>
                    <button
                      type="button"
                      onClick={() => removeNewSkill(draft.position)}
                      aria-label={`Quitar ${draft.name}`}
                      className="text-gray-400 hover:text-gray-700"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            {quickAdd.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {quickAdd.map((skill) => (
                  <button
                    key={skill.id}
                    type="button"
                    disabled={skillCount >= MAX_PROFILE_SKILLS}
                    onClick={() => addSkillToSelection(skill.id, categoryId)}
                    className="px-2.5 py-1 rounded-full text-xs border border-gray-200 text-gray-600 hover:border-blue-300 hover:text-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    + {skill.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
