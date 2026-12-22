import { toast } from 'sonner';
import { message } from '@/lib/operations';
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
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Plus, Map, Search, Clock, MapPin, Trash2 } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

export default function Experiences() {
  const { currentTenant, userRole } = useTenant();
  const tenantId = currentTenant?.id;
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState('');

  const { data: experiences = [], isLoading } = useQuery({
    queryKey: ['experiences', tenantId],
    queryFn: () => base44.entities.Experience.filter({ tenant_id: tenantId }, '-created_date'),
    enabled: !!tenantId,
  });

  const createMutation = useMutation({
    mutationFn: /** @param {Record<string, any>} data */ (data) => base44.entities.Experience.create(data),
    onError: e => toast.error(message(e)),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['experiences'] }); setShowForm(false); setEditing(null); },
  });

  const updateMutation = useMutation({
    mutationFn: /** @param {{ id:string, data:Record<string, any> }} payload */ ({ id, data }) => base44.entities.Experience.update(id, data),
    onError: e => toast.error(message(e)),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['experiences'] }); setShowForm(false); setEditing(null); },
  });

  const [form, setForm] = useState(/** @type {Record<string, any>} */ ({}));
  const [deleteTarget, setDeleteTarget] = useState(null);

  const deleteMutation = useMutation({
    mutationFn: /** @param {string} id */ (id) => base44.entities.Experience.delete(id),
    onError: e => toast.error(message(e)),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['experiences'] }); setDeleteTarget(null); },
  });

  const openCreate = () => {
    setForm({ tenant_id: tenantId, status: 'active', currency: 'EUR' });
    setEditing(null);
    setShowForm(true);
  };

  React.useEffect(()=>{if(userRole!=='accountant'&&new URLSearchParams(location.search).has('new')) openCreate()},[]);
  const [uploading,busy]=useState(false);
  const openEdit = (exp) => {
    setForm({ ...exp });
    setEditing(exp);
    setShowForm(true);
  };

  const handleSave = () => {
    if (!(form.title_en?.trim()||form.title_sl?.trim()) || form.base_price_from < 0 || (form.duration_minutes != null && form.duration_minutes <= 0)) return toast.error('Preverite naslov, ceno in trajanje.');
    const data={...form,booking_slug:form.booking_slug,title_en:form.title_en?.trim()||form.title_sl?.trim()};
    if(!editing&&!data.booking_slug)data.booking_slug=(data.title_en.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,65)||'dozivetje')+'-'+crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
    if (form.booking_slug && !/^[a-z0-9][a-z0-9_-]{0,99}$/.test(form.booking_slug)) return toast.error('Uporabite male črke, številke in vezaje.');
    if (editing) {
      updateMutation.mutate({ id: editing.id, data });
    } else {
      createMutation.mutate(data);
    }
  };

  const filtered = experiences.filter(e => 
    !search || e.title_en?.toLowerCase().includes(search.toLowerCase()) || e.title_sl?.toLowerCase().includes(search.toLowerCase())
  );

  const columns = [
    { header: 'Doživetje', render: (row) => (
      <div>
        <p className="font-medium text-gray-900">{row.title_sl || row.title_en}</p>
        {row.title_sl && row.title_en && row.title_sl!==row.title_en && <p className="text-xs text-gray-400">{row.title_en}</p>}
      </div>
    )},
    { header: 'Trajanje', render: (row) => (
      <div className="flex items-center gap-1.5 text-gray-500">
        <Clock className="w-3.5 h-3.5" />
        <span>{row.duration_minutes || '—'}min</span>
      </div>
    )},
    { header: 'Cena od', render: (row) => (
      <span className="font-medium">€{(row.base_price_from || 0).toFixed(2)}</span>
    )},
    { header: 'Lokacija', render: (row) => (
      <div className="flex items-center gap-1.5 text-gray-500">
        <MapPin className="w-3.5 h-3.5" />
        <span className="truncate max-w-[150px]">{row.meeting_point_name || '—'}</span>
      </div>
    )},
    { header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    { header: '', render: (row) => (
      <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400 hover:text-red-600 hover:bg-red-50"
        disabled={userRole === 'accountant'} onClick={e => { e.stopPropagation(); setDeleteTarget(row); }}>
        <Trash2 className="w-3.5 h-3.5" />
      </Button>
    )},
  ];

  if (!tenantId) return null;

  return (
    <div>
      <PageHeader title="Doživetja" subtitle={`${experiences.length} doživetij`}>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <Input placeholder="Išči doživetje" value={search} onChange={e => setSearch(e.target.value)} className="pl-9 w-56" />
        </div>
        <Button disabled={userRole === 'accountant'} onClick={openCreate} size="sm" className="gap-2">
          <Plus className="w-4 h-4" /> Dodaj doživetje
        </Button>
      </PageHeader>

      {experiences.length === 0 && !isLoading ? (
        <EmptyState icon={Map} title="Ni še doživetij" description="Dodajte opis, trajanje in ceno prvega doživetja." actionLabel="Dodaj doživetje" onAction={openCreate} />
      ) : (
        <DataTable columns={columns} data={filtered} isLoading={isLoading} onRowClick={openEdit} />
      )}

      <Dialog open={showForm} onOpenChange={v=>{if(!uploading)setShowForm(v)}}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? 'Uredi doživetje' : 'Novo doživetje'}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
<div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Naslov doživetja</Label>
              <Input aria-label="Naslov doživetja" value={form.title_sl || ''} onChange={e => setForm({...form, title_sl: e.target.value})} />
            </div>
<div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Kratek opis</Label>
              <Textarea value={form.short_description_sl || ''} onChange={e => setForm({...form, short_description_sl: e.target.value})} rows={2} />
            </div>
<div className="space-y-1.5">
              <Label>Trajanje (min)</Label>
              <Input type="number" value={form.duration_minutes || ''} onChange={e => setForm({...form, duration_minutes: parseInt(e.target.value) || 0})} />
            </div>
<div className="space-y-1.5">
              <Label>Osnovna cena (€)</Label>
              <Input type="number" step="0.01" value={form.base_price_from || ''} onChange={e => setForm({...form, base_price_from: parseFloat(e.target.value) || 0})} />
            </div>
<div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={form.status || 'active'} onValueChange={v => setForm({...form, status: v})}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Aktivno</SelectItem>
                  <SelectItem value="draft">Osnutek</SelectItem>
                  <SelectItem value="archived">Arhivirano</SelectItem>
                </SelectContent>
              </Select>
            </div>
<div className="space-y-1.5">
              <Label>Valuta</Label>
              <Input value={form.currency || 'EUR'} onChange={e => setForm({...form, currency: e.target.value})} />
            </div>
<div className="col-span-2 space-y-2 rounded-lg bg-slate-50 p-3">
              <label className="block text-sm font-medium mb-3">Naslovna fotografija
              <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} className="mt-2 block w-full text-sm" onChange={async e=>{
                const file=e.target.files?.[0];if(!file)return;
                if(file.size>5*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))return toast.error('Izberite sliko JPG, PNG ali WebP do 5 MB.');
                busy(true);
                try{const img=await base44.integrations.Core.UploadFile({file});if(!img.file_url)throw Error('Nalaganje ni uspelo.');setForm(old=>({...old,images:[{url:img.file_url,alt:old.title_sl||old.title_en||''},...(old.images||[]).slice(1)]}))}catch(e){toast.error(message(e))}finally{busy(false)}
              }}/></label>
              {form.images?.[0]?.url&&<div className="flex items-center gap-3"><img className="aspect-video rounded-xl w-32 object-cover" alt="" src={form.images[0].url}/><button type="button" className="underline" onClick={()=>setForm({...form,images:form.images.slice(1)})}>Odstrani</button></div>}
              <Label htmlFor="slug">Povezava za spletne rezervacije</Label>
              <Input id="slug" value={form.booking_slug || ''} maxLength={100} onChange={e => setForm({...form, booking_slug:e.target.value.toLowerCase().trim()})} placeholder="Pustite prazno za samodejni naslov" />
              {editing?.booking_slug && editing.status === 'active' && <a className="text-sm text-blue-700 underline" href={'/Book?exp='+encodeURIComponent(editing.booking_slug)} target="_blank" rel="noreferrer">Odpri shranjeni obrazec za goste ↗</a>}
              <p className="text-xs text-slate-500">Sprememba tega naslova vpliva na že deljene povezave.</p>
            </div><details className="col-span-2 border-t pt-2"><summary className="text-sm cursor-pointer font-semibold text-teal-800 py-3">Lokacija in opis</summary><div className="grid gap-3 sm:grid-cols-2"><div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Podroben opis</Label>
              <Textarea value={form.full_description_sl || ''} onChange={e => setForm({...form, full_description_sl: e.target.value})} rows={3} />
            </div>
