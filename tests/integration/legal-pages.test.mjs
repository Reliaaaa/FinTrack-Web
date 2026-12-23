import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { test } from 'node:test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
  return port;
}

async function waitForServer(base, child, logs) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Next exited early: ${logs()}`);
    try {
      const response = await fetch(`${base}/privacy`, { signal: AbortSignal.timeout(1000) });
      if (response.ok) return;
    } catch { /* Keep waiting for the built app. */ }
    await new Promise(resolveWait => setTimeout(resolveWait, 250));
  }
  throw new Error(`Next did not become ready: ${logs()}`);
}

test('public legal pages and app surfaces render unauthenticated with crawlable links', { timeout: 120_000 }, async () => {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  const next = resolve(root, 'node_modules/next/dist/bin/next');
  let child;
  let logs = '';
  try {
    child = spawn(process.execPath, [next, 'start', '-p', String(port), '-H', '127.0.0.1'], {
      cwd: root,
      env: { ...process.env, DATABASE_URL: '', NEXT_TELEMETRY_DISABLED: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { logs = (logs + data.toString()).slice(-4000); });
    await waitForServer(base, child, () => logs);

    for (const [path, title] of [['/privacy', 'Kebijakan Privasi'], ['/terms', 'Ketentuan Layanan']]) {
      const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(10_000) });
      const html = await response.text();
      assert.equal(response.status, 200, `${path}: ${html.slice(0, 250)} ${logs}`);
      assert.match(html, new RegExp(`<title>${title} — FinTrack</title>`));
      assert.match(html, /href="\/privacy"/);
      assert.match(html, /href="\/terms"/);
    }

    for (const path of ['/', '/login']) {
      const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(10_000) });
      const html = await response.text();
      assert.equal(response.status, 200, `${path}: ${html.slice(0, 250)} ${logs}`);
      assert.match(html, /href="\/privacy"/, `${path} must expose a server-rendered Privacy link`);
      assert.match(html, /href="\/terms"/, `${path} must expose a server-rendered Terms link`);
    }
    const settings = await fetch(`${base}/settings`, { signal: AbortSignal.timeout(10_000) });
    assert.equal(settings.status, 200, 'Settings route remains available unauthenticated');
    const settingsHtml = await settings.text();
    assert.doesNotMatch(settingsHtml, /class="public-legal-notice"/, 'authenticated section routes must not add a repeated public footer');
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await Promise.race([once(child, 'exit'), new Promise(resolveWait => setTimeout(resolveWait, 5000))]);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
  }
});
