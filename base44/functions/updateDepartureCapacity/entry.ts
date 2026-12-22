import { createClientFromRequest } from 'npm:@base44/sdk@0.8.70';
import { asError, validId } from '../../shared/access.ts';
import { locked, syncCapacity } from '../../shared/reservations.ts';

export default async function(req) {
  try {
    const db = createClientFromRequest(req).asServiceRole.entities;
    const payload = await req.json().catch(() => ({}));
    const { data, old_data } = payload.trigger || payload;
    for (const id of new Set([data?.departure_id,old_data?.departure_id].filter(validId))) {
      const dep = await db.Departure.get(id);
      if (!dep || !validId(dep.tenant_id)) continue;
      await locked(db, dep.tenant_id, async () => syncCapacity(db, await db.Departure.get(id)));
    }
    return Response.json({ ok: true });
  } catch (error) { return asError(error); }
}
