import {test,expect} from '@playwright/test';
import {demoPassword} from './demo-credentials';

test('KI-Chat bleibt beim Seitenwechsel erhalten und wird bei Abmeldung entfernt',async({page})=>{
  test.setTimeout(60000);
  await page.goto('/?ansicht=vorgaenge');
  await page.getByLabel('Benutzername').fill('approver');
  await page.getByLabel('Passwort').fill(demoPassword('approver'));
  await page.getByRole('button',{name:'Anmelden'}).click();
  const toggle=page.getByRole('button',{name:/KI-Chat/});
  await toggle.click();
  const chat=page.getByRole('region',{name:'KI-Chat'});
  const question='Was bedeutet Sicherheitsbestand?';
  await chat.getByRole('textbox').fill(question);
  const response=page.waitForResponse(r=>r.url().includes('/api/guide?'));
  await chat.getByRole('button',{name:'Senden'}).click();
  const result=await response;
  expect(result.ok()).toBeTruthy();
  expect(result.url()).toContain('cloud=false');
  await expect(chat.getByRole('log')).toContainText(question);
  await page.getByRole('link',{name:'Lieferanten',exact:true}).first().click();
  await expect(chat).toContainText('KI-Chat · Lieferanten');
  await chat.getByText('Schließen').click();
  await toggle.click();
  await expect(chat).toContainText(question);
  await chat.getByText('Chat löschen').click();
  await expect(chat).not.toContainText(question);
  await page.getByRole('button',{name:'Abmelden'}).click();
  await expect(chat).toHaveCount(0);
  await expect(toggle).toHaveCount(0);
});

test('Betriebsdaten im Chat bleiben rollenabhängig',async({request})=>{
  test.setTimeout(110000);
  async function ask(role:string,question:string){
    const headers={Authorization:'Basic '+Buffer.from(role+':'+demoPassword(role)).toString('base64')};
    const response=await request.post('/api/guide?page=vorgaenge&cloud=false',{headers,data:{question}});
    expect(response.status(),question).toBe(200);
    const answer=await response.json();
    expect(answer.mode).toContain('ERP-Daten');
    return answer.message;
  }
  expect(await ask('approver','Was ist im Lager knapp?')).toContain('Sicherheitsbestand');
  expect(await ask('approver','Welche Zutaten fehlen?')).toMatch(/Fehlmengen|Keine passenden/);
  expect(await ask('approver','Wo kann ich sparen?')).toMatch(/Vergleichsangebot|Alternativen/);
  expect(await ask('planner','Was sollte ich bestellen?')).toContain('Industrie');
  expect(await ask('planner','Wo kann ich sparen?')).toContain('vorbehalten');
  expect(await ask('auditor','Welche Zutaten fehlen?')).toContain('Nur Einkauf');
});

test('Warnungen, kontogetrennter Speicher und Vorbereitung ohne Freigabe',async({page,request})=>{
  test.skip(process.env['GUIDE_ISOLATED']!=='1','Benötigt eine leere Testdatenbank');
  const headers=(user:string)=>({Authorization:'Basic '+Buffer.from(user+':'+demoPassword(user)).toString('base64')});
  const id=crypto.randomUUID();
  const data=await (await request.get('/demo-absatz.json')).json();
  expect((await request.put('/api/imports/'+id,{headers:headers('planner'),data})).ok()).toBeTruthy();
  await page.goto('/?ansicht=vorgaenge');
  await page.getByLabel('Benutzername').fill('planner');
  await page.getByLabel('Passwort').fill(demoPassword('planner'));
  await page.getByRole('button',{name:'Anmelden'}).click();
  await page.getByRole('button',{name:/KI-Chat.*Warnung/}).click();
  const chat=page.getByRole('region',{name:'KI-Chat'});
  await expect(chat).toContainText('überfällig');
  await chat.getByText('Prüfe Prognose und Bestellvorschläge').click();
  await chat.getByText('Vorschlag für Einkauf berechnen').click();
  await expect(chat.getByText('Vorgang prüfen →')).toBeVisible();
  expect((await (await request.get('/api/proposals/'+id,{headers:headers('planner')})).json()).status).toBe('PROPOSED');
  await chat.getByText('Gespräch speichern oder laden').click();
  await chat.getByRole('button',{name:'Speichern',exact:true}).click();
  await expect(chat).toContainText('Gespräch gespeichert.');
  expect(await (await request.get('/api/guide/memory',{headers:headers('approver')})).json()).toEqual([]);
  await chat.getByText('Chat löschen').click();
  await chat.getByRole('button',{name:'Laden',exact:true}).click();
  await expect(chat).toContainText('Frühere Daten');
  await chat.getByText('Speicher löschen').click();
  await expect(chat).toContainText('Gespeichertes Gespräch gelöscht.');
  expect(await (await request.get('/api/guide/memory',{headers:headers('planner')})).json()).toEqual([]);
});
