import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildResendIdempotencyKey,
  dispatchContactProvider,
} from '../src/lib/contact-providers.ts';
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
