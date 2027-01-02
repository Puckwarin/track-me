import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const DIST_INDEX = path.join(ROOT_DIR, 'dist', 'index.html');

async function launchBrowser() {
  const executablePath = chromium.executablePath();
  if (!executablePath || !fs.existsSync(executablePath)) {
    throw new Error(
      `Playwright Chromium binary is not installed (expected at: ${executablePath || 'unknown path'}). `
      + 'Run "npx playwright install chromium" (or "npx playwright install --with-deps chromium" on Linux CI) before running "npm run test:e2e".'
    );
  }
  try {
    return await chromium.launch({ headless: true });
  } catch (err) {
    const detail = err?.message || String(err);
    throw new Error(
      `Failed to launch Playwright Chromium (${executablePath}): ${detail}. `
      + 'Run "npx playwright install chromium" (or "npx playwright install --with-deps chromium" on Linux CI) to install the browser and required OS dependencies.'
    );
  }
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
  });
}

async function waitForServer(url, proc, getStderr, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      const stderr = getStderr().trim();
      throw new Error(`Preview server exited early with code ${proc.exitCode}${stderr ? `: ${stderr}` : ''}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Retry until ready.
    }
    await new Promise(r => setTimeout(r, 120));
  }
  const stderr = getStderr().trim();
  throw new Error(`Preview server did not become ready at ${url}${stderr ? ` (${stderr})` : ''}`);
}

async function startPreviewServer() {
  assert.ok(fs.existsSync(DIST_INDEX), 'dist/index.html missing — run "npm run build" before E2E tests.');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const proc = spawn(
    process.execPath,
    [path.join(ROOT_DIR, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: ROOT_DIR, detached: true, stdio: ['ignore', 'ignore', 'pipe'] }
  );
  let stderr = '';
  proc.stderr?.on('data', chunk => {
    if (stderr.length < 4096) stderr += chunk.toString();
  });
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    try {
      proc.stderr?.destroy();
    } catch {}
    try {
      process.kill(-proc.pid, 'SIGKILL');
    } catch {
      try { proc.kill('SIGKILL'); } catch {}
    }
  };
  try {
    await waitForServer(baseUrl, proc, () => stderr);
  } catch (err) {
    stop();
    throw err;
  }
  return { baseUrl, stop };
}

function attachDiagnostics(page, baseUrl) {
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });
  page.on('pageerror', err => {
    pageErrors.push(err?.message || String(err));
  });
  page.on('response', res => {
    if (res.url().startsWith(baseUrl) && res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  return {
    assertClean(contextLabel = 'page') {
      assert.deepEqual(pageErrors, [], `Uncaught pageerrors in ${contextLabel}`);
      assert.deepEqual(consoleErrors, [], `Console errors in ${contextLabel}`);
      assert.deepEqual(failedRequests, [], `Failed local responses in ${contextLabel}`);
    }
  };
}

async function enterPreview(page, baseUrl) {
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.locator('#btn-preview').click();
  await page.locator('#app-shell').waitFor({ state: 'visible' });
  await page.locator('#preview-banner').waitFor({ state: 'visible' });
  await page.waitForTimeout(200);
}

async function openAppPage(page, tabName) {
  if (tabName === 'settings') {
    await page.locator('#btn-settings').click();
  } else if (tabName === 'notifications') {
    await page.locator('#btn-bell').click();
  } else if (tabName === 'report') {
    await openAppPage(page, 'overview');
    await page.locator('#db-view-report').click();
  } else {
    const desktopBtn = page.locator(`#desktop-nav [data-tab="${tabName}"]`);
    if (await desktopBtn.isVisible()) {
      await desktopBtn.click();
    } else {
      await page.evaluate(name => {
        window.dispatchEvent(new CustomEvent('trackme:goto', { detail: { tab: name } }));
      }, tabName);
    }
  }
  await page.locator(`#tab-${tabName}`).waitFor({ state: 'visible' });
  await page.waitForTimeout(220);
}

const ALL_PAGES = [
  'home', 'overview', 'food', 'workout', 'period', 'symptoms',
  'body', 'expense', 'care', 'remind', 'inventory', 'report',
  'notifications', 'settings'
];

