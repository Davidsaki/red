'use client';

import { useState } from 'react';

export default function AccountDeletedNotice(): React.ReactElement | null {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div role="status" className="max-w-3xl mx-auto mt-4 px-4">
      <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
        <span>Tu cuenta fue eliminada.</span>
        <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar aviso" className="ml-4 text-green-700 hover:text-green-900">
          ×
        </button>
      </div>
    </div>
  );
}
