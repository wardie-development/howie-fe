import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../howie/', import.meta.url));
const base = process.env.BASE_URL || 'http://localhost:3000';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname))
  throw new Error('Isolated localhost only.');
async function request(path, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: {
      origin: new URL(base).origin,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { response, data: await response.json().catch(() => null) };
}
function shell(code, args) {
  return execFileSync(
    root + 'venv/bin/python',
    [
      'manage.py',
      'shell',
      '--settings=core.portal_dev_settings',
      '-c',
      "import os,json;values=json.loads(os.environ['BILLING_TEST_ARGS']);" + code,
    ],
    { cwd: root, stdio: 'pipe', env: { ...process.env, BILLING_TEST_ARGS: JSON.stringify(args) } },
  ).toString();
}
test('Billing BFF preserves tenant isolation, financial snapshots and internal-only simulation', async () => {
  const stamp = Date.now();
  const account = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Billing owner',
      company_name: 'Billing integration',
      email: `billing-${stamp}@example.test`,
      password: 'Billing-Integration#92743',
    },
  });
  assert.equal(account.response.status, 201, JSON.stringify(account.data));
  const cookie = account.response.headers.get('set-cookie').split(';')[0];
  shell(
    'from apps.company.models import Company;from apps.billingmanager import services as s;from unittest.mock import patch;from datetime import date;company=Company.objects.get(pk=values[0]);company.portal_access=\'approved\';company.legacy_portal_access=True;company.save();exec(\'with patch("apps.billingmanager.services.today",return_value=date(2026,10,1)):\\n plan=s.create_plan(company);plan.items.filter(kind="monthly").update(unit_price=100);s.activate_plan(plan.pk)\\nwith patch("apps.billingmanager.services.today",return_value=date(2026,11,2)):\\n s.generate_company_period(company,date(2026,10,1))\')',
    [account.data.company.id],
  );
  const summary = await request('/api/billing/summary', { cookie });
  assert.equal(summary.response.status, 200, JSON.stringify(summary.data));
  assert.equal(summary.data.plan.name, 'Plano Better');
  assert.equal(summary.data.score.value, 500);
  assert.equal(summary.data.payment_available, false);
  assert.doesNotMatch(
    JSON.stringify(summary.data),
    /better_simulation|payment_backend|input_tokens|output_tokens/,
  );
  const invoices = await request('/api/billing/invoices', { cookie });
  assert.equal(invoices.response.status, 200);
  assert.equal(invoices.data.count, 1);
  const id = invoices.data.results[0].id;
  const detail = await request(`/api/billing/invoices/${id}`, { cookie });
  assert.equal(detail.response.status, 200);
  assert.equal(detail.data.total, '100.00');
  assert.equal(detail.data.items[0].total, '100.00');
  assert.equal((await request('/api/billing/invoices?status=paid', { cookie })).data.count, 0);
  assert.equal(
    (await request('/api/billing/invoices', { method: 'POST', body: { total: 1 }, cookie }))
      .response.status,
    405,
  );
  assert.equal(
    (await request('/api/billing/payments', { method: 'POST', body: { invoice: id }, cookie }))
      .response.status,
    404,
  );
  const guest = await request(`/api/billing/invoices/${id}`);
  assert.equal(guest.response.status, 401);
  const other = await request('/api/auth/register', {
    method: 'POST',
    body: {
      name: 'Other billing',
      company_name: 'Other account',
      email: `billing-other-${stamp}@example.test`,
      password: 'Auxiliar!82653190',
    },
  });
  assert.equal(other.response.status, 201, JSON.stringify(other.data));
  const otherCookie = other.response.headers.get('set-cookie').split(';')[0];
  shell(
    "from apps.company.models import Company;Company.objects.filter(pk=values[0]).update(portal_access='approved',legacy_portal_access=True)",
    [other.data.company.id],
  );
  assert.equal(
    (await request(`/api/billing/invoices/${id}`, { cookie: otherCookie })).response.status,
    404,
  );
  const html = await (await fetch(base + '/app/plano', { headers: { cookie } })).text();
  assert.match(html, /Plano e faturas/);
  assert.doesNotMatch(html, /Better Simulação/);
});
