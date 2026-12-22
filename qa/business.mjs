import { call, records, seed, current } from './unit.mjs';
import { calculate, csv } from '../src/components/ops/numbers.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
seed();
let passed = 0;
const test = async (label, check) => {
  await check();
  console.log('PASS', ++passed, label);
};
const expect = async (fn, body, status = 200) => {
  const r = await call(fn, body);
  assert.equal(r.status, status, JSON.stringify(r));
  return r.json;
};
const act = (action, data = {}, status = 200) =>
  expect('operatorTools', { tenant_id: 't1', action, ...data }, status);
const createDep = (data, status = 200) =>
  expect(
    'workspaceData',
    {
      model: 'Departure',
      op: 'create',
      args: [{ tenant_id: 't1', experience_id: 'e1', capacity_total: 4, status: 'open', ...data }],
    },
    status,
  );
await test('new tables reject direct app access', () => {
  for (const n of ['GuestQueue', 'GiftVoucher', 'ExpenseLog', 'TeamInvite'])
    assert.deepEqual(JSON.parse(readFileSync('base44/entities/' + n + '.jsonc')).rls, {
      read: false,
      create: false,
      update: false,
      delete: false,
    });
});
await test('no guest directory before opt-in', () => act('directory', { slug: 'example' }, 404));
await test('tenant chooses name and only active experiences shown', async () => {
  await act('settings', { shop_slug: 'example' });
  records.Experience.push({ tenant_id: 't1', status: 'draft', booking_slug: 'draft', title_sl: 'Hidden' });
  const r = await act('directory', { slug: 'example' });
  assert.equal(r.items.length, 1);
  assert.equal(r.items[0].slug, 'qa');
  assert(!JSON.stringify(r).includes('tenant_id'));
});
await test('reject invite by accountant', () =>
  act('invite', { tenant_id: 't2', role: 'staff', email: 'b@example.invalid' }, 403));
await test('tenant cannot promote own plan via generic updates', async () => {
  await expect('workspaceData', {
    model: 'Tenant',
    op: 'update',
    args: ['t1', { plan: 'team', plan_state: 'active', trial_end: '2047', shop_slug: 'malicious' }],
  });
  assert.equal(records.Tenant[0].plan, undefined);
  assert.equal(records.Tenant[0].shop_slug, 'example');
});
const wait = { slug: 'qa', id: 'd1', name: 'Ana', pax: 2, email: 'wait@example.invalid', consent: true };
await test('waiting blocked for available seats', () => act('wait', wait, 409));
records.Departure[0].capacity_remaining = 0;
records.Departure[0].external_reserved = 3;
await test('sold out departure returned without customer data', async () => {
  const r = await expect('getPublicAvailability', { slug: 'qa' });
  assert.equal(r.departures.length, 0);
  assert.deepEqual(Object.keys(r.soldOut[0]), ['id', 'start_at']);
});
await test('waitlist consent required', () => act('wait', { ...wait, consent: false }, 400));
await test('duplicate waiting is idempotent', async () => {
  await act('wait', wait);
  await act('wait', wait);
  assert.equal(records.GuestQueue.length, 1);
});
const input = {
  tenant_id: 't1',
  booking: { wait_id: records.GuestQueue[0].id, departure_id: 'd1', experience_id: 'e1', gross_total: 50 },
};
await test('cannot confirm into full departure', () => expect('createBooking', input, 409));
records.Departure[0].external_reserved = 0;
await test('release seats then confirm waiting, exactly once', async () => {
  await expect('createBooking', input);
  await expect('createBooking', input, 409);
  assert.equal(records.GuestQueue[0].status, 'booked');
  assert.equal(records.Booking.length, 1);
  assert.equal(records.Departure[0].capacity_remaining, 1);
});
const slot = {
  start_at: '2032-03-20T12:00:00Z',
  end_at: '2032-03-20T14:00:00Z',
  guide: 'Ana',
  equipment: 'Kombi 1',
};
await test('resource reservation', () => createDep(slot));
await test('duplicate blocked', () => createDep(slot, 409));
await test('guide conflict independent of case', () =>
  createDep({ ...slot, start_at: '2032-03-20T13:00:00Z', guide: ' ana ', equipment: '' }, 409));
await test('equipment conflict', () =>
  createDep({ ...slot, start_at: '2032-03-20T13:00:00Z', guide: '' }, 409));
await test('adjacent shifts allowed', () =>
  createDep({ ...slot, start_at: slot.end_at, end_at: '2032-03-20T15:00:00Z' }));
