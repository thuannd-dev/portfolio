import { createHash } from 'node:crypto';

const DEFAULT_TIMEOUT_MS = 10_000;
const IDEMPOTENCY_BUCKET_MS = 120_000; // Fixed buckets, not a rolling retry window

export interface ContactDeliveryMessage {
  name: string;
  email: string;
  message: string;
}

export interface ContactProviderConfig {
  resendKey?: string;
  web3FormsKey?: string;
  toEmail: string;
  fromEmail: string;
  fallbackEmail: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  nowMs?: number;
}

export type ContactProviderResult =
  | {
      ok: true;
      provider: 'resend' | 'web3forms';
      message: string;
    }
  | {
      ok: false;
      provider: 'resend' | 'web3forms';
      status: 502 | 504;
      code: 'PROVIDER_ERROR' | 'PROVIDER_TIMEOUT';
      error: string;
      logDetail?: Record<string, unknown>;
    }
  | {
      ok: false;
      provider: 'none';
      status: 503;
      code: 'MAIL_NOT_CONFIGURED';
      error: string;
    };

export function isAbortOrTimeoutError(error: unknown): boolean {
  if (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  ) {
    return true;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    ((error as { name?: unknown }).name === 'TimeoutError' ||
      (error as { name?: unknown }).name === 'AbortError')
  ) {
    return true;
  }
  return false;
}

export function buildResendIdempotencyKey(
  name: string,
  email: string,
  message: string,
  nowMs = Date.now()
): string {
  const bucket = Math.floor(nowMs / IDEMPOTENCY_BUCKET_MS);
  return createHash('sha256')
    .update(`${email}|${name}|${message}|${bucket}`)
    .digest('hex')
    .slice(0, 48);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isResendReceipt(value: unknown): value is { id: string } {
  return isRecord(value) && typeof value.id === 'string' && value.id.trim().length > 0;
}

function isWeb3FormsReceipt(value: unknown): value is { success: true } {
  return isRecord(value) && value.success === true;
}

function providerErrorName(body: unknown): string {
  const name = isRecord(body) ? body.name : undefined;
  return typeof name === 'string' && /^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/.test(name)
    ? name
    : 'missing_id';
}

/**
 * Safely parses a JSON provider response while preserving AbortError/TimeoutError
 * thrown while reading the response body so timeouts are never misclassified as 502.
 */
async function readJsonBodyOrNull(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch (err) {
    if (isAbortOrTimeoutError(err)) {
      throw err;
    }
    return null;
  }
}

export async function dispatchContactProvider(
  payload: ContactDeliveryMessage,
  config: ContactProviderConfig
): Promise<ContactProviderResult> {
  const fetchFn = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const timeoutSec = Math.max(1, Math.round(timeoutMs / 1000));
  const { name, email, message } = payload;

  // Provider 1: Resend (Production primary on Vercel — direct fetch for real socket abort & idempotency)
  if (config.resendKey) {
    try {
      const idempotencyKey = buildResendIdempotencyKey(name, email, message, config.nowMs);
      const response = await fetchFn('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.resendKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          from: config.fromEmail,
          to: [config.toEmail],
          reply_to: email,
          subject: `[Portfolio] Message from ${name}`,
          text: `Name: ${name}\nEmail: ${email}\n\n${message}`,
        }),
      });

      const body = await readJsonBodyOrNull(response);

      if (!response.ok || !isResendReceipt(body)) {
        return {
          ok: false,
          provider: 'resend',
          status: 502,
          code: 'PROVIDER_ERROR',
          error: `Email service returned an error. Please email me directly at ${config.fallbackEmail}.`,
          logDetail: {
            provider: 'resend',
            status: response.status,
            errorName: providerErrorName(body),
          },
        };
      }

      return {
        ok: true,
        provider: 'resend',
        message:
          'Message sent! Thanks for reaching out — I usually reply within 1–2 business days.',
      };
    } catch (err) {
      if (isAbortOrTimeoutError(err)) {
        return {
          ok: false,
          provider: 'resend',
          status: 504,
          code: 'PROVIDER_TIMEOUT',
          error: `Delivery could not be confirmed within ${timeoutSec}s. Please email me directly at ${config.fallbackEmail} instead of resending immediately to avoid duplicate messages.`,
        };
      }
      return {
        ok: false,
        provider: 'resend',
        status: 502,
        code: 'PROVIDER_ERROR',
        error: `Email service encountered a network error. Please email me directly at ${config.fallbackEmail}.`,
        logDetail: { provider: 'resend', reason: 'transport_failure' },
      };
    }
  }

  // Provider 2: Web3Forms (Optional alternative — never used as automatic retry after Resend)
  if (config.web3FormsKey) {
    try {
      const response = await fetchFn('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          access_key: config.web3FormsKey,
          subject: `[Portfolio] Message from ${name}`,
          name,
          email,
          message,
        }),
      });

      const body = await readJsonBodyOrNull(response);

      if (!response.ok || !isWeb3FormsReceipt(body)) {
        return {
          ok: false,
          provider: 'web3forms',
          status: 502,
          code: 'PROVIDER_ERROR',
          error: `Could not forward message. Please email me directly at ${config.fallbackEmail}.`,
          logDetail: {
            provider: 'web3forms',
            status: response.status,
          },
        };
      }

      return {
        ok: true,
        provider: 'web3forms',
        message:
          'Message sent! Thanks for reaching out — I usually reply within 1–2 business days.',
      };
    } catch (err) {
      if (isAbortOrTimeoutError(err)) {
        return {
          ok: false,
          provider: 'web3forms',
          status: 504,
          code: 'PROVIDER_TIMEOUT',
          error: `Delivery could not be confirmed within ${timeoutSec}s. Please email me directly at ${config.fallbackEmail} instead of resending immediately to avoid duplicate messages.`,
        };
      }
      return {
        ok: false,
        provider: 'web3forms',
        status: 502,
        code: 'PROVIDER_ERROR',
        error: `Could not forward message right now. Please email me directly at ${config.fallbackEmail}.`,
        logDetail: { provider: 'web3forms', reason: 'transport_failure' },
      };
    }
  }

  return {
    ok: false,
    provider: 'none',
    status: 503,
    code: 'MAIL_NOT_CONFIGURED',
    error: `Contact form delivery is temporarily unavailable. Please copy my email (${config.fallbackEmail}) and reach out directly.`,
  };
}
