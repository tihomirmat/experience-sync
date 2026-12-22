import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { base44 } from '@/api/workspace';
import { TenantProvider, useTenant } from './components/shared/TenantContext';
import {
  LayoutDashboard,
  Map,
  Calendar,
  Inbox,
  Users,
  Wallet,
  Settings,
  ChevronDown,
  Menu,
  LogOut,
  Plus,
  MountainSnow,
  Ellipsis,
  ChevronRight,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { admin, pro, expired } from './components/ops/core';
import { Start, WorkspaceSettings, Subscription, Team } from './components/ops/Account';
import { Queue, Drafts, Schedule } from './components/ops/Guests';
import { Finance, Vouchers } from './components/ops/Finance';
function allowed(page, role) {
  if (!role) return ['Dashboard', 'IntegrationSettings'].includes(page);
  if (['owner', 'admin'].includes(role)) return true;
  if (['IntegrationSettings', 'Integrations', 'Partners', 'DmoFeeds', 'EmailSequences'].includes(page))
    return false;
  return role !== 'accountant' || !['Monitoring', 'Groups'].includes(page);
}

const sections = [
  {
    name: 'Pregled',
    icon: LayoutDashboard,
    links: [
      ['Dashboard', 'Danes'],
      ['Monitoring', 'Opozorila'],
    ],
  },
  {
    name: 'Koledar',
    icon: Calendar,
    links: [
      ['CalendarDepartures', 'Koledar'],
      ['CalendarDepartures?view=schedule', 'Seznam terminov'],
    ],
  },
  {
    name: 'Rezervacije',
    icon: Inbox,
    links: [
      ['Bookings', 'Rezervacije'],
      ['Bookings?view=queue', 'Čakalni seznam'],
      ['Bookings?view=drafts', 'Opomniki'],
      ['Email', 'E-pošta'],
      ['EmailSequences', 'Zaporedja'],
    ],
  },
  {
    name: 'Doživetja',
    icon: Map,
    links: [
      ['Experiences', 'Doživetja'],
      ['Experiences?view=shop', 'Spletna stran in WordPress'],
      ['Partners', 'Partnerji'],
      ['DmoFeeds', 'Turistični portali'],
    ],
  },
  {
    name: 'Stranke',
    icon: Users,
    links: [
      ['Customers', 'Stranke'],
      ['Groups', 'Skupine in ponudbe'],
      ['Companies', 'Podjetja'],
    ],
  },
  {
    name: 'Finance',
    icon: Wallet,
    links: [
      ['Invoices?view=finance', 'Poslovanje'],
      ['Invoices', 'Računi'],
      ['Invoices?view=vouchers', 'Darilni boni'],
      ['Reports', 'Poročila'],
      ['Analytics', 'Analitika'],
    ],
  },
  {
    name: 'Nastavitve',
    icon: Settings,
    links: [
      ['IntegrationSettings', 'Podjetje'],
      ['IntegrationSettings?view=plan', 'Paketa'],
      ['IntegrationSettings?view=team', 'Ekipa'],
      ['IntegrationSettings?view=messages', 'Obvestila'],
      ['Integrations', 'Povezave'],
    ],
  },
];
const custom = {
  'Bookings?view=queue': Queue,
  'Bookings?view=drafts': Drafts,
  'CalendarDepartures?view=schedule': Schedule,
  'Experiences?view=shop': WorkspaceSettings,
  'IntegrationSettings?view=messages': WorkspaceSettings,
  'IntegrationSettings?view=plan': Subscription,
  'IntegrationSettings?view=team': Team,
  'Invoices?view=finance': Finance,
  'Invoices?view=vouchers': Vouchers,
};
function LayoutInner({ children, currentPageName }) {
  const { currentTenant: t, tenants, userRole: role, switchTenant } = useTenant();
  const [drawer, setDrawer] = useState(''),
    [user, setUser] = useState(null);
  const loc = useLocation(),
    navigate = useNavigate();
  const q = new URLSearchParams(loc.search),
    view = q.get('view');
  const route = currentPageName + (view ? '?view=' + view : '');
  const Content = custom[route];
  const section =
    sections.find((g) => g.links.some(([url]) => url.split('?')[0] === currentPageName)) || sections[0];
  const can = (url) =>
    allowed(url.split('?')[0], role) &&
    (!['shop', 'messages', 'team', 'plan'].includes(url.split('?view=')[1]) || admin(role)) &&
    !(url.endsWith('queue') && role === 'accountant');
  const items = sections.filter((g) => can(g.links[0][0]));
  const links = section.links.filter(([url]) => can(url));
  useEffect(() => {
    base44.auth
      .me()
      .then(setUser)
      .catch(() => {});
  }, []);
  useEffect(() => setDrawer(''), [loc.key]);
  const ensurePlan = expired(t) && !['plan', 'team'].includes(view);
  const join = q.get('join');
  const brand = (
    <span className="flex items-center gap-2 font-bold tracking-tight text-[16px]">
      <span className="rounded-xl bg-teal-700 text-white p-2">
        <MountainSnow size={20} />
      </span>
      Experience Sync
    </span>
  );
  const profile = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label="Moj račun"
          className="w-10 h-10 rounded-full bg-teal-50 border border-teal-100 text-sm font-bold text-teal-800"
        >
          {user?.full_name?.[0] || 'E'}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem>{user?.email}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => base44.auth.logout()}>
          <LogOut className="w-4 mr-2" />
          Odjava
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const tenant = t && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label={t.name}
          className="text-sm flex items-center justify-between gap-2 w-full min-w-0 bg-slate-50 p-3 rounded-xl font-medium"
        >
          <span className="truncate">{t.name}</span>
          <ChevronDown size={16} className="shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        {tenants.map((row) => (
          <DropdownMenuItem
            key={row.id}
            onClick={() => {
              switchTenant(row);
              navigate(loc.pathname, { replace: true });
            }}
          >
            {row.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const menu = (
    <nav className="space-y-1">
      {items.map((g) => (
        <Link
          className={
            'flex gap-3 items-center p-3 rounded-xl text-sm font-medium ' +
            (section === g ? 'bg-[#e2f2ef] text-teal-900' : 'text-slate-600 hover:bg-gray-50')
          }
          key={g.name}
          to={'/' + g.links[0][0]}
          onClick={() => setDrawer('')}
        >
          <g.icon size={19} />
          {g.name}
        </Link>
      ))}
    </nav>
  );
  const actions = [
    ['Bookings?new=1', 'Nova rezervacija'],
    ['CalendarDepartures?new=1', 'Nov termin'],
    ['Experiences?new=1', 'Novo doživetje'],
    ['Customers?new=1', 'Nova stranka'],
    ...(pro(t) && admin(role) ? [['Invoices?view=finance&new=1', 'Nov strošek']] : []),
  ];
  const quick = role !== 'accountant' && !expired(t);
  if (!t || join)
    return (
      <div className="min-h-screen bg-[#f4f7f6] p-4">
        <header className="flex justify-between max-w-3xl mx-auto">
          {brand}
          {profile}
        </header>
        <Start join={join} />
      </div>
    );
  return (
    <div className="es-shell flex">
      <aside className="hidden lg:flex flex-col w-[238px] shrink-0 border-r bg-white p-4 gap-5 overflow-auto">
        <div className="py-2 px-1">{brand}</div>
        {tenant}
        {quick && (
          <button className="es-btn" onClick={() => setDrawer('new')}>
            <Plus size={18} />
            Dodaj
          </button>
        )}
        {menu}
        <div className="mt-auto flex gap-2 items-center pt-4 border-t">
          {profile}
          <div className="min-w-0 text-sm">
            <div className="truncate font-medium">{user?.full_name}</div>
            {admin(role) && (
              <Link className="text-teal-700 text-xs" to="/IntegrationSettings?view=plan">
                Paket {pro(t) ? 'Ekipa' : 'Solo'} →
              </Link>
            )}
          </div>
        </div>
      </aside>
      <div className="flex flex-col min-w-0 flex-1">
        <header className="lg:hidden bg-white border-b flex items-center gap-2 px-3 py-2">
          <button aria-label="Odpri meni" className="p-2.5" onClick={() => setDrawer('more')}>
            <Menu size={21} />
          </button>
          <div className="flex-1 min-w-0">{tenant}</div>
          {profile}
        </header>
        <main key={loc.pathname + loc.search} className="overflow-y-auto flex-1 p-4 lg:px-8 lg:py-6">
          <div className="mx-auto max-w-[1270px] pb-6">
            {links.length > 1 && (
              <div className="es-scroll flex gap-2 mb-5 overflow-x-auto pb-1">
                {links.map(([url, label]) => (
                  <Link
                    key={url}
                    className={
                      'whitespace-nowrap px-3.5 py-2.5 rounded-xl font-medium text-sm ' +
                      (route === url
                        ? 'bg-[#193d3b] text-white'
                        : 'bg-white border text-slate-600 hover:border-teal-600')
                    }
                    to={'/' + url}
                  >
                    {label}
                  </Link>
                ))}
              </div>
            )}
            {ensurePlan ? (
              <p className="es-box">
                Preizkus je potekel.{' '}
                {admin(role) ? (
                  <Link className="underline" to="/IntegrationSettings?view=plan">
                    Izberite paket
                  </Link>
                ) : (
                  'Obrnite se na lastnika podjetja.'
                )}
              </p>
            ) : can(route) ? (
              Content ? (
                <Content />
              ) : (
                children
              )
            ) : (
              <p className="es-box">
                Za ta pogled nimate dovoljenja.{' '}
                <Link className="underline" to="/">
                  Na pregled
                </Link>
              </p>
            )}
          </div>
        </main>
        <nav
          aria-label="Glavni meni"
          className="lg:hidden flex items-center justify-evenly bg-white pt-1.5 border-t"
          style={{ paddingBottom: 'max(6px,env(safe-area-inset-bottom))' }}
        >
          {[...items.slice(0, 2), null, items[2]].map((g) =>
            g ? (
              <Link
                key={g.name}
                className={
                  'text-[11px] flex-1 flex flex-col gap-1 items-center font-medium py-1 ' +
                  (g === section ? 'text-teal-700' : 'text-slate-500')
                }
                to={'/' + g.links[0][0]}
              >
                <g.icon size={21} />
                {g.name}
              </Link>
            ) : quick ? (
              <button
                key="quick"
                aria-label="Hitri vnos"
                className="es-btn !rounded-2xl !p-3"
                onClick={() => setDrawer('new')}
              >
                <Plus size={23} />
              </button>
            ) : null,
          )}
          <button
            className="text-[11px] flex-1 py-1 flex flex-col items-center gap-1"
            onClick={() => setDrawer('more')}
          >
            <Ellipsis size={21} />
            Več
          </button>
        </nav>
      </div>
      <Dialog open={!!drawer} onOpenChange={(v) => !v && setDrawer('')}>
        <DialogContent className="max-w-sm">
          <DialogTitle>{drawer === 'new' ? 'Hitri vnos' : 'Meni'}</DialogTitle>
          {drawer === 'new' ? (
            <div className="grid gap-2">
              {actions.map(([p, label]) => (
                <Link
                  key={p}
                  className="es-light !justify-between"
                  to={'/' + p}
                  onClick={() => setDrawer('')}
                >
                  {label}
                  <ChevronRight size={17} />
                </Link>
              ))}
            </div>
          ) : (
            menu
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
export default function Layout({ children, currentPageName }) {
  // Public pages render without the admin shell (no sidebar, no tenant context)
  if (currentPageName === 'Book') {
    return <>{children}</>;
  }
  return (
    <TenantProvider>
      <LayoutInner currentPageName={currentPageName}>{children}</LayoutInner>
    </TenantProvider>
  );
}
