import Link from 'next/link';
import BudgetDisplay from './BudgetDisplay';
import { formatLocation } from '@/lib/colombia';
import { applicationCountLabel, projectStatusStyle } from '@/lib/status';
import { WORK_MODE_LABELS, type WorkMode } from '@/lib/validations';

interface ProjectCardProps {
  project: {
    id: number;
    title: string;
    description: string;
    category: string;
    suggested_category_name?: string | null;
    budget: string | null;
    budget_currency?: string;
    skills_required: string[];
    created_at: string;
    employer_name?: string;
    status: string;
    application_count?: number;
    work_mode?: string | null;
    department_code?: string | null;
    municipality_code?: string | null;
    employer_id?: number | null;
  };
  /** Logged-in viewer; hides "Sé el primero en postularte" on their own projects. */
  currentUserId?: number | null;
}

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

export default function ProjectCard({ project, currentUserId }: ProjectCardProps): React.ReactElement {
  const applicationCount = Number(project.application_count) || 0;
  const isOwnProject = currentUserId != null && project.employer_id === currentUserId;
  const workModeLabel = project.work_mode ? WORK_MODE_LABELS[project.work_mode as WorkMode] : undefined;
  const location = formatLocation(project.department_code, project.municipality_code);
  const modalityBadge = workModeLabel ? (location ? `${workModeLabel} · ${location}` : workModeLabel) : null;

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-5 hover:border-blue-300 hover:shadow-md transition-all">
      <div className="flex items-start justify-between mb-3">
        <Link href={`/projects/${project.id}`} className="flex-1">
          <h3 className="text-lg font-semibold text-gray-900 hover:text-blue-600 transition-colors line-clamp-1">
            {project.title}
          </h3>
        </Link>
        <span className={`ml-2 inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${projectStatusStyle(project.status).badge} shrink-0`}>
          {projectStatusStyle(project.status).label}
        </span>
      </div>

      <p className="text-gray-600 text-sm line-clamp-3 mb-4">
        {project.description}
      </p>

      <div className="flex items-center gap-3 mb-3">
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
          {project.category === 'Otro' && project.suggested_category_name
            ? `Otro (${project.suggested_category_name})`
            : project.category}
        </span>
        <BudgetDisplay budget={project.budget} currency={project.budget_currency} />
      </div>

      {modalityBadge && (
        <div className="mb-3">
          <span
            className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-700"
            data-testid="modality-badge"
          >
            {modalityBadge}
          </span>
        </div>
      )}

      {project.skills_required && project.skills_required.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-3">
          {project.skills_required.slice(0, 5).map((skill: string) => (
            <span
              key={skill}
              className="px-2 py-0.5 text-xs bg-gray-100 text-gray-700 rounded"
            >
              {skill}
            </span>
          ))}
          {project.skills_required.length > 5 && (
            <span className="px-2 py-0.5 text-xs bg-gray-100 text-gray-500 rounded">
              +{project.skills_required.length - 5} más
            </span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between pt-3 border-t border-gray-100">
        <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500">
          {project.employer_name && <span>Por {project.employer_name} · </span>}
          {timeAgo(project.created_at)}
          {applicationCount > 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700">
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              {applicationCountLabel(applicationCount)}
            </span>
          ) : (
            project.status === 'open' && !isOwnProject && (
              <Link
                href={`/projects/${project.id}?postular=1`}
                className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-50 text-green-700 hover:bg-green-100 transition-colors"
              >
                Sé el primero en postularte
              </Link>
            )
          )}
        </div>
        <Link
          href={`/projects/${project.id}`}
          className="shrink-0 whitespace-nowrap pl-3 text-sm text-blue-600 hover:text-blue-800 font-medium"
        >
          Ver más →
        </Link>
      </div>
    </div>
  );
}
