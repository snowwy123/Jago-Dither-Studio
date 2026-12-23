// SPDX-License-Identifier: MIT
(function (root) {
  "use strict";
  const Tone = typeof module !== "undefined" ? require("./tone-engine.js") : root.JagoTone;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
    rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)),
    hex = (c) => typeof c === "string" && /^#[a-f0-9]{6}$/i.test(c);
  const defaults = {
    enabled: false,
    paper: "#fff7e5",
    paperGrain: 12,
    paperFibres: 0,
    absorption: 0,
    screen: "grain",
    spacing: 7,
    grain: 18,
    gain: 12,
    separation: "colour",
    seed: 37,
    registrationMotion: 0,
    solo: -1,
    inks: [
      {
        name: "Ocean",
        colour: "#167eab",
        density: 90,
        angle: 15,
        x: 0,
        y: 0,
        enabled: true,
      },
      {
        name: "Petal",
        colour: "#e85487",
        density: 85,
        angle: 75,
        x: 1,
        y: 0,
        enabled: true,
      },
      {
        name: "Sun",
        colour: "#efbd35",
        density: 80,
        angle: 45,
        x: 0,
        y: -1,
        enabled: true,
      },
    ],
  };
  function settings(value = {}) {
    const s = {
      ...defaults,
      ...value,
      inks: (value.inks || defaults.inks).map((i) => ({
        spacingScale: 1,
        roughness: 0,
        spread: 0,
        ...i,
      })),
    };
    if (
      typeof s.enabled !== "boolean" ||
      !hex(s.paper) ||
      ![
        "grain",
        "dots",
        "squares",
        "diamonds",
        "rings",
        "lines",
        "solid",
        "ellipses",
        "crosshatch",
      ].includes(s.screen) ||
      !["colour", "tonal", "press"].includes(s.separation)
    )
      throw Error("Invalid print bench settings.");
    for (const [k, a, b] of [
      ["paperFibres", 0, 1],
      ["absorption", 0, 1],
      ["paperGrain", 0, 50],
      ["spacing", 2, 32],
      ["grain", 0, 80],
      ["gain", -50, 70],
      ["seed", 0, 999999],
      ["registrationMotion", 0, 12],
      ["solo", -1, 3],
    ])
      if (!Number.isFinite(s[k]) || s[k] < a || s[k] > b)
        throw Error("Invalid print bench " + k);
    if (
      !Number.isInteger(s.solo) ||
      !Number.isInteger(s.seed) ||
      !Array.isArray(s.inks) ||
      ![3, 4].includes(s.inks.length)
    )
      throw Error("Use one to four inks.");
    s.inks = s.inks.map((i) => {
      if (!hex(i.colour) || typeof i.enabled !== "boolean")
        throw Error("Invalid printing ink.");
      for (const [k, a, b] of [
        ["spacingScale", 0.5, 2],
        ["roughness", 0, 1],
        ["spread", -30, 30],
        ["density", 0, 150],
        ["angle", -180, 180],
        ["x", -24, 24],
        ["y", -24, 24],
      ])
        if (!Number.isFinite(i[k]) || i[k] < a || i[k] > b)
          throw Error("Invalid ink " + k);
      return { ...i, name: String(i.name || "Ink").slice(0, 40) };
    });
    return s;
  }
  function noise(x, y, seed) {
    let n =
      Math.imul(x + seed * 31, 374761393) ^ Math.imul(y + seed * 7, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }
  // Bounded absorption fitting. The small colour table is reused across pixels and frames.
  let tableKey = "",
    table = null;
  function colourTable(inks) {
    const key = inks.map((i) => i.colour).join(",");
    if (table && key === tableKey) return table;
    const basis = inks.map((i) =>
        rgb(i.colour).map((c) => -Math.log(Math.max(0.04, c / 255))),
      ),
      norm = basis.map((b) => b.reduce((a, c) => a + c * c, 0));
    table = new Float32Array(4096 * inks.length);
    for (let k = 0; k < 4096; k++) {
      const d = [(k >> 8) & 15, (k >> 4) & 15, k & 15].map(
          (v) => -Math.log(Math.max(0.025, v / 15)),
        ),
        coverage = new Float32Array(inks.length),
        res = d.slice();
      for (let sweep = 0; sweep < 5; sweep++)
        for (let i = 0; i < inks.length; i++) {
          const b = basis[i],
            step =
              (b[0] * res[0] + b[1] * res[1] + b[2] * res[2]) /
              Math.max(0.0001, norm[i]),
            next = clamp(coverage[i] + step, 0, 1),
            change = next - coverage[i];
          coverage[i] = next;
          for (let c = 0; c < 3; c++) res[c] -= change * b[c];
        }
      table.set(coverage, k * inks.length);
    }
    tableKey = key;
    return table;
  }
  function render(source, options, phase = 0) {
    const s = settings(options.riso),
      sw = source.width,
      sh = source.height,
      ratio = options.width / Math.max(sw, sh),
      w = Math.max(1, Math.round(sw * ratio)),
      h = Math.max(1, Math.round(sh * ratio)),
      count = w * h,
      n = s.inks.length,
      paper = rgb(s.paper),
      basis = s.inks.map((i) => rgb(i.colour).map((c) => c / 255)),
      lut = colourTable(s.inks),
      tone = s.inks.map(() => new Float32Array(count)),
      curve = Tone.lut(options.curve),
      alpha = new Uint8ClampedArray(count),
      protectedPixels = new Uint8Array(count),
      original = new Uint8ClampedArray(count * 3),
      picked = (options.selective?.colours || []).map(rgb),
      a = (((phase % 1) + 1) % 1) * Math.PI * 2,
      dx = (Math.cos(a) - 1) * options.amount,
      dy = Math.sin(a) * options.amount;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let xx = x,
          yy = y;
        const amount = options.amount || 0,
          m = options.motion;
        if (m === "drift") {
          xx += dx;
          yy += dy;
        } else if (m === "ripple")
          xx +=
            Math.sin((y / h) * Math.PI * 2 * (options.waves || 3) + a) * amount;
        else if (m === "crawl") {
          xx += Math.sin(a) * amount * 0.3;
          yy += Math.cos(a) * amount * 0.3;
        } else if (["zoom", "sway", "twist", "breathe"].includes(m)) {
          const scale =
              m === "zoom" || m === "breathe"
                ? 1 + (Math.sin(a) * amount) / 250
                : 1,
            turn =
              m === "sway"
                ? (Math.sin(a) * amount) / 500
                : m === "twist"
                  ? ((Math.sin(a) * amount) / 65) *
                    Math.max(
                      0,
                      1 - Math.hypot((x - w / 2) / w, (y - h / 2) / h) * 2,
                    ) **
                      2
                  : 0,
            rx = (x - w / 2) / scale,
            ry = (y - h / 2) / scale;
          xx = w / 2 + rx * Math.cos(turn) - ry * Math.sin(turn);
          yy = h / 2 + rx * Math.sin(turn) + ry * Math.cos(turn);
        }
        const ix = clamp(Math.floor((xx / w) * sw), 0, sw - 1),
          iy = clamp(Math.floor((yy / h) * sh), 0, sh - 1),
          j = (iy * sw + ix) * 4,
          k = y * w + x,
          al = source.data[j + 3] / 255,
          raw = [source.data[j], source.data[j + 1], source.data[j + 2]];
        alpha[k] = options.transparent ? source.data[j + 3] : 255;
        original.set(raw, k * 3);
        if (options.selective && options.selective.mode !== "off") {
          const match = picked.some(
              (c) =>
                c.reduce((sum, v, i) => sum + (v - raw[i]) ** 2, 0) <=
                ((options.selective.tolerance / 100) * 441.673) ** 2 + 0.001,
            ),
            apply = options.selective.mode === "include" ? match : !match;
          protectedPixels[k] = apply ? 0 : 1;
        }
        let c = raw.map((v, i) =>
            clamp(
              (v * al + paper[i] * (1 - al)) / Math.max(10, paper[i]),
              0,
              1,
            ),
          ),
          lum = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
        c = c.map((v) => {
          v = lum + ((v - lum) * (options.saturation ?? 100)) / 100;
          v =
            (v - 0.5) * (1 + (options.contrast || 0) / 100) +
            0.5 +
            (options.brightness || 0) / 255;
          v = Math.pow(clamp(v, 0, 1), 1 / (options.gamma || 1));
          if (curve) v = Tone.bend(curve, v * 255) / 255;
          return options.invert ? 1 - v : v;
        });
        const key =
            (Math.round(c[0] * 15) << 8) |
            (Math.round(c[1] * 15) << 4) |
            Math.round(c[2] * 15),
          dark = 1 - (c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722),
          // Four-colour press: black takes over the shared grey as tones deepen.
          black = s.separation === "press" && n === 4 && s.inks[3].enabled ? Math.pow(1 - Math.max(...c), 1.4) : 0;
        for (let i = 0; i < n; i++)
          tone[i][k] = protectedPixels[k]
            ? 0
            : s.separation === "press"
              ? i === 3
                ? black
                : clamp((1 - c[i] - black) / Math.max(0.02, 1 - black), 0, 1)
            : s.separation === "colour"
              ? lut[key * n + i]
              : clamp(Math.pow(dark, 1 + i * 0.8) * (i === 0 ? 1 : 0.8), 0, 1);
      }
    const plates = s.inks.map(() => new Uint8ClampedArray(count)),
      offsets = s.inks.map((ink, i) => [
        Math.round(ink.x + Math.sin(a) * s.registrationMotion * (i ? 1 : -1)),
        Math.round(
          ink.y + (Math.cos(a) - 1) * s.registrationMotion * (i % 2 ? 1 : -1),
        ),
      ]);
    for (let i = 0; i < n; i++) {
      const ink = s.inks[i],
        angle = (ink.angle * Math.PI) / 180,
        co = Math.cos(angle),
        si = Math.sin(angle),
        spacing = s.spacing * ink.spacingScale;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const k = y * w + x;
          let coverage = clamp(
            tone[i][k] +
              ((s.gain + ink.spread) / 100) * tone[i][k] * (1 - tone[i][k]) * 2,
            0,
            1,
          );
          coverage *=
            1 -
            (s.grain / 100) *
              noise(Math.floor(x / 2), Math.floor(y / 2), s.seed + i * 173);
          coverage = clamp(
            coverage +
              s.absorption * 0.15 * coverage * (1 - coverage) +
              (noise(x, y, s.seed + i * 73) - 0.5) * ink.roughness * 0.25,
            0,
            1,
          );
          let mark = coverage;
          if (s.screen === "grain")
            mark = noise(x, y, s.seed + i * 211) < coverage ? 1 : 0;
          else if (s.screen === "dots") {
            const u = (((((x * co + y * si) / spacing) % 1) + 1) % 1) - 0.5,
              v = (((((-x * si + y * co) / spacing) % 1) + 1) % 1) - 0.5;
            mark =
              coverage > 0.98
                ? 1
                : coverage < 0.001
                  ? 0
                  : u * u + v * v < coverage * 0.32
                    ? 1
                    : 0;
          } else if (["squares", "diamonds", "rings"].includes(s.screen)) {
            const u = (((((x * co + y * si) / spacing) % 1) + 1) % 1) - 0.5,
              v = (((((-x * si + y * co) / spacing) % 1) + 1) % 1) - 0.5;
            mark =
              coverage > 0.98
                ? 1
                : coverage < 0.001
                  ? 0
                  : s.screen === "squares"
                    ? Math.max(Math.abs(u), Math.abs(v)) <
                      Math.sqrt(coverage) * 0.5
                      ? 1
                      : 0
                    : s.screen === "diamonds"
                      ? Math.abs(u) + Math.abs(v) < Math.sqrt(coverage * 0.5)
                        ? 1
                        : 0
                      : Math.abs(Math.hypot(u, v) - 0.32) < coverage * 0.28
                        ? 1
                        : 0;
          } else if (s.screen === "ellipses" || s.screen === "crosshatch") {
            const u = (((((x * co + y * si) / spacing) % 1) + 1) % 1) - 0.5,
              v = (((((-x * si + y * co) / spacing) % 1) + 1) % 1) - 0.5;
            mark =
              coverage > 0.98
                ? 1
                : coverage < 0.001
                  ? 0
                  : s.screen === "ellipses"
                    ? u * u * 0.6 + v * v * 1.7 < coverage * 0.28
                      ? 1
                      : 0
                    : Math.min(Math.abs(u), Math.abs(v)) < coverage * 0.25
                      ? 1
                      : 0;
          } else if (s.screen === "lines") {
            const u = ((((x * co + y * si) / spacing) % 1) + 1) % 1;
            mark = Math.abs(u - 0.5) < coverage * 0.5 ? 1 : 0;
          }
          plates[i][k] = Math.round(
            mark * 255 * (options.transparent ? alpha[k] / 255 : 1),
          );
        }
    }
    const data = new Uint8ClampedArray(count * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const k = y * w + x,
          j = k * 4,
          paperShade =
            1 -
            (s.paperGrain / 100) * noise(x, y, s.seed + 811) * 0.16 -
            s.paperFibres * 0.12 * noise(Math.floor(x / 9), y, s.seed + 502);
        for (let c = 0; c < 3; c++) data[j + c] = paper[c] * paperShade;
        let union = 0;
        for (let i = 0; i < n; i++) {
          const ink = s.inks[i];
          if (!ink.enabled || (s.solo >= 0 && s.solo !== i)) continue;
          const xx = x - offsets[i][0],
            yy = y - offsets[i][1];
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const coverage = clamp(
            ((plates[i][yy * w + xx] / 255) * ink.density) / 100,
            0,
            1,
          );
          union = 1 - (1 - union) * (1 - coverage);
          for (let c = 0; c < 3; c++)
            data[j + c] *= 1 - coverage * (1 - basis[i][c]);
        }
        data[j + 3] = options.transparent ? Math.round(union * 255) : 255;
        if (protectedPixels[k]) {
          const raw = original.subarray(k * 3, k * 3 + 3),
            pal = options.palette.map(rgb),
            best =
              options.selective.retain === "source"
                ? raw
                : pal.reduce(
                    (best, c) =>
                      c.reduce((z, v, i) => z + (v - raw[i]) ** 2, 0) <
                      best.reduce((z, v, i) => z + (v - raw[i]) ** 2, 0)
                        ? c
                        : best,
                    pal[0],
                  );
          data.set(best, j);
          data[j + 3] = alpha[k];
        }
      }
    return {
      data,
      width: w,
      height: h,
      outputWidth: w,
      outputHeight: h,
      background: paper,
      transparent: options.transparent,
      riso: true,
      protectedCells: protectedPixels,
      plates,
      registration: offsets,
      inkNames: s.inks.map((i) => i.name),
    };
  }
  const api = { defaults, settings, render };
  if (typeof module !== "undefined") module.exports = api;
  root.JagoRiso = api;
})(typeof self !== "undefined" ? self : globalThis);
