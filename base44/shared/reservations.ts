import { fail, owned } from './access.ts';

// Serialize the short read/check/write section per company. A lease also expires on a crashed request.
export async function locked(db, tenantId, action) {
  const token = crypto.randomUUID();
  for (let attempt = 0; attempt < 4; attempt++) {
    const acquired = await db.Tenant.updateMany({
      id: tenantId, $or: [{ operation_until: { $exists: false } }, { operation_until: null }, { operation_until: { $lt: Date.now() } }]
    }, { $set: { operation_lock: token, operation_until: Date.now() + 90000 } });
    if (acquired.updated === 1) {
      try { return await action(); }
      finally {
        await db.Tenant.updateMany({ id: tenantId, operation_lock: token }, { $set: { operation_lock: '', operation_until: 0 } })
          .catch(() => console.warn('Lease will expire automatically'));
      }
    }
    await new Promise(resolve => setTimeout(resolve, 150 * (attempt + 1)));
  }
  fail(409, 'Sočasna sprememba. Osvežite podatke in poskusite znova.');
}

export const places = row => Number(row.total_pax) || (Number(row.adults || 0) + Number(row.children || 0)) || 1;
export const takesSeat = status => ['confirmed', 'completed', 'no_show'].includes(status);
export function quantity(adults, children = 0, max = 100000) {
  if (![adults,children].every(n => Number.isSafeInteger(n) && n >= 0) || adults + children < 1 || adults + children > max) fail(400, 'Preverite število oseb.');
  return adults + children;
}

export function localParts(timestamp, timezone = 'Europe/Ljubljana') {
  const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone || 'Europe/Ljubljana', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return fmt.format(new Date(timestamp)).replace(' ', 'T');
}

export function instant(value, timezone) {
  if (!value) return NaN;
  if (/Z$|[+-]\d\d:?\d\d$/i.test(value)) return Date.parse(value);
  // Older records use the operator's wall clock, without a UTC offset.
  const utc = Date.parse(value + 'Z');
  if (!Number.isFinite(utc)) return NaN;
  let time = utc;
  for (let i=0; i<2; i++) time += utc - Date.parse(localParts(time, timezone) + 'Z');
  return localParts(time, timezone).slice(0,16) === value.slice(0,16) ? time : NaN;
}

export async function capacity(db, dep, initialize = false) {
  let used = 0;
  for (let offset=0; ; offset+=500) {
    const batch = await db.Booking.filter({ tenant_id: dep.tenant_id, departure_id: dep.id }, 'created_date', 500, offset);
    used += batch.reduce((n, item) => n + (takesSeat(item.status) ? places(item) : 0), 0);
    if (batch.length < 500) break;
  }
  const total = Number(dep.capacity_total ?? 0);
  // Don't release imported/reserved seats when handling the first internal booking.
  const external = dep.external_reserved ?? (initialize ? Math.max(0, total - (dep.capacity_remaining ?? total) - used) : 0);
  const remaining = Math.max(0, total - external - used);
  if (initialize && dep.external_reserved == null) await db.Departure.update(dep.id, { external_reserved: external, capacity_remaining: remaining });
  return { remaining, external };
}

export async function validateDeparture(db, tenant, booking, required) {
  const dep = await owned(db, 'Departure', booking.departure_id, tenant.id);
  if (dep.experience_id !== booking.experience_id) fail(400, 'Termin ne pripada temu doživetju.');
  const time = instant(dep.start_at, tenant.timezone);
  if (dep.status !== 'open' || !(time > Date.now())) fail(409, 'Termin je zaprt ali je že potekel.');
  const { remaining, external } = await capacity(db, dep, true);
  if (remaining < required) fail(409, 'Premalo prostih mest. Na voljo je še ' + remaining + '.');
  return { ...dep, capacity_remaining: remaining, external_reserved: external, local: localParts(time, tenant.timezone) };
}

export async function syncCapacity(db, dep) {
  if (!dep) return;
  const { remaining } = await capacity(db, dep);
  if (remaining !== dep.capacity_remaining) await db.Departure.update(dep.id, { capacity_remaining: remaining });
}

export async function syncCustomer(db, tenantId, customerId) {
  if (!customerId) return;
  const customer = await owned(db, 'Customer', customerId, tenantId);
  let count = 0, cents = 0;
  for (let offset=0; ; offset+=500) {
    const rows = await db.Booking.filter({ tenant_id: tenantId, customer_id: customer.id }, 'created_date', 500, offset);
    for (const row of rows) {
      if (row.status !== 'cancelled') count++;
      if (['confirmed','completed'].includes(row.status)) cents += Math.round((row.gross_total || 0) * 100);
    }
    if (rows.length < 500) break;
  }
  await db.Customer.update(customerId, { total_bookings: count, total_revenue: cents / 100 });
}

export async function afterChange(db, booking, dep) {
  await syncCapacity(db, dep).catch(() => console.warn('Pending capacity refresh'));
  await syncCustomer(db, booking.tenant_id, booking.customer_id).catch(() => console.warn('Pending customer refresh'));
}

export async function setStatus(db, tenant, booking, status) {
  if (!['confirmed','pending','cancelled','completed','no_show'].includes(status)) fail(400,'Neveljaven status.');
  if (status === booking.status) return booking;
  let dep;
  if (booking.departure_id) {
    if (!takesSeat(booking.status) && takesSeat(status)) {
      dep = await validateDeparture(db, tenant, booking, places(booking));
    } else {
      dep = await owned(db, 'Departure', booking.departure_id, tenant.id);
      if (dep.external_reserved == null) {
        const { external } = await capacity(db, dep, true);
        dep.external_reserved = external;
      }
    }
  }
  const changed = await db.Booking.update(booking.id, { status });
  await afterChange(db, { ...booking, status }, dep);
  return { ...booking, ...changed, status };
}
