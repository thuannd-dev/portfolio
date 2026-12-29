const limit = 16 * 1024;
const maxReports = 32;
const directives = new Set([
  'default-src', 'base-uri', 'object-src', 'frame-ancestors', 'form-action',
  'script-src', 'script-src-elem', 'script-src-attr', 'style-src', 'style-src-elem',
  'style-src-attr', 'img-src', 'font-src', 'connect-src', 'media-src', 'manifest-src',
  'worker-src', 'frame-src', 'child-src',
]);

function resourceGroup(value: unknown, origin: string) {
  if (typeof value !== 'string') return null;
  if (value === 'inline' || value === 'eval' || value === 'wasm-eval') return value;
  if (value === 'data' || value.startsWith('data:')) return 'data';
  if (value === 'blob' || value.startsWith('blob:')) return 'blob';
  if (value === '') return 'unknown';
  const url = URL.parse(value);
  if (!url) return null;
  return url.origin === origin ? 'self' : 'external';
}

function summarize(batch: unknown, origin: string) {
  if (!Array.isArray(batch) || !batch.length || batch.length > maxReports) return null;
  const counts: Record<string, number> = {};
  for (const report of batch) {
    if (report?.type !== 'csp-violation' || typeof report.url !== 'string' ||
        URL.parse(report.url)?.origin !== origin) return null;
    const { effectiveDirective, disposition, blockedURL } = report.body ?? {};
    if (!directives.has(effectiveDirective) || disposition !== 'report') return null;
    const group = resourceGroup(blockedURL, origin);
    if (!group) return null;
    const key = `${effectiveDirective}/${group}/report`;
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

export async function receiveReports(request: Request, origin: string,
  record: (counts: Record<string, number>) => void) {
  if (!origin) return 404;
  const mime = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (mime !== 'application/reports+json') return 415;
  if (Number(request.headers.get('content-length')) > limit) return 413;
  if (!request.body) return 400;

  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let length = 0;
  let batch: unknown;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > limit - length) {
        void reader.cancel().catch(() => {});
        return 413;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    batch = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    return 400;
  } finally {
    reader.releaseLock();
  }

  const counts = summarize(batch, origin);
  if (!counts) return 400;
  record(counts);
  return 204;
}
