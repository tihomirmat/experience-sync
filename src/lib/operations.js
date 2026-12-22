import { base44 } from '@/api/workspace';

export async function allRows(model, tenant_id, sort = '-created_date') {
  const data = [];
  for (let skip = 0; ; skip += 500) {
    const page = await base44.entities[model].filter({ tenant_id }, sort, 500, skip);
    data.push(...page);
    if (page.length < 500) return data;
  }
}

export function localTime(iso, timezone = 'Europe/Ljubljana') {
  if (!iso) return '';
  if (!/Z$|[+-]\d\d:?\d\d$/i.test(iso)) return iso.slice(0,16);
  return new Intl.DateTimeFormat('sv-SE', { timeZone: timezone, year:'numeric', month:'2-digit',
    day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).format(new Date(iso)).replace(' ','T');
}

export function toInstant(wall, timezone) {
  const utc = Date.parse(wall + 'Z');
  if (!Number.isFinite(utc)) return '';
  let time = utc;
  for (let i=0; i<2; i++) time += utc - Date.parse(localTime(new Date(time).toISOString(),timezone) + 'Z');
  const iso = new Date(time).toISOString();
  return localTime(iso,timezone) === wall.slice(0,16) ? iso : '';
}

export function message(e) {
  return e?.response?.data?.error || e?.data?.error || e?.message || 'Operacija ni uspela.';
}
