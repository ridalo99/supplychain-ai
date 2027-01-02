import {test,expect} from '@playwright/test';
import {demoPassword} from './demo-credentials';
import {readFileSync} from 'node:fs';

test('Dashboard schützt Preise und Gastronomiedaten',async({request})=>{
  for(const role of ['approver','planner','auditor']){
    const headers={Authorization:'Basic '+Buffer.from(role+':'+demoPassword(role)).toString('base64')};
    const response=await request.get('/api/dashboard',{headers});
    expect(response.ok()).toBeTruthy();
    const d=await response.json();
    expect(d.months).toHaveLength(12);
    expect(d.stock.length).toBeGreaterThan(0);
    if(role!=='approver'){
      expect(d.savings).toBeUndefined();
      for(const row of d.stock)expect(row.valuation).toBeNull();
      for(const month of d.months)expect(month.cost).toBeNull();
    }
    expect(d.months[0].pizza===null).toBe(role==='auditor');
  }
});
test('Dashboard wechselt Zeitraum und exportiert die Arbeitsmappe',async({page})=>{
  test.setTimeout(80000);
  await page.goto('/?ansicht=vorgaenge');
  await page.getByLabel('Benutzername').fill('approver');
  await page.getByLabel('Passwort').fill(demoPassword('approver'));
  await page.getByRole('button',{name:'Anmelden'}).click();
  await page.getByRole('link',{name:'Dashboard'}).click();
  const panel=page.locator('sc-dashboard');
  const bars=panel.locator('.bar');
  await expect(bars).toHaveCount(6);
  await panel.getByText('12 Monate').click();
  await expect(bars).toHaveCount(12);
  await panel.getByText('Netto (€)').click();
  await bars.first().click();
  await expect(bars.first()).toHaveClass(/active/);
  const pending=page.waitForEvent('download');
  await panel.getByText('Excel-XML').click();
  const xml=readFileSync(await (await pending).path(),'utf8');
  expect(xml).toContain('Freigaben UTC');
  expect(xml).toContain('Potenzial');
  expect(await page.evaluate(text=>new DOMParser().parseFromString(text,'application/xml').querySelectorAll('parsererror').length,xml)).toBe(0);
  await page.setViewportSize({width:375,height:800});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.emulateMedia({media:'print'});
  await expect(page.locator('sc-guide-chat')).toBeHidden();
});
