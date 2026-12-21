/**
 * Records a continuous walkthrough of the running app as a video: docs/demo.webm.
 * It drives your installed Chrome with Playwright, page by page, with a visible cursor and captions.
 *
 * Needs the app running (npm run dev:api and npm run dev:client), then:
 *   npx playwright-core install ffmpeg      (once; the video encoder, about 2 MB)
 *   npm run demo:record
 * CHROME_PATH overrides the browser (default /usr/bin/google-chrome).
 */
import { renameSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, type Locator, type Page } from 'playwright-core';

const APP = process.env.DEMO_URL ?? 'http://localhost:5173';
const OUT_DIR = fileURLToPath(new URL('../docs/', import.meta.url));
const SIZE = { width: 1280, height: 720 };

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
});
const context = await browser.newContext({ viewport: SIZE, recordVideo: { dir: OUT_DIR, size: SIZE } });
// A visible cursor and a caption bar, re-created on every full page load.
await context.addInitScript(() => {
  window.addEventListener('DOMContentLoaded', () => {
    const cursor = document.createElement('div');
    cursor.style.cssText =
      'position:fixed;z-index:99999;width:18px;height:18px;border-radius:50%;background:rgba(255,200,69,.85);' +
      'border:2px solid #0c3b2e;pointer-events:none;transform:translate(-50%,-50%);transition:transform .1s;left:-50px;top:-50px';
    document.body.append(cursor);
    document.addEventListener('mousemove', (e) => {
      cursor.style.left = `${e.clientX}px`;
      cursor.style.top = `${e.clientY}px`;
    });
    document.addEventListener('mousedown', () => (cursor.style.transform = 'translate(-50%,-50%) scale(.7)'));
    document.addEventListener('mouseup', () => (cursor.style.transform = 'translate(-50%,-50%)'));
    const cap = document.createElement('div');
    cap.id = 'demo-caption';
    cap.style.cssText =
      'position:fixed;z-index:99998;left:0;right:0;bottom:0;padding:12px 24px;background:rgba(12,59,46,.94);' +
      'color:#e9f1ec;font:600 19px "Public Sans",sans-serif;opacity:0;transition:opacity .3s';
    document.body.append(cap);
  });
});
const page = await context.newPage();

const wait = (ms: number) => page.waitForTimeout(ms);
async function caption(p: Page, text: string) {
  await p.evaluate((t) => {
    const c = document.getElementById('demo-caption');
    if (c) {
      c.textContent = t;
      c.style.opacity = t ? '1' : '0';
    }
  }, text);
}
/** Glides the cursor to an element, then clicks it, as a person would. */
async function click(target: Locator) {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error('Nothing to click');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 25 });
  await wait(250);
  await page.mouse.down();
  await page.mouse.up();
}
async function hover(target: Locator) {
  const box = await target.boundingBox();
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3, { steps: 25 });
}
/** Smoothly scrolls a heading to the top of the window. */
async function scrollTo(name: string, offset = 80) {
  await page
    .getByRole('heading', { name, exact: false })
    .first()
    .evaluate(
      (el, off) =>
        window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - off, behavior: 'smooth' }),
      offset,
    );
  await wait(1400);
}
async function scrollBy(px: number) {
  await page.evaluate((y) => window.scrollBy({ top: y, behavior: 'smooth' }), px);
  await wait(1300);
}

// 1. Overview
await page.goto(`${APP}/?season=2025`);
await page.getByRole('heading', { name: 'IPL team travel, season by season' }).waitFor();
await caption(page, "Overview: every IPL season, today's travel vs a legal full reschedule");
await wait(3500);
await caption(page, 'Switch seasons: the scoreboard counts down to the rescheduled CO2');
for (const s of ['2023', '2024', '2026', '2025']) {
  await click(page.getByRole('button', { name: s, exact: true }));
  await wait(1900);
}
await caption(page, "CO2 per season under each plan, and this season's team ranking");
await scrollTo('CO2 per season');
await hover(page.locator('.recharts-surface').first());
await wait(2500);
await caption(page, 'Every team: km, flights, CO2 under each plan, and matches on short rest');
await scrollTo('All teams');
await wait(3000);
await caption(page, 'Repeat burden: who travels the most, season after season');
await scrollTo('Repeat burden');
await wait(2800);

