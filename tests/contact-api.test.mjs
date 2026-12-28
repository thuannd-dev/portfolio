import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const NEXT_BIN = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
const MOCK_FETCH_PRELOAD = path.join(ROOT, 'tests', 'helpers', 'mock-provider-fetch.mjs');
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://thuannd.cv').replace(
  /\/$/,
  ''
);

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for Next.js test server at ${url}`);
}

describe('Contact page & POST /api/contact runtime hardening, no-JS POST & validation', () => {
  let child;
  let baseUrl;

  before(async () => {
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;

    child = spawn(process.execPath, [NEXT_BIN, 'start', '-H', '127.0.0.1', '-p', String(port)], {
      cwd: ROOT,
      env: {
        ...process.env,
        NODE_ENV: 'production',
        NEXT_PUBLIC_SITE_URL: SITE_URL,
        // Explicitly clear mail keys to verify production fail-safe (503) behavior
        RESEND_API_KEY: '',
        WEB3FORMS_ACCESS_KEY: '',
        CONTACT_RATE_LIMIT_MAX: '5',
      },
      stdio: 'ignore',
    });

    await waitForServer(`${baseUrl}/contact`);
  });

  after(() => {
    if (child && !child.killed) {
      child.kill();
    }
  });

  async function postJson(payload, extraHeaders = {}) {
    const res = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...extraHeaders },
      body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });
    const json = await res.json();
    return { status: res.status, headers: res.headers, json };
  }

  async function postForm(fields, extraHeaders = {}) {
    const body = new URLSearchParams(fields).toString();
    return fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...extraHeaders,
      },
      body,
    });
  }

  it('renders /contact SSR with canonical, og:url, og:image, and POST form action (no GET leak)', async () => {
    const res = await fetch(`${baseUrl}/contact`);
    assert.equal(res.status, 200);
    const html = await res.text();

    assert.equal(
      html.match(/<link rel="canonical" href="([^"]+)"/)?.[1],
      `${SITE_URL}/contact`
    );
    assert.equal(
      html.match(/<meta property="og:url" content="([^"]+)"/)?.[1],
      `${SITE_URL}/contact`
    );
    const ogImage = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
    assert.equal(
      ogImage,
      `${SITE_URL}/images/og-cover-v2.jpg`,
      '/contact og:image should point to /images/og-cover-v2.jpg'
    );

    const imgRes = await fetch(`${baseUrl}/images/og-cover-v2.jpg`);
    assert.equal(imgRes.status, 200);
    const cacheControl = imgRes.headers.get('cache-control') ?? '';
    assert.match(cacheControl, /max-age=3600/);
    assert.doesNotMatch(cacheControl, /immutable/i);
    const formTag = html.match(/<form\b[^>]*>/i)?.[0] ?? '';
    assert.ok(formTag.length > 0, 'Missing <form> element on /contact SSR HTML');
    assert.match(
      formTag,
      /\bmethod="post"/i,
      '/contact <form> must specify method="post" in SSR HTML'
    );
    assert.match(
      formTag,
      /\baction="\/api\/contact"/i,
      '/contact <form> must specify action="/api/contact" in SSR HTML'
    );
    assert.match(
      formTag,
      /\benctype="multipart\/form-data"/i,
      '/contact <form> must specify enctype="multipart/form-data" so Vietnamese UTF-8 submissions stay compact without JS'
    );
    assert.doesNotMatch(
      formTag,
      /\bnovalidate\b/i,
      '/contact <form> should keep native HTML5 validation enabled before JS hydration'
    );
    assert.doesNotMatch(
      html,
      /Copy Email/i,
      '/contact SSR HTML should not render JS-only Copy Email buttons before hydration'
    );
  });

  it('requires a matching server-issued contact_flash cookie for SSR success banners while keeping error banners', async () => {
    // Direct GET ?status=sent without cookie MUST NOT render a fake success banner
    const spoofedHtml = await (await fetch(`${baseUrl}/contact?status=sent`)).text();
    assert.doesNotMatch(spoofedHtml, /role="status"/);
    assert.doesNotMatch(spoofedHtml, /Message sent!/);

    // Wrong cookie value or mismatched cookie/query MUST NOT render success
    const wrongCookieHtml = await (
      await fetch(`${baseUrl}/contact?status=sent`, {
        headers: { cookie: 'contact_flash=invalid' },
      })
    ).text();
    assert.doesNotMatch(wrongCookieHtml, /role="status"/);

    const mismatchedCookieHtml = await (
      await fetch(`${baseUrl}/contact?status=sent`, {
        headers: { cookie: 'contact_flash=demo' },
      })
    ).text();
    assert.doesNotMatch(mismatchedCookieHtml, /role="status"/);

    const emptyCookieHtml = await (
      await fetch(`${baseUrl}/contact?status=sent`, {
        headers: { cookie: 'contact_flash=' },
      })
    ).text();
    assert.doesNotMatch(emptyCookieHtml, /role="status"/);

    // Matching server-issued flash cookie renders the SSR success banner
    const verifiedSentHtml = await (
      await fetch(`${baseUrl}/contact?status=sent`, {
        headers: { cookie: 'contact_flash=sent' },
      })
    ).text();
    assert.match(verifiedSentHtml, /role="status"/);
    assert.match(verifiedSentHtml, /Message sent!/);

    const errHtml = await (
      await fetch(`${baseUrl}/contact?status=error&code=MAIL_NOT_CONFIGURED`)
    ).text();
    assert.match(errHtml, /id="contact-result"/);
    assert.match(errHtml, /role="alert"/);
    assert.match(errHtml, /mailto:thuannd\.dev@gmail\.com/);

    // Production must never expose local dev preview copy via ?status=demo even with a cookie
    const demoHtml = await (
      await fetch(`${baseUrl}/contact?status=demo`, {
        headers: { cookie: 'contact_flash=demo' },
      })
    ).text();
    assert.doesNotMatch(demoHtml, /Local dev preview/i);
    assert.doesNotMatch(demoHtml, /role="status"/);
  });

  it('rejects GET /api/contact with 405 Method Not Allowed', async () => {
    const res = await fetch(`${baseUrl}/api/contact?name=Leak&email=leak@test.com`);
    assert.equal(res.status, 405);
  });

  it('rejects submissions with missing or short name (400 + fieldErrors.name)', async () => {
    const { status, json } = await postJson({
      name: 'A',
      email: 'recruiter@company.com',
      message: 'Hello, we would like to schedule an interview.',
    });
    assert.equal(status, 400);
    assert.equal(json.ok, false);
    assert.equal(json.code, 'VALIDATION');
    assert.ok(json.fieldErrors?.name, 'Expected fieldErrors.name');
  });

  it('rejects submissions with an invalid email address (400 + fieldErrors.email)', async () => {
    const { status, json } = await postJson({
      name: 'Hiring Manager',
      email: 'not-an-email',
      message: 'Hello, we would like to schedule an interview.',
    });
    assert.equal(status, 400);
    assert.equal(json.ok, false);
    assert.equal(json.code, 'VALIDATION');
    assert.ok(json.fieldErrors?.email, 'Expected fieldErrors.email');
  });

  it('rejects submissions with a message shorter than 10 characters (400 + fieldErrors.message)', async () => {
    const { status, json } = await postJson({
      name: 'Hiring Manager',
      email: 'recruiter@company.com',
      message: 'Hi there',
    });
    assert.equal(status, 400);
    assert.equal(json.ok, false);
    assert.equal(json.code, 'VALIDATION');
    assert.ok(json.fieldErrors?.message, 'Expected fieldErrors.message');
  });

  it('rejects malformed JSON request payloads (400 INVALID_JSON)', async () => {
    const { status, json } = await postJson('{invalid-json');
    assert.equal(status, 400);
    assert.equal(json.ok, false);
    assert.equal(json.code, 'INVALID_JSON');
  });

  it('rejects unsupported Content-Type (415 INVALID_CONTENT_TYPE)', async () => {
    const res = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: 'hello world',
    });
    const json = await res.json();
    assert.equal(res.status, 415);
    assert.equal(json.ok, false);
    assert.equal(json.code, 'INVALID_CONTENT_TYPE');
  });

  it('rejects oversized payloads above 16 KB (413 PAYLOAD_TOO_LARGE)', async () => {
    const { status, json } = await postJson({
      name: 'Oversized Sender',
      email: 'recruiter@company.com',
      message: 'x'.repeat(20_000),
    });
    assert.equal(status, 413);
    assert.equal(json.ok, false);
    assert.equal(json.code, 'PAYLOAD_TOO_LARGE');
  });

  it('silently accepts honeypot bot submissions without attempting email delivery (200)', async () => {
    const { status, json } = await postJson({
      name: 'Spam Bot',
      email: 'bot@spam.example',
      message: 'Buy discounted links right now for your website!',
      website: 'https://spam.example',
    });
    assert.equal(status, 200);
    assert.equal(json.ok, true);
  });

  it('returns 503 MAIL_NOT_CONFIGURED in production when no mail provider key is set', async () => {
    const { status, json } = await postJson(
      {
        name: 'Tech Recruiter',
        email: 'recruiter@company.com',
        message: 'We reviewed your Hybrid GraphRAG case study and want to chat.',
      },
      { 'x-forwarded-for': '203.0.113.10' }
    );
    assert.equal(status, 503);
    assert.equal(json.ok, false);
    assert.equal(json.code, 'MAIL_NOT_CONFIGURED');
  });

  it('handles no-JS form POST via 303 redirect with zero PII in Location URL', async () => {
    const secretEmail = 'private-recruiter@example.org';
    const secretMsg = 'Confidential interview invitation for Senior .NET team.';

    const validRes = await postForm(
      {
        name: 'Secret Recruiter',
        email: secretEmail,
        message: secretMsg,
        website: '',
      },
      { 'x-forwarded-for': '203.0.113.11' }
    );
    assert.equal(validRes.status, 303);
    const validLoc = validRes.headers.get('location') ?? '';
    assert.equal(validLoc, '/contact?status=error&code=MAIL_NOT_CONFIGURED#contact-result');
    assert.ok(!validLoc.includes(secretEmail), 'Redirect Location leaked email');
    assert.ok(!validLoc.includes('Secret'), 'Redirect Location leaked name');
    assert.ok(!validLoc.includes('Confidential'), 'Redirect Location leaked message');

    const invalidRes = await postForm(
      {
        name: 'A',
        email: 'bad',
        message: 'short',
        website: '',
      },
      { 'x-forwarded-for': '203.0.113.12' }
    );
    assert.equal(invalidRes.status, 303);
    assert.equal(
      invalidRes.headers.get('location'),
      '/contact?status=error&code=VALIDATION#contact-result'
    );

    const botRes = await postForm({
      name: 'Bot Name',
      email: 'bot@example.org',
      message: 'This is a spam message with enough characters.',
      website: 'https://spam.example',
    });
    assert.equal(botRes.status, 303);
    assert.equal(botRes.headers.get('location'), '/contact?status=sent#contact-result');
  });

  it('handles Vietnamese UTF-8 payloads cleanly and enforces 16 KB byte limit before parsing', async () => {
    const validUtf8 = await postJson(
      {
        name: 'Nguyễn Dương Thuận',
        email: 'hiring@company.vn',
        message: 'Chào Thuận, đội ngũ kỹ thuật muốn trao đổi về vị trí Kỹ sư .NET & AI.',
      },
      { 'x-forwarded-for': '203.0.113.21' }
    );
    assert.equal(validUtf8.status, 503);
    assert.equal(validUtf8.json.code, 'MAIL_NOT_CONFIGURED');

    // URL-encoded Vietnamese diacritics expand to ~9 bytes per char; verify 16 KB raw limit returns 303 PAYLOAD_TOO_LARGE
    const hugeUtf8Form = await postForm(
      {
        name: 'Nguyễn Văn A',
        email: 'utf8@company.vn',
        message: 'Tiếng Việt có dấu '.repeat(350),
        website: '',
      },
      { 'x-forwarded-for': '203.0.113.22' }
    );
    assert.equal(hugeUtf8Form.status, 303);
    assert.equal(
      hugeUtf8Form.headers.get('location'),
      '/contact?status=error&code=PAYLOAD_TOO_LARGE#contact-result'
    );

    // Multipart form-data keeps 2,000 Vietnamese 'ậ' characters (~6.4 KB) well under 16 KB
    const multipartValid = new FormData();
    multipartValid.set('name', 'Nguyễn Văn A');
    multipartValid.set('email', 'utf8@company.vn');
    multipartValid.set('message', 'ậ'.repeat(2000));
    multipartValid.set('website', '');
    const mpValidRes = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'x-forwarded-for': '203.0.113.23' },
      body: multipartValid,
    });
    assert.equal(mpValidRes.status, 303);
    assert.equal(
      mpValidRes.headers.get('location'),
      '/contact?status=error&code=MAIL_NOT_CONFIGURED#contact-result'
    );

    // Multipart payload truly exceeding 16 KB is rejected with 303 PAYLOAD_TOO_LARGE and accurate 16 KB banner copy
    const multipartHuge = new FormData();
    multipartHuge.set('name', 'Nguyễn Văn A');
    multipartHuge.set('email', 'utf8@company.vn');
    multipartHuge.set('message', 'ậ'.repeat(6000));
    multipartHuge.set('website', '');
    const mpHugeRes = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'x-forwarded-for': '203.0.113.24' },
      body: multipartHuge,
    });
    assert.equal(mpHugeRes.status, 303);
    assert.equal(
      mpHugeRes.headers.get('location'),
      '/contact?status=error&code=PAYLOAD_TOO_LARGE#contact-result'
    );
    const payloadTooLargeHtml = await (
      await fetch(`${baseUrl}/contact?status=error&code=PAYLOAD_TOO_LARGE`)
    ).text();
    assert.match(payloadTooLargeHtml, /16 KB size limit/i);
  });

  it('enforces per-IP sliding-window rate limit (429 RATE_LIMITED + Retry-After)', async () => {
    const testIp = '198.51.100.77';
    for (let i = 0; i < 5; i += 1) {
      const { status } = await postJson(
        {
          name: 'Rate Limit Tester',
          email: 'tester@company.com',
          message: `Checking request number ${i + 1} for rate limiting.`,
        },
        { 'x-forwarded-for': testIp }
      );
      assert.equal(status, 503, `Expected first 5 valid requests to reach mail guard (got ${status})`);
    }

    const blocked = await postJson(
      {
        name: 'Rate Limit Tester',
        email: 'tester@company.com',
        message: 'Sixth request within 10 minutes should be rate limited.',
      },
      { 'x-forwarded-for': testIp }
    );
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.ok, false);
    assert.equal(blocked.json.code, 'RATE_LIMITED');
    assert.ok(Number(blocked.headers.get('retry-after')) > 0, 'Expected positive Retry-After header');
  });
});

describe('POST /api/contact with mocked mail provider: contact_flash cookie, HTTPS Secure & honeypot isolation', () => {
  let child;
  let baseUrl;
  let logFile;

  function readProviderCalls() {
    if (!fs.existsSync(logFile)) return [];
    const raw = fs.readFileSync(logFile, 'utf8').trim();
    if (!raw) return [];
    return raw.split('\n').map((line) => JSON.parse(line));
  }

  before(async () => {
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    logFile = path.join(
      os.tmpdir(),
      `portfolio-contact-mock-${process.pid}-${Date.now()}.jsonl`
    );

    const preloadUrl = pathToFileURL(MOCK_FETCH_PRELOAD).href;
    child = spawn(
      process.execPath,
      ['--import', preloadUrl, NEXT_BIN, 'start', '-H', '127.0.0.1', '-p', String(port)],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          NODE_ENV: 'production',
          NEXT_PUBLIC_SITE_URL: SITE_URL,
          RESEND_API_KEY: 're_mock_integration_key',
          WEB3FORMS_ACCESS_KEY: '',
          CONTACT_RATE_LIMIT_MAX: '20',
          CONTACT_MOCK_LOG_FILE: logFile,
          NODE_OPTIONS: `--import=${preloadUrl}`,
        },
        stdio: 'ignore',
      }
    );

    await waitForServer(`${baseUrl}/contact`);
  });

  after(() => {
    if (child && !child.killed) {
      child.kill();
    }
    if (logFile && fs.existsSync(logFile)) {
      fs.unlinkSync(logFile);
    }
  });

  it('issues contact_flash=sent on valid non-honeypot form POST (HTTP local omits Secure; HTTPS sets Secure) and follows redirect to SSR banner', async () => {
    const beforeCount = readProviderCalls().length;

    const form = new FormData();
    form.set('name', 'Hiring Manager');
    form.set('email', 'hiring@company.com');
    form.set('message', 'We reviewed your Hybrid GraphRAG case study and would like to interview you.');
    form.set('website', '');

    const res = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'x-forwarded-for': '203.0.113.51' },
      body: form,
    });

    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/contact?status=sent#contact-result');

    const callsAfterHttp = readProviderCalls();
    assert.equal(
      callsAfterHttp.length,
      beforeCount + 1,
      'Non-honeypot form POST must invoke Resend provider exactly once'
    );
    assert.equal(callsAfterHttp.at(-1)?.url, 'https://api.resend.com/emails');

    const setCookie = res.headers.get('set-cookie') ?? '';
    assert.match(setCookie, /\bcontact_flash=sent\b/);
    assert.match(setCookie, /\bPath=\/contact\b/i);
    assert.match(setCookie, /\bMax-Age=60\b/i);
    assert.match(setCookie, /\bHttpOnly\b/i);
    assert.match(setCookie, /\bSameSite=Lax\b/i);
    assert.doesNotMatch(
      setCookie,
      /;\s*Secure\b/i,
      'Plain HTTP local request must not add Secure attribute to contact_flash cookie'
    );

    // Following the redirect WITH the server-issued cookie renders "Message sent!"
    const cookiePair = setCookie.split(';')[0];
    const verifiedHtml = await (
      await fetch(`${baseUrl}/contact?status=sent`, {
        headers: { cookie: cookiePair },
      })
    ).text();
    assert.match(verifiedHtml, /role="status"/);
    assert.match(verifiedHtml, /Message sent!/);

    // Same redirect URL WITHOUT cookie must not render "Message sent!"
    const unverifiedHtml = await (await fetch(`${baseUrl}/contact?status=sent`)).text();
    assert.doesNotMatch(unverifiedHtml, /role="status"/);

    // HTTPS proxy header adds ; Secure
    const httpsForm = new FormData();
    httpsForm.set('name', 'Hiring Manager HTTPS');
    httpsForm.set('email', 'https-hiring@company.com');
    httpsForm.set('message', 'Testing HTTPS Secure cookie attribute on forwarded proxy request.');
    httpsForm.set('website', '');

    const httpsRes = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'x-forwarded-for': '203.0.113.52',
        'x-forwarded-proto': 'https',
      },
      body: httpsForm,
    });
    assert.equal(httpsRes.status, 303);
    const httpsSetCookie = httpsRes.headers.get('set-cookie') ?? '';
    assert.match(httpsSetCookie, /\bcontact_flash=sent\b/);
    assert.match(httpsSetCookie, /;\s*Secure\b/i);
    assert.equal(readProviderCalls().length, beforeCount + 2);
  });

  it('does not set contact_flash cookie on successful JSON POST and still invokes provider once', async () => {
    const beforeCount = readProviderCalls().length;
    const res = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '203.0.113.53',
      },
      body: JSON.stringify({
        name: 'JSON Recruiter',
        email: 'json-recruiter@company.com',
        message: 'Testing JSON POST success without issuing any flash cookie.',
      }),
    });

    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    assert.equal(json.mode, 'live');
    assert.equal(readProviderCalls().length, beforeCount + 1);
    assert.doesNotMatch(res.headers.get('set-cookie') ?? '', /contact_flash/i);
  });

  it('silently accepts honeypot form POST without invoking the mail provider', async () => {
    const beforeCount = readProviderCalls().length;
    const botForm = new FormData();
    botForm.set('name', 'Spam Bot');
    botForm.set('email', 'bot@spam.example');
    botForm.set('message', 'Automated spam message filling the hidden honeypot field.');
    botForm.set('website', 'https://spam.example');

    const res = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'x-forwarded-for': '203.0.113.54' },
      body: botForm,
    });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/contact?status=sent#contact-result');
    assert.equal(
      readProviderCalls().length,
      beforeCount,
      'Honeypot POST must NEVER invoke Resend or Web3Forms'
    );
  });
});
