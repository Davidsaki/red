import Link from 'next/link';
import { redirect } from 'next/navigation';
import Header from '@/components/Header';
import AccountDeletedNotice from '@/components/AccountDeletedNotice';
import ProjectCarousel from '@/components/ProjectCarousel';
import { getSession } from '@/lib/auth';
import { pool } from '@/lib/db';

// Below this many open projects the carousel makes the platform look empty, so hide it.
const MIN_PROJECTS_FOR_CAROUSEL = 3;
const HOME_CAROUSEL_LIMIT = 8;

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ cuenta?: string }>;
}): Promise<React.ReactElement> {
  const { cuenta } = await searchParams;
  const session = await getSession();
  if (session) redirect('/dashboard');

  let latestProjects: Parameters<typeof ProjectCarousel>[0]['projects'] = [];
  try {
    const result = await pool.query(
      `SELECT p.*, u.name as employer_name,
              (SELECT COUNT(*)::int FROM applications a WHERE a.project_id = p.id) as application_count
       FROM projects p
       LEFT JOIN users u ON p.employer_id = u.id
       WHERE p.status = 'open'
       ORDER BY p.created_at DESC
       LIMIT $1`,
      [HOME_CAROUSEL_LIMIT]
    );
    latestProjects = result.rows;
  } catch (error) {
    // The landing page must render even if the DB is unavailable.
    console.error('Error loading home projects:', error);
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100">
      <Header />

      {cuenta === 'eliminada' && <AccountDeletedNotice />}

      {/* Hero Section */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
        {/* Real projects first: on a phone this is the first thing a visitor sees. */}
        {latestProjects.length >= MIN_PROJECTS_FOR_CAROUSEL && (
          <section className="mb-12 max-w-6xl mx-auto">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-gray-900">Proyectos recientes</h2>
              <Link href="/projects" className="text-sm text-blue-600 hover:text-blue-800 font-medium">
                Ver todos →
              </Link>
            </div>
            <ProjectCarousel projects={latestProjects} />
          </section>
        )}

        <div className="text-center">
          <h1 className="text-4xl md:text-6xl font-bold text-gray-900 mb-6">
            Encuentra al <span className="text-blue-600">contratista</span> indicado para tu proyecto
          </h1>
          <p className="text-lg sm:text-xl text-gray-600 mb-8 max-w-2xl mx-auto">
            Publica lo que necesitas gratis y recibe postulaciones de contratistas de tu zona. Si eres
            contratista, encuentra trabajos y postúlate en minutos.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/dashboard/projects/new"
              className="bg-blue-600 text-white px-8 py-4 rounded-lg hover:bg-blue-700 font-medium text-lg"
            >
              Publicar un proyecto
            </Link>
            <Link
              href="/projects"
              className="bg-white text-blue-600 px-8 py-4 rounded-lg hover:bg-gray-50 font-medium text-lg border border-blue-200"
            >
              Buscar trabajos
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
