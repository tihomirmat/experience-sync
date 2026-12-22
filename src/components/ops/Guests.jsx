import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/workspace';
import { useTenant } from '@/components/shared/TenantContext';
import { localTime, toInstant } from '@/lib/operations';
import { Box, EventLinks, api, useJob, useRows, euro, admin, pro, today, dateSL, Copy } from './core';
const utc = (d, t) => (d ? toInstant(localTime(d, t.timezone), t.timezone) : '');
export function Schedule() {
  const { currentTenant: t, userRole } = useTenant(),
    deps = useRows('Departure'),
    ex = useRows('Experience');
  const [date, set] = useState(today(t)),
    [filter, search] = useState('');
  const rows = (deps.data || [])
    .filter(
      (d) =>
        localTime(d.start_at, t.timezone).slice(0, 10) >= date &&
        [d.guide, d.equipment, d.experience_title].join(' ').toLowerCase().includes(filter.toLowerCase()),
    )
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Seznam terminov</h1>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label="Od datuma"
          type="date"
          className="es-field !w-auto"
          value={date}
          onChange={(e) => set(e.target.value)}
        />
        <input
          className="es-field flex-1 !min-w-[180px]"
          placeholder="Doživetje, vodnik ali oprema"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {deps.isError
        ? 'Napaka pri nalaganju.'
        : deps.isLoading
          ? 'Nalagam …'
          : !rows.length
            ? 'Za izbrano obdobje ni terminov.'
            : null}
      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((d) => {
          const exp = ex.data?.find((e) => e.id === d.experience_id),
            title = exp?.title_sl || exp?.title_en || d.experience_title || 'Termin',
            time = localTime(d.start_at, t.timezone);
          return (
            <Box key={d.id}>
              <p className="font-semibold text-teal-700">
                {dateSL(time)} · {time.slice(11)}{' '}
                {d.end_at ? ' – ' + localTime(d.end_at, t.timezone).slice(11) : ''}
              </p>
              <h2 className="font-semibold text-lg mt-1">{title}</h2>
              <p className="text-sm">
                {d.status === 'open'
                  ? (d.capacity_remaining ?? d.capacity_total) + ' od ' + d.capacity_total + ' prostih mest'
                  : d.status === 'closed'
                    ? 'Zaprto'
                    : 'Odpovedano'}
              </p>
              {d.guide && <p>Vodnik · {d.guide}</p>}
              {d.equipment && <p>Oprema · {d.equipment}</p>}
              {d.status !== 'cancelled' && (
                <EventLinks
                  start={utc(d.start_at, t)}
                  end={utc(d.end_at, t)}
                  duration={exp?.duration_minutes}
                  title={title}
                  place={exp?.meeting_point_address}
                />
              )}
              {d.status === 'open' &&
                utc(d.start_at, t) > new Date().toISOString() &&
                d.capacity_remaining > 0 &&
                userRole !== 'accountant' && (
                  <Link
                    className="es-light mt-2"
                    to={'/Bookings?new=1&exp=' + d.experience_id + '&dep=' + d.id}
                  >
                    Dodaj rezervacijo
                  </Link>
                )}
            </Box>
          );
        })}
      </div>
    </div>
  );
}
export function Queue() {
  const { currentTenant: t } = useTenant(),
    deps = useRows('Departure'),
    ex = useRows('Experience'),
    q = useRows('GuestQueue'),
    { pending, run } = useJob();
  const rows = (q.data || []).filter((w) => w.status === 'waiting').reverse();
  return (
    <div className="space-y-4 max-w-3xl">
      <h1 className="text-2xl font-semibold">Čakalni seznam</h1>
      <p className="text-slate-500 text-sm">
        Ko se sprostijo mesta, se z gostom dogovorite za obisk in potrdite rezervacijo. Prijava na seznam sama
        ne zasede mesta.
      </p>
      {q.isError ? (
        'Seznama ni mogoče naložiti.'
      ) : q.isLoading ? (
        'Nalagam …'
      ) : !rows.length ? (
        <Box>Trenutno ni čakajočih gostov.</Box>
      ) : null}
      {rows.map((w) => {
        const d = deps.data?.find((r) => r.id === w.departure_id),
          e = ex.data?.find((r) => r.id === w.experience_id);
        const time = localTime(d?.start_at, t.timezone);
        const ready =
          d &&
          d.status === 'open' &&
          Date.parse(utc(d.start_at, t)) > Date.now() &&
          d.capacity_remaining >= w.pax;
        const gross_total = Number(((d?.price_cached ?? e?.base_price_from ?? 0) * w.pax).toFixed(2));
        return (
          <Box key={w.id} title={w.name + ' · ' + w.pax + ' os.'}>
            <p>
              {e?.title_sl || e?.title_en} · {dateSL(time)} {time.slice(11)}
            </p>
            <a className="underline text-teal-800" href={'mailto:' + w.email}>
              {w.email}
            </a>
            <div className="flex gap-2 flex-wrap mt-3">
              <button
                className="es-btn"
                disabled={pending || !ready}
                onClick={() =>
                  confirm('Potrdim rezervacijo za ' + w.pax + ' oseb?') &&
                  run(async () => {
                    const out = await base44.functions.invoke('createBooking', {
                      tenant_id: t.id,
                      booking: {
                        experience_id: w.experience_id,
                        departure_id: w.departure_id,
                        wait_id: w.id,
                        gross_total,
                      },
                    });
                    if (!out.data?.booking) throw Error('Rezervacija ni uspela.');
                  }, 'Rezervacija je potrjena.')
                }
              >
                {ready
                  ? 'Potrdi za ' + euro(gross_total, d.currency || e?.currency || 'EUR')
                  : 'Ni dovolj prostih mest'}
              </button>
              <button
                className="es-light"
                disabled={pending}
                onClick={() =>
                  confirm('Zaprem vnos na čakalnem seznamu?') &&
                  run(() => api('dismiss', { tenant_id: t.id, id: w.id }))
                }
              >
                Zapri vnos
              </button>
            </div>
          </Box>
        );
      })}
    </div>
  );
}
export function draftsFor(rows, t, day) {
  const tomorrow = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10),
    out = [];
  for (const b of rows) {
    if (
      !b.customer_email ||
      !b.departure_date ||
      !t.auto_since ||
      !(Date.parse(b.created_date) >= Date.parse(t.auto_since))
    )
      continue;
    const date = dateSL(b.departure_date) + ' ' + (b.departure_time || ''),
      en = b.customer_language === 'en';
    const add = (kind, subject, body) =>
      out.push({
        key: b.id + kind,
        b,
        subject,
        body: (en ? 'Hello' : 'Pozdravljeni') + ',\n\n' + body + '\n\n' + t.name,
      });
    if (t.auto_confirm && b.status === 'confirmed' && b.departure_date >= day)
      add(
        'confirmation',
        en ? 'Booking confirmation' : 'Potrditev rezervacije',
        (en ? 'Your booking is confirmed.' : 'Vaša rezervacija je potrjena.') +
          ' ' +
          b.experience_title +
          ' · ' +
          date +
          ' · ' +
          b.total_pax +
          ' ' +
          (en ? 'guests' : 'os.'),
      );
    if (pro(t) && t.auto_remind && b.status === 'confirmed' && b.departure_date === tomorrow)
      add(
        'reminder',
        en ? 'See you tomorrow' : 'Se vidimo jutri',
        (en ? 'A reminder about your visit tomorrow.' : 'Spomnimo vas na jutrišnji obisk.') +
          ' ' +
          b.experience_title +
          ' · ' +
          date,
      );
    if (
      pro(t) &&
      t.auto_review &&
      t.review_url &&
      b.status === 'completed' &&
      b.departure_date <= day &&
      Date.parse(day) - Date.parse(b.departure_date) <= 7 * 86400000
    )
      add(
        'review',
        en ? 'Thank you for visiting' : 'Hvala za obisk',
        (en ? 'We would appreciate your review.' : 'Hvala, ker ste nas obiskali. Veseli bomo vaše ocene.') +
          ' ' +
          t.review_url,
      );
  }
  return out;
}
export function Drafts() {
  const { currentTenant: t, userRole } = useTenant(),
    query = useRows('Booking');
  const inq = useRows('GroupInquiry', userRole !== 'accountant');
  const [hide, mark] = useState(() => JSON.parse(localStorage.getItem('drafts-' + t.id) || '[]'));
  const rows = draftsFor(query.data || [], t, today(t)).filter((r) => !hide.includes(r.key));
  function save(next) {
    mark(next);
    localStorage.setItem('drafts-' + t.id, JSON.stringify(next));
  }
  return (
    <div className="space-y-4 max-w-3xl">
      <h1 className="text-2xl font-semibold">Sporočila gostom</h1>
      <p className="text-sm text-slate-600">
        Osnutki za nove rezervacije se pripravijo ob odprtju pregleda. Pošiljanje potrdite v e-poštnem
        programu. Skriti osnutki se zapomnijo v tem brskalniku.
      </p>
      {admin(userRole) && (
        <Link className="es-light" to="/IntegrationSettings?view=messages">
          Nastavi obvestila
        </Link>
      )}
      {hide.length > 0 && (
        <button className="es-light ml-2" onClick={() => save([])}>
          Pokaži skrite
        </button>
      )}
      {(inq.data || [])
        .filter((i) => i.status === 'new')
        .map((i) => (
          <Box key={i.id} title={'Povpraševanje · ' + i.contact_name}>
            <Reply inquiry={i} />
          </Box>
        ))}
      {query.isError ? (
        'Napaka pri nalaganju.'
      ) : query.isLoading ? (
        'Nalagam …'
      ) : !rows.length ? (
        <Box>Trenutno ni pripravljenih sporočil.</Box>
      ) : null}
      {rows.map((row) => (
        <Box key={row.key} title={row.subject + ' · ' + row.b.customer_name}>
          <p className="whitespace-pre-line text-sm">{row.body}</p>
          <div className="flex flex-wrap gap-2 mt-4">
            <a
              className="es-btn"
              href={
                'mailto:' +
                encodeURIComponent(row.b.customer_email) +
                '?subject=' +
                encodeURIComponent(row.subject) +
                '&body=' +
                encodeURIComponent(row.body)
              }
            >
              Odpri v e-pošti
            </a>
            <Copy label="Kopiraj" value={row.body} />
            <button className="es-light" onClick={() => save([...hide, row.key])}>
              Skrij
            </button>
          </div>
        </Box>
      ))}
    </div>
  );
}
export function Reply({ inquiry }) {
  const [body, set] = useState(''),
    { run, pending } = useJob();
  return (
    <div className="my-3">
      <button
        type="button"
        className="es-light"
        disabled={pending}
        onClick={() =>
          run(async () => {
            set(
              'Pozdravljeni,\n\nhvala za vaše povpraševanje. Za ' +
                (inquiry.experience_title || 'izbrano doživetje') +
                ' bomo preverili razpoložljivost' +
                (inquiry.requested_date ? ' za ' + dateSL(inquiry.requested_date) : '') +
                (inquiry.group_size ? ' za skupino ' + inquiry.group_size + ' oseb' : '') +
                '. ' +
                (inquiry.requested_date
                  ? 'Vam ustreza tudi drug termin v istem tednu?'
                  : 'Kateri datum in ura bi vam najbolj ustrezala?') +
                '\n\nLep pozdrav',
            );
          }, '')
        }
      >
        {pending ? 'Pripravljam …' : 'Pripravi odgovor'}
      </button>
      {body && (
        <>
          <textarea
            aria-label="Osnutek odgovora"
            className="es-field my-2"
            rows={6}
            value={body}
            onChange={(e) => set(e.target.value)}
          />
          <Copy value={body} label="Kopiraj odgovor" />
        </>
      )}
    </div>
  );
}
