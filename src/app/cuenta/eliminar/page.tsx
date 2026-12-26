import { Suspense } from 'react';
import Header from '@/components/Header';
import DeleteAccountConfirm from '@/components/DeleteAccountConfirm';

export default function DeleteAccountPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <main className="max-w-xl mx-auto px-4 py-10">
        <Suspense fallback={null}>
          <DeleteAccountConfirm />
        </Suspense>
      </main>
    </div>
  );
}
