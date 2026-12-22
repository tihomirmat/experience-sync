import { createClientFromRequest } from 'npm:@base44/sdk@0.8.70';
import { identity, authorize, asError, validId } from '../../shared/access.ts';

export default async function(req) {
  try {
  const base44 = createClientFromRequest(req);
  const user = await identity(base44);
    const db = base44.asServiceRole.entities;
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { external_document_id } = await req.json().catch(() => ({}));
  if (!validId(external_document_id)) return Response.json({error:'Invalid id'},{status:400});
  if (!external_document_id) return Response.json({ error: 'external_document_id required' }, { status: 400 });

  const extDoc = await db.ExternalDocument.get(external_document_id);
  if (!extDoc) return Response.json({ error: 'External document not found' }, { status: 404 });

  await authorize(db,user,extDoc.tenant_id,['owner','admin','accountant']);
  const connections = await db.InvoicingConnection.filter({
    tenant_id: extDoc.tenant_id,
    provider_id: extDoc.provider_id,
  });
  const connection = connections?.[0];
  if (!connection) return Response.json({ error: 'Provider connection not found' }, { status: 400 });

  let creds = {};
  try { creds = JSON.parse(connection.credentials_enc || '{}'); } catch {}

  let updates = {};

  if (extDoc.provider_id === 'quibi') {
    const baseUrl = creds.base_url || 'https://si.quibi.net';
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': 'Basic ' + btoa(`${creds.username}:${creds.password}`),
    };
    const res = await fetch(`${baseUrl}/api2/glavadokumenta/view/${extDoc.provider_document_id}`, { headers });
    if (!res.ok) throw new Error(`Quibi view error ${res.status}`);
    const data = await res.json();
    updates = {
      provider_document_number: String(data.StevilkaDokumenta || extDoc.provider_document_number || ''),
      fiscal_status: data.EOR ? 'fiscalized' : extDoc.fiscal_status,
      eor: data.EOR || extDoc.eor,
      zoi: data.ZOI || extDoc.zoi,
      raw_response_json: JSON.stringify(data),
      status: 'synced',
    };
  } else if (extDoc.provider_id === 'cebelca') {
    // Čebelca: re-fetch PDF URL to confirm doc still exists; no dedicated view endpoint documented
    const token = creds.api_token;
    const pdfUrl = `https://www.cebelca.biz/API-pdf?id=${extDoc.provider_document_id}&res=invoice-sent&token=${token}`;
    const headRes = await fetch(pdfUrl, { method: 'HEAD' });
    updates = {
      status: headRes.ok ? 'synced' : 'error',
      error_message: headRes.ok ? null : `PDF HEAD check failed: ${headRes.status}`,
    };
  }

  const updated = await db.ExternalDocument.update(external_document_id, updates);

  await db.ProviderEvent.create({
    tenant_id: extDoc.tenant_id,
    invoice_id: extDoc.invoice_id,
    external_document_id: extDoc.id,
    provider_id: extDoc.provider_id,
    action: 'refresh',
    success: true,
  });

  return Response.json({ external_document: updated });
  } catch (error) { return asError(error); }
}
