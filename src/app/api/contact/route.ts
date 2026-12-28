import { NextResponse } from 'next/server';
import { profile } from '@/data/profile';
import {
  CONTACT_LIMITS,
  contactSchema,
  extractContactFieldErrors,
  type ContactApiResponse,
  type ContactErrorCode,
  type ContactFieldErrors,
} from '@/lib/contact';
import { buildContactFlashSetCookie, isHttpsRequest } from '@/lib/contact-flash';
import { dispatchContactProvider } from '@/lib/contact-providers';

const PROVIDER_TIMEOUT_MS = 10_000;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_RATE_LIMIT_BUCKETS = 1000;

const rateLimitStore = new Map<string, number[]>();

function getRateLimitMax(): number {
  const raw = process.env.CONTACT_RATE_LIMIT_MAX?.trim();
  if (!raw) return 5;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 5;
}

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'local';
}

function consumeRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const maxRequests = getRateLimitMax();

  if (rateLimitStore.size > MAX_RATE_LIMIT_BUCKETS) {
    for (const [key, timestamps] of rateLimitStore.entries()) {
      const recent = timestamps.filter((ts) => ts > cutoff);
      if (recent.length === 0) {
        rateLimitStore.delete(key);
      } else {
        rateLimitStore.set(key, recent);
      }
    }
  }

  const recent = (rateLimitStore.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000));
    rateLimitStore.set(ip, recent);
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  rateLimitStore.set(ip, recent);
  return { allowed: true, retryAfterSec: 0 };
}

function redirectToContact(
  params: Record<string, string>,
  extraHeaders?: Record<string, string>
): Response {
  const query = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 303,
    headers: {
      Location: `/contact?${query}#contact-result`,
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function respondError(
  isFormSubmit: boolean,
  status: number,
  code: ContactErrorCode,
  error: string,
  options?: { fieldErrors?: ContactFieldErrors; retryAfterSec?: number }
): Response {
  if (isFormSubmit) {
    return redirectToContact({ status: 'error', code });
  }

  const body: ContactApiResponse = {
    ok: false,
    code,
    error,
    ...(options?.fieldErrors ? { fieldErrors: options.fieldErrors } : {}),
  };

  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...(options?.retryAfterSec ? { 'Retry-After': String(options.retryAfterSec) } : {}),
    },
  });
}

