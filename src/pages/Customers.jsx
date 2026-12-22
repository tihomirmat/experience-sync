import {Link} from 'react-router-dom';
import {allRows,message} from '@/lib/operations';
import {dateSL,euro} from '@/components/ops/core';
import {toast} from 'sonner';
import React, { useState } from 'react';
import { base44 } from '@/api/workspace';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useTenant } from '../components/shared/TenantContext';
import PageHeader from '../components/shared/PageHeader';
import DataTable from '../components/shared/DataTable';
import EmptyState from '../components/shared/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Plus, Search, Users, Mail, Phone } from 'lucide-react';
import CustomerEmailTab from '../components/customers/CustomerEmailTab';
import CustomerSequencesTab from '../components/customers/CustomerSequencesTab';
import CustomerExtendedProfile from '../components/customers/CustomerExtendedProfile';

export default function Customers() {
  const { currentTenant,userRole } = useTenant();
  const tenantId = currentTenant?.id;
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState(/** @type {Record<string, any>} */ ({}));

  const { data: customers = [], isLoading } = useQuery({
    queryKey: ['customers', tenantId],
    queryFn: () => allRows('Customer',tenantId),
    enabled: !!tenantId,
  });

  const history=useQuery({queryKey:['customer-visits',tenantId,selectedCustomer?.id],queryFn:async()=>(await allRows('Booking',tenantId,'-departure_date')).filter(b=>b.customer_id===selectedCustomer?.id),enabled:!!selectedCustomer?.id});
  const saveMutation = useMutation({
    onError:e=>toast.error(message(e)),
    mutationFn: /** @param {Record<string, any>} data */ (data) => editing
      ? base44.entities.Customer.update(editing.id, data)
      : base44.entities.Customer.create(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['customers'] }); setShowForm(false); setEditing(null); },
  });

  const openCreate = () => { if(userRole==='accountant')return; setForm({ tenant_id: tenantId }); setEditing(null); setShowForm(true); };
  React.useEffect(()=>{if(new URLSearchParams(location.search).has('new'))openCreate()},[]);
  const openEdit = (c) => { setEditing(c); setSelectedCustomer(c); };

  const filtered = customers.filter(c =>
    !search || c.name?.toLowerCase().includes(search.toLowerCase()) || c.email?.toLowerCase().includes(search.toLowerCase())
  );

  const columns = [
    { header: 'Ime', render: r => <span className="font-medium">{r.name}</span> },
    { header: 'E-pošta', render: r => (
      <div className="flex items-center gap-1.5 text-gray-500">
        {r.email && <Mail className="w-3.5 h-3.5" />}
        <span className="text-sm">{r.email || '—'}</span>
      </div>
    )},
    { header: 'Telefon', render: r => (
      <div className="flex items-center gap-1.5 text-gray-500">
        {r.phone && <Phone className="w-3.5 h-3.5" />}
        <span className="text-sm">{r.phone || '—'}</span>
      </div>
    )},
    { header: 'Rezervacije', render: r => <span className="text-sm">{r.total_bookings || 0}</span> },
    { header: 'Prihodki', render: r => <span className="font-medium">€{(r.total_revenue || 0).toFixed(2)}</span> },
  ];

  if (!tenantId) return null;

  return (
    <div>
      <PageHeader title="Stranke" subtitle={`${customers.length} strank`}>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input placeholder="Išči stranko" value={search} onChange={e => setSearch(e.target.value)} className="pl-9 w-56" />
        </div>
        <Button disabled={userRole==='accountant'} onClick={openCreate} size="sm" className="gap-2">
          <Plus className="w-4 h-4" /> Dodaj stranko
        </Button>
      </PageHeader>

      {customers.length === 0 && !isLoading ? (
        <EmptyState icon={Users} title="Ni še strank" description="Stranke se ustvarijo ob rezervaciji ali z ročnim vnosom." actionLabel="Dodaj stranko" onAction={openCreate} />
      ) : (
        <DataTable columns={columns} data={filtered} isLoading={isLoading} onRowClick={openEdit} />
      )}

      {/* Create/Edit Dialog */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? 'Uredi stranko' : 'Nova stranka'}</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5"><Label>Ime</Label>
              <Input value={form.name || ''} onChange={e => setForm({...form, name: e.target.value})} /></div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5"><Label>E-pošta</Label>
                <Input value={form.email || ''} onChange={e => setForm({...form, email: e.target.value})} /></div>
              <div className="space-y-1.5"><Label>Telefon</Label>
                <Input value={form.phone || ''} onChange={e => setForm({...form, phone: e.target.value})} /></div>
            </div>
            <div className="flex items-center gap-2">
              <Switch checked={form.marketing_opt_in || false} onCheckedChange={v => setForm({...form, marketing_opt_in: v})} />
              <Label>Soglasje za trženje</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>Prekliči</Button>
            <Button onClick={() => saveMutation.mutate(form)} disabled={saveMutation.isPending}>
              {editing ? 'Shrani' : 'Ustvari'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Customer Detail Panel */}
      <Dialog open={!!selectedCustomer} onOpenChange={v => !v && setSelectedCustomer(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="w-4 h-4" />
              {selectedCustomer?.name}
            </DialogTitle>
          </DialogHeader>
          {selectedCustomer && (
            <Tabs defaultValue="profile">
              <TabsList className="bg-gray-100/70 mb-4">
                <TabsTrigger value="profile">Profil</TabsTrigger>
                <TabsTrigger value="visits">Obiski</TabsTrigger><TabsTrigger value="crm">CRM razširitev</TabsTrigger>
                <TabsTrigger value="email">E-pošta</TabsTrigger>
                <TabsTrigger value="sequences">Sekvence</TabsTrigger>
              </TabsList>

              <TabsContent value="profile">
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div><p className="text-xs text-gray-400">Ime</p><p className="font-medium">{selectedCustomer.name}</p></div>
                    <div><p className="text-xs text-gray-400">E-pošta</p><p>{selectedCustomer.email || '—'}</p></div>
                    <div><p className="text-xs text-gray-400">Telefon</p><p>{selectedCustomer.phone || '—'}</p></div>
                    <div><p className="text-xs text-gray-400">Rezervacije</p><p>{selectedCustomer.total_bookings || 0}</p></div>
                    <div><p className="text-xs text-gray-400">Skupaj prihodek</p><p className="font-medium">€{(selectedCustomer.total_revenue || 0).toFixed(2)}</p></div>
                    <div><p className="text-xs text-gray-400">Marketing</p><p>{selectedCustomer.marketing_opt_in ? '✅ Da' : '✗ Ne'}</p></div>
                  </div>
                  <Button size="sm" variant="outline" className="gap-1" onClick={() => {
                    setForm({...selectedCustomer});
                    setEditing(selectedCustomer);
                    setShowForm(true);
                  }}>
                    Uredi osnovno
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="visits">
                  {history.isLoading?'Nalagam obiske …':history.isError?'Napaka pri nalaganju.':!history.data?.length?'Ni povezanih rezervacij.':history.data.map(b=><Link className="flex items-center justify-between gap-3 py-3 border-b" key={b.id} to={'/Bookings?id='+b.id}><span>{b.experience_title}<br/><small>{dateSL(b.departure_date)} · {({pending:'Čaka',confirmed:'Potrjeno',cancelled:'Odpovedano',completed:'Opravljeno',no_show:'Neudeležba'})[b.status]}</small></span><b>{euro(b.gross_total,b.currency||'EUR')}</b></Link>)}
                </TabsContent>
                <TabsContent value="crm">
                <CustomerExtendedProfile customer={selectedCustomer} />
              </TabsContent>

              <TabsContent value="email">
                <CustomerEmailTab customer={selectedCustomer} tenantId={tenantId} />
              </TabsContent>

              <TabsContent value="sequences">
                <CustomerSequencesTab customer={selectedCustomer} tenantId={tenantId} />
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
