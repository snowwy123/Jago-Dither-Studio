// SPDX-License-Identifier: MIT
// Tone curve, blue noise and the space-filling path. Shared by every print family; no page access.
(function (root) {
  'use strict';
  const straight = [[0, 0], [255, 255]];
  function curve(points) {
    if (points === undefined) return straight.map((p) => [...p]);
    if (
      !Array.isArray(points) || points.length < 2 || points.length > 10 ||
      points.some((p, i) => !Array.isArray(p) || p.length !== 2 || !p.every((v) => Number.isFinite(v) && v >= 0 && v <= 255) || (i && p[0] <= points[i - 1][0]))
    )
      throw Error('Invalid tone curve.');
    return points.map((p) => [...p]);
  }
  const isStraight = (points) => !points || points.every(([x, y]) => x === y) && points[0][0] === 0 && points.at(-1)[0] === 255;
  // A smooth line through the points that never overshoots between them. Null means no change.
  let tableKey = '', table = null;
  function lut(points) {
    if (isStraight(points)) return null;
    const key = points.join(';');
    if (key === tableKey) return table;
    const n = points.length, x = points.map((p) => p[0]), y = points.map((p) => p[1]);
    const rise = x.slice(1).map((v, i) => (y[i + 1] - y[i]) / (v - x[i]));
    const slope = x.map((_, i) => {
      if (!i) return rise[0];
      if (i === n - 1) return rise[n - 2];
      const a = rise[i - 1], b = rise[i];
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    });
    const out = new Float32Array(256);
    for (let v = 0, k = 0; v < 256; v++) {
      if (v <= x[0]) { out[v] = y[0]; continue; }
      if (v >= x[n - 1]) { out[v] = y[n - 1]; continue; }
      while (v > x[k + 1]) k++;
      const h = x[k + 1] - x[k], t = (v - x[k]) / h, t2 = t * t, t3 = t2 * t;
      out[v] = Math.max(0, Math.min(255, (2 * t3 - 3 * t2 + 1) * y[k] + (t3 - 2 * t2 + t) * h * slope[k] + (3 * t2 - 2 * t3) * y[k + 1] + (t3 - t2) * h * slope[k + 1]));
    }
    tableKey = key;
    return (table = out);
  }
  const bend = (table, v) => {
    v = Math.max(0, Math.min(255, v));
    const i = Math.floor(v), a = table[i];
    return a + (table[Math.min(255, i + 1)] - a) * (v - i);
  };

  // Blue noise by void and cluster: each step fills the emptiest gap, or empties the tightest knot,
  // so dots stay evenly apart at every tone and never line up into a grid.
  let noise = null;
  function blueNoise() {
    if (noise) return noise;
    const N = 64, total = N * N, kernel = new Float32Array(total);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const dx = Math.min(x, N - x), dy = Math.min(y, N - y);
        kernel[y * N + x] = Math.exp(-(dx * dx + dy * dy) / 4.5);
      }
    const energy = new Float32Array(total), on = new Uint8Array(total), rank = new Uint16Array(total);
    const put = (i, sign) => {
      const px = i % N, py = (i / N) | 0;
      for (let y = 0; y < N; y++) {
        const row = ((y - py + N) % N) * N;
        for (let x = 0; x < N; x++) energy[y * N + x] += sign * kernel[row + ((x - px + N) % N)];
      }
      on[i] = sign > 0 ? 1 : 0;
    };
    const find = (state, high) => {
      let best = -1, at = high ? -Infinity : Infinity;
      for (let i = 0; i < total; i++) if (on[i] === state && (high ? energy[i] > at : energy[i] < at)) { at = energy[i]; best = i; }
      return best;
    };
    // A fixed scatter, relaxed until no knot is tighter than the widest gap.
    let seed = 9217;
    const start = total / 10 | 0;
    for (let k = 0; k < start; ) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      const i = (seed >>> 8) % total;
      if (!on[i]) { put(i, 1); k++; }
    }
    for (let k = 0; k < 2000; k++) {
      const knot = find(1, true);
      put(knot, -1);
      const gap = find(0, false);
      put(gap, 1);
      if (gap === knot) break;
    }
    const first = on.slice(), field = energy.slice();
    for (let k = start - 1; k >= 0; k--) { const i = find(1, true); put(i, -1); rank[i] = k; }
    on.set(first);
    energy.set(field);
    for (let k = start; k < total; k++) { const i = find(0, false); put(i, 1); rank[i] = k; }
    noise = new Float32Array(total);
    for (let i = 0; i < total; i++) noise[i] = (rank[i] + 0.5) / total;
    return noise;
  }

  // Visits every cell of a w by h picture along a Hilbert path.
  function wander(w, h, visit) {
    let size = 1;
    while (size < Math.max(w, h)) size *= 2;
    const total = size * size;
    for (let d = 0; d < total; d++) {
      let x = 0, y = 0, t = d;
      for (let s = 1; s < size; s *= 2) {
        const rx = 1 & (t / 2), ry = 1 & (t ^ rx);
        if (!ry) {
          if (rx) { x = s - 1 - x; y = s - 1 - y; }
          [x, y] = [y, x];
        }
        x += s * rx;
        y += s * ry;
        t = Math.floor(t / 4);
      }
      if (x < w && y < h) visit(x, y);
    }
  }
  const api = { curve, lut, bend, isStraight, blueNoise, wander };
  if (typeof module !== 'undefined') module.exports = api;
  root.JagoTone = api;
})(typeof self !== 'undefined' ? self : globalThis);
