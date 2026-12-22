import { schedule } from '../../shared/schedule.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.70';
import { authorize, fail, asError, identity, validId, owned } from '../../shared/access.ts';
import { locked, localParts, instant, capacity, quantity } from '../../shared/reservations.ts';
import { checkPlan, live } from '../../shared/plans.ts';

const clean = (s, max = 120) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
const emailOk = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
const isoDay = (s) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;
function amount(n) {
  if (!Number.isFinite(n) || n < 0.01 || n > 1000000) fail(400, 'Preverite znesek.');
  return Math.round(n * 100) / 100;
}
const day = 86400000;
export default async function (req) {
  try {
    const client = createClientFromRequest(req);
    const db = client.asServiceRole.entities;
    const data = await req.json().catch(() => ({}));
    const { action, tenant_id, id, plan } = data;
    const ok = (out = {}) => Response.json({ ok: true, ...out });
    if (action === 'availability') return await schedule(client, data);
    if (action === 'directory') {
      const slug = clean(data.slug, 100);
      if (!slug) fail(404, 'Preverite povezavo.');
      const tenants = await db.Tenant.filter({ shop_slug: slug });
      const t = tenants[0];
      if (tenants.length !== 1 || t.status === 'suspended' || !live(t)) fail(404, 'Ponudnik ni na voljo.');
      const items = [];
      for (let offset = 0; ; offset += 200) {
        const rows = await db.Experience.filter(
          { tenant_id: t.id, status: 'active' },
          'title_sl',
          200,
          offset,
        );
        for (const e of rows)
          if (e.booking_slug)
            items.push({
              slug: e.booking_slug,
              title: e.title_sl || e.title_en,
              description: e.short_description_sl || e.short_description_en,
              price: e.base_price_from,
              currency: e.currency || 'EUR',
              duration: e.duration_minutes,
              image: e.images?.[0]?.url,
            });
        if (rows.length < 200) break;
      }
      return ok({ name: t.name, items, agent: t.agent_url || '' });
    }
    if (action === 'wait') {
      if (data.website) return ok();
      const name = clean(data.name),
        email = clean(data.email, 254).toLowerCase();
      if (!name || !emailOk(email) || data.consent !== true || !validId(id) || !clean(data.slug))
        fail(400, 'Preverite kontakt in soglasje.');
      const pax = quantity(data.pax, 0, 30);
      const list = await db.Experience.filter({ booking_slug: clean(data.slug), status: 'active' });
      if (list.length !== 1) fail(404, 'Doživetja ni mogoče najti.');
      const exp = list[0],
        t = await db.Tenant.get(exp.tenant_id);
      if (t.status === 'suspended') fail(404, 'Ponudnik ni aktiven.');
      checkPlan(t);
      return await locked(db, t.id, async () => {
        const dep = await owned(db, 'Departure', id, t.id);
        if (
          dep.experience_id !== exp.id ||
          dep.status !== 'open' ||
          !(instant(dep.start_at, t.timezone) > Date.now()) ||
          (await capacity(db, dep, true)).remaining >= pax
        )
          fail(409, 'Preverite razpoložljivost termina.');
        const q = { tenant_id: t.id, departure_id: id, email, status: 'waiting' };
        if (!(await db.GuestQueue.filter(q)).length)
          await db.GuestQueue.create({
            ...q,
            name,
            pax,
            experience_id: exp.id,
            consent_at: new Date().toISOString(),
          });
        return ok();
      });
    }
    const user = await identity(client);
    const email = clean(user.email, 254).toLowerCase();
    if (action === 'register') {
      const name = clean(data.name);
      if (!name || !['solo', 'team'].includes(plan) || !emailOk(email))
        fail(400, 'Vnesite naziv podjetja in izberite paket.');
      if ((await db.UserTenantRole.filter({ user_id: user.id })).length) fail(409, 'Račun že ima podjetje.');
      const tenant = await db.Tenant.create({
        name,
        status: 'active',
        plan,
        plan_state: 'trial',
        trial_end: new Date(Date.now() + 30 * day).toISOString(),
        timezone: 'Europe/Ljubljana',
        default_currency: 'EUR',
        country_code: 'SI',
      });
      await db.UserTenantRole.create({
        tenant_id: tenant.id,
        user_id: user.id,
        user_name: user.full_name,
        user_email: email,
        role: 'owner',
      });
      return ok({ id: tenant.id });
    }
    if (action === 'join') {
      if (!validId(id) || !email) fail(400, 'Preverite povabilo.');
      const invite = await db.TeamInvite.get(id);
      if (invite.email !== email) fail(403, 'Prijavite se z naslovom prejemnika povabila.');
      return await locked(db, invite.tenant_id, async () => {
        const t = await db.Tenant.get(invite.tenant_id);
        checkPlan(t, true);
        if (
          t.status === 'suspended' ||
          (await db.TeamInvite.get(id)).status !== 'pending' ||
          Date.parse(invite.valid_until) <= Date.now()
        )
          fail(409, 'Povabilo ni več veljavno.');
        const roles = await db.UserTenantRole.filter({ tenant_id: t.id });
        if (roles.length >= 3 || roles.some((r) => r.user_id === user.id))
          fail(409, 'Preverite članstvo in število prostih mest.');
        await db.UserTenantRole.create({
          tenant_id: t.id,
          user_id: user.id,
          user_name: user.full_name,
          user_email: email,
          role: invite.role,
        });
        await db.TeamInvite.update(id, { status: 'accepted' });
        return ok({ id: t.id });
      });
    }
    if (action === 'requests' || action === 'activate') {
      if (user.role !== 'admin') fail(403, 'Samo za skrbnika aplikacije.');
      if (action === 'requests') {
        const rows = await db.Tenant.filter({ plan_request: { $in: ['solo', 'team'] } }, 'updated_date', 500);
        return ok({ items: rows.map((t) => ({ id: t.id, name: t.name, plan: t.plan_request })) });
      }
      if (!validId(tenant_id)) fail(400, 'Preverite podjetje.');
      return await locked(db, tenant_id, async () => {
        const t = await db.Tenant.get(tenant_id);
        if (!['solo', 'team'].includes(plan) || t.plan_request !== plan || t.status === 'suspended')
          fail(409, 'Zahtevek ni aktualen.');
        if (plan === 'solo' && (await db.UserTenantRole.filter({ tenant_id })).length > 1)
          fail(409, 'Najprej zmanjšajte število uporabnikov.');
        await db.Tenant.update(tenant_id, { plan, plan_state: 'active', plan_request: '' });
        return ok();
      });
    }
    const { tenant: t, role } = await authorize(db, user, tenant_id);
    const manager = ['owner', 'admin'].includes(role);
    const today = localParts(Date.now(), t.timezone).slice(0, 10);
    if (action === 'members' && manager) {
      const members = await db.UserTenantRole.filter({ tenant_id });
      const invites = await db.TeamInvite.filter({ tenant_id, status: 'pending' });
      return ok({
        members: members.map((m) => ({ id: m.id, name: m.user_name, email: m.user_email, role: m.role })),
        invites: invites
          .filter((i) => Date.parse(i.valid_until) > Date.now())
          .map((i) => ({ id: i.id, email: i.email, role: i.role })),
      });
    }
    return await locked(db, tenant_id, async () => {
      if (action === 'request' && role === 'owner' && ['solo', 'team'].includes(plan)) {
        if (plan === 'solo' && (await db.UserTenantRole.filter({ tenant_id })).length > 1)
          fail(409, 'Paket Solo je za enega uporabnika.');
        await db.Tenant.update(tenant_id, { plan_request: plan });
        return ok();
      }
      if (action === 'remove' && role === 'owner') {
        const m = await owned(db, 'UserTenantRole', id, tenant_id);
        if (!['staff', 'accountant'].includes(m.role) || m.user_id === user.id)
          fail(403, 'Ta uporabnik je zaščiten.');
        await db.UserTenantRole.delete(id);
        return ok();
      }
      if (action === 'revoke' && manager) {
        await owned(db, 'TeamInvite', id, tenant_id);
        await db.TeamInvite.update(id, { status: 'revoked' });
        return ok();
      }
      checkPlan(t);
      if (action === 'settings' && manager) {
        const shop_slug = clean(data.shop_slug, 80).toLowerCase();
        if (
          shop_slug &&
          (!/^[a-z0-9][a-z0-9-]{1,79}$/.test(shop_slug) ||
            (await db.Tenant.filter({ shop_slug })).some((row) => row.id !== tenant_id))
        )
          fail(409, 'Izberite drug naslov. Uporabite male črke, številke in vezaje.');
        const review_url = clean(data.review_url, 500),
          agent_url = clean(data.agent_url, 500);
        if ([review_url, agent_url].some((url) => url && !/^https:\/\/[^\s]+$/i.test(url)))
          fail(400, 'Preverite povezavi HTTPS.');
        const flags = {
          auto_confirm: !!data.auto_confirm,
          auto_remind: !!data.auto_remind,
          auto_review: !!data.auto_review,
        };
        if (flags.auto_review && !review_url) fail(400, 'Vnesite povezavo za oceno.');
        if (flags.auto_review || flags.auto_remind) checkPlan(t, true);
        await db.Tenant.update(tenant_id, {
          shop_slug,
          review_url,
          agent_url,
          ...flags,
          ...(Object.keys(flags).some((k) => flags[k] && !t[k])
            ? { auto_since: new Date().toISOString() }
            : {}),
        });
        return ok();
      }
      if (action === 'dismiss' && role !== 'accountant') {
        const q = await owned(db, 'GuestQueue', id, tenant_id);
        if (q.status !== 'waiting') fail(409, 'Vnos ni več aktiven.');
        await db.GuestQueue.update(id, { status: 'closed' });
        return ok();
      }
      checkPlan(t, true);
      if (action === 'invite' && manager) {
        const address = clean(data.email, 254).toLowerCase();
        if (!emailOk(address) || !['staff', 'accountant'].includes(data.role))
          fail(400, 'Preverite e-pošto in vlogo.');
        const rows = await db.UserTenantRole.filter({ tenant_id });
        const pending = (await db.TeamInvite.filter({ tenant_id, status: 'pending' })).filter(
          (i) => Date.parse(i.valid_until) > Date.now(),
        );
        if (
          rows.length + pending.length >= 3 ||
          rows.some((m) => m.user_email === address) ||
          pending.some((i) => i.email === address)
        )
          fail(409, 'Preverite obstoječa povabila in članstvo. Največ trije uporabniki.');
        const invite = await db.TeamInvite.create({
          tenant_id,
          email: address,
          role: data.role,
          status: 'pending',
          valid_until: new Date(Date.now() + 7 * day).toISOString(),
        });
        return ok({ id: invite.id });
      }
      if (action === 'cost' && (manager || role === 'accountant')) {
        const title = clean(data.title);
        if (!title || !isoDay(data.date)) fail(400, 'Vpišite opis in datum stroška.');
        if (data.experience_id) await owned(db, 'Experience', data.experience_id, tenant_id);
        await db.ExpenseLog.create({
          tenant_id,
          title,
          date: data.date,
          amount: amount(data.amount),
          experience_id: data.experience_id || '',
          state: 'open',
        });
        return ok();
      }
      if (action === 'voidCost' && (manager || role === 'accountant')) {
        await owned(db, 'ExpenseLog', id, tenant_id);
        await db.ExpenseLog.update(id, { state: 'void' });
        return ok();
      }
      if (action === 'voucher' && manager) {
        if (!isoDay(data.valid_until) || data.valid_until < today) fail(400, 'Preverite veljavnost bona.');
        const code = crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
        if ((await db.GiftVoucher.filter({ tenant_id, code })).length) fail(409, 'Poskusite znova.');
        await db.GiftVoucher.create({
          tenant_id,
          code,
          amount: amount(data.amount),
          recipient: clean(data.recipient),
          valid_until: data.valid_until,
          state: 'active',
        });
        return ok({ code });
      }
      if (action === 'redeem' && role !== 'accountant') {
        const voucher = await owned(db, 'GiftVoucher', id, tenant_id);
        if (voucher.state !== 'active' || voucher.valid_until < today)
          fail(409, 'Bon je že unovčen ali je potekel.');
        await db.GiftVoucher.update(id, { state: 'used', redeemed_at: new Date().toISOString() });
        return ok();
      }
      fail(403, 'Nedovoljeno dejanje.');
    });
  } catch (e) {
    return asError(e);
  }
}
