// src/components/SessionProvider.tsx
'use client';

import { useEffect } from 'react';
import { SessionProvider as NextAuthSessionProvider, signOut, useSession } from 'next-auth/react';
import { Session } from 'next-auth';

// Signs out a session whose account was deleted (e.g. from another device).
// signOut clears the cookie, so this cannot loop.
function StaleSessionGuard(): null {
  const { data } = useSession();
  const stale = !!data?.stale;
  useEffect(() => {
    if (stale) void signOut({ callbackUrl: '/' });
  }, [stale]);
  return null;
}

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
      <StaleSessionGuard />
      {children}
    </NextAuthSessionProvider>
  );
}
