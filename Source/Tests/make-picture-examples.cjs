// SPDX-License-Identifier: MIT
// Rebuild the "From other studios" examples: scenes staged in Jago 3D Workshop, printed here.
// node make-picture-examples.cjs <folder of source PNGs>
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright'), fs = require('node:fs'), path = require('node:path'), url = require('node:url');
(async () => {
  const root = path.resolve(__dirname, '../..'), folder = path.join(root, 'Examples/Studio-pictures'), thumbs = path.join(root, 'Source/Brand/Example-thumbnails'), from = process.argv[2];
  const browser = await chromium.launch({ channel: 'msedge' }), p = await browser.newPage({ viewport: { width: 1500, height: 1100 } });
  await p.goto(url.pathToFileURL(path.join(root, 'index.html')).href);
  await p.waitForFunction(() => window.appReady);
  const read = (name) => 'data:image/png;base64,' + fs.readFileSync(path.join(from, name + '.png')).toString('base64');
  const press = (list, extra, more) => ({ ...more, riso: { enabled: true, paper: '#fff7e5', paperGrain: 6, screen: 'dots', spacing: 6, grain: 6, gain: 8, inks: list, ...extra } });
  const ink = (name, colour, angle, density = 95, x = 0, y = 0) => ({ name, colour, density, angle, x, y, enabled: true });
  const works = [
    ['four-inks', 'Still life in four inks', 'quiet-objects', 880, 704, press([ink('Cyan', '#00a0d8', 15), ink('Magenta', '#e5007e', 75, 95, 1), ink('Yellow', '#ffe600', 0, 90), ink('Black', '#1a1718', 45, 90, 0, 1)], { spacing: 5 }, { brightness: -26, contrast: 36, saturation: 135 })],
    ['one-ink-bottle', 'One-ink bottle', 'podium', 780, 900, { method: 'hilbert', cell: 2, contrast: 22, palette: ['#1d2a3a', '#f8efdc'] }],
    ['balloon-poster', 'Balloon poster', 'balloon-party', 1000, 750, press([ink('Blue', '#2a4bd0', 15, 100), ink('Pink', '#ff4f8b', 75, 100, 2), ink('Sun', '#ffd23a', 45, 95, 0, -2)], { spacing: 9, paper: '#fff3df' }, { brightness: -8, contrast: 34, saturation: 150 }), 1.35],
    ['pocket-town', 'Pocket town', 'paper-town', 880, 660, { method: 'bayer4', cell: 4, brightness: -34, contrast: 42, palette: ['#1f3a2d', '#4f7a45', '#a3b85a', '#e6eeb0'] }, 1.15],
    ['orbit-letters', 'Orbit in letters', 'kinetic-orbit', 900, 900, { contrast: 24, brightness: 10, studio: { family: 'characters', columns: 96, charColour: 'source', charPolarity: 'light', background: '#070a18', charset: ' .:-=+*#%@' } }],
    ['blue-noise-arch', 'Soft grain', 'podium', 780, 900, { method: 'bluenoise', cell: 1, contrast: 18, palette: ['#143c44', '#c2543a', '#f0b98a', '#fbf0df'] }]
  ];
  for (const [id, name, art, W, H, settings, zoom] of works) {
    const out = await p.evaluate(async ({ name, src, W, H, settings, zoom }) => {
      pause();
      const img = new Image(); img.src = src; await img.decode();
      assets.clear(); history = []; historyIndex = -1; phase = 0; composingKey = ''; sourceName = name;
      scene = { width: W, height: H, paper: '#ffffff', clear: false, layers: [], active: '' };
      const c = makeCanvas(W, H), k = Math.max(W / img.width, H / img.height) * (zoom || 1);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, (W - img.width * k) / 2, (H - img.height * k) / 2, img.width * k, img.height * k);
      const a = imageAsset(c, Math.max(W, H)), key = uid(); assets.set(key, a);
      const l = layerBase('Picture from 3D Workshop'); l.asset = key; scene.layers.push(l); scene.active = l.id;
      const { riso, studio, ...rest } = settings;
      opts = Dither.settings({ ...Dither.defaults, width: 1024, motion: 'none', ...rest, riso: { ...Dither.defaults.riso, ...riso }, studio: { ...Dither.defaults.studio, ...studio } });
      sync();
      const r = await callWorker({ type: 'render', source: pixelsOf(compose(0)), opts, phase: 0, context: JagoDitherStudio.contextAt(0, opts) }), full = makeCanvas(r.width, r.height);
      full.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height), 0, 0);
      const t = makeCanvas(320, 240), tg = t.getContext('2d'), s = Math.max(320 / r.width, 240 / r.height);
      tg.imageSmoothingQuality = 'high'; tg.drawImage(full, (320 - r.width * s) / 2, (240 - r.height * s) / 2, r.width * s, r.height * s);
      return { png: full.toDataURL(), jpg: t.toDataURL('image/jpeg', 0.88), project: JSON.stringify(projectObject()) };
    }, { name, src: read(art), W, H, settings, zoom });
    fs.writeFileSync(path.join(folder, id + '.jagodither'), out.project);
    fs.writeFileSync(path.join(folder, id + '.png'), Buffer.from(out.png.split(',')[1], 'base64'));
    fs.writeFileSync(path.join(thumbs, id + '.jpg'), Buffer.from(out.jpg.split(',')[1], 'base64'));
    console.log(id, Math.round(out.project.length / 1024) + ' KB');
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
