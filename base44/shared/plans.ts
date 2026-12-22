import { fail } from './access.ts';
export function live(tenant) {
  return (
    !tenant.plan ||
    tenant.plan_state === 'active' ||
    (tenant.plan_state === 'trial' && Date.parse(tenant.trial_end) > Date.now())
  );
}
export function checkPlan(tenant, pro = false) {
  if (!live(tenant)) fail(403, 'Preizkus je potekel. Izberite paket v nastavitvah.');
  if (pro && tenant.plan === 'solo') fail(403, 'Funkcija je na voljo v paketu Ekipa.');
}
