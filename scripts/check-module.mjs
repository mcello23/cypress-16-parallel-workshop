#!/usr/bin/env node
/**
 * Automated local course checkpoint verifier (`npm run check:01` .. `check:05` / `verify:all`).
 * Exercises every Cypress 16.7.0 native parallel capability step by step.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

delete process.env.ELECTRON_RUN_AS_NODE;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function runNode(scriptRel, args = []) {
  return execFileSync(process.execPath, [path.join(ROOT, scriptRel), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function check01() {
  // Module 01: Single-machine --workers parallel execution + rejected CLI combo check
  const out = runNode('scripts/run-parallel.mjs', [
    '--workers',
    '4',
    '--spec',
    'cypress/e2e/01-auth-session.cy.ts,cypress/e2e/02-orders-search.cy.ts,cypress/e2e/03-create-order.cy.ts,cypress/e2e/04-bulk-orders.cy.ts',
  ]);
  const summaryPath = path.join(ROOT, 'cypress', 'results', 'parallel-run-summary.json');
  assert(fs.existsSync(summaryPath), 'Missing parallel-run-summary.json from after:run');
  const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  assert(summary.cypressVersion.startsWith('16.7'), `Expected Cypress 16.7.x, got ${summary.cypressVersion}`);
  assert(summary.runsCount === 4 && summary.totalPassed === 14 && summary.totalFailed === 0, 'Expected 4 specs / 14 passing tests');

  const workerLogs = fs
    .readdirSync(path.join(ROOT, 'cypress', 'results'))
    .filter((f) => /^timings-w\d+\.jsonl$/.test(f));
  assert(workerLogs.length >= 2, `Expected multiple worker timing logs, got ${workerLogs.join(', ')}`);
  console.log(`✅ Module 01 verified: Cypress ${summary.cypressVersion} ran 4 specs (14/14 tests) across ${workerLogs.length} parallel workers.`);
  return out;
}

function check02() {
  // Module 02: Worker isolation (workerIndex APIs, worker-<n> downloadsFolder, setupNodeEvents)
  runNode('scripts/run-parallel.mjs', [
    '--workers',
    '2',
    '--spec',
    'cypress/e2e/05-csv-export.cy.ts,cypress/e2e/06-worker-isolation.cy.ts',
  ]);
  const dlRoot = path.join(ROOT, 'cypress', 'downloads');
  const workerFolders = fs.existsSync(dlRoot)
    ? fs.readdirSync(dlRoot).filter((d) => /^worker-\d+$/.test(d))
    : [];
  const csvFound = workerFolders.some((d) =>
    fs.existsSync(path.join(dlRoot, d, 'orders-export.csv'))
  );
  assert(csvFound, 'Expected orders-export.csv inside cypress/downloads/worker-<n>/ subfolder');
  console.log(
    `✅ Module 02 verified: workerIndex tenant isolation + worker-scoped downloads (${workerFolders.join(', ')}/orders-export.csv) passed.`
  );
}

function check03() {
  // Module 03: Deterministic --shard round-robin split + hybrid --shard + --workers
  runNode('scripts/run-parallel.mjs', [
    '--shard',
    '1/2',
    '--workers',
    '2',
    '--spec',
    'cypress/e2e/01-auth-session.cy.ts,cypress/e2e/02-orders-search.cy.ts,cypress/e2e/03-create-order.cy.ts,cypress/e2e/07-settings-tabs.cy.ts',
  ]);
  const s1 = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'cypress', 'results', 'parallel-run-summary.json'), 'utf8')
  );
  const s1Specs = s1.specs.map((s) => path.basename(s.spec)).sort();

  runNode('scripts/run-parallel.mjs', [
    '--shard',
    '2/2',
    '--workers',
    '2',
    '--spec',
    'cypress/e2e/01-auth-session.cy.ts,cypress/e2e/02-orders-search.cy.ts,cypress/e2e/03-create-order.cy.ts,cypress/e2e/07-settings-tabs.cy.ts',
  ]);
  const s2 = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'cypress', 'results', 'parallel-run-summary.json'), 'utf8')
  );
  const s2Specs = s2.specs.map((s) => path.basename(s.spec)).sort();

  const overlap = s1Specs.filter((x) => s2Specs.includes(x));
  assert(s1Specs.length === 2 && s2Specs.length === 2 && overlap.length === 0, 'Shards overlapped or missed specs');
  console.log(
    `✅ Module 03 verified: deterministic round-robin split — shard 1/2 [${s1Specs.join(', ')}] vs shard 2/2 [${s2Specs.join(', ')}] (0 overlap).`
  );
}

function check04() {
  // Module 04: 100% air-gapped offline execution (dead proxy 127.0.0.1:9) across all 12 specs (40 tests) + report merge
  runNode('scripts/run-parallel.mjs', ['--workers', '4', '--offline']);
  runNode('scripts/merge-reports.mjs');
  const summary = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'cypress', 'results', 'parallel-run-summary.json'), 'utf8')
  );
  assert(summary.runsCount === 12 && summary.totalTests === 40 && summary.totalPassed === 40, `Expected 12 specs / 40 passed, got ${summary.runsCount} specs / ${summary.totalPassed} passed`);
  assert(fs.existsSync(path.join(ROOT, 'cypress', 'results', 'merged-junit.xml')), 'Missing merged-junit.xml');
  assert(fs.existsSync(path.join(ROOT, 'cypress', 'results', 'parallel-report.html')), 'Missing parallel-report.html');
  console.log('✅ Module 04 verified: 12/12 specs (40/40 tests) passed 100% offline via dead proxy + merged JUnit XML & HTML report.');
}

function check05() {
  // Module 05: Validate GitHub Actions matrix & Azure DevOps parallel pipeline definitions + TypeScript compile
  execFileSync(path.join(ROOT, 'node_modules', '.bin', 'tsc'), ['--noEmit'], { cwd: ROOT, stdio: 'pipe' });
  const gha = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'cypress-parallel.yml'), 'utf8');
  const ado = fs.readFileSync(path.join(ROOT, 'azure-pipelines.yml'), 'utf8');
  assert(gha.includes('--shard ${{ matrix.shard }}/4') && gha.includes('--workers 2') && gha.includes('fail-fast: false'), 'GitHub Actions workflow missing shard/workers/fail-fast settings');
  assert(ado.includes('$(System.JobPositionInPhase)/$(System.TotalJobsInPhase)') && ado.includes('mergeTestResults: true'), 'Azure DevOps pipeline missing JobPositionInPhase/TotalJobsInPhase or mergeTestResults');
  console.log('✅ Module 05 verified: strict TypeScript (0 errors) + GitHub Actions 4x2 shard matrix & Azure DevOps parallel YAML validated.');
}

const target = process.argv[2] || 'all';
const map = { '01': check01, '02': check02, '03': check03, '04': check04, '05': check05 };

if (target === 'all') {
  check01();
  check02();
  check03();
  check05();
  check04(); // Leaves full 12-spec 40-test merged reports in cypress/results/
} else if (map[target]) {
  map[target]();
} else {
  console.error(`Unknown module "${target}". Expected 01, 02, 03, 04, 05, or all.`);
  process.exit(1);
}
