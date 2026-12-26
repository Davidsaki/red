import { applicationStatusStyle, applicationRejectedReason } from '@/lib/status';
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { sql, pool } from "@/lib/db";
import Link from "next/link";
import BudgetDisplay from "@/components/BudgetDisplay";
import ProjectCarousel from "@/components/ProjectCarousel";
import DashboardSearch from "@/components/DashboardSearch";
import CollapsibleSection from "@/components/CollapsibleSection";
import Header from "@/components/Header";
import Avatar from "@/components/Avatar";
import MyProjectRow, { type MyProjectRowData } from "@/components/MyProjectRow";

export default async function DashboardPage() {
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  // Fetch all data in parallel
  const [userResult, latestProjectsResult, categoriesResult] = await Promise.all([
    sql`SELECT id, subscription_tier, role FROM users WHERE email = ${session.user.email}`,
    pool.query(`
      SELECT p.*, u.name as employer_name,
             (SELECT COUNT(*)::int FROM applications a WHERE a.project_id = p.id) as application_count
      FROM projects p
      LEFT JOIN users u ON p.employer_id = u.id
      WHERE p.status = 'open'
      ORDER BY p.created_at DESC
      LIMIT 12
    `),
    pool.query(`
      SELECT id, name, slug FROM categories
      WHERE status = 'approved'
      ORDER BY name ASC
    `),
  ]);

  const userId = userResult.rows[0]?.id;
  const userRole = userResult.rows[0]?.role || 'user';

  const latestProjects = latestProjectsResult.rows;
  const categories = categoriesResult.rows;

  // Fetch user-specific data (depends on userId)
  let projects: MyProjectRowData[] = [];
  let projectCount = 0;
  let applicationCount = 0;
  let recentApplications: {
    id: number;
    project_id: number;
    project_title: string;
    status: string;
    bid: string | null;
    budget_currency: string | null;
    project_status: string;
    created_at: string;
  }[] = [];
  let pendingReviews: { id: number; project_id: number; project_title: string; freelancer_name: string | null }[] = [];

  if (userId) {
    const [projectsResult, projectCountResult, appCountResult, recentAppsResult, pendingReviewsResult] = await Promise.all([
      pool.query(
        `SELECT p.*,
                (SELECT COUNT(*)::int FROM applications a WHERE a.project_id = p.id) AS application_count
         FROM projects p
         WHERE p.employer_id = $1
         ORDER BY p.created_at DESC, p.id DESC
         LIMIT 5`,
        [userId],
      ),
      sql`SELECT COUNT(*)::int as count FROM projects WHERE employer_id = ${userId}`,
      sql`SELECT COUNT(*)::int as count FROM applications WHERE freelancer_id = ${userId}`,
      sql`
        SELECT a.id, a.project_id, p.title AS project_title, a.status, a.bid,
               p.budget_currency, p.status AS project_status, a.created_at
        FROM applications a
        JOIN projects p ON p.id = a.project_id
        WHERE a.freelancer_id = ${userId}
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT 5
      `,
      sql`
        SELECT a.id, a.project_id, p.title AS project_title, u.name AS freelancer_name
        FROM applications a
        JOIN projects p ON p.id = a.project_id
        JOIN users u ON u.id = a.freelancer_id
        LEFT JOIN reviews r ON r.application_id = a.id
        WHERE p.employer_id = ${userId} AND a.freelancer_id <> ${userId}
          AND a.status = 'finished' AND r.id IS NULL
        ORDER BY a.finished_at DESC
      `,
    ]);

    projects = projectsResult.rows as MyProjectRowData[];
    projectCount = projectCountResult.rows[0]?.count || 0;
    applicationCount = appCountResult.rows[0]?.count || 0;
    recentApplications = recentAppsResult.rows as typeof recentApplications;
    pendingReviews = pendingReviewsResult.rows as typeof pendingReviews;
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {/* Welcome + Publish */}
        <div className="bg-white rounded-lg shadow px-5 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Link
                href="/dashboard/perfil"
                title="Ir a mi perfil"
                aria-label="Ir a mi perfil"
                className="rounded-full hover:opacity-80 transition-opacity"
              >
                <Avatar src={session.user?.image} name={session.user?.name} size={40} />
              </Link>
              <h1 className="text-lg font-semibold text-gray-900">
                Bienvenido, {session.user?.name}
              </h1>
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/dashboard/projects/new"
                className="shrink-0 whitespace-nowrap px-3 py-1.5 sm:px-4 sm:py-2 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 transition-colors"
              >
                + Publicar<span className="hidden sm:inline"> proyecto</span>
              </Link>
            </div>
          </div>
        </div>

        {pendingReviews.length > 0 && (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg px-4 py-3">
            <p className="text-sm font-medium text-yellow-900">
              Tienes {pendingReviews.length} calificaci{pendingReviews.length !== 1 ? 'ones' : 'ón'} pendiente{pendingReviews.length !== 1 ? 's' : ''}
            </p>
            <ul className="mt-2 space-y-1">
              {pendingReviews.map((item) => (
                <li key={item.id} className="text-sm text-yellow-800">
                  {item.freelancer_name ?? 'Contratista'} · {item.project_title}{' '}
                  <Link href={`/projects/${item.project_id}`} className="font-medium underline hover:text-yellow-900">
                    Calificar →
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Admin Panel Link */}
        {userRole === 'admin' && (
          <div className="bg-purple-50 border border-purple-200 rounded-lg px-4 py-3 flex items-center justify-between">
            <p className="text-sm font-medium text-purple-900">Panel de Administración</p>
            <Link
              href="/admin/categories"
              className="text-sm text-purple-700 hover:text-purple-900 font-medium"
            >
              Gestionar Categorías →
            </Link>
          </div>
        )}

        {/* Latest Projects Carousel */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold text-gray-900">Últimos Proyectos</h2>
            <Link
              href="/projects"
              className="text-sm text-blue-600 hover:text-blue-800 font-medium"
            >
              Ver todos →
            </Link>
          </div>
          <ProjectCarousel projects={latestProjects} currentUserId={userId} />
        </div>

        {/* Discover / Search */}
        <div className="bg-white rounded-lg shadow p-5">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Descubre Proyectos</h2>
          <DashboardSearch categories={categories} />
        </div>

        {/* My Projects - Collapsible */}
        <CollapsibleSection
          title="Mis Proyectos"
          badge={projectCount}
          headerAction={
            <Link
              href="/dashboard/projects/new"
              className="shrink-0 whitespace-nowrap px-3 py-1.5 text-sm bg-blue-600 text-white rounded-md hover:bg-blue-700 transition-colors"
            >
              + Publicar<span className="hidden sm:inline"> proyecto</span>
            </Link>
          }
        >
          {projectCount === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-500 mb-3">No tienes proyectos publicados aún.</p>
              <Link
                href="/dashboard/projects/new"
                className="inline-block px-4 py-2 bg-blue-600 text-white text-sm rounded-md hover:bg-blue-700"
              >
                Publicar tu Primer Proyecto
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {projects.map((project) => (
                <MyProjectRow key={project.id} project={project} />
              ))}
              <div className="pt-1">
                <Link href="/dashboard/projects" className="text-sm text-blue-600 hover:text-blue-800 font-medium">
                  Ver todos mis proyectos →{projectCount > 5 ? ` (${projectCount})` : ''}
                </Link>
              </div>
            </div>
          )}
        </CollapsibleSection>

        {/* My Applications - Collapsible */}
        <CollapsibleSection title="Mis postulaciones" badge={applicationCount}>
          {applicationCount === 0 ? (
            <div className="text-center py-8">
              <p className="text-gray-500 mb-3">No te has postulado a ningún proyecto.</p>
              <Link
                href="/projects"
                className="inline-block px-4 py-2 bg-green-600 text-white text-sm rounded-md hover:bg-green-700"
              >
                Buscar Proyectos
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {recentApplications.map((app) => {
                const style = applicationStatusStyle(app.status);
                const rejectedReason = applicationRejectedReason(app.status, app.project_status);
                return (
                  <div key={app.id} className="border border-gray-200 rounded-lg p-4 hover:border-blue-300 transition-colors">
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <Link href={`/projects/${app.project_id}`} className="font-semibold text-gray-900 hover:text-blue-600 transition-colors">
                          {app.project_title}
                        </Link>
                        <div className="flex flex-wrap items-center gap-2 mt-2">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${style.badge}`}>
                            {style.label}
                          </span>
                          {rejectedReason && <span className="text-xs text-gray-500">{rejectedReason}</span>}
                          <BudgetDisplay budget={app.bid} currency={app.budget_currency} emptyLabel="Sin cotización" />
                        </div>
                      </div>
                      <div className="text-xs text-gray-400 ml-4">
                        {new Date(app.created_at).toLocaleDateString()}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div className="pt-1">
                <Link href="/dashboard/applications" className="text-sm text-blue-600 hover:text-blue-800 font-medium">
                  Ver todas mis postulaciones →{applicationCount > 5 ? ` (${applicationCount})` : ''}
                </Link>
              </div>
            </div>
          )}
        </CollapsibleSection>
      </div>
    </div>
  );
}
