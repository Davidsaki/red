// src/components/SessionProvider.tsx
'use client';

import { SessionProvider as NextAuthSessionProvider } from 'next-auth/react';
import { Session } from 'next-auth';

// Leave `session` undefined unless a real server-fetched session is passed:
// next-auth treats an explicit `null` as "known signed out" and skips the
// initial fetch, so the Header showed "Iniciar Sesión" to logged-in users.
export default function SessionProvider({
  children,
  session,
}: {
  children: React.ReactNode;
  session?: Session | null;
}) {
  return (
    <NextAuthSessionProvider session={session}>
      {children}
    </NextAuthSessionProvider>
  );
}
