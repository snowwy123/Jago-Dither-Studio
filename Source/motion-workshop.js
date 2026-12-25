// SPDX-License-Identifier: MIT
(() => {
  "use strict";
  const inputFile = $("videoFile");
  $("motionImport").onclick = () => inputFile.click();
  inputFile.onchange = () => {
    const file = inputFile.files[0];
    inputFile.value = "";
    if (file) safe(() => openVideo(file));
  };
  const baseImport = importImage;
  importImage = async function (file) {
    if (
      file &&
      (/^video\//.test(file.type) || /\.(mp4|webm|mov|m4v)$/i.test(file.name))
    )
      return openVideo(file);
    // Animated GIF, WebP and PNG come in moving, through the same window as video.
    if (file && /\.(gif|webp|a?png)$/i.test(file.name) && file.size < 60e6) {
      const loop = await animated(file).catch(() => null);
      if (loop) return openVideo(file, loop);
    }
    return baseImport(file);
  };
  function summary() {
    const loops = scene.layers.filter((l) => l.frames);
    $("motionSummary").textContent = loops.length
      ? (loops.length === 1 ? "One loop" : loops.length + " loops") + " on the page. Plays " + frameCount() + " frames in " + Number(opts.seconds.toFixed(2)) + " s."
      : "Bring in a clip of up to 12 seconds, or a PNG loop from another studio.";
  }
  const oldSync = sync;
  sync = function () {
    oldSync();
    summary();
    $("motionStable").checked =
      opts.motion === "none" &&
      opts.temporal === "none" &&
      !opts.animateEffects &&
      !opts.studio.warpAnimate && !opts.studio.optics.scanRoll &&
      opts.studio.paletteMode === "locked" &&
      opts.riso.registrationMotion === 0 && !window.JagoDitherLayers?.moving();
  };
  $("motionStable").onchange = () => {
    if (busy) return;
    if ($("motionStable").checked) {
      opts = Dither.settings(DitherMotion.stable(opts));
      for(const l of scene.layers)if(l.look?.mode==='custom')l.look.settings=Dither.settings(DitherMotion.stable(l.look.settings));
      remember();
      sync();
      requestPrint();
    } else {
      opts = Dither.settings({ ...opts, temporal: "tide" });
      remember();
      sync();
      requestPrint();
      showTab("move");
      toast("The marks now drift gently. Change that under Texture movement.");
    }
  };
  function dialog(title) {
    const d = document.createElement("dialog");
    d.className = "motion-dialog";
    const h = document.createElement("h2");
    h.textContent = title;
    d.append(h);
    document.body.append(d);
    return d;
  }
  // Reads a moving picture as a clip. Resolves to nothing when the file is a still.
  async function animated(file) {
    if (!window.ImageDecoder) return null;
    const type = /gif$/i.test(file.name) ? "image/gif" : /webp$/i.test(file.name) ? "image/webp" : "image/png";
    if (!(await ImageDecoder.isTypeSupported(type))) return null;
    const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type, preferAnimation: true });
    try {
      await decoder.completed;
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack?.frameCount || 1;
      if (count < 2) { decoder.close(); return null; }
      const ends = [];
      let total = 0, width = 0, height = 0;
      for (let i = 0; i < count; i++) {
        const { image } = await decoder.decode({ frameIndex: i });
        total += Math.max(0.01, (image.duration || 100000) / 1e6);
        ends.push(total); width = image.displayWidth; height = image.displayHeight; image.close();
      }
      return {
        width, height, duration: total, close: () => decoder.close(),
        async *frames(times, w, h) {
          const canvas = makeCanvas(w, h), g = canvas.getContext("2d");
          for (const t of times) {
            const at = ends.findIndex((end) => t < end - 1e-6), { image } = await decoder.decode({ frameIndex: at < 0 ? count - 1 : at });
            g.clearRect(0, 0, w, h); g.drawImage(image, 0, 0, w, h); image.close();
            yield { canvas };
          }
        },
      };
    } catch (error) { decoder.close(); throw error; }
  }
  async function openVideo(file, loop) {
    if (busy) throw Error("Wait for the current job first.");
    if (file.size > 250 * 1024 * 1024)
      throw Error("Use a local video below 250 MB.");
    if (!loop && (!window.VideoDecoder || !window.Mediabunny))
      throw Error(
        "Video decoding is unavailable here. Import a PNG sequence instead.",
      );
    const owner = scene,
      media = loop ? { dispose: loop.close } : new Mediabunny.Input({
        formats: Mediabunny.ALL_FORMATS,
        source: new Mediabunny.BlobSource(file),
      });
    let dlg, url, job;
    try {
      const track = loop ? { displayWidth: loop.width, displayHeight: loop.height } : await media.getPrimaryVideoTrack();
      if (!loop && (!track || !(await track.canDecode())))
        throw Error(
          "This device cannot decode this video. Try MP4/H.264, WebM/VP8, or a PNG sequence.",
        );
      const audioTrack = loop ? null : await media.getPrimaryAudioTrack(),
        audioReady = audioTrack && (await audioTrack.canDecode());
      const first = loop ? 0 : await track.getFirstTimestamp(),
        end = loop ? loop.duration : await track.computeDuration(),
        duration = end - first;
      if (!Number.isFinite(duration) || duration < 0.25)
        throw Error("The clip needs at least a quarter second of video.");
      if (scene !== owner)
        throw Error(
          "Project changed while inspecting the clip. Import again into the current project.",
        );
      dlg = dialog("Import a clip");
      dlg.innerHTML +=
        (loop ? '<img class="clipLoop" alt="">' : '<video muted playsinline></video>') + '<div class="clipBar"><i></i><b></b><input id="clipDragStart" type="range" min="0" step="0.01" aria-label="Drag the start"><input id="clipDragEnd" type="range" min="0" step="0.01" aria-label="Drag the end"></div><div class="motion-fields"><label>Start, seconds<input id="clipStart" type="number" min="0" step="0.01" value="0"></label><label>End, seconds<input id="clipEnd" type="number" min="0.25" step="0.01"></label><label>Frames per second<select id="clipFps"><option>6</option><option selected>12</option><option>24</option></select></label><label>Longest edge<select id="clipSize"><option>320</option><option>480</option><option selected>640</option><option>960</option></select></label><label>Destination<select id="clipDestination"><option value="new">A new page. Undo brings this one back</option><option value="add">A layer on this page</option></select></label></div><label class="check"><input id="clipKeepAudio" type="checkbox"> Keep its sound</label><p id="clipEstimate" role="status"></p><progress id="clipProgress" max="1" value="0" hidden></progress><div class="row"><button id="clipCancel">Cancel</button><button id="clipApply" class="primary">Import frames</button></div>';
      $("clipKeepAudio").disabled = !audioReady;
      $("clipKeepAudio").checked = !!audioReady;
      if (!audioReady)
        $("clipKeepAudio")
          .closest("label")
          .append(" (this clip has none)");
      $("clipEnd").value = Math.min(loop ? 12 : 3, duration).toFixed(2);
      $("clipEnd").max = duration;
      $("clipStart").max = duration;
      url = URL.createObjectURL(file);
      const view = dlg.querySelector("video"), dragStart = $("clipDragStart"), dragEnd = $("clipDragEnd"), part = dlg.querySelector(".clipBar i"), head = dlg.querySelector(".clipBar b");
      dlg.querySelector("video,img").src = url;
      dragStart.max = dragEnd.max = duration;
      function trimmed() {
        const from = +$("clipStart").value, to = +$("clipEnd").value;
        dragStart.value = from; dragEnd.value = to;
        part.style.left = (from / duration) * 100 + "%"; part.style.width = Math.max(0, (to - from) / duration) * 100 + "%";
      }
      // Drag either end. The other end follows when the part would grow past twelve seconds or shrink to nothing.
      const drag = (input, start) => {
        const gap = Math.min(0.25, duration);
        if (start) { const at = Math.min(+input.value, duration - gap); $("clipStart").value = at.toFixed(2); $("clipEnd").value = Math.min(duration, Math.max(at + gap, Math.min(+$("clipEnd").value, at + 12))).toFixed(2); }
        else { const at = Math.max(+input.value, gap); $("clipEnd").value = Math.min(duration, at).toFixed(2); $("clipStart").value = Math.max(0, Math.min(at - gap, Math.max(+$("clipStart").value, at - 12))).toFixed(2); }
        dragStart.style.zIndex = start ? 3 : 2; dragEnd.style.zIndex = start ? 2 : 3;
        if (view) { view.pause(); view.currentTime = start ? +$("clipStart").value : +$("clipEnd").value; }
        estimate();
      };
      if (view) {
        view.ontimeupdate = () => { head.style.left = (view.currentTime / duration) * 100 + "%"; if (!view.paused && (view.currentTime >= +$("clipEnd").value || view.currentTime < +$("clipStart").value - 0.3)) view.currentTime = +$("clipStart").value; };
        view.onended = () => { view.currentTime = +$("clipStart").value; view.play().catch(() => {}); };
        view.play().catch(() => {});
      } else head.hidden = true;
      let finished;
      const done = new Promise((resolve) => (finished = resolve));
      function close() {
        if (job) {
          job.cancelled = true;
          media.dispose();
        } else {
          dlg.close();
          finished();
        }
      }
      $("clipCancel").onclick = close;
      dlg.addEventListener("cancel", (e) => {
        e.preventDefault();
        close();
      });
      function estimate() {
        trimmed();
        try {
          const p = DitherMotion.plan({
            start: +$("clipStart").value,
            end: +$("clipEnd").value,
            duration,
            fps: +$("clipFps").value,
            maxEdge: +$("clipSize").value,
            width: track.displayWidth,
            height: track.displayHeight,
          });
          $("clipEstimate").textContent =
            p.count +
            " frames, " +
            p.width +
            " × " +
            p.height +
            ", " +
            ((p.pixels * 4) / 1048576).toFixed(0) +
            " MB in memory";
          $("clipApply").disabled = false;
          return p;
        } catch (error) {
          $("clipEstimate").textContent = error.message;
          $("clipApply").disabled = true;
        }
      }
      dlg
        .querySelectorAll("input,select")
        .forEach((n) => (n.oninput = estimate));
      dragStart.oninput = () => drag(dragStart, true);
      dragEnd.oninput = () => drag(dragEnd, false);
      dragStart.onchange = () => view?.play().catch(() => {});
      estimate();
      $("clipApply").onclick = async () => {
        const plan = estimate();
        if (!plan || job) return;
        const destination = $("clipDestination").value,
          keepAudio = $("clipKeepAudio").checked;
        job = { cancelled: false };
        busy = true;
        pause();
        view?.pause();
        dlg
          .querySelectorAll("input,select")
          .forEach((n) => (n.disabled = true));
        $("clipApply").disabled = true;
        $("clipProgress").hidden = false;
        try {
          if (scene !== owner) throw Error("Project changed before importing.");
          if (destination === "add" && scene.layers.length >= 12)
            throw Error("There is room for twelve layers.");
          const sink = loop ? null : new Mediabunny.CanvasSink(track, {
              width: plan.width,
              height: plan.height,
              fit: "contain",
            }),
            prepared = new Map(),
            frames = [];
          let n = 0,
            bytes = 0;
          const wanted = plan.times.map((t) => first + t);
          for await (const frame of loop ? loop.frames(wanted, plan.width, plan.height) : sink.canvasesAtTimestamps(wanted)) {
            if (job.cancelled) throw Error("Import cancelled.");
            if (!frame)
              throw Error(
                "A requested source frame could not be decoded. Try a later starting point.",
              );
            const id = uid(),
              a = imageAsset(frame.canvas, Math.max(plan.width, plan.height));
            bytes += a.png.length;
            if (bytes > 64000000)
              throw Error(
                "Saved frames exceed 64 MB. Reduce range, frame rate or size.",
              );
            prepared.set(id, a);
            frames.push({
              asset: id,
              time: (n * plan.seconds) / plan.count,
              duration: plan.seconds / plan.count,
            });
            n++;
            $("clipProgress").value = n / plan.count;
            await new Promise((r) => setTimeout(r, 0));
          }
          const soundtrack = keepAudio
            ? await DitherClipAudio.trim(
                audioTrack,
                first + plan.start,
                plan.seconds,
                job,
              )
            : undefined;
          if (job.cancelled || scene !== owner)
            throw Error("Import cancelled or project changed.");
          if (frames.length !== plan.count)
            throw Error("The decoder did not return every requested frame.");
          if (destination === "add") {
            checkImageBudget([...prepared.values()]);
            const used = new Set(
              scene.layers
                .flatMap((l) => l.frames?.map((f) => f.asset) || [l.asset])
                .filter(Boolean),
            );
            if (used.size + prepared.size > 300)
              throw Error(
                "This project would contain over 300 images. Import into a new composition.",
              );
          } else
            scene = {
              width: plan.width,
              height: plan.height,
              paper: "#fcf6e7",
              clear: true,
              layers: [],
              active: "",
            };
          if (soundtrack) scene.clipAudio = soundtrack;
          const layer = layerBase(
            file.name.replace(/\.[^.]+$/, "").slice(0, 60),
          );
          layer.frames = frames;
          layer.duration = plan.seconds;
          layer.scale = Math.min(
            100,
            (scene.width / plan.width) * 100,
            (scene.height / plan.height) * 100,
          );
          layer.clipInfo = {
            name: file.name.slice(0, 120),
            start: plan.start,
            end: plan.end,
            frames: plan.count,
          };
          for (const [id, a] of prepared) assets.set(id, a);
          scene.layers.push(layer);
          scene.active = layer.id;
          if (destination === "new")
            sourceName = file.name.replace(/\.[^.]+$/, "").slice(0, 70);
          opts = Dither.settings({
            ...DitherMotion.stable(opts),
            seconds: plan.seconds,
            fps: +$("clipFps").value,
          });
          phase = 0;
          refreshSource(0);
          changedLayer();
          summary();
          dlg.close();
          finished();
          showTab("print");
          toast(
            "Clip added. Save the project to keep its frames.",
          );
        } catch (error) {
          if (!job.cancelled) toast(error.message);
          dlg.close();
          finished();
        } finally {
          busy = false;
          job = null;
          requestPrint();
        }
      };
      dlg.showModal();
      await done;
    } finally {
      media.dispose();
      if (url) URL.revokeObjectURL(url);
      if (dlg) {
        dlg.querySelector("video")?.removeAttribute("src");
        dlg.remove();
      }
    }
  }
  function demo() {
    if (busy) return;
    pause();
    const prepared = new Map(),
      frames = [];
    for (let n = 0; n < 24; n++) {
      const c = makeCanvas(320, 240),
        g = c.getContext("2d"),
        t = (n / 24) * Math.PI * 2;
      g.fillStyle = "#f4e9ce";
      g.fillRect(0, 0, 320, 240);
      for (let row = 0; row < 3; row++)
        for (let col = 0; col < 4; col++) {
          const x = 40 + col * 80,
            y = 40 + row * 80;
          g.fillStyle = ["#203f4a", "#e9a346", "#cb675d"][(row + col) % 3];
          g.beginPath();
          g.ellipse(
            x,
            y,
            29,
            Math.max(3, 23 * (0.55 + 0.45 * Math.cos(t + col * 0.5 + row))),
            0,
            0,
            Math.PI * 2,
          );
          g.fill();
          g.fillStyle = "#f4e9ce";
          g.beginPath();
          g.arc(x + Math.cos(t) * 9, y, 6, 0, Math.PI * 2);
          g.fill();
        }
      const id = uid();
      prepared.set(id, imageAsset(c));
      frames.push({ asset: id, time: n / 12, duration: 1 / 12 });
    }
    scene = {
      width: 320,
      height: 240,
      paper: "#f4e9ce",
      clear: false,
      layers: [],
      active: "",
    };
    const l = layerBase("Blinking print study");
    l.frames = frames;
    l.duration = 2;
    scene.layers.push(l);
    scene.active = l.id;
    for (const [id, a] of prepared) assets.set(id, a);
    sourceName = "Blinking print study";
    opts = Dither.settings({
      ...DitherMotion.stable(opts),
      seconds: 2,
      fps: 12,
      width: 480,
      palette: ["#203f4a", "#cb675d", "#e9a346", "#f4e9ce"],
      mapMode: "off",
      riso: { ...opts.riso, enabled: false },
    });
    phase = 0;
    refreshSource(0);
    changedLayer();
    showTab("move");
  }
  $("motionDemo").onclick = demo;
  $("motionPNG").onclick = () => $("sequenceFile").click();
  const oldExport = exportPrint;
  exportPrint = async function () {
    if (!["mp4", "webm"].includes($("exportFormat").value)) return oldExport();
    return exportVideo();
  };
  $("doExport").onclick = () => safe(exportPrint);
  async function exportVideo() {
    if (busy) return;
    pause();
    const kind = $("exportFormat").value,
      saved = copy(opts),
      owner = scene,
      sceneState = JSON.stringify(scene),
      count = Math.max(1, Math.round(saved.seconds * saved.fps)),
      scale = +$("exportScale").value,
      view = $("exportView").value,
      c = makeCanvas(1, 1);
    const keepAudio = $("clipExportAudio")?.checked && scene.clipAudio;
    let output, video, audio, audioBuffer;
    setBusy(true);
    cancelled = false;
    $("doExport").disabled = true;
    $("cancelExport").hidden = false;
    $("exportProgress").hidden = false;
    $("exportProgress").value = 0;
    try {
      if (!window.VideoEncoder)
        throw Error(
          "Exact video encoding is unavailable. Choose GIF or PNG frames.",
        );
      if (keepAudio) {
        if (!window.AudioEncoder)
          throw Error(
            "Audio encoding is unavailable. Turn off Include the clip sound for a silent video.",
          );
        const config = {
          codec: kind === "mp4" ? "mp4a.40.2" : "opus",
          sampleRate: 48000,
          numberOfChannels: 2,
          bitrate: 128000,
        };
        if (!(await AudioEncoder.isConfigSupported(config)).supported)
          throw Error(
            "This audio format is unavailable. Try WebM, or turn off Include the clip sound.",
          );
        audioBuffer = await DitherClipAudio.buffer(keepAudio, saved.seconds);
      }
      for (let i = 0; i < count; i++) {
        if (cancelled) throw Error("Export cancelled.");
        if (
          scene !== owner ||
          JSON.stringify(scene) !== sceneState ||
          JSON.stringify(opts) !== JSON.stringify(saved)
        )
          throw Error(
            "Project changed during export. No partial file was saved.",
          );
        const t = i / count,
          before = compose(t),
          out = await callWorker({
            type: "render",
            source: pixelsOf(before),
            opts: saved,
            phase: t,
          });
        if (cancelled) throw Error("Export cancelled.");
        if (
          out.outputWidth * scale * (view === "pair" ? 2 : 1) > 2048 ||
          out.outputHeight * scale > 2048 ||
          out.outputWidth *
            out.outputHeight *
            scale *
            scale *
            (view === "pair" ? 2 : 1) >
            4000000
        )
          throw Error(
            "Video output is limited to 2048 pixels per edge and four million pixels. Reduce enlargement or print resolution.",
          );
        paintOutput(c, out, scale, t);
        const rendered = comparisonCanvas(c, before, view, t),
          flat = makeCanvas(
            rendered.width + (kind === "mp4" ? rendered.width % 2 : 0),
            rendered.height + (kind === "mp4" ? rendered.height % 2 : 0),
          ),
          g = flat.getContext("2d");
        g.fillStyle = saved.riso.enabled
          ? saved.riso.paper
          : Dither.inkColours(saved).at(-1);
        g.fillRect(0, 0, flat.width, flat.height);
        g.drawImage(rendered, 0, 0);
        if (!output) {
          const codec = kind === "mp4" ? "avc1.640034" : "vp8",
            config = {
              codec,
              width: flat.width,
              height: flat.height,
              bitrate: 6000000,
              framerate: count / saved.seconds,
            };
          if (!(await VideoEncoder.isConfigSupported(config)).supported)
            throw Error(
              "This device cannot encode this size/format. Try WebM, smaller output, or PNG frames.",
            );
          output = new Mediabunny.Output({
            format:
              kind === "mp4"
                ? new Mediabunny.Mp4OutputFormat({ fastStart: "in-memory" })
                : new Mediabunny.WebMOutputFormat(),
            target: new Mediabunny.BufferTarget(),
          });
          video = new Mediabunny.CanvasSource(flat, {
            codec: kind === "mp4" ? "avc" : "vp8",
            quality: new Mediabunny.Quality({ bitrate: 6000000 }),
            alpha: "discard",
          });
          output.addVideoTrack(video, { frameRate: count / saved.seconds });
          if (audioBuffer) {
            audio = new Mediabunny.AudioBufferSource({
              codec: kind === "mp4" ? "aac" : "opus",
              quality: new Mediabunny.Quality({ bitrate: 128000 }),
            });
            output.addAudioTrack(audio);
          }
          await output.start();
          if (audio) {
            await audio.add(audioBuffer);
            audio.close();
          }
          window.ditherVideoTarget = flat;
        } else {
          const target = window.ditherVideoTarget;
          target.getContext("2d").drawImage(flat, 0, 0);
        }
        await video.add((i * saved.seconds) / count, saved.seconds / count);
        $("exportProgress").value = (i + 1) / count;
        $("exportInfo").textContent =
          "Drawing frame " + (i + 1) + " of " + count;
        await new Promise((r) => setTimeout(r, 0));
      }
      if (cancelled) throw Error("Export cancelled.");
      video.close();
      await output.finalize();
      if (output.target.buffer.byteLength > 150 * 1024 * 1024)
        throw Error(
          "Video exceeds the 150 MB output limit. Choose a smaller output.",
        );
      download(
        new Blob([output.target.buffer], { type: "video/" + kind }),
        fileName("." + kind),
      );
      toast(
        audio
          ? "Your video is ready, with its sound."
          : "Your video is ready.",
      );
    } catch (error) {
      if (output && !["finalized", "canceled"].includes(output.state))
        try {
          await output.cancel();
        } catch {}
      toast(error.message);
    } finally {
      delete window.ditherVideoTarget;
      setBusy(false);
      $("doExport").disabled = false;
      $("cancelExport").hidden = true;
      $("exportProgress").hidden = true;
      requestPrint();
    }
  }
  const exportInfoBase = exportInfo;
  exportInfo = function () {
    exportInfoBase();
    if (["mp4", "webm"].includes($("exportFormat").value))
      $("exportInfo").textContent += scene.clipAudio ? "" : ", silent";
  };
  $("exportFormat").onchange = exportInfo;
  $("exportScale").onchange = exportInfo;
  window.JagoDitherMotion = { openVideo, demo, exportVideo, summary };
  summary();
})();
