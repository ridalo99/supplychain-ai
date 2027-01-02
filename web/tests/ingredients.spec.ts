import {test,expect,type Page} from '@playwright/test';
import {demoPassword} from './demo-credentials';
import {parseQuote,ranking} from '../src/quotes';

async function login(page:Page,role:string,area:string){
  await page.goto('/?ansicht='+area);
  await page.getByLabel('Benutzername').fill(role);
  await page.getByLabel('Passwort').fill(demoPassword(role));
  await page.getByRole('button',{name:'Anmelden'}).click();
}
test('Zutaten im Lager speichern und in den Filialbedarf übernehmen',async({page})=>{
  await login(page,'planner','lager');
  await page.getByText(/Materialien · Café/).click();
  await page.getByLabel('Café · Milch (ml)').fill('1450');
  await page.getByText('Milch speichern').click();
  await expect(page.getByText('Milch gespeichert.')).toBeVisible();
  await page.getByRole('link',{name:'Absatzimport',exact:true}).click();
  await page.getByText('Zutatenbedarf berechnen').click();
  await page.getByText('Filialbestand übernehmen').click();
  await expect(page.getByLabel('Milch auf Lager')).toHaveValue('1450');
});
test('Zutaten und Konditionen bei einem Lieferanten speichern',async({page})=>{
  await login(page,'approver','partner');
  const vendor='Testmehl '+Date.now();
  await page.getByText('Lieferant anlegen').click();
  await page.getByLabel('Firmenname').fill(vendor);
  await page.getByLabel('Zuverlässigkeit in').fill('98');
  await page.getByText('Artikel hinzufügen',{exact:true}).click();
  await page.getByRole('combobox').selectOption('flour');
  await page.getByText('Angebot auswerten').click();
  await page.getByLabel('Angebotstext').fill('2,50 EUR/kg netto, ab 5 kg, Lieferzeit 3 Tage');
  await page.getByText('Werte übernehmen').click();
  await expect(page.getByLabel('Nettopreis (€) je kg')).toHaveValue('2.5');
  await page.getByText('Artikel hinzufügen',{exact:true}).click();
  await expect(page.getByRole('combobox')).toHaveCount(2);
  await page.getByRole('combobox').nth(1).selectOption('milk');
  await page.getByLabel('Nettopreis (€) je l').fill('1.10');
  await page.getByText('Lieferant speichern').click();
  const entry=page.locator('article').filter({hasText:vendor});
  await expect(entry).toContainText('Mehl');
  await expect(entry).toContainText('Milch');
  await page.getByText('Angebote vergleichen und Anfrage erstellen').click();
  await page.locator('sc-directory').getByRole('combobox').selectOption('flour');
  await expect(page.getByText(/5 kg · 12,50 € netto/).first()).toBeVisible();
  await expect(page.getByLabel('Anfrageentwurf zum Kopieren')).toHaveValue(/1 kg Mehl/);
});
test('Angebote vergleichen ohne falsche Einheit oder fehlende Bewertungen',()=>{
  expect(parseQuote('5 EUR/kg, ab 5 kg','l').price).toBeNull();
  const entries=[1,2].map(n=>({supplier:{id:String(n),name:'A'+n,email:'',phone:'',version:1,reliability:n===1?98:null},
    offers:[{price:n,sku:'milk',minimum:2,days:n===1?9:2}]}));
  const result=ranking({products:[],entries,searchEnabled:false},'milk',1,5);
  expect(result[0].supplier.id).toBe('2');
  expect(result[0].reliable).toBe(false);
  expect(result[0].total).toBe(4);
});