<div className="space-y-1.5">
              <Label>Zbirno mesto</Label>
              <Input value={form.meeting_point_name || ''} onChange={e => setForm({...form, meeting_point_name: e.target.value})} />
            </div>
<div className="space-y-1.5">
              <Label>Naslov zbirnega mesta</Label>
              <Input value={form.meeting_point_address || ''} onChange={e => setForm({...form, meeting_point_address: e.target.value})} />
            </div>
<div className="space-y-1.5">
              <Label>Zemljepisna širina</Label>
              <Input type="number" step="any" value={form.meeting_point_lat || ''} onChange={e => setForm({...form, meeting_point_lat: parseFloat(e.target.value) || null})} />
            </div>
<div className="space-y-1.5">
              <Label>Zemljepisna dolžina</Label>
              <Input type="number" step="any" value={form.meeting_point_lng || ''} onChange={e => setForm({...form, meeting_point_lng: parseFloat(e.target.value) || null})} />
            </div>
<div className="col-span-2 space-y-1.5">
              <Label>Neposredna rezervacijska povezava</Label>
              <Input value={form.booking_url_direct || ''} onChange={e => setForm({...form, booking_url_direct: e.target.value})} placeholder="https://..." />
            </div></div></details><details className="col-span-2 border-t pt-2"><summary className="text-sm cursor-pointer font-semibold text-teal-800 py-3">Vključeno, doplačila in odpoved</summary><div className="grid gap-3 sm:grid-cols-2"><div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Vključeno</Label>
              <Textarea value={form.includes_sl || ''} onChange={e => setForm({...form, includes_sl: e.target.value})} rows={2} />
            </div>
