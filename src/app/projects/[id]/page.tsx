import Avatar from '@/components/Avatar';
import { sql } from '@/lib/db';
import { getSession } from '@/lib/auth';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import BudgetDisplay from '@/components/BudgetDisplay';
import ProjectActions from '@/components/ProjectActions';
import Header from '@/components/Header';
import SelectContractorButton from '@/components/SelectContractorButton';
import RatingSummary from '@/components/RatingSummary';
import StarsDisplay from '@/components/StarsDisplay';
import FinishedEngagementReview from '@/components/FinishedEngagementReview';
import { getContractorRatings } from '@/lib/reviews';
import { projectStatusStyle, applicationStatusStyle, applicationCountLabel } from '@/lib/status';
import { formatLocation } from '@/lib/colombia';
import { isGuestApplicationOutcome, type GuestApplicationOutcome } from '@/lib/guest-applications';
import { WORK_MODE_LABELS, type WorkMode } from '@/lib/validations';

interface ProjectDetailPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ postulacion?: string | string[]; postular?: string | string[] }>;
}

const POSTULACION_BANNERS: Record<GuestApplicationOutcome, { text: string; style: string }> = {
  sent: {
    text: '¡Listo! Tu correo quedó confirmado y tu postulación fue enviada.',
    style: 'bg-green-50 border-green-100 text-green-700',
  },
  project_closed: {
    text: 'Tu cuenta quedó creada, pero este proyecto ya no recibe postulaciones.',
    style: 'bg-amber-50 border-amber-100 text-amber-800',
  },
  own_project: {
    text: 'Este proyecto es tuyo, no puedes postularte.',
    style: 'bg-amber-50 border-amber-100 text-amber-800',
  },
  already_applied: {
    text: 'Ya te habías postulado a este proyecto.',
    style: 'bg-blue-50 border-blue-100 text-blue-700',
  },
};

function timeAgo(dateStr: string): string {
  const now = new Date();
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffDays > 30) return `hace ${Math.floor(diffDays / 30)} mes(es)`;
  if (diffDays > 0) return `hace ${diffDays} día(s)`;
  if (diffHours > 0) return `hace ${diffHours} hora(s)`;
  if (diffMins > 0) return `hace ${diffMins} minuto(s)`;
  return 'ahora mismo';
}

