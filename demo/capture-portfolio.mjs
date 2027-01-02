/**
 * Records the actual running demo with synthetic fixtures.
 * Run against a fresh local Docker Compose stack (see docs/demo-guide.md).
 * No mocked API routes, cloud keys, external procurement, or audio.
 */
import { createRequire } from 'node:module';
import { readFile, mkdir, mkdtemp, copyFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'web/package.json'));
const { chromium, expect } = require('@playwright/test');
const baseURL = new URL(process.env.WEB_URL ?? 'http://127.0.0.1:4200');
if (!process.argv.includes('--local-demo') || !['127.0.0.1', 'localhost', '[::1]'].includes(baseURL.hostname)) {
  throw new Error('Use --local-demo only against a fresh, isolated, local synthetic-data stack.');
}
if (process.env.ERP_NVIDIA_FREE_KEY) throw new Error('Disable cloud credentials for this capture.');
const env = await readFile(join(root, '.env.example'), 'utf8');
const password = role => {
  const key = role.toUpperCase() + '_PASSWORD';
  const fallback = env.split(/\r?\n/).find(line => line.startsWith(key + '='))?.slice(key.length + 1);
  const value = process.env[key] ?? fallback;
  if (!value) throw new Error('Missing local test password for ' + role);
  return value;
};
const temp = await mkdtemp(join(tmpdir(), 'supplychain-portfolio-'));
const output = resolve(process.env.CAPTURE_OUTPUT ?? join(root, 'docs/assets/current-demo'));
const viewport = { width: 1440, height: 900 };
let browser, context, videoPath;
const evidence = [];
const snapshots = [];
const check = expect.configure({ timeout: 30_000 });

