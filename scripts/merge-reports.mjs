#!/usr/bin/env node
/**
 * Offline Report Merger (JUnit XML + Self-Contained Offline HTML Dashboard)
 *
 * Merges all worker-hashed `cypress/results/junit-*.xml` files into
 * `cypress/results/merged-junit.xml` and compiles per-worker `timings-*.jsonl`
 * + `parallel-run-summary.json` into a zero-external-request HTML report at
 * `cypress/results/parallel-report.html`.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RESULTS_DIR = path.join(ROOT, 'cypress', 'results');

function esc(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function main() {
  if (!fs.existsSync(RESULTS_DIR)) {
    throw new Error(`No results directory found at ${RESULTS_DIR}. Run tests first.`);
  }

  const t0 = Date.now();
  const xmlFiles = fs
    .readdirSync(RESULTS_DIR)
    .filter((f) => /^junit-.*\.xml$/.test(f))
    .sort();

  if (xmlFiles.length === 0) {
    throw new Error('No hashed junit-*.xml files found in cypress/results/.');
  }

  const mergedXml = path.join(RESULTS_DIR, 'merged-junit.xml');
  const jrmBin = path.join(ROOT, 'node_modules', '.bin', 'jrm');
  execFileSync(jrmBin, [mergedXml, path.join(RESULTS_DIR, 'junit-*.xml')], {
    cwd: ROOT,
    stdio: 'pipe',
  });

  // Collect per-worker JSONL timings written inside after:spec
  const timingFiles = fs
    .readdirSync(RESULTS_DIR)
    .filter((f) => /^timings-.*\.jsonl$/.test(f))
    .sort();

  const workerSpecs = [];
  for (const tf of timingFiles) {
    const lines = fs
      .readFileSync(path.join(RESULTS_DIR, tf), 'utf8')
      .split('\n')
      .filter(Boolean);
    for (const line of lines) {
      workerSpecs.push(JSON.parse(line));
    }
  }

  const summaryPath = path.join(RESULTS_DIR, 'parallel-run-summary.json');
  const summary = fs.existsSync(summaryPath)
    ? JSON.parse(fs.readFileSync(summaryPath, 'utf8'))
    : {
        cypressVersion: '16.7.0',
        totalTests: workerSpecs.reduce((a, b) => a + b.tests, 0),
        totalPassed: workerSpecs.reduce((a, b) => a + b.passes, 0),
        totalFailed: workerSpecs.reduce((a, b) => a + b.failures, 0),
        runsCount: xmlFiles.length,
      };

  const rowsHtml = workerSpecs
    .sort((a, b) => a.spec.localeCompare(b.spec))
    .map(
      (s) =>
        `<tr>
          <td><code>${esc(s.spec)}</code></td>
          <td><span class="pill">worker-${esc(s.workerIndex ?? 'serial')}</span></td>
          <td>${s.passes} / ${s.tests}</td>
          <td>${(s.durationMs / 1000).toFixed(2)}s</td>
        </tr>`
    )
    .join('\n');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Cypress 16.7.0 Offline Parallel Report</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0f141b; color: #eef2f7; margin: 0; padding: 32px; }
    .wrap { max-width: 960px; margin: 0 auto; }
    .cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin: 20px 0; }
    .card { background: #171f2a; border: 1px solid #2a3545; border-radius: 10px; padding: 16px; }
    .card small { color: #9aa7b8; display: block; }
    .card strong { font-size: 24px; color: #34d399; }
    table { width: 100%; border-collapse: collapse; background: #171f2a; border-radius: 10px; overflow: hidden; }
    th, td { text-align: left; padding: 10px 14px; border-bottom: 1px solid #2a3545; }
    th { color: #9aa7b8; font-size: 12px; text-transform: uppercase; }
    .pill { background: rgba(45, 212, 191, 0.16); color: #2dd4bf; padding: 3px 8px; border-radius: 999px; font-family: monospace; font-size: 12px; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Cypress ${esc(summary.cypressVersion || '16.7.0')} — Offline Parallel Execution Report</h1>
    <div class="cards">
      <div class="card"><small>Specs Merged</small><strong>${xmlFiles.length}</strong></div>
      <div class="card"><small>Passed / Total</small><strong>${summary.totalPassed} / ${summary.totalTests}</strong></div>
      <div class="card"><small>Active Worker Logs</small><strong>${timingFiles.length}</strong></div>
      <div class="card"><small>Failures</small><strong style="color:${summary.totalFailed ? '#f87171' : '#34d399'}">${summary.totalFailed}</strong></div>
    </div>
    <table>
      <thead><tr><th>Spec</th><th>Assigned Worker</th><th>Passed</th><th>Duration</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>
</body>
</html>`;

  const htmlPath = path.join(RESULTS_DIR, 'parallel-report.html');
  fs.writeFileSync(htmlPath, html, 'utf8');

  const kb = (fs.statSync(mergedXml).size / 1024).toFixed(1);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(
    `✅ Merged ${xmlFiles.length} hashed JUnit XML files -> cypress/results/merged-junit.xml (${kb} KB) + parallel-report.html in ${elapsed}s`
  );
}

main();