const cost = { title: 'Gorivo', amount: 12.45, date: '2032-06-02', experience_id: 'e1' };
await test('expense outside tenant rejected', () => act('cost', { ...cost, experience_id: 'e2' }, 404));
await test('negative expense', () => act('cost', { ...cost, amount: -4 }, 400));
await test('cost and partially refunded payment', async () => {
  await act('cost', cost);
  let r = calculate(
    records.Booking,
    records.ExpenseLog,
    [{ status: 'partially_refunded', amount: 20, refunded_amount: 5, booking_id: records.Booking[0].id }],
    [],
    '2032-06',
  );
  assert.equal(r.result, 37.55);
  assert.equal(r.open, 35);
  assert.equal(r.groups[0].costs, 1245);
});
await test('do not double count paid invoice and exclude other currencies', () => {
  let r = calculate(
    [...records.Booking, { ...records.Booking[0], currency: 'USD' }],
    [],
    [],
    [{ status: 'paid', booking_id: records.Booking[0].id }],
    '2032-06',
  );
  assert.equal(r.open, 0);
  assert.equal(r.gross, 50);
});
await test('accounting CSV escapes labels, decimals and formula prefixes', () => {
  let content = csv([['=test', 'x;y', 'a"b', 12.23]]);
  assert(content.includes("'=test") && content.includes('12,23') && content.includes('a""b'));
});
await test('voucher expiry', () => act('voucher', { amount: 10, valid_until: '2000-01-01' }, 400));
await test('distinct codes, single redemption even if two clicks', async () => {
  const v = { amount: 39, valid_until: '2032-01-01' };
  assert.notEqual((await act('voucher', v)).code, (await act('voucher', v)).code);
  const id = records.GiftVoucher[0].id;
  const results = await Promise.all(
    [1, 2].map(() => call('operatorTools', { action: 'redeem', tenant_id: 't1', id })),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
});
await test('invite bound to recipient and scoped role', async () => {
  const { id } = await act('invite', { email: 'staff@example.invalid', role: 'staff' });
  await act('join', { id }, 403);
  Object.assign(current, { id: 'staff', role: 'user', email: 'staff@example.invalid' });
  await act('join', { id });
  await act('join', { id }, 409);
  await act('voucher', { amount: 10, valid_until: '2032-01-01' }, 403);
  await expect('workspaceData', { model: 'Booking', op: 'filter', args: [{ tenant_id: 't2' }] }, 403);
});
Object.assign(current, { id: 'u1', role: 'admin', email: 'qa@example.invalid' });
await test('three seat cap includes invitations', async () => {
  await act('invite', { email: 'third@example.invalid', role: 'accountant' });
  await act('invite', { email: 'fourth@example.invalid', role: 'staff' }, 409);
});
await test('no downgrade with multiple members', () => act('request', { plan: 'solo' }, 409));
const providers = ['Kajak', 'Čebelarstvo', 'Sirarna', 'Pohodi', 'Vinska klet'];
for (const [i, name] of providers.entries())
  await test('pilot ' + name, async () => {
    Object.assign(current, { id: 'operator' + i, role: 'user', email: 'p' + i + '@example.invalid' });
    const plan = i % 2 ? 'team' : 'solo',
      p = { plan, name };
    const { id: tenant_id } = await act('register', p);
    await act('register', p, 409);
    const t = records.Tenant.find((r) => r.id === tenant_id);
    assert.equal(t.plan, plan);
    assert(Math.abs(Date.parse(t.trial_end) - Date.now() - 30 * 86400000) < 15000);
    await act('settings', { tenant_id, shop_slug: 'pilot-' + i });
    await act('settings', { tenant_id, shop_slug: 'example' }, 409);
    await act('cost', { ...cost, tenant_id, experience_id: '' }, i % 2 ? 200 : 403);
    await expect('workspaceData', { model: 'Booking', op: 'filter', args: [{ tenant_id: 't1' }] }, 403);
    const { result: e } = await expect('workspaceData', {
      model: 'Experience',
      op: 'create',
      args: [
        { tenant_id, title_en: name, booking_slug: 'pilot-' + i, status: 'active', base_price_from: 20 },
      ],
    });
    const { result: d } = await expect('workspaceData', {
      model: 'Departure',
      op: 'create',
      args: [
        {
          tenant_id,
          experience_id: e.id,
          start_at: '2032-03-01T10:00:00Z',
          capacity_total: 2,
          status: 'open',
        },
      ],
    });
    await expect('createBooking', {
      tenant_id,
      booking: {
        experience_id: e.id,
        departure_id: d.id,
        customer_name: 'Test',
        customer_phone: '123',
        channel: 'phone',
        adults: 2,
        status: 'confirmed',
        gross_total: 40,
      },
    });
    assert.equal(records.Departure.find((r) => r.id === d.id).capacity_remaining, 0);
    assert.equal((await act('directory', { slug: 'pilot-' + i })).items.length, 1);
    t.trial_end = '2020-01-01';
    await act('directory', { slug: 'pilot-' + i }, 404);
    await act('request', { tenant_id, plan });
    await act('activate', { tenant_id, plan }, 403);
  });
await test('only platform administrator confirms requested plan', async () => {
  Object.assign(current, { id: 'u1', role: 'admin', email: 'qa@example.invalid' });
  const items = (await act('requests')).items;
  assert.equal(items.length, 5);
  const first = items[0];
  await act('activate', { tenant_id: first.id, plan: first.plan });
  assert.equal(records.Tenant.find((t) => t.id === first.id).plan_state, 'active');
});
console.log('BUSINESS PASSED', passed);
