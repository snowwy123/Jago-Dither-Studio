// SPDX-License-Identifier: MIT
// Screen, character and shared finishing controls. Project state remains in opts.studio.
(() => {
  "use strict";
  function set(values, record = true) {
    opts = Dither.settings({
      ...opts,
      riso:
        values.family && values.family !== "print"
          ? { ...opts.riso, enabled: false }
          : opts.riso,
      studio: { ...opts.studio, ...values },
    });
    if (record) remember();
    sync();
    requestPrint();
  }
  const oldSync = sync;
  sync = function () {
    oldSync();
    const s = opts.studio;
    if (s.family !== "print" && selectivePicking) $("selectivePick").click();
    const horizontalPixels =
        (opts.width * scene.width) / Math.max(scene.width, scene.height),
      pitch = horizontalPixels / s.screenColumns;
    $("screenHint").textContent =
      pitch < 4
        ? "Each cell is under 4 px wide. Use fewer columns or a higher print resolution to see its stripes."
        : "Each cell is about " + pitch.toFixed(1) + " px wide.";
    const paletteTreatment =
      s.family === "print" ||
      (s.family === "screen" && s.screenColour === "palette") ||
      (s.family === "characters" && s.charColour === "palette");
    const integrated = opts.riso.enabled && s.optics.inkStage === "integrated";
    $("studio_paletteMode").disabled = integrated || opts.mapMode !== "off" || !paletteTreatment;
    $("studio_paletteMode").title = $("studio_paletteMode").disabled ? "Only used while your inks colour the print." : "";
    $("analyseClipPalette").disabled = integrated;
  };
  // Atlases stay out of projects and are cached by marks, never by frame or phase.
  const atlasCache = new Map();
  async function atlasFor(settings) {
    const marks = [
      ...new Set([
        ...DitherStudio.graphemes(settings.studio.charset),
        ...settings.studio.overrides.map((c) => c.ch),
        ...Array.from(settings.chars),
      ]),
    ];
    if (marks.length > 256)
      throw Error("Use at most 256 different edited character marks.");
    const weight = settings.studio.family === "characters" ? settings.studio.letterWeight : settings.asciiWeight / 100,
      key = weight + "\u0002" + marks.join("\u0001");
    if (atlasCache.has(key)) return atlasCache.get(key);
    const font = Math.round(28 + 12 * weight) + "px JagoPlex";
    await document.fonts.load(font);
    const canvas = makeCanvas(24, 40),
      ctx = canvas.getContext("2d", { willReadFrequently: true }),
      glyphs = {};
    for (const ch of marks) {
      ctx.clearRect(0, 0, 24, 40);
      ctx.fillStyle = "#fff";
      ctx.font = font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ch, 12, 20);
      if (weight) {
        ctx.strokeStyle = "#fff";
        ctx.lineJoin = "round";
        ctx.lineWidth = 3.2 * weight;
        ctx.strokeText(ch, 12, 20);
      }
      const pixels = ctx.getImageData(0, 0, 24, 40).data,
        mask = new Uint8Array(960);
      let sum = 0;
      for (let i = 0; i < 960; i++) {
        mask[i] = pixels[i * 4 + 3];
        sum += mask[i];
      }
      glyphs[ch] = { mask, density: sum / (960 * 255) };
    }
    const atlas = { width: 24, height: 40, glyphs };
    if (atlasCache.size >= 6) atlasCache.delete(atlasCache.keys().next().value);
    atlasCache.set(key, atlas);
    return atlas;
  }
  const workerCall = callWorker;
  callWorker = async function (data) {
    if (data.type !== "render") return workerCall(data);
    const s = Dither.settings(data.opts),
      context = data.context
        ? { ...data.context }
        : contextAt(data.phase || 0, s);
    if (
      s.studio.family === "characters" ||
      (s.method === "ascii" &&
        (DitherOptics.active(s.studio.optics,s.studio,s.riso.enabled) || s.studio.warp !== "off" ||
          s.studio.sharpen ||
          s.studio.scan ||
          s.studio.noise))
    )
      context.atlas = await atlasFor(s);
    return workerCall({ ...data, opts: s, context });
  };
  // Supply exact neighbouring source frames at the render call site, so queued jobs
  // and candidate previews never accidentally sample a later live scene.
  window.JagoDitherStudio = { atlasFor, set };
  function contextAt(t, settings) {
    const s = settings.studio,
      result = {};
    if (s.temporalBlend)
      result.previousSource = pixelsOf(
        compose(
          Math.max(
            0,
            t - 1 / Math.max(1, Math.round(settings.seconds * settings.fps)),
          ),
        ),
      );
    if(s.optics.finishEnabled&&s.optics.trailsEnabled&&s.optics.trails){result.trailPhase=((t-1/Math.max(1,Math.round(settings.seconds*settings.fps)))%1+1)%1;result.trailSource=pixelsOf(compose(result.trailPhase));}
    if (s.seamBlend) result.seamSource = pixelsOf(compose(0));
    return result;
  }
  window.JagoDitherStudio.contextAt = contextAt;
  let audioSrc = "";
  const audioSync = sync;
  sync = function () {
    audioSync();
    const src = scene.clipAudio?.src || "";
    if (src !== audioSrc) {
      $("clipSoundtrack").pause();
      $("clipSoundtrack").src = src;
      audioSrc = src;
    }
    $("clipAudioTools").hidden = !src;
    $("clipExportAudioField").hidden = !src || !["mp4", "webm"].includes($("exportFormat").value);
    $("clipRemoveAudio").disabled = busy;
  };
  $("clipRemoveAudio").onclick = () => {
    if (busy) return;
    pause();
    delete scene.clipAudio;
    remember();
    sync();
  };
  const basePause = pause;
  pause = function () {
    basePause();
    $("clipSoundtrack").pause();
  };
  const basePlay = togglePlay;
  togglePlay = function () {
    basePlay();
    if (playing && scene.clipAudio && $("clipPreviewAudio").checked) {
      const audio = $("clipSoundtrack");
      audio.currentTime = Math.min(
        phase * opts.seconds,
        scene.clipAudio.seconds,
      );
      audio
        .play()
        .catch(() =>
          toast(
            "Press Play on the sound control once to allow sound here.",
          ),
        );
    }
  };
  $("playBtn").onclick = togglePlay;
  $("clipPreviewAudio").onchange = () => {
    if (!$("clipPreviewAudio").checked) $("clipSoundtrack").pause();
  };
  const baseTick = tick;
  tick = function (now) {
    baseTick(now);
    const audio = $("clipSoundtrack");
    if (
      playing &&
      scene.clipAudio &&
      $("clipPreviewAudio").checked &&
      !busy &&
      !document.hidden
    ) {
      const t = phase * opts.seconds;
      if (t >= scene.clipAudio.seconds) {
        if (!audio.paused) audio.pause();
      } else {
        if (Math.abs(audio.currentTime - t) > 0.2) audio.currentTime = t;
        if (audio.paused) audio.play().catch(() => {});
      }
    } else if (!audio.paused && playing) audio.pause();
  };
  async function currentGrid(generated = false) {
    if(window.JagoDitherLayers?.active())throw Error("Layers with their own look can only export as pictures or video. Set them back to The whole look for text.");
    const settings = copy(opts),
      t = phase,
      source = pixelsOf(compose(t));
    if (generated) settings.studio.overrides = [];
    const out = await callWorker({
      type: "render",
      source,
      opts: settings,
      phase: t,
      context: contextAt(t, settings),
    });
    if (!out.characterGrid)
      throw Error("Choose Type in Print first.");
    return out.characterGrid;
  }
  const escapeXML = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&apos;",
        })[c],
    );
  async function exportGrid(type) {
    const g = await currentGrid(),
      rows = Array.from({ length: g.rows }, (_, y) =>
        g.glyphs.slice(y * g.columns, (y + 1) * g.columns).join(""),
      );
    let body, mime;
    if (type === "txt") {
      body = rows.join("\n");
      mime = "text/plain;charset=utf-8";
    } else if (type === "json") {
      body = JSON.stringify(
        { format: "jago-character-grid", version: 1, ...g },
        null,
        2,
      );
      mime = "application/json";
    } else {
      const font = document
        .querySelector("style")
        .textContent.match(/data:font\/ttf;base64,[A-Za-z0-9+/=]+/)[0];
      body =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${g.width}" height="${g.height}" viewBox="0 0 ${g.width} ${g.height}"><defs><style>@font-face{font-family:JagoPlex;src:url(${font})}</style></defs>` +
        (g.transparent
          ? ""
          : `<rect width="100%" height="100%" fill="${g.background}"/>`);
      for (let y = 0; y < g.rows; y++)
        for (let x = 0; x < g.columns; x++) {
          const i = y * g.columns + x;
          if (g.glyphs[i] === " ") continue;
          body += `<text x="${(x + 0.5) * g.cellWidth}" y="${(y + 0.5) * g.cellHeight}" font-family="JagoPlex,monospace" font-size="${g.cellHeight * 0.7 * g.scale}" text-anchor="middle" dominant-baseline="central" fill="rgb(${g.colours[i].map(Math.round).join(",")})" opacity="${g.transparent ? g.alpha[i] / 255 : 1}">${escapeXML(g.glyphs[i])}</text>`;
        }
      body += "<metadata>" + escapeXML(studioFontNotice) + "</metadata></svg>";
      mime = "image/svg+xml";
    }
    download(new Blob([body], { type: mime }), fileName("-characters." + type));
  }
  const baseExport = exportPrint;
  exportPrint = async function () {
    if (
      $("exportFormat").value === "text" &&
      opts.studio.family === "characters"
    ) {
      await exportGrid("txt");
      return;
    }
    return baseExport();
  };
  $("doExport").onclick = () => safe(exportPrint);
  for (const type of ["TXT", "SVG", "JSON"])
    $("character" + type).onclick = () =>
      safe(() => exportGrid(type.toLowerCase()));
  $("clearCharacterCells").onclick = () => {
    if (!busy) set({ overrides: [] });
  };
  $("editCharacterGrid").onclick = () =>
    safe(async () => {
      pause();
      const owner = scene,
        original = copy(opts),
        grid = await currentGrid(true),
        dialog = document.createElement("dialog");
      dialog.className = "character-editor";
      dialog.innerHTML =
        '<button class="close close-dialog" aria-label="Close">×</button><h2>Edit letters</h2><p>Click or drag to paint a character. Right-click brings the original back.</p><label>Paint with<input id="paintCharacter" value="#" maxlength="12"></label><div class="character-scroll"></div><div class="row"><button class="primary" data-apply>Apply edits</button><button data-cancel>Cancel</button></div>';
      const canvas = makeCanvas(grid.columns * 12, grid.rows * 18),
        ctx = canvas.getContext("2d"),
        edits = new Map(
          original.studio.overrides.map((c) => [c.y * grid.columns + c.x, c]),
        );
      function draw() {
        ctx.fillStyle = grid.background;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = "14px JagoPlex";
        ctx.textBaseline = "middle";
        ctx.textAlign = "center";
        for (let i = 0; i < grid.glyphs.length; i++) {
          ctx.fillStyle =
            "rgb(" + grid.colours[i].map(Math.round).join(",") + ")";
          ctx.fillText(
            edits.get(i)?.ch ?? grid.glyphs[i],
            ((i % grid.columns) + 0.5) * 12,
            (Math.floor(i / grid.columns) + 0.5) * 18,
          );
        }
      }
      let drawing = false,
        erase = false;
      function paint(e) {
        const b = canvas.getBoundingClientRect(),
          x = Math.floor(((e.clientX - b.left) / b.width) * grid.columns),
          y = Math.floor(((e.clientY - b.top) / b.height) * grid.rows);
        if (x < 0 || y < 0 || x >= grid.columns || y >= grid.rows) return;
        const k = y * grid.columns + x;
        if (erase) edits.delete(k);
        else {
          const ch = DitherStudio.graphemes(
            dialog.querySelector("input").value,
          )[0];
          if (!ch || /[\r\n\t]/.test(ch)) return;
          if (edits.size >= 2048 && !edits.has(k))
            return toast("This grid supports 2048 edited cells.");
          edits.set(k, { x, y, ch });
        }
        draw();
      }
      canvas.onpointerdown = (e) => {
        drawing = true;
        erase = e.button === 2;
        canvas.setPointerCapture(e.pointerId);
        paint(e);
      };
      canvas.onpointermove = (e) => {
        if (drawing) paint(e);
      };
      canvas.onpointerup = () => (drawing = false);
      canvas.onpointercancel = () => (drawing = false);
      canvas.oncontextmenu = (e) => e.preventDefault();
      dialog.querySelector(".character-scroll").append(canvas);
      const close = () => {
        dialog.close();
        dialog.remove();
      };
      dialog.querySelector(".close").onclick = dialog.querySelector(
        "[data-cancel]",
      ).onclick = close;
      dialog.oncancel = (e) => {
        e.preventDefault();
        close();
      };
      dialog.querySelector("[data-apply]").onclick = () =>
        safe(() => {
          if (
            scene !== owner ||
            JSON.stringify(opts) !== JSON.stringify(original)
          )
            throw Error("The project changed. Reopen the grid.");
          set({ overrides: [...edits.values()] });
          close();
        });
      document.body.append(dialog);
      dialog.showModal();
      draw();
    });
  $("analyseClipPalette").onclick = () =>
    safe(async () => {
      if (busy) return;
      pause();
      const owner = scene,
        snapshot = JSON.stringify(scene),
        settings = copy(opts),
        frames = [];
      for (let i = 0; i < 8; i++) {
        frames.push(DitherStudio.resized(pixelsOf(compose(i / 8)), 64));
        await new Promise((r) => setTimeout(r, 0));
        if (scene !== owner || JSON.stringify(scene) !== snapshot)
          throw Error("Project changed; palette analysis cancelled.");
      }
      const data = new Uint8ClampedArray(
        frames.reduce((n, f) => n + f.data.length, 0),
      );
      let at = 0;
      for (const f of frames) {
        data.set(f.data, at);
        at += f.data.length;
      }
      const palette = DitherStudio.palette(
        { data },
        Math.round(settings.studio.paletteCount),
      );
      if (JSON.stringify(opts) !== JSON.stringify(settings))
        throw Error("Settings changed; palette analysis cancelled.");
      opts = Dither.settings({
        ...opts,
        palette,
        studio: { ...opts.studio, paletteMode: "locked" },
      });
      remember();
      sync();
      requestPrint();
      toast(
        "Inks found across the whole loop. Change them in Colour.",
      );
    });
  $("inspectLoopSeam").onclick = () =>
    safe(async () => {
      if (busy) return;
      pause();
      const settings = copy(opts),
        end = 1 - 1 / Math.max(1, Math.round(settings.seconds * settings.fps)),
        sources = [pixelsOf(compose(0)), pixelsOf(compose(end))],
        contexts = [contextAt(0, settings), contextAt(end, settings)],
        dlg = document.createElement("dialog");
      dlg.innerHTML =
        '<button class="close close-dialog" aria-label="Close">×</button><h2>First and last frames</h2><p>The closer these look, the smoother the loop. Dissolve the join can soften a jump.</p><div class="print-directions-grid"></div>';
      document.body.append(dlg);
      dlg.showModal();
      dlg.querySelector(".close").onclick = () => {
        dlg.close();
        dlg.remove();
      };
      for (let i = 0; i < 2; i++) {
        const out = await callWorker({
            type: "render",
            source: sources[i],
            opts: { ...settings, width: 320 },
            phase: i ? end : 0,
            context: contexts[i],
          }),
          canvas = makeCanvas(1, 1);
        if (!dlg.open) return;
        paintOutput(canvas, out, 1);
        dlg.querySelector(".print-directions-grid").append(canvas);
      }
    });
  sync();
  requestPrint();
})();
