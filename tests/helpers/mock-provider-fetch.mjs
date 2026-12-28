import fs from 'node:fs';

const originalFetch = globalThis.fetch.bind(globalThis);

globalThis.fetch = async function mockedProviderFetch(input, init) {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  if (url === 'https://api.resend.com/emails' || url === 'https://api.web3forms.com/submit') {
    const logFile = process.env.CONTACT_MOCK_LOG_FILE;
    if (logFile) {
      const headers = new Headers(init?.headers);
      fs.appendFileSync(
        logFile,
        `${JSON.stringify({
          url,
          method: init?.method ?? 'GET',
          idempotencyKey: headers.get('Idempotency-Key'),
        })}\n`,
        'utf8'
      );
    }

    if (url === 'https://api.resend.com/emails') {
      return Response.json({ id: 'test-message-id' }, { status: 200 });
    }
    return Response.json({ success: true }, { status: 200 });
  }

  return originalFetch(input, init);
};
