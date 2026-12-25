// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Cameron Jago Lis Illustrates.
'use strict';
const $ = (id) => document.getElementById(id);
const copy = (v) => JSON.parse(JSON.stringify(v));
const inks = {
  blue: ['#283e50', '#fcf6e7'],
  mono: ['#211f20', '#fffdf5'],
  pink: ['#4b2c4f', '#bb617d', '#ffeddf'],
  moss: ['#273e38', '#748a61', '#c3c895', '#f3edcb'],
  sunset: ['#35304f', '#80546e', '#d48477', '#f8d6a0'],
  candy: ['#36294b', '#9b66ab', '#e985a5', '#f9c9a4', '#fff4d7'],
  grey: ['#25272b', '#626266', '#a9a5a0', '#efebe4'],
  risograph: ['#273959', '#cf5148', '#f4c79a', '#fff3d9'],
  petrol: ['#193f47', '#cf7466', '#f3d4ad', '#fff3de'],
  lavender: ['#363044', '#796783', '#b5a7c1', '#f2e9f1'],
  arcade: ['#172132', '#257b88', '#66d9bd', '#edffbf'],
  parcel: ['#392d26', '#8b5f3e', '#c29863', '#ead7ae'],
  fern: ['#163d31', '#63844c', '#b9bf72', '#f2e9b5']
};
const inkNames = {
  blue: 'Blue pencil', mono: 'Black coffee', pink: 'Rose receipt', moss: 'Mossy pocket', sunset: 'Late bus home',
  candy: 'Sweet shop', grey: 'Graphite tin', risograph: 'Sunday poster', petrol: 'Seaside postcard',
  lavender: 'Lilac notebook', arcade: 'After the arcade', parcel: 'Brown paper parcel', fern: 'Fern press'
};
// The open part of the inspector: print, ink, fx, move, play, layers, page or export.
let task = 'print';
const methodHints = {
  bayer2: 'Bold little checks, with a tidy repeating rhythm.',
  bayer4: 'An ordered pattern for a classic printed look.',
  bayer8: 'A finer repeating pattern, especially nice in smooth gradients.',
  floyd: 'Passes each pixel’s colour error to its neighbours. Soft, irregular texture.',
  atkinson: 'A lighter scatter with crisp shapes and a little less detail.',
  grain: 'A fixed, speckled texture. The same settings always make the same print.',
  dots: 'Clustered dots that grow and shrink with the image tones.',
  lines: 'Diagonal hatching, with darker areas filling in.',
  threshold: 'Just the nearest ink. Hard edges, no dither pattern.',
  ascii: 'Turns tones into characters. Put light marks first and dense marks last.'
};
const motionHints = {
  zoom: 'A slow push in and out, like a lens taking a breath.',
  twist: 'A soft twist in the middle, easing away towards the edges.',
  none: 'Keep the print still. You can still scrub and export a single frame.',
  drift: 'A small circular wander across the source image. Edges extend rather than wrap.',
  ripple: 'A travelling wave bends the image from side to side.',
  sway: 'A gentle turn around the centre of the image.',
  breathe: 'Light and dark tones ebb and return, changing the amount of ink.',
  crawl: 'The grain shifts in a repeating cycle while the picture stays in place.'
};
let opts = copy(Dither.defaults),
  source = null,
  sourcePNG = '',
  sourceName = 'A quiet morning';
let phase = 0,
  playing = false,
  playStart = 0,
  playbackFrame = 0,
  frame = 0,
  busy = false,
  cancelled = false,
  dirty = false;
let history = [],
  historyIndex = -1,
  revision = 0,
  pending = null,
  rendering = false,
  fitView = true,
  latest = null;
let inkIndex = null,
  hsv = { h: 0, s: 0, v: 0 },
  wheelDrag = null,
  toastTimer;
const result = $('resultCanvas'),
  original = $('originalCanvas');
