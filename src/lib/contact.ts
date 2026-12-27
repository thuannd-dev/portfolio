import { z } from 'zod';

export const CONTACT_LIMITS = {
  nameMin: 2,
  nameMax: 120,
  emailMax: 160,
  messageMin: 10,
  messageMax: 4000,
  maxPayloadBytes: 16 * 1024,
} as const;

export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(
      CONTACT_LIMITS.nameMin,
      `Please enter your name (at least ${CONTACT_LIMITS.nameMin} characters).`
    )
    .max(
      CONTACT_LIMITS.nameMax,
      `Name must be ${CONTACT_LIMITS.nameMax} characters or fewer.`
    ),
  email: z
    .string()
    .trim()
    .email('Please enter a valid email address.')
    .max(
      CONTACT_LIMITS.emailMax,
      `Email must be ${CONTACT_LIMITS.emailMax} characters or fewer.`
    ),
  message: z
    .string()
    .trim()
    .min(
      CONTACT_LIMITS.messageMin,
      `Please enter a short message (at least ${CONTACT_LIMITS.messageMin} characters).`
    )
    .max(
      CONTACT_LIMITS.messageMax,
      `Message must be ${CONTACT_LIMITS.messageMax.toLocaleString('en-US')} characters or fewer.`
    ),
  website: z.string().max(256).optional(), // honeypot
});

export type ContactFieldName = 'name' | 'email' | 'message';
export type ContactFieldErrors = Partial<Record<ContactFieldName, string>>;

export type ContactErrorCode =
  | 'INVALID_JSON'
  | 'INVALID_CONTENT_TYPE'
  | 'PAYLOAD_TOO_LARGE'
  | 'VALIDATION'
  | 'RATE_LIMITED'
  | 'MAIL_NOT_CONFIGURED'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_ERROR';

export type ContactApiResponse =
  | {
      ok: true;
      mode?: 'live' | 'demo';
      message: string;
    }
  | {
      ok: false;
      code: ContactErrorCode;
      error: string;
      fieldErrors?: ContactFieldErrors;
    };

export const CONTACT_FIELD_ORDER: readonly ContactFieldName[] = [
  'name',
  'email',
  'message',
];

export function extractContactFieldErrors(error: z.ZodError): ContactFieldErrors {
  const fieldErrors: ContactFieldErrors = {};

  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      (field === 'name' || field === 'email' || field === 'message') &&
      !fieldErrors[field]
    ) {
      fieldErrors[field] = issue.message;
    }
  }

  return fieldErrors;
}

export function getContactValidationBanner(fieldErrors: ContactFieldErrors): string {
  const remaining = CONTACT_FIELD_ORDER.map((field) => fieldErrors[field]).filter(
    (msg): msg is string => Boolean(msg)
  );
  if (remaining.length === 0) return '';
  if (remaining.length === 1) return remaining[0];
  return `${remaining[0]} (${remaining.length} fields to fix)`;
}

export function resolveContactBannerFromParams(
  statusParam: string | undefined,
  codeParam: string | undefined,
  fallbackEmail: string,
  isProduction = process.env.NODE_ENV === 'production'
): { status: 'idle' | 'success' | 'error'; feedback: string } {
  if (statusParam === 'sent') {
    return {
      status: 'success',
      feedback: 'Message sent! Thanks for reaching out — I usually reply within 1–2 business days.',
    };
  }

  if (statusParam === 'demo') {
    if (isProduction) {
      return { status: 'idle', feedback: '' };
    }
    return {
      status: 'success',
      feedback:
        'Local dev preview: form validated cleanly — no live email was sent. Add RESEND_API_KEY or WEB3FORMS_ACCESS_KEY in .env.local to deliver live emails.',
    };
  }

  if (statusParam === 'error') {
    switch (codeParam) {
      case 'VALIDATION':
        return {
          status: 'error',
          feedback:
            'Please check your name (2+ chars), valid email address, and message (10+ chars) and try again.',
        };
      case 'PAYLOAD_TOO_LARGE':
        return {
          status: 'error',
          feedback:
            'Your submission exceeds the 16 KB size limit. Please shorten your message and try again.',
        };
      case 'RATE_LIMITED':
        return {
          status: 'error',
          feedback: `Too many messages sent recently. Please wait a few minutes or email me directly at ${fallbackEmail}.`,
        };
      case 'MAIL_NOT_CONFIGURED':
        return {
          status: 'error',
          feedback: `Contact form delivery is temporarily unavailable. Please email me directly at ${fallbackEmail}.`,
        };
      case 'PROVIDER_TIMEOUT':
        return {
          status: 'error',
          feedback: `Delivery could not be confirmed within 10s. Please email me directly at ${fallbackEmail} instead of resending immediately to avoid duplicate messages.`,
        };
      default:
        return {
          status: 'error',
          feedback: `Could not send message right now. Please email me directly at ${fallbackEmail}.`,
        };
    }
  }

  return { status: 'idle', feedback: '' };
}
