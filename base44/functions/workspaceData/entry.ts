import { checkPlan } from '../../shared/plans.ts';
import { locked, instant } from '../../shared/reservations.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.70';
import { authorize, fail, asError, identity, validId, owned } from '../../shared/access.ts';

// Internal tables stay restricted. Only the operations used by this UI are exposed.
const actions = {
  Payment: '', ExpenseLog: '', GiftVoucher: '', GuestQueue: '', GuestNotice: '', Customer: 'cu', Company: 'cu', Booking: '', Invoice: 'u', Departure: 'c', Experience: 'cud',
  GroupInquiry: 'cu', GroupOffer: 'cu', EmailConnection: 'cu', EmailMessage: 'cu', EmailFolder: 'c',
  EmailTemplate: 'cu', EmailSequence: 'cu', EmailSequenceStep: 'cd', EmailSequenceEnrollment: 'cu',
  Partner: 'cu', PartnerFeedProfile: 'cud', DmoSyncLog: '', HubConnection: 'cud', InvoicingConnection: 'cu',
  ExternalDocument: '', WebhookEvent: '', Alert: 'u', AuditLog: '', Tenant: 'u'
};
const management = ['InvoicingConnection', 'HubConnection', 'EmailConnection', 'Tenant', 'Partner', 'PartnerFeedProfile', 'DmoSyncLog', 'EmailTemplate', 'EmailSequence', 'EmailSequenceStep'];
const privateTables = ['Partner', 'PartnerFeedProfile', 'DmoSyncLog'];
const confidential = /(_enc$|password|token|secret|settings_json)/i;
const sanitize = (record, manager) => manager ? record : Object.fromEntries(
  Object.entries(record).filter(([key]) => !confidential.test(key))
);
const clean = data => Object.fromEntries(Object.entries(data || {}).filter(([key]) =>
  /^[a-z][a-z0-9_]*$/i.test(key) && !['id','tenant_id','created_date','created_by','created_by_id','updated_date','invoice_seq_current','operation_lock','operation_until','plan','plan_state','plan_request','trial_end','shop_slug','auto_since','auto_review','auto_confirm','auto_remind','review_url','agent_url','constructor','prototype'].includes(key)
));

