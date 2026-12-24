// SPDX-License-Identifier: MIT
// Starting looks. Each returns a complete set of settings and keeps artwork, layers and timing.
const ditherLooks = (() => {
  'use strict';
  const keep = ['width', 'seconds', 'fps', 'transparent'];
  // Looks built from the classic print controls.
  const prints = {
    news: { method: 'floyd', cell: 2, contrast: 25, palette: inks.mono, motion: 'none' },
    green: { method: 'bayer4', cell: 4, palette: inks.moss, motion: 'crawl', amount: 8 },
    sea: { method: 'bayer8', cell: 3, palette: inks.sunset, motion: 'ripple', amount: 10 },
    type: { method: 'ascii', cell: 8, contrast: 20, asciiStretch: true, asciiWeight: 70, asciiTint: 45, palette: inks.blue, motion: 'breathe', amount: 10 },
    picnic: { method: 'diamonds', cell: 2, duet: 'lines', duetBalance: 48, duetSoftness: 40, palette: inks.moss, temporal: 'roll', temporalAmount: 8 },
    late: { method: 'weave', cell: 2, mapMode: 'trio', mapColours: ['#171d3c', '#bc5d90', '#ffda84'], bloom: 35, bloomRadius: 4, temporal: 'boil', temporalAmount: 5 },
    signal: { method: 'bayer8', cell: 2, palette: inks.blue, rowSlip: 7, rgbSplit: 6, scanlines: 18, effectSize: 10, animateEffects: true }
  };
  // Looks built from a treatment and its effects.
  const effects = {
    colourOnly: { family: 'screen', screenColumns: 96, screenGlow: 0.3, optics: { lightEnabled: true, protectShadows: true, maskEnabled: true, target: 'saturated', satLow: 0.12, satHigh: 0.5 } },
    quiet: { family: 'screen', method: 'bayer4', screenColumns: 96, screenGlow: 0.35, optics: { lightEnabled: true, protectShadows: true, cellLow: 0.04, cellHigh: 0.22, glowLow: 0.12, glowHigh: 0.45 } },
    glass: { family: 'screen', screenMask: 'slots', screenGlow: 0.4, optics: { lensEnabled: true, lensType: 'crt', lensAmount: 0.45, lightEnabled: true, protectShadows: true, finishEnabled: true, scanEnabled: true, scanStrength: 0.16 } },
    tape: { family: 'screen', screenGlow: 0.15, surface: true, ringing: 0.18, noise: 0.12, optics: { finishEnabled: true, fringeEnabled: true, fringe: 1.5 } },
    bent: { family: 'screen', screenGlow: 0.25, optics: { finishEnabled: true, scanEnabled: true, scanMode: 'bands', scanSpacing: 26, scanStrength: 0.26, scanRoll: true, fringeEnabled: true, fringe: 4 } },
    wide: { family: 'print', method: 'bayer4', optics: { printGroup: 'dither', lensEnabled: true, lensType: 'fisheye', lensAmount: 0.65 } },
    poster: { family: 'print', method: 'dots', cell: 2, optics: { printGroup: 'halftone' } },
    combined: { family: 'print', method: 'atkinson', optics: { printGroup: 'dither', textureEnabled: true, textureMethod: 'lines', textureStrength: 0.3, textureSize: 8 } },
    terminal: { family: 'characters', glyphScale: 1, letterWeight: 0.6, letterTint: 0.16, optics: { finishEnabled: true, scanEnabled: true, scanStrength: 0.25, scanSpacing: 3 } }
  };
  // Clean treatments, reset to their own defaults.
  const screen = (screenMask, screenColumns, screenGlow, screenGap, scan) => ({ family: 'screen', screenColumns, screenMask, screenGlow, screenGap, scan }),
    letters = (charColour, charPolarity, ink, background, charset) => ({ family: 'characters', columns: 70, glyphScale: 1, letterWeight: 0.7, letterTint: 0.4, charColour, charPolarity, ink, background, charset }),
    treatments = {
      clean: screen('rgb', 80, 0.12, 0.18, 0),
      crt: screen('rgb', 65, 0.5, 0.3, 0.2),
      slots: screen('slots', 65, 0.5, 0.3, 0),
      terminal: { ...letters('mono', 'light', '#bceba1', '#07131e', ' .:-=+*#%@'), letterWeight: 0.6, letterTint: 0.16 },
      type: letters('mono', 'dark', '#243342', '#faf2de', ' .,:;+=*#%@'),
      colour: letters('source', 'light', '#bceba1', '#07131e', ' .:-=+*#%@'),
      ink: {}
    };
  function make(id) {
    if (id.startsWith('studio-')) {
      const name = id.slice(7),
        values = treatments[name],
        riso =
          name === 'ink'
            ? { ...opts.riso, enabled: true, screen: 'crosshatch', inks: opts.riso.inks.map((ink, i) => ({ ...ink, enabled: i < 2 })) }
            : { ...opts.riso, enabled: false };
      return Dither.settings({ ...opts, riso, studio: { ...opts.studio, ...DitherStudio.defaults, overrides: [], ...values } });
    }
    if (prints[id])
      return Dither.settings({ ...Dither.defaults, ...Object.fromEntries(keep.map((k) => [k, opts[k]])), ...prints[id] });
    const { method, cell, optics, ...studio } = effects[id],
      next = copy(opts);
    next.riso.enabled = false;
    next.method = method || next.method;
    next.cell = cell || next.cell;
    next.studio = {
      ...DitherStudio.defaults,
      ...studio,
      optics: { ...DitherOptics.defaults, ...optics, memory: copy(opts.studio.optics.memory) }
    };
    return Dither.settings(next);
  }
  const groups = {
    Print: { news: 'Yesterday’s paper', poster: 'Dot poster', picnic: 'Two patterns', combined: 'Dither and lines', 'studio-ink': 'Crosshatch inks', wide: 'Fisheye print' },
    'Print that moves': { late: 'Last bus home', green: 'Pocket computer', sea: 'Wavy postcard', signal: 'Bad signal' },
    Screen: { 'studio-clean': 'Clean RGB', 'studio-crt': 'Soft phosphor', 'studio-slots': 'Bright slots', quiet: 'Colour from dark', colourOnly: 'Strong colours', glass: 'Curved glass', tape: 'Worn tape', bent: 'Rolling bands' },
    Type: { type: 'Typewriter', 'studio-type': 'Ink on paper', 'studio-terminal': 'Green terminal', terminal: 'Lined terminal', 'studio-colour': 'Colour letters' }
  };
  return { prints, effects, treatments, groups, make };
})();
