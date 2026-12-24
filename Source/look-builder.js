// SPDX-License-Identifier: MIT
// Print kinds and styles, effect switches, and the area an effect covers.
(() => {
  "use strict";
  const O = DitherOptics;
  function applyOpt(values, record = true) {
    const s = opts.studio,
      o = { ...s.optics, ...values };
    for (const [lo, hi] of [
      ["cellLow", "cellHigh"],
      ["glowLow", "glowHigh"],
      ["targetLow", "targetHigh"],
      ["satLow", "satHigh"],
    ]) {
      if (o[lo] >= o[hi]) {
        if (lo in values) o[hi] = Math.min(1, o[lo] + 0.02);
        else o[lo] = Math.max(0, o[hi] - 0.02);
      }
    }
    const family =
      values.inkStage === "integrated" && opts.riso.enabled
        ? "print"
        : s.family;
    if (values.inkStage === "integrated" && opts.riso.enabled)
      o.printGroup = "halftone";
    opts = Dither.settings({ ...opts, studio: { ...s, family, optics: o } });
    if (record) remember();
    sync();
    requestPrint();
  }
  function lightConfigured() {
    const s = opts.studio,
      o = s.optics;
    return (
      (s.family === "screen" && s.screenGlow > 0) ||
      (o.protectShadows && s.family === "screen") ||
      o.halationEnabled
    );
  }
  function finishConfigured() {
    const s = opts.studio,
      o = s.optics;
    return (
      o.scanEnabled ||
      o.fringeEnabled ||
      o.vignetteEnabled ||
      o.trailsEnabled ||
      (s.surface && (s.sharpen || s.ringing || s.scan || s.noise)) ||
      opts.rowSlip ||
      opts.blockShift ||
      opts.rgbSplit ||
      opts.bloom ||
      opts.scanlines ||
      opts.vignette ||
      opts.solarize
    );
  }
  function stageOn(key) {
    const o = opts.studio.optics;
    if (key === "inks")
      return (
        opts.riso.enabled && (o.inkStage === "after" || o.treatmentEnabled)
      );
    if (key === "warpEnabled")
      return o.warpEnabled && opts.studio.warp !== "off";
    if (key === "lightEnabled") return o.lightEnabled && lightConfigured();
    if (key === "finishEnabled") return o.finishEnabled && finishConfigured();
    return o[key];
  }
  for (const key of ["treatmentEnabled", "textureEnabled", "inks", "warpEnabled", "lightEnabled", "lensEnabled", "finishEnabled"]) {
    const toggle = $("lookStage_" + key);
    toggle.onchange = () =>
      safe(() => {
        if (busy) return;
        const on = toggle.checked;
        if (key === "inks") {
          // Inks start over the print, so turning them on never replaces it.
          opts = Dither.settings({ ...opts, riso: { ...opts.riso, enabled: on } });
          applyOpt(on ? { inkStage: "after" } : {});
        } else if (key === "warpEnabled" && on && opts.studio.warp === "off") {
          opts = Dither.settings({ ...opts, studio: { ...opts.studio, warp: "wave" } });
          applyOpt({ warpEnabled: true });
        } else if (key === "lightEnabled" && on && !lightConfigured()) applyOpt({ lightEnabled: true, halationEnabled: true });
        else if (key === "finishEnabled" && on && !finishConfigured()) applyOpt({ finishEnabled: true, scanEnabled: true });
        else applyOpt({ [key]: on });
      });
    // The switch sits in a heading that also opens its card. Turning it on shows its settings.
    toggle.addEventListener("change", () => {
      const card = toggle.closest("details");
      if (card && toggle.checked) card.open = true;
    });
  }
  // Friendly names first; the traditional name is in the title.
  const styles = {
    dither: {
      bayer4: ["Classic", "Ordered, Bayer 4"], atkinson: ["Soft scatter", "Atkinson"], floyd: ["Detailed", "Floyd–Steinberg"],
      bluenoise: ["Even sand", "Blue noise, void and cluster"], hilbert: ["Wandering", "Riemersma, along a Hilbert path"], fan: ["Fine drift", "Shiau–Fan"],
      bayer2: ["Bold checks", "Ordered, Bayer 2"], bayer8: ["Fine checks", "Ordered, Bayer 8"], grain: ["Grain", "Fixed random grain"],
      bayer16: ["Finest checks", "Ordered, Bayer 16"], burkes: ["Wide scatter", "Burkes"], sierra: ["Light scatter", "Sierra Lite"],
      sierra3: ["Woven scatter", "Sierra"], jjn: ["Open scatter", "Jarvis–Judice–Ninke"], stucki: ["Crumbs", "Stucki"],
      dotdiffusion: ["Clustered scatter", "Knuth dot diffusion"], stipple: ["Stipple", "Scattered pen dots"],
      threshold: ["Cut paper", "Threshold, no pattern"], ascii: ["Typewriter", "Characters"], custom: ["Your tile", "A tile you paint"]
    },
    halftone: {
      dots: ["Dots", "Round halftone"], ellipse: ["Ovals", "Elliptical halftone"], lines: ["Lines", "Diagonal hatch"],
      crosshatch: ["Crosshatch", "Two crossing hatches"], diamonds: ["Diamonds", "Argyle"], rings: ["Rings", "Concentric bands"],
      weave: ["Weave", "Woven cloth"], bricks: ["Bricks", "Staggered rows"], zigzag: ["Zigzag", "Chevrons"],
      scales: ["Scales", "Fish scales"], sparkles: ["Sparkles", "Small crosses"], maze: ["Maze", "Horizontal and vertical blocks"],
      waves: ["Waves", "Engraved wavy lines"], spiral: ["Spiral", "One winding line"], hexagons: ["Honeycomb", "Hexagonal dots"],
      crackle: ["Crackle", "Cracked glaze"], scanlines: ["Scan lines", "Horizontal rows"]
    }
  };
  const groupFor = (method) => (styles.halftone[method] ? "halftone" : "dither");
  let moreStyles = false;
  const styleButtons = Object.entries(styles).flatMap(([group, list]) =>
    Object.entries(list).map(([method, [label, title]]) => {
      const b = JagoLook.pick(label, null, 84, 84);
      b.title = title;
      b.dataset.styleGroup = group;
      b.dataset.method = method;
      b.onclick = () => safe(() => busy || JagoDitherControls.put("method", method));
      $("method").append(new Option(label, method));
      return { b, canvas: b.firstChild, method, group };
    }),
  );
  $("lookStyles").append(...styleButtons.map((s) => s.b));
  $("moreStyles").onclick = () => {
    moreStyles = !moreStyles;
    syncStyles();
  };
  function syncStyles() {
    const group = groupOf(),
      list = Object.keys(styles[group] || {}),
      shown = moreStyles ? list : list.slice(0, 6);
    if (list.includes(opts.method) && !shown.includes(opts.method)) shown[5] = opts.method;
    for (const { b, method, group: g } of styleButtons) {
      b.hidden = g !== group || !shown.includes(method);
      b.setAttribute("aria-pressed", String(opts.method === method));
    }
    $("moreStyles").textContent = moreStyles ? "Fewer styles" : list.length - 6 + " more styles";
    $("moreStyles").setAttribute("aria-expanded", String(moreStyles));
  }
  const families = [...document.querySelectorAll("[data-look-family]")];
  for (const b of families) b.onclick = () => safe(() => chooseFamily(b.dataset.lookFamily));
  function groupOf() {
    const s = opts.studio,
      o = s.optics;
    if (s.family !== "print") return s.family;
    return o.printGroup !== "auto" ? o.printGroup : groupFor(opts.method);
  }
  function chooseFamily(id) {
    if (busy) return;
    const previous = groupOf(),
      o = copy(opts.studio.optics);
    if (
      ["dither", "halftone"].includes(previous) &&
      !(opts.riso.enabled && o.inkStage === "integrated")
    )
      o.memory[previous] = {
        method: opts.method,
        cell: opts.cell,
        patternScale: opts.patternScale,
        patternAngle: opts.patternAngle,
      };
    const next = { ...opts, studio: { ...opts.studio, optics: o } };
    if (["dither", "halftone"].includes(id)) {
      Object.assign(next, o.memory[id]);
      next.studio.family = "print";
      o.printGroup = id;
    } else next.studio.family = id;
    if (id === "characters" && previous !== id && !next.studio.letterWeight && !next.studio.letterTint)
      Object.assign(next.studio, { letterWeight: 0.7, letterTint: 0.4, glyphScale: 1 });
    if (opts.riso.enabled) o.inkStage = "after";
    opts = Dither.settings(next);
    remember();
    sync();
    requestPrint();
  }
  const oldSync = sync;
  sync = function () {
    oldSync();
    const o = opts.studio.optics;
    for (const key of ["treatmentEnabled", "textureEnabled", "inks", "warpEnabled", "lightEnabled", "lensEnabled", "finishEnabled"])
      $("lookStage_" + key).checked = !!stageOn(key);
    const group = groupOf();
    for (const b of families) b.setAttribute("aria-pressed", String(b.dataset.lookFamily === group));
    if (styles[group]) syncStyles();
    $("lookPicked").replaceChildren(
      ...o.picked.map((colour) => {
        const b = document.createElement("button");
        b.className = "swatch-tag";
        b.style.setProperty("--c", colour);
        b.textContent = colour + " ×";
        b.title = "Remove " + colour;
        b.onclick = () => applyOpt({ picked: opts.studio.optics.picked.filter((c) => c !== colour) });
        return b;
      }),
    );
  };
  // Older names for parts of the look, still used by the suite and by tests.
  const places = { treat: ["print"], colour: ["ink"], inks: ["ink", "inksCard"], light: ["fx", "fxLight"], lens: ["fx", "fxLens"], finish: ["fx", "fxFinish"], texture: ["fx", "fxTexture"], warp: ["fx", "studioWarp"] };
  function open(id) {
    const [tab, card] = places[id];
    showTab(tab);
    if (!card) return;
    $(card).open = true;
    $(card).scrollIntoView({ block: "nearest" });
  }
  const oldTab = showTab;
  showTab = function (id) {
    if (id === "bench") return open("inks");
    oldTab(id);
  };
  let picking = false;
  $("lookAddPick").onclick = () => {
    if (busy) return;
    const colour = $("lookPickColour").value;
    if (opts.studio.optics.picked.length >= 16)
      return toast("Keep up to 16 picked colours.");
    applyOpt({ picked: [...new Set([...opts.studio.optics.picked, colour])] });
  };
  $("lookPickOriginal").onclick = () => {
    picking = !picking;
    $("lookPickOriginal").textContent = picking
      ? "Picking…"
      : "Pick from picture";
    $("viewMode").value = "original";
    drawOriginal(phase);
    syncCompare();
  };
  original.addEventListener(
    "pointerdown",
    (e) => {
      if (!picking) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const rect = original.getBoundingClientRect(),
        c = compose(phase),
        x = Math.min(
          c.width - 1,
          Math.max(
            0,
            Math.floor(((e.clientX - rect.left) / rect.width) * c.width),
          ),
        ),
        y = Math.min(
          c.height - 1,
          Math.max(
            0,
            Math.floor(((e.clientY - rect.top) / rect.height) * c.height),
          ),
        ),
        d = c.getContext("2d").getImageData(x, y, 1, 1).data;
      $("lookPickColour").value =
        "#" +
        Array.from(d.slice(0, 3))
          .map((v) => v.toString(16).padStart(2, "0"))
          .join("");
      $("lookAddPick").click();
      picking = false;
      $("lookPickOriginal").textContent = "Pick from picture";
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && picking) {
      picking = false;
      $("lookPickOriginal").textContent = "Pick from picture";
    }
  });
  const baseOriginal = drawOriginal;
  drawOriginal = function (t = phase) {
    baseOriginal(t);
    if (!$("lookMaskPreview").checked) return;
    const c = compose(t),
      small = OImage(c, 320),
      weights = O.mask(small, opts.studio.optics),
      guide = makeCanvas(small.width, small.height),
      ctx = guide.getContext("2d"),
      data = ctx.createImageData(small.width, small.height);
    for (let i = 0; i < weights.length; i++)
      data.data.set([50, 220, 150, Math.round(weights[i] * 140)], i * 4);
    ctx.putImageData(data, 0, 0);
    original
      .getContext("2d")
      .drawImage(guide, 0, 0, original.width, original.height);
  };
  function OImage(c, edge = 720) {
    return DitherStudio.resized(pixelsOf(c), edge);
  }
  $("lookMaskPreview").onchange = () => {
    $("viewMode").value = "original";
    drawOriginal(phase);
    syncCompare();
  };
  async function paintDialog() {
    if (busy) return;
    pause();
    const owner = scene,
      ownerKey = renderSceneKey(),
      settings = copy(opts),
      at = phase,
      saved = copy(opts.studio.optics),
      stamps = copy(saved.paint),
      c = compose(phase),
      dlg = document.createElement("dialog");
    const previewSettings=copy(settings);previewSettings.studio.optics.maskEnabled=false;
    const preview = await callWorker({
        type: "render",
        source: pixelsOf(c),
        opts: {
          ...settings,
          studio: {
            ...settings.studio,
            optics: { ...saved, maskEnabled: false },
          },
        },
        phase: at,
        context: JagoDitherStudio.contextAt(at, previewSettings),
      }),
      previewCanvas = makeCanvas(1, 1);
    paintOutput(previewCanvas, preview, 1, at);
    if (
      scene !== owner ||
      renderSceneKey() !== ownerKey ||
      JSON.stringify(opts) !== JSON.stringify(settings)
    )
      throw Error(
        "The project changed while preparing the mask. Open it again.",
      );
    const source = OImage(previewCanvas);
    dlg.className = "look-mask-dialog";
    dlg.innerHTML =
      '<button class="close close-dialog" aria-label="Cancel">×</button><h2>Paint the area</h2><p>The look stays inside the green. The green itself is only a guide.</p><div class="row brush"><label>Brush<select data-tool><option value="1">Paint</option><option value="-1">Erase</option></select></label><label>Size<input data-size type="range" min=".01" max=".3" step=".01" value=".08"></label><label>Softness<input data-soft type="range" min="0" max="1" step=".05" value=".5"></label></div><div class="look-mask-scroll"></div><div class="row"><button data-stroke-undo>Undo stroke</button><button data-clear>Clear</button><button data-apply class="primary">Apply</button><button data-cancel>Cancel</button></div>';
    const canvas = makeCanvas(source.width, source.height),
      ctx = canvas.getContext("2d");
    const strokeHistory=[];
    let lastStamp=null;
    const checkpoint=()=>{strokeHistory.push(copy(stamps));if(strokeHistory.length>24)strokeHistory.shift();};
    let drawing = false,
      pending = false;
    function draw() {
      pending = false;
      ctx.putImageData(
        new ImageData(source.data, source.width, source.height),
        0,
        0,
      );
      const weights = O.paintMask(source.width, source.height, stamps),
        data = ctx.createImageData(source.width, source.height);
      for (let i = 0; i < weights.length; i++)
        data.data.set([50, 220, 150, weights[i] * 150], i * 4);
      const overlay = makeCanvas(source.width, source.height);
      overlay.getContext("2d").putImageData(data, 0, 0);
      ctx.drawImage(overlay, 0, 0);
    }
    function stamp(e) {
      if (stamps.length >= 2048)
        return toast(
          "This mask has 2048 brush stamps. Clear it or apply the current mask.",
        );
      const rect = canvas.getBoundingClientRect();
      const point={x:Math.max(0,Math.min(1,(e.clientX-rect.left)/rect.width)),y:Math.max(0,Math.min(1,(e.clientY-rect.top)/rect.height))},r=+dlg.querySelector('[data-size]').value;
      const distance=lastStamp?Math.hypot((point.x-lastStamp.x)*source.width,(point.y-lastStamp.y)*source.height)/Math.min(source.width,source.height):0;
      const steps=lastStamp?Math.max(1,Math.ceil(distance/Math.max(.002,r*.35))):1;
      for(let n=1;n<=steps&&stamps.length<2048;n++)stamps.push({x:lastStamp?lastStamp.x+(point.x-lastStamp.x)*n/steps:point.x,y:lastStamp?lastStamp.y+(point.y-lastStamp.y)*n/steps:point.y,r,softness:+dlg.querySelector('[data-soft]').value,amount:+dlg.querySelector('[data-tool]').value});
      lastStamp=point;
      if (!pending) {
        pending = true;
        requestAnimationFrame(draw);
      }
    }
    canvas.onpointerdown = (e) => {
      if(e.button!==0)return;checkpoint();lastStamp=null;
      drawing = true;
      canvas.setPointerCapture(e.pointerId);
      stamp(e);
    };
    canvas.onpointermove = (e) => {
      if (drawing) stamp(e);
    };
    canvas.onpointerup = canvas.onpointercancel = () => {drawing=false;lastStamp=null;};
    dlg.querySelector(".look-mask-scroll").append(canvas);
    const close = () => {
      dlg.close();
      dlg.remove();
    };
    dlg.querySelector(".close").onclick = dlg.querySelector(
      "[data-cancel]",
    ).onclick = close;
    dlg.oncancel = (e) => {
      e.preventDefault();
      close();
    };
    dlg.querySelector("[data-stroke-undo]").onclick=()=>{const previous=strokeHistory.pop();if(previous){stamps.splice(0,stamps.length,...previous);lastStamp=null;draw();}};
    dlg.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();e.stopPropagation();dlg.querySelector("[data-stroke-undo]").click();}});
    dlg.querySelector("[data-clear]").onclick = () => {
      checkpoint();stamps.length = 0;
      draw();
    };
    dlg.querySelector("[data-apply]").onclick = () =>
      safe(() => {
        if (
          scene !== owner ||
          renderSceneKey() !== ownerKey ||
          JSON.stringify(opts.studio.optics) !== JSON.stringify(saved)
        )
          throw Error("The project changed. Reopen the mask.");
        applyOpt({ paint: stamps, target: "painted", maskEnabled: true });
        $("lookMaskPreview").checked = false;
        $("viewMode").value = "result";
        syncCompare();
        close();
      });
    document.body.append(dlg);
    dlg.showModal();
    draw();
  }
  $("lookPaintMask").onclick = () => safe(paintDialog);
  function start(id) {
    if (busy) return;
    pause();
    closeInk();
    opts = ditherLooks.make(id);
    remember();
    sync();
    requestPrint();
  }
  // Every style drawn by the real engine on the same shaded ball.
  async function thumbnails(only) {
    const size = 320,
      source = { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) };
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = (x - 160) / 62,
          v = (y - 156) / 62,
          d = u * u + v * v,
          light = d < 1 ? Math.max(0.03, (-0.5 * u - 0.55 * v + 0.67 * Math.sqrt(1 - d)) * 1.02) : 0.93 - 0.55 * Math.max(0, 1 - Math.hypot((x - 172) / 66, (y - 222) / 15)),
          tone = Math.round(255 * light);
        source.data.set([tone, tone, tone, 255], (y * size + x) * 4);
      }
    for (const { canvas, method } of styleButtons) {
      if (only && method !== only) continue;
      const settings = Dither.settings({ width: size, method, cell: method === "ascii" ? 6 : groupFor(method) === "halftone" ? 2 : 3, contrast: 0, palette: ["#14252b", "#ffecc4"], tile: opts.tile, chars: opts.chars, asciiWeight: 70, asciiTint: 45 }),
        out = await callWorker({ type: "render", source, opts: settings, phase: 0, context: {} }),
        full = makeCanvas(1, 1),
        g = canvas.getContext("2d");
      paintOutput(full, out, 1);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingEnabled = false;
      g.drawImage(full, -76, -76);
    }
  }
  window.JagoDitherLook = { open, apply: applyOpt, chooseFamily, groupOf, groupFor, stageOn, paintDialog, recipes: ditherLooks.effects, start, styleName: (m) => (styles.dither[m] || styles.halftone[m])[0], thumbnails };
  safe(thumbnails);
})();
