import Link from 'next/link';
import BudgetDisplay from '@/components/BudgetDisplay';
import { projectStatusStyle } from '@/lib/status';

export interface MyProjectRowData {
  id: number;
  title: string;
  status: string;
  category: string | null;
  suggested_category_name: string | null;
  budget: unknown;
  budget_currency: string | null;
  application_count: number | string;
  created_at: string | Date;
}

export default function MyProjectRow({ project }: { project: MyProjectRowData }): React.JSX.Element {
  const count = Number(project.application_count) || 0;
  const style = projectStatusStyle(project.status);
  return (
    <div className="border border-gray-200 rounded-lg p-4 hover:border-blue-300 transition-colors">
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <Link href={`/projects/${project.id}`} className="font-semibold text-gray-900 hover:text-blue-600 transition-colors">
            {project.title}
          </Link>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${style.badge}`}>
              {style.label}
            </span>
            <span className="text-sm text-gray-500">
              {project.category === 'Otro' && project.suggested_category_name
                ? `Otro (${project.suggested_category_name})`
                : project.category}
            </span>
            <BudgetDisplay budget={project.budget} currency={project.budget_currency} />
            {count > 0 && (
              <span
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-700"
                title={`${count} postulaci${count !== 1 ? 'ones' : 'ón'}`}
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                {count} postulaci{count !== 1 ? 'ones' : 'ón'}
              </span>
            )}
          </div>
        </div>
        <div className="text-xs text-gray-400 ml-4">
          {new Date(project.created_at).toLocaleDateString()}
        </div>
      </div>
    </div>
  );
}
