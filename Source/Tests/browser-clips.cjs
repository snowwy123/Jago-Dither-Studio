// SPDX-License-Identifier: MIT
// An animated GIF arrives moving, the trim bar and the number boxes agree, and a clip's sound travels with its loop.
const { chromium } = require('playwright'), a = require('node:assert/strict'), url = require('node:url').pathToFileURL(require('node:path').resolve(__dirname, '../../index.html')).href;
(async () => {
  const b = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 820 } }), errors = []; p.on('pageerror', (e) => errors.push(e.message)); await p.goto(url); await p.waitForFunction(() => window.appReady);
    const drop = (make) => p.evaluate(async (source) => { const file = await eval('(' + source + ')')(), d = new DataTransfer(); d.items.add(file); document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }, make.toString());
    // A video with a tone.
    await drop(async () => {
      const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'), o = new Mediabunny.Output({ format: new Mediabunny.WebMOutputFormat(), target: new Mediabunny.BufferTarget() }), v = new Mediabunny.CanvasSource(c, { codec: 'vp8', quality: new Mediabunny.Quality({ bitrate: 1e6 }) }), s = new Mediabunny.AudioBufferSource({ codec: 'opus', quality: new Mediabunny.Quality({ bitrate: 96000 }) }); o.addVideoTrack(v, { frameRate: 12 }); o.addAudioTrack(s); await o.start();
      const tone = new AudioBuffer({ length: 96000, sampleRate: 48000, numberOfChannels: 1 }), d = tone.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.sin(i / 20) * 0.4; await s.add(tone);
      for (let i = 0; i < 24; i++) { g.fillStyle = 'rgb(' + i * 10 + ',90,90)'; g.fillRect(0, 0, 320, 180); await v.add(i / 12, 1 / 12); } v.close(); s.close(); await o.finalize(); return new File([o.target.buffer], 'tone.webm', { type: 'video/webm' });
    });
    await p.waitForSelector('#clipApply');
    const moved = await p.evaluate(() => { const d = document.getElementById('clipDragStart'); d.value = 0.5; d.dispatchEvent(new Event('input')); const n = document.getElementById('clipEnd'); n.value = 1.5; n.dispatchEvent(new Event('input')); return [document.getElementById('clipStart').value, document.getElementById('clipDragEnd').value]; });
    a.deepEqual(moved, ['0.50', '1.5']); await p.click('#clipApply'); await p.waitForSelector('#clipApply', { state: 'detached' });
    const sent = await p.evaluate(async () => { const t = await JagoSuite.adapter.export({ count: 6, seconds: 1, scope: 'whole', maxEdge: 320, alpha: false, separate: false, progress() {} }); JagoSuite.validate(t); return [t.layers[0].frames.length, t.audio.length, t.audio[0].seconds]; });
    a.deepEqual(sent, [6, 1, 1]);
    // The same page as a GIF.
    await drop(async () => { const w = 40, h = 30, out = [...'GIF89a'].map((c) => c.charCodeAt(0)).concat([w, 0, h, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255]); for (let n = 0; n < 5; n++) { out.push(0x21, 0xf9, 4, 0, 20, 0, 0, 0, 0x2c, 0, 0, 0, 0, w, 0, h, 0, 0, 2); const bits = [], put = (v) => { for (let i = 0; i < 3; i++) bits.push((v >> i) & 1); }; for (let i = 0; i < w * h; i++) { if (i % 2 === 0) put(4); put(i % w < n * 8 ? 1 : 0); } put(5); const bytes = []; for (let i = 0; i < bits.length; i += 8) bytes.push(bits.slice(i, i + 8).reduce((v, b, k) => v | (b << k), 0)); for (let i = 0; i < bytes.length; i += 255) { const part = bytes.slice(i, i + 255); out.push(part.length, ...part); } out.push(0); } out.push(0x3b); return new File([new Uint8Array(out)], 'bar.gif', { type: 'image/gif' }); });
    await p.waitForSelector('#clipApply'); a.equal(await p.locator('#clipKeepAudio').isDisabled(), true); a.equal(await p.locator('#clipEnd').inputValue(), '1.00'); await p.click('#clipApply'); await p.waitForSelector('#clipApply', { state: 'detached' });
    const loop = await p.evaluate(() => [scene.layers[0].frames.length, new Set(scene.layers[0].frames.map((f) => assets.get(f.asset).png)).size]); a.equal(loop[0], 12); a.equal(loop[1], 5);
    a.deepEqual(errors, []); console.log('Dither clips pass.');
  } finally { await b.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