test('Track Me — Functional V1 Browser E2E, Responsive QA & Accessibility Suite', async t => {
  const server = await startPreviewServer();
  let browser;
  try {
    browser = await launchBrowser();

    await t.test('1. Startup login screen & entering Preview Mode cleanly on Desktop', async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const page = await context.newPage();
        const diag = attachDiagnostics(page, server.baseUrl);

        await page.goto(server.baseUrl, { waitUntil: 'networkidle' });
        assert.equal(await page.locator('html').getAttribute('lang'), 'th');
        assert.equal(await page.locator('#login-screen').isVisible(), true);
        assert.equal(await page.locator('#app-shell').isVisible(), false);
        assert.match(await page.locator('#login-screen .tm-app-version').textContent(), /^v\d+\.\d+\.\d+/);

        await page.locator('#btn-preview').click();
        await page.locator('#app-shell').waitFor({ state: 'visible' });
        await page.waitForTimeout(250);

        assert.equal(await page.locator('#login-screen').isVisible(), false);
        assert.equal(await page.locator('#preview-banner').isVisible(), true);
        assert.equal(await page.locator('#tab-home').isVisible(), true);
        assert.ok((await page.locator('#home-shortcuts .nav-shortcut').count()) >= 1, 'Pinned Home shortcuts rendered');
        assert.ok((await page.locator('#health-snapshot svg').count()) >= 1, 'Health Snapshot SVG rendered');

        diag.assertClean('startup-preview-desktop');
      } finally {
        await context.close();
      }
    });

    await t.test('2. Multi-page navigation & Responsive Layout QA (Desktop 1280x800 + Mobile 390x844)', async () => {
      for (const vp of [
        { label: 'desktop', width: 1280, height: 800 },
        { label: 'mobile', width: 390, height: 844 }
      ]) {
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        try {
          const page = await context.newPage();
          const diag = attachDiagnostics(page, server.baseUrl);
          await enterPreview(page, server.baseUrl);

          for (const tabName of ALL_PAGES) {
            await openAppPage(page, tabName);
            const layout = await page.evaluate(expectedTab => {
              const visibleMains = [...document.querySelectorAll('main:not(.hidden)')].map(el => el.id);
              const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
              const offscreenInteractive = [...document.querySelectorAll('main:not(.hidden) button, main:not(.hidden) a, #subnav:not(.hidden) button')]
                .filter(el => {
                  const st = getComputedStyle(el);
                  if (st.display === 'none' || st.visibility === 'hidden') return false;
                  const r = el.getBoundingClientRect();
                  if (r.width === 0 || r.height === 0) return false;
                  // Ignore horizontally scrollable chip strips inside their own overflow container
                  if (el.closest('.subnav-row, .subnav-tiles, .tm-week-strip, .tm-fav-strip, .tm-seg, [role="tablist"], .overflow-x-auto')) return false;
                  return r.left < -1 || r.right > window.innerWidth + 1;
                })
                .map(el => el.textContent?.trim()?.slice(0, 30) || el.id);
              return {
                pageAttr: document.documentElement.dataset.page,
                visibleMains,
                overflowPx,
                offscreenInteractive,
                contentTextLen: (document.getElementById(`tab-${expectedTab}`)?.textContent || '').trim().length
              };
            }, tabName);

            assert.equal(layout.pageAttr, tabName, `${vp.label} dataset.page should match ${tabName}`);
            assert.deepEqual(layout.visibleMains, [`tab-${tabName}`], `${vp.label} single visible <main> on ${tabName}`);
            assert.equal(layout.overflowPx, 0, `${vp.label} page overflow on ${tabName} (${layout.overflowPx}px)`);
            assert.deepEqual(layout.offscreenInteractive, [], `${vp.label} offscreen controls on ${tabName}`);
            assert.ok(layout.contentTextLen > 20, `${vp.label} rendered content on ${tabName}`);
          }

          if (vp.label === 'mobile') {
            // Verify Mobile Bottom Nav & Quick Sheet dialog open / focus / Escape restore
            await page.locator('#btn-quick-add').focus();
            await page.locator('#btn-quick-add').click();
            await page.locator('#quick-sheet.is-open').waitFor({ state: 'visible' });
            const sheetCheck = await page.evaluate(() => {
              const sheet = document.getElementById('quick-sheet');
              const activeInside = sheet?.contains(document.activeElement);
              return {
                role: sheet?.getAttribute('role'),
                modal: sheet?.getAttribute('aria-modal'),
                expanded: document.getElementById('btn-quick-add')?.getAttribute('aria-expanded'),
                activeInside,
                tileCount: sheet?.querySelectorAll('#quick-grid .cat-tile').length || 0
              };
            });
            assert.equal(sheetCheck.role, 'dialog');
            assert.equal(sheetCheck.modal, 'true');
            assert.equal(sheetCheck.expanded, 'true');
            assert.equal(sheetCheck.activeInside, true, 'Quick sheet should trap focus inside sheet on open');
            assert.ok(sheetCheck.tileCount >= 6, 'Quick sheet category tiles should render');

            await page.keyboard.press('Escape');
            await page.waitForTimeout(260);
            assert.equal(await page.locator('#quick-sheet').isVisible(), false);
            assert.equal(
              await page.evaluate(() => document.activeElement?.id),
              'btn-quick-add',
              'Focus should return to quick-add trigger after Escape'
            );
          }

          diag.assertClean(`responsive-${vp.label}`);
        } finally {
          await context.close();
        }
      }
    });

    await t.test('3. Food module interactions, combobox nutrition preview, validation, modal focus restore & library empty state', async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const page = await context.newPage();
        const diag = attachDiagnostics(page, server.baseUrl);
        await enterPreview(page, server.baseUrl);
        await openAppPage(page, 'food');

        // Populated preview state
        const initialCal = await page.locator('#f-total').textContent();
        assert.match(initialCal, /925|kcal/, 'Initial preview food calories should be rendered');

        // Validation error when submitting without picking a valid menu item in Preview Mode triggers preview guard cleanly
        await page.locator('#f-save').click();
        await page.locator('.toast').first().waitFor({ state: 'visible' });
        assert.match(await page.locator('.toast').last().textContent(), /โหมดดูตัวอย่าง/);

        // Food combobox search & live quantity preview calculation
        const nameInput = page.locator('#f-name');
        await nameInput.fill('อกไก่');
        await page.locator('#f-name-listbox').waitFor({ state: 'visible' });
        const firstOption = page.locator('#f-name-listbox [role="option"]').first();
        await firstOption.waitFor({ state: 'visible' });
        await firstOption.click();

        const previewAfterSelect = await page.locator('#f-preview').textContent();
        assert.match(previewAfterSelect, /kcal/);
        await page.locator('#f-qty').fill('2');
        await page.locator('#f-qty').dispatchEvent('input');
        const previewDoubled = await page.locator('#f-preview').textContent();
        assert.notEqual(previewDoubled, previewAfterSelect, 'Changing quantity should recalculate live food nutrition preview');

        // Open Food Library modal from Tools menu, test filtering + empty state + Escape focus restoration
        await page.locator('#f-tools-menu summary').click();
        const libTrigger = page.locator('#f-library');
        await libTrigger.focus();
        await libTrigger.click();
        const modalBox = page.locator('.modal-backdrop .modal-box, .tm-modal-backdrop .tm-modal-box').first();
        await modalBox.waitFor({ state: 'visible' });
        await page.locator('#lib-q').fill('ไม่มีเมนูนี้อยู่จริง_XYZ');
        await page.waitForTimeout(150);
        const modalText = await modalBox.textContent();
        assert.match(modalText, /ไม่พบรายการที่ตรงกับเงื่อนไข|ไม่พบเมนู|0 รายการ/);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        assert.equal(await modalBox.count(), 0, 'Modal should close on Escape');

        // Built-in Bulk Parser modal (0-token local parser)
        await page.locator('#f-tools-menu summary').click();
        await page.locator('#f-bulk-log').click();
        await page.locator('#qb-sample').click();
        await page.waitForTimeout(100);
        assert.equal(await page.locator('#qb-save').isDisabled(), false, 'Sample multi-line food should enable save button');
        await page.keyboard.press('Escape');

        diag.assertClean('food-journeys');
      } finally {
        await context.close();
      }
    });

    await t.test('4. Expense statement local parser, validation & keyboard tablist switching', async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const page = await context.newPage();
        const diag = attachDiagnostics(page, server.baseUrl);
        await enterPreview(page, server.baseUrl);
        await openAppPage(page, 'expense');

        // Validation / Preview guard check on Expense form
        await page.locator('#ex-save').click();
        await page.locator('.toast').last().waitFor({ state: 'visible' });
        assert.match(await page.locator('.toast').last().textContent(), /โหมดดูตัวอย่าง/);

        // Local bank statement parser dry-run
        await page.locator('#ex-statement-box summary').click();
        const now = new Date();
        const stmtDate = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
        await page.locator('#ex-statement-text').fill([
          `${stmtDate} 09:15 โอนเงิน ร้าน Matcha Haus 145.00 4,855.00`,
          `${stmtDate} 12:30 ชำระเงิน GrabFood 320.00 4,535.00`
        ].join('\n'));
        await page.locator('#ex-statement-parse').click();
        await page.locator('#ex-pending-card').waitFor({ state: 'visible' });
        assert.match(await page.locator('#ex-pending-count').textContent(), /2/);
        await page.locator('#ex-pending-import').click();
        assert.match(await page.locator('.toast').last().textContent(), /โหมดดูตัวอย่าง/);

        // Verify ARIA tab/tabpanel contracts & roving tabindex on top-level tabs and panels
        const assertTabContract = async (tabId, panelId, expectedSelected) => {
          const tab = page.locator(`#${tabId}`);
          const panel = page.locator(`#${panelId}`);
          assert.equal(await tab.getAttribute('role'), 'tab', `${tabId} should have role="tab"`);
          assert.equal(await tab.getAttribute('aria-selected'), expectedSelected ? 'true' : 'false', `${tabId} aria-selected`);
          assert.equal(await tab.getAttribute('tabindex'), expectedSelected ? '0' : '-1', `${tabId} roving tabindex`);
          assert.equal(await panel.getAttribute('role'), 'tabpanel', `${panelId} should have role="tabpanel"`);
          assert.equal(await panel.isVisible(), expectedSelected, `${panelId} visibility`);
        };
        const activeId = () => page.evaluate(() => document.activeElement?.id || '');

        // Top-level Expense tablist: ArrowRight, End, ArrowLeft, Home + focus assertions
        await page.locator('#ex-tab-log').focus();
        await assertTabContract('ex-tab-log', 'ex-panel-log', true);
        assert.equal(await page.locator('#ex-tab-log').getAttribute('aria-controls'), 'ex-panel-log');
        assert.equal(await page.locator('#ex-panel-log').getAttribute('aria-labelledby'), 'ex-subtab-log');

        await page.keyboard.press('ArrowRight');
        await assertTabContract('ex-tab-summary', 'ex-panel-summary', true);
        assert.equal(await activeId(), 'ex-tab-summary', 'ArrowRight should move focus to Summary tab');
        assert.equal(await page.locator('#ex-tab-summary').getAttribute('aria-controls'), 'ex-panel-summary');
        assert.equal(await page.locator('#ex-panel-summary').getAttribute('aria-labelledby'), 'ex-subtab-summary');

        await page.keyboard.press('End');
        await assertTabContract('ex-tab-budgets', 'ex-panel-budgets', true);
        assert.equal(await activeId(), 'ex-tab-budgets', 'End should move focus to Budgets & Goals tab');
        assert.equal(await page.locator('#ex-tab-budgets').getAttribute('aria-controls'), 'ex-panel-budgets');
        assert.equal(await page.locator('#ex-panel-budgets').getAttribute('aria-labelledby'), 'ex-tab-budgets');

        await page.keyboard.press('ArrowLeft');
        await assertTabContract('ex-tab-summary', 'ex-panel-summary', true);
        assert.equal(await activeId(), 'ex-tab-summary', 'ArrowLeft should move focus back to Summary tab');

        await page.keyboard.press('Home');
        await assertTabContract('ex-tab-log', 'ex-panel-log', true);
        assert.equal(await activeId(), 'ex-tab-log', 'Home should move focus back to Log tab');

        // Sub-bar #ex-subbar-log: ArrowRight, ArrowLeft, End, Home + focus assertions
        await page.locator('#ex-subtab-log').focus();
        await assertTabContract('ex-subtab-log', 'ex-panel-log', true);
        await page.keyboard.press('ArrowRight');
        await assertTabContract('ex-subtab-history', 'ex-panel-history', true);
        assert.equal(await activeId(), 'ex-subtab-history', 'Subbar log ArrowRight should focus History');
        assert.equal(await page.locator('#ex-tab-log').getAttribute('aria-controls'), 'ex-panel-history');
        assert.equal(await page.locator('#ex-panel-history').getAttribute('aria-labelledby'), 'ex-subtab-history');

        await page.keyboard.press('ArrowLeft');
        await assertTabContract('ex-subtab-log', 'ex-panel-log', true);
        assert.equal(await activeId(), 'ex-subtab-log', 'Subbar log ArrowLeft should focus Log');

        await page.keyboard.press('End');
        await assertTabContract('ex-subtab-history', 'ex-panel-history', true);
        assert.equal(await activeId(), 'ex-subtab-history', 'Subbar log End should focus History');

        await page.keyboard.press('Home');
        await assertTabContract('ex-subtab-log', 'ex-panel-log', true);
        assert.equal(await activeId(), 'ex-subtab-log', 'Subbar log Home should focus Log');

        // Sub-bar #ex-subbar-summary: ArrowRight, ArrowLeft, End, Home + focus assertions
        await page.locator('#ex-tab-summary').click();
        await page.locator('#ex-subtab-summary').focus();
        await assertTabContract('ex-subtab-summary', 'ex-panel-summary', true);
        await page.keyboard.press('ArrowRight');
        await assertTabContract('ex-subtab-reports', 'ex-panel-reports', true);
        assert.equal(await activeId(), 'ex-subtab-reports', 'Subbar summary ArrowRight should focus Reports');
        assert.equal(await page.locator('#ex-tab-summary').getAttribute('aria-controls'), 'ex-panel-reports');
        assert.equal(await page.locator('#ex-panel-reports').getAttribute('aria-labelledby'), 'ex-subtab-reports');

        await page.keyboard.press('ArrowLeft');
        await assertTabContract('ex-subtab-summary', 'ex-panel-summary', true);
        assert.equal(await activeId(), 'ex-subtab-summary', 'Subbar summary ArrowLeft should focus Summary');

        await page.keyboard.press('End');
        await assertTabContract('ex-subtab-reports', 'ex-panel-reports', true);
        assert.equal(await activeId(), 'ex-subtab-reports', 'Subbar summary End should focus Reports');

        await page.keyboard.press('Home');
        await assertTabContract('ex-subtab-summary', 'ex-panel-summary', true);
        assert.equal(await activeId(), 'ex-subtab-summary', 'Subbar summary Home should focus Summary');

        // Manual History filters & empty state
        await page.locator('#ex-tab-log').click();
        await page.locator('#ex-subtab-history').click();
        assert.equal(await page.locator('#ex-panel-history').isVisible(), true);
        await page.locator('#ex-filter-type').selectOption('income');
        await page.locator('#ex-search').fill('คำค้นที่ไม่มีในประวัติ_999');
        await page.waitForTimeout(120);
        assert.match(await page.locator('#ex-list').textContent(), /ไม่พบรายการ|ไม่มีรายการ/);

        // Preserve selected month, Summary period & manual History filters across drill-down & return
        const savedMonth = await page.locator('#ex-month').inputValue();
        await page.locator('#ex-tab-summary').click();
        const prevMonthPeriod = page.locator('[data-fin-period="prev_month"]');
        if (await prevMonthPeriod.count()) {
          await prevMonthPeriod.click();
          assert.equal(await prevMonthPeriod.getAttribute('aria-selected'), 'true');
        }
        const drillBtn = page.locator('[data-fin-drill-cat], [data-fin-view-all]').first();
        if (await drillBtn.count()) {
          await drillBtn.click();
          await page.locator('#ex-drill-banner').waitFor({ state: 'visible' });
          assert.equal(await page.locator('#ex-panel-history').isVisible(), true);
          await page.locator('[data-ex-drill-back="summary"]').click();
          assert.equal(await page.locator('#ex-panel-summary').isVisible(), true);
          assert.equal(await page.locator('#ex-month').inputValue(), savedMonth, 'Selected month preserved after drill-back');
          if (await prevMonthPeriod.count()) {
            assert.equal(await prevMonthPeriod.getAttribute('aria-selected'), 'true', 'Summary period preserved after drill-back');
          }
          // Manual History filters restored after returning to History
          await page.locator('#ex-tab-log').click();
          await page.locator('#ex-subtab-history').click();
          assert.equal(await page.locator('#ex-filter-type').inputValue(), 'income', 'Manual type filter restored');
          assert.equal(await page.locator('#ex-search').inputValue(), 'คำค้นที่ไม่มีในประวัติ_999', 'Manual search filter restored');
        }

        diag.assertClean('expense-journeys');
      } finally {
        await context.close();
      }
    });

    await t.test('5. Health Report generation (with Preview Food data), section toggles & CSV export state', async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const page = await context.newPage();
        const diag = attachDiagnostics(page, server.baseUrl);
        await enterPreview(page, server.baseUrl);
        await openAppPage(page, 'report');

        assert.equal(await page.locator('#r-print').isDisabled(), true, 'Print button disabled before report generation');
        await page.locator('[data-r-preset="30"]').click();
        await page.locator('#report-preview h2').waitFor({ state: 'visible' });

        assert.equal(await page.locator('#r-print').isDisabled(), false, 'Print button enabled after report generation');
        const reportText = await page.locator('#report-preview').textContent();
        assert.match(reportText, /อาหารและสารอาหาร/, 'Health Report includes Food section');
        assert.doesNotMatch(reportText, /อาหารและสารอาหาร\s*ไม่มีข้อมูลในช่วงนี้/, 'Preview food_records should populate Food section');

        // Toggling checkbox removes Food section live
        await page.locator('#r-inc-food').uncheck();
        assert.doesNotMatch(await page.locator('#report-preview').textContent(), /อาหารและสารอาหาร/);
        await page.locator('#r-inc-food').check();
        assert.match(await page.locator('#report-preview').textContent(), /อาหารและสารอาหาร/);

        // Keyboard navigation back to Overview from report header tablist
        const reportTabBtn = page.locator('#tab-report [data-page-go="report"]');
        await reportTabBtn.focus();
        await page.keyboard.press('ArrowLeft');
        await page.locator('#tab-overview').waitFor({ state: 'visible' });

        diag.assertClean('reports-journeys');
      } finally {
        await context.close();
      }
    });

    await t.test('6. Settings, AI Chat 0-token command & persistence across full browser reload', async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const page = await context.newPage();
        const diag = attachDiagnostics(page, server.baseUrl);
        await enterPreview(page, server.baseUrl);
        await openAppPage(page, 'settings');

        // Accordions start collapsed by default (WP8) — expand each section before testing its controls
        const apiKeysToggle = page.locator('[data-st-collapse="api-keys"]');
        assert.equal(await apiKeysToggle.getAttribute('aria-expanded'), 'false', 'API Keys accordion should start collapsed');
        await apiKeysToggle.click();
        assert.equal(await apiKeysToggle.getAttribute('aria-expanded'), 'true', 'API Keys accordion should expand on click');

        // Password masking & Backup UI preview guards
        for (const id of ['#st-key', '#st-groq', '#st-openrouter', '#st-usda', '#st-pin', '#st-pin-confirm']) {
          assert.equal(await page.locator(id).getAttribute('type'), 'password', `${id} must remain masked`);
        }

        const backupToggle = page.locator('[data-st-collapse="backup"]');
        assert.equal(await backupToggle.getAttribute('aria-expanded'), 'false', 'Backup accordion should start collapsed');
        await backupToggle.click();
        assert.equal(await backupToggle.getAttribute('aria-expanded'), 'true', 'Backup accordion should expand on click');
        await page.locator('#bk-export').click();
        assert.match(await page.locator('.toast').last().textContent(), /โหมดดูตัวอย่าง/);

        // Sync log filter tablist keyboard test
        const syncToggle = page.locator('[data-st-collapse="sync-log"]');
        assert.equal(await syncToggle.getAttribute('aria-expanded'), 'false', 'Sync Log accordion should start collapsed');
        await syncToggle.click();
        assert.equal(await syncToggle.getAttribute('aria-expanded'), 'true', 'Sync Log accordion should expand on click');
        const syncFirstTab = page.locator('#st-sync-log-card [role="tablist"] [role="tab"]').first();
        await syncFirstTab.focus();
        await page.keyboard.press('ArrowRight');
        assert.equal(
          await page.locator('#st-sync-log-card [data-sync-filter="success"]').getAttribute('aria-selected'),
          'true'
        );

        // AI Chat drawer: synchronous immediate focus on open + 0-token local command + Escape focus restore + custom role persistence across reload
        const fab = page.locator('#ai-chat-fab');
        await fab.focus();
        await fab.click();
        await page.locator('#ai-chat-drawer').waitFor({ state: 'visible' });

        const immediateChatCheck = await page.evaluate(() => {
          const drawer = document.getElementById('ai-chat-drawer');
          return {
            role: drawer?.getAttribute('role'),
            modal: drawer?.getAttribute('aria-modal'),
            activeId: document.activeElement?.id,
            activeInside: Boolean(drawer && drawer.contains(document.activeElement))
          };
        });
        assert.equal(immediateChatCheck.role, 'dialog');
        assert.equal(immediateChatCheck.modal, 'true');
        assert.equal(immediateChatCheck.activeInside, true, 'AI chat drawer should move focus inside immediately on open');

        await page.locator('#ai-chat-role-toggle').click();
        await page.locator('#ai-chat-prefer-local').check();
        await page.locator('#ai-chat-custom-input').fill('ตอบกระชับเป็นข้อๆ E2E');
        await page.locator('#ai-chat-custom-save').click();

        const replyBodies = page.locator('#ai-chat-messages .ai-msg-row.is-assistant .ai-md-body');
        const previousReplyCount = await replyBodies.count();
        await page.locator('#ai-chat-input').fill('สรุปค่าใช้จ่ายเดือนนี้');
        await page.locator('#ai-chat-send').click();
        const replyTimeoutMs = 15000;
        const replyDeadline = Date.now() + replyTimeoutMs;
        const remainingTimeout = () => Math.max(1, replyDeadline - Date.now());
        try {
          await page.waitForFunction(
            prevCount => document.querySelectorAll('#ai-chat-messages .ai-msg-row.is-assistant .ai-md-body').length > prevCount,
            previousReplyCount,
            { timeout: remainingTimeout() }
          );
          const completedReplyBody = replyBodies.last();
          await completedReplyBody.waitFor({ state: 'visible', timeout: remainingTimeout() });
          await page.waitForFunction(
            prevCount => {
              const bodies = document.querySelectorAll('#ai-chat-messages .ai-msg-row.is-assistant .ai-md-body');
              if (bodies.length <= prevCount) return false;
              const lastBody = bodies[bodies.length - 1];
              const text = (lastBody?.textContent || '').trim();
              return text.length > 0 && !text.includes('กำลังคิดและเตรียมคำตอบ');
            },
            previousReplyCount,
            { timeout: remainingTimeout() }
          );
        } catch (err) {
          const chatState = await page.evaluate(prevCount => {
            const rows = [...document.querySelectorAll('#ai-chat-messages .ai-msg-row.is-assistant')];
            const bodies = [...document.querySelectorAll('#ai-chat-messages .ai-msg-row.is-assistant .ai-md-body')];
            return {
              previousReplyCount: prevCount,
              assistantRowCount: rows.length,
              completedBodyCount: bodies.length,
              lastRowText: (rows.at(-1)?.textContent || '').trim(),
              lastBodyText: (bodies.at(-1)?.textContent || '').trim(),
              sendDisabled: document.getElementById('ai-chat-send')?.disabled ?? null,
              stopVisible: !document.getElementById('ai-chat-stop')?.classList.contains('hidden')
            };
          }, previousReplyCount).catch(() => null);
          throw new Error(
            `Timed out waiting ${replyTimeoutMs}ms for new completed AI chat response (.ai-msg-row.is-assistant .ai-md-body). `
            + `Chat state: ${JSON.stringify(chatState)}. Underlying error: ${err?.message || err}`
          );
        }
        const replyText = ((await replyBodies.last().textContent()) || '').trim();
        assert.match(replyText, /รายรับ|รายจ่าย|บาท/, `0-token local assistant should summarize preview expenses (got: ${JSON.stringify(replyText)})`);

        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
        assert.equal(await page.locator('#ai-chat-drawer').isVisible(), false);
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'ai-chat-fab');

        // Reload page cleanly -> device preferences persist in localStorage while session returns safely to login screen until re-entering preview
        await page.reload({ waitUntil: 'networkidle' });
        await enterPreview(page, server.baseUrl);
        await page.locator('#ai-chat-fab').click();
        await page.locator('#ai-chat-role-toggle').click();
        assert.equal(await page.locator('#ai-chat-custom-input').inputValue(), 'ตอบกระชับเป็นข้อๆ E2E');
        await page.keyboard.press('Escape');

        diag.assertClean('settings-chat-reload');
      } finally {
        await context.close();
      }
    });

    await t.test('7. Offline resilience in Preview Mode', async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const page = await context.newPage();
        const diag = attachDiagnostics(page, server.baseUrl);
        await enterPreview(page, server.baseUrl);

        await context.setOffline(true);
        await openAppPage(page, 'report');
        await page.locator('[data-r-preset="30"]').click();
        await page.locator('#report-preview h2').waitFor({ state: 'visible' });
        assert.match(await page.locator('#report-preview').textContent(), /รายงานสุขภาพ Track Me/);
        await context.setOffline(false);

        diag.assertClean('offline-resilience');
      } finally {
        await context.close();
      }
    });

    await t.test('8. Live DOM Accessibility QA audit across all 14 pages & inline controls', async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        const page = await context.newPage();
        const diag = attachDiagnostics(page, server.baseUrl);
        await enterPreview(page, server.baseUrl);

        for (const tabName of ALL_PAGES) {
          await openAppPage(page, tabName);
          const audit = await page.evaluate(() => {
            const isVisible = el => {
              if (!el || el.closest('.hidden, [hidden], [aria-hidden="true"]')) return false;
              const st = getComputedStyle(el);
              if (st.display === 'none' || st.visibility === 'hidden') return false;
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0;
            };
            const accessibleName = el => {
              const aria = el.getAttribute('aria-label');
              if (aria && aria.trim()) return aria.trim();
              const labelledBy = el.getAttribute('aria-labelledby');
              if (labelledBy) {
                const txt = labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ').trim();
                if (txt) return txt;
              }
              if (el.id) {
                const forLbl = [...document.querySelectorAll('label')].find(l => l.getAttribute('for') === el.id);
                if (forLbl && forLbl.textContent.trim()) return forLbl.textContent.trim();
              }
              const wrapLbl = el.closest('label');
              if (wrapLbl && wrapLbl.textContent.trim()) return wrapLbl.textContent.trim();
              return (el.textContent || el.getAttribute('title') || '').trim();
            };

            const unlabeledFields = [];
            for (const field of document.querySelectorAll('main:not(.hidden) input, main:not(.hidden) select, main:not(.hidden) textarea')) {
              if (!isVisible(field)) continue;
              if (!accessibleName(field)) {
                unlabeledFields.push(`${field.tagName}#${field.id || '(no-id)'}`);
              }
            }

            const unnamedButtons = [];
            for (const btn of document.querySelectorAll('main:not(.hidden) button, main:not(.hidden) a[href]')) {
              if (!isVisible(btn)) continue;
              if (!accessibleName(btn)) {
                unnamedButtons.push(`${btn.tagName}#${btn.id || '(no-id)'}.${btn.className}`);
              }
            }

            const tablists = [...document.querySelectorAll('main:not(.hidden) [role="tablist"]')].filter(isVisible);
            const brokenTablists = tablists
              .filter(tl => !tl.querySelector('[role="tab"]'))
              .map(tl => tl.id || tl.getAttribute('aria-label') || tl.className);

            return { unlabeledFields, unnamedButtons, brokenTablists, tablistCount: tablists.length };
          });

          assert.deepEqual(audit.unlabeledFields, [], `Unlabeled visible form fields on ${tabName}`);
          assert.deepEqual(audit.unnamedButtons, [], `Unnamed visible buttons/links on ${tabName}`);
          assert.deepEqual(audit.brokenTablists, [], `Empty/broken tablists on ${tabName}`);
        }

        // Live ArrowRight check on Symptoms inline tablist
        await openAppPage(page, 'symptoms');
        const sxTab = page.locator('#tab-symptoms [data-sx-tab="symptoms"]');
        await sxTab.focus();
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.locator('#tab-symptoms [data-sx-tab="skin"]').getAttribute('aria-selected'), 'true');
        assert.equal(await page.locator('#sx-panel-skin').isVisible(), true);

        diag.assertClean('accessibility-dom-audit');
      } finally {
        await context.close();
      }
    });
    await t.test('9. Narrow screens keep titles readable and hidden buttons hidden', async () => {
      const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
      try {
        const page = await context.newPage();
        const diag = attachDiagnostics(page, server.baseUrl);
        await enterPreview(page, server.baseUrl);

        for (const tabName of ['home', 'food', 'workout', 'care', 'remind', 'notifications']) {
          await openAppPage(page, tabName);
          const result = await page.evaluate(() => {
            const shown = el => el.getClientRects().length > 0;
            return {
              leaked: [...document.querySelectorAll('.btn.hidden, .pl-week-nav-label.hidden')].filter(shown).map(el => el.id),
              squeezed: [...document.querySelectorAll('main:not(.hidden) .hx-day-title, main:not(.hidden) [data-nt-dismiss], main:not(.hidden) [data-nt-complete]')]
                .filter(shown)
                .map(el => el.matches('.hx-day-title') ? el : el.closest('article')?.querySelector('b')?.parentElement?.parentElement)
                .filter(el => el && el.getBoundingClientRect().width < 120)
                .map(el => el.textContent.trim().slice(0, 30))
            };
          });
          assert.deepEqual(result.leaked, [], `Hidden buttons visible on ${tabName}`);
          assert.deepEqual(result.squeezed, [], `Squeezed titles on ${tabName}`);
        }

        diag.assertClean('narrow-layout');
      } finally {
        await context.close();
      }
    });
  } finally {
    await browser?.close().catch(() => {});
    server.stop();
  }
});
