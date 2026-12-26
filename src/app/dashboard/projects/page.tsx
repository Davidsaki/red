import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getSession } from '@/lib/auth';
import { pool } from '@/lib/db';
import Header from '@/components/Header';
import MyProjectRow, { type MyProjectRowData } from '@/components/MyProjectRow';
import {
  MY_PROJECTS_PAGE_SIZE,
  MY_PROJECTS_TABS,
  buildMyProjectsHref,
  parseEstado,
  parsePagina,
} from '@/lib/my-projects';

interface PageProps {
  searchParams: Promise<{ estado?: string | string[]; pagina?: string | string[] }>;
}

export default async function MyProjectsPage({ searchParams }: PageProps): Promise<React.JSX.Element> {
  const session = await getSession();
  if (!session?.user?.email) redirect('/login');

  const sp = await searchParams;
  const estado = parseEstado(sp.estado);
  const requestedPage = parsePagina(sp.pagina);

  const userResult = await pool.query('SELECT id FROM users WHERE email = $1', [session.user.email]);
  const userId: number | undefined = userResult.rows[0]?.id;
  if (!userId) redirect('/login');

  const countsResult = await pool.query(
    'SELECT status, COUNT(*)::int AS cnt FROM projects WHERE employer_id = $1 GROUP BY status',
    [userId],
  );
  const counts: Record<string, number> = {};
  let total = 0;
  for (const row of countsResult.rows) {
    counts[row.status] = row.cnt;
    total += row.cnt;
  }
  const tabCount = (key: string): number => (key === 'todos' ? total : counts[key] ?? 0);

  const filteredTotal = tabCount(estado);
  const totalPages = Math.max(1, Math.ceil(filteredTotal / MY_PROJECTS_PAGE_SIZE));
  const pagina = Math.min(requestedPage, totalPages);

  const params: unknown[] = [userId];
  let where = 'p.employer_id = $1';
  if (estado !== 'todos') {
    params.push(estado);
    where += ` AND p.status = $${params.length}`;
  }
  params.push(MY_PROJECTS_PAGE_SIZE, (pagina - 1) * MY_PROJECTS_PAGE_SIZE);
  const listResult = await pool.query(
    `SELECT p.id, p.title, p.status, p.category, p.suggested_category_name, p.budget, p.budget_currency, p.created_at,
            (SELECT COUNT(*)::int FROM applications a WHERE a.project_id = p.id) AS application_count
     FROM projects p
     WHERE ${where}
     ORDER BY p.created_at DESC, p.id DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  const projects = listResult.rows as MyProjectRowData[];

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className="max-w-6xl mx-auto px-4 py-6 space-y-4">
        <Link href="/dashboard" className="text-sm text-gray-600 hover:text-gray-900">
          ← Volver al panel
        </Link>
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-gray-900">Mis proyectos</h1>
          <Link
            href="/dashboard/projects/new"
            className="shrink-0 whitespace-nowrap px-3 py-1.5 sm:px-4 sm:py-2 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 transition-colors"
          >
            + Publicar<span className="hidden sm:inline"> proyecto</span>
          </Link>
        </div>

        {total === 0 ? (
          <div className="bg-white rounded-lg shadow text-center py-10">
            <p className="text-gray-500 mb-3">Aún no has publicado proyectos.</p>
            <Link
              href="/dashboard/projects/new"
              className="inline-block px-4 py-2 bg-blue-600 text-white text-sm rounded-md hover:bg-blue-700"
            >
              Publicar tu Primer Proyecto
            </Link>
          </div>
        ) : (
          <div className="bg-white rounded-lg shadow p-5 space-y-4">
            <nav className="flex flex-wrap gap-2" aria-label="Filtrar por estado">
              {MY_PROJECTS_TABS.map((tab) => {
                const active = tab.key === estado;
                return (
                  <Link
                    key={tab.key}
                    href={buildMyProjectsHref(tab.key, 1)}
                    aria-current={active ? 'page' : undefined}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                      active ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    {tab.label} ({tabCount(tab.key)})
                  </Link>
                );
              })}
            </nav>

            {projects.length === 0 ? (
              <p className="text-center text-gray-500 py-8">No tienes proyectos en este estado.</p>
            ) : (
              <div className="space-y-3">
                {projects.map((project) => (
                  <MyProjectRow key={project.id} project={project} />
                ))}
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-sm">
                {pagina > 1 ? (
                  <Link href={buildMyProjectsHref(estado, pagina - 1)} className="text-blue-600 hover:text-blue-800 font-medium">
                    ← Anterior
                  </Link>
                ) : (
                  <span />
                )}
                <span className="text-gray-500">Página {pagina} de {totalPages}</span>
                {pagina < totalPages ? (
                  <Link href={buildMyProjectsHref(estado, pagina + 1)} className="text-blue-600 hover:text-blue-800 font-medium">
                    Siguiente →
                  </Link>
                ) : (
                  <span />
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
