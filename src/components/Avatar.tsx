'use client';

import { useState } from 'react';

interface AvatarProps {
  src?: string | null;
  name?: string | null;
  /** Tamaño en px. */
  size?: number;
  className?: string;
  /** Clases de color/tamaño de texto del círculo de iniciales. */
  fallbackClassName?: string;
}

function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0].charAt(0);
  const second = parts.length > 1 ? parts[parts.length - 1].charAt(0) : '';
  return (first + second).toUpperCase();
}

export default function Avatar({
  src,
  name,
  size = 36,
  className = '',
  fallbackClassName = 'bg-gray-200 text-gray-500',
}: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const style = { width: size, height: size };

  if (!src || failedSrc === src) {
    return (
      <div
        aria-label={name ?? undefined}
        style={{ ...style, fontSize: Math.max(10, Math.round(size * 0.38)) }}
        className={`rounded-full flex items-center justify-center font-medium shrink-0 ${fallbackClassName} ${className}`}
      >
        {initialsOf(name)}
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={name ?? ''}
      referrerPolicy="no-referrer"
      width={size}
      height={size}
      style={style}
      onError={() => setFailedSrc(src)}
      className={`rounded-full shrink-0 object-cover ${className}`}
    />
  );
}
