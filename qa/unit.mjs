import {resolve} from 'node:path';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const requireApp=createRequire(resolve('package.json'));
const { build }=requireApp('esbuild');
let current={role:'admin',id:'u1',full_name:'Test Owner',email:'qa@example.invalid'};
const records={};
let seq=0,passed=0;
function match(row,q) {
 return Object.entries(q).every(([k,v])=> k==='$or'?v.some(arm=>match(row,arm)):v==null?row[k]==null:typeof v==='object'?Object.entries(v).every(([op,n])=>op==='$in'?n.includes(row[k]):op==='$exists'?(row[k]!=null)===n:op==='$gte'?row[k]>=n:op==='$lt'?row[k]<n:false):v===row[k]);
}
const db=new Proxy({},{get(_,key){
 const all=records[key]??=[];
 const get=id=>{let x=all.find(r=>r.id===id);if(!x)throw Object.assign(Error('Missing'),{status:404});return x};
 return {
   get:async id=>({...get(id)}),
   filter:async(q,sort,limit=500,offset=0)=>structuredClone(all.filter(r=>match(r,q)).slice(offset,offset+limit)),
   create:async data=>{let row={id:'rec'+(++seq),...data,created_date:new Date().toISOString()};all.push(row);return {...row}},
   update:async(id,data)=>({...Object.assign(get(id),data)}),
   updateMany:async(q,op)=>{const a=all.filter(r=>match(r,q));a.forEach(r=>Object.assign(r,op.$set));return {updated:a.length}},
   delete:async id=>all.splice(all.indexOf(get(id)),1)
 };
}});
const client={auth:{me:async()=>current},asServiceRole:{entities:db}};
globalThis.testClient=client;
const handlers={};
for(const name of ['createBooking','createPublicBooking','getPublicAvailability','updateDepartureCapacity','workspaceData','testHubConnection','operatorTools']) {
 const res=await build({entryPoints:[resolve('base44/functions',name,'entry.ts')],bundle:true,format:'esm',platform:'node',write:false,plugins:[{name:'isolate',setup(b){
 b.onResolve({filter:/^(npm:|base44:runtime)/},a=>({path:a.path,namespace:'stub'}));
 b.onLoad({filter:/.*/,namespace:'stub'},()=>({contents:'export const createClientFromRequest=()=>globalThis.testClient; export const secrets={get:()=>undefined};'}));
 }}]});
 handlers[name]=(await import('data:text/javascript;base64,'+Buffer.from(res.outputFiles[0].contents).toString('base64'))).default;
}
globalThis.fetch=async()=>{throw Error('Network disabled for tests')};
const call=async(name,data)=>{
 const res=await handlers[name](new Request('https://qa.invalid',{method:'POST',body:JSON.stringify(data)}));
 return {status:res.status,json:await res.json()};
};
const seed=()=>{
 Object.keys(records).forEach(k=>delete records[k]);
 records.UserTenantRole=[{id:'m1',tenant_id:'t1',user_id:'u1',role:'owner'},{id:'m2',tenant_id:'t2',user_id:'u1',role:'accountant'}];
 records.Tenant=[{id:'t1',name:'Test Tours',timezone:'Europe/Ljubljana'},{id:'t2',name:'Test Finance',timezone:'Europe/Ljubljana'}];
 records.Experience=[{id:'e1',tenant_id:'t1',title_en:'Test tour',title_sl:'Testni izlet',booking_slug:'qa',status:'active',currency:'EUR',base_price_from:25},{id:'e2',tenant_id:'t2',title_en:'Second tour',status:'active'}];
 records.Departure=[{id:'d1',tenant_id:'t1',experience_id:'e1',experience_title:'Testni izlet',start_at:'2032-06-02T08:30:00Z',status:'open',capacity_remaining:3,capacity_total:3},{id:'d2',tenant_id:'t1',experience_id:'e1',start_at:'2020-06-02T08:30:00Z',status:'open',capacity_remaining:3,capacity_total:3}];
};
const guest={slug:'qa',departure_id:'d1',name:'Test Guest',email:'qa@example.invalid',adults:2,children:1,gdpr_consent:true};
const book={experience_id:'e1',customer_name:'Test Guest',customer_email:'qa@example.invalid',adults:1,children:0,departure_id:'d1',gross_total:25,status:'confirmed'};
const test=async(label,check)=>{await check();passed++;console.log('PASS',label)};
async function unit(){
 seed();
 const check=async (fn,data,code)=>{const r=await call(fn,data);assert.equal(r.status,code,JSON.stringify(r));return r.json};
 const access=(model,op,args,status)=>check('workspaceData',{model,op,args},status);
 const publicBooking=(extra,status)=>check('createPublicBooking',{...guest,...extra},status);
 const admin=(extra,status)=>check('createBooking',{tenant_id:'t1',booking:{...book,...extra}},status);
 const change=(id,status,exp=200)=>check('createBooking',{tenant_id:'t1',booking_id:id,status},exp);
 await test('availability, past excluded, local time',async()=>{let a=await check('getPublicAvailability',{slug:'qa'},200);assert.equal(a.departures.length,1);assert.equal(a.experience.timezone,'Europe/Ljubljana');assert.equal(a.experience.tenant_id,undefined)});
 await test('invalid experience',()=>check('getPublicAvailability',{slug:'missing'},404));
 for(const [name,extra,status] of [['no consent',{gdpr_consent:false},400],['zero guests',{adults:0,children:0},400],['decimal',{adults:1.75},400],['negative',{children:-1},400],['over max',{adults:31},400],['malformed email',{email:'none'},400],['past date',{departure_id:'d2'},409],['over capacity',{adults:3},409],['honeypot',{website:'x'},200]])await test(name,()=>publicBooking(extra,status));
 assert.equal(records.Booking?.length||0,0);
 await test('cross tenant',()=>admin({experience_id:'e2'},404));
 await test('access denied to accountant',()=>check('createBooking',{tenant_id:'t2',booking:book},403));
 await test('refuse negative amount',()=>admin({gross_total:-5},400));
 await test('guest pending, total, local time and CRM',async()=>{
   await publicBooking({},200);
   const b=records.Booking[0];assert.equal(b.status,'pending');assert.equal(b.gross_total,75);assert.equal(b.departure_time,'10:30');assert.equal(records.Customer[0].total_revenue,0);
 });
 const id=records.Booking[0].id;
 await test('confirm & capacity',async()=>{await change(id,'confirmed');assert.equal(records.Departure[0].capacity_remaining,0);assert.equal(records.Customer[0].total_revenue,75)});
 await test('second confirmed blocked',()=>admin({},409));
 await test('cancel releases seats and reverses sales',async()=>{await change(id,'cancelled');assert.equal(records.Departure[0].capacity_remaining,3);assert.equal(records.Customer[0].total_revenue,0)});
 await test('concurrent last seats',async()=>{const out=await Promise.all([1,2].map(()=>call('createBooking',{tenant_id:'t1',booking:{...book,adults:3}})));assert.deepEqual(out.map(r=>r.status).sort(),[200,409]);assert.equal(records.Customer.length,1);assert.equal(records.Departure[0].capacity_remaining,0)});
 await test('capacity recomputation idempotent',async()=>{await check('updateDepartureCapacity',{data:{departure_id:'d1'}},200);assert.equal(records.Departure[0].capacity_remaining,0)});
 await test('cross-tenant status change denied',()=>check('createBooking',{tenant_id:'t2',booking_id:id,status:'confirmed'},403));
 await test('unknown tenant denied',()=>access('Booking','filter',[{tenant_id:'t9'}],403));
 await test('cannot grant yourself a role',()=>access('UserTenantRole','create',[{tenant_id:'t1',role:'owner'}],403));
 await test('access scoped to tenant',async()=>assert.equal((await access('Experience','filter',[{tenant_id:'t1'}],200)).result.length,1));
 await test('linked experience cannot be deleted',()=>access('Experience','delete',['e1'],409));
 await test('invalid departure range',()=>access('Departure','create',[{tenant_id:'t1',experience_id:'e1',start_at:'2032-01-02T11:00:00Z',end_at:'2032-01-02T10:00:00Z',capacity_total:10}],400));
 await test('no false success for unsupported channel',async()=>{records.HubConnection=[{id:'h1',tenant_id:'t1',hub_type:'unknown'}];assert.equal((await check('testHubConnection',{connection_id:'h1',connection_type:'hub'},200)).ok,false)});
 await test('no login',async()=>{current=null;await access('Booking','filter',[{tenant_id:'t1'}],401)});
 console.log('UNIT PASSED '+passed);
}
export {call,records,seed,current,unit};
if(process.argv[1]?.endsWith('unit.mjs'))await unit();
