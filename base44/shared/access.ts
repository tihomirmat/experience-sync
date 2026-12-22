export function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function asError(error) {
  const status = Number(error?.status);
  if (status >= 400 && status < 500) return Response.json({ error: error.message }, { status });
  console.error('Operation failed', status || 500);
  return Response.json({ error: 'Operacije ni bilo mogoče dokončati. Preverite podatke in poskusite znova.' }, { status: 500 });
}

export async function identity(client) {
  const user = await client.auth.me().catch(e => e.status === 401 ? null : Promise.reject(e));
  if (!user?.id) fail(401, 'Potrebna je prijava.');
  return user;
}

export function validId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}

export async function authorize(db, user, tenantId, roles = ['owner', 'admin', 'staff', 'accountant']) {
  if (!validId(tenantId)) fail(400, 'Izberite podjetje.');
  const [membership] = await db.UserTenantRole.filter({ user_id: user.id, tenant_id: tenantId });
  if (!membership || !roles.includes(membership.role)) fail(403, 'Za to dejanje nimate dovoljenja.');
  const tenant = await db.Tenant.get(tenantId);
  if (tenant.status === 'suspended') fail(403, 'Podjetje ni aktivno.');
  return { tenant, role: membership.role };
}

export async function owned(db, model, id, tenantId) {
  if (!validId(id)) fail(400, 'Neveljavna izbira.');
  const record = await db[model].get(id);
  if (!record || record.tenant_id !== tenantId) fail(404, 'Zapisa ni mogoče najti.');
  return record;
}
