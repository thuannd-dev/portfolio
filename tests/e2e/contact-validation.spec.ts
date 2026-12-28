import { expect, test, type Page } from '@playwright/test';

const draft = {
  name: 'Nguyễn An',
  email: 'qa@example.com',
  message: 'Xin chào, tôi muốn trao đổi.',
};
async function fillDraft(page: Page) {
  for (const [field, text] of Object.entries(draft))
    await page.locator('#contact-' + field).fill(text);
}
const validation = {
  ok: false,
  code: 'VALIDATION',
  error: 'Review these fields.',
  fieldErrors: { email: 'Use another address.', message: 'Include a subject.' },
};
const responses = {
  400: validation,
  503: {
    ok: false,
    code: 'MAIL_NOT_CONFIGURED',
    error: 'Tạm thời không thể gửi. Vui lòng thử lại.',
  },
  200: { ok: true, message: 'Message sent!' },
};

test.use({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });
for (const theme of ['dark', 'light']) {
  test.describe(theme, () => {
    test.beforeEach(async ({ page }) => {
      await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
      await page.goto('/contact?ref=qa&status=sent#contact-result');
      await expect(page).toHaveURL(/\/contact\?ref=qa$/);
      await expect(page.locator('html')).toHaveClass(new RegExp('\\b' + theme + '\\b'));
    });

    test('Validation follows the trimmed draft without sending or repeating alerts', async ({
      page,
    }) => {
      let requests = 0;
      await page.route('**/api/contact', (r) => {
        requests++;
        return r.abort();
      });
      const submit = page.locator('form [type=submit]');
      const errors = page.locator('form [aria-invalid=true]');
      const alert = page.locator('#contact-result [role=alert]');
      const name = page.locator('#contact-name'),
        email = page.locator('#contact-email'),
        message = page.locator('#contact-message');
      await name.fill('A');
      await expect(errors).toHaveCount(0);
      await expect(page.locator('#contact-result')).toBeEmpty();
      await name.clear();
      await submit.click();
      await expect(name).toBeFocused();
      await expect(alert).toContainText('3 fields to fix');
      await alert.evaluate((el) =>
        new MutationObserver(() => el.setAttribute('data-changed', 'yes')).observe(el, {
          characterData: true,
          subtree: true,
          childList: true,
        })
      );
      await name.fill('A');
      await email.fill('a');
      await message.fill('a');
      await expect(errors).toHaveCount(3);
      await expect(alert).toContainText('3 fields to fix');
      await expect(alert).not.toHaveAttribute('data-changed', 'yes');
      await submit.click();
      await expect(name).toBeFocused();
      await name.fill('  A ');
      await expect(errors).toHaveCount(3);
      await name.fill(draft.name);
      await expect(errors).toHaveCount(2);
      await expect(alert).toContainText('valid email address. (2 fields to fix)');
      await email.fill(draft.email);
      await expect(errors).toHaveCount(1);
      await expect(alert).toContainText('short message');
      await expect(alert).not.toContainText('fields to fix');
      await message.fill(' '.repeat(15));
      await expect(message).toHaveAttribute('aria-describedby', 'contact-message-error');
      await message.fill(draft.message);
      await expect(errors).toHaveCount(0);
      await expect(alert).toHaveCount(0);
      await email.fill('bad');
      await expect(email).toHaveAttribute('aria-describedby', 'contact-email-error');
      await expect(alert).toContainText('valid email address');
      await expect(name).toHaveAttribute('maxlength', '120');
      await expect(email).toHaveAttribute('maxlength', '160');
      await expect(message).toHaveAttribute('maxlength', '4000');
      expect(requests).toBe(0);
    });

    test('Leaving for the header then blurring to BODY prevents late refocus', async ({ page }) => {
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route('**/api/contact', async (route) => {
        await gate;
        await route.fulfill({ status: 400, json: validation });
      });
      await fillDraft(page);
      const request = page.waitForRequest('**/api/contact');
      await page.locator('form [type=submit]').click();
      try {
        await request;
        const toggle = page.locator('header button[aria-label^="Switch"]');
        await toggle.focus();
        await expect(toggle).toBeFocused();
        await toggle.blur();
        await expect(page.locator('body')).toBeFocused();
      } finally {
        release();
      }
      await expect(page.locator('#contact-email-error')).toBeVisible();
      await expect(page.locator('body')).toBeFocused();
    });

    for (const status of [400, 503, 200] as const) {
      for (const destination of ['form', 'outside', 'drawer'] as const) {
        test('Delayed ' + status + ' with focus in ' + destination, async ({ page }) => {
          let release!: () => void;
          const gate = new Promise<void>((resolve) => {
            release = resolve;
          });
          let requests = 0;
          await page.route('**/api/contact', async (route) => {
            requests++;
            await gate;
            await route.fulfill({ status, json: responses[status] });
          });
          await fillDraft(page);
          const form = page.locator('form'),
            result = page.locator('#contact-result');
          const email = page.locator('#contact-email'),
            message = page.locator('#contact-message');
          const outside = page.locator('main a[href^="mailto:"]').first();
          const close = page.getByRole('button', { name: 'Close navigation menu' });
          const request = page.waitForRequest('**/api/contact');
          await form.locator('[type=submit]').click();
          try {
            await request;
            await expect(form).toHaveAttribute('aria-busy', 'true');
            await expect(email).toBeDisabled();
            if (destination === 'outside') {
              await outside.focus();
              await expect(outside).toBeFocused();
            } else if (destination === 'drawer') {
              await page.getByRole('button', { name: 'Open navigation menu' }).click();
              await expect(close).toBeFocused();
            }
          } finally {
            release();
          }
          await expect(form).toHaveAttribute('aria-busy', 'false');
          await expect(email).toBeEnabled();
          await expect(result).toContainText(
            status === 400
              ? validation.fieldErrors.email
              : status === 503
                ? responses[503].error
                : responses[200].message
          );
          const focus =
            destination === 'outside'
              ? outside
              : destination === 'drawer'
                ? close
                : status === 400
                  ? email
                  : result;
          await expect(focus).toBeFocused();
          expect(requests).toBe(1);
          await expect(page).toHaveURL(/\/contact\?ref=qa$/);
          for (const [field, text] of Object.entries(draft))
            await expect(page.locator('#contact-' + field)).toHaveValue(status === 200 ? '' : text);
          if (destination !== 'form') return;
          if (status === 400) {
            await expect(result).toContainText('2 fields to fix');
            await email.fill('a');
            await expect(result).toContainText('valid email address. (2 fields to fix)');
            await expect(page.locator('#contact-message-error')).toHaveText(
              validation.fieldErrors.message
            );
            await email.fill('qa2@example.com');
            await expect(result).toContainText(validation.fieldErrors.message);
            await message.fill(draft.message + '!');
          } else {
            await expect(form.locator('[aria-invalid=true]')).toHaveCount(0);
            await message.fill(status === 200 ? 'a' : draft.message + '!');
          }
          await expect(result).toBeEmpty();
          await expect(form.locator('[aria-invalid=true]')).toHaveCount(0);
          expect(requests).toBe(1);
        });
      }
    }
  });
}

