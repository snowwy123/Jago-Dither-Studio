// SPDX-License-Identifier: MIT
// Connects the controls in shell.html to the project settings.
// data-set="path" names one setting; data-scale shows a 0–1 setting as a percentage;
// data-for="tag" shows a control only while one of its tags applies.
(() => {
  'use strict';
  const { all } = JagoLook;
  const usual = Dither.settings({}),
    from = (path, root) => path.split('.').reduce((at, key) => at?.[key], root);
  // Older projects can leave out newer settings; those show their usual value.
  const read = (path) => from(path, opts) ?? from(path, usual) ?? from(path.replace('inks.3.', 'inks.2.'), usual);
  // Each part of the project validates its own settings, so one change always takes one route.
  function put(path, value, record = true) {
    if (busy) return;
    const [area, ...rest] = path.split('.');
    if (area === 'riso')
      return JagoDitherBench.change((riso) => {
        const last = rest.pop();
        rest.reduce((at, key) => at[key], riso)[last] = value;
      }, record);
    if (path.startsWith('studio.optics.')) return JagoDitherLook.apply({ [rest[1]]: value }, record);
    if (area === 'studio') return JagoDitherStudio.set({ [rest[0]]: value }, record);
    const next = { ...opts, [path]: value };
    // Letters start bold enough to read; older projects keep the weight they were saved with.
    if (path === 'method' && value === 'ascii' && opts.method !== 'ascii' && !opts.asciiWeight && !opts.asciiTint)
      Object.assign(next, { asciiWeight: 70, asciiTint: 45 });
    if (path === 'method')
      next.studio = {
        ...opts.studio,
        optics: { ...opts.studio.optics, printGroup: JagoDitherLook.groupFor(value) }
      };
    opts = Dither.settings(next);
    if (path === 'motion' && value === 'none') pause();
    if (record) remember();
    sync();
    requestPrint();
  }
  function valueOf(input) {
    if (input.type === 'checkbox') return input.checked;
    if (input.type !== 'number')
      return typeof read(input.dataset.set) === 'number' ? Number(input.value) : input.value;
    const step = Number(input.step) || 1,
      n = Number(input.value),
      whole = step >= 1 ? Math.round(n / step) * step : n;
    return Number((whole / Number(input.dataset.scale || 1)).toFixed(4));
  }
  const show = (input, value) =>
    input.type === 'number'
      ? String(Number((value * Number(input.dataset.scale || 1)).toFixed(3)))
      : value;
  const inputs = all('[data-set]');
  for (const input of inputs) {
    const path = input.dataset.set,
      live = ['number', 'color'].includes(input.type);
    const apply = (record) =>
      safe(() => {
        try {
          put(path, valueOf(input), record);
        } catch (error) {
          sync();
          throw error;
        }
      });
    if (path === 'chars')
      // Typing previews as soon as there are enough characters to print with.
      input.oninput = () => {
        const n = [...input.value].length;
        if (n >= 2 && n <= 16) apply(false);
      };
    else if (live) input.oninput = () => apply(false);
    input.onchange = () => {
      if (!live) return apply(true);
      if (valueOf(input) !== read(path)) apply(false);
      if (!busy) remember();
    };
  }

  // What is currently true about the print. shell.html uses these names in data-for.
  function tags() {
    const s = opts.studio,
      o = s.optics,
      print = s.family === 'print',
      integrated = print && opts.riso.enabled && o.inkStage === 'integrated',
      on = {
        print,
        integrated,
        classic: print && !integrated,
        screen: s.family === 'screen',
        characters: s.family === 'characters',
        marks: !['threshold', 'ascii'].includes(opts.method),
        ordered: Dither.patternMethods.includes(opts.method) || opts.duet !== 'off',
        halftone: JagoDitherLook.groupOf() === 'halftone',
        ascii: opts.method === 'ascii',
        tile: opts.method === 'custom' || opts.duet === 'custom',
        diffusion: Dither.diffusionMethods.includes(opts.method),
        duet: opts.duet !== 'off',
        mono: s.charColour === 'mono',
        map: opts.mapMode !== 'off',
        trio: opts.mapMode === 'trio',
        paused: !o.finishEnabled,
        quiet: o.protectShadows,
        halo: o.halationEnabled,
        scan: o.scanEnabled,
        roll: o.scanRoll,
        fringe: o.fringeEnabled,
        corners: o.vignetteEnabled,
        trails: o.trailsEnabled,
        surface: s.surface,
        moving: opts.motion !== 'none',
        ripple: opts.motion === 'ripple',
        temporal: opts.temporal !== 'none'
      };
    on[o.target] = true;
    return on;
  }
  const scoped = all('[data-for]');
  function refresh() {
    for (const input of inputs) {
      const value = read(input.dataset.set);
      if (input.type === 'checkbox') input.checked = !!value;
      else if (document.activeElement !== input || !/number|text/.test(input.type))
        input.value = show(input, value);
    }
    const on = tags();
    for (const e of scoped) e.hidden = !e.dataset.for.split(' ').some((tag) => on[tag]);
    JagoLook.syncSegments();
    JagoLook.fill();
  }
  const syncBefore = sync;
  sync = function () {
    syncBefore();
    refresh();
  };
  window.JagoDitherControls = { put, read, tags, refresh };
  sync();
})();
