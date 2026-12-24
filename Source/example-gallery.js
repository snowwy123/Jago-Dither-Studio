// SPDX-License-Identifier: MIT
(function () {
  "use strict";
  const pages = { looks: $("exploreLooks"), examples: $("exploreExamples"), directions: $("exploreDirections") };
  let selected = "looks";
  function show(name) {
    selected = name;
    for (const [key, page] of Object.entries(pages)) {
      page.hidden = key !== name;
      $("exploreTab-" + key).setAttribute("aria-pressed", String(key === name));
    }
    window.JagoDitherShell?.explore();
  }
  for (const key of Object.keys(pages)) $("exploreTab-" + key).onclick = () => show(key);
  let currentDialog = null;
  let bankPromise = null;
  const unpack = async (value) =>
    new Response(
      new Blob([Uint8Array.from(atob(value), (c) => c.charCodeAt(0))])
        .stream()
        .pipeThrough(new DecompressionStream("gzip")),
    ).json();
  async function projectFor(item) {
    bankPromise ??= unpack(ditherExampleAssetsGzip);
    const bank = await bankPromise,
      doc = await unpack(item.projectGzip);
    for (const [id, key] of Object.entries(doc.assets)) {
      const value = bank[key];
      if (!value) throw Error("An example image is missing.");
      doc.assets[id] =
        typeof value === "string"
          ? value
          : await starterFrame(value.study, value.frame);
    }
    return doc;
  }
  async function openExample(item) {
    if (item.study) {
      // A drawing carries no print settings, so start from fresh ones and not whatever was open before.
      opts = Dither.settings({ ...Dither.defaults, ...item.settings });
      await loadStudy(item.study);
    }
    else {
      const doc = await projectFor(item);
      await readProject(new File([JSON.stringify(doc)], item.id + ".jagodither", { type: "application/json" }));
    }
    toast(item.name + " opened. Undo brings your work back.");
  }
  $("examplePicks").append(
    ...ditherExamples.map((item) => {
      const b = document.createElement("button"),
        img = document.createElement("img");
      b.className = "pick";
      b.title = item.description;
      img.alt = "";
      img.loading = "lazy";
      img.src = item.thumbnail;
      b.append(img, item.name);
      if (item.moving) b.append(Object.assign(document.createElement("small"), { textContent: "Moves" }));
      b.onclick = () => safe(() => busy || openExample(item));
      return b;
    }),
  );
  function open(filter = "all") {
    if (busy)
      return toast("Finish the current export before browsing examples.");
    showTab("play");
    show("examples");
    if (currentDialog) {
      currentDialog.querySelector("[data-motion]").value = filter;
      currentDialog.dispatchEvent(new Event("gallery-filter"));
      return;
    }
    const dlg = document.createElement("dialog");
    currentDialog = dlg;
    dlg.className = "example-gallery";
    dlg.innerHTML =
      '<header><div><h2>Examples</h2><p>Complete projects you can take apart. Undo brings your work back.</p></div><button data-close class="close-dialog" aria-label="Close examples">×</button></header><div class="example-filters"><label>Find<input data-search type="search" placeholder="Chrome, halftone, letters…"></label><label>Motion<select data-motion><option value="all">Still and moving</option><option value="still">Still</option><option value="moving">Moving</option></select></label><label>Collection<select data-group><option value="all">All collections</option></select></label><output data-count aria-live="polite"></output></div><p data-status role="status"></p><div class="example-grid"></div>';
    const grid = dlg.querySelector(".example-grid"),
      motion = dlg.querySelector("[data-motion]"),
      group = dlg.querySelector("[data-group]"),
      search = dlg.querySelector("[data-search]");
    motion.value = filter;
    for (const name of [...new Set(ditherExamples.map((x) => x.group))])
      group.add(new Option(name, name));
    let opening = false;
    function close() {
      if (opening) return;
      dlg.close();
      dlg.remove();
      currentDialog = null;
      $("browseExamples").focus();
    }
    dlg.querySelector("[data-close]").onclick = close;
    dlg.oncancel = (e) => {
      e.preventDefault();
      close();
    };
    function refresh() {
      const needle = search.value.trim().toLowerCase();
      let visible = 0;
      for (const card of grid.children) {
        const item = ditherExamples.find((x) => x.id === card.dataset.example);
        card.hidden =
          (motion.value !== "all" &&
            (item.moving ? "moving" : "still") !== motion.value) ||
          (group.value !== "all" && item.group !== group.value) ||
          !(item.name + " " + item.description + " " + item.group)
            .toLowerCase()
            .includes(needle);
        if (!card.hidden) visible++;
      }
      dlg.querySelector("[data-count]").textContent =
        visible + " of " + ditherExamples.length;
    }
    for (const input of [motion, group, search])
      input.addEventListener(input === search ? "input" : "change", refresh);
    dlg.addEventListener("gallery-filter", refresh);
    for (const item of ditherExamples) {
      const card = document.createElement("article");
      card.dataset.example = item.id;
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      img.src =
        item.thumbnail ||
        "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="320" height="240" fill="#19303a"/></svg>',
          );
      const title = document.createElement("h3");
      title.textContent = item.name;
      const meta = document.createElement("small");
      meta.textContent =
        (item.moving ? "Moving" : "Still") +
        (item.study ? ", keeps your look" : "");
      const desc = document.createElement("p");
      desc.textContent = item.description;
      const button = document.createElement("button");
      button.textContent = "Open";
      button.dataset.openExample = item.id;
      button.onclick = () =>
        safe(async () => {
          if (opening || busy) return;
          opening = true;
          dlg.querySelectorAll("button").forEach((b) => (b.disabled = true));
          dlg.querySelector("[data-status]").textContent =
            "Opening " + item.name + "…";
          try {
            await openExample(item);
            opening = false;
            close();
            showTab(window.JagoDitherLayers?.active() ? "layers" : "print");
          } catch (e) {
            opening = false;
            dlg.querySelectorAll("button").forEach((b) => (b.disabled = false));
            dlg.querySelector("[data-status]").textContent = e.message;
          }
        });
      card.append(img, title, meta, desc, button);
      grid.append(card);
    }
    document.body.append(dlg);
    refresh();
    dlg.showModal();
  }
  $("browseExamples").onclick = $("menuExamples").onclick = $("emptyExamples").onclick = () => open();
  $("motionDemo").onclick = () => open("moving");
  window.JagoDitherExplore = {
    show,
    open,
    examples: ditherExamples.map(({ id, name, moving, group, study }) => ({
      id,
      name,
      moving,
      group,
      study,
    })),
  };
  if(window.JagoSuite?.adapter)JagoSuite.adapter.openExamples=()=>open();
  show(selected);
})();
