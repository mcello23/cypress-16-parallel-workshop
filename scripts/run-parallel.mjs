#!/usr/bin/env node
/**
 * Cypress 16.7.0 Native Parallel Runner (Module API)
 *
 * - Scrubs `ELECTRON_RUN_AS_NODE` so IDE integrated terminals never crash Cypress
 * - Auto-boots the zero-dep OpsLedger server (:4310) when not already running
 * - Supports `--workers <n>`, `--shard <index>/<total>`, `--spec <glob>`, `--browser <name>`
 * - Supports `--offline` to prove 100% air-gapped zero-egress execution via a dead proxy (`127.0.0.1:9`)
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Critical guardrail: VS Code / Cursor / Electron IDE terminals export ELECTRON_RUN_AS_NODE=1
delete process.env.ELECTRON_RUN_AS_NODE;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HEALTH_URL = 'http://127.0.0.1:4310/health';

function parseCli(argv) {
  const opts = {
    workers: undefined,
    shard: undefined,
    spec: undefined,
    browser: process.env.CYPRESS_BROWSER || undefined,
    offline: false,
    cleanResults: true,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--workers' && argv[i + 1]) opts.workers = Number(argv[++i]);
    else if (arg.startsWith('--workers=')) opts.workers = Number(arg.split('=')[1]);
    else if (arg === '--shard' && argv[i + 1]) opts.shard = argv[++i];
    else if (arg.startsWith('--shard=')) opts.shard = arg.split('=')[1];
    else if (arg === '--spec' && argv[i + 1]) opts.spec = argv[++i];
    else if (arg.startsWith('--spec=')) opts.spec = arg.split('=')[1];
    else if (arg === '--browser' && argv[i + 1]) opts.browser = argv[++i];
    else if (arg.startsWith('--browser=')) opts.browser = arg.split('=')[1];
    else if (arg === '--offline') opts.offline = true;
    else if (arg === '--keep-results') opts.cleanResults = false;
  }
  return opts;
}

function detectBrowser(requested) {
  if (requested) return requested;
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
  ];
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return 'chrome';
  }
  // Check Puppeteer's local Chrome for Testing cache before falling back to bundled Electron
  const home = process.env.HOME || '';
  const cftBase = path.join(home, '.cache', 'puppeteer', 'chrome');
  if (fs.existsSync(cftBase)) {
    const dirs = fs.readdirSync(cftBase).sort().reverse();
    for (const d of dirs) {
      const bin = path.join(cftBase, d, 'chrome-linux64', 'chrome');
      if (fs.existsSync(bin)) return bin;
    }
  }
  return 'electron';
}

function checkHealth() {
  return new Promise((resolve) => {
    const req = http.get(HEALTH_URL, { timeout: 1000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureServer() {
  if (await checkHealth()) return null;
  const child = spawn(process.execPath, [path.join(ROOT, 'app', 'server.mjs')], {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, PORT: '4310', HOST: '127.0.0.1' },
  });
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (await checkHealth()) return child;
    await new Promise((r) => setTimeout(r, 120));
  }
  child.kill('SIGTERM');
  throw new Error('OpsLedger server failed to start on http://127.0.0.1:4310');
}

async function main() {
  const opts = parseCli(process.argv.slice(2));
  const browser = detectBrowser(opts.browser);

  if (opts.offline) {
    process.env.CYPRESS_INSTALL_BINARY = '0';
    process.env.CYPRESS_CRASH_REPORTS = '0';
    process.env.CYPRESS_COMMERCIAL_RECOMMENDATIONS = '0';
    process.env.HTTP_PROXY = 'http://127.0.0.1:9';
    process.env.HTTPS_PROXY = 'http://127.0.0.1:9';
    process.env.NO_PROXY = '127.0.0.1,localhost';
    console.log('[offline-guard] Dead proxy active (127.0.0.1:9) — zero external traffic permitted.');
  } else {
    process.env.CYPRESS_CRASH_REPORTS = '0';
    process.env.CYPRESS_COMMERCIAL_RECOMMENDATIONS = '0';
  }

  if (opts.cleanResults) {
    fs.rmSync(path.join(ROOT, 'cypress', 'results'), { recursive: true, force: true });
  }

  const serverProc = await ensureServer();
  const t0 = Date.now();

  try {
    const { default: cypress } = await import('cypress');
    const runConfig = {
      project: ROOT,
      browser,
      headless: true,
      ...(opts.workers !== undefined ? { workers: opts.workers } : {}),
      ...(opts.shard ? { shard: opts.shard } : {}),
      ...(opts.spec ? { spec: opts.spec } : {}),
    };

    const result = await cypress.run(runConfig);
    const wallSec = ((Date.now() - t0) / 1000).toFixed(2);

    if (!result || result.status === 'failed') {
      console.error(`❌ Cypress run failed (${result?.message || 'runner error'}) after ${wallSec}s`);
      process.exitCode = 1;
      return;
    }

    console.log(
      `✅ Cypress 16.7.0 finished in ${wallSec}s wall-clock: ${result.totalPassed}/${result.totalTests} passed across ${result.runs?.length ?? 0} spec(s)` +
        (opts.workers ? ` [workers=${opts.workers}]` : '') +
        (opts.shard ? ` [shard=${opts.shard}]` : '') +
        (opts.offline ? ' [100% OFFLINE]' : '')
    );

    if (result.totalFailed > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (serverProc) {
      serverProc.kill('SIGTERM');
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
