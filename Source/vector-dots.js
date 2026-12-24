// SPDX-License-Identifier: MIT
// The picture as outlines and pen lines, for vinyl cutters, laser cutters and pen plotters.
const JagoVectorDots = (() => {
  const styles = {
    dots: ['Round dots', 'cut', 'Dots that grow with the dark. Every dot is a closed shape.'],
    diamonds: ['Diamonds', 'cut', 'Diamonds that grow with the dark. Every one is a closed shape.'],
    bars: ['Swelling lines', 'cut', 'Ribbons that thicken in the dark. Good for vinyl and paper cutting.'],
    ripple: ['One wavering pen line', 'pen', 'Long pen lines that shake harder in the dark. Quick to plot.'],
    hatch: ['Crossed pen lines', 'pen', 'Straight strokes, crossed again wherever it gets darker.'],
    spiral: ['One spiral', 'pen', 'A single line from the middle outwards. The pen never lifts.'],
    pixels: ['Exact print pixels', 'cut', 'The dithered print itself, joined into outlines. One group for each ink.']
  };
  const defaults = { style: 'dots', width: 150, spacing: 1.5, angle: 45, gap: 0.2, least: 0.25, contrast: 0, invert: false };
  const num = (v) => String(Math.round(v * 1000) / 1000);
  // Darkness from 0 to 1 at a place in millimetres, averaged over about one cell.
  function sampler(canvas, o) {
    const mm = o.width / canvas.width, step = Math.max(1, (o.spacing / mm) / 2), w = Math.max(2, Math.round(canvas.width / step)), h = Math.max(2, Math.round(canvas.height / step)), dark = new Float32Array(w * h), sum = new Float32Array(w * h * 2), d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    for (let y = 0; y < canvas.height; y++) { const cy = Math.min(h - 1, Math.floor((y * h) / canvas.height)); for (let x = 0; x < canvas.width; x++) { const i = (y * canvas.width + x) * 4, j = (cy * w + Math.min(w - 1, Math.floor((x * w) / canvas.width))) * 2, a = d[i + 3] / 255; sum[j] += (1 - (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255) * a; sum[j + 1]++; } }
    const k = (100 + o.contrast) / 100;
    for (let i = 0; i < dark.length; i++) { let v = sum[i * 2 + 1] ? sum[i * 2] / sum[i * 2 + 1] : 0; v = Math.max(0, Math.min(1, (v - 0.5) * k + 0.5)); dark[i] = o.invert ? 1 - v : v; }
    const at = (x, y) => dark[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
    return (x, y) => { const u = (x / o.width) * w - 0.5, v = (y / o.height) * h - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j; return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g; };
  }
  // Where a line crosses the sheet, in distance along the line.
  function cross(px, py, dx, dy, W, H) {
    let a = -Infinity, b = Infinity;
    for (const [p, d, m] of [[px, dx, W], [py, dy, H]]) { if (Math.abs(d) < 1e-9) { if (p < 0 || p > m) return null; continue; } const t = [-p / d, (m - p) / d].sort((q, r) => q - r); a = Math.max(a, t[0]); b = Math.min(b, t[1]); }
    return b - a > 1e-6 ? [a, b] : null;
  }
  // Parallel lines over the whole sheet, there and back so the head travels little.
  function lines(o, angle, spacing, offset = 0.5) {
    const a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx, reach = Math.hypot(o.width, o.height) / 2, count = Math.ceil(reach / spacing), out = [];
    for (let k = -count; k <= count; k++) { const px = o.width / 2 + nx * (k + offset - 0.5) * spacing, py = o.height / 2 + ny * (k + offset - 0.5) * spacing, span = cross(px, py, dx, dy, o.width, o.height); if (span) out.push({ k, px, py, dx, dy, nx, ny, a: span[0], b: span[1] }); }
    return out;
  }
  function build(canvas, options) {
    const o = { ...defaults, ...options }; o.height = (o.width * canvas.height) / canvas.width;
    const dark = sampler(canvas, o), paths = [], s = o.spacing, W = o.width, H = o.height, kind = styles[o.style][1];
    if ((W / s) * (H / s) > 90000 && !['ripple', 'bars', 'hatch', 'spiral'].includes(o.style)) throw Error('That is more than 90,000 shapes. Use a wider spacing.');
    let length = 0;
    const poly = (pts, close) => { if (pts.length < 2) return; for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); paths.push({ pts, close }); };
    if (o.style === 'dots' || o.style === 'diamonds') {
      const most = Math.max(o.least / 2, (s - o.gap) / 2), round = o.style === 'dots';
      for (const [n, l] of lines(o, o.angle, s).entries()) {
        const row = [];
        for (let i = Math.ceil(l.a / s); i * s <= l.b; i++) {
          const x = l.px + l.dx * i * s, y = l.py + l.dy * i * s, k = dark(x, y), r = Math.min(round ? most : (s - o.gap) * 0.7071, round ? s * Math.sqrt(k / Math.PI) : s * Math.sqrt(k / 2));
          if (r * 2 < o.least || x - r < 0 || y - r < 0 || x + r > W || y + r > H) continue;
          row.push(round ? { dot: [x, y, r] } : { close: true, pts: [[x + l.dx * r, y + l.dy * r], [x + l.nx * r, y + l.ny * r], [x - l.dx * r, y - l.dy * r], [x - l.nx * r, y - l.ny * r]] });
          length += round ? Math.PI * 2 * r : r * 4 * Math.SQRT2;
        }
        paths.push(...(n % 2 ? row.reverse() : row));
      }
    } else if (o.style === 'bars') {
      const step = Math.max(0.25, s / 4), most = (s - o.gap) / 2;
      for (const l of lines(o, o.angle, s)) {
        let run = [];
        const flush = () => { if (run.length > 2) { const up = run.map(([t, r]) => [l.px + l.dx * t + l.nx * r, l.py + l.dy * t + l.ny * r]), down = run.map(([t, r]) => [l.px + l.dx * t - l.nx * r, l.py + l.dy * t - l.ny * r]).reverse(); poly([...up, ...down].map(([x, y]) => [Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y))]), true); } run = []; };
        for (let t = l.a; ; t += step) { const at = Math.min(t, l.b), r = Math.min(most, (dark(l.px + l.dx * at, l.py + l.dy * at) * s) / 2); r * 2 < o.least ? flush() : run.push([at, r]); if (t >= l.b) break; }
        flush();
      }
    } else if (o.style === 'ripple') {
      const ds = Math.max(0.08, s / 14);
      let turn = 0, flip = false;
      for (const l of lines(o, o.angle, s)) {
        const pts = []; turn = 0;
        for (let t = l.a; ; t += ds) { const at = Math.min(t, l.b), k = dark(l.px + l.dx * at, l.py + l.dy * at); turn += (ds / s) * (0.5 + k * 3) * Math.PI * 2 * 0.62; const r = Math.sin(turn) * k * (s - o.gap) * 0.75; pts.push([Math.max(0, Math.min(W, l.px + l.dx * at + l.nx * r)), Math.max(0, Math.min(H, l.py + l.dy * at + l.ny * r))]); if (t >= l.b) break; }
        if (flip) pts.reverse(); flip = !flip; poly(thin(pts, 0.015));
      }
    } else if (o.style === 'hatch') {
      const step = Math.max(0.2, s / 5);
      [[0, 0.14, 0.5], [90, 0.36, 0.5], [45, 0.58, 0.5], [135, 0.76, 0.5], [0, 0.9, 0]].forEach(([turn, over, offset]) => {
        let flip = false;
        for (const l of lines(o, o.angle + turn, s, offset)) {
          const row = []; let from = null, to = null;
          const flush = () => { if (from !== null && to - from >= Math.max(o.least, step)) row.push([from, to]); from = null; };
          for (let t = l.a; ; t += step) { const at = Math.min(t, l.b); if (dark(l.px + l.dx * at, l.py + l.dy * at) > over) { if (from === null) from = at; to = at; } else flush(); if (t >= l.b) break; }
          flush(); if (flip) { row.reverse(); row.forEach((q) => q.reverse()); } flip = !flip;
          for (const [a, b] of row) poly([[l.px + l.dx * a, l.py + l.dy * a], [l.px + l.dx * b, l.py + l.dy * b]]);
        }
      });
    } else if (o.style === 'spiral') {
      // It fills the largest circle that fits, shaking across its own path.
      const R = Math.min(W, H) / 2, pts = []; let a = 0, turn = 0;
      for (;;) { const r = (a / (Math.PI * 2)) * s; if (r > R - s / 2) break; const x = W / 2 + Math.cos(a) * r, y = H / 2 + Math.sin(a) * r, k = dark(x, y), ds = Math.max(0.08, s / 14); turn += (ds / s) * (0.5 + k * 3) * Math.PI * 1.24; const q = r + Math.sin(turn) * k * (s - o.gap) * 0.75; pts.push([W / 2 + Math.cos(a) * q, H / 2 + Math.sin(a) * q]); a += ds / Math.max(s * 0.35, r); if (pts.length > 400000) throw Error('Use a wider spacing for this size.'); }
      poly(thin(pts, 0.015));
    }
    if (paths.length > 90000) throw Error('That is more than 90,000 shapes. Use a wider spacing.');
    return { width: W, height: H, paths, length, kind, ink: null };
  }
  // Points a pen would never notice are left out.
  function thin(pts, error) {
    if (pts.length < 3) return pts;
    const out = [pts[0]]; let from = 0;
    for (let i = 2; i < pts.length; i++) { const [ax, ay] = pts[from], [bx, by] = pts[i], l = Math.hypot(bx - ax, by - ay) || 1; let bad = i - from > 40; for (let k = from + 1; k < i && !bad; k++) bad = Math.abs((pts[k][0] - ax) * (by - ay) - (pts[k][1] - ay) * (bx - ax)) / l > error; if (bad) { out.push(pts[i - 1]); from = i - 1; } }
    out.push(pts.at(-1)); return out;
  }
  // One colour's pixels, walked round their borders into closed outlines with holes.
  function outline(mask, w, h) {
    const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x], next = new Map(), key = (x, y) => y * (w + 1) + x, add = (ax, ay, bx, by) => { const k = key(ax, ay); next.has(k) ? next.get(k).push([bx, by]) : next.set(k, [[bx, by]]); };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) { if (!on(x, y - 1)) add(x, y, x + 1, y); if (!on(x + 1, y)) add(x + 1, y, x + 1, y + 1); if (!on(x, y + 1)) add(x + 1, y + 1, x, y + 1); if (!on(x - 1, y)) add(x, y + 1, x, y); }
    const loops = [];
    for (const [k, list] of next) while (list.length) {
      const start = [k % (w + 1), Math.floor(k / (w + 1))]; let at = list.pop(), from = start; const pts = [start];
      while (at[0] !== start[0] || at[1] !== start[1]) {
        const options = next.get(key(...at)), dx = at[0] - from[0], dy = at[1] - from[1];
        // Where two pixels touch by a corner, turn right so each stays its own shape.
        let pick = 0; if (options.length > 1) pick = Math.max(0, options.findIndex((q) => q[0] - at[0] === -dy && q[1] - at[1] === dx));
        const go = options.splice(pick, 1)[0]; if (go[0] - at[0] !== dx || go[1] - at[1] !== dy) pts.push(at); from = at; at = go;
      }
      const [a, b] = [pts[0], pts[1]], z = pts.at(-1); if (pts.length > 4 && ((a[0] === b[0] && a[0] === z[0]) || (a[1] === b[1] && a[1] === z[1]))) pts.shift();
      loops.push(pts);
    }
    return loops;
  }
  function pixels(out, o) {
    const inks = new Map(), { width: w, height: h, data } = out;
    for (let i = 0; i < w * h; i++) { if (data[i * 4 + 3] < 128) continue; const hex = '#' + [0, 1, 2].map((c) => data[i * 4 + c].toString(16).padStart(2, '0')).join(''); if (!inks.has(hex)) { if (inks.size >= 32) throw Error('This print has too many colours for outlines. Use up to 32 inks.'); inks.set(hex, new Uint8Array(w * h)); } inks.get(hex)[i] = 1; }
    const light = (hex) => [1, 3, 5].reduce((n, i, k) => n + parseInt(hex.slice(i, i + 2), 16) * [0.2126, 0.7152, 0.0722][k], 0), order = [...inks.keys()].sort((a, b) => light(b) - light(a)); if (o.skipPaper && order.length > 1) order.shift();
    const height = (o.width * out.outputHeight) / out.outputWidth, sx = o.width / w, sy = height / h; let length = 0, count = 0;
    const groups = order.map((hex) => { const loops = outline(inks.get(hex), w, h).map((l) => l.map(([x, y]) => [x * sx, y * sy])); count += loops.length; for (const l of loops) l.forEach((p, i) => { const q = l[(i + 1) % l.length]; length += Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]); }); return { hex, loops }; });
    if (count > 90000) throw Error('That is more than 90,000 outlines. Use larger print pixels or a smoother method.');
    return { width: o.width, height, groups, count, length, kind: 'cut' };
  }
  function svg(made, o) {
    const d = (pts, close) => 'M' + pts.map(([x, y]) => num(x) + ' ' + num(y)).join('L') + (close ? 'Z' : ''), head = `<svg xmlns="http://www.w3.org/2000/svg" width="${num(made.width)}mm" height="${num(made.height)}mm" viewBox="0 0 ${num(made.width)} ${num(made.height)}">`;
    if (made.groups) return head + made.groups.map((g, i) => `<g id="ink-${i + 1}" fill="${g.hex}" fill-rule="evenodd"><path d="${g.loops.map((l) => d(l, true)).join('')}"/></g>`).join('') + '</svg>';
    const ink = /^#[0-9a-f]{6}$/i.test(o.ink || '') ? o.ink : '#000000', cut = made.kind === 'cut' && !o.outline;
    const paint = cut ? `fill="${ink}"` : `fill="none" stroke="${ink}" stroke-width="${num(o.pen || 0.3)}" stroke-linecap="round" stroke-linejoin="round"`;
    return head + `<g id="${made.kind}" ${paint}>` + made.paths.map((p) => p.dot ? `<circle cx="${num(p.dot[0])}" cy="${num(p.dot[1])}" r="${num(p.dot[2])}"/>` : `<path d="${d(p.pts, p.close)}"/>`).join('') + '</g></svg>';
  }
  // DXF R12: the plainest drawing file, which older cutters and CAD programs still read.
  function dxf(made) {
    const out = ['0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES'], line = (pts, close, layer) => { out.push('0', 'POLYLINE', '8', layer, '66', '1', '70', close ? '1' : '0'); for (const [x, y] of pts) out.push('0', 'VERTEX', '8', layer, '10', num(x), '20', num(made.height - y)); out.push('0', 'SEQEND', '8', layer); };
    if (made.groups) made.groups.forEach((g, i) => g.loops.forEach((l) => line(l, true, 'INK' + (i + 1)))); else for (const p of made.paths) p.dot ? out.push('0', 'CIRCLE', '8', 'CUT', '10', num(p.dot[0]), '20', num(made.height - p.dot[1]), '40', num(p.dot[2])) : line(p.pts, p.close, made.kind === 'pen' ? 'PEN' : 'CUT');
    out.push('0', 'ENDSEC', '0', 'EOF'); return out.join('\r\n') + '\r\n';
  }
  let last = { ...defaults, pen: 0.3, outline: false, skipPaper: true };
  async function open() {
    if (busy) throw Error('Wait for this print to finish.');
    const source = compose(phase), o = { ...last, ink: Dither.inkColours(opts).slice().sort((a, b) => parseInt(a.slice(3, 5), 16) - parseInt(b.slice(3, 5), 16))[0] || '#000000' }, dlg = document.createElement('dialog'); dlg.className = 'vector-dialog';
    const slide = (id, label, min, max, step, unit) => `<label data-for="${id}">${label}<span><input id="vd-${id}" type="range" min="${min}" max="${max}" step="${step}" value="${o[id]}"><output></output></span></label>`.replace('<output>', `<output data-unit="${unit}">`);
    dlg.innerHTML = '<button class="close-dialog" aria-label="Close">×</button><h2>For cutters and plotters</h2><div class="vector-desk"><canvas id="vd-view" width="900" height="900" aria-label="The shapes this makes"></canvas><div><label>Draw it as<select id="vd-style">' + Object.entries(styles).map(([k, [name]]) => `<option value="${k}">${name}</option>`).join('') + '</select></label><p id="vd-hint" class="help"></p>' + slide('width', 'Real width', 20, 600, 5, ' mm') + slide('spacing', 'Spacing', 0.5, 10, 0.1, ' mm') + slide('angle', 'Angle', 0, 90, 1, '°') + slide('gap', 'Gap kept between shapes', 0, 2, 0.05, ' mm') + slide('least', 'Smallest shape', 0.1, 2, 0.05, ' mm') + slide('contrast', 'Contrast', -50, 150, 1, '%') + slide('pen', 'Pen width', 0.1, 2, 0.05, ' mm') + '<label class="check"><input id="vd-invert" type="checkbox">Swap light and dark, for light on dark material</label><label class="check"><input id="vd-outline" type="checkbox">Cut lines only, no fill</label><label class="check"><input id="vd-skipPaper" type="checkbox">Leave out the lightest ink</label><p id="vd-note" class="help" role="status"></p><div class="row"><button id="vd-svg" class="go">Export SVG</button><button id="vd-dxf" class="btn">Export DXF</button></div></div></div>';
    document.body.append(dlg);
    const q = (id) => dlg.querySelector('#vd-' + id); let made = null, timer = 0, print = null, turn = 0;
    const close = () => { clearTimeout(timer); turn++; Object.assign(last, o); delete last.ink; dlg.close(); dlg.remove(); };
    const show = async () => {
      const mine = ++turn, kind = styles[o.style][1], px = o.style === 'pixels'; q('hint').textContent = styles[o.style][2];
      const used = { width: true, spacing: !px, angle: !px && o.style !== 'spiral', gap: !px && o.style !== 'hatch', least: !px && !['ripple', 'spiral'].includes(o.style), contrast: !px, pen: kind === 'pen' };
      for (const l of dlg.querySelectorAll('[data-for]')) { const k = l.dataset.for, out = l.querySelector('output'); l.hidden = !used[k]; out.textContent = Math.round(o[k] * 100) / 100 + out.dataset.unit; }
      q('invert').closest('label').hidden = px; q('outline').closest('label').hidden = px || kind === 'pen'; q('skipPaper').closest('label').hidden = !px;
      try {
        if (px && !print) { q('note').textContent = 'Drawing the print…'; print = await callWorker({ type: 'render', source: pixelsOf(source), opts: copy(opts), phase }); }
        if (mine !== turn) return;
        made = px ? pixels(print, o) : build(source, o); draw();
        const metres = made.length / 1000, many = made.groups ? made.count : made.paths.length;
        q('note').textContent = `${Math.round(made.width)} × ${Math.round(made.height)} mm · ${many.toLocaleString()} ${many === 1 ? 'line' : made.kind === 'pen' ? 'lines' : 'shapes'} · ${metres < 10 ? metres.toFixed(1) : Math.round(metres)} m of ${made.kind === 'pen' ? 'drawing' : 'cutting'}` + (made.groups ? ` · ${made.groups.length} ink${made.groups.length === 1 ? '' : 's'}` : '');
        if (!many) q('note').textContent = 'Nothing is dark enough to draw. Raise the contrast or swap light and dark.';
      } catch (e) { made = null; q('note').textContent = e.message; const g = q('view').getContext('2d'); g.clearRect(0, 0, 900, 900); }
      q('svg').disabled = q('dxf').disabled = !made || !(made.groups ? made.count : made.paths.length);
    };
    const draw = () => {
      const c = q('view'), long = 900 / Math.max(made.width, made.height); c.width = Math.round(made.width * long); c.height = Math.round(made.height * long); const g = c.getContext('2d'), light = o.invert && !made.groups; g.fillStyle = light ? '#1c1d22' : '#ffffff'; g.fillRect(0, 0, c.width, c.height); g.scale(long, long);
      const trace = (pts, shut) => { pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (shut) g.closePath(); };
      if (made.groups) { for (const s of made.groups) { g.beginPath(); for (const l of s.loops) trace(l, true); g.fillStyle = s.hex; g.fill('evenodd'); } return; }
      g.beginPath(); for (const p of made.paths) if (p.dot) { g.moveTo(p.dot[0] + p.dot[2], p.dot[1]); g.arc(...p.dot, 0, Math.PI * 2); } else trace(p.pts, p.close);
      g.fillStyle = g.strokeStyle = light ? '#f7f4ea' : o.ink; if (made.kind === 'cut' && !o.outline) g.fill(); else { g.lineWidth = made.kind === 'pen' ? o.pen : 1.2 / long; g.lineJoin = g.lineCap = 'round'; g.stroke(); }
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(show, 60); };
    q('style').value = o.style; q('style').onchange = () => { o.style = q('style').value; show(); };
    for (const k of ['width', 'spacing', 'angle', 'gap', 'least', 'contrast', 'pen']) q(k).oninput = () => { o[k] = +q(k).value; later(); };
    for (const k of ['invert', 'outline', 'skipPaper']) { q(k).checked = o[k]; q(k).onchange = () => { o[k] = q(k).checked; show(); }; }
    q('svg').onclick = () => download(new Blob([svg(made, o)], { type: 'image/svg+xml' }), fileName('-' + o.style + '.svg')); q('dxf').onclick = () => download(new Blob([dxf(made)], { type: 'application/dxf' }), fileName('-' + o.style + '.dxf'));
    dlg.querySelector(".close-dialog").onclick = close; dlg.oncancel = close; dlg.showModal(); await show();
  }
  const button = document.createElement('button'); button.id = 'vectorDots'; button.className = 'btn'; button.textContent = 'For cutters and plotters…'; button.onclick = () => safe(open); $('pressKit').after(button);
  return { styles, defaults, build, pixels, outline, svg, dxf, open };
})();
