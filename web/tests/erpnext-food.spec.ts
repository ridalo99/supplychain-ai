import {test, expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {demoPassword} from './demo-credentials';

test('Demo-ERPNext prüft Freigabe und bestätigt genau einen Zutatenentwurf',async({request,page})=>{
  test.skip(process.env['ERP_DEMO_TEST']!=='1','Nur für lokale ERPNext-Demofirma');
  test.setTimeout(80000);
  const auth=(role:string)=>({Authorization:'Basic '+Buffer.from(role+':'+demoPassword(role)).toString('base64')});
  const headers=auth('approver');
  const id=randomUUID(), path='/api/cafe-reviews/'+id;
  expect((await request.put(path,{headers:auth('planner'),data:{
    location:'Nord',day:'2026-12-01',need:[400,800,2],stock:[250,600,0]}})).status()).toBe(200);
  expect((await request.post(path+'/erpnext',{headers})).status()).toBe(409);
  expect((await request.post(path+'/APPROVED',{headers})).status()).toBe(200);
  expect((await request.post(path+'/erpnext',{headers:auth('planner')})).status()).toBe(403);
  await page.goto('/?ansicht=vorgaenge');
  await page.getByLabel('Benutzername').fill('approver');
  await page.getByLabel('Passwort').fill(demoPassword('approver'));
  await page.getByRole('button',{name:'Anmelden'}).click();
  const order=page.locator('sc-cafe-inbox details').filter({hasText:id.slice(0,8)});
  await order.locator('summary').first().click();
  const sent=page.waitForResponse(r=>r.url().endsWith(path+'/erpnext'));
  await order.getByText('An ERPNext übergeben').click();
  const response=await sent;
  expect(response.status()).toBe(200);
  const {reference}=await response.json();
  expect(reference).toMatch(/^PUR-ORD-/);
  await expect(order).toContainText(reference);
  expect((await (await request.post(path+'/erpnext',{headers})).json()).reference).toBe(reference);
  console.log(reference);
});

test('Websuche filtert Quellen und bereitet Lieferanten ohne Speichern vor',async({page})=>{
  await page.goto('/?ansicht=vorgaenge');
  await page.getByLabel('Benutzername').fill('approver');
  await page.getByLabel('Passwort').fill(demoPassword('approver'));
  await page.getByRole('button',{name:'Anmelden'}).click();
  await page.getByRole('button',{name:/KI-Chat/}).click();
  await page.getByRole('link',{name:/Lieferanten im Internet finden/}).click();
  await page.getByLabel('Produkt',{exact:true}).fill('Pizzamehl');
  await page.getByLabel('Ort oder PLZ').fill('Köln');
  await expect(page.getByText('Im Web nach Lieferanten suchen')).toHaveAttribute('href',/Pizzamehl.*K%C3%B6ln/);
  await page.getByText('Als Lieferant vorbereiten').click();
  await expect(page.getByLabel('Firmenname')).toHaveValue('CHEFS CULINAR');
});

test('Kostenlose Lieferantensuche zeigt Limit und lässt den Weblink verfügbar',async({page})=>{
  await page.route('**/api/suppliers/search?*',route=>route.fulfill({status:429,json:{}}));
  await page.goto('/?ansicht=partner');
  await page.getByLabel('Benutzername').fill('approver');
  await page.getByLabel('Passwort').fill(demoPassword('approver'));
  await page.getByRole('button',{name:'Anmelden'}).click();
  await page.getByLabel('Produkt',{exact:true}).fill('Pizzamehl');
  await page.getByText('Kostenlos mit Tavily suchen').click();
  await expect(page.getByText(/Das kostenlose Suchlimit/)).toBeVisible();
  await expect(page.getByText('Im Web nach Lieferanten suchen')).toBeVisible();
  await page.route('**/api/suppliers/search?*',route=>route.fulfill({json:[{title:'Testmühle',url:'https://example.org/',snippet:'2 EUR/kg'}]}));
  await page.getByText('Kostenlos mit Tavily suchen').click();
  await expect(page.getByRole('link',{name:/Testmühle/})).toHaveAttribute('href','https://example.org/');
});
