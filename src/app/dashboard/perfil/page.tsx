import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { pool } from '@/lib/db';
import Header from '@/components/Header';
import ProfileForm from '@/components/ProfileForm';
import { loadProfileByEmail } from '@/lib/profile-db';
import { loadTaxonomy } from '@/lib/taxonomy-db';

export default async function ProfilePage() {
  const session = await getSession();
  if (!session?.user?.email) {
    redirect('/login');
  }

  const [profile, taxonomy] = await Promise.all([loadProfileByEmail(pool, session.user.email), loadTaxonomy()]);
  if (!profile) {
    redirect('/login');
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        <h1 className="text-xl font-semibold text-gray-900">Mi perfil</h1>
        <ProfileForm profile={profile} taxonomy={taxonomy} isAdmin={session.user.role === 'admin'} />
      </div>
    </div>
  );
}
