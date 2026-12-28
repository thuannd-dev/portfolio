export const CONTACT_FLASH_COOKIE = 'contact_flash';
export const CONTACT_FLASH_MAX_AGE_SEC = 60;

export type ContactFlashStatus = 'sent' | 'demo';

export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto) {
    return forwardedProto === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function buildContactFlashSetCookie(
  status: ContactFlashStatus,
  secure: boolean
): string {
  const parts = [
    `${CONTACT_FLASH_COOKIE}=${status}`,
    'Path=/contact',
    `Max-Age=${CONTACT_FLASH_MAX_AGE_SEC}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function resolveVerifiedContactStatus(
  statusParam: string | undefined,
  flashCookie: string | undefined,
  isProduction = process.env.NODE_ENV === 'production'
): string | undefined {
  if (statusParam === 'error') {
    return 'error';
  }
  if (statusParam === 'sent') {
    return flashCookie === 'sent' ? 'sent' : undefined;
  }
  if (statusParam === 'demo') {
    if (isProduction) return undefined;
    return flashCookie === 'demo' ? 'demo' : undefined;
  }
  return undefined;
}
