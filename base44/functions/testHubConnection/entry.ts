import { createClientFromRequest } from 'npm:@base44/sdk@0.8.70';
import { identity, authorize, asError, validId } from '../../shared/access.ts';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await identity(base44);
    const db = base44.asServiceRole.entities;
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { connection_id, connection_type } = await req.json().catch(() => ({}));
  if (!validId(connection_id)) return Response.json({error:'Invalid id'},{status:400});
    if (!connection_id || !connection_type) {
      return Response.json({ error: 'Missing connection_id or connection_type' }, { status: 400 });
    }

    let connection, hubType, providerId, credentials;

    if (connection_type === 'hub') {
      const conns = await db.HubConnection.filter({ id: connection_id });
      connection = conns[0];
      if (!connection) return Response.json({ error: 'Connection not found' }, { status: 404 });
      await authorize(db,user,connection.tenant_id,['owner','admin']);
      hubType = connection.hub_type;
      credentials = { api_key: connection.api_key_enc, api_secret: connection.api_secret_enc, base_url: connection.base_url };
    } else {
      const conns = await db.InvoicingConnection.filter({ id: connection_id });
      connection = conns[0];
      if (!connection) return Response.json({ error: 'Connection not found' }, { status: 404 });
      await authorize(db,user,connection.tenant_id,['owner','admin']);
      providerId = connection.provider_id;
      try { credentials = JSON.parse(connection.credentials_enc || '{}'); } catch { credentials = {}; }
    }

    let ok = false;
    let message = '';
    let details = {};

    if (connection_type === 'hub') {
      if (hubType === 'bokun') {
        try {
          const baseUrl = 'https://api.bokun.io';
          const resp = await fetch(`${baseUrl}/activity.json/list`, {
            headers: { 'X-Bokun-AccessKey': credentials.api_key || '', 'X-Bokun-SecretKey': credentials.api_secret || '' }
          });
          ok = resp.ok;
          message = resp.status === 200 ? 'Bokun API dostopen' : resp.status === 401 ? 'Napačne poverilnice' : `HTTP ${resp.status}`;
          details = { status: resp.status };
        } catch (e) {
          ok = false; message = `Napaka povezave: ${e.message}`; details = {};
        }
      } else if (hubType === 'fareharbor') {
        try {
          const resp = await fetch('https://fareharbor.com/api/external/v1/companies/', {
            headers: { 'X-FareHarbor-API-App': credentials.api_key || '', 'X-FareHarbor-API-User': credentials.api_secret || '' }
          });
          ok = resp.status === 200;
          message = resp.status === 200 ? 'FareHarbor API dostopen' : `HTTP ${resp.status}`;
          details = { status: resp.status };
        } catch (e) {
          ok = false; message = `Napaka povezave: ${e.message}`; details = {};
        }
      } else {
        return Response.json({ ok: false, message: 'Ročni test zahtevan — prosim preverite v vašem booking sistemu.', details: { manual_test_required: true } });
      }

      await db.HubConnection.update(connection_id, {
        status: ok ? 'active' : 'error',
        last_sync_status: message,
        setup_status: ok ? "active" : "error",
      });
    } else {
      if (providerId === 'quibi') {
        const baseUrl = credentials.base_url || 'https://si.quibi.net';
        const authStr = btoa(`${credentials.username || ''}:${credentials.password || ''}`);
        try {
          const resp = await fetch(`${baseUrl}/api2/ddv`, {
            headers: { 'Authorization': `Basic ${authStr}`, 'Accept': 'application/json' }
          });
          ok = resp.status === 200;
          message = resp.status === 200 ? 'Quibi API dostopen' : `HTTP ${resp.status} — preverite poverilnice`;
          details = { status: resp.status };
        } catch (e) {
          ok = false; message = `Napaka povezave: ${e.message}`; details = {};
        }
      } else {
        return Response.json({ ok: false, message: 'Ročni test zahtevan za tega ponudnika.', details: { manual_test_required: true } });
      }

      await db.InvoicingConnection.update(connection_id, {
        status: ok ? 'active' : 'error',
        last_healthcheck_at: new Date().toISOString(),
        last_error: ok ? null : message,
      });
    }

    return Response.json({ ok, message, details });
  } catch (error) {
    return asError(error);
  }
}
