import { expect, test, type Page } from '@playwright/test';

async function login(page: Page, user: 'planner' | 'approver') {
  await page.getByLabel('Benutzername').fill(user);
  await page.getByLabel('Passwort').fill(
    process.env[user === 'planner' ? 'PLANNER_PASSWORD' : 'APPROVER_PASSWORD'] ?? `local-${user}-demo`,
  );
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('heading', { name: 'Letzte Vorgänge' })).toBeVisible();
}

test('Disposition plant, Einkauf gibt frei und sieht die ERP-Referenz', async ({ browser }) => {
  const planner = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const approver = await browser.newPage({ viewport: { width: 375, height: 780 } });
  try {
    await planner.goto('/');
    await login(planner, 'planner');
    await planner.getByRole('button', { name: 'Demodaten laden' }).click();

    const creation = planner.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().includes('/api/proposals/'));
    await planner.getByRole('button', { name: 'Vorschlag berechnen' }).click();
    const response = await creation;
    expect(response.ok()).toBeTruthy();
    const proposal = await response.json();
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
    await expect(planner.locator('.metrics').getByText('303 Stk.', { exact: true })).toBeVisible();
    await expect(planner.getByRole('button', { name: 'Bestellung freigeben' })).toHaveCount(0);

    await approver.goto('/');
    await login(approver, 'approver');
    await expect(approver.getByRole('button', { name: 'Vorschlag berechnen' })).toHaveCount(0);
    await approver.getByRole('button', { name: new RegExp(proposal.id.slice(0, 8)) }).click();
    await approver.getByRole('button', { name: 'Bestellung freigeben' }).click();
    const reference = approver.getByTestId('reference');
    await expect.poll(async () => {
      await approver.getByRole('button', { name: 'Aktualisieren' }).click();
      return reference.textContent();
    }, { timeout: 20_000 }).toBe('ERP-' + proposal.id);
    await expect(approver.getByText('Vom Einkauf freigegeben', { exact: true })).toBeVisible();
    await expect(approver.getByText('ERP-Quittung gespeichert', { exact: true })).toBeVisible();
    expect(await approver.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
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
  await page.route('**/api/proposals', route => route.fulfill({ json: [] }));
  await page.goto('/');
  await page.getByLabel('Benutzername').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Passwort')).toBeFocused();
  await page.getByLabel('Passwort').fill('definitely-invalid');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByRole('alert')).toContainText('Passwort wurde nicht akzeptiert');
  await login(page, 'planner');

  await page.getByText('Eigene JSON-Datei hochladen').click();
  await page.getByLabel('Absatzdatei').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{'),
  });
  await expect(page.getByRole('alert')).toContainText('kein gültiges JSON');
  await expect(page.getByRole('button', { name: 'Vorschlag berechnen' })).toBeDisabled();
  await page.getByRole('button', { name: 'Übungsdatei laden' }).click();
  await expect(page.getByText('absatz-challenge-112-tage.json · 112 Tage')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Vorschlag berechnen' })).toBeEnabled();
});

test('Beschaffungsbeispiel erklärt Bestand, Reservierungen und offene Zugänge', async ({ page }) => {
  await page.goto('/');
  await login(page, 'planner');
  await page.getByRole('button', { name: 'Beschaffungsbeispiel laden' }).click();
  await expect(page.getByText('beschaffung-demo.json · 84 Tage')).toBeVisible();
  const creation = page.waitForResponse(response =>
    response.request().method() === 'PUT' && response.url().includes('/api/proposals/'));
  await page.getByRole('button', { name: 'Vorschlag berechnen' }).click();
  const response = await creation;
  expect(response.ok()).toBeTruthy();
  const proposal = await response.json();
  const calculation = page.getByLabel('Bestellrechnung');
  await expect(calculation).toContainText('Sicherheitsbestand');
  await expect(calculation).toContainText('Reservierungen');
  await expect(calculation).toContainText('Offene Zugänge bis 2025-11-30');
  await expect(calculation).toContainText(proposal.quantity + ' Stück');
  expect(proposal.quantity).toBeGreaterThan(0);
  const comparison = page.getByRole('region', { name: 'Lieferantenvergleich' });
  await expect(comparison.getByText('Elbe Pumpenservice')).toBeVisible();
  await expect(comparison.getByText('Nach dem Lieferhorizont')).toBeVisible();
  await expect(comparison.getByText('Der Vorschlag bleibt bei Rhein Pumpentechnik.', { exact: false })).toBeVisible();
  await page.getByRole('region', { name: 'PMP-450' }).getByRole('button', { name: 'KI-Assistent' }).click();
  const explanation = page.getByRole('region', { name: 'Erklärung zum Vorschlag' });
  await expect(explanation.getByRole('link', { name: 'Zur Bestellrechnung' })).toBeVisible({ timeout: 45000 });
  await expect(explanation.getByRole('link', { name: 'Zum Lieferantenvergleich' })).toBeVisible();
});

test('Einkauf lehnt einen Vorschlag ab und Revision sieht den Grund', async ({ browser }) => {
  const planner = await browser.newPage();
  const approver = await browser.newPage();
  const auditor = await browser.newPage();
  try {
    await planner.goto('/');
    await login(planner, 'planner');
    await planner.getByRole('button', { name: 'Demodaten laden' }).click();
    const creation = planner.waitForResponse(response =>
      response.request().method() === 'PUT' && response.url().includes('/api/proposals/'));
    await planner.getByRole('button', { name: 'Vorschlag berechnen' }).click();
    const { id } = await (await creation).json();
    const item = new RegExp(id.slice(0, 8));

    await approver.goto('/');
    await login(approver, 'approver');
    await approver.getByRole('button', { name: item }).click();
    await approver.getByText('Vorschlag ablehnen', { exact: true }).click();
    await approver.getByLabel('Begründung').fill('Menge muss vor Bestellung bestätigt werden');
    await approver.getByRole('button', { name: 'Ablehnung speichern' }).click();
    await expect(approver.getByText('Vom Einkauf abgelehnt')).toBeVisible();

    await auditor.goto('/');
    await auditor.getByLabel('Benutzername').fill('auditor');
    await auditor.getByLabel('Passwort').fill(process.env['AUDITOR_PASSWORD'] ?? 'local-auditor-demo');
    await auditor.getByRole('button', { name: 'Anmelden' }).click();
    await auditor.getByLabel('Artikel oder Vorgangs-ID suchen').fill(id.slice(0, 8));
    await auditor.getByLabel('Status', { exact: true }).selectOption('REJECTED');
    await auditor.getByRole('button', { name: item }).click();
    await expect(auditor.getByText('Menge muss vor Bestellung bestätigt werden')).toBeVisible();
    await expect(auditor.getByRole('button', { name: 'KI-Assistent' })).toHaveCount(0);
    await expect(auditor.getByRole('button', { name: 'Bestellung freigeben' })).toHaveCount(0);
  } finally {
    await Promise.all([planner.close(), approver.close(), auditor.close()]);
  }
});
