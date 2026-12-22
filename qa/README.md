# Experience Sync – regresijski preizkusi

Teste zaženite iz korenske mape aplikacije. Uporabljajo izmišljene podatke v pomnilniku. Vsi spletni zahtevki brskalnika so prestreženi, v testih funkcij pa so dostop do omrežja, ključi in dejanski odjemalec Base44 izključeni. Testi ne izdajajo računov, ne obdelujejo plačil ter ne pošiljajo e-pošte.

## Preverjanje kode in funkcij

```sh
npm run lint
npm run typecheck
npm run build
node qa/unit.mjs
node qa/business.mjs
```

## Brskalnik

Namestitev v ločeno mapo za testne odvisnosti v okolju Linux z Node.js 24 in knjižnicami za Chromium.

```sh
export QA_DEPS="$(mktemp -d)"
npm install --prefix "$QA_DEPS" --no-save playwright-core@1.66.1 @sparticuz/chromium@158.0.1
node qa/browser.mjs
```

Za okolja brez sistemskih pisav ali NSS nastavite FONTCONFIG_PATH in LD_LIBRARY_PATH za testno namestitev brskalnika.

## Obseg

28 osnovnih preverjanj in 32 poslovnih scenarijev uporablja simulirano podatkovno zbirko. Med njimi je pet različnih izmišljenih ponudnikov. 48 preverjanj v Chromiumu uporablja zgrajeno različico aplikacije in iste funkcije z ločenimi testnimi podatki. Preizkusi obsegajo širine 320, 390 in 1366 px, vloge, oba paketa, poletni čas, telefonske in spletne rezervacije, čakalni seznam, osnutke, izvoz, ponudbe in bone. Preizkus sočasnosti preveri obnašanje pri simuliranem atomarnem zapisu. Delovanje zaklepanja v podatkovni zbirki Base44 in zunanjih storitev zahteva ločeno preverjanje v testnem okolju.