<div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Doplačila</Label>
              <Textarea value={form.excludes_sl || ''} onChange={e => setForm({...form, excludes_sl: e.target.value})} rows={2} />
            </div>
<div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Pogoji odpovedi</Label>
              <Textarea value={form.cancellation_policy_sl || ''} onChange={e => setForm({...form, cancellation_policy_sl: e.target.value})} rows={2} />
            </div></div></details><details className="col-span-2 border-t pt-2"><summary className="text-sm cursor-pointer font-semibold text-teal-800 py-3">Angleški prevod</summary><div className="grid gap-3 sm:grid-cols-2"><div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Naslov v angleščini (neobvezno)</Label>
              <Input value={form.title_en || ''} onChange={e => setForm({...form, title_en: e.target.value})} />
            </div>
<div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Kratek opis (EN)</Label>
              <Textarea value={form.short_description_en || ''} onChange={e => setForm({...form, short_description_en: e.target.value})} rows={2} />
            </div>
<div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Podroben opis (EN)</Label>
              <Textarea value={form.full_description_en || ''} onChange={e => setForm({...form, full_description_en: e.target.value})} rows={3} />
            </div>
<div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Vključeno (EN)</Label>
              <Textarea value={form.includes_en || ''} onChange={e => setForm({...form, includes_en: e.target.value})} rows={2} />
            </div>
<div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Doplačila (EN)</Label>
              <Textarea value={form.excludes_en || ''} onChange={e => setForm({...form, excludes_en: e.target.value})} rows={2} />
            </div>
<div className="col-span-2 sm:col-span-1 space-y-1.5">
              <Label>Pogoji odpovedi (EN)</Label>
              <Textarea value={form.cancellation_policy_en || ''} onChange={e => setForm({...form, cancellation_policy_en: e.target.value})} rows={2} />
            </div></div></details>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={uploading} onClick={() => setShowForm(false)}>Prekliči</Button>
            <Button onClick={handleSave} disabled={uploading || userRole === 'accountant' || createMutation.isPending || updateMutation.isPending}>
              {editing ? 'Shrani' : 'Ustvari'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={() => setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Izbriši doživetje</AlertDialogTitle>
            <AlertDialogDescription>
              Ali ste prepričani, da želite izbrisati "{deleteTarget?.title_en || deleteTarget?.title_sl}"? To dejanje je nepopravljivo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Prekliči</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 hover:bg-red-700"
              onClick={() => deleteMutation.mutate(deleteTarget.id)}>
              Izbriši
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
