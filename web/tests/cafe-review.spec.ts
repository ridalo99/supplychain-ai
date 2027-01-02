import { demoPassword } from './demo-credentials';
import { test, expect, type Page } from '@playwright/test';

async function login(page:Page, user:'planner'|'approver'){
  await page.goto(user==='planner'?'/?ansicht=import':'/?ansicht=vorgaenge');
  await page.getByLabel('Benutzername').fill(user);
  await page.getByLabel('Passwort').fill(demoPassword(user));
  await page.getByRole('button',{name:'Anmelden'}).click();
}
test('Café-Vorschlag bleibt für den Einkauf erhalten und lässt nur eine Entscheidung zu',async({browser,request})=>{
  const planner=await browser.newPage();
  const buyer=await browser.newPage();
  try{
    await login(planner,'planner');
    await planner.getByText('Zutatenbedarf berechnen').click();
    await planner.getByText('Filiale Süd').click();
    const response=planner.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/api/cafe-reviews/'));
    await planner.getByText('An Einkauf senden',{exact:true}).click();
    const saved=await response;
    expect(saved.status()).toBe(200);
    const {id}=await saved.json();
    const path='/api/cafe-reviews/'+id;
    const headers=saved.request().headers();
    const auth={Authorization:headers['authorization']};
    const draft=saved.request().postDataJSON();
    expect((await request.put(path,{headers:auth,data:draft})).status()).toBe(200);
    expect((await request.put(path,{headers:auth,data:{...draft,stock:[0,0,0]}})).status()).toBe(409);
    expect((await request.post(path+'/APPROVED',{headers:auth})).status()).toBe(403);
    await login(buyer,'approver');
    const card=buyer.locator('sc-cafe-inbox article').filter({hasText:id.slice(0,8)});
    await expect(card).toContainText('1720 ml');
    const decision=buyer.waitForResponse(r=>r.url().endsWith(path+'/APPROVED'));
    await card.getByText('Gastronomie-Vorschlag freigeben').click();
    const approved=await decision;
    expect(approved.status()).toBe(200);
    const buyerAuth={Authorization:approved.request().headers()['authorization']};
    expect((await request.post(path+'/REJECTED',{headers:buyerAuth})).status()).toBe(409);
    expect((await request.put(path,{headers:buyerAuth,data:draft})).status()).toBe(403);
    await expect(card).toHaveCount(0);
    await buyer.getByRole('button',{name:/Zustellung prüfen/}).click();
    await expect(buyer.getByRole('region',{name:'Gastronomie-Zustellungen'})).toContainText(id.slice(0,8));
    await login(planner,'planner');
    await planner.getByRole('link',{name:'Vorgänge',exact:true}).click();
    await expect(planner.locator('sc-cafe-inbox details').filter({hasText:id.slice(0,8)})).toContainText(id.slice(0,8));
  } finally {await planner.close();await buyer.close();}
});

test('Café-Entwurf bleibt privat und ist nach dem Senden mit Assistent abrufbar',async({browser,request})=>{
  test.setTimeout(90000);
  const planner=await browser.newPage();
  const buyer=await browser.newPage();
  try {
    await login(planner,'planner');
    await planner.getByText('Zutatenbedarf berechnen').click();
    const response=planner.waitForResponse(r=>r.url().endsWith('?saveDraft=true'));
    await planner.getByRole('button',{name:/Entwurf speichern/}).click();
    const saved=await response;
    expect(saved.status()).toBe(200);
    const {id}=await saved.json();
    const path='/api/cafe-reviews/'+id;
    const headers={Authorization:'Basic '+Buffer.from('approver:'+demoPassword('approver')).toString('base64')};
    expect((await request.post(path+'/assistant',{headers,data:{question:'Was fehlt?'}})).status()).toBe(404);
    expect((await request.post(path+'/APPROVED',{headers})).status()).toBe(409);
    await planner.getByText('Zutatenbedarf erklären').click();
    await expect(planner.locator('sc-proposal-questions')).toContainText('Kaffeebohnen:',{timeout:22000});
    await planner.getByRole('link',{name:'Vorgänge',exact:true}).click();
    const draft=planner.locator('sc-cafe-inbox article').filter({hasText:id.slice(0,8)});
    await expect(draft).toContainText('Entwurf');
    await draft.getByText('An Einkauf senden').click();
    await expect(draft).toContainText('Wartet auf Einkauf');
    await login(buyer,'approver');
    const card=buyer.locator('sc-cafe-inbox article').filter({hasText:id.slice(0,8)});
    await card.getByText('KI-Assistent',{exact:true}).click();
    await card.getByLabel('Deine Frage').fill('wo finde ich am besten eferanten');
    await card.getByText('Frage stellen').click();
    await expect(card).toContainText('Lebensmittelgroßhändlern');
    await card.getByText('Lieferantenverzeichnis öffnen').click();
    await expect(buyer.getByRole('heading',{name:'Lieferantenverzeichnis'})).toBeVisible();
  } finally {await planner.close();await buyer.close();}
});
