'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession, signOut } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import { ChevronDown, House, LogOut, Search } from 'lucide-react';
import Avatar from '@/components/Avatar';

const ACCOUNT_PATHS = ['/dashboard/perfil', '/dashboard/projects', '/dashboard/applications'];

function isAccountPath(pathname: string): boolean {
  return ACCOUNT_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const MENU_ITEM_CLASS =
  'block px-4 py-2 text-sm text-gray-700 hover:bg-gray-50 focus:bg-gray-50 focus:outline-none';

interface AccountMenuProps {
  name: string | null | undefined;
  email: string | null | undefined;
  image: string | null | undefined;
  pathname: string;
}

function AccountMenu({ name, email, image, pathname }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Close on route change (adjust state during render, per React docs).
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent | TouchEvent): void {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const active = isAccountPath(pathname);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menú de cuenta"
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex items-center gap-1 p-1 rounded-full transition-colors ${
          active || open ? 'bg-blue-50 ring-2 ring-blue-200' : 'hover:bg-gray-100'
        }`}
      >
        <Avatar src={image} name={name} size={32} />
        <ChevronDown
          className={`w-3.5 h-3.5 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Menú de cuenta"
          className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] bg-white border border-gray-100 rounded-xl shadow-lg py-1 z-20"
        >
          <div className="px-4 py-2 border-b border-gray-100">
            <p className="text-sm font-medium text-gray-900 truncate">{name || 'Mi cuenta'}</p>
            {email && <p className="text-xs text-gray-500 truncate">{email}</p>}
          </div>
          <div className="py-1">
            <Link href="/dashboard/perfil" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => setOpen(false)}>
              Mi perfil
            </Link>
            <Link href="/dashboard/projects" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => setOpen(false)}>
              Mis proyectos
            </Link>
            <Link href="/dashboard/applications" role="menuitem" className={MENU_ITEM_CLASS} onClick={() => setOpen(false)}>
              Mis postulaciones
            </Link>
          </div>
          <div className="border-t border-gray-100 pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => signOut({ callbackUrl: '/' })}
              className="w-full text-left flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 focus:bg-red-50 focus:outline-none"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Header() {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const isLoading = status === 'loading';

  return (
    <header className="bg-white/80 backdrop-blur-sm border-b border-gray-100 sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex justify-between items-center h-14">
          <Link href="/" className="text-xl font-bold text-gray-900" aria-label="Red de Contratistas">
            <span className="hidden sm:inline">Red de Contratistas</span>
            <span className="sm:hidden">RDC</span>
          </Link>
          <nav className="flex items-center gap-1">
            <Link
              href="/projects"
              aria-label="Buscar proyectos"
              title="Buscar proyectos"
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg transition-colors ${
                pathname === '/projects'
                  ? 'text-blue-600 font-medium'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
              }`}
            >
              <Search className="w-4 h-4 sm:hidden" aria-hidden="true" />
              <span className="hidden sm:inline">Buscar proyectos</span>
            </Link>
            {isLoading ? (
              <div className="w-20 h-8" />
            ) : session && !session.stale ? (
              <>
                <Link
                  href="/dashboard"
                  aria-label="Inicio"
                  title="Inicio"
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm rounded-lg transition-colors ${
                    pathname.startsWith('/dashboard') && !isAccountPath(pathname)
                      ? 'text-blue-600 font-medium'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                >
                  <House className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">Inicio</span>
                </Link>
                <AccountMenu
                  name={session.user?.name}
                  email={session.user?.email}
                  image={session.user?.image}
                  pathname={pathname}
                />
              </>
            ) : (
              <Link
                href="/login"
                className="px-4 py-1.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
              >
                Iniciar Sesión
              </Link>
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}