function respondSuccess(
  request: Request,
  isFormSubmit: boolean,
  mode: 'live' | 'demo',
  message: string
): Response {
  if (isFormSubmit) {
    const flashStatus = mode === 'demo' ? 'demo' : 'sent';
    return redirectToContact(
      { status: flashStatus },
      {
        'Set-Cookie': buildContactFlashSetCookie(flashStatus, isHttpsRequest(request)),
      }
    );
  }

  const body: ContactApiResponse = { ok: true, mode, message };
  return NextResponse.json(body, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}

async function readBoundedUtf8Body(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; bytes: Uint8Array<ArrayBuffer> } | { ok: false }> {
  if (!request.body) {
    return { ok: true, bytes: new Uint8Array(new ArrayBuffer(0)) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        return { ok: false };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(new ArrayBuffer(totalBytes));
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: combined };
}

async function parsePayload(
  request: Request,
  rawContentType: string,
  isJson: boolean,
  isUrlEncoded: boolean
): Promise<
  | { ok: true; data: unknown }
  | { ok: false; status: number; code: ContactErrorCode; error: string }
> {
  const bounded = await readBoundedUtf8Body(request, CONTACT_LIMITS.maxPayloadBytes);
  if (!bounded.ok) {
    return {
      ok: false,
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
      error: 'Request payload exceeds the 16 KB size limit. Please shorten your message and try again.',
    };
  }

  if (isJson || isUrlEncoded) {
    const rawBody = new TextDecoder('utf-8').decode(bounded.bytes);

    if (isJson) {
      try {
        return { ok: true, data: JSON.parse(rawBody) as unknown };
      } catch {
        return {
          ok: false,
          status: 400,
          code: 'INVALID_JSON',
          error: 'Invalid JSON request payload.',
        };
      }
    }

    const params = new URLSearchParams(rawBody);
    return {
      ok: true,
      data: {
        name: params.get('name') ?? '',
        email: params.get('email') ?? '',
        message: params.get('message') ?? '',
        website: params.get('website') ?? '',
      },
    };
  }

  // multipart/form-data (already strictly bounded to 16 KB before parsing)
  try {
    const formData = await new Response(bounded.bytes, {
      headers: { 'content-type': rawContentType },
    }).formData();
    const name = String(formData.get('name') ?? '');
    const email = String(formData.get('email') ?? '');
    const message = String(formData.get('message') ?? '');
    const website = String(formData.get('website') ?? '');

    return { ok: true, data: { name, email, message, website } };
  } catch {
    return {
      ok: false,
      status: 400,
      code: 'VALIDATION',
      error: 'Invalid form submission payload.',
    };
  }
}

export async function POST(request: Request): Promise<Response> {
  // Cheap synchronous header checks before reading the body
  const rawContentType = request.headers.get('content-type') ?? '';
  const contentType = rawContentType.toLowerCase();
  const isJson = contentType.includes('application/json');
  const isUrlEncoded = contentType.includes('application/x-www-form-urlencoded');
  const isMultipart = contentType.includes('multipart/form-data');
  const isFormSubmit = isUrlEncoded || isMultipart;

  if (!isJson && !isFormSubmit) {
    return respondError(
      false,
      415,
      'INVALID_CONTENT_TYPE',
      'Unsupported Content-Type. Expected application/json or form data.'
    );
  }

  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > CONTACT_LIMITS.maxPayloadBytes) {
      return respondError(
        isFormSubmit,
        413,
        'PAYLOAD_TOO_LARGE',
        'Request payload exceeds the 16 KB size limit. Please shorten your message and try again.'
      );
    }
  }

  const parsedRaw = await parsePayload(request, rawContentType, isJson, isUrlEncoded);
  if (!parsedRaw.ok) {
    return respondError(isFormSubmit, parsedRaw.status, parsedRaw.code, parsedRaw.error);
  }

  const parsed = contactSchema.safeParse(parsedRaw.data);
  if (!parsed.success) {
    const fieldErrors = extractContactFieldErrors(parsed.error);
    const firstError = parsed.error.issues[0]?.message ?? 'Invalid form submission.';
    return respondError(isFormSubmit, 400, 'VALIDATION', firstError, { fieldErrors });
  }

  const { name, email, message, website } = parsed.data;

  // Silently accept honeypot bot submissions without touching rate limits or mail providers
  if (website && website.trim().length > 0) {
    return respondSuccess(request, isFormSubmit, 'live', 'Message received.');
  }

  // Enforce per-IP sliding-window rate limit before invoking external providers
  const rateLimit = consumeRateLimit(getClientIp(request));
  if (!rateLimit.allowed) {
    return respondError(
      isFormSubmit,
      429,
      'RATE_LIMITED',
      `Too many messages sent recently. Please wait a few minutes or email me directly at ${profile.email}.`,
      { retryAfterSec: rateLimit.retryAfterSec }
    );
  }

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const web3FormsKey = process.env.WEB3FORMS_ACCESS_KEY?.trim();
  const toEmail = process.env.CONTACT_TO_EMAIL?.trim() || profile.email;
  const fromEmail =
    process.env.CONTACT_FROM_EMAIL?.trim() || 'Portfolio Contact <onboarding@resend.dev>';

  if (resendKey || web3FormsKey) {
    const delivery = await dispatchContactProvider(
      { name, email, message },
      {
        resendKey,
        web3FormsKey,
        toEmail,
        fromEmail,
        fallbackEmail: profile.email,
        timeoutMs: PROVIDER_TIMEOUT_MS,
      }
    );

    if (delivery.ok) {
      return respondSuccess(request, isFormSubmit, 'live', delivery.message);
    }

    if (delivery.provider !== 'none' && delivery.logDetail) {
      console.error('[Portfolio Contact] Provider delivery rejected.', delivery.logDetail);
    }
    return respondError(isFormSubmit, delivery.status, delivery.code, delivery.error);
  }

  // Fail safely in production when no email provider is configured so leads are never silently dropped
  if (process.env.NODE_ENV === 'production') {
    console.error(
      '[Portfolio Contact] Missing RESEND_API_KEY and WEB3FORMS_ACCESS_KEY in production.'
    );
    return respondError(
      isFormSubmit,
      503,
      'MAIL_NOT_CONFIGURED',
      `Contact form delivery is temporarily unavailable. Please copy my email (${profile.email}) and reach out directly.`
    );
  }

  // Local development preview — intentionally omits PII (name, email, message) from logs
  console.info('[Portfolio Contact Dev Preview]', {
    mode: 'demo',
    transport: isFormSubmit ? 'form' : 'json',
    messageLength: message.length,
  });
  return respondSuccess(
    request,
    isFormSubmit,
    'demo',
    'Local dev preview: form validated cleanly — no live email was sent. Add RESEND_API_KEY or WEB3FORMS_ACCESS_KEY in .env.local to deliver live emails.'
  );
}
