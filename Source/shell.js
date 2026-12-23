// SPDX-License-Identifier: MIT
// The working surface: tasks, thumbnails, the layer rail, card summaries, Explore and Find.
// It presents controls owned by the other modules and never keeps a second copy of a setting.
(() => {
  'use strict';
  const { all, choose, pick, own, flash } = JagoLook;

  /* ---------- Fields ---------- */
  JagoLook.hooks.start = () => JagoDitherPreview.begin();
  JagoLook.hooks.end = () => JagoDitherPreview.end();
  JagoLook.hooks.commit = true;
  JagoLook.segments();
  JagoLook.dress();
  for (const b of all('#tasks [data-tab]')) b.onclick = () => showTab(b.dataset.tab);
  for (const b of all('[data-go=inks]')) b.onclick = () => JagoDitherLook.open('inks');
  // Switches live in card headings; using one must not also fold the card.
  for (const e of all('#panel summary input')) e.addEventListener('click', (event) => event.stopPropagation());
  $('zoomReadout').onclick = () => $('fitBtn').click();
  $('emptyAdd').onclick = () => $('imageFile').click();
  $('surprise').onclick = () => safe(() => JagoDitherDirections.surprise());

  /* ---------- Drawn thumbnails: a ball, bent the way each motion bends ---------- */
  const bend = {
    drift: (x, y) => [x + 0.3, y - 0.16],
    ripple: (x, y) => [x + 0.2 * Math.sin(y * 7), y],
    sway: (x, y) => [x + 0.5 * y, y],
    breathe: (x, y) => {
      // A small ball with the larger size it grows to around it.
      const r = Math.hypot(x, y);
      return r > 0.78 && r < 0.88 ? [0.1, 0.1] : [x * 1.5, y * 1.5];
    },
    zoom: (x, y) => [x * 0.6, y * 0.6],
    twist: (x, y) => {
      const a = 1.8 * (1 - Math.min(1, Math.hypot(x, y)));
      return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
    }
  };
  const motionNames = { none: 'Still', drift: 'Wander', ripple: 'Waves', sway: 'Sway', breathe: 'Breathe', zoom: 'Push in', twist: 'Twist', crawl: 'Grain' };
  const motionPicks = Object.entries(motionNames).map(([kind, name]) => {
    const b = pick(
      name,
      (g, w, h) => {
        // A striped ball shows bends and turns at this size better than dithering does.
        g.fillStyle = '#ffecc4';
        g.fillRect(0, 0, w, h);
        for (let j = 0; j < h; j += 0.5)
          for (let i = 0; i < w; i += 0.5) {
            let x = (i - w / 2) / (h / 2),
              y = (j - h / 2) / (h / 2);
            if (bend[kind]) [x, y] = bend[kind](x, y);
            if (Math.hypot(x, y) > 0.72) continue;
            const stripe = Math.floor((x + 9) * 3.6) % 2;
            if (kind === 'crawl' && (Math.floor(i / 2) * 73 + Math.floor(j / 2) * 151 + Math.floor(i / 2) * Math.floor(j / 2) * 29) % 7 < 3) continue;
            g.fillStyle = stripe ? '#14252b' : '#d9822b';
            g.fillRect(i, j, 0.5, 0.5);
          }
      },
      84,
      56
    );
    b.dataset.move = kind;
    b.onclick = () => {
      choose($('motion'), kind);
      if (kind !== 'none' && !playing) togglePlay();
    };
    return b;
  });
  $('motionPicks').append(...motionPicks);

  /* ---------- What each card is doing, without opening it ---------- */
  const labelOf = (id) => $(id).selectedOptions[0]?.textContent || '';
  function summaries() {
    const o = opts.studio.optics,
      list = (items) => items.filter(([on]) => on).map(([, name]) => name).join(', '),
      say = (id, text) => {
        const e = $(id).querySelector('summary small');
        e.textContent = text;
        e.title = text;
      };
    say('fxGlitch', list([[opts.rowSlip, 'Slip'], [opts.blockShift, 'Blocks'], [opts.rgbSplit, 'Split'], [opts.bloom, 'Glow'], [opts.scanlines, 'Lines'], [opts.vignette, 'Corners'], [opts.solarize, 'Negative']]));
    say('fxTexture', JagoDitherLook.stageOn('textureEnabled') ? labelOf('look_textureMethod') : '');
    say('studioWarp', JagoDitherLook.stageOn('warpEnabled') ? labelOf('studio_warp') : '');
    say('fxLight', JagoDitherLook.stageOn('lightEnabled') ? list([[opts.studio.family === 'screen' && opts.studio.screenGlow > 0, 'Glow'], [o.halationEnabled, 'Halo']]) : '');
    say('fxLens', JagoDitherLook.stageOn('lensEnabled') ? labelOf('look_lensType') : '');
    say('fxFinish', JagoDitherLook.stageOn('finishEnabled') ? list([[o.scanEnabled, 'Lines'], [o.fringeEnabled, 'Fringe'], [o.vignetteEnabled, 'Corners'], [o.trailsEnabled, 'Trails'], [opts.studio.surface, 'Surface']]) : '');
    say('lookScope', o.maskEnabled ? labelOf('look_target') : '');
    const count = opts.riso.inks.filter((ink) => ink.enabled).length;
    say('inksCard', opts.riso.enabled ? count + (count === 1 ? ' ink' : ' inks') : '');
    say('mapCard', opts.mapMode === 'off' ? 'Off' : labelOf('mapMode'));
    say('selectiveColourTools', opts.selective.mode === 'off' ? 'Off' : { include: 'Only these', exclude: 'Not these' }[opts.selective.mode]);
  }

  /* ---------- Explore: this picture in every starting look ---------- */
  const lookPicks = [];
  for (const [group, looks] of Object.entries(ditherLooks.groups)) {
    const heading = document.createElement('h3'),
      grid = document.createElement('div');
    heading.textContent = group;
    grid.className = 'grid two';
    for (const [id, name] of Object.entries(looks)) {
      const b = pick(name, null, 128, 96);
      b.dataset.look = id;
      b.onclick = () => safe(() => JagoDitherLook.start(id));
      lookPicks.push(b);
      grid.append(b);
    }
    $('lookPicks').append(heading, grid);
  }
  let drawn = '',
    turn = 0;
  const exploring = () => task === 'play' && !$('exploreLooks').hidden && !busy;
  async function drawLooks() {
    if (!exploring()) return;
    const key = JSON.stringify([scene.width, scene.height, scene.paper, scene.clear, scene.layers, opts.palette, opts.riso]);
    if (key === drawn) return;
    drawn = key;
    const mine = ++turn;
    try {
      const source = pixelsOf(compose(phase));
      for (const b of lookPicks) {
        if (mine !== turn || !exploring()) {
          if (mine === turn) drawn = '';
          return;
        }
        const settings = { ...ditherLooks.make(b.dataset.look), width: 320 },
          out = await callWorker({ type: 'render', source: { ...source, data: source.data.slice() }, opts: settings, phase, context: await JagoDitherStudio.contextAt(phase, settings) }),
          full = makeCanvas(1, 1),
          c = b.firstChild,
          g = c.getContext('2d');
        paintOutput(full, out, 1, phase);
        // Whole pixels, cropped from the middle, so the marks look as they will on the page.
        const k = Math.max(1, Math.ceil(Math.max(c.width / full.width, c.height / full.height)));
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.imageSmoothingEnabled = false;
        g.clearRect(0, 0, c.width, c.height);
        g.drawImage(full, Math.round((c.width - full.width * k) / 2), Math.round((c.height - full.height * k) / 2), full.width * k, full.height * k);
      }
    } catch (error) {
      drawn = '';
      console.warn(error);
    }
  }

  /* ---------- Everything that follows the project ---------- */
  function follow() {
    const moving = projectMoves(),
      timed = playing || task === 'move' || moving,
      art = scene.layers.length > 0;
    for (const b of motionPicks) b.setAttribute('aria-pressed', String(b.dataset.move === opts.motion));
    $('timeStrip').hidden = !timed || !art;
    $('stage').classList.toggle('timed', timed && art);
    $('surprise').hidden = !art || task === 'export' || task === 'page';
    $('exportBtn').setAttribute('aria-pressed', String(task === 'export'));
    summaries();
    drawLooks();
  }
  const syncBefore = sync;
  sync = function () {
    syncBefore();
    follow();
  };
  const tabBefore = showTab;
  showTab = function (name) {
    tabBefore(name);
    syncLayers();
    if (task === 'export') exportInfo();
    follow();
  };

  /* ---------- Rail: drag a layer up or down to reorder ---------- */
  let lift = null;
  // A redraw that finishes during a drag must not replace the row being held.
  const layersBefore = syncLayers;
  syncLayers = function () {
    if (!lift?.live) layersBefore();
  };
  $('layerList').addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.layer-row');
    if (row && !e.button && !busy) lift = { row, x: e.clientX, y: e.clientY, live: false };
  });
  addEventListener('pointermove', (e) => {
    if (!lift) return;
    if (!lift.live) {
      if (Math.hypot(e.clientX - lift.x, e.clientY - lift.y) < 6) return;
      lift.live = true;
      lift.row.classList.add('lifted');
      lift.row.setPointerCapture(e.pointerId);
    }
    const next = [...$('layerList').children].find((r) => r !== lift.row && e.clientY < r.getBoundingClientRect().top + r.offsetHeight / 2);
    if (lift.row.nextElementSibling !== (next || null)) $('layerList').insertBefore(lift.row, next || null);
  });
  const swallow = (e) => e.stopPropagation();
  function drop(e) {
    if (!lift) return;
    const { row, live } = lift;
    lift = null;
    if (!live) return;
    row.classList.remove('lifted');
    // The click that follows a drag would otherwise open the layer.
    addEventListener('click', swallow, true);
    setTimeout(() => removeEventListener('click', swallow, true));
    if (e.type === 'pointercancel') return syncLayers();
    const order = [...$('layerList').children].map((r) => r.dataset.id).reverse(),
      before = scene.layers.map((l) => l.id).join();
    if (order.join() === before) return syncLayers();
    scene.layers.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    scene.active = row.dataset.id;
    changedLayer();
  }
  addEventListener('pointerup', drop);
  addEventListener('pointercancel', drop);

  /* ---------- Adding files by dropping or pasting ---------- */
  let depth = 0;
  const carries = (e) => [...(e.dataTransfer?.types || [])].includes('Files') && !document.querySelector('dialog:modal') && !busy;
  const lit = (on) => $('stage').classList.toggle('dropping', on);
  addEventListener('dragenter', (e) => {
    if (carries(e) && ++depth) lit(true);
  });
  addEventListener('dragleave', (e) => {
    if (carries(e) && --depth <= 0) lit(((depth = 0), false));
  });
  addEventListener('dragover', (e) => carries(e) && e.preventDefault());
  addEventListener('drop', (e) => {
    lit(((depth = 0), false));
    if (!carries(e) || e.defaultPrevented) return;
    e.preventDefault();
    const files = [...e.dataTransfer.files];
    safe(async () => {
      for (const file of files) await importImage(file);
    });
  });

  JagoLook.menus();
  JagoLook.placeSend();

  /* ---------- Find ---------- */
  const places = { print: 'Print', ink: 'Colour', fx: 'Effects', move: 'Motion', play: 'Explore', layers: 'Layer', page: 'Page', export: 'Export' };
  const kinds = { print: 'dither', classic: 'dither', characters: 'characters', screen: 'screen' },
    kindNames = { dither: 'Dither', characters: 'Type', screen: 'Screen' };
  function reveal(e) {
    const panel = e.closest('[data-panel]').dataset.panel;
    if (panel === 'layers' && !selectedLayer()) return toast('Choose a layer first.');
    showTab(panel);
    // Controls that do not apply right now are hidden. Say what brings them back.
    let hidden = null;
    for (let at = e; at && at.id !== 'panel'; at = at.parentElement) if (at.dataset?.for && at.hidden) hidden = at;
    if (!hidden) return flash(e);
    const kind = kinds[hidden.dataset.for.split(' ')[0]];
    if (kind) {
      showTab('print');
      flash($('lookFamilies'));
      return toast('This belongs to ' + kindNames[kind] + '. Choose ' + kindNames[kind] + ' here first.');
    }
    const card = hidden.parentElement.closest('details');
    flash(card ? card.querySelector('summary') : $('panel').querySelector('[data-panel="' + panel + '"] h2'));
    toast('Turn on the setting above it first.');
  }
  function collect(add) {
    for (const [id, name] of [['dither', 'Dither'], ['halftone', 'Halftone'], ['characters', 'Type'], ['screen', 'Screen']])
      add(name, 'Kind of print', () => safe(() => (showTab('print'), JagoDitherLook.chooseFamily(id))));
    for (const b of all('#lookStyles .pick')) add(b.textContent + (b.title.includes(b.textContent) ? '' : ', ' + b.title), 'Print style', () => (showTab('print'), b.click()));
    for (const b of lookPicks) add(b.textContent + ' look', 'Explore', () => b.click());
    for (const [i, item] of ditherExamples.entries()) add(item.name, 'Example', () => $('examplePicks').children[i].click());
    for (const section of all('#panel>[data-panel]')) {
      const where = places[section.dataset.panel];
      for (const label of all('label', section)) add(own(label), label.closest('.fx')?.querySelector('summary') ? own(label.closest('.fx').querySelector('summary')) : where, () => reveal(label));
      for (const card of all('.fx', section)) add(own(card.querySelector('summary')), where, () => reveal(card.querySelector('summary')));
      for (const b of all('.btn,.go', section))
        if (!b.dataset.go && !b.hasAttribute('popovertarget'))
          add(b.textContent.trim().replace(/…$/, ''), where, () => {
            let blocked = b.disabled;
            for (let at = b; at && at.id !== 'panel'; at = at.parentElement) blocked ||= !!at.dataset?.for && at.hidden;
            if (section.dataset.panel === 'layers' && !selectedLayer()) return toast('Choose a layer first.');
            blocked ? reveal(b) : (showTab(section.dataset.panel), b.click());
          });
    }
    for (const b of all('#addMenu button')) add('Add ' + own(b).toLowerCase(), 'Layers', () => b.click());
    for (const b of all('#appMenu button:not(.narrow),#sendSlot button,.bar-tools .flat,.bar-tools .go')) add(b.textContent.trim().replace(/…$/, ''), 'Dither menu', () => b.click());
    for (const b of all('#viewMenu .btn')) add(own(b), 'View', () => b.click());
    for (const o of $('theme').options) add(o.textContent + ' appearance', 'Appearance', () => choose($('theme'), o.value));
    add('Page size and paper', 'Page', () => showTab('page'));
    add('Before and after', 'View', () => $('quickCompare').click());
    add('Surprise me', 'Explore', () => $('surprise').click());
    add('Undo', '', () => $('undoBtn').click());
    add('Redo', '', () => $('redoBtn').click());
  }
  $('findTool').onclick = JagoLook.finder(collect, () => busy);

  window.JagoDitherShell = { explore: () => follow() };
  JagoDitherExplore.show('looks');
  paintPlay();
  showTab('print');
  sync();
})();
