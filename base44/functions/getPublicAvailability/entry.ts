import { checkPlan } from '../../shared/plans.ts';
/**
 * getPublicAvailability (public, no auth)
 * Returns whitelisted experience info + upcoming open departures for the
 * public booking page (/Book?exp=<slug>).
 *
 * SECURITY: intentionally unauthenticated, therefore:
 *  - only active experiences with a booking_slug are exposed
 *  - only a whitelist of public fields is returned (no internal notes/ids)
 *
 * Input:  { slug }
 * Output: { experience, departures } or { error }
 */
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.70';
import { fail, asError } from '../../shared/access.ts';
import { instant } from '../../shared/reservations.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);

    let body = {};
    try { body = await req.json(); } catch { /* ignore */ }
    const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
    if (slug.length > 100) fail(400, 'Invalid experience link');
    if (!slug) return Response.json({ error: 'slug required' }, { status: 400 });

    const exps = await base44.asServiceRole.entities.Experience.filter({ booking_slug: slug, status: 'active' });
    const exp = exps?.length === 1 ? exps[0] : null;
    if (!exp) return Response.json({ error: 'Experience not found' }, { status: 404 });

    const db = base44.asServiceRole.entities;
    const tenant = await db.Tenant.get(exp.tenant_id);
    if (!tenant || tenant.status === 'suspended') fail(404, 'Experience not found');
    checkPlan(tenant);
    const soldOut=[];
    const timezone = tenant.timezone || 'Europe/Ljubljana';
    const departures = [];
    const now = Date.now();
    const since = new Date(now - 86400000).toISOString().slice(0,10);
    for (let offset=0; departures.length < 90; offset+=200) {
      const rows = await db.Departure.filter({ tenant_id: exp.tenant_id, experience_id: exp.id, status: 'open', start_at: { $gte: since } }, 'start_at', 200, offset);
      for (const dep of rows) {
        const start = instant(dep.start_at, timezone);
        const remaining = dep.capacity_remaining ?? dep.capacity_total ?? 0;
        if (!(start > now)) continue;
        if(remaining<1){if(soldOut.length<60)soldOut.push({id:dep.id,start_at:new Date(start).toISOString()});continue;}
        departures.push({ id: dep.id, start_at: new Date(start).toISOString(), end_at: dep.end_at || null,
          capacity_remaining: remaining, price: dep.price_cached ?? exp.base_price_from ?? null,
          currency: dep.currency || exp.currency || 'EUR' });
      }
      if (rows.length < 200) break;
    }
    departures.sort((a,b) => a.start_at.localeCompare(b.start_at));
    departures.splice(90);

    // Whitelist of public experience fields
    const experience = {
      timezone,
      booking_slug: exp.booking_slug,
      title_sl: exp.title_sl || '', title_en: exp.title_en || '',
      title_de: exp.title_de || '', title_hr: exp.title_hr || '',
      short_description_sl: exp.short_description_sl || '', short_description_en: exp.short_description_en || '',
      short_description_de: exp.short_description_de || '', short_description_hr: exp.short_description_hr || '',
      full_description_sl: exp.full_description_sl || '', full_description_en: exp.full_description_en || '',
      full_description_de: exp.full_description_de || '', full_description_hr: exp.full_description_hr || '',
      includes_sl: exp.includes_sl || '', includes_en: exp.includes_en || '',
      excludes_sl: exp.excludes_sl || '', excludes_en: exp.excludes_en || '',
      cancellation_policy_sl: exp.cancellation_policy_sl || '', cancellation_policy_en: exp.cancellation_policy_en || '',
      duration_minutes: exp.duration_minutes || null,
      meeting_point_name: exp.meeting_point_name || '',
      meeting_point_address: exp.meeting_point_address || '',
      base_price_from: exp.base_price_from ?? null,
      currency: exp.currency || 'EUR',
      images: (exp.images || []).map(i => ({ url: i.url, alt: i.alt || '' })),
    };

    return Response.json({ experience, departures, soldOut });
  } catch (error) {
    return asError(error);
  }
}
