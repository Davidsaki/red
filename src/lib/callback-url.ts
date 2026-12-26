// src/lib/callback-url.ts
// Open-redirect guard: only same-site relative paths are accepted as post-login destinations.

export const DEFAULT_CALLBACK_URL = '/dashboard';

export function safeCallbackUrl(value: string | null | undefined, fallback: string = DEFAULT_CALLBACK_URL): string {
  if (!value || typeof value !== 'string') return fallback;
  if (!value.startsWith('/')) return fallback;
  if (value.startsWith('//') || value.startsWith('/\\')) return fallback;
  // Control characters (tabs/newlines are stripped by browsers and can turn "/\t/evil" into "//evil")
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  return value;
}
