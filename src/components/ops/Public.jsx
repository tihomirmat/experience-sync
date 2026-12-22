import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, Box, Field, euro } from './core';
export function Directory({ slug }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['public-site', slug],
    queryFn: () => api('directory', { slug }),
    retry: false,
  });
  if (isLoading || isError)
    return (
      <p className="p-8 text-center">{isLoading ? 'Nalagam doživetja …' : 'Stran ponudnika ni na voljo.'}</p>
    );
  return (
    <main className="bg-[#f4f7f6] min-h-screen p-4">
      <div className="max-w-4xl mx-auto py-6 space-y-6">
        <header className="rounded-3xl bg-[#114b47] text-white px-6 py-10">
          <p className="text-teal-100 text-sm">Spletne rezervacije</p>
          <h1 className="font-semibold text-3xl tracking-tight mt-2">{data.name}</h1>
        </header>
        {!data.items.length && <p>Trenutno ni objavljenih doživetij.</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {data.items.map((e) => (
            <article key={e.slug} className="es-box flex flex-col gap-3">
              {e.image && (
                <img src={e.image} alt="" className="object-cover rounded-xl aspect-[16/9] w-full" />
              )}
              <h2 className="text-xl font-semibold">{e.title}</h2>
              <p className="text-slate-600 text-sm">{e.description}</p>
              <p className="font-medium mt-auto">
                {e.duration ? e.duration + ' min · ' : ''}
                {e.price != null ? 'od ' + euro(e.price, e.currency) : 'Po dogovoru'}
              </p>
              <a
                className="es-btn"
                href={'/Book?exp=' + encodeURIComponent(e.slug) + '&ponudnik=' + encodeURIComponent(slug)}
              >
                Preveri termine
              </a>
            </article>
          ))}
        </div>
        {/^https:\/\//.test(data.agent) && (
          <a className="es-light" target="_blank" rel="noreferrer" href={data.agent}>
            Vprašajte Agentko ↗
          </a>
        )}
      </div>
    </main>
  );
}
export function WaitForm({ items, slug, zone, en }) {
  const [id, choose] = useState(items[0].id),
    [state, set] = useState(''),
    [form, update] = useState({ name: '', email: '', pax: 1, consent: false, website: '' });
  if (state === 'ok')
    return (
      <Box>
        {en
          ? 'You are on the waiting list. This is not a confirmed booking.'
          : 'Vpisani ste na čakalni seznam. Rezervacija še ni potrjena.'}
      </Box>
    );
  return (
    <details className="es-box">
      <summary className="cursor-pointer font-semibold text-teal-800">
        {en ? 'Sold out dates · Join waitlist' : 'Zasedeni termini · Prijava na čakalni seznam'}
      </summary>
      <form
        className="grid gap-3 mt-4"
        onSubmit={async (e) => {
          e.preventDefault();
          set('saving');
          try {
            await api('wait', { id, slug, ...form });
            set('ok');
          } catch {
            set('error');
          }
        }}
      >
        <Field label={en ? 'Date' : 'Termin'}>
          <select className="es-field" value={id} onChange={(e) => choose(e.target.value)}>
            {items.map((row) => (
              <option key={row.id} value={row.id}>
                {new Date(row.start_at).toLocaleString(en ? 'en-GB' : 'sl-SI', {
                  timeZone: zone,
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </option>
            ))}
          </select>
        </Field>
        <Field label={en ? 'Name' : 'Ime in priimek'}>
          <input
            className="es-field"
            autoComplete="name"
            required
            maxLength={120}
            value={form.name}
            onChange={(e) => update({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label={en ? 'Email' : 'E-pošta'}>
          <input
            type="email"
            autoComplete="email"
            required
            className="es-field"
            value={form.email}
            onChange={(e) => update({ ...form, email: e.target.value })}
          />
        </Field>
        <Field label={en ? 'Guests' : 'Število oseb'}>
          <input
            className="es-field"
            required
            type="number"
            min="1"
            max="30"
            value={form.pax || ''}
            onChange={(e) => update({ ...form, pax: Number(e.target.value) })}
          />
        </Field>
        <input
          hidden
          tabIndex={-1}
          autoComplete="off"
          name="website"
          value={form.website}
          onChange={(e) => update({ ...form, website: e.target.value })}
        />
        <label className="text-sm">
          <input
            type="checkbox"
            required
            checked={form.consent}
            onChange={(e) => update({ ...form, consent: e.target.checked })}
          />{' '}
          {en
            ? 'I agree to be contacted about this date.'
            : 'Dovoljujem uporabo podatkov za obvestilo o sprostitvi termina.'}
        </label>
        {state === 'error' && (
          <p role="alert">
            {en
              ? 'Check the details and reload availability.'
              : 'Preverite podatke in osvežite razpoložljivost termina.'}
          </p>
        )}
        <button disabled={!form.consent || state === 'saving'} className="es-btn">
          {en ? 'Join waitlist' : 'Vpiši me na čakalni seznam'}
        </button>
      </form>
    </details>
  );
}
