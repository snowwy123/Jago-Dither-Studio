// SPDX-License-Identifier: MIT
// The tone curve and the paintable tile.
(() => {
  'use strict';
  const change = (key, value, record = true) => {
    opts = Dither.settings({ ...opts, [key]: value });
    if (record) remember();
    sync();
    requestPrint();
  };

  /* ---------- Tone curve ---------- */
  const view = $('curveView'), W = 256, H = 160, pad = 8;
  let held = -1, chosen = -1;
  const presets = {
    curveStraight: [[0, 0], [255, 255]],
    curveSoft: [[0, 34], [128, 128], [255, 226]],
    curvePunch: [[0, 0], [72, 40], [184, 218], [255, 255]],
    curveLift: [[0, 0], [54, 92], [150, 176], [255, 255]],
    curveFold: [[0, 230], [80, 24], [170, 236], [255, 40]]
  };
  for (const [id, points] of Object.entries(presets)) $(id).onclick = () => { chosen = -1; change('curve', points); };
  const place = ([x, y]) => [pad + (x / 255) * (W - pad * 2), H - pad - (y / 255) * (H - pad * 2)];
  const read = (event) => {
    const r = view.getBoundingClientRect(), x = ((event.clientX - r.left) / r.width) * W, y = ((event.clientY - r.top) / r.height) * H;
    return [Math.round(((x - pad) / (W - pad * 2)) * 255), Math.round(((H - pad - y) / (H - pad * 2)) * 255), x, y];
  };
  const limit = (v) => Math.max(0, Math.min(255, v));
  function moved(i, x, y) {
    const list = opts.curve.map((p) => [...p]), last = list.length - 1;
    list[i] = [i === 0 ? limit(Math.min(x, list[1][0] - 4)) : i === last ? limit(Math.max(x, list[last - 1][0] + 4)) : Math.max(list[i - 1][0] + 4, Math.min(list[i + 1][0] - 4, x)), limit(y)];
    return list;
  }
  function paint() {
    const dpr = 2, g = view.getContext('2d'), css = getComputedStyle(view), ink = css.color, table = JagoTone.lut(opts.curve);
    if (view.width !== W * dpr) { view.width = W * dpr; view.height = H * dpr; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    g.globalAlpha = 0.16;
    g.strokeStyle = ink;
    g.lineWidth = 1;
    for (let k = 0; k < 5; k++) {
      const [x, y] = place([k * 63.75, k * 63.75]);
      g.beginPath(); g.moveTo(x, pad); g.lineTo(x, H - pad); g.moveTo(pad, y); g.lineTo(W - pad, y); g.stroke();
    }
    g.globalAlpha = 1;
    g.lineWidth = 2.5;
    g.beginPath();
    for (let v = 0; v < 256; v++) g.lineTo(...place([v, table ? table[v] : v]));
    g.stroke();
    opts.curve.forEach((p, i) => {
      g.beginPath();
      g.arc(...place(p), i === chosen ? 7 : 5.5, 0, 7);
      g.fillStyle = i === chosen ? '#f2b12c' : ink;
      g.fill();
    });
    view.setAttribute('aria-label', 'Tone curve with ' + opts.curve.length + ' points. Arrow keys move the chosen point, Tab chooses it, Delete removes it.');
  }
  view.onpointerdown = (event) => {
    if (busy) return;
    const [x, y, px, py] = read(event);
    held = opts.curve.findIndex((p) => { const [a, b] = place(p); return Math.hypot(a - px, b - py) < 14; });
    if (held < 0 && opts.curve.length < 10) {
      const list = opts.curve.map((p) => [...p]), at = list.findIndex((p) => p[0] > x);
      if (at > 0 && x - list[at - 1][0] > 4 && list[at][0] - x > 4) { list.splice(at, 0, [x, limit(y)]); held = at; change('curve', list, false); }
    }
    chosen = held;
    if (held >= 0) { view.setPointerCapture(event.pointerId); JagoDitherPreview.begin(); }
    paint();
  };
  view.onpointermove = (event) => {
    if (held < 0) return;
    const [x, y, , py] = read(event);
    // Pulling a point well outside the box removes it.
    if ((py < -30 || py > H + 30) && held > 0 && held < opts.curve.length - 1) {
      const list = opts.curve.filter((_, i) => i !== held);
      held = chosen = -1;
      JagoDitherPreview.end();
      return change('curve', list);
    }
    change('curve', moved(held, x, y), false);
  };
  view.onpointerup = view.onpointercancel = () => { if (held < 0) return; held = -1; JagoDitherPreview.end(); remember(); };
  view.onkeydown = (event) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[event.key];
    if (event.key === 'Tab' && !event.shiftKey && chosen < opts.curve.length - 1) { event.preventDefault(); chosen++; return paint(); }
    if (chosen < 0) return;
    if (step) {
      event.preventDefault();
      event.stopPropagation();
      const by = event.shiftKey ? 10 : 2, [x, y] = opts.curve[chosen];
      change('curve', moved(chosen, x + step[0] * by, y + step[1] * by));
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && chosen > 0 && chosen < opts.curve.length - 1) {
      event.preventDefault();
      event.stopPropagation();
      const list = opts.curve.filter((_, i) => i !== chosen);
      chosen = -1;
      change('curve', list);
    }
  };
  view.onblur = () => { if (held < 0) { chosen = -1; paint(); } };

  /* ---------- Your tile ---------- */
  const editor = $('tileEditor'), side = () => Math.sqrt(opts.tile.length);
  const spread = (rank) => rank.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).reduce((out, [, i], k) => ((out[i] = k), out), Array(rank.length));
  const cells = () => Array.from({ length: opts.tile.length }, (_, i) => [i % side(), Math.floor(i / side())]);
  $('tileChecks').onclick = () => change('tile', side() === 4 ? [...Dither.defaults.tile] : Dither.bayer(8).flat());
  $('tileDiagonal').onclick = () => change('tile', cells().map(([x, y]) => ((x + y) % side()) * side()));
  $('tileDot').onclick = () => change('tile', spread(cells().map(([x, y]) => Math.hypot(x - side() / 2 + 0.45, y - side() / 2 + 0.55))));
  $('tileShuffle').onclick = () => change('tile', spread(opts.tile.map(() => Math.random())));
  $('tileFlip').onclick = () => change('tile', opts.tile.map((v) => opts.tile.length - 1 - v));
  $('tileSize').onchange = () => {
    const n = Number($('tileSize').value), was = side();
    if (n === was) return;
    // Growing repeats the tile with finer steps; shrinking keeps its top-left corner.
    const next = Array.from({ length: n * n }, (_, i) => {
      const v = opts.tile[Math.floor(i / n) % was * was + (i % n) % was];
      return n > was ? v * 4 + ((Math.floor(i / n) >= was ? 1 : 0) + (i % n >= was ? 2 : 0)) : Math.floor(v / 4);
    });
    change('tile', next);
  };
  const tone = (v) => 'rgb(' + Array(3).fill(Math.round((v / (opts.tile.length - 1)) * 230 + 15)).join() + ')';
  function dressCell(b, v) {
    const n = side(), i = Number(b.dataset.tile);
    b.style.background = tone(v);
    b.style.color = v < opts.tile.length / 2 ? '#fff' : '#111';
    b.textContent = n === 4 ? v + 1 : '';
    b.setAttribute('aria-label', 'Row ' + (Math.floor(i / n) + 1) + ', column ' + ((i % n) + 1) + ', step ' + (v + 1));
  }
  function drawTile() {
    const n = side();
    if (editor.children.length !== n * n) {
      editor.replaceChildren(...opts.tile.map((_, i) => Object.assign(document.createElement('button'), { type: 'button' })));
      [...editor.children].forEach((b, i) => (b.dataset.tile = i));
      editor.style.gridTemplateColumns = 'repeat(' + n + ',1fr)';
      editor.classList.toggle('fine', n > 4);
    }
    opts.tile.forEach((v, i) => dressCell(editor.children[i], v));
    $('tileSize').value = String(n);
    $('tileBrush').max = n * n;
    $('tileBrushOf').dataset.unit = '/ ' + n * n;
  }
  const brush = () => Math.max(1, Math.min(opts.tile.length, Math.round(Number($('tileBrush').value)) || 1)) - 1;
  let stroke = false;
  function dab(b) {
    const i = Number(b?.dataset?.tile);
    if (!Number.isInteger(i) || opts.tile[i] === brush()) return;
    const tile = [...opts.tile];
    tile[i] = brush();
    opts = Dither.settings({ ...opts, tile });
    dressCell(b, tile[i]);
    requestPrint();
  }
  editor.onpointerdown = (event) => {
    const b = event.target.closest('[data-tile]');
    if (!b || busy) return;
    if (event.button === 2 || event.altKey) { $('tileBrush').value = opts.tile[Number(b.dataset.tile)] + 1; $('tileBrush').dispatchEvent(new Event('input')); return; }
    stroke = true;
    dab(b);
  };
  editor.oncontextmenu = (event) => event.preventDefault();
  editor.onpointermove = (event) => { if (stroke) dab(document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-tile]')); };
  addEventListener('pointerup', () => { if (stroke) { stroke = false; remember(); sync(); } });
  editor.onclick = (event) => { if (event.detail === 0 && !busy) { dab(event.target.closest('[data-tile]')); remember(); sync(); } };

  const before = sync;
  sync = function () { before(); paint(); drawTile(); };
  paint();
  drawTile();
})();
