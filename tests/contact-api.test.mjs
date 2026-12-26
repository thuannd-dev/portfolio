import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

const ROOT = process.cwd();
const NEXT_BIN = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');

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

describe('POST /api/contact production runtime guard & validation', () => {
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
        // Explicitly clear mail keys to verify production fail-safe (503) behavior
        RESEND_API_KEY: '',
        WEB3FORMS_ACCESS_KEY: '',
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

  async function postContact(payload) {
    const res = await fetch(`${baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });
    const json = await res.json();
    return { status: res.status, json };
  }

  it('rejects submissions with missing or short name (400)', async () => {
    const { status, json } = await postContact({
      name: 'A',
      email: 'recruiter@company.com',
      message: 'Hello, we would like to schedule an interview.',
    });
    assert.equal(status, 400);
    assert.equal(json.ok, false);
  });

  it('rejects submissions with an invalid email address (400)', async () => {
    const { status, json } = await postContact({
      name: 'Hiring Manager',
      email: 'not-an-email',
      message: 'Hello, we would like to schedule an interview.',
    });
    assert.equal(status, 400);
    assert.equal(json.ok, false);
  });

  it('rejects submissions with a message shorter than 10 characters (400)', async () => {
    const { status, json } = await postContact({
      name: 'Hiring Manager',
      email: 'recruiter@company.com',
      message: 'Hi there',
    });
    assert.equal(status, 400);
    assert.equal(json.ok, false);
  });

  it('rejects malformed JSON request payloads (400)', async () => {
    const { status, json } = await postContact('{invalid-json');
    assert.equal(status, 400);
    assert.equal(json.ok, false);
  });

  it('silently accepts honeypot bot submissions without attempting email delivery (200)', async () => {
    const { status, json } = await postContact({
      name: 'Spam Bot',
      email: 'bot@spam.example',
      message: 'Buy discounted links right now for your website!',
      website: 'https://spam.example',
    });
    assert.equal(status, 200);
    assert.equal(json.ok, true);
  });

  it('returns 503 MAIL_NOT_CONFIGURED in production when no mail provider key is set', async () => {
    const { status, json } = await postContact({
      name: 'Tech Recruiter',
      email: 'recruiter@company.com',
      message: 'We reviewed your Hybrid GraphRAG case study and want to chat.',
    });
    assert.equal(status, 503);
    assert.equal(json.ok, false);
    assert.equal(json.code, 'MAIL_NOT_CONFIGURED');
  });
});
