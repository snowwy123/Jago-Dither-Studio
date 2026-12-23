// Tone curve, painted tile and the four-colour press, driven by hand.
const {chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({channel:'msedge',headless:true});try{
 const p=await b.newPage({viewport:{width:1440,height:900}}),errors=[];p.on('pageerror',e=>errors.push(e.stack));
 await p.goto(require('node:url').pathToFileURL(path.resolve(__dirname,'../../index.html')).href);await p.waitForFunction(()=>window.appReady&&window.JagoDitherShell);
 const steps=()=>p.evaluate(()=>historyIndex),settle=()=>p.waitForFunction(()=>!rendering&&!pending);await settle();
 await p.locator('#curveCard summary').click();await p.locator('#curveView').scrollIntoViewIfNeeded();const box=await p.locator('#curveView').boundingBox();let was=await steps();
 await p.mouse.move(box.x+box.width/2,box.y+box.height/2);await p.mouse.down();await p.mouse.move(box.x+box.width/2+10,box.y+20,{steps:5});await p.mouse.up();await settle();
 assert.equal(await p.evaluate(()=>opts.curve.length),3);assert.equal(await steps(),was+1);await p.keyboard.press('Control+z');assert.equal(await p.evaluate(()=>opts.curve.length),2);
 await p.evaluate(()=>JagoDitherControls.put('method','custom'));await p.locator('#tileSize').selectOption('8');assert.equal(await p.evaluate(()=>opts.tile.length),64);await p.locator('#tileEditor').scrollIntoViewIfNeeded();
 was=await steps();const t=await p.locator('#tileEditor').boundingBox();await p.locator('#tileBrush').evaluate(e=>e.value=64);await p.mouse.move(t.x+8,t.y+10);await p.mouse.down();await p.mouse.move(t.x+t.width-8,t.y+10,{steps:12});await p.mouse.up();await settle();
 assert.deepEqual(await p.evaluate(()=>opts.tile.slice(0,8)),Array(8).fill(63));assert.equal(await steps(),was+1);
 await p.evaluate(()=>{$('benchRecipes').querySelector('[data-recipe=press]').click()});await settle();assert.equal(await p.evaluate(()=>opts.riso.inks.length),4);
 const saved=await p.evaluate(()=>JSON.stringify(opts));await p.evaluate(()=>{$('benchRecipes').querySelector('[data-recipe=ocean]').click()});await settle();
 assert.deepEqual(await p.evaluate(()=>[opts.riso.inks.length,opts.riso.separation,$('benchInks').children[3].hidden]),[3,'colour',true]);assert(await p.evaluate(s=>JSON.stringify(Dither.settings(JSON.parse(s)))===s,saved));
 assert.deepEqual(errors,[]);console.log('Tone checks passed.');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
