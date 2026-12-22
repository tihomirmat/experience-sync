import { allRows, localTime, toInstant, message } from '@/lib/operations';
import React, { useState } from 'react';
import { base44 } from '@/api/workspace';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenant } from '../components/shared/TenantContext';
import PageHeader from '../components/shared/PageHeader';
import DataTable from '../components/shared/DataTable';
import StatusBadge from '../components/shared/StatusBadge';
import EmptyState from '../components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Plus, Search, Inbox, FileText, Users, ExternalLink, Mail } from 'lucide-react';
import EmailCompose from '../components/email/EmailCompose';
import { format, addDays } from 'date-fns';
import { Link } from 'react-router-dom';
import { createPageUrl } from '../utils';
import { toast } from 'sonner';

export default function Bookings() {
  const { currentTenant, userRole } = useTenant();
  const tenantId = currentTenant?.id;
  const queryClient = useQueryClient();
  const params=new URLSearchParams(location.search);
  const [statusFilter, setStatusFilter] = useState(params.get('status')==='pending'?'pending':'all');
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [form, setForm] = useState(/** @type {Record<string, any>} */ ({}));
  const [showInvoiceForm, setShowInvoiceForm] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState(/** @type {Record<string, any>} */ ({}));
  const [showEmailCompose, setShowEmailCompose] = useState(false);

  const { data: bookings = [], isLoading } = useQuery({
    queryKey: ['bookings', tenantId],
    queryFn: () => allRows('Booking', tenantId, '-created_date'),
    enabled: !!tenantId,
  });

  const { data: experiences = [] } = useQuery({
    queryKey: ['experiences', tenantId],
    queryFn: () => base44.entities.Experience.filter({ tenant_id: tenantId }),
    enabled: !!tenantId,
  });

  const { data: hubConnections = [] } = useQuery({
    queryKey: ['hub-connections', tenantId],
    queryFn: () => base44.entities.HubConnection.filter({ tenant_id: tenantId }),
    enabled: !!tenantId,
  });

  const createMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ async (data) => {
      // Server-side: capacity check, find-or-create Customer, departure link
      const { data: res } = await base44.functions.invoke('createBooking', {
        tenant_id: tenantId,
        booking: data,
      });
      if (res?.error) throw new Error(res.error);
      return res.booking;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['departures'] });
      queryClient.invalidateQueries({queryKey:["ops"]});
      setShowForm(false);
      setForm({});
      toast.success('Rezervacija ustvarjena');
    },
    onError: (e) => toast.error(message(e)),
  });

  const { data: depRows = [] } = useQuery({
    queryKey: ['departures', tenantId, form.experience_id],
    queryFn: () => base44.entities.Departure.filter({ tenant_id: tenantId, experience_id: form.experience_id, status: 'open' }),
    enabled: !!tenantId && !!form.experience_id && showForm,
  });

  const zone = currentTenant?.timezone || 'Europe/Ljubljana';
  const formDepartures = depRows.filter(d => Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(d.start_at) ? d.start_at : toInstant(d.start_at,zone)) > Date.now() && (d.capacity_remaining ?? d.capacity_total) > 0)
    .map(d => ({ ...d, id: d.id, capacity_remaining: d.capacity_remaining, capacity_total: d.capacity_total, start_at: localTime(d.start_at, zone) }));
  const dep = formDepartures.find(d => d.id === form.departure_id);
  const pax = form.adults + form.children;
  const offerId=params.get('offer');
  const {data:offers=[]}=useQuery({queryKey:['booking-offer',tenantId,offerId],queryFn:()=>base44.entities.GroupOffer.filter({tenant_id:tenantId,id:offerId}),enabled:!!tenantId&&!!offerId});
  const initial=React.useRef(false);
  React.useEffect(()=>{
    if(initial.current)return;
    const target=params.get('id');
    if(target&&bookings.length){setSelectedBooking(bookings.find(b=>b.id===target)||null);initial.current=true;}
    if(offerId){
      const o=offers[0];
      if(!o||o.status!=='accepted'||userRole==='accountant')return;
      initial.current=true;
      const previous=bookings.find(r=>r.group_offer_id===o.id);
      if(previous){setSelectedBooking(previous);return;}
      setForm({tenant_id:tenantId,group_offer_id:o.id,status:'pending',channel:'direct',currency:o.currency||'EUR',adults:o.group_size||1,children:0,experience_id:o.experience_id||'',departure_id:o.departure_id||'',departure_date:o.proposed_date||'',departure_time:o.proposed_time||'',customer_name:o.contact_name||'',customer_email:o.contact_email||'',company_name:o.company_name||'',gross_total:o.total_price||0,_custom:true});
      setShowForm(true);return;
    }
    if(params.has('new')&&userRole!=='accountant'){
      initial.current=true;
      setForm({tenant_id:tenantId,status:'pending',channel:'direct',currency:'EUR',adults:1,children:0,experience_id:params.get('exp')||'',departure_id:params.get('dep')||''});setShowForm(true);
    }
  },[bookings,tenantId,userRole,offers,offerId]);
  const unit=depRows.find(row=>row.id===dep?.id)?.price_cached??experiences.find(x=>x.id===form.experience_id)?.base_price_from;
  React.useEffect(()=>{
    if(!showForm||!form.experience_id)return;
    setForm(prev=>{
      const gross=prev._custom?prev.gross_total:Math.round((unit||0)*pax*100)/100;
      return {...prev,...(dep?{departure_date:dep.start_at.slice(0,10),departure_time:dep.start_at.slice(11,16)}:{}),gross_total:gross,commission_total:Math.round(gross*(prev._channelCommissionRate||0)*100)/100};
    });
  },[pax,unit,showForm,form.experience_id,dep?.id,dep?.start_at]);
  const invalid = !form.experience_id ? 'Izberite doživetje.' :
    !form.departure_date ? 'Izberite termin ali vnesite datum.' :
    form.departure_id && !dep ? 'Termin ni več na voljo.' :
    !form.customer_name?.trim() ? 'Vnesite ime gosta.' :
    form.customer_email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.customer_email.trim()) ? 'Preverite e-poštni naslov.' :
    ![form.adults, form.children].every(n => Number.isInteger(n) && n >= 0) || pax < 1 ? 'Vnesite vsaj eno osebo.' :
    dep && pax > (dep.capacity_remaining ?? dep.capacity_total) ? 'Za toliko oseb ni dovolj prostih mest.' :
    form.gross_total < 0 ? 'Znesek ne sme biti negativen.' : '';

  const { data: invoices = [] } = useQuery({
    queryKey: ['bookings-invoices', tenantId],
    queryFn: () => allRows('Invoice', tenantId),
    enabled: !!tenantId,
  });

  const updateMutation = useMutation({
    mutationFn: /** @param {{id:string, data:Record<string, any>}} payload */ async ({id, data}) => {
      const result = await base44.functions.invoke('createBooking',{ tenant_id: tenantId, booking_id: id, status: data.status });
      if (!result.data?.booking) throw new Error(result.data?.error || 'Sprememba ni uspela.');
      return result.data.booking;
    },
    onSuccess: updated => {
      queryClient.invalidateQueries();
      setSelectedBooking(prev => prev?.id === updated.id ? { ...prev, ...updated } : prev);
      toast.success('Status rezervacije je posodobljen.');
    },
    onError: e => { queryClient.invalidateQueries({queryKey: ['departures']}); toast.error(message(e)); },
  });

  const createInvoiceMutation = useMutation({
    mutationFn: /** @param {{ booking:Record<string, any>, formData:Record<string, any> }} payload */ async ({ booking, formData }) => {
      // Invoice number is allocated server-side (atomic, no duplicates)
      const { data: res } = await base44.functions.invoke('createInvoice', {
        tenant_id: tenantId,
        invoice: formData,
        booking_id: booking.id,
      });
      if (res?.error) throw new Error(res.error);
      return res.invoice;
    },
    onSuccess: (inv) => {
      queryClient.invalidateQueries({ queryKey: ['bookings'] });
      queryClient.invalidateQueries({ queryKey: ['bookings-invoices'] });
      setShowInvoiceForm(false);
      queryClient.invalidateQueries({ queryKey: ['invoices'] });
      queryClient.invalidateQueries({ queryKey: ['nav-unpaid-invoices'] });
      setSelectedBooking(prev => prev ? { ...prev, invoice_id: inv.id } : null);
      toast.success('Račun ustvarjen');
    },
    onError: e => toast.error(message(e)),
  });

  const filtered = bookings.filter(b => {
    const matchStatus = statusFilter === 'all' || b.status === statusFilter;
    const matchSearch = !search || 
      b.customer_name?.toLowerCase().includes(search.toLowerCase()) ||
      b.experience_title?.toLowerCase().includes(search.toLowerCase()) ||
      b.customer_email?.toLowerCase().includes(search.toLowerCase()) ||
      b.customer_phone?.includes(search.trim()) ||
      b.id?.toLowerCase().endsWith(search.trim().toLowerCase()) ||
      b.hub_booking_id?.toLowerCase().includes(search.toLowerCase());
    return matchStatus && matchSearch;
  });

  const columns = [
    { header: 'Gost', render: (row) => (
      <div>
        <p className="font-medium text-gray-900">{row.customer_name || 'Gost'}</p>
        <p className="text-xs text-gray-400">{row.customer_email || ''}</p>
      </div>
    )},
    { header: 'Doživetje', render: (row) => (
      <span className="text-sm">{row.experience_title || '—'}</span>
    )},
    { header: 'Datum', render: (row) => (
      <span className="text-sm text-gray-600">
        {row.departure_date ? format(new Date(row.departure_date), 'd. M. yyyy') : '—'}
        {row.departure_time ? ` · ${row.departure_time}` : ''}
      </span>
    )},
    { header: 'Osebe', render: (row) => (
      <div className="flex items-center gap-1 text-sm">
        <Users className="w-3.5 h-3.5 text-gray-400" />
        <span>{row.total_pax || ((row.adults || 0) + (row.children || 0))}</span>
      </div>
    )},
    { header: 'Vir', render: (row) => (
      <Badge variant="outline" className="text-xs capitalize">{row.source_channel || row.channel || 'direct'}</Badge>
    )},
    { header: 'Skupaj', render: (row) => (
      <span className="font-medium">€{(row.gross_total || 0).toFixed(2)}</span>
    )},
    { header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  ];

  if (!tenantId) return null;

  return (
    <div>
      <PageHeader title="Rezervacije" subtitle={`${bookings.length} rezervacij`}>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input placeholder="Išči po gostu ali telefonu" value={search} onChange={e => setSearch(e.target.value)} className="pl-9 w-56" />
        </div>
        <Button disabled={userRole === 'accountant'} onClick={() => {
          setForm({ tenant_id: tenantId, status: 'pending', channel: 'direct', currency: 'EUR', adults: 1, children: 0 });
          setShowForm(true);
        }} size="sm" className="gap-2">
          <Plus className="w-4 h-4" /> Nova rezervacija
        </Button>
      </PageHeader>

      <Tabs value={statusFilter} onValueChange={setStatusFilter} className="mb-6">
        <TabsList className="bg-gray-100/70 flex-wrap h-auto justify-start">
          <TabsTrigger value="all">Vse</TabsTrigger>
          <TabsTrigger value="pending">Čaka</TabsTrigger>
          <TabsTrigger value="confirmed">Potrjeno</TabsTrigger>
          <TabsTrigger value="completed">Opravljeno</TabsTrigger>
          <TabsTrigger value="cancelled">Odpovedano</TabsTrigger><TabsTrigger value="no_show">Neudeležba</TabsTrigger>
        </TabsList>
      </Tabs>

      {bookings.length === 0 && !isLoading ? (
        <EmptyState icon={Inbox} title="Ni še rezervacij" description="Prvo rezervacijo lahko dodate ročno ali prek spletne povezave." />
      ) : (
        <DataTable columns={columns} data={filtered} isLoading={isLoading} onRowClick={setSelectedBooking} />
      )}

      {/* Create Booking Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Nova rezervacija</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Doživetje</Label>
              <Select value={form.experience_id || ''} onValueChange={v => {
                const exp = experiences.find(e => e.id === v);
                setForm({...form, experience_id: v, _custom:false, departure_id: undefined, departure_date: '', departure_time: '', experience_title: exp?.title_en || exp?.title_sl || ''});
              }}>
                <SelectTrigger><SelectValue placeholder="Izberite doživetje" /></SelectTrigger>
                <SelectContent>
                  {experiences.filter(e => e.status === "active").map(e => <SelectItem key={e.id} value={e.id}>{e.title_sl || e.title_en}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {form.experience_id && (
              <div className="space-y-1.5">
                <Label>Odhod (termin)</Label>
                <Select value={form.departure_id || ''} onValueChange={v => {
                  const dep = formDepartures.find(d => d.id === v);
                  setForm({
                    ...form,
                    departure_id: dep?.id, _custom:false,
                    departure_date: dep?.start_at ? dep.start_at.slice(0, 10) : '',
                    departure_time: dep?.start_at ? dep.start_at.slice(11, 16) : '',
                  });
                }}>
                  <SelectTrigger><SelectValue placeholder="Izberi termin (ali vnesi datum ročno spodaj)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual">Ročni vnos datuma</SelectItem>
                    {[...formDepartures].sort((a, b) => (a.start_at || '').localeCompare(b.start_at || '')).map(d => (
                      <SelectItem key={d.id} value={d.id}>
                        {d.start_at ? format(new Date(d.start_at), 'd. M. yyyy HH:mm') : '—'} · prosto {d.capacity_remaining ?? d.capacity_total ?? '—'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {formDepartures.length === 0 && (
                  <p className="text-xs text-gray-400">Ni odprtih terminov za to doživetje — rezervacija bo shranjena brez povezave na termin.</p>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label>Ime gosta</Label>
                <Input aria-label="Ime gosta" autoComplete="name" value={form.customer_name || ''} onChange={e => setForm({...form, customer_name: e.target.value})} /></div>
              <div className="space-y-1.5"><Label>E-pošta</Label>
                <Input type="email" autoComplete="email" aria-label="E-pošta" value={form.customer_email || ''} onChange={e => setForm({...form, customer_email: e.target.value})} /></div>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-1.5"><Label>Telefon</Label><Input type="tel" aria-label="Telefon" value={form.customer_phone||''} onChange={e=>setForm({...form,customer_phone:e.target.value})}/></div>
              <div className="space-y-1.5"><Label>Datum</Label>
                <Input type="date" disabled={!!form.departure_id} value={form.departure_date || ''} onChange={e => setForm({...form, departure_date: e.target.value})} /></div>
              <div className="space-y-1.5"><Label>Odrasli</Label>
                <Input type="number" value={form.adults || ''} onChange={e => setForm({...form, adults: Number(e.target.value), total_pax: (Number(e.target.value)) + (form.children || 0)})} /></div>
              <div className="space-y-1.5"><Label>Otroci</Label>
                <Input type="number" value={form.children || ''} onChange={e => setForm({...form, children: Number(e.target.value), total_pax: (form.adults || 0) + (Number(e.target.value))})} /></div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label>Skupaj (€)</Label>
                <Input aria-label="Skupaj" type="number" step="0.01" value={form.gross_total ?? ''} onChange={e => {
                  const gross = parseFloat(e.target.value) || 0;
                  const rate = form._channelCommissionRate || 0;
                  setForm({...form, _custom:true,gross_total: gross, commission_total: gross * rate});
                }} /></div>
              <div className="space-y-1.5"><Label>Vir</Label>
                <Select value={form.channel || 'direct'} onValueChange={v => {
                  const conn = hubConnections.find(c => c.hub_type === v);
                  const rate = conn?.commission_rate || 0;
                  setForm({...form, channel: v, _channelCommissionRate: rate, commission_total: (form.gross_total || 0) * rate});
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="direct">Neposredno</SelectItem><SelectItem value="phone">Po telefonu</SelectItem>
                    {hubConnections.map(c => (
                      <SelectItem key={c.id} value={c.hub_type}>
                        {c.channel_label || c.hub_type}{c.commission_rate ? ` (${(c.commission_rate * 100).toFixed(0)}%)` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="w-5 h-5 accent-teal-700" checked={form.status==='confirmed'} onChange={e=>setForm({...form,status:e.target.checked?'confirmed':'pending'})}/>Takoj potrdi in zasedi mesta</label>
            {(form._channelCommissionRate > 0) && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-700 flex justify-between">
                <span>Provizija ({(form._channelCommissionRate * 100).toFixed(0)}%)</span>
                <span className="font-semibold">€{(form.commission_total || 0).toFixed(2)}</span>
              </div>
            )}
          </div>
          {invalid && <p role="status" className="text-sm text-amber-800">{invalid}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>Prekliči</Button>
            <Button onClick={() => createMutation.mutate(form)} disabled={!!invalid || createMutation.isPending}>Ustvari</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Booking Detail Dialog */}
      <Dialog open={!!selectedBooking} onOpenChange={() => { setSelectedBooking(null); setShowInvoiceForm(false); setShowEmailCompose(false); }}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Podrobnosti rezervacije</DialogTitle></DialogHeader>
          {selectedBooking && (() => {
            const linkedInvoice = invoices.find(i => i.id === selectedBooking.invoice_id);
            return (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div><p className="text-xs text-gray-400">Gost</p><p className="font-medium">{selectedBooking.customer_name || 'Gost'}</p></div>
                  <div><p className="text-xs text-gray-400">E-pošta</p><p className="text-sm">{selectedBooking.customer_email || '—'}</p></div>
                  <div><p className="text-xs text-gray-400">Doživetje</p><p className="text-sm">{selectedBooking.experience_title}</p></div>
                  <div><p className="text-xs text-gray-400">Datum</p><p className="text-sm">{selectedBooking.departure_date || '—'}</p></div>
                  <div><p className="text-xs text-gray-400">Osebe</p><p className="text-sm">{selectedBooking.adults} odraslih, {selectedBooking.children} otrok</p></div>
                  <div><p className="text-xs text-gray-400">Kanal</p><Badge variant="outline" className="capitalize">{selectedBooking.channel}</Badge></div>
                  <div><p className="text-xs text-gray-400">Skupaj</p><p className="font-medium">€{(selectedBooking.gross_total || 0).toFixed(2)}</p></div>
                  <div><p className="text-xs text-gray-400">Status</p><StatusBadge status={selectedBooking.status} /></div>
                </div>

                <div className="flex gap-2">
                  <Select disabled={userRole === 'accountant' || updateMutation.isPending} value={selectedBooking.status} onValueChange={v => updateMutation.mutate({ id: selectedBooking.id, data: { status: v }})}>
                    <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">Čaka</SelectItem>
                      <SelectItem value="confirmed">Potrjeno</SelectItem>
                      <SelectItem value="completed">Opravljeno</SelectItem>
                      <SelectItem value="cancelled">Odpovedano</SelectItem>
                      <SelectItem value="no_show">Neudeležba</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {selectedBooking.customer_phone&&<a className="es-light" href={'tel:'+selectedBooking.customer_phone}>Pokliči · {selectedBooking.customer_phone}</a>}
                {/* Email Section */}
                <div className="border-t pt-3">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">📧 Email</p>
                  {showEmailCompose ? (
                    <div className="border rounded-lg overflow-hidden" style={{ height: 420 }}>
                      <EmailCompose
                        tenantId={tenantId}
                        initialTo={selectedBooking.customer_email || ''}
                        initialSubject={`Vaša rezervacija: ${selectedBooking.experience_title || ''}`}
                        contextData={{
                          customer_id: selectedBooking.customer_id,
                          booking_id: selectedBooking.id,
                          customer_name: selectedBooking.customer_name,
                          experience_title: selectedBooking.experience_title,
                          date: selectedBooking.departure_date,
                        }}
                        onClose={() => setShowEmailCompose(false)}
                      />
                    </div>
                  ) : (
                    <Button variant="outline" size="sm" className="gap-2" onClick={() => setShowEmailCompose(true)}>
                      <Mail className="w-3.5 h-3.5" /> Pošlji email gostu
                    </Button>
                  )}
                </div>

                {/* Invoice Section */}
                <div className="border-t pt-4">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">🧾 Račun</p>
                  {!linkedInvoice && userRole === 'staff' ? <p className="text-sm text-gray-500">Račun lahko ustvari skrbnik ali računovodja.</p> : linkedInvoice ? (
                    <div className="flex items-center justify-between bg-gray-50 rounded-lg p-3">
                      <div>
                        <p className="text-sm font-medium text-[#1a5c38]">{linkedInvoice.invoice_number}</p>
                        <StatusBadge status={linkedInvoice.status} />
                      </div>
                      <Link to={createPageUrl('Invoices')} onClick={() => setSelectedBooking(null)}>
                        <Button variant="outline" size="sm" className="gap-1">
                          <ExternalLink className="w-3 h-3" /> Poglej račun
                        </Button>
                      </Link>
                    </div>
                  ) : showInvoiceForm ? (
                    <div className="space-y-3 bg-gray-50 rounded-lg p-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div><Label className="text-xs">Datum izdaje</Label>
                          <Input type="date" className="mt-1" value={invoiceForm.issue_date || ''} onChange={e => setInvoiceForm(f => ({ ...f, issue_date: e.target.value }))} /></div>
                        <div><Label className="text-xs">Rok plačila</Label>
                          <Input type="date" className="mt-1" value={invoiceForm.due_date || ''} onChange={e => setInvoiceForm(f => ({ ...f, due_date: e.target.value }))} /></div>
                      </div>
                      <div className="flex gap-2">
                        <Button size="sm" className="bg-[#1a5c38] hover:bg-[#154d2f] text-white"
                          onClick={() => createInvoiceMutation.mutate({ booking: selectedBooking, formData: invoiceForm })}
                          disabled={createInvoiceMutation.isPending}>
                          Ustvari račun
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setShowInvoiceForm(false)}>Prekliči</Button>
                      </div>
                    </div>
                  ) : (
                    <Button variant="outline" size="sm" className="gap-2" onClick={() => {
                      const today = format(new Date(), 'yyyy-MM-dd');
                      const due = format(addDays(new Date(), 15), 'yyyy-MM-dd');
                      setInvoiceForm({
                        invoice_type: 'invoice', status: 'draft', language: 'sl',
                        customer_name: selectedBooking.customer_name,
                        customer_id: selectedBooking.customer_id,
                        company_name: selectedBooking.company_name,
                        company_vat_id: selectedBooking.company_vat_id,
                        issue_date: today, due_date: due, currency: 'EUR',
                        net_total: selectedBooking.net_total || 0,
                        vat_total: selectedBooking.vat_total || 0,
                        gross_total: selectedBooking.gross_total || 0,
                        lines: [{
                          description: `${selectedBooking.experience_title} – ${selectedBooking.departure_date || ''} (${selectedBooking.total_pax || selectedBooking.adults} pax)`,
                          qty: selectedBooking.total_pax || selectedBooking.adults || 1,
                          unit_price_net: (selectedBooking.net_total || selectedBooking.gross_total || 0) / Math.max(selectedBooking.total_pax || selectedBooking.adults || 1, 1),
                          vat_rate: currentTenant?.default_vat_rate || 0.095,
                          vat_amount: selectedBooking.vat_total || 0,
                          line_total_gross: selectedBooking.gross_total || 0,
                        }],
                      });
                      setShowInvoiceForm(true);
                    }}>
                      <FileText className="w-3.5 h-3.5" /> Ustvari račun
                    </Button>
                  )}
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}