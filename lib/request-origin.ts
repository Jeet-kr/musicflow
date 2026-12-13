/** Compare with the browser-facing Host, not Next.js's normalized internal URL.
 * Browsers cannot override Host. Do not trust arbitrary forwarded-host headers.
 */
export function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const internal = new URL(request.url);
    const host = request.headers.get('host') || internal.host;
    if (/[\s,/@?#\\]/.test(host)) return false;
    const expected = new URL(`${internal.protocol}//${host}`);
    return origin === expected.origin;
  } catch { return false; }
}