export default async function(req) {
  try {
    const client = createClientFromRequest(req);
    const user = await identity(client);
    const db = client.asServiceRole.entities;
    const { model, op, args = [] } = await req.json().catch(() => ({}));
    if (!Array.isArray(args)) fail(400, 'Neveljavni podatki.');
    const [arg, second, limit, skip] = args;
    const reply = result => Response.json({ result });
    if (model === 'UserTenantRole' && op === 'filter') {
      return reply(await db.UserTenantRole.filter({ user_id: user.id }));
    }
    if (model === 'Tenant' && op === 'list') {
      const memberships = await db.UserTenantRole.filter({ user_id: user.id });
      const ids = memberships.map(m => m.tenant_id).filter(validId);
      return reply(ids.length ? (await db.Tenant.filter({ id: { $in: ids } })).filter(t => t.status !== 'suspended') : []);
    }
    if (model === 'Tenant' && op === 'create') {
      if (user.role !== 'admin') fail(403, 'Podjetje ustvari skrbnik aplikacije.');
      if (!arg?.name?.trim()) fail(400, 'Vnesite ime podjetja.');
      const tenant = await db.Tenant.create({ ...clean(arg), status: 'active' });
      await db.UserTenantRole.create({ tenant_id: tenant.id, user_id: user.id, user_name: user.full_name, user_email: user.email, role: 'owner' });
      return reply(tenant);
    }
    if (typeof model !== 'string' || !Object.hasOwn(actions, model)) fail(403, 'Nedovoljen vir.');
    const mutating = ['create','update','delete'].includes(op);
    if (op !== 'filter' && (!mutating || !actions[model].includes(op[0]))) fail(403, 'Nedovoljeno dejanje.');
    if (model === 'Tenant' && op !== 'update') fail(403, 'Nedovoljeno dejanje.');
    if (mutating && op !== 'create' && !validId(arg)) fail(400, 'Manjka ID.');
    const target = mutating && op !== 'create' && model !== 'Tenant' ? await db[model].get(arg) : null;
    const tenantId = model === 'Tenant' ? arg : mutating && op !== 'create' ? target?.tenant_id : arg?.tenant_id;
    const { role, tenant } = await authorize(db, user, tenantId);
    if (mutating) checkPlan(tenant);
    if (['GiftVoucher','ExpenseLog'].includes(model)) checkPlan(tenant,true);
    if (role==='staff' && model==='ExpenseLog') fail(403,'Za pregled stroškov nimate dovoljenja.');
    const manager = role === 'owner' || role === 'admin';
    if (!manager && (privateTables.includes(model) || (mutating && management.includes(model)))) fail(403, 'Samo za skrbnike.');
    if (!manager && role === 'accountant' && mutating && !['Invoice','Company','EmailMessage'].includes(model)) fail(403, 'Samo za ogled.');
    if (role === 'staff' && mutating && model === 'Invoice') fail(403, 'Za urejanje računov nimate pravic.');
    if (op === 'filter') {
      const filter = {};
      for (const [k,v] of Object.entries(arg)) {
        if (!/^[a-z][a-z0-9_]*$/i.test(k) || confidential.test(k) || !['string','number','boolean'].includes(typeof v)) fail(400,'Neveljaven filter.');
        filter[k] = v;
      }
      const sort = typeof second === 'string' && /^-?[a-z_]+$/i.test(second) && !confidential.test(second) ? second : '-created_date';
      const rows = await db[model].filter({ ...filter, tenant_id: tenantId }, sort, Math.max(1, Math.min(Number(limit) || 500, 2000)), Math.max(0, Number(skip) || 0));
      return reply(rows.map(row => sanitize(row, manager)));
    }
    if (op === 'delete') {
      if (model === 'Experience') {
        for (const related of ['Booking','Departure','GroupOffer','GroupInquiry']) {
          if ((await db[related].filter({ tenant_id: tenantId, experience_id: arg }, '-created_date', 1)).length) fail(409, 'Doživetje je že v uporabi. Namesto brisanja ga arhivirajte.');
        }
      }
      await db[model].delete(arg);
      return reply({ id: arg });
    }
    const data = clean(op === 'create' ? arg : second);
    if (model === 'Experience') {
      if (!String(data.title_en ?? target?.title_en ?? '').trim()) fail(400, 'Vnesite naslov doživetja.');
      if (data.booking_slug) {
        if (!/^[a-z0-9][a-z0-9_-]{0,99}$/.test(data.booking_slug)) fail(400, 'Preverite naslov povezave.');
        const used = await db.Experience.filter({ booking_slug: data.booking_slug });
        if (used.some(e => e.id !== target?.id)) fail(409, 'Povezava je že v uporabi. Izberite drugo.');
      }
    }
    if (model === 'Departure') {
      await owned(db,'Experience',data.experience_id,tenantId);
      if (!Number.isSafeInteger(data.capacity_total) || data.capacity_total < 1 ||
          !(Date.parse(data.start_at) > Date.now()) || (data.end_at && !(Date.parse(data.end_at) > Date.parse(data.start_at))) ||
          (data.price_cached != null && (!Number.isFinite(data.price_cached) || data.price_cached < 0))) fail(400,'Preverite termin, ceno in kapaciteto.');
      data.capacity_remaining = data.capacity_total;
      delete data.external_reserved;
      const normalize = s => String(s || '').trim().toLowerCase();
      data.guide = String(data.guide||'').trim().slice(0,100);
      data.equipment = String(data.equipment||'').trim().slice(0,100);
      if (data.guide || data.equipment) checkPlan(tenant,true);
      return await locked(db,tenantId,async()=>{
        const from=instant(data.start_at,tenant.timezone), to=instant(data.end_at,tenant.timezone)||from+3600000;
        for(let skip=0;;skip+=500){
          const rows=await db.Departure.filter({tenant_id:tenantId},'start_at',500,skip);
          for(const row of rows){
            if(row.status==='cancelled') continue;
            const start=instant(row.start_at,tenant.timezone),end=instant(row.end_at,tenant.timezone)||start+3600000;
            if(start===from && row.experience_id===data.experience_id) fail(409,'Termin že obstaja.');
            if(from<end && start<to && ['guide','equipment'].some(k=>data[k] && normalize(data[k])===normalize(row[k])))fail(409,'Vodnik ali oprema je v tem času že zasedena.');
          }
          if(rows.length<500)break;
        }
        return reply(await db.Departure.create({...data,tenant_id:tenantId}));
      });
    }
    if (model === 'Invoice') {
      if (!['sent','paid','void','draft'].includes(data.status)) fail(400, 'Neveljaven status računa.');
      const notes = data.notes ? [target.notes, data.notes].filter(Boolean).join('\n') : target.notes;
      return reply(await db.Invoice.update(arg, { status: data.status, ...(notes ? { notes } : {}) }));
    }
    if (model === 'Tenant') delete data.status;
    if (model === 'EmailSequenceEnrollment' || model === 'EmailSequenceStep') {
      if (data.sequence_id) await owned(db,'EmailSequence',data.sequence_id,tenantId);
      if (data.template_id) await owned(db,'EmailTemplate',data.template_id,tenantId);
      if (data.customer_id) await owned(db,'Customer',data.customer_id,tenantId);
    }
    const saved = op === 'create' ? await db[model].create({ ...data, tenant_id: tenantId }) : await db[model].update(arg, data);
    return reply(sanitize(saved,manager));
  } catch (error) {
    return asError(error);
  }
}