export default async function ProjectDetailPage({ params, searchParams }: ProjectDetailPageProps) {
  const { id } = await params;
  const { postulacion, postular } = await searchParams;
  const banner = typeof postulacion === 'string' && isGuestApplicationOutcome(postulacion) ? POSTULACION_BANNERS[postulacion] : null;
  const projectId = parseInt(id, 10);

  if (isNaN(projectId)) {
    notFound();
  }

  const result = await sql`
    SELECT p.*, u.name as employer_name, u.email as employer_email, u.image as employer_image,
           (SELECT COUNT(*)::int FROM applications a WHERE a.project_id = p.id) AS application_count
    FROM projects p
    JOIN users u ON p.employer_id = u.id
    WHERE p.id = ${projectId}
  `;

  if (result.rows.length === 0) {
    notFound();
  }

  const project = result.rows[0];
  const session = await getSession();
  const isOwner = session?.user?.id === project.employer_id?.toString();
  const isAuthenticated = !!session?.user;

  // Check if user already applied and fetch their application
  let hasApplied = false;
  let userApplication: { id: number; proposal: string; bid: string | null; status: string; created_at: string; review_rating: number | null; review_comment: string | null } | null = null;
  if (isAuthenticated) {
    const userResult = await sql`SELECT id FROM users WHERE email = ${session!.user.email}`;
    if (userResult.rows.length > 0) {
      const appResult = await sql`
        SELECT a.id, a.proposal, a.bid, a.status, a.created_at,
               r.rating AS review_rating, r.comment AS review_comment
        FROM applications a
        LEFT JOIN reviews r ON r.application_id = a.id
        WHERE a.project_id = ${projectId} AND a.freelancer_id = ${userResult.rows[0].id}
      `;
      if (appResult.rows.length > 0) {
        hasApplied = true;
        userApplication = appResult.rows[0];
      }
    }
  }

  // If owner, fetch applications for this project
  let applications: any[] = [];
  if (isOwner) {
    const appResult = await sql`
      SELECT a.*, u.name as freelancer_name, u.email as freelancer_email, u.image as freelancer_image,
             r.rating AS review_rating, r.comment AS review_comment
      FROM applications a
      JOIN users u ON a.freelancer_id = u.id
      LEFT JOIN reviews r ON r.application_id = a.id
      WHERE a.project_id = ${projectId}
      ORDER BY a.created_at DESC
    `;
    applications = appResult.rows;
  }

  const ratings = await getContractorRatings([
    ...new Set<number>(applications.map((a) => a.freelancer_id)),
  ]);

  const hasFinishedApplications = applications.some((a) => a.status === 'finished');
  const status = projectStatusStyle(project.status);
  const acceptedApplication = applications.find((a) => a.status === 'accepted');
  const finishedApplications = applications.filter((a) => a.status === 'finished');
  const otherApplications = applications.filter((a) => a.status !== 'accepted' && a.status !== 'finished');
  const location = formatLocation(project.department_code, project.municipality_code);

  return (
    <div className="min-h-screen bg-gray-50/80">
      <Header />

      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
        {/* Back link */}
        <Link
          href="/projects"
          className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-5 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Proyectos
        </Link>

        {banner && (
          <div className={`mb-5 p-3.5 border rounded-xl text-sm ${banner.style}`} role="status">
            {banner.text}
          </div>
        )}

        {/* Main card */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="p-5 sm:p-7">
            {/* Status + Time */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-4">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${status.badge}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                {status.label}
              </span>
              <span className="text-xs text-gray-400">
                {timeAgo(project.created_at)}
              </span>
              {/* Public count only — other applicants' proposals (with contact data) stay private. */}
              {Number(project.application_count) > 0 ? (
                <span className="text-xs font-medium text-blue-700">
                  · {applicationCountLabel(Number(project.application_count))}
                </span>
              ) : (
                project.status === 'open' && (
                  <span className="text-xs font-medium text-blue-700">
                    · {isOwner ? 'Aún sin postulaciones' : 'Sé el primero en postularte'}
                  </span>
                )
              )}
            </div>

            {/* Title */}
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 leading-tight mb-4">
              {project.title}
            </h1>

            {/* Meta row */}
            <div className="flex flex-wrap items-center gap-3 mb-6">
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-gray-100 text-gray-600">
                {project.category === 'Otro' && project.suggested_category_name
                  ? `Otro (${project.suggested_category_name})`
                  : project.category}
              </span>
              <BudgetDisplay budget={project.budget} currency={project.budget_currency} />
              {project.work_mode && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-gray-100 text-gray-600">
                  {WORK_MODE_LABELS[project.work_mode as WorkMode] ?? project.work_mode}
                </span>
              )}
              {location && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-gray-100 text-gray-600">
                  {location}
                </span>
              )}
            </div>

            {/* Description */}
            <div className="mb-6">
              <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Descripción</h2>
              <div className="text-gray-700 text-[15px] whitespace-pre-wrap leading-relaxed">
                {project.description}
              </div>
            </div>

            {/* Skills */}
            {project.skills_required && project.skills_required.length > 0 && (
              <div className="mb-6">
                <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Habilidades</h2>
                <div className="flex flex-wrap gap-1.5">
                  {project.skills_required.map((skill: string) => (
                    <span
                      key={skill}
                      className="px-2.5 py-1 text-xs font-medium bg-gray-50 text-gray-600 rounded-lg border border-gray-100"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Employer */}
            <div className="pt-5 border-t border-gray-100">
              <div className="flex items-center gap-3">
                <Avatar
                  src={project.employer_image}
                  name={project.employer_name}
                  size={36}
                  className="ring-2 ring-gray-100"
                />
                <div>
                  <p className="text-sm font-medium text-gray-900">{project.employer_name}</p>
                  <p className="text-xs text-gray-400">Publicado por</p>
                </div>
              </div>
            </div>

            {/* Actions (apply, edit, close, delete) */}
            <ProjectActions
              project={project}
              isOwner={isOwner}
              hasFinishedApplications={hasFinishedApplications}
              isAuthenticated={isAuthenticated}
              hasApplied={hasApplied}
              userApplication={userApplication}
              openApplyOnLoad={postular === '1'}
            />
          </div>
        </div>

        {/* Applications section - only for owner */}
        {isOwner && (
          <div className="mt-6 bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden">
            <div className="px-5 sm:px-7 py-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-gray-900">
                  Postulaciones
                </h2>
                <span className="text-xs font-medium text-gray-400 bg-gray-100 px-2 py-0.5 rounded-md">
                  {applications.length}
                </span>
              </div>

              {acceptedApplication && (
                <div className="mb-4 p-4 bg-green-50 rounded-xl border border-green-200">
                  <p className="text-xs font-semibold text-green-700 uppercase tracking-wider mb-2">Contratista seleccionado</p>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={acceptedApplication.freelancer_image}
                        name={acceptedApplication.freelancer_name}
                        size={36}
                        fallbackClassName="bg-green-100 text-green-700"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900">{acceptedApplication.freelancer_name}</p>
                        <RatingSummary {...ratings.get(acceptedApplication.freelancer_id)} />
                        <p className="text-xs text-gray-500 truncate">{acceptedApplication.freelancer_email}</p>
                      </div>
                    </div>
                    <BudgetDisplay
                      budget={acceptedApplication.bid}
                      currency={project.budget_currency}
                      emptyLabel="Sin cotización"
                    />
                  </div>
                  <p className="text-sm text-gray-600 whitespace-pre-wrap mt-3">{acceptedApplication.proposal}</p>
                </div>
              )}

              {finishedApplications.length > 0 && (
                <div className="mb-4">
                  <h3 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Contrataciones finalizadas</h3>
                  <div className="space-y-3">
                    {finishedApplications.map((app) => (
                      <div key={app.id} className="p-4 bg-blue-50/40 rounded-xl border border-blue-100">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-gray-900">{app.freelancer_name}</p>
                            <RatingSummary {...ratings.get(app.freelancer_id)} />
                            {app.finished_at && (
                              <p className="text-xs text-gray-400 mt-0.5">
                                Finalizado el {new Date(app.finished_at).toLocaleDateString('es-CO')}
                              </p>
                            )}
                          </div>
                          <FinishedEngagementReview
                            applicationId={app.id}
                            contractorName={app.freelancer_name}
                            rating={app.review_rating}
                            comment={app.review_comment}
                          />
                        </div>
                        {app.review_rating ? (
                          <div className="mt-2">
                            <StarsDisplay rating={app.review_rating} />
                            {app.review_comment && (
                              <p className="text-sm text-gray-600 whitespace-pre-wrap mt-1">{app.review_comment}</p>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-gray-400 mt-2">Sin calificar todavía</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {applications.length === 0 ? (
                <p className="text-sm text-gray-400 py-4 text-center">Aún no hay postulaciones.</p>
              ) : (
                <div className="space-y-3">
                  {otherApplications.map((app: any) => (
                    <div key={app.id} className="p-4 bg-gray-50/50 rounded-xl border border-gray-100">
                      <div className="flex items-start justify-between mb-2">
                        <div className="flex items-center gap-2.5">
                          <Avatar src={app.freelancer_image} name={app.freelancer_name} size={32} />
                          <div>
                            <p className="text-sm font-medium text-gray-900">{app.freelancer_name}</p>
                            <RatingSummary {...ratings.get(app.freelancer_id)} />
                            <p className="text-xs text-gray-400">{app.freelancer_email}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <BudgetDisplay
                            budget={app.bid}
                            currency={project.budget_currency}
                            emptyLabel="Sin cotización"
                          />
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium ${applicationStatusStyle(app.status).badge}`}>
                            {applicationStatusStyle(app.status).label}
                          </span>
                        </div>
                      </div>
                      <p className="text-sm text-gray-600 whitespace-pre-wrap">{app.proposal}</p>
                      <div className="flex items-center justify-between mt-2">
                        <p className="text-xs text-gray-400">{timeAgo(app.created_at)}</p>
                        {app.status === 'pending' && project.status === 'open' && (
                          <SelectContractorButton applicationId={app.id} contractorName={app.freelancer_name} />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
