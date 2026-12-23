// SPDX-License-Identifier: MIT
// Layered see-through inks. Settings live in opts.riso.
(() => {
  'use strict';
  const recipes = {
    ocean: ['#167eab', '#e85487', '#efbd35'],
    poster: ['#2866ab', '#ef693e', '#edc442'],
    botanical: ['#215b48', '#7f963b', '#cf9550'],
    noir: ['#242d34', '#d94246', '#daa84c'],
    candy: ['#6550a6', '#ef739a', '#34a4a4'],
    press: ['#00a0d8', '#e5007e', '#ffe600', '#1a1718']
  };
  const names = { ocean: 'Ocean, petal and sun', poster: 'Blue and orange poster', botanical: 'Botanical greens', noir: 'Black and scarlet', candy: 'Candy duotone', press: 'Full colour press: cyan, magenta, yellow and black' };
  const count = (name) => (name === 'press' ? 4 : name === 'ocean' ? 3 : 2);
  $('benchInks').innerHTML = [0, 1, 2, 3]
    .map((i) => {
      const at = 'riso.inks.' + i + '.',
        dial = (label, key, unit, min, max, extra = '') =>
          '<label data-unit="' + unit + '">' + label + '<input data-set="' + at + key + '" type="number" min="' + min + '" max="' + max + '" ' + extra + '></label>';
      return (
        '<details class="bench-ink"><summary><input type="color" data-set="' + at + 'colour" aria-label="Ink ' + (i + 1) + ' colour"><span></span><input class="switch" type="checkbox" data-set="' + at + 'enabled" aria-label="Print ink ' + (i + 1) + '"></summary>' +
        '<label>Name<input data-set="' + at + 'name" type="text" maxlength="40"></label>' +
        dial('Density', 'density', '%', 0, 150) +
        dial('Screen angle', 'angle', '°', -180, 180) +
        '<div class="pair two">' + dial('Shift X', 'x', 'px', -24, 24) + dial('Shift Y', 'y', 'px', -24, 24) + '</div>' +
        dial('Screen size', 'spacingScale', '×', 0.5, 2, 'step="0.05"') +
        dial('Rough edges', 'roughness', '%', 0, 100, 'data-scale="100"') +
        dial('Extra spread', 'spread', '', -30, 30) +
        '</details>'
      );
    })
    .join('');
  function change(fn, record = true) {
    const r = copy(opts.riso);
    fn(r);
    opts = Dither.settings({
      ...opts,
      riso: r,
      studio: r.enabled && opts.studio.optics.inkStage === 'integrated' ? { ...opts.studio, family: 'print' } : opts.studio
    });
    if (record) remember();
    sync();
    requestPrint();
  }
  function useRecipe(name, fn = () => {}) {
    // Turning inks on must not replace a screen or type treatment.
    if (!opts.riso.enabled && opts.studio.family !== 'print')
      opts = Dither.settings({ ...opts, studio: { ...opts.studio, optics: { ...opts.studio.optics, inkStage: 'after' } } });
    change((r) => {
      r.enabled = true;
      r.solo = -1;
      const press = name === 'press', last = r.separation === 'press';
      // The press needs black as a fourth ink; the other recipes put their own screens back.
      r.inks = press ? [...r.inks.slice(0, 3), { ...r.inks[2], ...r.inks[3] }] : r.inks.slice(0, 3);
      if (press) Object.assign(r, { separation: 'press', screen: 'dots', spacing: 5, grain: 4, gain: 0, paper: '#fffdf6' });
      else if (last) Object.assign(r, copy(Dither.defaults.riso), { enabled: true, inks: r.inks, seed: r.seed });
      if (press || last)
        r.inks.forEach((ink, i) => Object.assign(ink, { angle: (press ? [15, 75, 0, 45] : [15, 75, 45])[i], x: 0, y: 0, density: press ? 96 : 85, spacingScale: 1, spread: 0, roughness: 0 }));
      r.inks.forEach((ink, i) => {
        ink.colour = recipes[name][i];
        ink.enabled = i < count(name);
        ink.name = (press ? ['Cyan', 'Magenta', 'Yellow', 'Black'] : ['First ink', 'Second ink', 'Third ink'])[i];
      });
      fn(r);
    });
  }
  const buttons = Object.keys(recipes).map((name) => {
    const b = document.createElement('button');
    b.className = 'way';
    b.title = names[name];
    b.setAttribute('aria-label', names[name] + ' inks');
    for (const colour of recipes[name].slice(0, count(name))) b.append(Object.assign(document.createElement('span'), { style: 'background:' + colour }));
    b.onclick = () => safe(() => busy || useRecipe(name));
    b.dataset.recipe = name;
    return b;
  });
  $('benchRecipes').append(...buttons);
  $('benchShuffle').onclick = () => busy || change((r) => (r.seed = Math.floor(Math.random() * 1000000)));
  $('benchSurprise').onclick = () => {
    if (busy) return;
    const all = Object.keys(recipes);
    useRecipe(all[Math.floor(Math.random() * all.length)], (r) => {
      r.seed = Math.floor(Math.random() * 1000000);
      r.inks.forEach((ink, i) => {
        ink.x = i ? Math.round((Math.random() - 0.5) * 6) : 0;
        ink.y = i ? Math.round((Math.random() - 0.5) * 6) : 0;
      });
    });
  };
  function syncBench() {
    const r = opts.riso;
    $('benchInks').children[3].hidden = r.inks.length < 4;
    $('benchSolo').options[4].hidden = r.inks.length < 4;
    $('benchInks').querySelectorAll('summary span').forEach((e, i) => (e.textContent = r.inks[i]?.name || 'Ink ' + (i + 1)));
    for (const b of buttons)
      b.setAttribute('aria-pressed', String(r.enabled && r.inks.every((ink, i) => ink.enabled === i < count(b.dataset.recipe) && (!ink.enabled || ink.colour === recipes[b.dataset.recipe][i]))));
    $('benchPlates').disabled = !r.enabled || opts.studio.optics.inkStage !== 'integrated';
  }
  const syncBefore = sync;
  sync = function () {
    syncBefore();
    syncBench();
  };
  async function exportPlates() {
    try {
      if (!opts.riso.enabled) throw Error("Turn on Layered inks first.");
      $("benchPlates").disabled = true;
      pause();
      const settings = copy(opts),
        r = settings.riso;
      r.solo = -1;
      if (settings.studio.family !== "print")
        throw Error("Choose Dither or Halftone before exporting ink plates.");
      settings.studio = { ...DitherStudio.defaults };
      const image = compose(phase),
        out = await callWorker({
          type: "render",
          source: pixelsOf(image),
          opts: settings,
          phase,
        }),
        proof = makeCanvas(1, 1);
      paintOutput(proof, out, 1, phase);
      const zip = new PNGSequenceZip(),
        records = [];
      zip.add(
        "colour-proof.png",
        new Uint8Array(await (await canvasBlob(proof)).arrayBuffer()),
      );
      for (let i = 0; i < r.inks.length; i++) {
        const ink = r.inks[i];
        if (!ink.enabled) continue;
        const plate = makeCanvas(out.width, out.height),
          ctx = plate.getContext("2d"),
          d = ctx.createImageData(out.width, out.height),
          offset = out.registration[i];
        for (let y = 0; y < out.height; y++)
          for (let x = 0; x < out.width; x++) {
            const xx = x - offset[0],
              yy = y - offset[1];
            if (xx >= 0 && yy >= 0 && xx < out.width && yy < out.height)
              d.data[(y * out.width + x) * 4 + 3] = Math.min(
                255,
                (out.plates[i][yy * out.width + xx] * ink.density) / 100,
              );
          }
        ctx.putImageData(d, 0, 0);
        const name = "ink-" + (i + 1) + ".png";
        zip.add(
          name,
          new Uint8Array(await (await canvasBlob(plate)).arrayBuffer()),
        );
        records.push({ file: name, ...ink, registration: offset });
      }
      zip.add(
        "recipe.ditherrecipe",
        new TextEncoder().encode(
          JSON.stringify(
            {
              format: "jago-dither-recipe",
              version: 1,
              name: sourceName.slice(0, 70),
              settings,
            },
            null,
            2,
          ),
        ),
      );
      zip.add(
        "manifest.json",
        new TextEncoder().encode(
          JSON.stringify(
            {
              format: "jago-layered-ink-kit",
              version: 1,
              width: out.width,
              height: out.height,
              paper: r.paper,
              seed: r.seed,
              screen: r.screen,
              phase,
              plates: records,
              notes:
                "Black alpha coverage masks at proof size. Density and registration are baked into masks. Colour proof includes paper texture and after-print overlays; masks contain only the printing inks. RGB creative preview, not a calibrated press profile.",
            },
            null,
            2,
          ),
        ),
      );
      download(zip.finish(), fileName("-ink-plates.zip"));
      $("benchStatus").textContent = "Ink plates, a colour proof and the recipe are in the ZIP.";
    } catch (e) {
      $("benchStatus").textContent = e.message;
    } finally {
      syncBench();
    }
  }
  pressButton.onclick = () =>
    opts.riso.enabled && opts.studio.optics.inkStage === 'integrated' ? exportPlates() : pressKitDialog();
  $('benchPlates').onclick = exportPlates;
  window.JagoDitherBench = { open: () => showTab('bench'), change, exportPlates, recipes };
})();