try {
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  context = await browser.newContext({ baseURL: baseURL.origin, viewport, recordVideo: { dir: temp, size: viewport } });
  const page = await context.newPage();
  const video = page.video();
  async function login(role) {
    await page.getByLabel('Benutzername').fill(role);
    await page.getByLabel('Passwort').fill(password(role));
    const pending = page.waitForResponse(r => r.url().endsWith('/api/session'));
    await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    const response = await pending;
    check(response.ok()).toBeTruthy();
    const session = await response.json();
    // Never approve against a configured ERPNext endpoint in this capture.
    if (session.erpNext || session.nemotronAvailable) {
      throw new Error('Use the default local partner sandbox without ERPNext or NVIDIA.');
    }
    await check(page.getByRole('navigation', { name: 'Arbeitsbereiche' })).toBeVisible();
  }
  async function snap(name, description, { fullPage = false } = {}) {
    await page.waitForTimeout(500); // allow CSS and charts to settle
    const path = join(temp, name);
    await page.screenshot({ path, fullPage, animations: 'disabled' });
    snapshots.push(name);
    evidence.push({ file: name, description });
    await page.waitForTimeout(1200); // short, readable pause in recording
  }

  await page.goto('/');
  await page.getByRole('button', { name: 'Demo starten', exact: true }).click();
  await login('planner');
  const pos = page.locator('sc-pos-preview');
  await pos.getByRole('button', { name: 'Café-Beispiel', exact: true }).click();
  await check(pos.locator('b')).toHaveText(['103','100','1','2']);
  await snap('00-pos-validation.png', 'Synthetic point-of-sale data validation, duplicates and rejected rows.', { fullPage: true });
  await pos.getByRole('button', { name: 'Zutatenbedarf berechnen' }).click();
  await check(pos.locator('.order strong')).toHaveText(['158 g','1200 ml','5 Stk.']);
  await snap('00-ingredient-planning.png', 'Café ingredient quantities calculated from synthetic sales and recipe data.', { fullPage: true });
  const loadIndustry = page.getByRole('button', { name: 'Industrie-Datensatz laden' });
  await loadIndustry.click();
  await page.getByRole('button', { name: 'Industrie-Vorschlag berechnen' }).scrollIntoViewIfNeeded();
  await snap('01-sales-import.png', 'Bundled synthetic industry sales data, imported as the planning user.');
  const created = page.waitForResponse(r => r.request().method() === 'PUT' && r.url().includes('/api/proposals/'));
  await page.getByRole('button', { name: 'Industrie-Vorschlag berechnen' }).click();
  const response = await created;
  check(response.ok()).toBeTruthy();
  const proposal = await response.json();
  await check(page.getByRole('heading', { name: 'Bestellvorschlag', exact: true })).toBeVisible();
  check(proposal.quantity > 0).toBeTruthy();
  await snap('02-purchase-proposal.png', 'Actual backend-calculated purchase quantity and approval basis.', { fullPage: true });

  await page.getByRole('link', { name: 'Prognose', exact: true }).click();
  await check(page.getByRole('heading', { name: 'Prognosequalität' })).toBeVisible();
  await check(page.getByText(/^WAPE [0-9]/)).toHaveCount(2);
  await snap('03-forecast.png', 'Forecast model comparison, holdout error and order calculation.', { fullPage: true });

  await page.getByRole('link', { name: 'Übersicht', exact: true }).click();
  await check(page.getByRole('button', { name: 'Bestellung freigeben' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Zum Einkauf wechseln' }).click();
  await login('approver');
  const release = page.getByRole('button', { name: 'Bestellung freigeben' });
  await release.click();
  const dialog = page.getByRole('dialog', { name: 'Freigabe bestätigen' });
  await check(dialog).toContainText(proposal.supplier);
  await snap('04-human-approval.png', 'Separate human approval gate under the purchasing role.');
  await dialog.getByRole('button', { name: 'Freigabe erteilen' }).click();
  await check(page.getByTestId('reference')).toHaveText('ERP-' + proposal.id, { timeout: 45_000 });
  await snap('05-sandbox-receipt.png', 'Confirmed receipt from the local partner simulator, not production ERPNext.');
  await page.getByRole('link', { name: 'Zum Audit-Verlauf' }).click();
  await check(page.getByText('ERP-Quittung gespeichert', { exact: true })).toBeVisible();
  await snap('06-audit.png', 'Audit trail records approval and receipt.');

  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await check(page.locator('sc-dashboard .bar')).toHaveCount(6);
  await snap('07-dashboard.png', 'Live synthetic purchasing and inventory dashboard.', { fullPage: true });
  await page.getByRole('button', { name: /KI-Chat/ }).click();
  const chat = page.getByRole('region', { name: 'KI-Chat' });
  const question = 'Was ist im Lager knapp?';
  await chat.getByRole('textbox').fill(question);
  const asked = page.waitForResponse(r => r.url().includes('/api/guide?') && r.request().method() === 'POST');
  await chat.getByRole('button', { name: 'Senden' }).click();
  const answer = await asked;
  check(answer.ok()).toBeTruthy();
  check(answer.url()).toContain('cloud=false');
  const result = await answer.json();
  await check(chat.getByRole('log')).toContainText(question);
  await check(chat.getByRole('log')).toContainText(result.mode);
  await snap('08-ai-assistant.png', 'Contextual assistant; answer mode is displayed by the application.');
  await chat.getByRole('button', { name: 'Schließen' }).click();

  await page.getByRole('link', { name: 'Lager & Bestände' }).click();
  await check(page.getByRole('heading', { name: 'Artikelübersicht' })).toBeVisible();
  await check(page.locator('.stock-list')).toBeVisible();
  await snap('09-inventory.png', 'Real synthetic warehouse stock records.');

  await page.getByRole('link', { name: 'Einkaufswissen' }).click();
  await page.getByRole('button', { name: 'Beispielfrage zum Lieferhorizont' }).click();
  await check(page.locator('.policy-answer')).toBeVisible();
  await snap('10-policy-sources.png', 'Role-filtered policy search, displaying the selected source and version.');

  await page.getByRole('link', { name: 'Lieferanten', exact: true }).first().click();
  await check(page.getByText('Lieferant anlegen')).toBeVisible();
  await snap('11-suppliers.png', 'Supplier management in the purchasing workspace.');

  await context.close();
  context = undefined;
  videoPath = await video.path();
  // Publish only after every view and the recording have completed.
  const hash = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  await mkdir(output, { recursive: true });
  for (const name of snapshots) await copyFile(join(temp, name), join(output, name));
  await copyFile(videoPath, join(output, 'portfolio-walkthrough.webm'));
  await writeFile(join(output, 'capture.json'), JSON.stringify({
    sourceCommit: hash, capturedAt: new Date().toISOString(),
    syntheticData: true, transport: 'local partner simulator',
    assistantMode: result.mode, screenshots: evidence,
    video: 'portfolio-walkthrough.webm'
  }, null, 2) + '\n');
  console.log('Captured ' + snapshots.length + ' authentic screenshots and a silent video in ' + output);
} finally {
  if (context) await context.close();
  if (browser) await browser.close();
  await rm(temp, { recursive: true, force: true });
}
