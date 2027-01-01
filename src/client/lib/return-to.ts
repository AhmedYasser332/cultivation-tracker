export function sanitizeReturnTo(raw: string | null | undefined, origin: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || /%5c/i.test(raw)) {
    return '/';
  }
  try {
    const parsed = new URL(raw, origin);
    if (parsed.origin !== origin || !parsed.pathname.startsWith('/') || parsed.pathname.startsWith('/login')) {
      return '/';
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}
