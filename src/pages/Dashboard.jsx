import React from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronRight, Clock3, Inbox, Users, Plus, Phone } from 'lucide-react';
import { useTenant } from '@/components/shared/TenantContext';
import { Stats, Breakdown, useSales } from '@/components/ops/Finance';
import { Box, useRows, today, euro, dateSL, admin } from '@/components/ops/core';
import { calculate, sales } from '@/components/ops/numbers';
import { localTime } from '@/lib/operations';
export default function Dashboard() {
  const { currentTenant: t, userRole } = useTenant(),
    can = userRole !== 'accountant';
  const { bookings, expenses, payments, invoices, experiences, costs, loading, failed } = useSales();
  const dep = useRows('Departure'),
    inq = useRows('GroupInquiry', can),
    wait = useRows('GuestQueue', can);
  if (failed || [dep, inq, wait].some((x) => x.isError))
    return (
      <Box title="Pregleda ni bilo mogoče naložiti">
        <button className="es-light" onClick={() => location.reload()}>
          Osveži podatke
        </button>
      </Box>
    );
  if (loading || dep.isLoading || inq.isLoading || wait.isLoading)
    return <p role="status">Pripravljam pregled …</p>;
  const day = today(t),
    month = day.slice(0, 7),
    now = localTime(new Date().toISOString(), t.timezone);
  /** @type {Array<Record<string,any>>} */
  const ds = (dep.data || [])
    .map((d) => ({ ...d, local: localTime(d.start_at, t.timezone) }))
    .sort((a, b) => a.local.localeCompare(b.local));
  const current = ds.filter((d) => d.local.startsWith(month) && d.status !== 'cancelled');
  const capacity = current.reduce((s, d) => s + (d.capacity_total || 0), 0),
    left = current.reduce((s, d) => s + (d.capacity_remaining ?? d.capacity_total ?? 0), 0);
  const upcoming = ds.filter((d) => d.status === 'open' && d.local > now);
  const active = experiences.filter((e) => e.status === 'active');
  const available = upcoming.some(
    (d) =>
      active.some((e) => e.id === d.experience_id && e.booking_slug) &&
      (d.capacity_remaining ?? d.capacity_total) > 0,
  );
  const pending = bookings.filter((b) => b.status === 'pending'),
    requests = (inq.data || []).filter((r) => r.status === 'new');
  const ready = (wait.data || []).filter(
    (w) =>
      w.status === 'waiting' &&
      upcoming.some((d) => d.id === w.departure_id && d.capacity_remaining >= w.pax),
  );
  const visits = sales(bookings)
    .filter((b) => b.departure_date === day)
    .sort((a, b) => (a.departure_time || '').localeCompare(b.departure_time || ''));
  const people = visits.reduce((n, b) => n + (b.total_pax || 0), 0);
  const daily = calculate(bookings, expenses, payments, invoices, day),
    totals = calculate(bookings, expenses, payments, invoices, month);
  /** @type {Array<any[]>} */
  const actions = [
    [Inbox, 'Za potrditev', pending.length, '/Bookings?status=pending'],
    ...(can
      ? [
          [Users, 'Nova povpraševanja', requests.length, '/Groups'],
          [Clock3, 'Sproščena mesta za čakajoče', ready.length, '/Bookings?view=queue'],
        ]
      : []),
  ];
  const date = new Date(day + 'T12:00');
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <p className="text-sm text-slate-500 first-letter:uppercase">
            {date.toLocaleDateString('sl-SI', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">Danes pri vas</h1>
        </div>
        {can && (
          <Link className="es-btn" to="/Bookings?new=1">
            <Plus size={18} />
            Rezervacija
          </Link>
        )}
      </header>
      {t.plan_state === 'trial' && admin(userRole) && (
        <Link className="block text-sm text-teal-800" to="/IntegrationSettings?view=plan">
          Preizkus do {dateSL(t.trial_end)} · Izberi paket →
        </Link>
      )}
      {can && !available && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm p-4 bg-amber-50 border border-amber-200 text-amber-950 rounded-2xl">
          <span>
            {!active.length
              ? 'Začnite s prvim doživetjem.'
              : !active.some((e) => e.booking_slug)
                ? 'Za spletne rezervacije doživetju dodajte povezavo.'
                : 'Gostje trenutno ne morejo izbrati prostega termina.'}
          </span>
          <Link
            className="font-semibold underline"
            to={
              !active.length
                ? '/Experiences?new=1'
                : !active.some((e) => e.booking_slug)
                  ? '/Experiences'
                  : '/CalendarDepartures?new=1'
            }
          >
            {!active.length
              ? 'Dodaj doživetje'
              : !active.some((e) => e.booking_slug)
                ? 'Uredi doživetja'
                : 'Dodaj termin'}{' '}
            →
          </Link>
        </div>
      )}
      <Stats
        values={[
          ['Prihodi', visits.length],
          ['Število gostov', people],
          ['Vrednost obiskov', euro(daily.gross)],
          ['Še za plačilo', euro(daily.open)],
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr] items-start">
        <Box title="Današnji gostje">
          {!visits.length && <p className="text-sm text-slate-500 pb-4">Danes ni potrjenih obiskov.</p>}
          {visits.map((b) => (
            <div key={b.id} className="border-t py-3 flex items-center gap-3">
              <Link to={'/Bookings?id=' + b.id} className="flex-1 flex gap-3 items-center">
                <span className="font-semibold text-teal-800">{b.departure_time || '—'}</span>
                <div>
                  <b className="font-medium">
                    {b.customer_name} · {b.total_pax} os.
                  </b>
                  <div className="text-sm text-slate-500">{b.experience_title}</div>
                </div>
              </Link>
              {b.customer_phone && (
                <a aria-label="Pokliči gosta" className="es-light" href={'tel:' + b.customer_phone}>
                  <Phone size={16} />
                </a>
              )}
            </div>
          ))}
          <Link
            className="flex gap-2 text-sm text-teal-800 font-medium items-center pt-2"
            to="/CalendarDepartures?view=schedule"
          >
            <CalendarDays size={17} />
            Prihodnji termini <ChevronRight size={16} />
          </Link>
          {upcoming.slice(0, 3).map((d) => (
            <div className="mt-3 text-sm flex justify-between gap-3" key={d.id}>
              <span>
                {dateSL(d.local)} · {d.local.slice(11)}
                <br />
                {d.experience_title}
              </span>
              <span className="text-teal-800 shrink-0">
                {d.capacity_remaining ?? d.capacity_total} prostih
              </span>
            </div>
          ))}
        </Box>
        <Box title="Za urediti">
          {actions.map(([Icon, label, n, url]) => (
            <Link className="flex items-center py-3 gap-3 border-t text-sm" key={url} to={url}>
              <Icon size={18} className="text-teal-700" />
              <span className="flex-1">{label}</span>
              <span
                className={
                  'rounded-lg px-2 py-1 font-semibold ' + (n ? 'bg-amber-100 text-amber-900' : 'bg-slate-50')
                }
              >
                {n}
              </span>
              <ChevronRight size={16} />
            </Link>
          ))}
          {can && (
            <Link className="es-light w-full mt-2" to="/Bookings?view=drafts">
              Preglej sporočila gostom
            </Link>
          )}
        </Box>
      </div>
      <div className="flex justify-between items-center">
        <h2 className="text-xl tracking-tight font-semibold first-letter:uppercase">
          {date.toLocaleDateString('sl-SI', { month: 'long', year: 'numeric' })}
        </h2>
        <Link className="text-teal-800 text-sm font-medium" to="/Invoices?view=finance">
          Finance →
        </Link>
      </div>
      <Stats
        values={[
          ['Rezervacije', euro(totals.gross)],
          ['Provizije', euro(totals.fee)],
          ...(costs
            ? [
                ['Stroški', euro(totals.cost)],
                ['Rezultat', euro(totals.result)],
              ]
            : [
                ['Za plačilo', euro(totals.open)],
                ['Gostje', totals.rows.reduce((s, b) => s + (b.total_pax || 0), 0)],
              ]),
        ]}
      />
      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-4">
        <Breakdown totals={totals} experiences={experiences} costs={costs} />
        <Box title="Zasedenost terminov">
          <div className="text-3xl font-semibold">
            {capacity ? Math.round(((capacity - left) / capacity) * 100) + ' %' : '—'}
          </div>
          <progress className="mt-4 w-full accent-teal-700" max={capacity || 1} value={capacity - left} />
          <p className="text-sm text-slate-500">
            {capacity - left} od {capacity} mest
          </p>
        </Box>
      </div>
      <p className="text-xs text-slate-500">
        Zneski zajemajo potrjene in opravljene obiske v EUR. Druge valute so ločene v Financah.
      </p>
    </div>
  );
}
