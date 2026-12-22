import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { base44 } from '@/api/workspace';
import { useTenant } from '@/components/shared/TenantContext';
import { Field, Box, api, useJob, Copy, pro, host, dateSL, expired } from './core';
const plans = [
  {
    id: 'solo',
    name: 'Solo',
    price: '9,90 €',
    description: 'Za samostojnega ponudnika',
    features: [
      '1 uporabnik',
      'Neomejeno doživetij in rezervacij',
      'Koledar, stranke in spletne rezervacije',
      'Čakalni seznam, računi in izvoz CSV',
    ],
  },
  {
    id: 'team',
    name: 'Ekipa',
    price: '19 €',
    description: 'Za ponudnika z ekipo',
    features: [
      'Vse iz paketa Solo',
      'Do 3 uporabniki, vključno z lastnikom',
      'Razpored vodnikov in opreme',
      'Stroški, rezultat po doživetjih in darilni boni',
      'Osnutki opomnikov in prošenj za oceno',
    ],
  },
];
function Pricing({ selected, choose }) {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {plans.map((p) => (
        <button
          key={p.id}
          type="button"
          disabled={!choose}
          aria-pressed={selected === p.id}
          onClick={() => choose?.(p.id)}
          className={
            'text-left es-box !border-2 flex flex-col gap-2 ' + (selected === p.id ? '!border-teal-700' : '')
          }
        >
          <span className="flex items-center justify-between w-full font-bold text-xl">
            {p.name}
            {selected === p.id && <CheckCircle2 className="text-teal-700" />}
          </span>
          <span className="text-sm text-slate-500">{p.description}</span>
          <span className="text-3xl font-semibold tracking-tight mb-3">
            {p.price}
            <small className="text-sm text-slate-500"> / mesec</small>
          </span>
          {p.features.map((f) => (
            <span key={f} className="text-sm flex items-start gap-2">
              <span className="text-teal-700">✓</span>
              {f}
            </span>
          ))}
        </button>
      ))}
    </div>
  );
}
export function Start({ join }) {
  const { refreshTenants } = useTenant(),
    nav = useNavigate(),
    { run, pending } = useJob();
  const [name, setName] = useState(''),
    [plan, setPlan] = useState('solo');
  async function finish() {
    const r = join ? await api('join', { id: join }) : await api('register', { name, plan });
    localStorage.setItem('currentTenantId', r.id);
    nav('/', { replace: true });
    await refreshTenants();
  }
  return (
    <main className="max-w-3xl mx-auto my-10 space-y-5">
      {join ? (
        <Box title="Povabilo v ekipo">
          <p className="mb-4">Povabilo lahko sprejmete s povabljenim e-poštnim naslovom.</p>
          <button
            disabled={pending}
            className="es-btn"
            onClick={() => run(finish, 'Pridružili ste se ekipi.')}
          >
            Sprejmi povabilo
          </button>{' '}
          <Link to="/">Nazaj</Link>
        </Box>
      ) : (
        <>
          <h1 className="text-3xl font-semibold">Začnite s svojim prvim doživetjem</h1>
          <p>30 dni brezplačno. Brez kartice in brez provizije Experience Sync na rezervacije.</p>
          <Field label="Naziv ponudnika">
            <input
              className="es-field"
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ime podjetja ali kmetije"
            />
          </Field>
          <Pricing selected={plan} choose={setPlan} />
          <button
            className="es-btn w-full"
            disabled={pending || !name.trim()}
            onClick={() => run(finish, 'Podjetje je pripravljeno.')}
          >
            Začni 30-dnevni preizkus
          </button>
        </>
      )}
    </main>
  );
}
export function Subscription() {
  const { currentTenant: t, userRole, refreshTenants } = useTenant(),
    { run, pending } = useJob();
  const [selected, choose] = useState(t.plan_request || t.plan || 'team');
  const { data: me } = useQuery({ queryKey: ['my-profile'], queryFn: () => base44.auth.me() });
  const { data: requests } = useQuery({
    queryKey: ['requests', me?.id],
    queryFn: () => api('requests'),
    enabled: me?.role === 'admin',
  });
  const owner = userRole === 'owner';
  return (
    <div className="max-w-4xl space-y-4">
      <h1 className="text-2xl font-semibold">Izbira paketa</h1>
      <p>
        {!t.plan
          ? 'Obstoječi račun z dostopom do funkcij paketa Ekipa.'
          : (pro(t) ? 'Ekipa' : 'Solo') +
            (t.plan_state === 'trial'
              ? expired(t)
                ? ' · preizkus je potekel'
                : ' · brezplačno do ' + dateSL(t.trial_end)
              : ' · aktivno')}{' '}
        Brez provizije na rezervacije.
      </p>
      <Pricing selected={selected} choose={owner ? choose : undefined} />
      {t.plan_request && (
        <p className="es-box">
          Zahtevek za paket {t.plan_request === 'solo' ? 'Solo' : 'Ekipa'} čaka na potrditev.
        </p>
      )}
      <p className="text-sm text-slate-600">
        Po 30-dnevnem preizkusu skrbnik ročno potrdi izbrani paket. Oddaja zahtevka ne bremeni kartice.
      </p>
      {owner && (
        <button
          className="es-btn"
          disabled={
            pending ||
            t.plan_request === selected ||
            (t.plan_state === 'active' && t.plan === selected && !t.plan_request)
          }
          onClick={() =>
            run(async () => {
              await api('request', { tenant_id: t.id, plan: selected });
              await refreshTenants();
            }, 'Zahtevek je shranjen.')
          }
        >
          Oddaj zahtevek za {selected === 'solo' ? 'Solo' : 'Ekipa'}
        </button>
      )}
      {requests?.items?.length > 0 && (
        <Box title="Zahtevki za skrbnika aplikacije">
          {requests.items.map((row) => (
            <div key={row.id} className="flex items-center justify-between gap-3 py-2">
              <span>
                {row.name} · {row.plan === 'solo' ? 'Solo' : 'Ekipa'}
              </span>
              <button
                disabled={pending}
                className="es-light"
                onClick={() =>
                  confirm('Aktiviram izbrani paket brez samodejnega plačila?') &&
                  run(async () => {
                    await api('activate', { tenant_id: row.id, plan: row.plan });
                    await refreshTenants();
                  })
                }
              >
                Potrdi paket
              </button>
            </div>
          ))}
        </Box>
      )}
    </div>
  );
}
export function Upgrade() {
  return (
    <Box title="Paket Ekipa">
      <p>Ta funkcija je vključena v paket Ekipa za 19 € na mesec.</p>
      <Link className="es-light mt-3" to="/IntegrationSettings?view=plan">
        Primerjaj paketa
      </Link>
    </Box>
  );
}
export function Team() {
  const { currentTenant: t, userRole } = useTenant(),
    tenant_id = t.id,
    { run, pending } = useJob();
  const [email, setEmail] = useState(''),
    [role, setRole] = useState('staff');
  const { data, isError } = useQuery({
    queryKey: ['members', t.id],
    queryFn: () => api('members', { tenant_id }),
  });
  const labels = { staff: 'Sodelavec', owner: 'Lastnik', accountant: 'Računovodstvo', admin: 'Skrbnik' };
  if (!pro(t)) return <Upgrade />;
  if (isError) return <p>Članov ni bilo mogoče naložiti.</p>;
  if (!data) return <p>Nalagam člane …</p>;
  return (
    <div className="max-w-2xl space-y-4">
      <Box title={'Ekipa · ' + data.members.length + ' od 3'}>
        {data.members.map((m) => (
          <div key={m.id} className="py-2 border-b flex items-center justify-between gap-2">
            <div>
              {m.email || m.name}
              <div className="text-sm text-slate-500">{labels[m.role]}</div>
            </div>
            {userRole === 'owner' && ['staff', 'accountant'].includes(m.role) && (
              <button
                className="es-light"
                onClick={() =>
                  confirm('Odstranim dostop tega uporabnika?') &&
                  run(() => api('remove', { tenant_id, id: m.id }))
                }
              >
                Odstrani
              </button>
            )}
          </div>
        ))}
      </Box>
      <Box title="Dodaj sodelavca">
        <p className="text-sm text-slate-600 mb-4">
          Kopirajte povezavo in jo predajte sodelavcu. Velja 7 dni samo za vpisani e-naslov.
        </p>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api('invite', { tenant_id, email, role });
              setEmail('');
            }, 'Povezava je pripravljena.');
          }}
        >
          <Field label="E-pošta">
            <input
              type="email"
              required
              className="es-field"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Vloga">
            <select className="es-field" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="staff">Sodelavec</option>
              <option value="accountant">Računovodstvo</option>
            </select>
          </Field>
          <button className="es-btn" disabled={pending || data.members.length + data.invites.length >= 3}>
            Ustvari povabilo
          </button>
        </form>
        {data.invites.map((i) => (
          <div key={i.id} className="mt-4">
            <p>{i.email}</p>
            <Copy value={host + '/?join=' + i.id} />{' '}
            <button className="es-light" onClick={() => run(() => api('revoke', { tenant_id, id: i.id }))}>
              Prekliči
            </button>
          </div>
        ))}
      </Box>
    </div>
  );
}
export function WorkspaceSettings() {
  const { currentTenant: t, refreshTenants } = useTenant(),
    { run, pending } = useJob();
  const [v, set] = useState({ ...t });
  const url = host + '/Book?ponudnik=' + encodeURIComponent(t.shop_slug || '');
  const messages = location.pathname.toLowerCase().includes('integrationsettings');
  const field = (k, label, ph) => (
    <Field label={label}>
      <input
        className="es-field"
        value={v[k] || ''}
        placeholder={ph}
        onChange={(e) => set({ ...v, [k]: e.target.value })}
      />
    </Field>
  );
  return (
    <div className="max-w-2xl space-y-4">
      <Box title={messages ? 'Osnutki za goste' : 'Spletne rezervacije'}>
        <div className="grid gap-4">
          {messages ? (
            <>
              <p className="text-sm">
                Aplikacija sestavi osnutke za nove rezervacije. Vsako sporočilo pregledate in pošljete sami.
              </p>
              {field('review_url', 'Povezava do ocene v Googlu', 'https://…')}
              {[
                ['auto_confirm', 'Potrditev rezervacije'],
                ['auto_remind', 'Opomnik dan pred obiskom'],
                ['auto_review', 'Prošnja za oceno po obisku'],
              ].map(([key, label], i) => (
                <label key={key} className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 accent-teal-700"
                    checked={!!v[key]}
                    disabled={i > 0 && !pro(t)}
                    onChange={(e) => set({ ...v, [key]: e.target.checked })}
                  />
                  {label}
                  {i > 0 && !pro(t) ? ' · Ekipa' : ''}
                </label>
              ))}
              <Link className="underline text-teal-800" to="/Bookings?view=drafts">
                Odpri osnutke
              </Link>
            </>
          ) : (
            <>
              <p className="text-sm">
                Izberite kratek naslov. Na strani bodo prikazana aktivna doživetja z nastavljeno povezavo za
                rezervacije. Če naslov izbrišete, se stran skrije.
              </p>
              {field('shop_slug', 'Naslov ponudnika', 'npr. dolina-soca')}
              {field('agent_url', 'Povezava do vaše Agentke.si (neobvezno)', 'https://…')}
            </>
          )}
          <button
            className="es-btn"
            disabled={pending}
            onClick={() =>
              run(async () => {
                await api('settings', {
                  tenant_id: t.id,
                  shop_slug: v.shop_slug,
                  agent_url: v.agent_url,
                  review_url: v.review_url,
                  auto_confirm: v.auto_confirm,
                  auto_remind: pro(t) && v.auto_remind,
                  auto_review: pro(t) && v.auto_review,
                });
                await refreshTenants();
              })
            }
          >
            Shrani nastavitve
          </button>
        </div>
      </Box>
      {!messages && t.shop_slug && (
        <Box title="Povezava za goste">
          <a
            target="_blank"
            rel="noreferrer"
            className="block text-teal-800 underline mb-3"
            href={'/Book?ponudnik=' + encodeURIComponent(t.shop_slug)}
          >
            Odpri predogled ↗
          </a>
          <p className="text-sm mb-3">{url}</p>
          <div className="flex flex-wrap gap-2">
            <Copy value={url} />
            <Copy
              label="Kopiraj kodo za WordPress"
              value={
                '<iframe title="Rezervacije" src="' +
                url +
                '" loading="lazy" style="border:0;width:100%;height:85vh;min-height:560px"></iframe>'
              }
            />
          </div>
          <p className="text-sm mt-4 text-slate-600">
            Kodo vstavite v blok HTML po meri. Za obisk brez prijave mora biti objavljena stran javno
            dostopna.
          </p>
        </Box>
      )}
    </div>
  );
}
