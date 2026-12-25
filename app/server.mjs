#!/usr/bin/env node
/**
 * OpsLedger — Zero-dependency local Node.js application under test (:4310)
 *
 * Designed specifically for testing & benchmarking Cypress 16.7.0 parallel execution:
 * - Multi-tenant state keyed by account email (`qa-w0@demo.local`, `qa-w1@demo.local`, etc.)
 *   so parallel workers using `Cypress.config('workerIndex')` never step on each other's rows,
 *   while shared accounts intentionally share state so learners can observe parallel collisions.
 * - Realistic 60–110 ms API latency on search/bulk endpoints, CSV export download
 *   (`orders-export.csv`), audit ledger, SLA alert acknowledgement, quarterly invoice summary,
 *   and semantic ARIA tabs + native modal dialog for `cy.getByRole()` and `cy.press()`.
 */

import crypto from 'node:crypto';
import http from 'node:http';
import { URL } from 'node:url';

const PORT = Number(process.env.PORT || 4310);
const HOST = process.env.HOST || '127.0.0.1';
const SIGNING_SECRET = 'opsledger-parallel-hmac-2026';

const sessions = new Map();
const tenants = new Map();

function seedTenant(email) {
  const bucket = email.toLowerCase().trim();
  const baseOrders = [
    {
      id: 'ORD-1001',
      customer: 'Ada Lovelace',
      item: 'Analytical Engine Rack',
      amount: 4800,
      status: 'Approved',
      quarter: 'Q4',
    },
    {
      id: 'ORD-1002',
      customer: 'Grace Hopper',
      item: 'Compiler Telemetry License',
      amount: 3200,
      status: 'Pending',
      quarter: 'Q4',
    },
    {
      id: 'ORD-1003',
      customer: 'Margaret Hamilton',
      item: 'Flight Guidance Failover Kit',
      amount: 6450,
      status: 'Approved',
      quarter: 'Q4',
    },
    {
      id: 'ORD-1004',
      customer: 'Katherine Johnson',
      item: 'Orbital Trajectory Compute Node',
      amount: 5150,
      status: 'Overdue',
      quarter: 'Q3',
    },
  ];
  const state = {
    email: bucket,
    role: bucket.startsWith('viewer') ? 'viewer' : 'lead',
    slaAcknowledged: false,
    settings: {
      timezone: 'Europe/Madrid',
      webhookRetries: 3,
      strictAudit: true,
    },
    orders: baseOrders,
    audit: [
      { id: 'AUD-01', actor: bucket, action: 'SEED_LEDGER', detail: 'Initialized 4 baseline orders', ts: '2026-12-23T09:00:00Z' },
      { id: 'AUD-02', actor: 'system@opsledger.local', action: 'VERIFY_SIGNATURE', detail: 'HMAC ledger integrity check passed', ts: '2026-12-23T09:05:00Z' },
      { id: 'AUD-03', actor: bucket, action: 'APPROVE_ORDER', detail: 'Approved ORD-1001 (Ada Lovelace)', ts: '2026-12-23T09:12:00Z' },
      { id: 'AUD-04', actor: bucket, action: 'APPROVE_ORDER', detail: 'Approved ORD-1003 (Margaret Hamilton)', ts: '2026-12-23T09:18:00Z' },
      { id: 'AUD-05', actor: 'sla-monitor@opsledger.local', action: 'FLAG_OVERDUE', detail: 'ORD-1004 exceeded 14-day SLA threshold', ts: '2026-12-23T09:30:00Z' },
      { id: 'AUD-06', actor: bucket, action: 'EXPORT_READY', detail: 'Prepared CSV snapshot stream', ts: '2026-12-23T09:45:00Z' },
    ],
  };
  tenants.set(bucket, state);
  return state;
}

function getTenant(email) {
  const key = (email || 'qa-serial@demo.local').toLowerCase().trim();
  return tenants.get(key) || seedTenant(key);
}

function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

