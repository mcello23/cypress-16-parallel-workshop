import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'cypress';

export default defineConfig({
  video: false,
  screenshotOnRunFailure: true,
  trashAssetsBeforeRuns: true,
  defaultCommandTimeout: 6000,
  // Cypress 16 config split: public values in `expose`, secrets in `env`
  expose: {
    apiBase: 'http://127.0.0.1:4310/api',
    appName: 'OpsLedger',
  },
  env: {
    auditSigningSecret: 'opsledger-parallel-hmac-2026',
  },
  // Worker-safe hashed JUnit XML so parallel workers never overwrite each other
  reporter: 'mocha-junit-reporter',
  reporterOptions: {
    mochaFile: 'cypress/results/junit-[hash].xml',
    toConsole: false,
  },
  e2e: {
    baseUrl: 'http://127.0.0.1:4310',
    specPattern: 'cypress/e2e/**/*.cy.ts',
    supportFile: 'cypress/support/e2e.ts',
    setupNodeEvents(on, config) {
      const resultsDir = path.join(config.projectRoot, 'cypress', 'results');
      const workerTag = config.workerIndex === null || config.workerIndex === undefined
        ? 'serial'
        : `w${config.workerIndex}`;

      // before:run fires ONCE on worker 0 before any worker starts a spec
      on('before:run', () => {
        fs.mkdirSync(resultsDir, { recursive: true });
        console.log(`[plugin] before:run fired on worker ${config.workerIndex ?? 'serial'}`);
      });

      // after:spec runs inside the specific worker Node process executing that spec
      on('after:spec', (spec, results) => {
        fs.mkdirSync(resultsDir, { recursive: true });
        const workerFile = path.join(resultsDir, `timings-${workerTag}.jsonl`);
        const entry = {
          workerIndex: config.workerIndex ?? null,
          envWorkerIndex: process.env.CYPRESS_WORKER_INDEX ?? null,
          spec: spec.relative,
          tests: results?.stats?.tests ?? 0,
          passes: results?.stats?.passes ?? 0,
          failures: results?.stats?.failures ?? 0,
          durationMs: results?.stats?.duration ?? 0,
        };
        fs.appendFileSync(workerFile, `${JSON.stringify(entry)}\n`, 'utf8');
      });

      // after:run fires ONCE on worker 0 with merged results.runs from ALL workers
      on('after:run', (results) => {
        if (results && 'totalTests' in results) {
          fs.mkdirSync(resultsDir, { recursive: true });
          const summaryPath = path.join(resultsDir, 'parallel-run-summary.json');
          const summary = {
            cypressVersion: results.cypressVersion,
            browserName: results.browserName,
            browserVersion: results.browserVersion,
            totalSuites: results.totalSuites,
            totalTests: results.totalTests,
            totalPassed: results.totalPassed,
            totalFailed: results.totalFailed,
            totalDurationMs: results.totalDuration,
            runsCount: results.runs?.length ?? 0,
            specs: (results.runs ?? []).map((r) => ({
              spec: r.spec.relative,
              tests: r.stats.tests,
              passes: r.stats.passes,
              failures: r.stats.failures,
              durationMs: r.stats.duration,
            })),
          };
          fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), 'utf8');
          console.log(
            `[plugin] after:run merged totalTests = ${results.totalTests} runs = ${results.runs?.length ?? 0}`
          );
        }
      });

      on('task', {
        getNodeWorkerInfo() {
          return {
            configWorkerIndex: config.workerIndex ?? null,
            envWorkerIndex: process.env.CYPRESS_WORKER_INDEX ?? null,
            pid: process.pid,
          };
        },
      });

      return config;
    },
  },
});
