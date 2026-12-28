// Browser tests. Needs `npm install` and an installed Chrome (or BROWSER=firefox|webkit
// with Playwright's browsers). Screenshots go to the folder in SHOTS, if set.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as playwright from 'playwright-core';
import { createStaticServer } from '../tools/serve.mjs';

const engine = process.env.BROWSER ?? 'chromium';
const shots = process.env.SHOTS;
const root = fileURLToPath(new URL('..', import.meta.url));
const countries = JSON.parse(readFileSync(`${root}/data/countries.json`, 'utf8'));

const listen = (dir) =>
  new Promise((done) => {
    const server = createStaticServer(dir).listen(0, 'localhost', () => done({ server, url: `http://localhost:${server.address().port}/` }));
  });
const { server, url } = await listen(root);
const browser = await playwright[engine].launch(engine === 'chromium' ? { channel: 'chrome' } : {});
const problems = [];
let passed = 0;
let failed = 0;
let checkIndex = 0;
// SHARD=1/3 runs every third test, so the suite can run in parallel parts.
const [shard, shardCount] = (process.env.SHARD ?? '1/1').split('/').map(Number);

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', ...options });
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('blocked by Playwright') && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('requestfailed', (r) => !options.offlineTest && !/abort|cancel/i.test(r.failure()?.errorText ?? '') && problems.push(`failed: ${r.url()} ${r.failure()?.errorText}`));
  await page.goto(options.url ?? url);
  await page.waitForSelector('#screen-menu:not([hidden])');
  return page;
}
async function check(name, run) {
  const mine = checkIndex++ % shardCount === shard - 1;
  if (!mine && !name.startsWith('no console errors')) return;
  try {
    await run();
    passed += 1;
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${error.message.split('\n').slice(0, 6).join('\n     ')}`);
  } finally {
    for (const context of browser.contexts()) await context.close();
  }
}
const shot = (page, name) => shots && page.screenshot({ path: join(shots, `${name}.png`), animations: 'disabled' });
const text = (page, selector) => page.locator(selector).innerText();
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('mesaviv-laolam:stats')));

async function start(page, mode, { difficulty = 'easy', continent = 'אסיה' } = {}) {
  await page.click(`#menu-modes [data-mode=${mode}]`);
  if (mode === 'continent') await page.click(`[data-continent="${continent}"]`);
  await page.click(`[data-difficulty=${difficulty}]`);
  await page.waitForSelector('#screen-game:not([hidden])');
}
/** Works out the right answer from the database, independently of the game code. */
async function solution(page) {
  const subject = (await page.locator('#question-subject').textContent()).replace(/\?$/, '');
  const src = await page.locator('#question-flag').getAttribute('src');
  return countries.find((c) => (src ? c.flag === src : c.country_he === subject || (c.capital_quiz && c.capital_he === subject))).id;
}
async function answer(page, right = true, press = (l) => l.click()) {
  const id = await solution(page);
  await press(right ? page.locator(`[data-answer=${id}]`) : page.locator(`.answer:not([data-answer=${id}])`).first());
  await page.waitForSelector('#feedback:not([hidden])');
  return id;
}
async function overflow(page) {
  // Measure the resting layout, not a frame of an entry animation.
  await page.evaluate(() => document.getAnimations().forEach((a) => a.finish()));
  return page.evaluate(() => {
    const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    const clipped = [...document.querySelectorAll('.screen:not([hidden]) :is(button,h1,h2,p,dd,dt,strong,span)')]
      .filter((e) => e.offsetParent && !e.matches('.visually-hidden,.score-pop') && !e.closest('svg'))
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.left < -1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline';
      }).map((e) => `${e.className || e.tagName}:${e.textContent.trim().slice(0, 25)}`);
    const small = [...document.querySelectorAll('.screen:not([hidden]) button')]
      .filter((e) => e.offsetParent && (e.offsetHeight < 44 || e.offsetWidth < 44)).map((e) => e.className);
    return { wide, clipped, small };
  });
}
const clean = { wide: 0, clipped: [], small: [] };