test.describe('Contact draft sessionStorage persistence and failure safety', () => {
  const STORAGE_KEY = 'portfolio_contact_draft_v1';

  // Exercise the restore handler deterministically even on browsers that evict
  // the page instead of using the back/forward cache.
  async function restoreFromCache(page: Page, saved: typeof draft | null) {
    await page.evaluate(
      async ({ key, saved }) => {
        if (saved) sessionStorage.setItem(key, JSON.stringify(saved));
        else sessionStorage.removeItem(key);
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        // Let React commit before checking that an unchanged receipt is still visible.
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
      },
      { key: STORAGE_KEY, saved }
    );
  }

  for (const status of [200, 400, 503] as const) {
    test(`BFCache: HTTP ${status} feedback belongs only to the original draft`, async ({ page }) => {
      let requests = 0;
      await page.route('**/api/contact', (route) => {
        requests++;
        return route.fulfill({ status, json: responses[status] });
      });
      await page.goto('/contact', { waitUntil: 'networkidle' });
      await fillDraft(page);
      await page.locator('form [type=submit]').click();
      const result = page.locator('#contact-result');
      const feedback = result.locator(status === 200 ? '[role=status]' : '[role=alert]');
      await expect(feedback).toBeVisible();
      const original = await feedback.innerText();

      // An unchanged restore must not dismiss a valid receipt or validation error.
      await restoreFromCache(page, status === 200 ? null : draft);
      await expect(feedback).toHaveText(original, { useInnerText: true });

      // A change to a single field is enough to invalidate the old response.
      const next =
        status === 400
          ? { ...draft, message: 'New unsent message' }
          : { ...draft, email: 'other@example.org' };
      await restoreFromCache(page, next);
      await expect(page.locator('#contact-email')).toHaveValue(next.email);
      await expect(page.locator('#contact-message')).toHaveValue(next.message);
      await expect(result).toBeEmpty();
      await expect(page.locator('form [aria-invalid=true]')).toHaveCount(0);
      await page.locator('#contact-message').fill('B');
      await expect(result).toBeEmpty();
      expect(requests).toBe(1);
    });
  }

  test('BFCache: clearing the draft removes errors without moving focus', async ({ page }) => {
    await page.goto('/contact', { waitUntil: 'networkidle' });
    await fillDraft(page);
    await page.locator('#contact-message').fill('A');
    await page.locator('form [type=submit]').click();
    await expect(page.locator('#contact-message')).toBeFocused();
    await expect(page.locator('#contact-result [role=alert]')).toBeVisible();
    await restoreFromCache(page, null);
    for (const field of Object.keys(draft)) {
      await expect(page.locator('#contact-' + field)).toHaveValue('');
    }
    await expect(page.locator('#contact-result')).toBeEmpty();
    await expect(page.locator('form [aria-invalid=true]')).toHaveCount(0);
    await expect(page.locator('#contact-message')).toBeFocused();
    expect(await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY)).toBeNull();
  });

  test('BFCache: an in-flight response cannot confirm or clear a replacement draft', async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/contact', async (route) => {
      await gate;
      await route.fulfill({ json: responses[200] });
    });
    await page.goto('/contact', { waitUntil: 'networkidle' });
    await fillDraft(page);
    const started = page.waitForRequest('**/api/contact');
    await page.locator('form [type=submit]').click();
    await started;
    const next = { ...draft, name: 'Different name' };
    try {
      await restoreFromCache(page, next);
      await expect(page.locator('#contact-name')).toHaveValue(next.name);
    } finally {
      release();
    }
    await page.unrouteAll({ behavior: 'wait' });
    await expect(page.locator('form')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('#contact-result')).toBeEmpty();
    await expect(page.locator('#contact-name')).toHaveValue(next.name);
    const saved = await page.evaluate((key) => sessionStorage.getItem(key), STORAGE_KEY);
    expect(JSON.parse(saved!)).toEqual(next);
  });

  test('persists draft across navigation Back and reload, never stores honeypot, and handles corrupted storage', async ({
    page,
  }) => {
    await page.goto('/contact', { waitUntil: 'networkidle' });
    await fillDraft(page);

    // Verify stored JSON omits honeypot field
    const storedRaw = await page.evaluate((k) => sessionStorage.getItem(k), STORAGE_KEY);
    expect(storedRaw).not.toBeNull();
    const parsed = JSON.parse(storedRaw!);
    expect(parsed).toEqual(draft);
    expect('website' in parsed).toBe(false);

    // Navigate away and go Back -> draft restored
    await page.goto('/projects', { waitUntil: 'networkidle' });
    await page.goBack({ waitUntil: 'networkidle' });
    for (const [field, text] of Object.entries(draft)) {
      await expect(page.locator('#contact-' + field)).toHaveValue(text);
    }

    // Reload -> draft restored
    await page.reload({ waitUntil: 'networkidle' });
    for (const [field, text] of Object.entries(draft)) {
      await expect(page.locator('#contact-' + field)).toHaveValue(text);
    }

    // Corrupted JSON in sessionStorage recovers cleanly without crashing
    await page.evaluate((k) => sessionStorage.setItem(k, '{not-valid-json'), STORAGE_KEY);
    await page.reload({ waitUntil: 'networkidle' });
    await expect(page.locator('#contact-name')).toHaveValue('');
  });

  test('preserves pre-hydration user input instead of overwriting with stale sessionStorage draft', async ({
    page,
  }) => {
    await page.goto('/contact', { waitUntil: 'networkidle' });
    await page.evaluate(
      ([k, v]) => sessionStorage.setItem(k, v),
      [
        STORAGE_KEY,
        JSON.stringify({
          name: 'Old User',
          email: 'old@example.com',
          message: 'Old draft from a previous visit.',
        }),
      ]
    );

    let releaseChunks!: () => void;
    const chunksGate = new Promise<void>((resolve) => {
      releaseChunks = resolve;
    });
    let heldChunks = 0;
    await page.route('**/_next/static/chunks/**/*.js', async (route) => {
      heldChunks += 1;
      await chunksGate;
      await route.continue();
    });

    const navPromise = page.goto('/contact', { waitUntil: 'domcontentloaded' });
    const messageField = page.locator('#contact-message');
    await expect(messageField).toBeVisible();
    const typedBeforeHydration = 'New message typed before JavaScript finishes loading.';
    await messageField.fill(typedBeforeHydration);

    releaseChunks();
    await navPromise;
    await page.unroute('**/_next/static/chunks/**/*.js');
    // Wait until ContactForm client hydration finishes (Copy Email button appears)
    await expect(page.getByRole('button', { name: /Copy Email/i })).toBeVisible();

    expect(heldChunks).toBeGreaterThan(0);
    await expect(messageField).toHaveValue(typedBeforeHydration);
    await expect(page.locator('#contact-name')).toHaveValue('');
    await expect(page.locator('#contact-email')).toHaveValue('');

    const syncedRaw = await page.evaluate((k) => sessionStorage.getItem(k), STORAGE_KEY);
    expect(syncedRaw).not.toBeNull();
    expect(JSON.parse(syncedRaw!)).toEqual({
      name: '',
      email: '',
      message: typedBeforeHydration,
    });
  });

  test('keeps latest draft across repeated document Back navigations and never resurrects a sent message', async ({
    page,
  }) => {
    const firstMsg = 'A. This was the first message.';
    const updatedMsg = 'B. Latest edits should survive navigation.';

    await test.step('P1: Back x2 keeps latest edited draft B instead of stale history A', async () => {
      await page.goto('/contact', { waitUntil: 'networkidle' });
      await page.locator('#contact-name').fill('Review User');
      await page.locator('#contact-email').fill('qa@example.org');
      await page.locator('#contact-message').fill(firstMsg);

      await page.goto('/projects', { waitUntil: 'networkidle' });
      await page.goto('/contact', { waitUntil: 'networkidle' });
      await expect(page.locator('#contact-message')).toHaveValue(firstMsg);
      await page.locator('#contact-message').fill(updatedMsg);

      await page.goBack({ waitUntil: 'networkidle' });
      await page.goBack({ waitUntil: 'networkidle' });

      await expect(page.locator('#contact-name')).toHaveValue('Review User');
      await expect(page.locator('#contact-email')).toHaveValue('qa@example.org');
      await expect(page.locator('#contact-message')).toHaveValue(updatedMsg);
      const savedAfterBack = await page.evaluate((k) => sessionStorage.getItem(k), STORAGE_KEY);
      expect(savedAfterBack).not.toBeNull();
      expect(JSON.parse(savedAfterBack!)).toEqual({
        name: 'Review User',
        email: 'qa@example.org',
        message: updatedMsg,
      });

      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.locator('#contact-name')).toHaveValue('Review User');
      await expect(page.locator('#contact-email')).toHaveValue('qa@example.org');
      await expect(page.locator('#contact-message')).toHaveValue(updatedMsg);
    });

    await test.step('P2: Back x2 after confirmed ok:true send keeps form and storage empty', async () => {
      await page.evaluate((k) => sessionStorage.removeItem(k), STORAGE_KEY);
      await page.goto('/contact', { waitUntil: 'networkidle' });
      await page.locator('#contact-name').fill('Review User');
      await page.locator('#contact-email').fill('qa@example.org');
      await page.locator('#contact-message').fill(firstMsg);

      await page.goto('/projects', { waitUntil: 'networkidle' });
      await page.goto('/contact', { waitUntil: 'networkidle' });
      await page.locator('#contact-message').fill(updatedMsg);

      await page.route('**/api/contact', (r) =>
        r.fulfill({ status: 200, json: { ok: true, message: 'Message sent!' } })
      );
      await page.mouse.move(0, 0);
      await page.locator('form [type=submit]').click();
      await expect(page.locator('#contact-result [role=status]')).toBeVisible();
      expect(await page.evaluate((k) => sessionStorage.getItem(k), STORAGE_KEY)).toBeNull();

      await page.goBack({ waitUntil: 'networkidle' });
      await page.goBack({ waitUntil: 'networkidle' });

      await expect(page.locator('#contact-name')).toHaveValue('');
      await expect(page.locator('#contact-email')).toHaveValue('');
      await expect(page.locator('#contact-message')).toHaveValue('');
      expect(await page.evaluate((k) => sessionStorage.getItem(k), STORAGE_KEY)).toBeNull();

      await page.reload({ waitUntil: 'networkidle' });
      await expect(page.locator('#contact-name')).toHaveValue('');
      await expect(page.locator('#contact-email')).toHaveValue('');
      await expect(page.locator('#contact-message')).toHaveValue('');
      expect(await page.evaluate((k) => sessionStorage.getItem(k), STORAGE_KEY)).toBeNull();
    });
  });

  test('continues working cleanly when sessionStorage is blocked by browser privacy policy', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.addInitScript(() => {
      Object.defineProperty(window, 'sessionStorage', {
        configurable: true,
        get() {
          throw new DOMException('Blocked by privacy policy', 'SecurityError');
        },
      });
    });

    await page.goto('/contact', { waitUntil: 'networkidle' });
    await fillDraft(page);
    await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    for (const [field, value] of Object.entries(draft)) {
      await expect(page.locator('#contact-' + field)).toHaveValue(value);
    }
    await page.route('**/api/contact', (r) => r.fulfill({ status: 200, json: responses[200] }));
    await page.mouse.move(0, 0);
    await page.locator('form [type=submit]').click();
    await expect(page.locator('#contact-result [role=status]')).toBeVisible();
    await expect(page.locator('#contact-message')).toHaveValue('');
    expect(errors).toEqual([]);
  });

  test('preserves draft on 400, 503, 200 ok:false, malformed JSON, network error, and mid-flight abort; clears on confirmed ok:true', async ({
    page,
  }) => {
    await page.goto('/contact', { waitUntil: 'networkidle' });
    await fillDraft(page);

    const form = page.locator('form');
    const submit = page.locator('form [type=submit]');
    const alert = page.locator('#contact-result [role=alert]');

    const failingScenarios: Array<{
      label: string;
      expectedText: RegExp;
      handler: Parameters<Page['route']>[1];
    }> = [
      {
        label: '400',
        expectedText: /Use another address/,
        handler: (r) => r.fulfill({ status: 400, json: validation }),
      },
      {
        label: '503',
        expectedText: /Tạm thời không thể gửi/,
        handler: (r) => r.fulfill({ status: 503, json: responses[503] }),
      },
      {
        label: '200-ok-false',
        expectedText: /Unconfirmed reply/,
        handler: (r) =>
          r.fulfill({
            status: 200,
            json: { ok: false, code: 'PROVIDER_ERROR', error: 'Unconfirmed reply.' },
          }),
      },
      {
        label: '200-ok-string-false',
        expectedText: /Could not send message right now/,
        handler: (r) => r.fulfill({ status: 200, json: { ok: 'false' } }),
      },
      {
        label: '200-ok-number-one',
        expectedText: /Could not send message right now/,
        handler: (r) => r.fulfill({ status: 200, json: { ok: 1 } }),
      },
      {
        label: '200-array-payload',
        expectedText: /Could not send message right now/,
        handler: (r) => r.fulfill({ status: 200, json: ['ok'] }),
      },
      {
        label: 'malformed-json',
        expectedText: /Could not send message right now/,
        handler: (r) =>
          r.fulfill({ status: 502, contentType: 'text/html', body: '<html>Bad Gateway</html>' }),
      },
      {
        label: 'network-error',
        expectedText: /Network error while sending/,
        handler: (r) => r.abort('timedout'),
      },
    ];

    for (const scenario of failingScenarios) {
      await test.step(`failing scenario: ${scenario.label}`, async () => {
        await page.unroute('**/api/contact');
        await page.route('**/api/contact', scenario.handler);
        // Move pointer off .btn-tactile before clicking so a shorter alert never traps hover on its bottom 2px translate edge
        await page.mouse.move(0, 0);
        const reqDone =
          scenario.label === 'network-error'
            ? page.waitForEvent('requestfailed', (req) => req.url().includes('/api/contact'))
            : page.waitForResponse((res) => res.url().includes('/api/contact'));
        await submit.click();
        await reqDone;
        await expect(form, `${scenario.label} idle`).toHaveAttribute('aria-busy', 'false');
        await expect(page.locator('#contact-result [role=status]'), `${scenario.label} no false status`).toHaveCount(0);
        await expect(alert, `${scenario.label} alert`).toContainText(scenario.expectedText);
        for (const [field, text] of Object.entries(draft)) {
          await expect(page.locator('#contact-' + field), scenario.label).toHaveValue(text);
        }
        const stored = await page.evaluate((k) => sessionStorage.getItem(k), STORAGE_KEY);
        expect(stored, scenario.label).not.toBeNull();
      });
    }

    // Leaving the page mid-flight aborts the request, preserves draft on return, and does NOT auto-resubmit
    let midFlightCount = 0;
    await test.step('mid-flight abort preserves draft on return', async () => {
      let releaseMidFlight!: () => void;
      const midFlightGate = new Promise<void>((resolve) => {
        releaseMidFlight = resolve;
      });
      await page.unroute('**/api/contact');
      await page.route('**/api/contact', async (route) => {
        midFlightCount += 1;
        await midFlightGate;
        await route.abort().catch(() => undefined);
      });
      await page.mouse.move(0, 0);
      const reqPromise = page.waitForRequest('**/api/contact');
      await submit.click();
      await reqPromise;
      await expect(form).toHaveAttribute('aria-busy', 'true');
      await page.goto('/projects', { waitUntil: 'domcontentloaded' });
      releaseMidFlight();
      await page.goto('/contact', { waitUntil: 'networkidle' });
      for (const [field, text] of Object.entries(draft)) {
        await expect(page.locator('#contact-' + field), 'mid-flight return').toHaveValue(text);
      }
      expect(midFlightCount).toBe(1);
    });

    // Confirmed 200 ok:true clears both form state and sessionStorage
    await test.step('confirmed 200 ok:true clears draft and storage', async () => {
      await page.unroute('**/api/contact');
      await page.route('**/api/contact', (r) => r.fulfill({ status: 200, json: responses[200] }));
      await page.mouse.move(0, 0);
      const resPromise = page.waitForResponse((res) => res.url().includes('/api/contact'));
      await submit.click();
      await resPromise;
      await expect(form).toHaveAttribute('aria-busy', 'false');
      await expect(page.locator('#contact-result [role=status]')).toBeVisible();
      for (const field of Object.keys(draft)) {
        await expect(page.locator('#contact-' + field)).toHaveValue('');
      }
      expect(await page.evaluate((k) => sessionStorage.getItem(k), STORAGE_KEY)).toBeNull();
    });
  });
});
