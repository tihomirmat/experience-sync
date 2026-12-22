import { sl } from 'date-fns/locale';
import { allRows, localTime, toInstant, message } from '@/lib/operations';
import { toast } from 'sonner';
import React, { useState } from 'react';
import { base44 } from '@/api/workspace';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenant } from '../components/shared/TenantContext';
import PageHeader from '../components/shared/PageHeader';
import StatusBadge from '../components/shared/StatusBadge';
import EmptyState from '../components/shared/EmptyState';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ChevronLeft, ChevronRight, Plus, Calendar, Users as UsersIcon } from 'lucide-react';
import {
  format, addDays, addWeeks, addMonths,
  startOfWeek, endOfWeek, startOfMonth, endOfMonth,
  eachDayOfInterval, isSameDay, isSameMonth
} from 'date-fns';


function DepartureChip({ dep }) {
  return (
    <div className="bg-blue-50 border border-blue-100 rounded px-1.5 py-0.5 text-[10px] leading-tight hover:bg-blue-100 cursor-pointer truncate">
      <span className="font-medium text-blue-700">
        {dep.start_at ? format(new Date(dep.start_at), 'HH:mm') : '?'}{' '}
      </span>
      <span className="text-gray-600 truncate">{dep.experience_title || 'Odhod'}</span>
    </div>
  );
}