for (const mode of ['capital', 'country', 'flag', 'continent']) {
  for (const difficulty of ['easy', 'medium', 'hard']) {
    await check(`complete game: ${mode} / ${difficulty}`, async () => {
      const page = await open();
      await start(page, mode, { difficulty });
      const seen = new Set();
      for (let i = 1; i <= 10; i += 1) {
        assert.equal(await text(page, '#game-progress'), `שאלה ${i} מתוך 10`);
        assert.equal(await page.locator('.answer').count(), 4);
        const id = await answer(page, i !== 7);
        seen.add(id);
        if (mode === 'continent') assert.equal(countries.find((c) => c.id === id).continent_he, 'אסיה');
        assert.equal(await page.locator('.answer.correct').count(), 1);
        assert.equal(await page.locator('.answer.wrong').count(), i === 7 ? 1 : 0);
        assert.ok((await text(page, '.fact')).length > 10);
        assert.ok(await page.locator('.feedback-flag').evaluate((img) => img.decode().then(() => img.naturalWidth > 0)));
        assert.equal(await text(page, '#next'), i === 10 ? 'לתוצאות' : 'לשאלה הבאה');
        await page.click('#next');
      }
      // 6 right (60+15), a mistake, 3 right (30+5)
      assert.equal(await text(page, '#results-score'), '110');
      assert.equal(await page.locator('.mistakes li').count(), 1);
      assert.equal(seen.size, 10);
      await page.click('#screen-results [data-go=menu]');
      assert.ok(await page.isVisible('#screen-menu'));
      const s = await stored(page);
      assert.deepEqual([s.games, s.answered, s.correct, s.points, s.highScore], [1, 10, 9, 110, 110]);
    });
  }
}

await check('60 seconds: real clock, auto-advance, expiry, results', async () => {
  const page = await open();
  await start(page, 'timed');
  const began = Date.now();
  await answer(page);
  await page.waitForSelector('#feedback', { state: 'hidden', timeout: 3000 }); // moved on by itself
  await answer(page, false);
  await page.click('#next');
  await page.waitForSelector('#screen-results:not([hidden])', { timeout: 65_000 });
  const seconds = (Date.now() - began) / 1000;
  assert.ok(seconds > 59 && seconds < 62, `lasted ${seconds}`);
  assert.equal(await text(page, '#results-score'), '10');
  await page.waitForTimeout(2500);
  assert.ok(await page.isVisible('#screen-results'));
  const s = await stored(page);
  assert.deepEqual([s.games, s.answered, s.bestTimed], [1, 2, 10]);
});

await check('time runs out while the quit dialog is open', async () => {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(url);
  await page.waitForSelector('#screen-menu:not([hidden])');
  await start(page, 'timed');
  await page.click('#quit');
  await page.clock.runFor(61_000);
  await page.waitForSelector('#screen-results:not([hidden])');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal((await stored(page)).games, 1);
});

await check('double click and repeated clicks count once', async () => {
  const page = await open();
  await start(page, 'flag');
  await answer(page, true, (l) => l.dblclick());
  await page.evaluate(() => document.querySelectorAll('.answer').forEach((b) => b.click()));
  assert.equal((await stored(page)).answered, 1);
  assert.equal(await text(page, '#game-score'), '10');
});

await check('keyboard: number keys, Enter, focus, Escape', async () => {
  const page = await open();
  await page.locator('#menu-modes [data-mode=capital]').focus();
  await page.keyboard.press('Enter');
  await page.locator('[data-difficulty=easy]').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('2');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'next');
  await page.keyboard.press('Enter');
  assert.equal(await text(page, '#game-progress'), 'שאלה 2 מתוך 10');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#quit-dialog[open]');
  await page.keyboard.press('Escape');
  assert.ok(await page.isVisible('#screen-game'));
});

await check('quit dialog and browser back during a game', async () => {
  const page = await open();
  await start(page, 'capital');
  await answer(page);
  await page.evaluate(() => history.back());
  await page.waitForSelector('#quit-dialog[open]');
  await shot(page, 'quit-dialog');
  await page.click('#quit-dialog [value=stay]');
  assert.ok(await page.isVisible('#screen-game'));
  await page.click('#quit');
  await page.click('#quit-dialog [value=confirm]');
  await page.waitForSelector('#screen-menu:not([hidden])');
  const s = await stored(page);
  assert.deepEqual([s.games, s.answered], [0, 1]);
  await start(page, 'flag'); // a new game works after quitting
  await answer(page);
});

