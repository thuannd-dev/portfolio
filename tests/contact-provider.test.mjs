import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildResendIdempotencyKey,
  dispatchContactProvider,
} from '../src/lib/contact-providers.ts';
import {
  buildContactFlashSetCookie,
  isHttpsRequest,
  resolveVerifiedContactStatus,
} from '../src/lib/contact-flash.ts';
import { getContactValidationBanner } from '../src/lib/contact.ts';
import { formatCalendarDate } from '../src/lib/date.ts';

function makeAbortError(name = 'TimeoutError') {
  const err = new Error('The operation timed out.');
  err.name = name;
  return err;
}

const SAMPLE_PAYLOAD = {
  name: 'Recruiting Team',
  email: 'recruiter@company.com',
  message: 'We reviewed your portfolio and would like to schedule a technical interview.',
};

describe('Contact provider timeout/error classification, banner derivation & UTC date helper', () => {
  it('classifies Resend pre-header abort, body-read abort, malformed/missing-id JSON, and 200 success accurately', async () => {
    const baseConfig = {
      resendKey: 're_test_key',
      toEmail: 'owner@example.com',
      fromEmail: 'Portfolio <contact@thuannd.cv>',
      fallbackEmail: 'owner@example.com',
      timeoutMs: 10_000,
      nowMs: 1_766_800_000_000,
    };

    // 1. Abort before headers -> 504 PROVIDER_TIMEOUT
    const preHeaderAbort = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async () => {
        throw makeAbortError('TimeoutError');
      },
    });
    assert.equal(preHeaderAbort.ok, false);
    assert.equal(preHeaderAbort.status, 504);
    assert.equal(preHeaderAbort.code, 'PROVIDER_TIMEOUT');

    // 2. HTTP 200 headers arrived, then response.json() aborts -> MUST stay 504 PROVIDER_TIMEOUT (never 502)
    const bodyReadAbort = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => {
            throw makeAbortError('AbortError');
          },
        }),
    });
    assert.equal(bodyReadAbort.ok, false);
    assert.equal(bodyReadAbort.status, 504);
    assert.equal(bodyReadAbort.code, 'PROVIDER_TIMEOUT');

    // 3. Invalid JSON -> 502 PROVIDER_ERROR
    const invalidJson = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => {
            throw new SyntaxError('Unexpected token < in JSON');
          },
        }),
    });
    assert.equal(invalidJson.ok, false);
    assert.equal(invalidJson.status, 502);
    assert.equal(invalidJson.code, 'PROVIDER_ERROR');

    // 4. HTTP 200 missing confirmation id -> 502 PROVIDER_ERROR
    const missingId = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ name: 'validation_error' }),
        }),
    });
    assert.equal(missingId.ok, false);
    assert.equal(missingId.status, 502);
    assert.equal(missingId.code, 'PROVIDER_ERROR');

    // 5. Valid 200 with id -> ok: true and stable Idempotency-Key header
    let sentHeaders;
    const okRes = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async (_url, init) => {
        sentHeaders = init?.headers;
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'email_12345' }),
        };
      },
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.provider, 'resend');
    const expectedKey = buildResendIdempotencyKey(
      SAMPLE_PAYLOAD.name,
      SAMPLE_PAYLOAD.email,
      SAMPLE_PAYLOAD.message,
      baseConfig.nowMs
    );
    assert.equal(sentHeaders['Idempotency-Key'], expectedKey);
  });

  it('classifies Web3Forms pre-header abort, body-read abort, malformed/unconfirmed JSON, and 200 success accurately', async () => {
    const baseConfig = {
      web3FormsKey: 'w3f_test_key',
      toEmail: 'owner@example.com',
      fromEmail: 'Portfolio <contact@thuannd.cv>',
      fallbackEmail: 'owner@example.com',
      timeoutMs: 10_000,
    };

    const preHeaderAbort = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async () => {
        throw makeAbortError('AbortError');
      },
    });
    assert.equal(preHeaderAbort.ok, false);
    assert.equal(preHeaderAbort.status, 504);
    assert.equal(preHeaderAbort.code, 'PROVIDER_TIMEOUT');

    const bodyReadAbort = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => {
            throw makeAbortError('TimeoutError');
          },
        }),
    });
    assert.equal(bodyReadAbort.ok, false);
    assert.equal(bodyReadAbort.status, 504);
    assert.equal(bodyReadAbort.code, 'PROVIDER_TIMEOUT');

    const malformed = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => {
            throw new SyntaxError('Bad JSON');
          },
        }),
    });
    assert.equal(malformed.ok, false);
    assert.equal(malformed.status, 502);
    assert.equal(malformed.code, 'PROVIDER_ERROR');

    const unconfirmed = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ success: false }),
        }),
    });
    assert.equal(unconfirmed.ok, false);
    assert.equal(unconfirmed.status, 502);
    assert.equal(unconfirmed.code, 'PROVIDER_ERROR');

    const okRes = await dispatchContactProvider(SAMPLE_PAYLOAD, {
      ...baseConfig,
      fetchImpl: async () =>
        ({
          ok: true,
          status: 200,
          json: async () => ({ success: true }),
        }),
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.provider, 'web3forms');
  });

  it('derives contact validation banner from remaining invalid fields in deterministic order', () => {
    assert.equal(
      getContactValidationBanner({
        name: 'Please enter your name.',
        email: 'Please enter a valid email address.',
        message: 'Please enter a short message.',
      }),
      'Please enter your name. (3 fields to fix)'
    );
    assert.equal(
      getContactValidationBanner({
        email: 'Please enter a valid email address.',
        message: 'Please enter a short message.',
      }),
      'Please enter a valid email address. (2 fields to fix)'
    );
    assert.equal(
      getContactValidationBanner({
        message: 'Please enter a short message.',
      }),
      'Please enter a short message.'
    );
    assert.equal(getContactValidationBanner({}), '');
  });

  it('formats ISO calendar dates identically in UTC without timezone drift', () => {
    assert.equal(formatCalendarDate('2026-10-15', 'short'), 'Oct 15, 2026');
    assert.equal(formatCalendarDate('2026-10-15', 'long'), 'October 15, 2026');
    assert.equal(formatCalendarDate('2026-09-10', 'short'), 'Sep 10, 2026');
    assert.equal(formatCalendarDate('2026-07-18', 'short'), 'Jul 18, 2026');
  });
});

