import { describe, it, expect } from 'vitest';
import { parseEstado, parsePagina, buildMyProjectsHref } from '@/lib/my-projects';

describe('parseEstado', () => {
  it('acepta estados válidos', () => {
    expect(parseEstado('open')).toBe('open');
    expect(parseEstado('in_progress')).toBe('in_progress');
  });
  it('cae a todos con valores desconocidos', () => {
    expect(parseEstado('foo')).toBe('todos');
    expect(parseEstado(undefined)).toBe('todos');
    expect(parseEstado(['cancelled', 'open'])).toBe('cancelled');
  });
});

describe('parsePagina', () => {
  it('valida enteros positivos', () => {
    expect(parsePagina('3')).toBe(3);
    expect(parsePagina(undefined)).toBe(1);
    expect(parsePagina('0')).toBe(1);
    expect(parsePagina('-2')).toBe(1);
    expect(parsePagina('1.5')).toBe(1);
    expect(parsePagina('abc')).toBe(1);
    expect(parsePagina('99999999999999999999')).toBe(1);
  });
});

describe('buildMyProjectsHref', () => {
  it('omite parámetros por defecto', () => {
    expect(buildMyProjectsHref('todos', 1)).toBe('/dashboard/projects');
    expect(buildMyProjectsHref('open', 1)).toBe('/dashboard/projects?estado=open');
    expect(buildMyProjectsHref('open', 2)).toBe('/dashboard/projects?estado=open&pagina=2');
  });
});
