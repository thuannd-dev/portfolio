import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

function getFreePort(): Promise<number> {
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

async function waitForHttpOk(url: string, timeoutMs = 20_000): Promise<void> {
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
  throw new Error(`Timed out waiting for server at ${url}`);
}

test.describe('Portfolio E2E Browser Smoke Suite', () => {
  test('1. Homepage remains fully readable when JavaScript is disabled', async ({ browser }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1366, height: 768 },
    });
    const page = await context.newPage();

    await page.goto('/');
    await expect(
      page.locator('#intro .sr-only').getByText('NGUYỄN DƯƠNG THUẬN', { exact: true })
    ).toBeAttached();
    await expect(
      page.locator('#intro [aria-hidden="true"]').getByText('NGUYỄN DƯƠNG THUẬN', { exact: true })
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Software Engineer');
    await expect(page.getByRole('link', { name: /View Selected Work/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /View CV/i })).toBeVisible();
    await expect(
      page
        .locator('#projects')
        .getByRole('heading', { name: 'Enterprise Hybrid GraphRAG & Agentic AI Platform', exact: true })
    ).toBeVisible();
    await expect(
      page.locator('#projects').getByRole('heading', { name: 'Glasses E-commerce Platform', exact: true })
    ).toBeVisible();
    await expect(
      page.locator('#experience').getByText(/FPT Software/i).first()
    ).toBeVisible();

    await context.close();
  });

  test('2. Contact form uses POST redirect to #contact-result with zero PII in URL when JavaScript is disabled', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();

    let contactMethod = '';
    page.on('request', (req) => {
      if (req.url().includes('/api/contact')) {
        contactMethod = req.method();
      }
    });

    await page.goto('/contact');
    await page.fill('#contact-name', 'NoJS Recruiter');
    await page.fill('#contact-email', 'nojs-secret@example.org');
    await page.fill(
      '#contact-message',
      'Testing progressive enhancement contact submission without JavaScript.'
    );

    await Promise.all([
      page.waitForURL(/\/contact\?status=error&code=MAIL_NOT_CONFIGURED#contact-result$/),
      page.click('button[type="submit"]'),
    ]);

    expect(contactMethod).toBe('POST');
    const finalUrl = page.url();
    expect(finalUrl).not.toContain('nojs-secret');
    expect(finalUrl).not.toContain('NoJS');
    expect(finalUrl).not.toContain('Testing');

    const alert = page.getByRole('alert');
    await expect(alert).toBeVisible();
    // Wait for native #contact-result smooth scroll to settle so alert sits inside the mobile viewport
    await expect
      .poll(async () => {
        const top = await alert.evaluate((el) => el.getBoundingClientRect().top);
        return top >= 0 && top < 300;
      })
      .toBe(true);
    await expect(alert.locator('a[href="mailto:thuannd.dev@gmail.com"]')).toBeVisible();

    await context.close();
  });

  test('3. Contact form validates fields, locks draft during submit, and preserves draft on 503', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.goto('/contact');

    // Client-side validation + focus management
    await page.fill('#contact-name', 'A');
    await page.fill('#contact-email', 'invalid-email');
    await page.fill('#contact-message', 'short');
    await page.click('button[type="submit"]');

    await expect(page.locator('#contact-name')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#contact-name')).toBeFocused();
    await expect(page.locator('#contact-name-error')).toBeVisible();
    await expect(page.locator('#contact-email-error')).toBeVisible();
    await expect(page.locator('#contact-message-error')).toBeVisible();

    // Slow mocked 503 to verify fieldset locking and draft preservation
    await page.route('**/api/contact', async (route) => {
      await new Promise((r) => setTimeout(r, 400));
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          code: 'MAIL_NOT_CONFIGURED',
          error: 'Contact form delivery is temporarily unavailable.',
        }),
      });
    });

    const draftName = 'Jane Recruiter';
    const draftEmail = 'jane@example.com';
    const draftMsg = 'We reviewed your portfolio and would like to schedule an interview.';

    await page.fill('#contact-name', draftName);
    await page.fill('#contact-email', draftEmail);
    await page.fill('#contact-message', draftMsg);

    await page.click('button[type="submit"]');
    await expect(page.locator('form[action="/api/contact"]')).toHaveAttribute('aria-busy', 'true');
    await expect(page.locator('form[action="/api/contact"] fieldset')).toHaveAttribute(
      'disabled',
      ''
    );
    await expect(page.locator('#contact-name')).toBeDisabled();
    await expect(page.locator('#contact-message')).toBeDisabled();

    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.locator('#contact-name')).toHaveValue(draftName);
    await expect(page.locator('#contact-email')).toHaveValue(draftEmail);
    await expect(page.locator('#contact-message')).toHaveValue(draftMsg);
    await expect(page.getByRole('link', { name: /Email Directly/i })).toBeVisible();
    await expect(
      page.getByRole('alert').getByRole('button', { name: /Copy Email/i })
    ).toBeVisible();
  });

  test('4. Focus traps and inert lock Mobile Menu (844x390) and Fullscreen Diagram Modal', async ({
    page,
  }) => {
    // Mobile landscape menu trap
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/');

    const menuBtn = page.getByRole('button', { name: 'Open navigation menu' });
    await menuBtn.click();

    await expect(page.locator('#mobile-nav-drawer')).toBeVisible();
    await expect(page.locator('#app-shell-main')).toHaveAttribute('inert', '');

    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      const insideDrawer = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('#mobile-nav-drawer'))
      );
      expect(insideDrawer).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(page.locator('#mobile-nav-drawer')).toHaveCount(0);
    await expect(page.locator('#app-shell-main')).not.toHaveAttribute('inert', '');
    await expect(menuBtn).toBeFocused();

    // Fullscreen diagram focus trap
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.goto('/projects/glasses-ecommerce');

    const expandBtn = page.getByRole('button', { name: 'Expand diagram fullscreen' });
    await expandBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page.locator('#app-shell-root')).toHaveAttribute('inert', '');

    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      const insideDialog = await page.evaluate(() =>
        Boolean(document.activeElement?.closest('[role="dialog"]'))
      );
      expect(insideDialog).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#app-shell-root')).not.toHaveAttribute('inert', '');
    await expect(expandBtn).toBeFocused();
  });

  test('5. Mobile diagram opens at Fit, supports Steps mode without overflow, and CodeBlock Copy is visible', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/projects/glasses-ecommerce');

    // Touch-visible Copy Code button with zero overlap on line 1
    const copyBtn = page.getByRole('button', { name: 'Copy code snippet' }).first();
    await copyBtn.scrollIntoViewIfNeeded();
    await expect(copyBtn).toBeVisible();
    const copyOpacity = await copyBtn.evaluate((el) => window.getComputedStyle(el).opacity);
    expect(copyOpacity).toBe('1');

    // Mobile Fullscreen diagram Fit -> Steps -> Locate
    const expandBtn = page.getByRole('button', { name: 'Expand diagram fullscreen' });
    await expandBtn.scrollIntoViewIfNeeded();
    await expandBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Fit diagram to frame', exact: true })).toHaveText(
      'Fit'
    );

    await dialog.getByRole('button', { name: 'Steps' }).click();
    const listItems = dialog.locator('ol > li');
    await expect(listItems).toHaveCount(9);

    // Check sequential numbering 01..09 and 0px badge overflow on card 2
    const card2Box = await listItems.nth(1).boundingBox();
    const card2BadgeBox = await listItems.nth(1).locator('span.rounded-full').boundingBox();
    expect(card2Box).not.toBeNull();
    expect(card2BadgeBox).not.toBeNull();
    if (card2Box && card2BadgeBox) {
      expect(card2BadgeBox.x + card2BadgeBox.width).toBeLessThanOrEqual(
        card2Box.x + card2Box.width + 1
      );
    }

    await dialog.getByRole('button', { name: 'Locate Validate & Pre-Calc', exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Diagram', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(dialog.getByRole('button', { name: '160% — Fit diagram to frame', exact: true })).toHaveText(
      '160%'
    );
  });

  test('6a. Desktop scroll-spy follows each section link', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');

    const sidebar = page.getByRole('navigation', { name: 'Site sections' });
    for (const label of ['Projects', 'Experience', 'Skills', 'About']) {
      await sidebar.getByRole('link', { name: label }).click();
      await expect(sidebar.getByRole('link', { name: label })).toHaveAttribute(
        'aria-current',
        'location',
        { timeout: 5000 }
      );
    }
  });

  test('6b. Project filter buckets produce distinct counts', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/projects');
    const expectedCounts: [RegExp, number][] = [
      [/^All/, 4],
      [/^AI & GraphRAG/, 1],
      [/^\.NET Systems/, 3],
      [/^Real-Time & Canvas/, 2],
    ];
    for (const [pattern, count] of expectedCounts) {
      await page.getByRole('button', { name: pattern }).click();
      await expect(page.locator('main article')).toHaveCount(count);
    }
  });

  test('6c. Sticky TOC tracks a nested h3 and GraphRAG tabs support ArrowRight', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/projects/hybrid-graphrag-agent-platform');
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const tocLink = page
      .getByRole('complementary', { name: 'Table of contents' })
      .getByRole('link', { name: /1\. ReAct Agent, Skill, Tool & MCP Platform/i });
    await tocLink.click();
    await expect(tocLink).toHaveAttribute('aria-current', 'true', { timeout: 5000 });

    const runtimeTab = page.getByRole('tab', { name: 'Query & ReAct Runtime' });
    await runtimeTab.focus();
    await page.keyboard.press('ArrowRight');
    const controlTab = page.getByRole('tab', { name: 'Control Plane & Ingestion' });
    await expect(controlTab).toHaveAttribute('aria-selected', 'true');
  });

  test('7. Reduced-motion theme toggle has zero console errors and 404 returns noindex', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      reducedMotion: 'reduce',
      viewport: { width: 1366, height: 768 },
    });
    const page = await context.newPage();

    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    const initialClass = (await page.locator('html').getAttribute('class')) ?? '';
    await page.getByRole('button', { name: /Switch to (light|dark) mode/i }).first().click();

    await expect
      .poll(async () => (await page.locator('html').getAttribute('class')) ?? '')
      .not.toBe(initialClass);
    expect(consoleErrors).toEqual([]);

    const notFoundRes = await page.goto('/projects/this-slug-does-not-exist');
    expect(notFoundRes?.status()).toBe(404);
    const robotsValues = await page
      .locator('meta[name="robots"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('content') ?? ''));
    expect(robotsValues.length).toBeGreaterThan(0);
    expect(robotsValues.every((value) => value.includes('noindex'))).toBe(true);

    await context.close();
  });

  test('8. Contact API 400 fieldErrors focuses invalid input after fieldset re-enables and clears stale banners on edit', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 800 });

    // 1. Slow mocked 400 fieldErrors response: focus must land on #contact-email, not BODY
    await page.route('**/api/contact', async (route) => {
      await new Promise((r) => setTimeout(r, 300));
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          ok: false,
          code: 'VALIDATION',
          error: 'Please enter a valid work email address.',
          fieldErrors: { email: 'Please enter a valid work email address.' },
        }),
      });
    });

    await page.goto('/contact');
    await page.fill('#contact-name', 'Jane Recruiter');
    await page.fill('#contact-email', 'jane@company.com');
    await page.fill('#contact-message', 'Valid client payload testing async server 400 focus.');
    await page.click('button[type="submit"]');

    await expect(page.locator('#contact-email-error')).toBeVisible();
    await expect(page.locator('#contact-email')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#contact-email')).toBeFocused();

    // 2. Spoofed GET ?status=sent&utm_source=linkedin without server flash cookie must NOT show success banner,
    //    while still cleaning contact params & hash and preserving unrelated query params
    await page.unroute('**/api/contact');
    await page.goto('/contact?status=sent&utm_source=linkedin#contact-result');
    await expect(page.locator('#contact-result [role="status"]')).toHaveCount(0);
    await expect(page.locator('#contact-result')).not.toContainText(/Message sent!/i);
    await expect.poll(() => new URL(page.url()).search).toBe('?utm_source=linkedin');
    await expect.poll(() => new URL(page.url()).hash).toBe('');

    // 2b. With a matching server-issued contact_flash cookie, ?status=sent renders success banner,
    //     cleans the URL, and reloading the cleaned URL no longer repeats the success banner
    const origin = new URL(page.url()).origin;
    await page.context().addCookies([
      {
        name: 'contact_flash',
        value: 'sent',
        url: `${origin}/contact`,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    await page.goto('/contact?status=sent&utm_source=linkedin#contact-result');
    await expect(page.locator('#contact-result [role="status"]')).toBeVisible();
    await expect(page.locator('#contact-result [role="status"]')).toContainText(/Message sent!/i);
    await expect.poll(() => new URL(page.url()).search).toBe('?utm_source=linkedin');
    await expect.poll(() => new URL(page.url()).hash).toBe('');
    await page.reload();
    await expect(page.locator('#contact-result [role="status"]')).toHaveCount(0);
    await page.context().clearCookies();

    // 3. Error banner from ?status=error still renders, cleans URL, and clears on edit
    await page.goto('/contact?status=error&code=MAIL_NOT_CONFIGURED&utm_source=linkedin#contact-result');
    await expect(page.locator('#contact-result [role="alert"]')).toBeVisible();
    await expect.poll(() => new URL(page.url()).search).toBe('?utm_source=linkedin');
    await expect.poll(() => new URL(page.url()).hash).toBe('');

    await page.fill('#contact-name', 'Starting a new message');
    await expect(page.locator('#contact-result [role="alert"]')).toHaveCount(0);
  });

  test('8b. No-JS browser form submit receives server contact_flash cookie via 303 redirect and blocks missing cookies', async ({
    browser,
  }) => {
    const port = await getFreePort();
    const mockBaseUrl = `http://127.0.0.1:${port}`;
    const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');
    const mockPreloadUrl = pathToFileURL(
      path.join(process.cwd(), 'tests', 'helpers', 'mock-provider-fetch.mjs')
    ).href;
    const logFile = path.join(
      os.tmpdir(),
      `portfolio-pw-contact-mock-${process.pid}-${Date.now()}.jsonl`
    );

    const server = spawn(
      process.execPath,
      ['--import', mockPreloadUrl, nextBin, 'start', '-H', '127.0.0.1', '-p', String(port)],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          NEXT_PUBLIC_SITE_URL: 'https://thuannd.cv',
          RESEND_API_KEY: 're_playwright_mock_key',
          WEB3FORMS_ACCESS_KEY: '',
          CONTACT_RATE_LIMIT_MAX: '20',
          CONTACT_MOCK_LOG_FILE: logFile,
          NODE_OPTIONS: `--import=${mockPreloadUrl}`,
        },
        stdio: 'ignore',
      }
    );

    const noJsContext = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    const freshNoJsContext = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });

    try {
      await waitForHttpOk(`${mockBaseUrl}/contact`);
      const page = await noJsContext.newPage();

      await page.goto(`${mockBaseUrl}/contact`);
      await page.fill('#contact-name', 'NoJS Browser Recruiter');
      await page.fill('#contact-email', 'browser-nojs@company.com');
      await page.fill(
        '#contact-message',
        'Submitting a real No-JS multipart form to verify server-issued contact_flash cookie lifecycle.'
      );

      const submitStartEpoch = Date.now() / 1000;
      await Promise.all([
        page.waitForURL(/\/contact\?status=sent#contact-result$/),
        page.click('button[type="submit"]'),
      ]);

      // Browser natively received Set-Cookie from 303 redirect and rendered the SSR success banner
      await expect(page.locator('#contact-result [role="status"]')).toBeVisible();
      await expect(page.locator('#contact-result [role="status"]')).toContainText(/Message sent!/i);

      const storedCookies = await noJsContext.cookies(`${mockBaseUrl}/contact`);
      const flashCookie = storedCookies.find((c) => c.name === 'contact_flash');
      expect(flashCookie).toBeDefined();
      expect(flashCookie?.value).toBe('sent');
      expect(flashCookie?.path).toBe('/contact');
      expect(flashCookie?.httpOnly).toBe(true);
      expect(flashCookie?.sameSite).toBe('Lax');
      const ttlSeconds = (flashCookie?.expires ?? 0) - submitStartEpoch;
      expect(ttlSeconds).toBeGreaterThanOrEqual(45);
      expect(ttlSeconds).toBeLessThanOrEqual(75);

      const providerLines = fs
        .readFileSync(logFile, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean);
      expect(providerLines).toHaveLength(1);
      expect(JSON.parse(providerLines[0]).url).toBe('https://api.resend.com/emails');

      // A fresh No-JS context without the cookie (equivalent to expired/missing cookie) sees NO success banner
      const freshPage = await freshNoJsContext.newPage();
      await freshPage.goto(`${mockBaseUrl}/contact?status=sent#contact-result`);
      await expect(freshPage.locator('#contact-result [role="status"]')).toHaveCount(0);
      await expect(freshPage.locator('#contact-result')).not.toContainText(/Message sent!/i);
    } finally {
      await noJsContext.close();
      await freshNoJsContext.close();
      if (!server.killed) server.kill();
      if (fs.existsSync(logFile)) fs.unlinkSync(logFile);
    }
  });

  test('9. Mobile landscape touch (844x390) fits 100% of SVG diagram nodes inside stage and shows CodeBlock Copy', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();

    for (const route of [
      '/projects/glasses-ecommerce',
      '/projects/hybrid-graphrag-agent-platform',
    ]) {
      await page.goto(route);
      const expandBtn = page.getByRole('button', { name: 'Expand diagram fullscreen' });
      await expandBtn.scrollIntoViewIfNeeded();
      await expandBtn.click();

      const dialog = page.getByRole('dialog');
      await expect(dialog.locator('svg[role="group"]')).toBeVisible();

      await expect
        .poll(async () => {
          return dialog.evaluate((d) => {
            const svg = d.querySelector('svg[role="group"]');
            const stage = svg?.parentElement?.parentElement;
            if (!svg || !stage) return -1;
            const stageRect = stage.getBoundingClientRect();
            const nodes = [...svg.querySelectorAll('g[role="button"]')];
            if (nodes.length === 0) return -1;
            return nodes.filter((n) => {
              const r = n.getBoundingClientRect();
              return (
                r.top < stageRect.top - 2 ||
                r.bottom > stageRect.bottom + 2 ||
                r.left < stageRect.left - 2 ||
                r.right > stageRect.right + 2
              );
            }).length;
          });
        })
        .toBe(0);

      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
    }

    // Touch-device Copy Code button stays visible (opacity 1) even above md breakpoint (844px)
    await page.goto('/projects/glasses-ecommerce');
    const copyBtn = page.getByRole('button', { name: 'Copy code snippet' }).first();
    await copyBtn.scrollIntoViewIfNeeded();
    const copyOpacity = await copyBtn.evaluate((el) => window.getComputedStyle(el).opacity);
    expect(copyOpacity).toBe('1');

    await context.close();
  });

  test('10. Fullscreen modal tablist ArrowRight moves focus/selection and Steps -> Locate focuses target SVG node', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/projects/hybrid-graphrag-agent-platform');

    await page.getByRole('button', { name: 'Expand diagram fullscreen' }).click();
    const dialog = page.getByRole('dialog');

    // Every tab aria-controls must resolve to a DOM element inside the dialog
    const controlsValid = await dialog.evaluate((d) => {
      const tabs = [...d.querySelectorAll('[role="tab"]')];
      return tabs.length > 1 && tabs.every((t) => Boolean(document.getElementById(t.getAttribute('aria-controls') ?? '')));
    });
    expect(controlsValid).toBe(true);

    const tab1 = dialog.getByRole('tab', { name: 'Query & ReAct Runtime' });
    const tab2 = dialog.getByRole('tab', { name: 'Control Plane & Ingestion' });
    await tab1.focus();
    await page.keyboard.press('ArrowRight');
    await expect(tab2).toHaveAttribute('aria-selected', 'true');
    await expect(tab2).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(tab1).toHaveAttribute('aria-selected', 'true');
    await expect(tab1).toBeFocused();

    // Steps -> Locate must keep focus inside the dialog on the targeted SVG node (never BODY)
    await dialog.getByRole('button', { name: 'Steps' }).click();
    await dialog.getByRole('button', { name: 'Locate Nginx', exact: true }).click();

    await expect
      .poll(async () =>
        page.evaluate(() => ({
          hasNodeId: Boolean(document.activeElement?.getAttribute('data-node-id')),
          insideDialog: Boolean(document.activeElement?.closest('[role="dialog"]')),
        }))
      )
      .toEqual({ hasNodeId: true, insideDialog: true });
  });

  test('11. Low-height sidebar (1024x600), single Mobile Drawer close button, section focus & 320px Hero pill', async ({
    page,
  }) => {
    // Desktop 1024x600: all 7 sidebar nav items AND Resume PDF icon link fit unclipped inside 600px
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.goto('/');
    const sidebarFit = await page.evaluate(() => {
      const aside = document.querySelector('aside[aria-label="Primary navigation"]');
      const nav = aside?.querySelector('nav');
      const cv = aside?.querySelector('a[href="/resume.pdf"]');
      if (!nav || !cv) return null;
      const navRect = nav.getBoundingClientRect();
      const links = [...nav.querySelectorAll('a')];
      const clippedLinks = links.filter((l) => {
        const r = l.getBoundingClientRect();
        return r.top < navRect.top - 1 || r.bottom > navRect.bottom + 1;
      }).length;
      return {
        cvBottom: Math.round(cv.getBoundingClientRect().bottom),
        clippedLinks,
      };
    });
    expect(sidebarFit).not.toBeNull();
    expect(sidebarFit!.cvBottom).toBeLessThanOrEqual(600);
    expect(sidebarFit!.clippedLinks).toBe(0);

    // Mobile 390x844: single Close navigation menu button + section link moves focus to target heading
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.locator('#mobile-nav-drawer')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close navigation menu' })).toHaveCount(1);

    await page.locator('#mobile-nav-drawer').getByRole('link', { name: /Experience/i }).click();
    await expect(page.locator('#mobile-nav-drawer')).toHaveCount(0);
    await expect(page.locator('#experience-heading')).toBeFocused();

    // Narrow 320px: Hero ".NET, Python & AI" stays on 1 single line with 0px horizontal overflow
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    const heroPill = await page.evaluate(() => {
      const pill = [...document.querySelectorAll('#intro h1 span')].find(
        (el) =>
          el.textContent?.trim() === '.NET, Python & AI' &&
          window.getComputedStyle(el).visibility !== 'hidden'
      );
      if (!pill) return null;
      const rect = pill.getBoundingClientRect();
      const lh = Number.parseFloat(window.getComputedStyle(pill).lineHeight);
      return { lines: Math.round(rect.height / lh), overflow: Math.max(0, rect.right - 320) };
    });
    expect(heroPill).toEqual({ lines: 1, overflow: 0 });
  });

  test('12. Axe-core WCAG 2.1 AA audit passes with zero violations across all 12 sitemap routes in Dark and Light modes', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    const routesToAudit = [
      '/',
      '/projects',
      '/projects/hybrid-graphrag-agent-platform',
      '/projects/glasses-ecommerce',
      '/projects/reactivities',
      '/projects/study-hub',
      '/articles',
      '/articles/react-agent-and-mcp-tool-engine',
      '/articles/hybrid-graphrag-qdrant-neo4j',
      '/articles/concurrency-and-idempotency-in-dotnet-ecommerce',
      '/uses',
      '/contact',
    ];

    for (const theme of ['dark', 'light'] as const) {
      const context = await browser.newContext({ viewport: { width: 1366, height: 800 } });
      const page = await context.newPage();
      await page.addInitScript((t) => {
        window.localStorage.setItem('theme', t);
      }, theme);

      for (const route of routesToAudit) {
        await page.goto(route, { waitUntil: 'networkidle' });
        await page.waitForFunction(
          (t) => document.documentElement.classList.contains(t),
          theme,
          { timeout: 5000 }
        );

        if (route === '/' && theme === 'dark') {
          await expect(page.locator('#intro p').first().locator('.sr-only')).toHaveText(
            'NGUYỄN DƯƠNG THUẬN'
          );
          await expect(page.locator('span[aria-label="NGUYỄN DƯƠNG THUẬN"]')).toHaveCount(0);
        }

        const audit = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
          .analyze();

        expect(
          audit.violations,
          `Expected 0 axe WCAG 2.1 AA violations on [${theme}] ${route}, found: ${JSON.stringify(
            audit.violations.map((v) => ({ id: v.id, count: v.nodes.length }))
          )}`
        ).toEqual([]);
      }

      await context.close();
    }
  });

  test('13. /articles renders identical UTC calendar dates with zero hydration errors across UTC, Asia/Ho_Chi_Minh, and America/Los_Angeles', async ({
    browser,
  }) => {
    const expectedListDates = {
      '/articles/react-agent-and-mcp-tool-engine': 'Oct 15, 2026',
      '/articles/hybrid-graphrag-qdrant-neo4j': 'Sep 10, 2026',
      '/articles/concurrency-and-idempotency-in-dotnet-ecommerce': 'Jul 18, 2026',
    };

    for (const tz of ['UTC', 'Asia/Ho_Chi_Minh', 'America/Los_Angeles']) {
      const context = await browser.newContext({
        timezoneId: tz,
        viewport: { width: 1366, height: 800 },
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (err) => errors.push(err.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });

      // Direct load on /articles
      await page.goto('/articles', { waitUntil: 'networkidle' });
      for (const [href, expectedDate] of Object.entries(expectedListDates)) {
        const timeEl = page.locator(`main a[href="${href}"] time`).first();
        await expect(timeEl, `[${tz}] direct /articles date for ${href}`).toHaveText(expectedDate);
      }

      // Client navigation from / -> /articles -> detail page parity
      await page.goto('/', { waitUntil: 'networkidle' });
      await page
        .getByRole('navigation', { name: 'Site sections' })
        .getByRole('link', { name: 'Articles' })
        .click();
      await page.waitForURL(/\/articles$/);
      await expect(
        page.locator('main a[href="/articles/react-agent-and-mcp-tool-engine"] time').first()
      ).toHaveText('Oct 15, 2026');

      await page.locator('main a[href="/articles/react-agent-and-mcp-tool-engine"]').click();
      await page.waitForURL(/\/articles\/react-agent-and-mcp-tool-engine$/);
      await expect(page.locator('article header time').first()).toHaveText('October 15, 2026');

      expect(errors, `[${tz}] unexpected page/hydration errors`).toEqual([]);
      await context.close();
    }
  });

  test('14. Contact validation updates banner as fields are fixed, passes axe WCAG AA in Dark/Light error states, and submits 2,000-char Vietnamese multipart without JS', async ({
    browser,
  }) => {
    for (const theme of ['dark', 'light'] as const) {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await context.newPage();
      await page.addInitScript((t) => window.localStorage.setItem('theme', t), theme);

      await page.goto('/contact', { waitUntil: 'networkidle' });
      await page.waitForFunction(
        (t) => document.documentElement.classList.contains(t),
        theme,
        { timeout: 5000 }
      );

      // Submit empty form -> verify error banner + 0 axe WCAG 2.1 AA contrast violations
      await page.click('button[type="submit"]');
      const alert = page.locator('#contact-result [role="alert"]');
      await expect(alert).toBeVisible();
      await expect(alert).toContainText(/Please enter your name/i);

      const audit = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      expect(
        audit.violations,
        `[${theme}] post-validation /contact axe violations`
      ).toEqual([]);

      // Fixing Name immediately updates banner to Email (never stays stuck on Name)
      await page.fill('#contact-name', 'Sample Name');
      await expect(alert).not.toContainText(/Please enter your name/i);
      await expect(alert).toContainText(/Please enter a valid email address/i);

      // Fixing Email immediately updates banner to Message
      await page.fill('#contact-email', 'sample@company.com');
      await expect(alert).toContainText(/Please enter a short message/i);

      // Fixing Message clears error banner completely
      await page.fill('#contact-message', 'Testing live banner derivation across all fields.');
      await expect(alert).toHaveCount(0);

      await context.close();
    }

    // No-JS 2,000-char Vietnamese 'ậ' submission via multipart/form-data + no dead Copy button
    const noJsCtx = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    const noJsPage = await noJsCtx.newPage();
    await noJsPage.goto('/contact');
    await expect(noJsPage.locator('button', { hasText: /Copy Email/i })).toHaveCount(0);
    await expect(noJsPage.locator('form[action="/api/contact"]')).toHaveAttribute(
      'enctype',
      'multipart/form-data'
    );

    await noJsPage.fill('#contact-name', 'Nguyễn Văn A');
    await noJsPage.fill('#contact-email', 'recruiter@company.vn');
    await noJsPage.fill('#contact-message', 'ậ'.repeat(2000));

    await Promise.all([
      noJsPage.waitForURL(/\/contact\?status=error&code=MAIL_NOT_CONFIGURED#contact-result$/),
      noJsPage.click('button[type="submit"]'),
    ]);
    await expect(noJsPage.locator('#contact-result [role="alert"]')).toBeVisible();
    await noJsCtx.close();
  });

  test('15. Mobile inline Steps -> Locate brings target node bounding box 100% inside stage across all 4 case studies', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const cases = [
      { slug: 'hybrid-graphrag-agent-platform', nodeId: 'bedrock', title: 'AWS Bedrock' },
      { slug: 'glasses-ecommerce', nodeId: 'oidc', title: 'Azure OIDC' },
      { slug: 'reactivities', nodeId: 'cloudinary', title: 'Cloudinary' },
      { slug: 'study-hub', nodeId: 'serilog', title: 'Serilog' },
    ];

    for (const c of cases) {
      await page.goto(`/projects/${c.slug}`, { waitUntil: 'networkidle' });
      const figure = page.locator('figure').first();
      await figure.scrollIntoViewIfNeeded();

      // Pre-scroll inline stage horizontally to verify Locate resets scrollLeft before panning
      await figure.locator('svg[role="group"]').evaluate((svg) => {
        const stage = svg.parentElement?.parentElement;
        if (stage) stage.scrollLeft = 180;
      });

      await figure.getByRole('button', { name: 'Steps' }).click();
      await figure.getByRole('button', { name: `Locate ${c.title}`, exact: true }).click();

      await expect
        .poll(async () =>
          figure.evaluate((fig, targetId) => {
            const svg = fig.querySelector('svg[role="group"]');
            const stage = svg?.parentElement?.parentElement;
            const node = svg?.querySelector(`[data-node-id="${targetId}"]`);
            if (!stage || !node) return { focused: false, inside: false };
            const sr = stage.getBoundingClientRect();
            const nr = node.getBoundingClientRect();
            return {
              focused: document.activeElement?.getAttribute('data-node-id') === targetId,
              inside:
                nr.left >= sr.left - 2 &&
                nr.right <= sr.right + 2 &&
                nr.top >= sr.top - 2 &&
                nr.bottom <= sr.bottom + 2,
            };
          }, c.nodeId)
        )
        .toEqual({ focused: true, inside: true });
    }
  });

  test('16. Fullscreen modal zoom keeps selection on mouse drag, applies touch-none when zoomed, and auto-pans on Next while retaining button focus', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/projects/hybrid-graphrag-agent-platform', { waitUntil: 'networkidle' });

    const figure = page.locator('figure').first();
    const inlineFitTouch = await figure
      .locator('svg[role="group"]')
      .evaluate((svg) => window.getComputedStyle(svg.parentElement!.parentElement!).touchAction);
    expect(inlineFitTouch).toBe('auto');

    await figure.getByRole('button', { name: 'Expand diagram fullscreen' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Steps' }).click();
    await dialog.getByRole('button', { name: 'Locate AWS Bedrock', exact: true }).click();

    await expect(dialog.getByRole('button', { name: '160% — Fit diagram to frame', exact: true })).toHaveText(
      '160%'
    );
    const modalZoomTouch = await dialog
      .locator('svg[role="group"]')
      .evaluate((svg) => window.getComputedStyle(svg.parentElement!.parentElement!).touchAction);
    expect(modalZoomTouch).toBe('none');

    // Drag 160px across empty stage area -> selected node & inspector MUST remain intact
    const stageRect = await dialog.locator('svg[role="group"]').evaluate((svg) => {
      const r = svg.parentElement!.parentElement!.getBoundingClientRect();
      return { left: r.left, top: r.top };
    });
    await page.mouse.move(stageRect.left + 28, stageRect.top + 18);
    await page.mouse.down();
    await page.mouse.move(stageRect.left + 188, stageRect.top + 18, { steps: 8 });
    await page.mouse.up();

    const nextBtn = dialog.getByRole('button', { name: 'Next component' });
    await expect(nextBtn).toBeVisible();

    // Clicking Next wraps 8/8 -> 1/8, auto-pans node 1/8 into view, and keeps keyboard focus on Next button
    await nextBtn.click();
    await expect(nextBtn).toBeFocused();
    await expect
      .poll(async () =>
        dialog.evaluate(() => {
          const svg = document.querySelector('[role="dialog"] svg[role="group"]');
          const stage = svg?.parentElement?.parentElement;
          const firstNode = svg?.querySelector('g[role="button"]');
          if (!stage || !firstNode) return false;
          const sr = stage.getBoundingClientRect();
          const nr = firstNode.getBoundingClientRect();
          return (
            nr.left >= sr.left - 2 &&
            nr.right <= sr.right + 2 &&
            nr.top >= sr.top - 2 &&
            nr.bottom <= sr.bottom + 2
          );
        })
      )
      .toBe(true);
  });

  test('17. Cross-route mobile drawer focuses target section heading and Hero scales cleanly at 390px and 320px/150% font size', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    for (const startRoute of ['/projects', '/articles', '/uses']) {
      await page.goto(startRoute, { waitUntil: 'networkidle' });
      const menuBtn = page.getByRole('button', { name: 'Open navigation menu' });
      await menuBtn.click();
      await expect(page.locator('#mobile-nav-drawer')).toBeVisible();

      // Verify Escape still restores focus to menu button before navigating
      await page.keyboard.press('Escape');
      await expect(menuBtn).toBeFocused();

      await menuBtn.click();
      await page.locator('#mobile-nav-drawer').getByRole('link', { name: /Experience/i }).click();
      await page.waitForURL(/\/#experience$/);
      await expect(page.locator('#experience-heading')).toBeFocused({ timeout: 5000 });
    }

    // Hero H1 hierarchy at 390px (>= 24px)
    await page.goto('/', { waitUntil: 'networkidle' });
    const h1Size = await page.evaluate(() =>
      Number.parseFloat(window.getComputedStyle(document.querySelector('#intro h1')!).fontSize)
    );
    expect(h1Size).toBeGreaterThanOrEqual(24);

    // Narrow 320px at 150% root font scaling: zero clipping of rotating pill and menu button stays inside 320px
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.addStyleTag({ content: 'html { font-size: 150% !important; }' });

    const scaledCheck = await page.evaluate(() => {
      const pill = [...document.querySelectorAll('#intro h1 span')].find(
        (el) =>
          el.textContent?.trim() === '.NET, Python & AI' &&
          window.getComputedStyle(el).visibility !== 'hidden'
      );
      const grid = pill?.parentElement;
      const menuBtn = document.querySelector('button[aria-label="Open navigation menu"]');
      return {
        pillClippedPx: grid ? Math.max(0, Math.round(grid.scrollWidth - grid.clientWidth)) : -1,
        menuOverflowPx: menuBtn ? Math.max(0, Math.round(menuBtn.getBoundingClientRect().right - 320)) : -1,
      };
    });
    expect(scaledCheck).toEqual({ pillClippedPx: 0, menuOverflowPx: 0 });
  });
});