function getAuthUser(req) {
  const cookies = parseCookies(req);
  const token = cookies.ops_session || req.headers['x-ops-token'];
  if (!token || !sessions.has(token)) return null;
  return sessions.get(token);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) reject(new Error('Payload too large'));
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (err) {
        reject(err);
      }
    });
  });
}

function sendJson(res, status, payload, extraHeaders = {}) {
  const data = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(data);
}

const delay = (ms) => new Promise((r) => setTimeout(r, ms));

const APP_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>OpsLedger — Parallel E2E Testbed</title>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0f141b;
      --panel: #171f2a;
      --line: #2a3545;
      --ink: #eef2f7;
      --muted: #9aa7b8;
      --teal: #2dd4bf;
      --amber: #f59e0b;
      --pass: #34d399;
      --danger: #f87171;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.45;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 24px;
      background: var(--panel);
      border-bottom: 1px solid var(--line);
    }
    .brand { font-weight: 800; letter-spacing: -0.02em; font-size: 18px; }
    .brand span { color: var(--teal); }
    nav.main-nav { display: flex; gap: 10px; align-items: center; }
    button, input, select {
      font: inherit;
      color: var(--ink);
      background: #101720;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 8px 12px;
    }
    button { cursor: pointer; font-weight: 600; }
    button.primary { background: var(--teal); color: #081217; border-color: transparent; }
    button:focus-visible, input:focus-visible, select:focus-visible, [role="tab"]:focus-visible {
      outline: 2px solid var(--amber);
      outline-offset: 2px;
    }
    main { max-width: 1120px; margin: 0 auto; padding: 24px; }
    .card {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 20px;
      margin-bottom: 18px;
    }
    .toolbar { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--line); }
    th { color: var(--muted); font-size: 13px; text-transform: uppercase; }
    .badge {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
    }
    .badge.Approved { background: rgba(52, 211, 153, 0.16); color: var(--pass); }
    .badge.Pending { background: rgba(245, 158, 11, 0.16); color: var(--amber); }
    .badge.Overdue { background: rgba(248, 113, 113, 0.16); color: var(--danger); }
    .alert-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      background: rgba(245, 158, 11, 0.13);
      border: 1px solid var(--amber);
      border-radius: 10px;
      padding: 12px 16px;
      margin-bottom: 16px;
    }
    .tablist { display: flex; gap: 8px; border-bottom: 1px solid var(--line); padding-bottom: 10px; margin-bottom: 16px; }
    [role="tab"][aria-selected="true"] { background: var(--teal); color: #081217; border-color: transparent; }
    .stats-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 18px; }
    .stat-box { background: #111822; border: 1px solid var(--line); border-radius: 10px; padding: 14px; }
    .stat-box small { color: var(--muted); display: block; }
    .stat-box strong { font-size: 22px; }
    dialog {
      background: var(--panel);
      color: var(--ink);
      border: 1px solid var(--teal);
      border-radius: 12px;
      padding: 22px;
      max-width: 440px;
      width: 100%;
    }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
  <header>
    <div class="brand">Ops<span>Ledger</span></div>
    <nav class="main-nav" aria-label="Workspace navigation" id="authed-nav" hidden>
      <button type="button" data-view="orders" aria-current="page">Orders</button>
      <button type="button" data-view="audit">Audit Ledger</button>
      <button type="button" data-view="invoices">Invoices</button>
      <button type="button" data-view="settings">Settings</button>
      <button type="button" id="open-shortcut-btn">Quick Note</button>
      <span id="current-user-pill" data-testid="active-tenant" style="color:var(--teal);font-family:monospace;font-size:13px"></span>
      <button type="button" id="logout-btn">Sign Out</button>
    </nav>
  </header>

  <main>
    <section id="login-section" class="card" aria-labelledby="login-heading">
      <h1 id="login-heading">Sign in to OpsLedger</h1>
      <p style="color:var(--muted)">Use worker-scoped credentials (e.g. <code>qa-w0@demo.local</code>) so parallel workers isolate backend state.</p>
      <form id="login-form" style="display:grid;gap:12px;max-width:380px">
        <label>Email
          <input id="login-email" name="email" type="email" required value="qa-serial@demo.local" style="width:100%;margin-top:4px" />
        </label>
        <label>Password
          <input id="login-password" name="password" type="password" required value="cypress16-parallel" style="width:100%;margin-top:4px" />
        </label>
        <button type="submit" class="primary">Sign In</button>
        <p id="login-error" role="alert" style="color:var(--danger);margin:0" hidden></p>
      </form>
    </section>

    <div id="workspace-shell" hidden>
      <section id="sla-banner" class="alert-banner" aria-label="SLA overdue alert">
        <span><strong>SLA Alert:</strong> 1 order (<code>ORD-1004</code>) has exceeded its 14-day approval window.</span>
        <button type="button" id="ack-sla-btn">Acknowledge SLA</button>
      </section>

      <section id="view-orders" aria-labelledby="orders-heading">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
          <h1 id="orders-heading" style="margin:0">Orders Dashboard</h1>
          <div style="display:flex;gap:10px">
            <a href="/api/orders/export.csv" download="orders-export.csv" id="export-csv-link" class="button" style="text-decoration:none;background:#101720;border:1px solid var(--line);padding:8px 14px;border-radius:8px;color:var(--teal);font-weight:700">Export CSV</a>
          </div>
        </div>

        <div class="stats-row">
          <div class="stat-box"><small>Total Orders</small><strong data-testid="total-orders-count">0</strong></div>
          <div class="stat-box"><small>Approved Value</small><strong data-testid="approved-ledger-sum">$0</strong></div>
          <div class="stat-box"><small>Tenant Role</small><strong data-testid="tenant-role-label">lead</strong></div>
        </div>

        <div class="card">
          <div class="toolbar">
            <label>Search
              <input type="search" id="search-input" placeholder="Customer or item..." aria-label="Search orders" />
            </label>
            <label>Status
              <select id="status-filter" aria-label="Filter by status">
                <option value="ALL">All statuses</option>
                <option value="Approved">Approved</option>
                <option value="Pending">Pending</option>
                <option value="Overdue">Overdue</option>
              </select>
            </label>
            <button type="button" id="reset-filters-btn">Reset Filters</button>
          </div>

          <table aria-label="Orders ledger">
            <thead>
              <tr><th>ID</th><th>Customer</th><th>Item</th><th>Amount</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody id="orders-tbody"></tbody>
          </table>
        </div>

        <div class="card" id="create-order-card">
          <h2 style="margin-top:0;font-size:18px">Create Order</h2>
          <form id="create-order-form" class="toolbar">
            <input type="text" id="new-customer" placeholder="Customer name" aria-label="Customer name" required />
            <input type="text" id="new-item" placeholder="Item description" aria-label="Item description" required />
            <input type="number" id="new-amount" placeholder="Amount USD" aria-label="Amount USD" min="1" required value="1250" />
            <button type="submit" class="primary" id="create-order-btn">Create Order</button>
          </form>
          <div style="margin-top:10px;display:flex;gap:10px;align-items:center">
            <button type="button" id="bulk-seed-btn">Import 3 Batch Orders</button>
            <button type="button" id="reset-tenant-btn">Reset Tenant Ledger</button>
            <span id="orders-status-msg" role="status" style="color:var(--pass)"></span>
          </div>
        </div>
      </section>

      <section id="view-audit" class="card" aria-labelledby="audit-heading" hidden>
        <h1 id="audit-heading" style="margin-top:0">Audit Ledger</h1>
        <div class="toolbar">
          <input type="search" id="audit-filter" placeholder="Filter audit action..." aria-label="Filter audit action" />
          <button type="button" id="audit-page-1" aria-pressed="true">Page 1</button>
          <button type="button" id="audit-page-2" aria-pressed="false">Page 2</button>
          <button type="button" id="verify-hmac-btn" class="primary">Verify HMAC Signature</button>
          <span id="hmac-result" data-testid="hmac-status"></span>
        </div>
        <ul id="audit-list" data-testid="audit-list" style="padding-left:18px"></ul>
      </section>

      <section id="view-invoices" class="card" aria-labelledby="invoices-heading" hidden>
        <h1 id="invoices-heading" style="margin-top:0">Quarterly Invoice Rollup</h1>
        <div id="invoices-summary" data-testid="invoices-summary"></div>
      </section>

      <section id="view-settings" class="card" aria-labelledby="settings-heading" hidden>
        <h1 id="settings-heading" style="margin-top:0">Workspace Settings</h1>
        <div class="tablist" role="tablist" aria-label="Settings sections">
          <button type="button" role="tab" id="tab-general" aria-selected="true" aria-controls="panel-general" tabindex="0">General</button>
          <button type="button" role="tab" id="tab-webhooks" aria-selected="false" aria-controls="panel-webhooks" tabindex="-1">Webhooks</button>
          <button type="button" role="tab" id="tab-security" aria-selected="false" aria-controls="panel-security" tabindex="-1">Security</button>
        </div>
        <div id="panel-general" role="tabpanel" aria-labelledby="tab-general">
          <label>Workspace Timezone
            <select id="timezone-select" aria-label="Workspace Timezone">
              <option value="Europe/Madrid">Europe/Madrid</option>
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York</option>
            </select>
          </label>
          <button type="button" id="save-settings-btn" class="primary" style="margin-left:10px">Save Settings</button>
          <span id="settings-saved-msg" role="status" style="margin-left:10px;color:var(--pass)"></span>
        </div>
        <div id="panel-webhooks" role="tabpanel" aria-labelledby="tab-webhooks" hidden>
          <p data-testid="webhooks-copy">Retry policy: <strong>3 attempts</strong> with exponential backoff across shard runners.</p>
        </div>
        <div id="panel-security" role="tabpanel" aria-labelledby="tab-security" hidden>
          <p data-testid="security-copy">Strict audit mode active. Every ledger mutation records worker tenant attribution.</p>
        </div>
      </section>
    </div>

    <dialog id="quick-note-dialog" aria-labelledby="dialog-title">
      <h2 id="dialog-title" style="margin-top:0">Log Operator Note</h2>
      <form id="quick-note-form" style="display:grid;gap:12px">
        <label>Operator Note
          <input type="text" id="note-text" required placeholder="Shard checkpoint verified" style="width:100%;margin-top:4px" />
        </label>
        <div style="display:flex;gap:10px;justify-content:flex-end">
          <button type="button" id="close-dialog-btn">Cancel</button>
          <button type="submit" class="primary">Save Note</button>
        </div>
      </form>
    </dialog>
  </main>

  <script>
    let currentUser = null;
    let allOrders = [];
    let allAudit = [];
    let auditPage = 1;

    const $ = (s) => document.querySelector(s);
    const $$ = (s) => [...document.querySelectorAll(s)];

    async function api(path, opts = {}) {
      const res = await fetch(path, {
        headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
        ...opts,
      });
      if (res.status === 401) {
        showLoggedOut();
        return null;
      }
      return res;
    }

    function showLoggedOut() {
      currentUser = null;
      $('#login-section').hidden = false;
      $('#workspace-shell').hidden = true;
      $('#authed-nav').hidden = true;
    }

    async function bootAuthed() {
      const meRes = await fetch('/api/me');
      if (!meRes.ok) {
        showLoggedOut();
        return;
      }
      currentUser = await meRes.json();
      $('#login-section').hidden = true;
      $('#workspace-shell').hidden = false;
      $('#authed-nav').hidden = false;
      $('#current-user-pill').textContent = currentUser.email;
      $('[data-testid="tenant-role-label"]').textContent = currentUser.role;
      $('#sla-banner').hidden = Boolean(currentUser.slaAcknowledged);
      $('#create-order-card').hidden = currentUser.role === 'viewer';
      $('#timezone-select').value = currentUser.settings.timezone;
      await refreshOrders();
    }

    async function refreshOrders() {
      const q = encodeURIComponent($('#search-input').value.trim());
      const st = encodeURIComponent($('#status-filter').value);
      const res = await api('/api/orders?q=' + q + '&status=' + st);
      if (!res || !currentUser) return;
      const role = currentUser.role;
      const data = await res.json();
      if (!currentUser) return;
      allOrders = data.orders;
      $('[data-testid="total-orders-count"]').textContent = String(data.totalCount);
      $('[data-testid="approved-ledger-sum"]').textContent = '$' + data.approvedSum.toLocaleString('en-US');

      const tbody = $('#orders-tbody');
      tbody.innerHTML = '';
      for (const ord of allOrders) {
        const tr = document.createElement('tr');
        tr.dataset.testid = 'order-row';
        tr.innerHTML =
          '<td><code>' + ord.id + '</code></td>' +
          '<td data-testid="order-customer">' + ord.customer + '</td>' +
          '<td>' + ord.item + '</td>' +
          '<td>$' + ord.amount.toLocaleString('en-US') + '</td>' +
          '<td><span class="badge ' + ord.status + '" data-testid="order-status">' + ord.status + '</span></td>' +
          '<td>' + (ord.status !== 'Approved' && role !== 'viewer'
            ? '<button type="button" data-approve="' + ord.id + '">Approve</button>'
            : '<span style="color:var(--muted)">Locked</span>') + '</td>';
        tbody.appendChild(tr);
      }
    }

    async function refreshAudit() {
      const res = await api('/api/audit');
      if (!res) return;
      const data = await res.json();
      allAudit = data.entries;
      renderAuditList();
    }

    function renderAuditList() {
      const term = $('#audit-filter').value.trim().toLowerCase();
      const filtered = allAudit.filter((e) => !term || e.action.toLowerCase().includes(term) || e.detail.toLowerCase().includes(term));
      const slice = filtered.slice((auditPage - 1) * 4, auditPage * 4);
      const ul = $('#audit-list');
      ul.innerHTML = slice.map((e) => '<li><code>' + e.id + '</code> · <strong>' + e.action + '</strong> — ' + e.detail + '</li>').join('');
    }

    async function refreshInvoices() {
      const res = await api('/api/invoices/summary');
      if (!res) return;
      const d = await res.json();
      $('#invoices-summary').innerHTML =
        '<p data-testid="q4-total">Q4 Rollup: <strong>$' + d.q4Total.toLocaleString('en-US') + '</strong> (' + d.q4Count + ' orders)</p>' +
        '<p data-testid="q3-total">Q3 Rollup: <strong>$' + d.q3Total.toLocaleString('en-US') + '</strong> (' + d.q3Count + ' orders)</p>' +
        '<p data-testid="net-collectible">Net Collectible: <strong>$' + d.grandTotal.toLocaleString('en-US') + '</strong></p>';
    }

    $('#login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      $('#login-error').hidden = true;
      const email = $('#login-email').value;
      const password = $('#login-password').value;
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const err = await res.json();
        $('#login-error').textContent = err.error || 'Authentication failed';
        $('#login-error').hidden = false;
        return;
      }
      await bootAuthed();
    });

    $('#logout-btn').addEventListener('click', async () => {
      await fetch('/api/logout', { method: 'POST' });
      showLoggedOut();
    });

    $('#search-input').addEventListener('input', () => refreshOrders());
    $('#status-filter').addEventListener('change', () => refreshOrders());
    $('#reset-filters-btn').addEventListener('click', () => {
      $('#search-input').value = '';
      $('#status-filter').value = 'ALL';
      refreshOrders();
    });

    $('#orders-tbody').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-approve]');
      if (!btn) return;
      await api('/api/orders/' + btn.dataset.approve + '/approve', { method: 'POST' });
      $('#orders-status-msg').textContent = 'Approved ' + btn.dataset.approve;
      await refreshOrders();
    });

    $('#create-order-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const customer = $('#new-customer').value.trim();
      const item = $('#new-item').value.trim();
      const amount = Number($('#new-amount').value);
      const res = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({ customer, item, amount }),
      });
      if (res && res.ok) {
        const created = await res.json();
        $('#new-customer').value = '';
        $('#new-item').value = '';
        $('#orders-status-msg').textContent = 'Created ' + created.id;
        await refreshOrders();
      }
    });

    $('#bulk-seed-btn').addEventListener('click', async () => {
      const res = await api('/api/orders/bulk', { method: 'POST' });
      if (res && res.ok) {
        const d = await res.json();
        $('#orders-status-msg').textContent = 'Imported ' + d.added + ' batch orders';
        await refreshOrders();
      }
    });

    $('#reset-tenant-btn').addEventListener('click', async () => {
      await api('/api/tenant/reset', { method: 'POST' });
      $('#orders-status-msg').textContent = 'Tenant reset complete';
      await bootAuthed();
    });

    $('#ack-sla-btn').addEventListener('click', async () => {
      await api('/api/sla/ack', { method: 'POST' });
      $('#sla-banner').hidden = true;
    });

    $$('nav.main-nav [data-view]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = btn.dataset.view;
        $$('nav.main-nav [data-view]').forEach((b) => b.removeAttribute('aria-current'));
        btn.setAttribute('aria-current', 'page');
        ['orders', 'audit', 'invoices', 'settings'].forEach((v) => {
          $('#view-' + v).hidden = v !== target;
        });
        if (target === 'audit') await refreshAudit();
        if (target === 'invoices') await refreshInvoices();
      });
    });

    $('#audit-filter').addEventListener('input', () => { auditPage = 1; renderAuditList(); });
    $('#audit-page-1').addEventListener('click', () => {
      auditPage = 1;
      $('#audit-page-1').setAttribute('aria-pressed', 'true');
      $('#audit-page-2').setAttribute('aria-pressed', 'false');
      renderAuditList();
    });
    $('#audit-page-2').addEventListener('click', () => {
      auditPage = 2;
      $('#audit-page-1').setAttribute('aria-pressed', 'false');
      $('#audit-page-2').setAttribute('aria-pressed', 'true');
      renderAuditList();
    });
    $('#verify-hmac-btn').addEventListener('click', async () => {
      const res = await api('/api/audit/verify');
      if (res && res.ok) {
        const d = await res.json();
        $('#hmac-result').textContent = 'Verified (' + d.digest.slice(0, 10) + ')';
      }
    });

    // Accessible roving-tabindex ARIA tabs (supports click + ArrowRight / ArrowLeft)
    const tabs = $$('[role="tab"]');
    function activateTab(nextTab) {
      tabs.forEach((t) => {
        const active = t === nextTab;
        t.setAttribute('aria-selected', String(active));
        t.tabIndex = active ? 0 : -1;
        $('#' + t.getAttribute('aria-controls')).hidden = !active;
      });
      nextTab.focus();
    }
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => activateTab(tab));
      tab.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          activateTab(tabs[(idx + 1) % tabs.length]);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          activateTab(tabs[(idx - 1 + tabs.length) % tabs.length]);
        }
      });
    });

    $('#save-settings-btn').addEventListener('click', async () => {
      const tz = $('#timezone-select').value;
      await api('/api/settings', { method: 'POST', body: JSON.stringify({ timezone: tz }) });
      $('#settings-saved-msg').textContent = 'Saved (' + tz + ')';
    });

    const dlg = $('#quick-note-dialog');
    $('#open-shortcut-btn').addEventListener('click', () => dlg.showModal());
    $('#close-dialog-btn').addEventListener('click', () => dlg.close());
    $('#quick-note-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const note = $('#note-text').value.trim();
      await api('/api/audit/note', { method: 'POST', body: JSON.stringify({ note }) });
      $('#note-text').value = '';
      dlg.close();
      $('#orders-status-msg').textContent = 'Logged note: ' + note;
    });

    bootAuthed();
  </script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);
    const pathname = url.pathname;

    if (req.method === 'GET' && (pathname === '/health' || pathname === '/api/health')) {
      return sendJson(res, 200, { ok: true, service: 'OpsLedger', port: PORT });
    }

    if (req.method === 'POST' && pathname === '/api/login') {
      const { email, password } = await readJson(req);
      if (!email || password !== 'cypress16-parallel') {
        return sendJson(res, 401, { error: 'Invalid credentials' });
      }
      const tenant = getTenant(email);
      const token = crypto.randomBytes(18).toString('hex');
      sessions.set(token, tenant.email);
      return sendJson(
        res,
        200,
        { ok: true, email: tenant.email, role: tenant.role, token },
        { 'Set-Cookie': `ops_session=${token}; Path=/; HttpOnly; SameSite=Lax` }
      );
    }

    if (req.method === 'POST' && pathname === '/api/logout') {
      const cookies = parseCookies(req);
      if (cookies.ops_session) sessions.delete(cookies.ops_session);
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': 'ops_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' }
      );
    }

    if (pathname.startsWith('/api/')) {
      const userEmail = getAuthUser(req);
      if (!userEmail) {
        return sendJson(res, 401, { error: 'Unauthorized session' });
      }
      const tenant = getTenant(userEmail);

      if (req.method === 'GET' && pathname === '/api/me') {
        return sendJson(res, 200, {
          email: tenant.email,
          role: tenant.role,
          slaAcknowledged: tenant.slaAcknowledged,
          settings: tenant.settings,
        });
      }

      if (req.method === 'POST' && pathname === '/api/tenant/reset') {
        const fresh = seedTenant(tenant.email);
        return sendJson(res, 200, { ok: true, count: fresh.orders.length });
      }

      if (req.method === 'GET' && pathname === '/api/orders') {
        await delay(55);
        const q = (url.searchParams.get('q') || '').toLowerCase();
        const status = url.searchParams.get('status') || 'ALL';
        const filtered = tenant.orders.filter((o) => {
          const matchQ = !q || o.customer.toLowerCase().includes(q) || o.item.toLowerCase().includes(q) || o.id.toLowerCase().includes(q);
          const matchStatus = status === 'ALL' || o.status === status;
          return matchQ && matchStatus;
        });
        const approvedSum = tenant.orders
          .filter((o) => o.status === 'Approved')
          .reduce((acc, o) => acc + o.amount, 0);
        return sendJson(res, 200, {
          tenant: tenant.email,
          totalCount: tenant.orders.length,
          approvedSum,
          orders: filtered,
        });
      }

      if (req.method === 'POST' && pathname === '/api/orders') {
        if (tenant.role === 'viewer') {
          return sendJson(res, 403, { error: 'Viewer role cannot create orders' });
        }
        await delay(45);
        const { customer, item, amount } = await readJson(req);
        const nextNum = 1001 + tenant.orders.length;
        const created = {
          id: `ORD-${nextNum}`,
          customer: String(customer || 'Unnamed'),
          item: String(item || 'Standard Node'),
          amount: Number(amount || 1000),
          status: 'Pending',
          quarter: 'Q4',
        };
        tenant.orders.push(created);
        tenant.audit.unshift({
          id: `AUD-${String(tenant.audit.length + 1).padStart(2, '0')}`,
          actor: tenant.email,
          action: 'CREATE_ORDER',
          detail: `Created ${created.id} (${created.customer})`,
          ts: new Date().toISOString(),
        });
        return sendJson(res, 201, created);
      }

      if (req.method === 'POST' && pathname === '/api/orders/bulk') {
        await delay(90);
        const batch = [
          { customer: 'Radia Perlman', item: 'Spanning Tree Switch Fabric', amount: 2900 },
          { customer: 'Barbara Liskov', item: 'Byzantine Quorum Cluster', amount: 4100 },
          { customer: 'Shafi Goldwasser', item: 'Zero-Knowledge Proof HSM', amount: 5600 },
        ];
        for (const row of batch) {
          const id = `ORD-${1001 + tenant.orders.length}`;
          tenant.orders.push({ id, ...row, status: 'Approved', quarter: 'Q4' });
        }
        tenant.audit.unshift({
          id: `AUD-${String(tenant.audit.length + 1).padStart(2, '0')}`,
          actor: tenant.email,
          action: 'BULK_IMPORT',
          detail: 'Imported 3 batch orders',
          ts: new Date().toISOString(),
        });
        return sendJson(res, 201, { ok: true, added: batch.length, totalCount: tenant.orders.length });
      }

      const approveMatch = /^\/api\/orders\/([A-Z0-9-]+)\/approve$/.exec(pathname);
      if (req.method === 'POST' && approveMatch) {
        const order = tenant.orders.find((o) => o.id === approveMatch[1]);
        if (!order) return sendJson(res, 404, { error: 'Order not found' });
        order.status = 'Approved';
        tenant.audit.unshift({
          id: `AUD-${String(tenant.audit.length + 1).padStart(2, '0')}`,
          actor: tenant.email,
          action: 'APPROVE_ORDER',
          detail: `Approved ${order.id} (${order.customer})`,
          ts: new Date().toISOString(),
        });
        return sendJson(res, 200, order);
      }

      if (req.method === 'GET' && pathname === '/api/orders/export.csv') {
        const header = 'id,customer,item,amount,status,tenant';
        const rows = tenant.orders.map(
          (o) => `${o.id},"${o.customer}","${o.item}",${o.amount},${o.status},${tenant.email}`
        );
        const csv = [header, ...rows].join('\n') + '\n';
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="orders-export.csv"',
          'Cache-Control': 'no-store',
        });
        return res.end(csv);
      }

      if (req.method === 'GET' && pathname === '/api/audit') {
        await delay(70);
        return sendJson(res, 200, { entries: tenant.audit });
      }

      if (req.method === 'GET' && pathname === '/api/audit/verify') {
        const secret = req.headers['x-audit-secret'] || SIGNING_SECRET;
        const digest = crypto
          .createHmac('sha256', String(secret))
          .update(JSON.stringify(tenant.orders))
          .digest('hex');
        return sendJson(res, 200, { ok: secret === SIGNING_SECRET, digest, tenant: tenant.email });
      }

      if (req.method === 'POST' && pathname === '/api/audit/note') {
        const { note } = await readJson(req);
        const entry = {
          id: `AUD-${String(tenant.audit.length + 1).padStart(2, '0')}`,
          actor: tenant.email,
          action: 'OPERATOR_NOTE',
          detail: String(note || 'Checkpoint'),
          ts: new Date().toISOString(),
        };
        tenant.audit.unshift(entry);
        return sendJson(res, 201, entry);
      }

      if (req.method === 'POST' && pathname === '/api/sla/ack') {
        tenant.slaAcknowledged = true;
        return sendJson(res, 200, { ok: true, slaAcknowledged: true });
      }

      if (req.method === 'GET' && pathname === '/api/invoices/summary') {
        const q4 = tenant.orders.filter((o) => o.quarter === 'Q4');
        const q3 = tenant.orders.filter((o) => o.quarter === 'Q3');
        const sum = (arr) => arr.reduce((a, b) => a + b.amount, 0);
        return sendJson(res, 200, {
          q4Count: q4.length,
          q4Total: sum(q4),
          q3Count: q3.length,
          q3Total: sum(q3),
          grandTotal: sum(tenant.orders),
        });
      }

      if (req.method === 'POST' && pathname === '/api/settings') {
        const { timezone } = await readJson(req);
        if (timezone) tenant.settings.timezone = String(timezone);
        return sendJson(res, 200, { ok: true, settings: tenant.settings });
      }
    }

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(APP_HTML);
  } catch (err) {
    sendJson(res, 500, { error: err instanceof Error ? err.message : 'Server error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`OpsLedger listening on http://${HOST}:${PORT}`);
});
