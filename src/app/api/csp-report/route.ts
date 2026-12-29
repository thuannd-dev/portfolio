import { receiveReports } from '@/lib/csp-reports';

export const dynamic = 'force-dynamic';

function empty(status: number) {
  return new Response(null, {
    status,
    headers: { 'Cache-Control': 'no-store', ...(status === 405 ? { Allow: 'POST' } : {}) },
  });
}

// Sample at most one batch per minute per warm instance. No request data
// survives the call. This is a log budget, not a deployment-wide rate limit.
let nextLogAt = 0;
export async function POST(request: Request) {
  const status = await receiveReports(request, process.env.CSP_COLLECTOR_ORIGIN ?? '', counts => {
    const now = Date.now();
    if (now < nextLogAt) return;
    nextLogAt = now + 60_000;
    console.info('csp-report', counts);
  });
  return empty(status);
}

function unsupported() {
  return empty(405);
}

export {
  unsupported as GET, unsupported as HEAD, unsupported as OPTIONS,
  unsupported as PUT, unsupported as PATCH, unsupported as DELETE,
};