await check('statistics survive reload; reset needs confirmation; achievements unlock', async () => {
  const page = await open();
  await start(page, 'capital');
  for (let i = 0; i < 10; i += 1) {
    if (i === 9) assert.deepEqual((await stored(page)).achievements, []);
    await answer(page);
    if (i === 9) {
      assert.match(await text(page, '#toasts'), /מתחיל/);
      await shot(page, 'achievement-toast');
    }
    await page.click('#next');
  }
  assert.equal(await text(page, '#results-score'), '115');
  assert.match(await text(page, '#results-news'), /שיא אישי חדש![\s\S]*הישג חדש: מתחיל/);
  await shot(page, 'results-perfect');
  await page.reload();
  await page.waitForSelector('#screen-menu:not([hidden])');
  assert.match(await text(page, '#menu-stats'), /115[\s\S]*100%[\s\S]*מתחיל/);
  await page.click('.menu-links [data-go=settings]');
  await page.click('#reset');
  await page.click('#reset-dialog [value=stay]');
  assert.equal((await stored(page)).answered, 10);
  await page.click('#reset');
  await page.click('#reset-dialog [value=confirm]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('mesaviv-laolam:stats')).answered === 0);
});

await check('champion unlocks at 90% of 100, corrupt data is survived', async () => {
  const page = await open();
  await page.evaluate(() => localStorage.setItem('mesaviv-laolam:stats', '{"answered":99,"correct":89,"achievements":["beginner","explorer"]}'));
  await page.reload();
  await start(page, 'flag');
  await answer(page);
  assert.deepEqual((await stored(page)).achievements, ['beginner', 'explorer', 'expert', 'champion']);
  await page.evaluate(() => localStorage.setItem('mesaviv-laolam:stats', '{{{'));
  await page.reload();
  await page.waitForSelector('#screen-menu:not([hidden])');
  await start(page, 'flag');
  await answer(page);
  assert.equal((await stored(page)).answered, 1);
});

await check('sound switches persist and playing with sound works', async () => {
  const page = await open();
  await page.click('.menu-links [data-go=settings]');
  assert.equal(await page.isChecked('#set-gameSounds'), false);
  await page.check('#set-gameSounds');
  await page.check('#set-buttonSounds');
  await page.reload();
  await page.waitForSelector('#screen-menu:not([hidden])');
  await start(page, 'capital');
  await answer(page);
  await page.click('#next');
  await answer(page, false);
  await page.click('#quick-sound');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('mesaviv-laolam:settings'))), { gameSounds: false, buttonSounds: false });
});

await check('touch: a full question by tapping, then rotating the phone', async () => {
  const page = await open(engine === 'firefox' ? { hasTouch: true } : { hasTouch: true, isMobile: true });
  await page.tap('#menu-modes [data-mode=flag]');
  await page.tap('[data-difficulty=easy]');
  await answer(page, true, (l) => l.tap());
  await page.tap('#next');
  const before = await page.locator('#question-flag').getAttribute('src');
  await page.setViewportSize({ width: 844, height: 390 });
  assert.equal(await page.locator('#question-flag').getAttribute('src'), before);
  assert.equal((await overflow(page)).wide, 0);
  await shot(page, 'landscape-flag');
  await answer(page, false, (l) => l.tap());
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await text(page, '#game-progress'), 'שאלה 2 מתוך 10');
});

for (const [width, height] of [[320, 568], [360, 640], [390, 844], [768, 1024], [1024, 768], [844, 390], [1440, 900]]) {
  await check(`layout ${width}x${height}: all screens, no overflow, 44px targets`, async () => {
    const page = await open({ viewport: { width, height } });
    const name = (s) => `${width}-${s}`;
    const verify = async (screen) => {
      assert.deepEqual(await overflow(page), clean, screen);
      await shot(page, name(screen));
    };
    await verify('menu');
    for (const screen of ['modes', 'instructions', 'stats', 'achievements', 'settings']) {
      await page.locator(`#screen-menu [data-go=${screen}]`).first().click();
      assert.ok(await page.isVisible(`#screen-${screen}`));
      await verify(screen);
      await page.click(`#screen-${screen} [data-back]`);
      await page.waitForSelector('#screen-menu:not([hidden])');
    }
    await page.click('.site-footer [data-go=notice]');
    assert.ok(await page.isVisible('#screen-notice'));
    assert.ok(!(await page.isVisible('.trial-line')));
    await verify('notice');
    await page.click('#screen-notice [data-back]');
    await page.waitForSelector('#screen-menu:not([hidden])');
    await page.click('#menu-modes [data-mode=continent]');
    await verify('continent');
    await page.click('[data-continent="אפריקה"]');
    await verify('difficulty');
    await page.click('[data-difficulty=hard]');
    for (let i = 0; i < 10; i += 1) {
      assert.deepEqual(await overflow(page), clean);
      if (height > width) {
        const bottom = await page.locator('.answer').last().evaluate((e) => e.getBoundingClientRect().bottom);
        assert.ok(bottom <= height, `answers end at ${bottom}`);
      }
      if (i < 3) await shot(page, name(`question${i}`));
      await answer(page, i % 4 !== 1);
      if (i < 3) {
        await page.waitForTimeout(450);
        await shot(page, name(`feedback${i}`));
      }
      assert.deepEqual(await overflow(page), clean);
      await page.click('#next');
    }
    await verify('results');
  });
}

