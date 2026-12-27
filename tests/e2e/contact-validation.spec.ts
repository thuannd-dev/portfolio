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
