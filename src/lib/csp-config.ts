// Never derive a reporting destination from an incoming Host header.
export function reportingOrigin(env: Record<string, string | undefined>): string {
  if (env.CSP_REPORT_ONLY !== '1') return '';

  const origin = env.CSP_REPORT_ORIGIN;
  const preview = env.VERCEL_ENV === 'preview';
  const production = env.VERCEL_ENV === 'production';
  const local = !preview && !production && !env.VERCEL;
  const loopback = 'http://127.0.0.1:' + (env.PLAYWRIGHT_PORT || '3105');
  const canonical = 'https://thuannd.cv';
  let expected: string | undefined;
  if (preview && env.VERCEL_URL) expected = 'https://' + env.VERCEL_URL;
  if (production && env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '') === canonical) expected = canonical;
  if (local) expected = loopback;

  if (!origin || origin !== expected || new URL(origin).origin !== origin) {
    throw new Error('CSP_REPORT_ORIGIN must match this deployment or the local Playwright server.');
  }
  return origin;
}

export function reportOnlyHeaders(origin: string) {
  if (!origin) return [];
  return [
    { key: 'Reporting-Endpoints', value: `csp="${origin}/api/csp-report"` },
    {
      key: 'Content-Security-Policy-Report-Only',
      value: [
        "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
        "form-action 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:",
        "font-src 'self'", "connect-src 'self'", 'report-to csp',
      ].join('; '),
    },
  ];
}
