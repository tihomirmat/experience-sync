import {createRequire} from 'node:module';
import {resolve} from 'node:path';
const testRequire=createRequire(resolve(process.env.QA_DEPS || 'qa','package.json'));
const chromium=(await import(testRequire.resolve('@sparticuz/chromium'))).default;
const {chromium:pw}=testRequire('playwright-core');
import {call,records,seed,current} from './unit.mjs';
import assert from 'node:assert/strict';

seed();
const browser=await pw.launch({args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'],executablePath:await chromium.executablePath(),headless:true});
const page=await browser.newPage({viewport:{width:1366,height:840},timezoneId:'Europe/Ljubljana'});
page.setDefaultTimeout(5000);
const errors=[];
const site='http://qa.invalid';
const problems=[];
page.on("pageerror",err=>{errors.push(err.message);console.log('ERROR',err.message,err.stack?.slice(0,320))});
page.on("console",m=>{if(m.type()==='error' && !m.text().includes('ERR_FAILED'))console.log('console',m.text().slice(0,120))});
await page.route('**/*',async route=>{
 const req=route.request(), url=new URL(req.url()), path=url.pathname;
 const send=(json,status=200)=>route.fulfill({status,json,headers:{'Access-Control-Allow-Origin':site}});
 if(req.method()==='OPTIONS')return send({});
 if(path.startsWith('/assets/') && !path.includes('..'))return route.fulfill({path:resolve('dist','.'+path)});
 if(path.includes('/public-settings/'))return send({id:'qa',public_settings:{}});
 if(path.endsWith('/User/me'))return send(current);
 if(path.includes('/functions/')) {
   const fn=path.split('/').pop();
   try{
    const data=req.postDataJSON();
    const res=await call(fn,data);
    if(res.status>=400){console.log('API',fn,res.status,JSON.stringify(res.json),data.model,data.op);problems.push(fn)}
    return send(res.json,res.status);
   }catch(e){console.log('STUB',fn,e.message.slice(0,120));return send({error:'test failed'},500)}
 }
 if(path.includes('/entities/'))return send([]);
 if(path.includes('/api/')||path.endsWith('.json'))return send({});
 if(url.origin===site && req.resourceType()==='document')return route.fulfill({path:resolve('dist/index.html')});
 return route.abort();
});
const nav=async(path)=>{await page.goto(site+path,{waitUntil:'domcontentloaded'});await page.waitForTimeout(540);};
const body=async()=>await page.locator('body').innerText();
const btn=name=>page.getByRole('button',{name,exact:true});
let passed=0;
const test=async(label,check)=>{await check();passed++;console.log('PASS',label)};
try{
 const routes=['Dashboard','Experiences','CalendarDepartures','Bookings','Customers','Companies','Email','EmailSequences','Invoices','Groups','Partners','DmoFeeds','Monitoring','Analytics','Reports','Integrations','IntegrationSettings'];
 await nav('/?app_id=qa&access_token=isolated-test-user');

 for(const name of routes){
   await test('view '+name,async()=>{
     await nav('/'+name);
     const main=await page.locator('main').innerText();
     assert(main.trim().length>8,'empty '+name);
     assert(!main.includes('Za ta pogled nimate'),'denied '+name);
     assert.equal(errors.length,0);
   });
 }
 await test('new booking disabled with missing input',async()=>{
   await nav('/Bookings');
   await btn('Nova rezervacija').click();
   assert(await btn('Ustvari').isDisabled());
   await page.keyboard.press('Escape');
 });
 await test('upcoming date mandatory',async()=>{
   await nav('/CalendarDepartures');
   await btn('Dodaj termin').click();
   assert(await btn('Ustvari').isDisabled());
   await page.keyboard.press('Escape');
 });
 await test('role switch',async()=>{
   await nav('/Bookings');await page.locator('button').filter({hasText:'Test Tours'}).click();
   await page.getByRole('menuitem').filter({hasText:'Test Finance'}).click();
   assert(await btn('Nova rezervacija').isDisabled());
   assert.equal(await page.locator('nav').getByText('Nastavitve',{exact:true}).count(),0);
   await page.locator('button').filter({hasText:'Test Finance'}).click();await page.getByRole('menuitem').filter({hasText:'Test Tours'}).click();
   assert(await btn('Nova rezervacija').isEnabled());
 });
 await page.setViewportSize({width:390,height:844});
 await test('mobile menu',async()=>{await nav('/');await page.screenshot({path:'/tmp/es-home.png'});await btn('Odpri meni').click();await page.getByRole('dialog').getByRole('link',{name:'Rezervacije',exact:true}).click();await btn('Nova rezervacija').waitFor()});
 await test('guest in SL and EN',async()=>{
   await nav('/Book?exp=qa');
   assert((await body()).includes('Testni izlet')); assert((await body()).includes('10:30')); assert.equal(await page.locator('nav').count(),0);
   await btn('EN').click();await page.getByText('Pick a date').waitFor();await btn('SL').click();
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 });
 await test('number limits + consent + total',async()=>{
   await page.locator('button').filter({hasText:'10:30'}).click();
   const inps=page.locator('input');
   await inps.nth(2).fill('Test Guest');
   await page.locator('input[type=email]').fill('qa@example.invalid');
   assert(await btn('Pošlji rezervacijo').isDisabled());
   await page.getByRole('checkbox').click();
   await page.getByLabel('Otroci',{exact:true}).fill('2');
   assert(await btn('Pošlji rezervacijo').isDisabled());
   await page.getByLabel('Otroci',{exact:true}).fill('1');
   assert(await btn('Pošlji rezervacijo').isEnabled());assert((await body()).includes('75.00'));
 });
 await test('guest booking and reset',async()=>{
   await btn('Pošlji rezervacijo').click();await page.getByText('Rezervacija prejeta!').waitFor();
   assert.equal(records.Booking.length,1);await btn('Nova rezervacija').click();
   await page.locator('button').filter({hasText:'10:30'}).click();
   assert.equal(await page.locator('input[type=email]').inputValue(),'');
   assert.equal(await page.getByRole('checkbox').isChecked(),false);
 });
 await test('payment return not treated as receipt',async()=>{await nav('/Book?exp=qa&paid=1');assert((await body()).includes('Čakamo na potrditev'))});
 await page.setViewportSize({width:1366,height:840});
 await test('confirm from details',async()=>{
   await nav('/Bookings');await page.getByText('Test Guest',{exact:true}).first().click();
   await page.getByRole('dialog').getByRole('combobox').click();await page.getByRole('option',{name:'Potrjeno'}).click();
   await page.waitForTimeout(380);assert.equal(records.Booking[0].status,'confirmed');assert.equal(records.Departure[0].capacity_remaining,0);
 });
 await test('sold out guest view',async()=>{await nav('/Book?exp=qa');assert((await body()).includes('ni prostih terminov'));assert((await body()).includes('Prijava na čakalni seznam'))});
 await test('report period',async()=>{
   await nav('/Reports');assert((await body()).includes('75,00'));
   await page.getByRole('combobox').click();await page.getByRole('option',{name:'Ta mesec'}).click();await page.waitForTimeout(200);assert(!(await body()).includes('75,00'));
 });
 await test('email settings deep link and sender guard',async()=>{
   await nav('/IntegrationSettings?tab=email');
   assert((await body()).includes('Resend.com API'));
   assert(await btn('Shrani Resend API ključ').isDisabled());
   assert(!(await body()).includes('Preizkusi & shrani'));
 });
 await test('cancel releases the same departure in UI',async()=>{
   await nav('/Bookings');
   await page.getByText('Test Guest',{exact:true}).first().click();
   await page.getByRole('dialog').getByRole('combobox').click();await page.getByRole('option',{name:'Odpovedano'}).click();
   await page.waitForTimeout(380);assert.equal(records.Booking[0].status,'cancelled');assert.equal(records.Departure[0].capacity_remaining,3);
   await nav('/Book?exp=qa');assert((await body()).includes('3 prosto'));
 });
 await test('active booking link in experience editor',async()=>{
   await nav('/Experiences');await page.getByText('Test tour',{exact:true}).first().click();
   assert.equal(await page.locator('#slug').inputValue(),'qa');
   assert.equal(await page.getByText('Odpri shranjeni obrazec',{exact:false}).getAttribute('href'),'/Book?exp=qa');
 });
 await test('date and price validation followed by calendar entry',async()=>{
   await nav('/CalendarDepartures');await btn('Dodaj termin').click();
   await page.getByRole('dialog').getByRole('combobox').first().click();await page.getByRole('option').first().click();
   const dialog=page.getByRole('dialog');
   await dialog.locator('input').nth(0).fill('2032-01-03T11:00');
   await dialog.locator('input').nth(1).fill('2032-01-03T10:00');
   await dialog.locator('input').nth(2).fill('5');
   assert(await btn('Ustvari').isDisabled());
   await dialog.locator('input').nth(1).fill('2032-01-03T12:00');
   await dialog.locator('input').nth(3).fill('-12');
   assert(await btn('Ustvari').isDisabled());
   await dialog.locator('input').nth(3).fill('38');
   await btn('Ustvari').click();await dialog.waitFor({state:'hidden'});
   assert.equal(records.Departure.length,3);
   assert.equal(records.Departure[2].start_at,'2032-01-03T10:00:00.000Z');
   assert.equal(records.Departure[2].capacity_remaining,5);
 });
 await test('email mobile folder navigation',async()=>{
   await page.setViewportSize({width:390,height:844});await nav('/Email');await btn('Mape').click();
   assert((await body()).includes('Nazaj na sporočila'));
   await btn('Nazaj na sporočila').click();
   assert(await btn('Mape').isVisible());
 });
 await test('mobile navigation and layout',async()=>{
   for (const width of [320,390]){
    await page.setViewportSize({width,height:780});
    for(const route of ['Dashboard','Bookings','CalendarDepartures','Experiences','Customers','Invoices?view=finance','IntegrationSettings','Bookings?view=queue','Bookings?view=drafts','CalendarDepartures?view=schedule','Experiences?view=shop','IntegrationSettings?view=plan','IntegrationSettings?view=team','IntegrationSettings?view=messages','Invoices?view=vouchers']){
     await nav('/'+route);
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth&&document.querySelector('main').scrollWidth<=document.querySelector('main').clientWidth+1),true,'overflow '+width+' '+route);
     assert((await page.locator('main').innerText()).trim().length>8);
     if(route.endsWith('view=plan')){assert((await body()).includes('9,90 €')&&(await body()).includes('19 €'));}
    }
   }
 });
 await test('mobile plus menu and booking shortcut',async()=>{
  await nav('/');await btn('Hitri vnos').click();await page.getByRole('link',{name:'Nova rezervacija'}).click();await page.getByRole('dialog').getByText('Ime gosta').waitFor();
  assert(await btn('Ustvari').isDisabled());await page.keyboard.press('Escape');
 });
 await test('phone booking on mobile prefilled with time and price',async()=>{
   const d=records.Departure[2];await nav('/Bookings?new=1&exp=e1&dep='+d.id);
   await page.getByLabel('Ime gosta').fill('Telefon Test');await page.getByLabel('Telefon',{exact:true}).fill('041000000');
   assert.equal(await page.getByLabel('Skupaj',{exact:true}).inputValue(),'38');
   await page.getByRole('dialog').getByRole('combobox').last().click();await page.getByRole('option',{name:'Po telefonu'}).click();
   await page.getByLabel('Takoj potrdi in zasedi mesta').check();await btn('Ustvari').click();
   await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal(d.capacity_remaining,4);assert.equal(records.Booking.at(-1).source_channel,'phone');
 });
 await test('weekly schedule stays at same local time after DST',async()=>{
   await nav('/CalendarDepartures?new=1');const dialog=page.getByRole('dialog');
   await dialog.getByRole('combobox').first().click();await page.getByRole('option').first().click();
   await dialog.locator('input').nth(0).fill('2032-03-21T11:00');
   await dialog.locator('input').nth(1).fill('2032-03-21T12:00');
   await dialog.locator('input').nth(2).fill('6');
   await dialog.getByLabel('Ponavljanje').selectOption('7');
   await dialog.getByLabel('Število terminov skupaj').fill('3');
   await btn('Ustvari termine').click();await dialog.waitFor({state:'hidden'});
   assert.deepEqual(records.Departure.slice(-3).map(d=>d.start_at),['2032-03-21T10:00:00.000Z','2032-03-28T09:00:00.000Z','2032-04-04T09:00:00.000Z']);
 });
 await test('shop, directory and back link',async()=>{
   await nav('/Experiences?view=shop');await page.getByLabel('Naslov ponudnika').fill('qa-tours');await btn('Shrani nastavitve').click();
   await btn('Kopiraj kodo za WordPress').waitFor();await nav('/Book?ponudnik=qa-tours');
   assert((await body()).includes('Testni izlet'));await page.getByRole('link',{name:'Preveri termine'}).click();await page.getByRole('link',{name:'← Vsa doživetja'}).waitFor();
 });
 await test('mobile save expense and accounting export',async()=>{
  await nav('/Invoices?view=finance&new=1');await page.getByLabel('Opis stroška').fill('Prevoz');await page.getByLabel('Znesek (€)').fill('14.65');await btn('Shrani strošek').click();
  await page.getByText('Prevoz',{exact:true}).waitFor();assert.equal(records.ExpenseLog[0].amount,14.65);
  const event=page.waitForEvent('download');await btn('Izvozi CSV').click();assert((await event).suggestedFilename().endsWith('-EUR.csv'));
 });
 await test('voucher and redeem once',async()=>{
   await nav('/Invoices?view=vouchers');await page.getByLabel('Vrednost (€)').fill('32');await page.getByLabel('Velja do').fill('2033-05-01');await btn('Ustvari bon').click();
   page.once('dialog',d=>d.accept());await btn('Unovči').click();await page.getByText(/Unovčen/).first().waitFor();assert.equal(records.GiftVoucher[0].state,'used');
 });
 await test('guest with missing link',async()=>{await nav('/Book');assert((await body()).includes('Doživetje ni bilo najdeno'))});
 assert.equal(errors.length,0);assert.equal(problems.length,0);
 console.log('BROWSER PASSED',passed);
}catch(e){console.log('FAILED',e.message.slice(0,440),e.stack?.split('\n').slice(-4));console.log('BODY',(await body().catch(()=>'' )).slice(-600));process.exitCode=1}
finally{await browser.close()}
