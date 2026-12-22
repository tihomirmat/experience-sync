import { createClientFromRequest } from 'npm:@base44/sdk@0.8.70';
import { identity, authorize, asError, validId } from '../../shared/access.ts';

export default async function(req) {
  try {
  const base44 = createClientFromRequest(req);
  const user = await identity(base44);
    const db = base44.asServiceRole.entities;
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { connection_id } = await req.json().catch(() => ({}));
  if (!validId(connection_id)) return Response.json({error:'Invalid id'},{status:400});
  if (!connection_id) return Response.json({ error: 'connection_id required' }, { status: 400 });

  let connection;
  try { connection = await db.InvoicingConnection.get(connection_id); } catch { /* not found */ }
  if (!connection) return Response.json({ error: 'Connection not found' }, { status: 404 });

  await authorize(db,user,connection.tenant_id,['owner','admin']);
  let creds = {};
  try { creds = JSON.parse(connection.credentials_enc || '{}'); } catch {}

  let ok = false;
  let message = '';

  if (connection.provider_id === 'quibi') {
    const baseUrl = creds.base_url || 'https://si.quibi.net';
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': 'Basic ' + btoa(`${creds.username}:${creds.password}`),
    };
    const res = await fetch(`${baseUrl}/api2/stevilcenje`, { headers });
    ok = res.ok;
    message = ok ? 'Connected to Quibi successfully' : `Quibi returned ${res.status}`;
    if (ok) {
      const data = await res.json();
      message = `Connected. Found ${Array.isArray(data) ? data.length : '?'} numbering schemes.`;
    }
  } else if (connection.provider_id === 'cebelca') {
    const token = creds.api_token;
    const params = new URLSearchParams({ token, limit: '1' });
    const res = await fetch(`https://www.cebelca.biz/API?_r=invoice-sent&_m=get-all&${params.toString()}`);
    ok = res.ok;
    message = ok ? 'Connected to Čebelca successfully' : `Čebelca returned ${res.status}`;
  }

  await db.InvoicingConnection.update(connection_id, {
    status: ok ? 'active' : 'error',
    last_healthcheck_at: new Date().toISOString(),
    last_error: ok ? null : message,
  });

  await db.ProviderEvent.create({
    tenant_id: connection.tenant_id,
    provider_id: connection.provider_id,
    action: 'healthcheck',
    success: ok,
    response_summary: message,
  });

  return Response.json({ ok, message });
  } catch (error) { return asError(error); }
}
