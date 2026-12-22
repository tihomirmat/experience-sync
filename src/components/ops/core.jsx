import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/workspace';
import { allRows, localTime, message } from '@/lib/operations';
import { useTenant } from '@/components/shared/TenantContext';
import { toast } from 'sonner';

export const euro = (n, currency = 'EUR') =>
  new Intl.NumberFormat('sl-SI', {
    style: 'currency',
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'EUR',
  }).format(n || 0);
export const dateSL = (d) => (d ? d.slice(0, 10).split('-').reverse().join('. ') : '');
export const today = (t) => localTime(new Date().toISOString(), t.timezone).slice(0, 10);
export const pro = (t) => t?.plan !== 'solo';
export const expired = (t) =>
  !!t?.plan &&
  t.plan_state !== 'active' &&
  !(t.plan_state === 'trial' && Date.parse(t.trial_end) > Date.now());
export const host = 'https://experience-sync-pro.base44.app';
export const admin = (r) => ['owner', 'admin'].includes(r);
export async function api(action, data = {}) {
  const res = await base44.functions.invoke('operatorTools', { ...data, action });
  if (!res.data?.ok) throw new Error(res.data?.error || 'Operacija ni uspela.');
  return res.data;
}
export function useJob() {
  const busy = React.useRef(false),
    [pending, setPending] = React.useState(false),
    qc = useQueryClient();
  async function run(fn, success = 'Shranjeno.') {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      await fn();
      qc.invalidateQueries();
      if (success) toast.success(success);
    } catch (e) {
      toast.error(message(e));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return { pending, run };
}
export function useRows(model, enabled = true) {
  const { currentTenant: t } = useTenant();
  return useQuery({
    queryKey: ['ops', model, t?.id],
    queryFn: () => allRows(model, t.id),
    enabled: !!t?.id && enabled,
    retry: 1,
    refetchOnWindowFocus: true,
  });
}
export function Box({ children, title = '', className = '' }) {
  return (
    <section className={'es-box ' + className}>
      {title && <h2 className="font-semibold text-lg mb-3">{title}</h2>}
      {children}
    </section>
  );
}
export function Field({ label, children }) {
  return (
    <label className="block min-w-0 text-sm font-medium">
      <span className="block mb-1.5">{label}</span>
      {children}
    </label>
  );
}
export function Copy({ value, label = 'Kopiraj povezavo' }) {
  const [manual, setManual] = React.useState(false);
  return (
    <>
      <button
        type="button"
        className="es-light"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            toast.success('Kopirano.');
          } catch {
            setManual(true);
          }
        }}
      >
        {label}
      </button>
      {manual && (
        <textarea
          readOnly
          aria-label={label}
          onFocus={(e) => e.target.select()}
          className="es-field w-full"
          value={value}
        />
      )}
    </>
  );
}
export function download(text, filename, mime) {
  const a = document.createElement('a'),
    url = URL.createObjectURL(new Blob([text], { type: mime }));
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export function EventLinks({ start, end = '', title, place = '', duration = 60, english = false }) {
  if (!start || !Number.isFinite(Date.parse(start))) return null;
  const stamp = (d) => new Date(d).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const from = stamp(start),
    to = stamp(Date.parse(end) || Date.parse(start) + (duration || 60) * 60000);
  const link =
    'https://calendar.google.com/calendar/render?' +
    new URLSearchParams({ action: 'TEMPLATE', text: title, dates: from + '/' + to, location: place });
  const safe = (s) =>
    String(s || '')
      .replace(/([\\;,])/g, '\\$1')
      .replace(/[\r\n]+/g, ' ');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Experience Sync//SL',
    'BEGIN:VEVENT',
    'UID:' + from + '-' + encodeURIComponent(title) + '@experience-sync',
    'DTSTAMP:' + stamp(Date.now()),
    'DTSTART:' + from,
    'DTEND:' + to,
    'SUMMARY:' + safe(title),
    'LOCATION:' + safe(place),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
  return (
    <div className="flex flex-wrap gap-3 text-sm text-teal-800 items-center">
      <a href={link} rel="noreferrer" target="_blank" className="underline py-2">
        {english ? 'Google Calendar' : 'Google Koledar'} ↗
      </a>
      <button
        type="button"
        className="underline py-2"
        onClick={() => download(ics, 'termin.ics', 'text/calendar;charset=utf-8')}
      >
        {english ? 'Save' : 'Shrani'} .ics
      </button>
    </div>
  );
}
