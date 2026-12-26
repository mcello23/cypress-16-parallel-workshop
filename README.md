# Cypress 16.7.0 Native Parallelization Workshop (`--workers` & `--shard`, Zero Cloud)

Runnable companion repository for the **Cypress 16.7 Parallelization: Workers, Shards & Offline CI** course and deep-dive benchmarks by **Marcelo Costa** (Lead QA Automation Engineer & Cypress Ambassador).

- **Interactive 5-Module Course:** https://www.marcelo-costa.com/courses/cypress-parallel
- **Deep-Dive Article & Benchmarks vs Playwright 1.66.1:** https://www.marcelo-costa.com/blog/cypress-parallel-workers-shards-without-cloud
- **YouTube Course Playlist (5 Modules + Benchmark Deep Dive):** https://www.youtube.com/playlist?list=PLdOA7QiM_HL0


### Course Video Episodes (YouTube)

| Module | Episode | Duration | Watch |
| --- | --- | --- | --- |
| Module 01 | Single-Machine Parallelism with --workers & Memory Tuning | `2:36` | https://www.youtube.com/watch?v=G8HjAqnUJPc |
| Module 02 | Worker-Safe Isolation: workerIndex, downloadsFolder & setupNodeEvents | `2:22` | https://www.youtube.com/watch?v=Yg_TvBIdl64 |
| Module 03 | Deterministic Multi-Machine Sharding & Hybrid --shard + --workers | `2:16` | https://www.youtube.com/watch?v=fGLj21SBvgU |
| Module 04 | 100% Air-Gapped Offline Execution & Hashed Report Merging | `2:29` | https://www.youtube.com/watch?v=96q1Jiq0Guw |
| Module 05 | Production GitHub Actions Matrix & Azure DevOps Parallel Pipelines | `2:22` | https://www.youtube.com/watch?v=QB7jrwMnxSk |
| Deep Dive | Cypress 16.7 Native Parallel vs Playwright 1.66.1 Benchmarks | `3:59` | https://www.youtube.com/watch?v=shyMNtp-IAs |

---

## What this repository demonstrates

Cypress `16.7.0` ships built-in parallel spec execution directly inside `cypress run` — no Cypress Cloud account, no record key, no coordinator server, and no third-party split plugin required:

```text
--workers <n>            → runs specs across n Cypress processes on ONE machine (dynamic shared queue)
--shard <index>/<total>  → runs one deterministic 1-indexed round-robin share across CI machines
--shard 1/4 --workers 2  → hybrid mode (4 CI runners × 2 workers = 8 parallel browser streams)
```

This repository includes:
1. **OpsLedger (`app/server.mjs` on `:4310`)** — zero-external-dependency Node HTTP app with multi-tenant worker state (`qa-w0@demo.local`, `qa-w1@demo.local`, `qa-serial@demo.local`), orders CRUD, batch import, CSV file download (`orders-export.csv`), HMAC-signed audit ledger, SLA alerts, quarterly invoice rollups, and accessible roving-tabindex ARIA tabs + native `<dialog>`.
2. **12 TypeScript E2E Specs (40 tests total)** — 10 standard 3-test specs + 2 heavier 5-test specs (`04-bulk-orders.cy.ts` and `09-audit-ledger.cy.ts`) using Cypress 16 `Cypress.expose()` / `cy.env()`, honest `cy.session()` validation against `/api/me`, `cy.getByRole()`, and `cy.press()`.
3. **Worker Isolation Patterns (`cypress/support/e2e.ts` & `cypress.config.ts`)** — `Cypress.config('workerIndex')`, `config.workerIndex`, `process.env.CYPRESS_WORKER_INDEX`, automatic `downloadsFolder/worker-<n>` isolation, hashed `junit-[hash].xml` reports, and multi-process `setupNodeEvents` (`before:run` / `after:spec` / `after:run`).
4. **100% Air-Gapped Offline Execution (`scripts/run-parallel.mjs --offline`)** — proves zero external egress by routing outbound HTTP/HTTPS to a dead local port (`127.0.0.1:9`) while running `--workers 4` and merging JUnit XML + offline HTML reports locally.
5. **Production CI Pipelines** — copy-paste **GitHub Actions** (`.github/workflows/cypress-parallel.yml`) and **Azure DevOps** (`azure-pipelines.yml`) configurations.

---

## Quickstart

```bash
git clone https://github.com/mcello23/cypress-16-parallel-workshop.git
cd cypress-16-parallel-workshop
npm install
npx cypress verify
```

### Run the 12 specs (40 tests) across parallel modes

```bash
# 1. Single-machine parallel across 4 workers (auto-boots OpsLedger on :4310)
npm run test:workers

# 2. Hybrid multi-machine sharding + workers (2 shards × 2 workers)
npm run test:shard:1
npm run test:shard:2

# 3. 100% air-gapped offline proof (dead outbound proxy 127.0.0.1:9) + offline report merge
npm run test:offline
npm run reports:merge
```

### Verify each course module step by step

```bash
npm run check:01   # Module 01: Single-machine --workers 4 & worker timing logs
npm run check:02   # Module 02: workerIndex tenant isolation & worker-<n>/orders-export.csv
npm run check:03   # Module 03: Deterministic --shard 1/2 vs 2/2 round-robin split (0 overlap)
npm run check:04   # Module 04: 100% offline 12-spec (40-test) run + merged JUnit XML & HTML report
npm run check:05   # Module 05: Strict TypeScript + GitHub Actions & Azure DevOps YAML validation
npm run verify:all # Run all 5 module checkpoints end-to-end
```

---

## Worker Isolation Cheat Sheet (Cypress 16.7.0)

| Context | How to read worker index | Serial (`--workers` omitted) |
| --- | --- | --- |
| Browser spec / `cypress/support/*` | `Cypress.config('workerIndex')` | `null` (`number` `0..n-1` in parallel) |
| `setupNodeEvents(on, config)` | `config.workerIndex` | `null` (`number` `0..n-1` in parallel) |
| Custom reporter / child Node process | `process.env.CYPRESS_WORKER_INDEX` | `undefined` (`string` `'0'..'n-1'`) |

```text
setupNodeEvents              → runs in EVERY worker (separate Node process, zero shared JS memory)
before:run                   → runs ONCE on worker 0 before any spec starts
before:spec / cy.task / after:spec → runs inside the worker executing that spec
after:run                    → runs ONCE on worker 0 with merged results.runs from ALL workers
cy.session()                 → cached per worker
downloadsFolder              → cypress/downloads/worker-<n> automatically when --workers >= 2
```

---

## License

MIT © [Marcelo Costa](https://www.marcelo-costa.com)
