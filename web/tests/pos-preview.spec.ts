import { demoPassword } from './demo-credentials';
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('Kassen-CSV prüfen, korrigieren und Konflikt erkennen', async ({page})=>{
  await page.goto('/?ansicht=import');
  await page.getByLabel('Benutzername').fill('planner');
  await page.getByLabel('Passwort').fill(demoPassword('planner'));
  await page.getByRole('button',{name:'Anmelden'}).click();
  const panel=page.locator('sc-pos-preview');
  await panel.getByRole('button',{name:'Café-Beispiel',exact:true}).click();
  const stats=panel.locator('b');
  await expect(stats).toHaveText(['103','100','1','2']);
  await expect(panel).toContainText('Nord 50 · Süd 50 · 20 verschiedene Artikel');
  await expect(panel).toContainText('Zeile 103 · E1101 — Unbekannte Filiale');
  await expect(panel).toContainText('Zeile 104 · E1102 — Menge');
  const pending=page.waitForEvent('download');
  await panel.getByText('Beispieldatei herunterladen').click();
  const csv=readFileSync(await (await pending).path(),'utf8');
  const upload=(text:string)=>panel.locator('input').setInputFiles({name:'test.csv',mimeType:'text/csv',buffer:Buffer.from(text)});
  const fixed=csv.split('\n').slice(0,101).join('\r\n');
  await upload(fixed);
  await expect(stats).toHaveText(['100','100','0','0']);
  await upload(fixed+'\n'+csv.split('\n')[1].replace(';1;',';2;'));
  await expect(panel).toContainText('ID-Konflikt');
  await upload('falsch');
  await expect(panel.getByRole('alert')).toContainText('Kopfzeile');
  await expect(stats).toHaveCount(0);
  await page.setViewportSize({width:375,height:800});
  await panel.getByRole('button',{name:'Café-Beispiel',exact:true}).click();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('Café berechnet Rezepte pro Filiale aus gültigen Verkäufen',async({page})=>{
  await page.goto('/?ansicht=import&demo=1');
  await page.getByLabel('Benutzername').fill('planner');
  await page.getByLabel('Passwort').fill(demoPassword('planner'));
  await page.getByRole('button',{name:'Anmelden'}).click();
  const panel=page.locator('sc-pos-preview');
  const calculate=panel.getByText('Zutatenbedarf berechnen');
  await calculate.click();
  const orders=panel.locator('.order strong');
  await expect(orders).toHaveText(['158 g','1200 ml','5 Stk.']);
  await expect(panel).toContainText('6 × Cappuccino à 150 ml = 900 ml');
  await panel.getByLabel('Milch auf Lager').fill('3000');
  await expect(orders.nth(1)).toHaveText('200 ml');
  await panel.getByText('Filiale Süd').click();
  await expect(orders).toHaveText(['171 g','1720 ml','0 Stk.']);
  await panel.getByText('Filiale Nord').click();
  await expect(orders.nth(1)).toHaveText('200 ml');
  await panel.getByText('Beispielbestände zurücksetzen').click();
  await expect(orders.nth(1)).toHaveText('1200 ml');
  await page.setViewportSize({width:375,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  const header='source;location;transaction_id;event_id;sku;quantity;unit_price;currency;timestamp';
  const sale='POS1;Sued;B1;K1;CAFE-02;10;3.60;EUR;2026-12-15T10:00:00Z';
  await panel.locator('input[type=file]').setInputFiles({name:'cafe.csv',mimeType:'text/csv',buffer:Buffer.from([header,sale,sale,sale.replace('K1','K2').replace('15T','14T')].join('\n'))});
  await calculate.click();
  await expect(orders).toHaveText(['30 g','500 ml','0 Stk.']);
});

test('Pizzeria erkennt Pizzaartikel und berechnet Mehl, Käse und Sauce', async({page,browser})=>{
  await page.goto('/?ansicht=import');
  await page.getByLabel('Benutzername').fill('planner');
  await page.getByLabel('Passwort').fill(demoPassword('planner'));
  await page.getByRole('button',{name:'Anmelden'}).click();
  const panel=page.locator('sc-pos-preview');
  const header='source;location;transaction_id;event_id;sku;quantity;unit_price;currency;timestamp';
  const lines=[
    'POS1;Nord;B1;P1;PIZZA-01;10;8.50;EUR;2026-12-15T17:00:00Z',
    'POS1;Nord;B2;P2;PIZZA-02;5;10.00;EUR;2026-12-15T17:05:00Z',
    'POS1;Sued;B3;P3;PIZZA-03;2;9.50;EUR;2026-12-15T17:10:00Z',
  ];
  await panel.locator('input[type=file]').setInputFiles({
    name:'pizzeria.csv',mimeType:'text/csv',buffer:Buffer.from([header,...lines,lines[0]].join('\n')),
  });
  await expect(panel).toContainText('Was braucht die Pizzeria morgen?');
  await expect(panel.locator('b')).toHaveText(['4','3','1','0']);
  await panel.getByRole('button',{name:'Zutatenbedarf berechnen'}).click();
  const cards=panel.locator('.cards article');
  await expect(cards).toHaveCount(6);
  await expect(cards.nth(0)).toContainText('3750 g');
  await expect(cards.nth(0).locator('.order strong')).toHaveText('1750 g');
  await expect(cards.nth(1).locator('.order strong')).toHaveText('500 g');
  await expect(cards.nth(2).locator('.order strong')).toHaveText('200 g');
  await panel.getByLabel('Mehl auf Lager').fill('4000');
  await expect(cards.nth(0).locator('.order strong')).toHaveText('0 g');
  await panel.getByRole('button',{name:'Filiale Süd'}).click();
  await expect(cards.nth(0)).toContainText('500 g');
  await expect(cards.nth(4)).toContainText('120 g');
  await panel.getByRole('button',{name:'Filiale Nord'}).click();
  const saved=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/cafe-reviews/'));
  await panel.getByRole('button',{name:'An Einkauf senden',exact:true}).click();
  expect((await saved).status()).toBe(200);
  const payload=(await saved).request().postDataJSON();
  expect(payload.ingredients.map((item:{name:string})=>item.name)).toEqual([
    'Mehl','Mozzarella','Tomatensauce','Salami','Champignons','Schinken',
  ]);
  const {id}=await (await saved).json();
  const buyer=await browser.newPage();
  try {
    await buyer.goto('/?ansicht=vorgaenge');
    await buyer.getByLabel('Benutzername').fill('approver');
    await buyer.getByLabel('Passwort').fill(demoPassword('approver'));
    await buyer.getByRole('button',{name:'Anmelden'}).click();
    const card=buyer.locator('sc-cafe-inbox article').filter({hasText:id.slice(0,8)});
    await expect(card).toContainText('Mehl');
    await expect(card).toContainText('Mozzarella');
    await expect(card).toContainText('Schinken');
    await expect(card.locator('.lines > div')).toHaveCount(6);
    await card.getByRole('button',{name:'Gastronomie-Vorschlag freigeben'}).click();
    await expect(card).toHaveCount(0);
    const closed=buyer.locator('sc-cafe-inbox details').filter({hasText:id.slice(0,8)});
    await expect(closed.getByText('Bestellliste für Pizzeria Nord')).toBeVisible();
    await closed.getByText('Bestellung prüfen').click();
    await expect(closed).toContainText('Mehl: Bedarf 3750 g',{timeout:22000});
  } finally { await buyer.close(); }
  await page.setViewportSize({width:375,height:800});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