await check('longest names fit on a 320px screen', async () => {
  const page = await open({ viewport: { width: 320, height: 568 } });
  await start(page, 'capital');
  await page.evaluate(() => {
    document.getElementById('question-subject').textContent = 'הרפובליקה הדמוקרטית של קונגו?';
    document.querySelectorAll('.answer-label').forEach((e) => (e.textContent = 'סנט וינסנט והגרנדינים'));
  });
  assert.deepEqual(await overflow(page), clean);
});

await check('RTL, Hebrew font, and all flags decode', async () => {
  const page = await open();
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).direction), 'rtl');
  assert.ok(await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].some((f) => f.family.includes('Rubik') && f.status === 'loaded'))));
  const broken = await page.evaluate(async (flags) => {
    const results = await Promise.all(flags.map((src) => {
      const img = new Image();
      img.src = src;
      return img.decode().then(() => null, () => src);
    }));
    return results.filter(Boolean);
  }, countries.map((c) => c.flag));
  assert.deepEqual(broken, []);
});

await check('reduced motion is respected', async () => {
  const page = await open({ reducedMotion: 'reduce' });
  await start(page, 'capital');
  assert.ok(await page.locator('#question-card').evaluate((e) => parseFloat(getComputedStyle(e).animationDuration) < 0.01));
});

if (engine === 'chromium') {
  await check('offline: full game after the first load, with the server stopped', async () => {
    const dir = await listen(root);
    const page = await open({ serviceWorkers: 'allow', offlineTest: true, url: dir.url });
    await page.evaluate(() => navigator.serviceWorker.ready);
    dir.server.closeAllConnections();
    dir.server.close();
    await page.goto(`${dir.url}index.html`);
    await page.waitForSelector('#screen-menu:not([hidden])');
    await start(page, 'flag', { difficulty: 'hard' });
    for (let i = 0; i < 10; i += 1) {
      assert.ok(await page.locator('#question-flag').evaluate((img) => img.decode().then(() => img.naturalWidth > 0)));
      await answer(page);
      await page.click('#next');
    }
    assert.equal(await text(page, '#results-score'), '115');
  });

  await check('Chrome accepts the app as installable', async () => {
    const page = await open({ serviceWorkers: 'allow' });
    await page.evaluate(() => navigator.serviceWorker.ready);
    const client = await page.context().newCDPSession(page);
    const { installabilityErrors } = await client.send('Page.getInstallabilityErrors');
    const errors = installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito');
    assert.deepEqual(errors, []);
    assert.deepEqual((await client.send('Page.getAppManifest')).errors, []);
  });

  await check('update: old version stays whole until accepted, then old cache is removed', async () => {
    const copy = mkdtempSync(join(tmpdir(), 'wc-'));
    for (const item of ['index.html', 'manifest.json', 'service-worker.js', 'css', 'js', 'data', 'assets']) {
      cpSync(join(root, item), join(copy, item), { recursive: true });
    }
    const site = await listen(copy);
    try {
      const page = await open({ serviceWorkers: 'allow', url: site.url });
      await page.evaluate(() => navigator.serviceWorker.ready);
      const patch = (file, from, to) => {
        const path = join(copy, file);
        const before = readFileSync(path, 'utf8');
        const after = before.replace(from, to);
        assert.notEqual(before, after);
        writeFileSync(path, after);
      };
      patch('index.html', 'עד כמה אתם מכירים את העולם?', 'גרסה שתיים');
      patch('service-worker.js', /VERSION = '\w+'/, "VERSION = 'second'");
      await page.reload();
      await page.waitForSelector('[data-update]');
      await page.waitForTimeout(500);
      await shot(page, 'update-toast');
      assert.match(await text(page, '.subtitle'), /עד כמה/);
      await page.click('[data-update]');
      await page.waitForFunction(() => document.querySelector('.subtitle')?.textContent === 'גרסה שתיים');
      assert.deepEqual(await page.evaluate(() => caches.keys()), ['mesaviv-laolam-second']);
    } finally {
      site.server.closeAllConnections();
      site.server.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}

await check('no console errors, warnings or failed requests in any test', async () => {
  assert.deepEqual([...new Set(problems)], []);
});

await browser.close();
server.closeAllConnections();
server.close();
console.log(`\n${engine}: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
