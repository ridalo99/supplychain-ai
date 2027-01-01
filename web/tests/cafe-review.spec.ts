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
    await expect(planner.locator('sc-cafe-inbox details')).toContainText(id.slice(0,8));
  } finally {await planner.close();await buyer.close();}
});
