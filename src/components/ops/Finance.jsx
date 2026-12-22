import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTenant } from '@/components/shared/TenantContext';
import { Box, Field, api, useJob, useRows, euro, admin, pro, today, dateSL, download } from './core';
import { Upgrade } from './Account';
import { calculate, csv } from './numbers';
export function useSales() {
  const { currentTenant: t, userRole } = useTenant(),
    costs = pro(t) && userRole !== 'staff';
  const queries = [
    useRows('Booking'),
    useRows('ExpenseLog', costs),
    useRows('Payment'),
    useRows('Invoice'),
    useRows('Experience'),
  ];
  const [bookings = [], expenses = [], payments = [], invoices = [], experiences = []] = queries.map(
    (q) => q.data,
  );
  return {
    bookings,
    expenses,
    payments,
    invoices,
    experiences,
    costs,
    loading: queries.some((q) => q.isLoading),
    failed: queries.some((q) => q.isError),
  };
}
export function Stats({ values }) {
  return (
    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
      {values.map(([label, value], i) => (
        <div
          key={label}
          className={
            'rounded-2xl p-4 border ' +
            (i === 0 ? 'bg-[#114b47] text-white border-transparent' : 'bg-white border-[#dfe9e6]')
          }
        >
          <div className={'text-xs font-medium mb-2 ' + (i === 0 ? 'text-teal-100' : 'text-slate-500')}>
            {label}
          </div>
          <div className="text-xl xl:text-2xl font-semibold tracking-tight">{value}</div>
        </div>
      ))}
    </div>
  );
}
export function Breakdown({ totals, experiences, costs, currency = 'EUR' }) {
  const max = Math.max(...totals.groups.map((g) => g.amount), 1);
  return (
    <Box title="Po doživetjih">
      {!totals.groups.length ? (
        <p className="text-slate-500 text-sm">V tem mesecu še ni zabeleženih zneskov.</p>
      ) : (
        totals.groups.map((g) => (
          <div key={g.id} className="mb-4 last:mb-0">
            <div className="flex items-start justify-between gap-3 text-sm font-medium">
              <span>
                {g.title ||
                  experiences.find((x) => x.id === g.id)?.title_sl ||
                  experiences.find((x) => x.id === g.id)?.title_en ||
                  'Splošni stroški'}
              </span>
              <span className="shrink-0">{euro(g.amount / 100, currency)}</span>
            </div>
            <div className="mt-2 mb-1 bg-slate-100 h-2 rounded-full">
              <div
                className="h-full rounded-full bg-teal-600"
                style={{ width: (100 * g.amount) / max + '%' }}
              />
            </div>
            {costs && (
              <div className="text-xs text-slate-500">
                Po provizijah in stroških {euro((g.amount - g.fee - g.costs) / 100, currency)}
              </div>
            )}
          </div>
        ))
      )}
    </Box>
  );
}
export function Finance() {
  const { currentTenant: t } = useTenant(),
    tenant_id = t.id;
  const { bookings, expenses, payments, invoices, experiences, costs, loading, failed } = useSales();
  const [month, setMonth] = useState(today(t).slice(0, 7)),
    [currency, setCurrency] = useState('EUR');
  const [form, set] = useState({ title: '', amount: '', date: today(t), experience_id: '' });
  const [add, setAdd] = useState(new URLSearchParams(location.search).has('new'));
  const { run, pending } = useJob();
  if (failed) return <p role="alert">Finančnih podatkov ni bilo mogoče naložiti. Osvežite stran.</p>;
  if (loading) return <p>Nalagam poslovanje …</p>;
  const currencies = [...new Set(['EUR', ...bookings.map((b) => b.currency || 'EUR')])];
  const totals = calculate(bookings, expenses, payments, invoices, month, currency);
  const format = (n) => euro(n, currency),
    showCosts = costs && currency === 'EUR';
  const name = (id) =>
    experiences.find((x) => x.id === id)?.title_sl ||
    experiences.find((x) => x.id === id)?.title_en ||
    'Splošno';
  const exportFile = () =>
    download(
      csv([
        ['Vrsta', 'Datum', 'Sklic', 'Opis', 'Valuta', 'Znesek', 'Provizija', 'Preostanek', 'Status'],
        ...totals.rows.map((r) => [
          'Rezervacija',
          r.departure_date,
          r.id,
          r.experience_title,
          currency,
          r.gross_total || 0,
          r.commission_total || 0,
          totals.balance(r),
          r.status,
        ]),
        ...totals.costs.map((r) => [
          'Strošek',
          r.date,
          r.id,
          r.title + ' · ' + name(r.experience_id),
          currency,
          -r.amount,
          '',
          '',
          r.state,
        ]),
        ...invoices
          .filter((r) => r.issue_date?.startsWith(month) && (r.currency || 'EUR') === currency)
          .map((r) => [
            'Dokument',
            r.issue_date,
            r.invoice_number,
            r.invoice_type,
            currency,
            r.gross_total,
            '',
            '',
            r.status,
          ]),
        ...payments
          .filter((r) => r.payment_date?.startsWith(month) && (r.currency || 'EUR') === currency)
          .map((r) => [
            'Plačilo',
            r.payment_date,
            r.booking_id,
            r.provider,
            currency,
            r.status === 'refunded' ? 0 : (r.amount || 0) - (r.refunded_amount || 0),
            '',
            '',
            r.status,
          ]),
      ]),
      'poslovanje-' + month + '-' + currency + '.csv',
      'text/csv;charset=utf-8',
    );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-3 items-center">
        <h1 className="mr-auto text-2xl font-semibold">Poslovanje</h1>
        <input
          type="month"
          aria-label="Mesec"
          className="es-field !w-auto"
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
        {currencies.length > 1 && (
          <select
            aria-label="Valuta"
            className="es-field !w-auto"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
          >
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        )}
        <button className="es-light" onClick={exportFile}>
          Izvozi CSV
        </button>
        {showCosts && (
          <button className="es-btn" onClick={() => setAdd(!add)}>
            {add ? 'Zapri vnos' : '+ Strošek'}
          </button>
        )}
      </div>
      {add && showCosts && (
        <Box title="Nov strošek">
          <form
            className="grid md:grid-cols-2 gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api('cost', { tenant_id, ...form, amount: Number(form.amount) });
                setMonth(form.date.slice(0, 7));
                set({ ...form, title: '', amount: '' });
                setAdd(false);
              });
            }}
          >
            <Field label="Opis stroška">
              <input
                required
                maxLength={120}
                className="es-field"
                value={form.title}
                onChange={(e) => set({ ...form, title: e.target.value })}
              />
            </Field>
            <Field label="Znesek (€)">
              <input
                required
                type="number"
                step=".01"
                min=".01"
                inputMode="decimal"
                className="es-field"
                value={form.amount}
                onChange={(e) => set({ ...form, amount: e.target.value })}
              />
            </Field>
            <Field label="Datum">
              <input
                type="date"
                required
                className="es-field"
                value={form.date}
                onChange={(e) => set({ ...form, date: e.target.value })}
              />
            </Field>
            <Field label="Doživetje">
              <select
                className="es-field"
                value={form.experience_id}
                onChange={(e) => set({ ...form, experience_id: e.target.value })}
              >
                <option value="">Splošni stroški</option>
                {experiences.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title_sl || r.title_en}
                  </option>
                ))}
              </select>
            </Field>
            <button disabled={pending} className="es-btn">
              Shrani strošek
            </button>
          </form>
        </Box>
      )}
      <Stats
        values={[
          ['Vrednost rezervacij', format(totals.gross)],
          ['Provizije', format(totals.fee)],
          ...(showCosts
            ? [
                ['Stroški', format(totals.cost)],
                ['Rezultat', format(totals.result)],
              ]
            : [
                ['Po provizijah', format(totals.gross - totals.fee)],
                ['Za plačilo', format(totals.open)],
              ]),
        ]}
      />
      <p className="text-sm text-slate-500">
        Upoštevane so potrjene in opravljene rezervacije po datumu obiska.{' '}
        {showCosts ? 'Rezultat je bruto vrednost, zmanjšana za provizije in vnesene stroške.' : ''} Plačila se
        upoštevajo po evidenci plačil ali po plačanem računu.
      </p>
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Breakdown totals={totals} experiences={experiences} costs={showCosts} currency={currency} />
        <Box title={'Za plačilo · ' + format(totals.open)}>
          {totals.rows
            .filter((r) => totals.balance(r) > 0)
            .map((r) => (
              <Link
                className="flex justify-between gap-2 py-3 border-t text-sm"
                key={r.id}
                to={'/Bookings?id=' + r.id}
              >
                <span>
                  {r.customer_name} · {dateSL(r.departure_date)}
                </span>
                <strong>{format(totals.balance(r))}</strong>
              </Link>
            ))}
          {totals.open === 0 && <p className="text-sm text-slate-500">Ni odprtih zneskov.</p>}
        </Box>
      </div>
      {showCosts && totals.costs.length > 0 && (
        <Box title="Stroški">
          {totals.costs.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center py-2 gap-2 border-t">
              <div className="mr-auto">
                <span>{c.title}</span>
                <p className="text-xs">
                  {dateSL(c.date)} · {name(c.experience_id)}
                </p>
              </div>
              <b>{format(c.amount)}</b>
              <button
                className="es-light"
                disabled={pending}
                onClick={() =>
                  confirm('Izločim strošek iz seštevka?') &&
                  run(() => api('voidCost', { tenant_id, id: c.id }))
                }
              >
                Razveljavi
              </button>
            </div>
          ))}
        </Box>
      )}
      {!pro(t) && (
        <Link className="es-light" to="/IntegrationSettings?view=plan">
          Stroški in rezultat v paketu Ekipa →
        </Link>
      )}
    </div>
  );
}
export function Vouchers() {
  const { currentTenant: t, userRole } = useTenant(),
    tenant_id = t.id;
  const { data: items = [], isError } = useRows('GiftVoucher', pro(t)),
    { pending, run } = useJob();
  const [form, set] = useState({ amount: '', recipient: '', valid_until: '' }),
    [term, search] = useState(''),
    [print, select] = useState(null);
  if (!pro(t)) return <Upgrade />;
  if (isError) return <p>Bonov ni bilo mogoče naložiti.</p>;
  return (
    <div className="space-y-4 max-w-3xl">
      <h1 className="text-2xl font-semibold">Darilni boni</h1>
      {admin(userRole) && (
        <Box title="Nov bon">
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                const out = await api('voucher', { tenant_id, ...form, amount: Number(form.amount) });
                set({ amount: '', recipient: '', valid_until: '' });
                search(out.code);
              }, 'Bon je pripravljen.');
            }}
          >
            <Field label="Prejemnik (neobvezno)">
              <input
                className="es-field"
                value={form.recipient}
                onChange={(e) => set({ ...form, recipient: e.target.value })}
              />
            </Field>
            <Field label="Vrednost (€)">
              <input
                className="es-field"
                type="number"
                min=".01"
                step=".01"
                required
                value={form.amount}
                onChange={(e) => set({ ...form, amount: e.target.value })}
              />
            </Field>
            <Field label="Velja do">
              <input
                required
                className="es-field"
                type="date"
                min={today(t)}
                value={form.valid_until}
                onChange={(e) => set({ ...form, valid_until: e.target.value })}
              />
            </Field>
            <button className="es-btn self-end" disabled={pending}>
              Ustvari bon
            </button>
          </form>
          <p className="text-sm text-slate-500 mt-3">
            Bon se unovči v celoti. Izdaja in unovčenje sta ločena od evidence plačil.
          </p>
        </Box>
      )}
      <input
        className="es-field"
        placeholder="Išči po kodi ali prejemniku"
        value={term}
        onChange={(e) => search(e.target.value)}
      />
      {items
        .filter((b) => (b.code + ' ' + b.recipient).toLowerCase().includes(term.trim().toLowerCase()))
        .map((b) => {
          const active = b.state === 'active' && b.valid_until >= today(t);
          return (
            <Box key={b.id}>
              <div className="flex gap-2 flex-wrap items-center">
                <div className="mr-auto">
                  <div className="font-semibold">
                    {b.code} · {euro(b.amount)}
                  </div>
                  <p>
                    {b.recipient} ·{' '}
                    {b.state === 'used'
                      ? 'Unovčen'
                      : active
                        ? 'Velja do ' + dateSL(b.valid_until)
                        : 'Potekel'}
                  </p>
                </div>
                {active && (
                  <button
                    className="es-light"
                    onClick={() => {
                      select(b);
                      setTimeout(() => window.print(), 180);
                    }}
                  >
                    Tisk / PDF
                  </button>
                )}
                {active && userRole !== 'accountant' && (
                  <button
                    className="es-btn"
                    disabled={pending}
                    onClick={() =>
                      confirm('Unovčim bon ' + b.code + ' v celoti?') &&
                      run(() => api('redeem', { tenant_id, id: b.id }), 'Bon je unovčen.')
                    }
                  >
                    Unovči
                  </button>
                )}
              </div>
            </Box>
          );
        })}
      {print && (
        <div
          id="bon-tisk"
          className="hidden print:block text-center border-2 border-teal-700 rounded-3xl p-10 space-y-8"
        >
          <h2 className="text-xl">{t.name}</h2>
          <h1 className="text-4xl">Darilni bon</h1>
          <p className="text-3xl">{euro(print.amount)}</p>
          <p>{print.recipient}</p>
          <p className="text-xl font-mono">{print.code}</p>
          <p>Velja do {dateSL(print.valid_until)} · Enkratno unovčenje</p>
        </div>
      )}
    </div>
  );
}