// 2. Team page
await scrollTo('All teams');
await caption(page, 'Open any team to see its season route');
await click(page.getByRole('link', { name: 'Chennai Super Kings' }).first());
await page.getByRole('heading', { name: /Route map/ }).waitFor();
await wait(800);
await caption(page, "Team page: rank, distance, and CO2 under today's plan, mode switch and full reschedule");
await wait(3000);
await caption(page, "The route on India's official map: flights dotted, trains and coaches solid");
await scrollTo('Route map');
await hover(page.locator('.leaflet-container').first());
await wait(3000);
await caption(page, "Every leg: rest days, short-rest flags, today's mode vs the recommended one");
await scrollTo('Legs');
await scrollBy(350);
await wait(1500);

// 3. Optimise: mode switch
await scrollTo('Chennai Super Kings', 200);
await caption(page, 'Optimise: try the two ways to cut the travel');
await click(page.getByRole('link', { name: 'Optimise' }));
await page.getByRole('heading', { name: /1\. Mode switch/ }).waitFor();
await wait(2500);
await caption(page, 'Mode switch: turn trains off and the saving drops, recalculated by the API');
await click(page.getByLabel('Allow trains'));
await wait(2800);
await click(page.getByLabel('Allow trains'));
await wait(2200);
await caption(page, 'Inputs are validated: a party of 5 is rejected with a clear message');
const party = page.getByLabel('Travelling party (people)');
await click(party);
await party.fill('5');
await wait(2800);
await party.fill('45');
await wait(1500);

// 4. Optimise: run the optimiser
await caption(page, 'Reorder fixtures: the same matches and venues, in a lower-CO2 order');
await scrollTo('2. Reorder fixtures');
await wait(2000);
await caption(page, 'Choose a season, seeds, iterations and a rest priority, then run');
await page.getByRole('combobox', { name: 'Season' }).selectOption('2024');
await wait(700);
await page.getByLabel('Seeds (1 to 8)').fill('4');
await page.getByLabel('Iterations per seed').selectOption('300000');
await page.getByLabel('Rest priority').selectOption('balanced');
await wait(1200);
await click(page.getByRole('button', { name: 'Run optimiser' }));
await caption(page, 'It runs as a background job in worker threads; progress is saved in MongoDB');
await page.getByRole('heading', { name: /Results for/ }).waitFor({ timeout: 180_000 });
await wait(600);
await caption(page, "Result: this run's saving, next to the best schedule found offline");
await scrollTo('Results for');
await wait(3500);
await caption(page, 'What changes for the teams: CO2, flights, hours, short rest, fairness');
await scrollTo('What changes for the teams');
await wait(3800);
await caption(page, 'Charts: today, mode switch, this run, and the best saved reschedule');
await scrollTo('League-stage CO2');
await wait(3500);

// 5. Findings
await caption(page, 'Findings: what the data says');
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
await wait(1200);
await click(page.getByRole('link', { name: 'Findings' }));
await page.getByRole('heading', { name: 'Fairness across seasons' }).waitFor();
await wait(2500);
await caption(page, 'Does travel decide matches? Not measurably, across 1,132 IPL matches');
await scrollTo('Does travel decide matches?');
await wait(4000);
await caption(page, "Home advantage with 95% intervals, and a check against Wisden's 2025 figures");
await scrollTo('Home-win rate');
await wait(3500);
await caption(page, 'Venue clusters on the map: the optimiser uses them to build road trips');
await scrollTo('Venue clusters');
await hover(page.locator('.leaflet-container').first());
await wait(4000);
await caption(page, 'PitchMiles: React, Express, Node and MongoDB Atlas');
await wait(2500);

const video = page.video();
await context.close();
await browser.close();
const path = await video?.path();
if (!path) throw new Error('No video was recorded');
rmSync(`${OUT_DIR}demo.webm`, { force: true });
renameSync(path, `${OUT_DIR}demo.webm`);
console.log('Saved docs/demo.webm');