const workerURL = URL.createObjectURL(
  new Blob(
    [
      engineSource,
      '\nlet source; onmessage=e=>{ const m=e.data; try { if(m.type==="source"){source=m.source;postMessage({id:m.id,ok:true});}else{ if(m.source)source=m.source; const out=Dither.render(source,m.opts,m.phase,m.context);postMessage({id:m.id,out},[out.data.buffer]);}}catch(error){postMessage({id:m.id,error:error.message});}}'
    ],
    { type: 'text/javascript' }
  )
);
const worker = new Worker(workerURL);
URL.revokeObjectURL(workerURL);
let job = 0;
const jobs = new Map();
worker.onmessage = ({ data }) => {
  const task = jobs.get(data.id);
  if (!task) return;
  jobs.delete(data.id);
  data.error ? task.reject(Error(data.error)) : task.resolve(data.out || true);
};
worker.onerror = () => {
  for (const task of jobs.values())
    task.reject(Error('The print worker stopped. Save your project and reopen the app.'));
  jobs.clear();
  toast('The print worker stopped. Please reopen the app.');
};
let sentWorkerSource=null;
function callWorker(data) {
  return new Promise((resolve, reject) => {
    const id = ++job;
    jobs.set(id, { resolve, reject });
    const message={...data,id};if(data.source&&data.source===sentWorkerSource)delete message.source;else if(data.source)sentWorkerSource=data.source;worker.postMessage(message);
  });
}
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 4200);
}
function snapshot() {
  return { opts: copy(opts), scene: copy(scene), name: sourceName };
}
function remember() {
  const state = snapshot();
  if (history[historyIndex] && JSON.stringify(history[historyIndex]) === JSON.stringify(state))
    return;
  history.splice(historyIndex + 1);
  history.push(state);
  if (history.length > 24) history.shift();
  historyIndex = history.length - 1;
  checkUnsaved();
  syncHistory();
  pruneAssets();
}
function syncHistory() {
  $('undoBtn').disabled = historyIndex < 1;
  $('redoBtn').disabled = historyIndex >= history.length - 1;
}
async function restore(delta) {
  if (busy) return;
  closeInk();
  const index = historyIndex + delta;
  if (index < 0 || index >= history.length) return;
  pause();
  const state = history[index];
  scene = copy(state.scene);
  refreshSource(phase);
  opts = copy(state.opts);
  sourceName = state.name;
  historyIndex = index;
  checkUnsaved();
  sync();
  requestPrint();
}
function pause() {
  playing = false;
  cancelAnimationFrame(playbackFrame);
  playbackFrame = 0;
  paintPlay();
}
function paintPlay() {
  $('playBtn').innerHTML = JagoLook.icon(playing ? '<path d="M8 5v14M16 5v14"/>' : '<path d="M7 5v14l12-7z" fill="currentColor"/>');
  $('playBtn').setAttribute('aria-label', playing ? 'Pause loop' : 'Play loop');
}
// Anything in the project that changes from frame to frame.
function projectMoves() {
  const { optics: o, ...s } = opts.studio;
  return (
    opts.motion !== 'none' ||
    opts.temporal !== 'none' ||
    opts.animateEffects ||
    opts.riso.enabled && opts.riso.registrationMotion > 0 ||
    (o.finishEnabled && o.scanEnabled && o.scanRoll && o.scanStrength > 0) ||
    (o.warpEnabled && s.warpAnimate && s.warp !== 'off') ||
    sceneMoves() ||
    !!window.JagoDitherLayers?.moving()
  );
}
function togglePlay() {
  if (busy) return;
  if (playing) {
    pause();
    return;
  }
  if (!projectMoves()) {
    toast('Nothing moves yet. Choose a movement first.');
    showTab('move');
    return;
  }
  playing = true;
  playStart = performance.now() - phase * opts.seconds * 1000;
  playbackFrame = requestAnimationFrame(tick);
  paintPlay();
}
function frameCount() {
  return Math.round(opts.seconds * opts.fps);
}
function syncTimeline() {
  const count = frameCount();
  frame = Math.min(count - 1, Math.floor(phase * count));
  $('scrub').max = count - 1;
  $('scrub').value = frame;
  $('frameLabel').textContent = String(frame + 1).padStart(2, '0') + ' / ' + count;
  $('loopInfo').textContent = Number(opts.seconds.toFixed(2)) + ' s, ' + opts.fps + ' fps';
}
function showTab(name) {
  if (name !== 'ink') closeInk();
  if (name !== task) $('panel').scrollTop = 0;
  task = name;
  for (const b of document.querySelectorAll('[data-tab]')) b.setAttribute('aria-current', String(b.dataset.tab === name));
  for (const p of document.querySelectorAll('[data-panel]')) p.hidden = p.dataset.panel !== name;
}
function sync() {
  $('methodHint').textContent = methodHints[opts.method];
  $('motionHint').textContent = motionHints[opts.motion];
  $('projectName').value = sourceName;
  renderWays();
  renderPalette();
  syncTimeline();
  syncHistory();
  syncLayers();
  syncEffects();
}
const luminance = (hex) => [1, 3, 5].reduce((n, i, k) => n + parseInt(hex.slice(i, i + 2), 16) * [0.2126, 0.7152, 0.0722][k], 0);
function renderPalette() {
  const last = opts.palette.length - 1;
  const swatches = opts.palette.map((hex, i) => {
    const b = document.createElement('button');
    b.className = 'ink-swatch';
    b.style.cssText = 'background:' + hex + ';color:' + (luminance(hex) > 130 ? '#14252b' : '#fff');
    b.title = (i === last ? 'Paper ' : 'Ink ' + (i + 1) + ' ') + hex;
    b.setAttribute('aria-label', 'Edit ' + b.title);
    b.setAttribute('aria-pressed', String(inkIndex === i));
    if (i === last) b.textContent = 'Paper';
    b.onclick = () => openInk(i);
    return b;
  });
  if (last < 7) {
    const add = document.createElement('button');
    add.id = 'addInk';
    add.className = 'ink-swatch add';
    add.title = 'Add an ink';
    add.setAttribute('aria-label', 'Add an ink');
    add.innerHTML = JagoLook.icon('<path d="M5 12h14M12 5v14"/>');
    add.onclick = addInk;
    swatches.push(add);
  }
  $('paletteList').replaceChildren(...swatches);
  if (document.activeElement !== $('inkCodes')) $('inkCodes').value = opts.palette.join(' ');
  for (const way of document.querySelectorAll('#ways .way'))
    way.setAttribute('aria-pressed', String(way.dataset.inks === opts.palette.join(' ')));
}
function usePalette(colours) {
  closeInk();
  opts = Dither.settings({ ...opts, palette: [...colours], mapMode: 'off' });
  remember();
  sync();
  requestPrint();
}
function addInk() {
  closeInk();
  const at = opts.palette.length - 1;
  opts.palette.splice(at, 0, '#b88579');
  remember();
  sync();
  requestPrint();
  openInk(at);
}
/* Inks worth keeping travel with the project and stay on this computer. */
const INK_SHELF = 'jago-dither-inks';
const validInks = (list) =>
  (Array.isArray(list) ? list : [])
    .filter((p) => Array.isArray(p) && p.length > 1 && p.length < 9 && p.every((c) => /^#[\da-f]{6}$/i.test(c)))
    .slice(0, 24);
function shelfInks() {
  let kept = [];
  try {
    kept = validInks(JSON.parse(localStorage.getItem(INK_SHELF) || '[]'));
  } catch {}
  return kept;
}
function storeInks(list) {
  try {
    localStorage.setItem(INK_SHELF, JSON.stringify(validInks(list)));
  } catch {}
}
let waysKey = '';
function renderWays() {
  const seen = new Set(Object.values(inks).map((p) => p.join(' '))),
    kept = [...(scene.keptInks || []), ...shelfInks()].filter((p) => !seen.has(p.join(' ')) && seen.add(p.join(' '))),
    key = JSON.stringify(kept);
  if (key === waysKey) return;
  waysKey = key;
  const way = (colours, name) => {
    const b = document.createElement('button');
    b.className = 'way';
    b.title = name;
    b.setAttribute('aria-label', name + ' inks');
    b.dataset.inks = colours.join(' ');
    for (const colour of [...colours].reverse()) b.append(Object.assign(document.createElement('span'), { style: 'background:' + colour }));
    b.onclick = () => usePalette(colours);
    return b;
  };
  $('ways').replaceChildren(
    ...kept.map((colours, i) => {
      const box = document.createElement('div'),
        drop = document.createElement('button');
      box.className = 'own-way';
      drop.className = 'sq';
      drop.textContent = '×';
      drop.title = 'Forget these inks';
      drop.setAttribute('aria-label', 'Forget your inks ' + (i + 1));
      drop.onclick = () => {
        const id = colours.join(' ');
        storeInks(shelfInks().filter((p) => p.join(' ') !== id));
        if (scene.keptInks) scene.keptInks = scene.keptInks.filter((p) => p.join(' ') !== id);
        remember();
        sync();
      };
      box.append(way(colours, 'Your inks ' + (i + 1)), drop);
      return box;
    }),
    ...Object.entries(inks).map(([id, colours]) => way(colours, inkNames[id]))
  );
}
function renderSceneKey(){return JSON.stringify({...scene,clipAudio:undefined});}
function requestPrint() {
  if (!source) return;
  revision++;
  pending = { opts: copy(opts), phase, rev: revision, sceneKey:playing?renderSceneKey():null, settingsKey:playing?JSON.stringify(opts):null };
  pending.opts.width=window.JagoDitherPreview?.width(opts.width)??opts.width;
  pump();
}
async function pump() {
  if (rendering || busy || !pending) return;
  const request = pending;
  pending = null;
  rendering = true;
  const started = performance.now();
  try {
    const composed = compose(request.phase);
    const composedPixels = pixelsOf(composed);
    const out = await callWorker({
      type: 'render',
      source: composedPixels,
      opts: request.opts,
      phase: request.phase
    });
    if (request.rev === revision || (playing&&request.sceneKey===renderSceneKey()&&request.settingsKey===JSON.stringify(opts))) {
      latest = out;
      paintOutput(result, out, 1, request.phase);
      sourceCanvas = composed;
      source = composedPixels;
      drawOriginal(request.phase);
      fitPaper();
      $('dimensions').textContent = scene.width + ' × ' + scene.height + ' px page. Prints at ' + out.outputWidth + ' × ' + out.outputHeight + ' px.';
      $('renderTime').textContent = (request.opts.width!==opts.width?'Draft, ':'')+Math.round(performance.now() - started) + ' ms';
      $('statusText').textContent = 'Drawn in';
    }
  } catch (e) {
    toast(e.message);
  } finally {
    rendering = false;
    pump();
  }
}
function paintOutput(canvas, out, scale, t = null) {
  canvas.width = out.outputWidth * scale;
  canvas.height = out.outputHeight * scale;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.imageSmoothingEnabled = false;
  if (out.glyphs) {
    if (!out.transparent) {
      g.fillStyle = 'rgb(' + out.background.join(',') + ')';
      g.fillRect(0, 0, canvas.width, canvas.height);
    }
    const cw = canvas.width / out.width,
      ch = canvas.height / out.height;
    const weight = out.letterWeight || 0;
    g.font = 'bold ' + ch * (0.88 + 0.22 * weight) + 'px "Courier New", monospace';
    g.lineWidth = ch * 0.09 * weight;
    g.lineJoin = 'round';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let y = 0; y < out.height; y++)
      for (let x = 0; x < out.width; x++) {
        const i = y * out.width + x;
        g.fillStyle = `rgba(${out.data[i * 4]},${out.data[i * 4 + 1]},${out.data[i * 4 + 2]},${out.data[i * 4 + 3] / 255})`;
        if(out.protectedCells?.[i])g.fillRect(x*cw,y*ch,cw,ch);else {
          if (out.tints?.[i]) {
            const left = Math.round(x * cw), top = Math.round(y * ch);
            g.globalAlpha = out.tints[i];
            g.fillRect(left, top, Math.round((x + 1) * cw) - left, Math.round((y + 1) * ch) - top);
            g.globalAlpha = 1;
          }
          g.fillText(out.glyphs[i], (x + 0.5) * cw, (y + 0.5) * ch, cw);
          if (weight) {
            g.strokeStyle = g.fillStyle;
            g.strokeText(out.glyphs[i], (x + 0.5) * cw, (y + 0.5) * ch, cw);
          }
        }
      }
  } else {
    const small = document.createElement('canvas');
    small.width = out.width;
    small.height = out.height;
    small.getContext('2d').putImageData(new ImageData(out.data, out.width, out.height), 0, 0);
    g.drawImage(small, 0, 0, canvas.width, canvas.height);
  }
  if (t !== null) paintAfterOverlays(canvas, t);
}
function drawOriginal(t = phase) {
  if (!source) return;
  original.width = result.width;
  original.height = result.height;
  original.getContext('2d').drawImage(sourceCanvas, 0, 0, original.width, original.height);
  paintAfterOverlays(original, t);
  syncCompare();
}
let sourceCanvas = null;
function fitPaper() {
  if (!result.width) return;
  const box = $('dropZone');
  if (fitView) {
    // Leave room for the controls that float along the bottom edge.
    const w = box.clientWidth - 48,
      h = box.clientHeight - 100;
    viewScale = Math.max(0.05, Math.min(w / result.width, h / result.height, 2));
    viewX = (box.clientWidth - result.width * viewScale) / 2;
    viewY = 24 + (h - result.height * viewScale) / 2;
  }
  const paper = $('paper');
  paper.style.width = result.width * viewScale + 'px';
  paper.style.height = result.height * viewScale + 'px';
  paper.style.left = viewX + 'px';
  paper.style.top = viewY + 'px';
  $('zoomReadout').textContent = Math.round(viewScale * 100) + '%';
}
function syncCompare() {
  const mode = $('viewMode').value,
    p = +$('compare').value;
  original.classList.toggle('visible', mode !== 'result');
  original.style.clipPath = mode === 'split' ? `inset(0 ${100 - p}% 0 0)` : 'none';
  $('splitLine').style.display = mode === 'split' ? 'block' : 'none';
  $('splitLine').style.left = p + '%';
  $('splitLine').setAttribute('aria-valuenow', p);
}
async function decodeImage(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  if (image.naturalWidth * image.naturalHeight > 64000000)
    throw Error('That image is very large. Resize it below 64 megapixels first.');
  return image;
}
async function importImage(file) {
  if (!file || busy) return;
  if (/\.zip$/i.test(file.name)) return importSequence(file);
  if (/\.jagodither$/i.test(file.name)) return readProject(file);
  if (/\.ditherrecipe$/i.test(file.name)) return readProject(file, true);
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/apng'].includes(file.type))
    throw Error('Choose a PNG, JPEG, WebP or GIF picture, a short video or a Dither project.');
  if (file.size > 20 * 1024 * 1024) throw Error('Use an image below 20 MB.');
  const url = URL.createObjectURL(file);
  try {
    await addImage(await decodeImage(url), file.name.replace(/\.[^.]+$/, ''));
    toast('Added as a layer. Drag it on the page to place it.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
function download(blob, name, prepared) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  if (prepared) prepared(url);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function fileName(ext) {
  return (sourceName.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Little print') + ext;
}
async function safe(action) {
  try {
    await action();
  } catch (e) {
    toast(e.message || 'That did not work. Please try again.');
    console.warn(e);
  }
}
document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));
$('projectName').onchange = () => {
  sourceName = $('projectName').value.trim() || 'Untitled print';
  remember();
};
$('importBtn').onclick = () => $('imageFile').click();
$('imageFile').onchange = (e) =>
  safe(async () => {
    await importImage(e.target.files[0]);
    e.target.value = '';
  });
$('openBtn').onclick = () => $('projectFile').click();
$('projectFile').onchange = (e) =>
  safe(async () => {
    await readProject(e.target.files[0]);
    e.target.value = '';
  });
$('saveBtn').onclick = () => safe(saveProject);
$('undoBtn').onclick = () => safe(() => restore(-1));
$('redoBtn').onclick = () => safe(() => restore(1));
$('helpBtn').onclick = () => $('helpDialog').showModal();
document.querySelectorAll('[data-close]').forEach(
  (b) =>
    (b.onclick = () => {
      b.closest('dialog').close();
    })
);
$('fitBtn').onclick = () => {
  fitView = true;
  fitPaper();
};
$('actualBtn').onclick = () => zoomPaper(1 / viewScale);
new ResizeObserver(fitPaper).observe($('dropZone'));
$('viewMode').onchange = () => {
  syncCompare();
  fitPaper();
};
$('compare').oninput = syncCompare;
$('playBtn').onclick = togglePlay;
$('scrub').oninput = (e) => {
  pause();
  phase = +e.target.value / frameCount();
  syncTimeline();
  requestPrint();
};
$('inkCodes').onchange = () =>
  safe(() => {
    const colours = JagoDitherPalette.parse($('inkCodes').value.replace(/(^|[\s,])(?=[\da-f]{6}\b)/gi, '$1#'));
    document.activeElement?.blur();
    usePalette(colours);
  });
$('keepInks').onclick = () => {
  const colours = [...opts.palette],
    id = colours.join(' ');
  if ([...Object.values(inks), ...shelfInks()].some((p) => p.join(' ') === id)) return toast('These inks are already on the shelf.');
  storeInks([colours, ...shelfInks()]);
  scene.keptInks = validInks([colours, ...(scene.keptInks || []).filter((p) => p.join(' ') !== id)]);
  remember();
  sync();
  toast('Kept on your ink shelf.');
};
$('removeInk').onclick = () => {
  const i = inkIndex;
  if (i === null || opts.palette.length <= 2) return;
  closeInk();
  opts.palette.splice(i, 1);
  remember();
  sync();
  requestPrint();
};
$('extractPalette').onclick = () => {
  closeInk();
  refreshSource(phase);
  const hist = new Map();
  for (let i = 0; i < source.data.length; i += 4 * 7) {
    if (source.data[i + 3] < 128) continue;
    const rgb = [0, 1, 2].map((c) => Math.round(source.data[i + c] / 32) * 32);
    const key = rgb.join(',');
    hist.set(key, (hist.get(key) || 0) + 1);
  }
  const candidates = [...hist].sort((a, b) => b[1] - a[1]);
  const chosen = [];
  for (const [key] of candidates) {
    const c = key.split(',').map(Number);
    if (chosen.every((p) => Math.hypot(...p.map((v, i) => v - c[i])) > 80)) chosen.push(c);
    if (chosen.length === 5) break;
  }
  if (chosen.length < 2) {
    toast('This picture has too few different colours to make inks from.');
    return;
  }
  chosen.sort((a, b) => a.reduce((n, v) => n + v, 0) - b.reduce((n, v) => n + v, 0));
  opts.palette = chosen.map(
    (c) => '#' + c.map((v) => Math.min(255, v).toString(16).padStart(2, '0')).join('')
  );
  remember();
  sync();
  requestPrint();
  toast('Inks found in your picture.');
};
$('resetPrint').onclick = () => {
  for (const k of [
    'method',
    'cell',
    'width',
    'brightness',
    'contrast',
    'gamma',
    'saturation',
    'strength',
    'invert',
    'transparent',
    'chars',
    'patternScale',
    'patternAngle',
    'edge',
    'posterize',
    'grain',
    'patternX',
    'patternY',
    'duet',
    'duetBalance',
    'duetSoftness',
    'serpentine',
    'diffusionReach'
  ])
    opts[k] = Dither.defaults[k];
  remember();
  sync();
  requestPrint();
};
$('resetMotion').onclick = () => {
  pause();
  for (const k of [
    'motion',
    'amount',
    'waves',
    'temporal',
    'temporalAmount',
    'temporalCycles',
    'animateEffects'
  ])
    opts[k] = Dither.defaults[k];
  opts.studio={...opts.studio,warpAnimate:false,optics:{...opts.studio.optics,scanRoll:false}};
  for(const l of scene.layers)if(l.look?.mode==='custom')l.look.settings=Dither.settings(DitherMotion.stable(l.look.settings));
  opts.riso={...opts.riso,registrationMotion:0};
  phase = 0;
  remember();
  sync();
  requestPrint();
};
$('saveRecipe').onclick = () =>
  download(
    new Blob(
      [
        JSON.stringify({
          format: 'jago-dither-recipe',
          version: 1,
          name: $('recipeName').value,
          settings: opts
        })
      ],
      { type: 'application/json' }
    ),
    ($('recipeName').value.replace(/[^\p{L}\p{N} _-]/gu, '') || 'My recipe') + '.ditherrecipe'
  );
$('importRecipe').onclick = () => $('recipeFile').click();
$('recipeFile').onchange = (e) =>
  safe(async () => {
    await readProject(e.target.files[0], true);
    e.target.value = '';
  });
$('theme').onchange = (e) => {
  document.documentElement.dataset.theme = e.target.value;
  try {
    localStorage.setItem('jago-dither-theme-v2', e.target.value);
  } catch {}
};
try {
  const theme = localStorage.getItem('jago-dither-theme-v2');
  if ([...$('theme').options].some((o) => o.value === theme)) {
    $('theme').value = theme;
    document.documentElement.dataset.theme = theme;
  }
} catch {}
let dragDepth = 0;
for (const event of ['dragenter', 'dragover', 'dragleave', 'drop'])
  $('dropZone').addEventListener(event, (e) => {
    e.preventDefault();
    if (event === 'dragenter') dragDepth++;
    if (event === 'dragleave') dragDepth = Math.max(0, dragDepth - 1);
    if (event === 'drop') {
      dragDepth = 0;
      const files = [...e.dataTransfer.files];
      safe(async () => {
        for (const file of files) await importImage(file);
      });
    }
    $('dropZone').classList.toggle('dragover', dragDepth > 0);
  });
document.addEventListener('paste', (e) => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName) || busy) return;
  const image = [...e.clipboardData.items].find((i) =>
    ['image/png', 'image/jpeg', 'image/webp'].includes(i.type)
  );
  if (image) {
    e.preventDefault();
    safe(() => importImage(image.getAsFile()));
  }
});
document.addEventListener('keydown', handleKeys);
window.addEventListener('beforeunload', (e) => {
  if (checkUnsaved()) {
    e.preventDefault();
    e.returnValue = '';
  }
});
let lastFrame = -1;
function tick(now) {
  playbackFrame = 0;
  if (!playing) return;
  if (!busy && !document.hidden) {
    const next = Math.floor(
      ((((now - playStart) / 1000) % opts.seconds) / opts.seconds) * frameCount()
    );
    if (next !== lastFrame) {
      lastFrame = next;
      phase = next / frameCount();
      syncTimeline();
      if (!rendering) requestPrint();
    }
  }
  if (playing) playbackFrame = requestAnimationFrame(tick);
}
// The colour panel is non-modal, so the print remains visible while mixing ink.
function hexHSV(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255),
    max = Math.max(...c),
    min = Math.min(...c),
    d = max - min;
  let h = 0;
  if (d)
    h =
      max === c[0]
        ? ((c[1] - c[2]) / d) % 6
        : max === c[1]
          ? (c[2] - c[0]) / d + 2
          : (c[0] - c[1]) / d + 4;
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}
function hsvHex() {
  const channel = (n) => {
    const k = (n + hsv.h / 60) % 6;
    return Math.round((hsv.v - hsv.v * hsv.s * Math.max(0, Math.min(k, 4 - k, 1))) * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return '#' + channel(5) + channel(3) + channel(1);
}
function paintWheel() {
  const g = $('colourWheel').getContext('2d');
  g.clearRect(0, 0, 256, 256);
  g.lineWidth = 20;
  for (let h = 0; h < 360; h++) {
    g.strokeStyle = `hsl(${h} 100% 50%)`;
    g.beginPath();
    g.arc(128, 128, 112, ((h - 0.5) * Math.PI) / 180, ((h + 1) * Math.PI) / 180);
    g.stroke();
  }
  g.fillStyle = `hsl(${hsv.h} 100% 50%)`;
  g.fillRect(60, 60, 136, 136);
  const a = g.createLinearGradient(60, 0, 196, 0);
  a.addColorStop(0, '#fff');
  a.addColorStop(1, '#fff0');
  g.fillStyle = a;
  g.fillRect(60, 60, 136, 136);
  const b = g.createLinearGradient(0, 60, 0, 196);
  b.addColorStop(0, '#0000');
  b.addColorStop(1, '#000');
  g.fillStyle = b;
  g.fillRect(60, 60, 136, 136);
  for (const [x, y] of [
    [128 + Math.cos((hsv.h * Math.PI) / 180) * 112, 128 + Math.sin((hsv.h * Math.PI) / 180) * 112],
    [60 + hsv.s * 136, 60 + (1 - hsv.v) * 136]
  ]) {
    g.beginPath();
    g.arc(x, y, 5, 0, Math.PI * 2);
    g.strokeStyle = '#111';
    g.lineWidth = 4;
    g.stroke();
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.stroke();
  }
  const hex = hsvHex();
  $('colourHex').value = hex;
  ['red', 'green', 'blue'].forEach(
    (id, i) => ($(id).value = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16))
  );
}
function openInk(i) {
  closeInk();
  inkIndex = i;
  $('colourTitle').textContent = i === opts.palette.length - 1 ? 'Paper' : 'Ink ' + (i + 1);
  $('removeInk').disabled = opts.palette.length <= 2;
  renderPalette();
  hsv = hexHSV(opts.palette[i]);
  paintWheel();
  $('colourPanel').show();
}
function closeInk() {
  if (inkIndex !== null) remember();
  $('colourPanel').close();
  inkIndex = null;
  wheelDrag = null;
  for (const b of $('paletteList').children) b.setAttribute('aria-pressed', 'false');
}
function applyInk() {
  if (inkIndex === null) return;
  opts.palette[inkIndex] = hsvHex();
  paintWheel();
  renderPalette();
  requestPrint();
}
$('colourPanel').addEventListener('close', () => {
  if (!$('colourPanel').open) {
    if (inkIndex !== null) remember();
    inkIndex = null;
    wheelDrag = null;
  }
});
$('colourWheel').onpointerdown = (e) => {
  const box = e.currentTarget.getBoundingClientRect(),
    x = ((e.clientX - box.left) * 256) / box.width,
    y = ((e.clientY - box.top) * 256) / box.height;
  const square = x >= 60 && x <= 196 && y >= 60 && y <= 196,
    r = Math.hypot(x - 128, y - 128);
  if (e.button !== 0 || (!square && (r < 100 || r > 125))) return;
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
  wheelDrag = { id: e.pointerId, part: square ? 'shade' : 'hue' };
  moveWheel(e);
};
function moveWheel(e) {
  if (!wheelDrag || e.pointerId !== wheelDrag.id) return;
  const box = $('colourWheel').getBoundingClientRect(),
    x = ((e.clientX - box.left) * 256) / box.width,
    y = ((e.clientY - box.top) * 256) / box.height;
  if (wheelDrag.part === 'hue')
    hsv.h = ((Math.atan2(y - 128, x - 128) * 180) / Math.PI + 360) % 360;
  else {
    hsv.s = clamp((x - 60) / 136, 0, 1);
    hsv.v = 1 - clamp((y - 60) / 136, 0, 1);
  }
  applyInk();
}
$('colourWheel').onpointermove = moveWheel;
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture'])
  $('colourWheel').addEventListener(ev, () => {
    if (wheelDrag) {
      wheelDrag = null;
      remember();
    }
  });
$('colourHex').onchange = () => {
  let hex = $('colourHex').value.trim();
  if (!hex.startsWith('#')) hex = '#' + hex;
  if (!/^#[\da-f]{6}$/i.test(hex)) {
    toast('Use six hex digits, such as #283e50.');
    return;
  }
  hsv = hexHSV(hex);
  applyInk();
  remember();
};
for (const id of ['red', 'green', 'blue'])
  $(id).onchange = () => {
    const rgb = ['red', 'green', 'blue'].map((id) => $(id).value);
    if (rgb.some((v) => v === '' || !Number.isInteger(+v) || +v < 0 || +v > 255)) {
      toast('RGB values go from 0 to 255.');
      return;
    }
    hsv = hexHSV('#' + rgb.map((v) => (+v).toString(16).padStart(2, '0')).join(''));
    applyInk();
    remember();
  };
function setBusy(on) {
  busy = on;
  document.body.classList.toggle('busy', on);
  // Nothing but Cancel can change while frames are being drawn.
  for (const e of [$('bar'), $('rail'), $('stage'), ...document.querySelectorAll('#panel > section, #exportPanel > :not(.ship)')])
    if (e.id !== 'exportPanel') e.inert = on;
}
$('exportBtn').onclick = () => {
  pause();
  exportInfo();
  showTab('export');
};
$('exportFormat').onchange = exportInfo;
$('exportScale').onchange = exportInfo;
function canvasBlob(c) {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(Error('Could not encode this image.'))), 'image/png')
  );
}
$('doExport').onclick = () => safe(exportPrint);
$('cancelExport').onclick = () => (cancelled = true);
