/**
 * URL allowlist:
 * - In DEV, we run everywhere to iterate fast.
 * - In PROD, lock this down to EHR origins.
 */
const PROD_ALLOWED_HOSTS = new Set<string>([
  // 'ehr.example.com',
]);

export function isAllowedUrl(url: string): boolean {
  // Vite-style env injected by WXT.
  if (import.meta.env.DEV) return true;

  try {
    const u = new URL(url);
    return PROD_ALLOWED_HOSTS.size === 0 ? false : PROD_ALLOWED_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}