// ── Month View ────────────────────────────────────────────────────────────────
function MonthView({ currentDate, departures, onDayClick }) {
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);
  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd });
  const today = new Date();

  const getDeps = (day) => departures.filter(d => d.start_at && isSameDay(new Date(d.start_at), day));

  return (
    <div>
      {/* Day-of-week headers */}
      <div className="grid grid-cols-7 mb-1">
        {['Pon', 'Tor', 'Sre', 'Čet', 'Pet', 'Sob', 'Ned'].map(d => (
          <div key={d} className="text-center text-xs font-medium text-gray-400 py-1">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 border-l border-t border-gray-100">
        {days.map(day => {
          const deps = getDeps(day);
          const isToday = isSameDay(day, today);
          const inMonth = isSameMonth(day, currentDate);
          return (
            <div
              key={day.toISOString()}
              onClick={() => onDayClick(day)}
              className={`min-h-[58px] sm:min-h-[100px] border-r border-b border-gray-100 p-1.5 cursor-pointer hover:bg-gray-50 transition-colors
                ${!inMonth ? 'bg-gray-50/50' : ''}`}
            >
              <div className={`w-6 h-6 flex items-center justify-center rounded-full text-xs font-medium mb-1
                ${isToday ? 'bg-blue-600 text-white' : inMonth ? 'text-gray-700' : 'text-gray-300'}`}>
                {format(day, 'd',{locale:sl})}
              </div>
              <div className="sm:hidden text-center text-xs text-teal-700">{deps.length||""}</div><div className="space-y-0.5 hidden sm:block">
                {deps.slice(0, 3).map(dep => <DepartureChip key={dep.id} dep={dep} />)}
                {deps.length > 3 && (
                  <div className="text-[10px] text-gray-400 pl-1">+{deps.length - 3} več</div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Week View ─────────────────────────────────────────────────────────────────
function WeekView({ currentDate, departures }) {
  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const today = new Date();

  const getDeps = (day) => departures.filter(d => d.start_at && isSameDay(new Date(d.start_at), day));

  return (
    <div className="grid grid-cols-1 sm:grid-cols-7 gap-2">
      {days.map(day => {
        const deps = getDeps(day);
        const isToday = isSameDay(day, today);
        return (
          <div key={day.toISOString()} className="sm:min-h-[300px]">
            <div className={`text-center mb-2 py-1.5 rounded-lg text-xs font-medium
              ${isToday ? 'bg-blue-600 text-white' : 'bg-gray-50 text-gray-600'}`}>
              <div>{format(day, 'EEE',{locale:sl})}</div>
              <div className="text-lg font-bold">{format(day, 'd',{locale:sl})}</div>
            </div>
            <div className="space-y-1.5">
              {deps.map(dep => (
                <Card key={dep.id} className="border-0 shadow-sm hover:shadow transition-shadow cursor-pointer">
                  <CardContent className="p-2.5">
                    <p className="text-xs font-medium truncate">{dep.experience_title || 'Odhod'}</p>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      {dep.start_at ? format(new Date(dep.start_at), 'HH:mm') : '—'}
                    </p>
                    <div className="flex items-center justify-between mt-1.5">
                      <div className="flex items-center gap-1 text-[10px] text-gray-500">
                        <UsersIcon className="w-3 h-3" />
                        <span>{dep.capacity_remaining ?? '—'}/{dep.capacity_total ?? '—'}</span>
                      </div>
                      <StatusBadge status={dep.status} className="text-[9px] px-1.5 py-0" />
                    </div>
                  </CardContent>
                </Card>
              ))}
              {deps.length === 0 && (
                <div className="text-center text-[10px] text-gray-300 pt-4">—</div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Day View ──────────────────────────────────────────────────────────────────
function DayView({ currentDate, departures }) {
  const dayDeps = departures.filter(d => d.start_at && isSameDay(new Date(d.start_at), currentDate));
  const hours = Array.from({ length: 16 }, (_, i) => i + 6); // 06:00 – 21:00

  const getDepHour = (dep) => dep.start_at ? new Date(dep.start_at).getHours() : null;

  return (
    <div className="border border-gray-100 rounded-lg overflow-hidden">
      <div className="bg-blue-600 text-white text-center py-2 text-sm font-medium">
        {format(currentDate, 'EEEE, d. MMMM yyyy',{locale:sl})}
      </div>
      <div className="divide-y divide-gray-100">
        {hours.map(hour => {
          const hourDeps = dayDeps.filter(d => getDepHour(d) === hour);
          return (
            <div key={hour} className="flex min-h-[56px]">
              <div className="w-16 shrink-0 text-xs text-gray-400 py-2 px-3 border-r border-gray-100 font-mono">
                {String(hour).padStart(2, '0')}:00
              </div>
              <div className="flex-1 p-1.5 flex flex-wrap gap-1.5">
                {hourDeps.map(dep => (
                  <Card key={dep.id} className="border-0 shadow-sm hover:shadow cursor-pointer">
                    <CardContent className="p-2.5 min-w-[180px]">
                      <p className="text-xs font-medium">{dep.experience_title || 'Odhod'}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {format(new Date(dep.start_at), 'HH:mm')}
                        {dep.end_at ? ` – ${format(new Date(dep.end_at), 'HH:mm')}` : ''}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex items-center gap-1 text-[10px] text-gray-500">
                          <UsersIcon className="w-3 h-3" />
                          <span>{dep.capacity_remaining ?? '—'}/{dep.capacity_total ?? '—'}</span>
                        </div>
                        <StatusBadge status={dep.status} className="text-[9px] px-1.5 py-0" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function CalendarDepartures() {
  const { currentTenant, userRole } = useTenant();
  const tenantId = currentTenant?.id;
  const queryClient = useQueryClient();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [view, setView] = useState(window.innerWidth<650?'day':'month');
  const [repeat,repeatSet]=useState(0);
  const [count,countSet]=useState(4);
  const [progress,setProgress]=useState('');
  const [showForm, setShowForm] = useState(userRole!=='accountant' && new URLSearchParams(location.search).has('new'));
  const [form, setForm] = useState(/** @type {Record<string, any>} */ ({status:'open',currency:'EUR'}));

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['departures', tenantId],
    queryFn: () => allRows('Departure', tenantId, 'start_at'),
    enabled: !!tenantId,
  });

  const { data: experiences = [] } = useQuery({
    queryKey: ['experiences', tenantId],
    queryFn: () => base44.entities.Experience.filter({ tenant_id: tenantId }),
    enabled: !!tenantId,
  });

  const zone = currentTenant?.timezone || 'Europe/Ljubljana';
  const departures = items.map(d => ({ ...d, id: d.id, status: d.status, capacity_total: d.capacity_total, capacity_remaining: d.capacity_remaining, start_at: localTime(d.start_at, zone), end_at: localTime(d.end_at, zone) }));
  const start = toInstant(form.start_at,zone);
  const end = toInstant(form.end_at,zone);
  const invalid = !form.experience_id ? 'Izberite doživetje.' :
    !(Date.parse(start) > Date.now()) ? 'Izberite veljaven prihodnji začetek.' :
    form.end_at && !(Date.parse(end) > Date.parse(start)) ? 'Konec mora biti po začetku.' :
    !Number.isInteger(form.capacity_total) || form.capacity_total < 1 ? 'Vnesite število mest (vsaj 1).' :
    repeat && (!Number.isInteger(count)||count<2||count>90)?'Izberite od 2 do 90 terminov.':
    form.price_cached < 0 ? 'Cena ne sme biti negativna.' : '';
  const createMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ async (data) => {
      const n=repeat?count:1;
      const shift=(wall,i)=>toInstant(new Date(Date.parse(wall+'Z')+i*repeat*86400000).toISOString().slice(0,16),zone);
      const dates=Array.from({length:n},(_,i)=>({...data,start_at:shift(form.start_at,i),end_at:form.end_at?shift(form.end_at,i):undefined}));
      if(dates.some(d=>!d.start_at||(form.end_at&&(!d.end_at||d.end_at<=d.start_at))))throw Error('Ena od ur zaradi premika ure ni veljavna.');
      for(let i=0;i<n;i++){
       setProgress((i+1)+' / '+n);
       try{await base44.entities.Departure.create(dates[i]);}
       catch(e){
         if(i>0){setForm({...form,start_at:localTime(dates[i].start_at,zone),end_at:localTime(dates[i].end_at,zone)});countSet(n-i);if(n-i===1)repeatSet(0);}
         throw Error('Shranjenih '+i+' od '+n+'. '+message(e));
       }
      }
    },
    onSettled:()=>{setProgress('');queryClient.invalidateQueries({queryKey:['departures']});},
    onError: e => toast.error(message(e)),
    onSuccess: () => { toast.success(repeat?'Shranjenih terminov · '+count:'Termin je shranjen.'); repeatSet(0);countSet(4); setCurrentDate(new Date(form.start_at)); queryClient.invalidateQueries({ queryKey: ['departures'] }); setShowForm(false); },
  });

  const handleCreate = () => {
    if (invalid) return;
    createMutation.mutate({ ...form, tenant_id: tenantId, start_at: start, end_at: end || undefined,
      currency: experiences.find(e => e.id === form.experience_id)?.currency || 'EUR' });
  };

  const navigate = (dir) => {
    if (view === 'month') setCurrentDate(d => addMonths(d, dir));
    else if (view === 'week') setCurrentDate(d => addWeeks(d, dir));
    else setCurrentDate(d => addDays(d, dir));
  };

  const getTitle = () => {
    if (view === 'month') return format(currentDate, 'MMMM yyyy',{locale:sl});
    if (view === 'week') {
      const ws = startOfWeek(currentDate, { weekStartsOn: 1 });
      const we = endOfWeek(currentDate, { weekStartsOn: 1 });
      return `${format(ws, 'MMM d',{locale:sl})} – ${format(we, 'MMM d, yyyy',{locale:sl})}`;
    }
    return format(currentDate, 'd. MMMM yyyy',{locale:sl});
  };

  if (!tenantId) return null;

  return (
    <div>
      <PageHeader title="Koledar" subtitle="Termini in prosta mesta">
        <Button disabled={userRole === "accountant"} onClick={() => { setForm({ tenant_id: tenantId, status: 'open', currency: 'EUR' }); setShowForm(true); }} size="sm" className="gap-2">
          <Plus className="w-4 h-4" /> Dodaj termin
        </Button>
      </PageHeader>

      {/* Nav bar */}
      <div className="flex flex-wrap gap-3 items-center justify-between mb-6">
        {/* Left: prev / today / next */}
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => navigate(-1)}>
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => setCurrentDate(new Date())}>Danes</Button>
          <Button variant="outline" size="icon" onClick={() => navigate(1)}>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>

        {/* Center: title */}
        <h3 className="text-sm font-semibold text-gray-700">{getTitle()}</h3>

        {/* Right: view switcher */}
        <div className="flex border border-gray-200 rounded-lg overflow-hidden text-sm">
          {[{ key: 'month', label: 'Mesec' }, { key: 'week', label: 'Teden' }, { key: 'day', label: 'Dan' }].map(v => (
            <button
              key={v.key}
              onClick={() => setView(v.key)}
              className={`px-3 py-1.5 transition-colors ${view === v.key ? 'bg-blue-600 text-white font-medium' : 'text-gray-600 hover:bg-gray-50'}`}
            >
              {v.label}
            </button>
          ))}
        </div>
      </div>

      {/* Calendar Views */}
      {view === 'month' && (
        <MonthView
          currentDate={currentDate}
          departures={departures}
          onDayClick={(day) => { setCurrentDate(day); setView('day'); }}
        />
      )}
      {view === 'week' && <WeekView currentDate={currentDate} departures={departures} />}
      {view === 'day' && <DayView currentDate={currentDate} departures={departures} />}

      {departures.length > 0 && !departures.some(d => d.status === 'open' && d.capacity_remaining > 0 && Date.parse(toInstant(d.start_at, zone)) > Date.now()) &&
        <p className="rounded-lg bg-amber-50 p-3 mt-4 text-sm text-amber-900">Za spletne rezervacije ni prihodnjih prostih terminov. Dodajte nov odhod.</p>}
      {departures.length === 0 && !isLoading && (
        <EmptyState icon={Calendar} title="Ni odhodov" description="Ustvari termine ali sinhroniziraj iz booking huba." />
      )}

      {/* Create Dialog */}
      <Dialog open={showForm} onOpenChange={v=>{if(!createMutation.isPending){setShowForm(v);repeatSet(0);countSet(4)}}}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Nov termin</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Doživetje</Label>
              <Select value={form.experience_id || ''} onValueChange={v => {
                const exp = experiences.find(e => e.id === v);
                setForm({ ...form, experience_id: v, experience_title: exp?.title_sl || exp?.title_en || '' });
              }}>
                <SelectTrigger><SelectValue placeholder="Izberite doživetje" /></SelectTrigger>
                <SelectContent>
                  {experiences.filter(e => e.status === "active").map(e => <SelectItem key={e.id} value={e.id}>{e.title_sl || e.title_en}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Začetek ({zone})</Label>
                <Input type="datetime-local" value={form.start_at || ''} onChange={e => setForm({ ...form, start_at: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Konec</Label>
                <Input type="datetime-local" value={form.end_at || ''} onChange={e => setForm({ ...form, end_at: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Kapaciteta</Label>
                <Input type="number" value={form.capacity_total ?? ''} onChange={e => setForm({ ...form, capacity_total: Number(e.target.value), capacity_remaining: Number(e.target.value) })} />
              </div>
              <div className="space-y-1.5">
                <Label>Cena (€)</Label>
                <Input type="number" step="0.01" value={form.price_cached ?? ''} onChange={e => setForm({ ...form, price_cached: e.target.value === '' ? undefined : Number(e.target.value) })} />
              </div>
            </div>
          </div>
          <div className="grid gap-3">
            <label className="text-sm font-medium">Ponavljanje<select aria-label="Ponavljanje" className="es-field mt-1" value={repeat} onChange={e=>repeatSet(Number(e.target.value))}><option value="0">Enkrat</option><option value="1">Vsak dan</option><option value="7">Vsak teden</option><option value="14">Vsaka dva tedna</option></select></label>
            {!!repeat&&<label className="text-sm">Število terminov skupaj<Input type="number" min="2" max="90" value={count||''} onChange={e=>countSet(Number(e.target.value))}/></label>}
            {currentTenant.plan!=='solo'&&<details><summary className="cursor-pointer text-sm font-medium py-2">Vodnik in oprema</summary>
            <div className="grid gap-2"><label className="text-sm">Vodnik<Input list="vodniki" value={form.guide||''} onChange={e=>setForm({...form,guide:e.target.value})}/></label><datalist id="vodniki">{[...new Set(items.map(r=>r.guide).filter(Boolean))].map(s=><option key={s} value={s}/>)}</datalist>
            <label className="text-sm">Oprema ali prostor<Input list="oprema" value={form.equipment||''} onChange={e=>setForm({...form,equipment:e.target.value})}/></label><datalist id="oprema">{[...new Set(items.map(r=>r.equipment).filter(Boolean))].map(s=><option key={s} value={s}/>)}</datalist><p className="text-xs text-slate-500">Če konca ne vnesete, preverimo zasedenost za eno uro.</p></div></details>}
          </div>
          {invalid && <p role="status" className="text-sm text-amber-800">{invalid}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={createMutation.isPending} onClick={() => {setShowForm(false);repeatSet(0);}}>Prekliči</Button>
            <Button onClick={handleCreate} disabled={!!invalid || createMutation.isPending}>{progress?'Shranjujem '+progress:repeat?'Ustvari termine':'Ustvari'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