describe('Provider receipts and delivery boundaries', () => {
  const config = {
    toEmail: 'owner@example.com',
    fromEmail: 'sender@example.com',
    fallbackEmail: 'owner@example.com',
    web3FormsKey: 'mock-alternative',
  };

  for (const provider of ['resend', 'web3forms']) {
    const resend = provider === 'resend';
    const valid = resend ? { id: ' opaque id ' } : { success: true };
    const invalid = resend
      ? ['', '   ', null, 42, true, {}, [], ['id']].map((id) => ({ id }))
      : [false, 'true', null, 1, [], {}].map((success) => ({ success }));

    async function sendOnce(reply) {
      const urls = [];
      const result = await dispatchContactProvider(SAMPLE_PAYLOAD, {
        ...config,
        resendKey: resend ? 'mock-primary' : undefined,
        fetchImpl: async (url) => {
          urls.push(url);
          return reply();
        },
      });
      assert.deepEqual(urls, [
        resend ? 'https://api.resend.com/emails' : 'https://api.web3forms.com/submit',
      ]);
      assert.equal(result.provider, provider);
      return result;
    }

    for (const value of [null, {}, { ok: true }, [valid], 'ok', ...invalid]) {
      it(provider + ' rejects HTTP 200 with ' + JSON.stringify(value), async () => {
        const result = await sendOnce(() => Response.json(value));
        assert.equal(result.status, 502);
        assert.equal(result.code, 'PROVIDER_ERROR');
      });
    }

    it(provider + ' requires both a successful HTTP status and a valid receipt', async () => {
      assert.equal((await sendOnce(() => Response.json(valid, { status: 201 }))).ok, true);
      assert.equal((await sendOnce(() => Response.json(valid, { status: 429 }))).status, 502);
      assert.equal((await sendOnce(() => new Response('{'))).status, 502);
      assert.equal(
        (
          await sendOnce(() => {
            throw new TypeError('offline');
          })
        ).logDetail.reason,
        'transport_failure'
      );
    });

    it(provider + ' never retries or falls back after an ambiguous timeout', async () => {
      const early = await sendOnce(() => {
        throw makeAbortError();
      });
      const late = await sendOnce(() => ({
        ok: true,
        json: async () => {
          throw makeAbortError('AbortError');
        },
      }));
      for (const result of [early, late]) {
        assert.equal(result.status, 504);
        assert.equal(result.code, 'PROVIDER_TIMEOUT');
      }
    });
  }

  it('does not pass provider objects or personal data into log details', async () => {
    for (const name of [SAMPLE_PAYLOAD, SAMPLE_PAYLOAD.message, SAMPLE_PAYLOAD.email]) {
      const result = await dispatchContactProvider(SAMPLE_PAYLOAD, {
        ...config,
        resendKey: 'mock-primary',
        fetchImpl: async () => Response.json({ name, body: SAMPLE_PAYLOAD }, { status: 400 }),
      });
      assert.equal(result.logDetail.errorName, 'missing_id');
    }
  });

  it('sends the same Resend key within a fixed 120 second bucket and rotates at the boundary', async () => {
    const keys = [];
    for (const nowMs of [0, 119999, 120000]) {
      await dispatchContactProvider(SAMPLE_PAYLOAD, {
        ...config,
        resendKey: 'mock-primary',
        nowMs,
        fetchImpl: async (_url, init) => {
          keys.push(new Headers(init.headers).get('Idempotency-Key'));
          return Response.json({ id: 'confirmed' });
        },
      });
    }
    assert.equal(keys.length, 3);
    assert.ok(keys[0]);
    assert.equal(keys[0], keys[1]);
    assert.notEqual(keys[1], keys[2]);
  });

  it('derives HTTPS detection, contact_flash Set-Cookie flags, and verified flash status accurately', () => {
    assert.equal(isHttpsRequest(new Request('http://127.0.0.1:3005/api/contact')), false);
    assert.equal(isHttpsRequest(new Request('https://thuannd.cv/api/contact')), true);
    assert.equal(
      isHttpsRequest(
        new Request('http://127.0.0.1:3005/api/contact', {
          headers: { 'x-forwarded-proto': 'https, http' },
        })
      ),
      true
    );
    assert.equal(
      isHttpsRequest(
        new Request('https://thuannd.cv/api/contact', {
          headers: { 'x-forwarded-proto': 'http' },
        })
      ),
      false
    );

    function parseSetCookie(header) {
      const [pair, ...rawAttrs] = header.split(';').map((part) => part.trim());
      const eqIdx = pair.indexOf('=');
      const attrs = new Map();
      for (const attr of rawAttrs) {
        const idx = attr.indexOf('=');
        if (idx === -1) {
          attrs.set(attr.toLowerCase(), true);
        } else {
          attrs.set(attr.slice(0, idx).toLowerCase(), attr.slice(idx + 1));
        }
      }
      return {
        name: pair.slice(0, eqIdx),
        value: pair.slice(eqIdx + 1),
        attrs,
      };
    }

    const httpCookie = parseSetCookie(buildContactFlashSetCookie('sent', false));
    assert.equal(httpCookie.name, 'contact_flash');
    assert.equal(httpCookie.value, 'sent');
    assert.equal(httpCookie.attrs.get('path'), '/contact');
    assert.equal(httpCookie.attrs.get('max-age'), '60');
    assert.equal(httpCookie.attrs.get('httponly'), true);
    assert.equal(httpCookie.attrs.get('samesite'), 'Lax');
    assert.equal(httpCookie.attrs.has('secure'), false);

    const httpsCookie = parseSetCookie(buildContactFlashSetCookie('sent', true));
    assert.equal(httpsCookie.name, 'contact_flash');
    assert.equal(httpsCookie.value, 'sent');
    assert.equal(httpsCookie.attrs.get('path'), '/contact');
    assert.equal(httpsCookie.attrs.get('max-age'), '60');
    assert.equal(httpsCookie.attrs.get('httponly'), true);
    assert.equal(httpsCookie.attrs.get('samesite'), 'Lax');
    assert.equal(httpsCookie.attrs.get('secure'), true);

    assert.equal(resolveVerifiedContactStatus('sent', undefined, true), undefined);
    assert.equal(resolveVerifiedContactStatus('sent', 'invalid', true), undefined);
    assert.equal(resolveVerifiedContactStatus('sent', 'demo', true), undefined);
    assert.equal(resolveVerifiedContactStatus('sent', 'sent', true), 'sent');
    assert.equal(resolveVerifiedContactStatus('demo', 'demo', true), undefined);
    assert.equal(resolveVerifiedContactStatus('demo', 'demo', false), 'demo');
    assert.equal(resolveVerifiedContactStatus('error', undefined, true), 'error');
  });
});
