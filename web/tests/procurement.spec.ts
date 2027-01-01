import { demoPassword } from './demo-credentials';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, user: 'planner' | 'approver' | 'warehouse') {
  await page.getByLabel('Benutzername').fill(user);
  await page.getByLabel('Passwort').fill(
    demoPassword(user),
  );
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('navigation', { name: 'Arbeitsbereiche' })).toBeVisible();
}

test('Geführte Demo behält den Vorgang beim Rollenwechsel und lädt die ERP-Quittung', async ({ browser }) => {
  const planner = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const approver = await browser.newPage({ viewport: { width: 375, height: 780 } });
  try {
    await planner.goto('/');
    await planner.getByRole('button', { name: 'Demo starten' }).click();
    await expect(planner.getByText('Standard-Demo-Zugangsdaten')).toBeVisible();
    await planner.getByText('Standard-Demo-Zugangsdaten').click();
    await planner.getByRole('button', { name: 'Lager', exact: true }).click();
    await expect(planner.getByLabel('Benutzername')).toHaveValue('warehouse');
    await expect(planner.getByLabel('Passwort')).toBeFocused();
    await expect(planner.getByLabel('Passwort')).toHaveValue('local-warehouse-demo');
    await login(planner, 'planner');
    await planner.getByRole('button', { name: 'Industrie-Datensatz laden' }).click();

    const creation = planner.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().includes('/api/proposals/'));
    await planner.getByRole('button', { name: 'Industrie-Vorschlag berechnen' }).click();
    const response = await creation;
    expect(response.ok()).toBeTruthy();
    const proposal = await response.json();
    await expect(planner.getByRole('heading', { name: 'Bestellvorschlag', exact: true })).toBeVisible();
    await expect(planner.locator('.metrics').getByText('303 Stk.', { exact: true })).toBeVisible();
    await expect(planner.getByRole('heading', { name: 'Prognosequalität' })).toHaveCount(0);
    await planner.getByRole('link', { name: 'Prognose', exact: true }).click();
    await expect(planner.getByRole('heading', { name: 'Prognosequalität' })).toBeVisible();
    await expect(planner.getByText('Unabhängiger Test vom', { exact: false })).toBeVisible();
    await expect(planner.getByText(/^WAPE [0-9]/)).toHaveCount(2);
    expect(proposal.quantity).toBe(303);
    await expect(planner.getByRole('heading', { name: 'Absatz und Prognose' })).toBeVisible();
    await expect(planner.getByLabel('Bestellrechnung')).toContainText('348 Bedarf − 45 Bestand');
    await planner.getByText('Tageswerte als Tabelle anzeigen').click();
    await expect(planner.getByRole('row').filter({ hasText: 'Modellauswahl' })).toHaveCount(7);
    await expect(planner.getByRole('row').filter({ hasText: 'Testzeitraum' })).toHaveCount(7);
    await expect(planner.getByRole('row').filter({ hasText: 'Prognose' })).toHaveCount(7);
    await planner.goBack();
    await expect(planner.getByRole('link', { name: 'Übersicht', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(planner.getByRole('button', { name: 'Bestellung freigeben' })).toHaveCount(0);

    await planner.getByText('Vorgang teilen', { exact: true }).click();
    const directLink = await planner.getByLabel('Vorgangslink').inputValue();
    expect(new URL(directLink).searchParams.get('vorgang')).toBe(proposal.id);
    await planner.getByRole('button', { name: 'Zum Einkauf wechseln' }).click();
    await expect(planner.getByLabel('Benutzername')).toHaveValue('approver');
    expect(planner.url()).toBe(directLink);

    await approver.goto(directLink);
    await login(approver, 'approver');
    await expect(approver.getByRole('button', { name: 'Vorschlag berechnen', exact: true })).toHaveCount(0);
    await expect(approver.getByText(proposal.id, { exact: true })).toBeVisible();
    const decision = approver.getByRole('region', { name: 'Entscheidungsgrundlage' });
    await expect(decision).toContainText('303 Stück');
    await expect(decision).toContainText('Für diesen Vorschlag liegen keine Vergleichspreise vor.');
    let approvals = 0;
    await approver.route('**/api/proposals/' + proposal.id + '/approval', route => {
      approvals++;
      return route.continue();
    });
    let statusReads = 0;
    await approver.route('**/api/proposals/' + proposal.id, async route => {
      if (route.request().method() === 'GET' && ++statusReads === 1) {
        // Keep the first view after approval pending, even when the real ERP is already fast.
        const response = await route.fetch();
        expect(response.ok()).toBeTruthy();
        const order = await response.json();
        expect(['APPROVED', 'SENT']).toContain(order.status);
        await route.fulfill({ response, json: { ...order, status: 'APPROVED', externalReference: null } });
      } else {
        await route.continue();
      }
    });
    const release = approver.getByRole('button', { name: 'Bestellung freigeben' });
    const confirmation = approver.getByRole('dialog', { name: 'Freigabe bestätigen' });
    await release.click();
    await expect(confirmation).toContainText('303 Stück');
    await expect(confirmation).toContainText(proposal.supplier);
    await expect(confirmation.getByRole('button', { name: 'Abbrechen' })).toBeFocused();
    await approver.keyboard.press('Escape');
    await expect(confirmation).not.toBeVisible();
    await expect(release).toBeFocused();
    expect(approvals).toBe(0);

    await release.click();
    await confirmation.getByRole('button', { name: 'Freigabe erteilen' }).click();
    const delivery = approver.getByRole('region', { name: 'ERP-Zustellung' });
    await expect(delivery.getByText('Die Bestellung ist freigegeben. Die ERP-Quittung steht aus.')).toBeVisible();
    await expect(approver.getByTestId('reference')).toHaveText('ERP-' + proposal.id, { timeout: 20_000 });
    expect(approvals).toBe(1);
    expect(statusReads).toBeGreaterThanOrEqual(2);
    await expect(approver.getByText('Die ERP-Quittung liegt vor.', { exact: false })).toBeVisible();
    await expect(approver.getByRole('link', { name: 'Absatzimport' })).toHaveCount(0);
    await approver.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await delivery.getByRole('button', { name: 'ERP-Referenz kopieren' }).click();
    await expect(approver.getByText('ERP-Referenz kopiert.', { exact: true })).toBeVisible();
    expect(await approver.evaluate(() => navigator.clipboard.readText())).toBe('ERP-' + proposal.id);
    await delivery.getByRole('link', { name: 'Zum Audit-Verlauf' }).click();
    await expect(approver.getByText('Vom Einkauf freigegeben', { exact: true })).toBeVisible();
    await expect(approver.getByText('ERP-Quittung gespeichert', { exact: true })).toBeVisible();
    expect(await approver.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    await approver.reload();
    await login(approver, 'approver');
    await expect(approver.getByRole('link', { name: 'Audit', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(approver.getByText('ERP-Quittung gespeichert', { exact: true })).toBeVisible();
    await approver.getByRole('link',{name:'Vorgänge',exact:true}).click();
    await approver.getByRole('button',{name:/Zustellung prüfen/}).click();
    await approver.getByLabel('Vorgänge suchen').fill(proposal.id);
    await expect(approver.locator('.case-list')).toContainText('Übertragen');
    await expect(approver.locator('.case-list a').first()).toHaveAttribute('href',new RegExp(proposal.id));
  } finally {
    await Promise.all([planner.close(), approver.close()]);
  }
});

test('UI-Fehlermeldungen mit kontrollierten API-Antworten', async ({ page }) => {
  let loginAttempts = 0;
  await page.route('**/api/session', async route => {
    loginAttempts++;
    await route.fulfill(loginAttempts === 1
      ? { status: 401 }
      : { json: { username: 'planner', canPlan: true, canApprove: false } });
  });
  await page.route('**/api/proposals/worklist?*', route => route.fulfill({
    json: { items: [], counts: { all: 0, approval: 0, delivery: 0, receiving: 0 }, total: 0, page: 1, pages: 1 },
  }));
  await page.goto('/');
  await page.getByLabel('Benutzername').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Passwort')).toBeFocused();
  await page.getByLabel('Passwort').fill('definitely-invalid');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('alert')).toContainText('Passwort wurde nicht akzeptiert');
  await login(page, 'planner');

  await page.getByRole('link', { name: 'Absatzimport' }).click();
  await page.getByText('Eigene JSON-Datei hochladen').click();
  const fileInput = page.getByLabel('Absatzdatei');
  await expect(fileInput).toBeEnabled();
  await fileInput.setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{'),
  });
  await expect(page.getByRole('alert')).toContainText('kein gültiges JSON');
  await expect(page.getByRole('button', { name: 'Vorschlag berechnen', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Übungsdatei laden' }).click();
  await expect(page.getByText('absatz-challenge-112-tage.json · 112 Tage')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vorschlag berechnen', exact: true })).toBeEnabled();
});

test('Beschaffungsbeispiel erklärt Bestand, Reservierungen und offene Zugänge', async ({ page }) => {
  await page.goto('/');
  await login(page, 'planner');
  await page.getByRole('link', { name: 'Neuer Vorschlag' }).click();
  await page.getByRole('button', { name: 'Beschaffungsbeispiel laden' }).click();
  await expect(page.getByText('beschaffung-demo.json · 84 Tage')).toBeVisible();
  const creation = page.waitForResponse(response =>
    response.request().method() === 'PUT' && response.url().includes('/api/proposals/'));
  await page.getByRole('button', { name: 'Vorschlag berechnen', exact: true }).click();
  const response = await creation;
  expect(response.ok()).toBeTruthy();
  const proposal = await response.json();
  const decision = page.getByRole('region', { name: 'Entscheidungsgrundlage' });
  await expect(decision).toContainText('Lieferant im Vorschlag Rhein Pumpentechnik', { useInnerText: true });
  await expect(decision).toContainText('Günstigstes rechtzeitiges Angebot Elbe Pumpenservice', { useInnerText: true });
  await expect(decision).toContainText('2.024,40');
  await expect(decision).toContainText('Bei Freigabe wird an Rhein Pumpentechnik bestellt.');
  await decision.getByRole('button', { name: 'Lieferverzug prüfen' }).click();
  const simulator = page.getByRole('form', { name: 'Lieferverzug simulieren' });
  const days = simulator.getByLabel('Verspätung in Kalendertagen');
  await expect(days).toBeFocused();
  await days.fill('29');
  await expect(simulator.getByRole('button', { name: 'Szenario berechnen' })).toBeDisabled();
  await days.fill('3');
  await simulator.getByRole('button', { name: 'Szenario berechnen' }).click();
  const scenario = page.getByRole('region', { name: 'Fragen zu diesem Vorgang' });
  await expect(scenario.getByText('0 → 168 Stück')).toBeVisible();
  await expect(scenario.getByText('03.12.2025', { exact: true })).toBeVisible();
  await expect(scenario.getByText('Elbe Pumpenservice', { exact: true })).toBeVisible();
  await scenario.getByText('Einkaufsrichtlinie · EINKAUF-01 · Version 1 · Abschnitt 1').click();
  await expect(scenario.getByText(/Auch ein günstigerer Preis/)).toBeVisible();
  await decision.getByRole('link', { name: 'Bestellrechnung prüfen' }).click();
  const calculation = page.getByLabel('Bestellrechnung');
  await expect(calculation).toContainText('Sicherheitsbestand');
  await expect(calculation).toContainText('Reservierungen');
  await expect(calculation).toContainText('Offene Zugänge bis 2025-11-30');
  await expect(calculation).toContainText(proposal.quantity + ' Stück');
  expect(proposal.quantity).toBeGreaterThan(0);
  await page.getByRole('link', { name: 'Lieferanten', exact: true }).click();
  const comparison = page.getByRole('region', { name: 'Lieferantenvergleich' });
  await expect(comparison.getByText('Elbe Pumpenservice')).toBeVisible();
  await expect(comparison.getByText('Nach dem Lieferhorizont')).toBeVisible();
  await expect(comparison.getByText('Der Vorschlag bleibt bei Rhein Pumpentechnik.', { exact: false })).toBeVisible();
  await page.getByRole('link', { name: 'Übersicht', exact: true }).click();
  await page.getByRole('region', { name: 'PMP-450' }).getByRole('button', { name: 'KI-Assistent' }).click();
  const explanation = page.getByRole('region', { name: 'Erklärung zum Vorschlag' });
  await expect(explanation.getByRole('link', { name: 'Zur Bestellrechnung' })).toBeVisible({ timeout: 45000 });
  await explanation.getByText('Passende Richtlinie lesen', { exact: true }).click();
  await expect(explanation.getByText('EINKAUF-01 · Version 1 · Abschnitt 1')).toBeVisible();
  await expect(explanation.getByText(/Auch ein günstigerer Preis/)).toBeVisible();
  await explanation.getByRole('link', { name: 'Zum Lieferantenvergleich' }).click();
  await expect(comparison).toBeVisible();
  await page.getByRole('button', { name: 'Demo starten' }).click();
  await expect(page.getByRole('button', { name: 'Industrie-Datensatz laden' })).toBeVisible();
  expect(new URL(page.url()).searchParams.has('vorgang')).toBe(false);
});

test('Einkauf lehnt einen Vorschlag ab und Revision sieht den Grund', async ({ browser }) => {
  const planner = await browser.newPage();
  const approver = await browser.newPage();
  const auditor = await browser.newPage();
  try {
    await approver.goto('/');
    await login(approver, 'approver');
    await approver.getByRole('button', { name: /^Freigabe nötig/ }).click();

    await planner.goto('/');
    await login(planner, 'planner');
    await planner.getByRole('link', { name: 'Absatzimport' }).click();
    await planner.getByRole('button', { name: 'Demodaten laden' }).click();
    const creation = planner.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().includes('/api/proposals/'));
    await planner.getByRole('button', { name: 'Vorschlag berechnen', exact: true }).click();
    const { id } = await (await creation).json();
    const item = new RegExp(id.slice(0, 8));

    await approver.bringToFront();
    await approver.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(approver.getByRole('link', { name: item })).toBeVisible();
    await approver.getByRole('link', { name: item }).click();
    await approver.getByText('Vorschlag ablehnen', { exact: true }).click();
    await approver.getByLabel('Begründung').fill('Menge muss vor Bestellung bestätigt werden');
    await approver.getByRole('button', { name: 'Ablehnung speichern' }).click();
    await expect(approver.getByRole('status').filter({ hasText: 'Ablehnung und Begründung' })).toBeVisible();
    await approver.getByRole('link', { name: 'Audit', exact: true }).click();
    await expect(approver.getByText('Vom Einkauf abgelehnt')).toBeVisible();
    await approver.getByRole('link', { name: 'Zurück zu den Vorgängen' }).click();
    await expect(approver.getByRole('heading', { name: 'Vorschläge zur Freigabe' })).toBeVisible();
    await expect(approver.getByRole('link', { name: item })).toHaveCount(0);

    await auditor.goto('/');
    await auditor.getByLabel('Benutzername').fill('auditor');
    await auditor.getByLabel('Passwort').fill(demoPassword('auditor'));
    await auditor.getByRole('button', { name: 'Anmelden' }).click();
    await expect(auditor.getByRole('heading', { name: 'Aufgaben im Einkauf' })).toHaveCount(0);
    await auditor.getByLabel('Vorgänge suchen').fill(id.slice(0, 8));
    await auditor.getByLabel('Status', { exact: true }).selectOption('REJECTED');
    await auditor.getByRole('link', { name: item }).click();
    await expect(auditor.getByRole('button', { name: 'KI-Assistent' })).toHaveCount(0);
    await expect(auditor.getByRole('button', { name: 'Bestellung freigeben' })).toHaveCount(0);
    await auditor.getByRole('link', { name: 'Audit', exact: true }).click();
    await expect(auditor.getByText('Menge muss vor Bestellung bestätigt werden')).toBeVisible();
    await expect(auditor.getByRole('button', { name: 'KI-Assistent' })).toHaveCount(0);
    await expect(auditor.getByRole('button', { name: 'Bestellung freigeben' })).toHaveCount(0);
  } finally {
    await Promise.all([planner.close(), approver.close(), auditor.close()]);
  }
});


test('Import zeigt Zeitraum und den konkreten fehlenden Tag', async ({ page }) => {
  await page.goto('/');
  await login(page, 'planner');
  const batch = JSON.parse(readFileSync('public/demo-absatz.json', 'utf8'));
  batch.days.splice(1, 1);

  await page.getByRole('link', { name: 'Absatzimport' }).click();
  await page.getByText('Eigene JSON-Datei hochladen').click();
  const fileInput = page.getByLabel('Absatzdatei');
  await expect(fileInput).toBeEnabled();
  await fileInput.setInputFiles({
    name: 'absatz-mit-luecke.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(batch)),
  });
  await expect(page.getByText('absatz-mit-luecke.json · 83 Tage')).toBeVisible();
  await expect(page.getByText('2025-09-01 bis 2025-11-23', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Vorschlag berechnen', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Der 02.09.2025 fehlt.');
  await expect(page.getByRole('alert')).toContainText('0 Stück');
});

test('Einkaufswissen liefert eine nachprüfbare Quelle und schützt Einkaufskonditionen', async ({ page }) => {
  await page.goto('/');
  await login(page, 'planner');
  await page.getByRole('link', { name: 'Einkaufswissen' }).click();
  await expect(page.getByRole('heading', { name: 'Einkaufswissen', level: 1 })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Vorgangsliste' })).toHaveCount(0);
  await expect(page.getByLabel('Absatzdatei')).toHaveCount(0);
  const panel = page.getByRole('region', {name: 'Einkaufswissen'});
  await panel.getByRole('button', { name: 'Beispielfrage zum Lieferhorizont' }).click();
  await expect(panel.getByText('Einkaufsrichtlinie · Version 1 · Abschnitt 1')).toBeVisible({ timeout: 24000 });
  await panel.getByRole('button', { name: 'Quelle öffnen · EINKAUF-01 / 1 / 1' }).click();
  await expect(panel.getByRole('article', { name: 'Geöffnete Quelle' })).toContainText('Fehlmenge');
  await panel.getByLabel('Frage zu den Einkaufsrichtlinien').fill('Sonderkondition');
  await panel.getByRole('button', { name: 'Richtlinien durchsuchen' }).click();
  await expect(panel.getByText('In deinen verfügbaren Richtlinien wurde kein passender Abschnitt gefunden.')).toBeVisible();
  await expect(panel.getByText('SONDERVERMERK-GAMMA')).toHaveCount(0);
});

test('Direkte Links und Browsernavigation trennen die Arbeitsbereiche', async ({ page }) => {
  await page.goto('/?ansicht=import');
  await login(page, 'planner');
  await expect(page.getByRole('heading', { name: 'Absatzimport', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Demodaten laden' }).click();
  await expect(page.getByText('demo-absatz.json · 84 Tage')).toBeVisible();

  await page.getByRole('link', { name: 'Einkaufswissen' }).click();
  await expect(page.getByRole('link', { name: 'Einkaufswissen' })).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(page.getByText('demo-absatz.json · 84 Tage')).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Einkaufswissen', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Abmelden' }).click();
  await page.goto('/?ansicht=import');
  await login(page, 'approver');
  await expect(page.getByRole('heading', { name: 'Vorgangsliste' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Absatzimport' })).toHaveCount(0);
});

test('Aufgaben im Einkauf zeigen Freigaben und alle ERP-Zustellungen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.route('**/api/cafe-reviews', route => route.fulfill({ json: [] }));
  let deliveryStatus = 'FAILED';
  await page.route('**/api/proposals/worklist?*', route => {
    const params = new URL(route.request().url()).searchParams;
    const items = [
      { id: '00000000-0000-0000-0000-000000000001', sku: 'FREIGABE-1', quantity: 18, status: 'PROPOSED' },
      { id: '00000000-0000-0000-0000-000000000002', sku: 'NULLBEDARF', quantity: 0, status: 'PROPOSED' },
      { id: '00000000-0000-0000-0000-000000000003', sku: 'ZUSTELLUNG-1', quantity: 10, status: deliveryStatus },
      { id: '00000000-0000-0000-0000-000000000004', sku: 'IN-ZUSTELLUNG', quantity: 8, status: 'APPROVED' },
      { id: '00000000-0000-0000-0000-000000000005', sku: 'ABGELEHNT-1', quantity: 6, status: 'REJECTED' },
    ];
    const deliveries = items.filter(item => ['APPROVED', 'SENT', 'FAILED'].includes(item.status));
    const approval = items.filter(item => item.quantity > 0 && item.status === 'PROPOSED');
    const pool = params.get('queue') === 'DELIVERY' ? deliveries : params.get('queue') === 'APPROVAL' ? approval : items;
    const search = (params.get('q') ?? '').toLowerCase();
    const filtered = pool.filter(item => item.sku.toLowerCase().includes(search));
    return route.fulfill({ json: {
      items: filtered, counts: { all: items.length, delivery: deliveries.length, approval: approval.length, receiving: 0 },
      total: filtered.length, page: 1, pages: 1,
    }});
  });
  await page.goto('/');
  await login(page, 'approver');
  const inbox = page.getByRole('region', { name: 'Aufgaben im Einkauf' });
  const approval = inbox.getByRole('button', { name: 'Freigabe nötig 1' });
  await approval.focus();
  await page.keyboard.press('Enter');
  await expect(approval).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: /FREIGABE-1/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /NULLBEDARF/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /IN-ZUSTELLUNG/ })).toHaveCount(0);

  await inbox.getByRole('button', { name: 'Zustellung prüfen 2' }).click();
  await expect(page.getByRole('link', { name: /ZUSTELLUNG-1/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /FREIGABE-1/ })).toHaveCount(0);
  const search = page.getByLabel('Vorgänge suchen');
  await search.fill('falscher Artikel');
  await expect(page.getByText('Keine passenden Vorgänge.')).toBeVisible();
  await search.clear();
  deliveryStatus = 'SENT';
  await page.getByRole('button', { name: 'Aktualisieren' }).click();
  await expect(inbox.getByRole('button', { name: 'Zustellung prüfen 2' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: /ZUSTELLUNG-1/ })).toContainText('Übertragen');
  await expect(page.getByRole('link', { name: /IN-ZUSTELLUNG/ })).toBeVisible();
  await inbox.getByRole('button', { name: 'Alle Vorgänge 5' }).click();
  await expect(page.getByRole('link', { name: /NULLBEDARF/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});

test('Fehlende Quittung führt zum erneuten Zustellversuch für dieselbe Bestellung', async ({ page }) => {
  const id = '00000000-0000-0000-0000-000000000050';
  const order = {
    id, sku: 'BRG-6205', supplier: 'Demo-Lieferant', quantity: 18, onHand: 2, leadDays: 7,
    status: 'FAILED', externalReference: null,
    forecast: { demand: 20, cutoff: '2025-11-23' },
  };
  await page.route('**/api/proposals/' + id, route => route.fulfill({ json: order }));
  await page.route('**/api/proposals/' + id + '/audit', route => route.fulfill({ json: [] }));
  await page.route('**/api/proposals/' + id + '/history', route => route.fulfill({ json: [] }));
  await page.route('**/api/proposals/' + id + '/suppliers', route =>
    route.fulfill({ json: { currency: 'EUR', plannedSupplier: order.supplier, offers: [] } }));
  await page.route('**/api/proposals/' + id + '/retry', route => {
    order.status = 'APPROVED';
    return route.fulfill({ json: order });
  });
  await page.goto('/?vorgang=' + id);
  await login(page, 'approver');
  const delivery = page.getByRole('region', { name: 'ERP-Zustellung' });
  await expect(delivery.getByText('Ein erneuter Zustellversuch verwendet dieselbe Bestell-ID.')).toBeVisible();
  await expect(delivery.getByRole('button', { name: 'ERP-Referenz kopieren' })).toHaveCount(0);
  const retry = page.waitForRequest(request =>
    request.method() === 'POST' && request.url().endsWith('/api/proposals/' + id + '/retry'));
  await delivery.getByRole('button', { name: 'Zustellung wiederholen' }).click();
  await retry;
  await expect(delivery.getByText('Die Bestellung ist freigegeben. Die ERP-Quittung steht aus.')).toBeVisible();
});

test('Wareneingang bucht Teil- und Restlieferung und korrigiert eine Lieferung', async ({ page }) => {
  test.skip(!process.env['WAREHOUSE_PASSWORD'], 'Lagerkonto benötigt explizite Testkonfiguration');
  await page.setViewportSize({ width: 375, height: 800 });
  const batch = JSON.parse(readFileSync('public/demo-absatz.json', 'utf8'));
  batch.sku = 'FLT-084';
  batch.days = batch.days.map((day: { date: string; units: number }) => ({ ...day, units: day.units * 12 }));
  await page.goto('/?ansicht=import');
  await login(page, 'planner');
  await page.getByText('Eigene JSON-Datei hochladen').click();
  const fileInput = page.getByLabel('Absatzdatei');
  await expect(fileInput).toBeEnabled();
  await fileInput.setInputFiles({
    name: 'filterbedarf.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(batch)),
  });
  const creation = page.waitForResponse(response =>
    response.request().method() === 'PUT' && response.url().includes('/api/proposals/'));
  await page.getByRole('button', { name: 'Vorschlag berechnen', exact: true }).click();
  const proposal = await (await creation).json();
  expect(proposal.quantity).toBeGreaterThan(10);
  const url = '/?vorgang=' + proposal.id;
  await page.goto(url);
  await login(page, 'approver');
  await page.getByRole('button', { name: 'Bestellung freigeben' }).click();
  await page.getByRole('button', { name: 'Freigabe erteilen' }).click();
  let firstRequest: string | undefined;
  await page.route('**/api/proposals/' + proposal.id + '/receipts/*', async route => {
    if (route.request().method() === 'PUT' && !firstRequest) {
      firstRequest = route.request().url();
      const saved = await route.fetch();
      expect(saved.ok()).toBeTruthy();
      await route.abort();
    } else {
      await route.continue();
    }
  });
  const receipts = page.getByRole('region', { name: 'Wareneingang' });
  await expect(receipts.getByText('Offen', { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(receipts.getByRole('button', { name: 'Wareneingang buchen' })).toHaveCount(0);
  await page.getByRole('button', { name: 'KI-Assistent' }).click();
  await page.getByRole('button', { name: 'Was ist noch offen?' }).click();
  const questions = page.getByRole('region', { name: 'Fragen zu diesem Vorgang' });
  await expect(questions.getByRole('status').getByText('Offen: ' + proposal.quantity + ' Stück.', { exact: false })).toBeVisible();
  await questions.getByRole('link', { name: 'Zum Wareneingang' }).click();
  await expect(page.getByRole('heading', { name: 'Wareneingang', exact: true })).toBeFocused();

  await page.goto('/');
  await login(page, 'warehouse');
  await expect(page.getByRole('heading', { name: 'Lager & Bestände', level: 1 })).toBeVisible();
  const stockSearch = page.getByLabel('Artikel suchen');
  await stockSearch.fill('Hydraulikfilter');
  await page.getByRole('checkbox', { name: 'Nur Artikel mit offenen Lieferungen' }).check();
  await page.getByRole('link', { name: /Hydraulikfilter 84 mm/ }).click();
  await expect(page.getByRole('region', { name: 'Hydraulikfilter 84 mm' }).locator('dd')).toHaveText([
    proposal.onHand + ' Stück', '0 Stück', proposal.quantity + ' Stück',
  ]);
  await expect(page.getByRole('region', { name: 'Offene Zugänge' }).getByRole('link', { name: 'Lieferung erfassen' })).toBeVisible();
  await page.getByRole('link', { name: 'Vorgänge', exact: true }).click();
  await page.getByRole('button', { name: /^Wareneingänge offen/ }).click();
  const search = page.getByLabel('Vorgänge suchen');
  await search.fill('ERP-' + proposal.id);
  const target = page.getByRole('link', { name: /FLT-084.*Lieferung erfassen/ });
  await expect(target).toContainText(proposal.quantity + ' Stk. offen');
  await page.getByText('Gespeicherte Filter', { exact: true }).click();
  await page.getByLabel('Name des aktuellen Filters').fill('Meine Filterlieferung');
  await page.getByRole('button', { name: 'Filter speichern' }).click();
  await target.click();
  await expect(page.getByRole('heading', { name: 'Wareneingang', exact: true })).toBeFocused();
  const quantity = receipts.getByLabel('Gelieferte Stückzahl');
  await quantity.fill(String(proposal.quantity + 1));
  await expect(receipts.getByRole('button', { name: 'Wareneingang buchen' })).toBeDisabled();
  await quantity.fill('10');
  await expect(receipts.getByRole('button', { name: 'Wareneingang buchen' })).toBeDisabled();
  await receipts.getByLabel('Lieferscheinnummer').fill('LS-FILTER-01');
  await receipts.getByRole('button', { name: 'Wareneingang buchen' }).click();
  await expect(receipts.getByRole('alert')).toContainText('konnte nicht bestätigt werden');

  await page.reload();
  await login(page, 'warehouse');
  await expect(quantity).toHaveValue('10');
  await expect(receipts.getByLabel('Lieferscheinnummer')).toHaveValue('LS-FILTER-01');
  const replay = page.waitForRequest(request => request.method() === 'PUT' && request.url() === firstRequest);
  await receipts.getByRole('button', { name: 'Buchung erneut senden' }).click();
  await replay;
  await expect(receipts.getByText('10 Stück im Lagerbestand gebucht.')).toBeVisible();
  const definitions = receipts.locator('dd');
  await expect(definitions).toHaveText([
    proposal.quantity + ' Stück', '10 Stück', (proposal.quantity - 10) + ' Stück', (proposal.onHand + 10) + ' Stück',
  ]);
  await page.getByRole('link', { name: 'Lagerartikel FLT-084' }).click();
  await expect(page.getByRole('region', { name: 'Hydraulikfilter 84 mm' }).locator('dd')).toHaveText([
    (proposal.onHand + 10) + ' Stück', '0 Stück', (proposal.quantity - 10) + ' Stück',
  ]);
  const history = page.getByRole('region', { name: 'Bestandsverlauf' });
  await expect(history.getByText('+10 Stück', { exact: true })).toHaveCount(1);
  await expect(history.getByText(/warehouse/)).toBeVisible();
  await expect(history.getByRole('link', { name: /Bestellung/ })).toHaveCount(1);
  await page.getByRole('region', { name: 'Offene Zugänge' }).getByRole('link', { name: 'Lieferung erfassen' }).click();
  await expect(page.getByRole('heading', { name: 'Wareneingang', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Bestellung freigeben' })).toHaveCount(0);
  await receipts.getByRole('button', { name: 'Restmenge übernehmen' }).click();
  await receipts.getByLabel('Lieferscheinnummer').fill('LS-FILTER-02');
  await receipts.getByRole('button', { name: 'Wareneingang buchen' }).click();
  await expect(receipts.getByText('Die Bestellung ist vollständig eingegangen.')).toBeVisible();
  await expect(definitions).toHaveText([
    proposal.quantity + ' Stück', proposal.quantity + ' Stück', '0 Stück', (proposal.onHand + proposal.quantity) + ' Stück',
  ]);
  await page.getByRole('link', { name: 'Audit', exact: true }).click();
  await expect(page.getByText('Wareneingang gebucht', { exact: true })).toHaveCount(2);
  await page.getByRole('link', { name: 'Lagerartikel FLT-084' }).click();
  await expect(history.getByRole('listitem')).toHaveCount(2);
  await expect(page.getByText('Für diesen Artikel sind keine Lieferungen offen.')).toBeVisible();
  await page.getByRole('link', { name: 'Zurück zu den Artikeln' }).click();
  await stockSearch.fill('FLT-084');
  await page.getByRole('checkbox', { name: 'Nur Artikel mit offenen Lieferungen' }).check();
  await expect(page.getByText('Keine passenden Artikel gefunden.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await page.goto('/?ansicht=vorgaenge');
  await login(page, 'warehouse');
  await page.getByText('Gespeicherte Filter', { exact: true }).click();
  await page.getByRole('button', { name: 'Meine Filterlieferung', exact: true }).click();
  await expect(search).toHaveValue('ERP-' + proposal.id);
  await expect(page.getByText('Keine passenden Vorgänge.')).toBeVisible();

  await page.goto(url);
  await login(page, 'warehouse');
  const booking = receipts.getByRole('listitem').filter({ hasText: 'LS-FILTER-01' });
  await booking.getByRole('button', { name: 'Buchung korrigieren' }).click();
  const reversal = receipts.getByRole('form', { name: 'Gegenbuchung' });
  const correctedQuantity = reversal.getByLabel('Zurückzubuchende Stückzahl');
  await expect(correctedQuantity).toBeFocused();
  await correctedQuantity.fill('11');
  await reversal.getByLabel('Grund der Gegenbuchung').fill('Zwei Stück fehlten bei der Zählung');
  await expect(reversal.getByRole('button', { name: 'Gegenbuchung speichern' })).toBeDisabled();
  await correctedQuantity.fill('2');
  await reversal.getByRole('button', { name: 'Gegenbuchung speichern' }).click();
  await expect(receipts.getByText('2 Stück zurückgebucht.', { exact: false })).toBeVisible();
  await expect(definitions).toHaveText([
    proposal.quantity + ' Stück', (proposal.quantity - 2) + ' Stück', '2 Stück', (proposal.onHand + proposal.quantity - 2) + ' Stück',
  ]);
  await page.getByRole('link', { name: 'Lagerartikel FLT-084' }).click();
  const reversalRow = history.getByRole('listitem').filter({ hasText: 'Zwei Stück fehlten bei der Zählung' });
  await expect(reversalRow).toContainText('−2 Stück');
  await expect(reversalRow).toContainText('LS-FILTER-01');
  const originalRow = history.getByRole('listitem').filter({ hasText: '+10 Stück' });
  const bookingId = await originalRow.locator('code').getAttribute('title');
  expect(bookingId).toBeTruthy();
  await expect(reversalRow.locator('code')).toHaveAttribute('title', bookingId!);
  await expect(page.getByRole('region', { name: 'Offene Zugänge' }).getByText('2 Stück offen')).toBeVisible();

});

test('Beschaffungsprüfung zeigt beide Fachbereiche und ihre ERP-Daten', async ({ page }) => {
  test.setTimeout(155_000);
  await page.goto('/');
  await page.getByRole('button', { name: 'Demo starten' }).click();
  await login(page, 'planner');
  await page.getByRole('button', { name: 'Industrie-Datensatz laden' }).click();
  await page.getByRole('button', { name: 'Industrie-Vorschlag berechnen' }).click();
  await page.getByRole('button', { name: 'KI-Assistent', exact: true }).click({ timeout: 30000 });
  const questions = page.getByRole('region', { name: 'Fragen zu diesem Vorgang' });
  await questions.getByRole('button', { name: 'Bedarf und Angebote prüfen' }).click({ timeout: 30000 });
  await expect(questions.getByRole('heading', { name: 'Bedarf und Bestand' })).toBeVisible({ timeout: 51000 });
  await expect(questions.getByRole('heading', { name: 'Lieferanten und Kosten' })).toBeVisible();
  await expect(questions).toContainText('Bestellvorschlag: 303 Stück');
  if (process.env['SC_REQUIRE_MODEL']) {
    await expect(questions).toContainText('KI-Einschätzung aus beiden Fachbereichen');
  }
  await questions.getByLabel('Deine Frage').fill('Was bedeutet das für den Bestand?');
  const next = page.waitForRequest(r => r.url().endsWith('/assistant') && r.method() === 'POST');
  await questions.getByRole('button', { name: 'Nachfragen' }).click();
  const body = (await next).postDataJSON();
  expect(body.history).toHaveLength(1);
  expect(body.history[0].question).toContain('Lieferantenangebote');
  expect(body.review).toBe(true);
  await expect(questions.getByText('Gesprächsverlauf (2)')).toBeVisible({ timeout: 51000 });
  await questions.getByRole('button', { name: 'Neues Gespräch' }).click();
  await expect(questions.getByText(/Gesprächsverlauf/)).toHaveCount(0);
  await expect(questions.getByLabel('Deine Frage')).toHaveValue('');
});


test('Demo-Rollen füllen die öffentlichen Beispieldaten aus', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', {name: 'Demo starten'}).click();
  await page.getByText('Standard-Demo-Zugangsdaten').click();
  for (const [role, user] of Object.entries({Disposition: 'planner', Einkauf: 'approver', Lager: 'warehouse', Revision: 'auditor'})) {
    await page.locator('.demo-credentials').getByRole('button', {name: role, exact: true}).click();
    await expect(page.getByLabel('Benutzername')).toHaveValue(user);
    await expect(page.getByLabel('Passwort')).toHaveValue('local-' + user + '-demo');
  }
});

test('Lieferantenverzeichnis speichert Kontakte und Konditionen', async ({page}) => {
  await page.goto('/?ansicht=vorgaenge');
  await login(page, 'approver');
  await page.getByRole('link', {name:'Lieferanten',exact:true}).click();
  const directory = page.locator('sc-directory');
  const name = 'Testfirma ' + Date.now();
  await directory.getByText('Lieferant anlegen').click();
  await directory.getByLabel('Firmenname').fill(name);
  await directory.getByLabel('E-Mail').fill('demo@example.org');
  await directory.getByText('Artikel hinzufügen').click();
  await directory.getByRole('combobox').selectOption('FLT-084');
  await directory.getByLabel('Stückpreis netto').fill('12.25');
  await directory.getByText('Lieferant speichern').click();
  const vendor = directory.locator('article').filter({hasText:name});
  await expect(vendor).toContainText('12,25');
  await vendor.getByText('Bearbeiten').click();
  await directory.getByLabel('Firmenname').fill(name + ' GmbH');
  await directory.getByLabel('Stückpreis netto').fill('13.50');
  await directory.getByText('Lieferant speichern').click();
  await expect(vendor).toContainText('GmbH');
  await directory.getByText('Liste neu laden').click();
  await expect(vendor).toContainText('13,50');
});

test('Anmeldung wartet auf das ERP und wiederholt nur temporäre Fehler', async ({page}) => {
  let attempts = 0;
  await page.route('**/api/session', async route => {
    attempts++;
    if (attempts === 1) return route.fulfill({status: 502});
    if (attempts === 2) return route.fulfill({status: 401});
    return route.continue();
  });
  await page.goto('/');
  await page.getByLabel('Passwort').fill('invalid');
  await page.getByRole('button', {name:'Anmelden'}).click();
  await expect(page.getByRole('alert')).toContainText('Passwort wurde nicht akzeptiert');
  expect(attempts).toBe(2);
  attempts = 0;
  await page.unroute('**/api/session');
  await page.route('**/api/session', route => ++attempts === 1 ? route.fulfill({status:503}) : route.continue());
  await login(page,'approver');
  expect(attempts).toBe(2);
});
