import { checkPlan } from '../../shared/plans.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.70';
import { authorize, fail, asError, identity, validId, owned } from '../../shared/access.ts';
import { locked, quantity, validateDeparture, setStatus, afterChange, takesSeat } from '../../shared/reservations.ts';
const ALLOWED_ROLES = ['owner', 'admin', 'staff'];
const VALID_LANGUAGES = ['sl', 'en', 'de', 'it', 'fr', 'hr', 'other'];

async function findOrCreateCustomer(base44, tenant_id, { name, email, phone, country, language }) {
  let customer = null;
  const cleanEmail = (email || '').trim().toLowerCase();

  if (cleanEmail) {
    const found = await base44.asServiceRole.entities.Customer.filter({ tenant_id, email: cleanEmail });
    customer = found?.[0] || null;
  }

  if (!customer) {
    const payload = {
      tenant_id,
      name: (name || '').trim() || cleanEmail || 'Gost',
      source: 'direct',
    };
    if (cleanEmail) payload.email = cleanEmail;
    if (phone) payload.phone = String(phone).trim();
    if (country) payload.country = String(country).trim();
    if (language && VALID_LANGUAGES.includes(language)) payload.language = language;
    customer = await base44.asServiceRole.entities.Customer.create(payload);
  }

  return customer;
}

export default async function(req) {
  try {
    const client = createClientFromRequest(req);
    const user = await identity(client);
    const db = client.asServiceRole.entities;
    const {tenant_id, booking, booking_id, status} = await req.json().catch(() => ({}));
    const { tenant, role } = await authorize(db, user, tenant_id, ALLOWED_ROLES);
    const result = await locked(db, tenant_id, async () => {
      if (booking_id) {
        const current = await owned(db, 'Booking', booking_id, tenant_id);
        return setStatus(db, tenant, current, status);
      }
      checkPlan(tenant);
      let waiting;
      if (booking?.wait_id) {
        waiting=await owned(db,'GuestQueue',booking.wait_id,tenant_id);
        if (waiting.departure_id!==booking.departure_id || waiting.status!=='waiting')fail(409,'Vnos ni več na voljo.');
        const [prev]=await db.Booking.filter({tenant_id,wait_id:waiting.id});
        if(prev){await db.GuestQueue.update(waiting.id,{status:'booked',booking_id:prev.id});return prev;}
        booking.customer_name=waiting.name;
        booking.customer_email=waiting.email;
        booking.adults=waiting.pax;booking.children=0;booking.status='confirmed';
      }
      if (!booking?.experience_id || !booking.customer_name?.trim()) fail(400,'Vnesite doživetje in ime gosta.');
      const experience = await owned(db, 'Experience', booking.experience_id, tenant_id);
      if (experience.status !== 'active') fail(409, 'Doživetje ni aktivno.');
      if (booking.group_offer_id) {
        if (role === 'staff') fail(403,'Za pretvorbo ponudbe potrebujete skrbniške pravice.');
        await owned(db, 'GroupOffer', booking.group_offer_id, tenant_id);
        const [existing] = await db.Booking.filter({ tenant_id, group_offer_id: booking.group_offer_id });
        if (existing) return existing;
      }
      const total = quantity(booking.adults, booking.children ?? 0);
      const state = booking.status ?? 'pending';
      if (!['pending','confirmed'].includes(state)) fail(400, 'Neveljaven status.');
      if (booking.customer_email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(booking.customer_email.trim())) fail(400, 'Preverite e-poštni naslov.');
      for (const key of ['commission_total','gross_total','net_total','vat_total']) {
        if (booking[key] != null && (!Number.isFinite(booking[key]) || booking[key] < 0)) fail(400, 'Preverite zneske.');
      }
      const dep = booking.departure_id ? await validateDeparture(db, tenant, booking, total) : null;
      if (!dep && !/^\d{4}-\d{2}-\d{2}$/.test(booking.departure_date || '')) fail(400, 'Izberite datum ali termin.');
      if (booking.company_id) await owned(db,'Company',booking.company_id,tenant_id);
      const customer = await findOrCreateCustomer(client, tenant_id, {
        name: booking.customer_name, email: booking.customer_email, phone: booking.customer_phone,
        country: booking.customer_country, language: booking.customer_language
      });
      const fields = ['customer_phone','customer_language','customer_country','adults','children','notes','company_id','company_name',
        'company_vat_id','group_offer_id','gross_total','net_total','vat_total','commission_total','departure_date','departure_time'];
      const safe = Object.fromEntries(fields.filter(k => booking[k] != null && booking[k] !== '').map(k => [k, booking[k]]));
      const channel = booking.channel || 'direct';
      const created = await db.Booking.create({
        ...safe, ...(waiting?{wait_id:waiting.id}:{}), tenant_id, status: state, experience_id: experience.id, experience_title: experience.title_sl || experience.title_en,
        channel: channel==='phone'?'direct':['direct','airbnb','gyg','bookingcom','dmo','hub_other'].includes(channel) ? channel : 'hub_other',
        ...(validId(channel) ? { source_channel: channel } : {}),
        currency: dep?.currency || experience.currency || tenant.default_currency || 'EUR',
        total_pax: total, customer_id: customer.id, customer_name: booking.customer_name.trim(),
        customer_email: customer.email || '', booking_source_date: new Date().toISOString(),
        ...(dep ? { departure_id: dep.id, departure_date: dep.local.slice(0,10), departure_time: dep.local.slice(11,16) } : {})
      });
      await afterChange(db, created, takesSeat(state) ? dep : null);
      if(waiting)await db.GuestQueue.update(waiting.id,{status:'booked',booking_id:created.id});
      return created;
    });
    return Response.json({ booking: result, customer_id: result.customer_id });
  } catch (error) { return asError(error); }
}
