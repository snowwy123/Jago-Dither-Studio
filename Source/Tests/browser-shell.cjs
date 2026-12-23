// The working surface: dials, rail, ink shelf, Find, Surprise, themes and narrow windows.
const { chromium } = require('playwright'), path = require('node:path'), assert = require('node:assert/strict');
(async () => {
  const root = path.resolve(__dirname, '../..'), b = await chromium.launch({ channel: 'msedge', headless: true }), checks = [];
  try {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errors = [], requests = [];
    p.on('pageerror', (e) => errors.push(e.stack));
    p.on('request', (r) => /^https?:/.test(r.url()) && requests.push(r.url()));
    await p.goto(require('node:url').pathToFileURL(path.join(root, 'index.html')).href);
    await p.waitForFunction(() => window.appReady && window.JagoDitherShell);
    const settle = () => p.waitForFunction(() => !rendering && !pending);
    await settle();
    const get = (at) => p.evaluate((at) => at.split('.').reduce((o, k) => o[k], opts), at);
    // Every setting that a project saves has a control somewhere, and each control maps to a real setting.
    const map = await p.evaluate(() => {
      const have = new Set([...document.querySelectorAll('[data-set]')].map((e) => e.dataset.set)), missing = [], broken = [];
      for (const at of have) if (JagoDitherControls.read(at) === undefined) broken.push(at);
      const walk = (o, at) => { for (const k in o) { const here = at + k; if (o[k] && typeof o[k] === 'object') { if (!Array.isArray(o[k])) walk(o[k], here + '.'); } else if (!have.has(here)) missing.push(here); } };
      walk(opts, '');
      return { missing, broken };
    });
    assert.deepEqual(map.broken, []);
    // These have their own buttons and switches rather than a field.
    const elsewhere = /^(seed$|studio\.family|reverseInks|selective\.|version|studio\.optics\.(version|printGroup|treatmentEnabled|textureEnabled|warpEnabled|lightEnabled|lensEnabled|finishEnabled|memory|maskEnabled)|riso\.enabled|riso\.version)/;
    assert.deepEqual(map.missing.filter((k) => !elsewhere.test(k)), []);
    checks.push('Every saved setting has a control and every control has a setting');
    // Dials
    const cell = p.locator('#cell'), steps = () => p.evaluate(() => historyIndex);
    let was = await steps();
    await p.locator('label:has(#cell)').click();
    await p.keyboard.type('99');
    assert.equal(await get('cell'), 2);
    await p.keyboard.press('Enter');
    assert.equal(await get('cell'), 24);
    assert.equal(await steps(), was + 1);
    await p.keyboard.press('Control+z');
    await settle();
    assert.equal(await get('cell'), 2);
    assert.equal(await cell.inputValue(), '2');
    checks.push('Typed numbers wait for Enter, stay in range and undo in one step');
    // Inks
    await p.keyboard.press('2');
    await p.locator('#addInk').click();
    assert.equal((await get('palette')).length, 3);
    await p.locator('#colourHex').fill('#cc3344');
    await p.keyboard.press('Enter');
    assert.equal((await get('palette'))[1], '#cc3344');
    const mine = (await get('palette')).join(' ');
    await p.locator('#colourPanel [data-close]').click();
    await p.locator('#keepInks').click();
    await p.locator('#ways>.way').nth(3).click();
    assert.notEqual((await get('palette')).join(' '), mine);
    await p.locator('.own-way .way').first().click();
    assert.equal((await get('palette')).join(' '), mine);
    await p.evaluate(async () => readProject(new File([JSON.stringify(projectObject())], 'kept.jagodither')));
    assert.equal(await p.locator('.own-way').count(), 1);
    await p.locator('.ink-swatch').nth(1).click();
    await p.locator('#removeInk').click();
    assert.equal((await get('palette')).length, 2);
    await p.getByText('Codes and files', { exact: true }).click();
    await p.locator('#inkCodes').fill('112233, 445566 #ffeedd');
    await p.keyboard.press('Enter');
    assert.deepEqual(await get('palette'), ['#112233', '#445566', '#ffeedd']);
    await p.locator('.own-way .sq').click();
    assert.equal(await p.locator('.own-way').count(), 0);
    checks.push('Custom inks can be added, mixed, typed, kept with the project, reused and forgotten');
    // Rail
    await p.locator('.chip.add').click();
    await p.locator('#addText').click();
    await p.locator('.chip.add').click();
    await p.locator('#addOverlay').click();
    const names = () => p.evaluate(() => scene.layers.map((l) => l.kind));
    const before = await names();
    was = await steps();
    const rows = p.locator('.layer-row'), top = await rows.first().boundingBox(), low = await rows.last().boundingBox();
    await p.mouse.move(top.x + 26, top.y + 26);
    await p.mouse.down();
    await p.mouse.move(low.x + 26, low.y + 46, { steps: 8 });
    await p.mouse.up();
    assert.deepEqual(await names(), [before[2], before[0], before[1]]);
    assert.equal(await steps(), was + 1);
    await p.locator('#undoBtn').click();
    await settle();
    assert.deepEqual(await names(), before);
    await rows.first().click();
    await rows.first().click();
    assert(await p.locator('[data-panel=layers]').isVisible());
    checks.push('Layers reorder by dragging in the rail as one undo step');
    // Cards and Surprise
    await p.locator('[data-tab=fx]').click();
    await p.locator('#lookStage_warpEnabled').click();
    assert(await p.locator('#studio_warpAmount').isVisible());
    assert.equal(await p.locator('#studioWarp summary small').textContent(), 'Wave');
    const palette = await get('palette'), scene = await names();
    await p.locator('#surprise').click();
    await settle();
    assert.deepEqual(await get('palette'), palette);
    assert.deepEqual(await names(), scene);
    checks.push('Effect switches open their settings, and Surprise keeps locked colours and all layers');
    // Find: run everything that is listed
    await p.evaluate(() => { window.download = () => {}; HTMLInputElement.prototype.click = new Proxy(HTMLInputElement.prototype.click, { apply: (f, self, a) => self.type === 'file' ? undefined : Reflect.apply(f, self, a) }); });
    await p.keyboard.press('Control+k');
    await p.locator('#finderQuery').fill('scanlines');
    await p.keyboard.press('Enter');
    assert(await p.locator('#look_scanEnabled').isVisible());
    for (const word of ['glow', 'columns', 'halo spread', 'layer size', 'screen spacing', 'print resolution', 'middle position', 'paint the area', 'halftone', 'crosshatch', 'charcoal']) {
      await p.keyboard.press('Control+k');
      await p.locator('#finderQuery').fill(word);
      assert((await p.locator('#finderResults button').count()) > 0, 'Find has nothing for ' + word);
      await p.keyboard.press('Enter');
      await p.waitForTimeout(150);
      await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    }
    checks.push('Find reaches settings in every task');
    // Suite links
    await p.locator('#sendToStudio').click();
    assert(await p.locator('dialog[open]').count());
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    await p.evaluate(() => JagoSuiteHelp.openPreferences());
    assert(await p.locator('dialog[open]').count());
    await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
    checks.push('Send to a studio and shared preferences open');
    // Layout, in each task and size
    const audit = [];
    for (const [w, h] of [[1440, 900], [1100, 760], [900, 700], [390, 800]]) {
      await p.setViewportSize({ width: w, height: h });
      for (const tab of ['print', 'ink', 'fx', 'move', 'play', 'layers', 'page', 'export']) {
        const r = await p.evaluate((tab) => {
          showTab(tab);
          const seen = [...document.querySelectorAll('button,input,select,textarea,summary')].filter((e) => { const r = e.getBoundingClientRect(); return e.checkVisibility() && r.width && r.bottom > 0 && r.top < innerHeight; });
          const small = [...document.querySelectorAll('body *')].filter((e) => e.checkVisibility() && [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => e.textContent.slice(0, 20));
          const clipped = [...document.querySelectorAll('#panel .btn,#panel .seg button,#panel .pick,#tasks button,#panel label.dial,.pill button')].filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.slice(0, 30));
          return { count: seen.length, small, clipped, wide: document.documentElement.scrollWidth > innerWidth || $('panel').scrollWidth > $('panel').clientWidth + 1 };
        }, tab);
        audit.push([w, tab, r.count]);
        assert.deepEqual(r.small, [], w + ' ' + tab);
        assert.deepEqual(r.clipped, [], w + ' ' + tab);
        assert(!r.wide, w + ' ' + tab + ' scrolls sideways');
      }
    }
    checks.push('No text under 12px, clipped labels or sideways scrolling from 1440 to 390 wide');
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    checks.push('No page errors or network requests');
    console.log(JSON.stringify({ ok: true, checks, controls: audit.filter((a) => a[0] === 1440) }));
  } finally {
    await b.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
