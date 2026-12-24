// SPDX-License-Identifier: MIT
const test=require('node:test'),assert=require('node:assert/strict'),D=require('../engine.js');
const flat=(v,w=320,h=320)=>{const data=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++)data.set([v,v,v,255],i*4);return{data,width:w,height:h}};
const dark=(method,v,extra={})=>{const r=D.render(flat(v),{...D.defaults,method,cell:1,width:320,contrast:0,strength:100,palette:['#000000','#ffffff'],motion:'none',...extra},0);let n=0;for(let i=0;i<r.data.length;i+=4)n+=r.data[i]<128;return n/(r.data.length/4)};
const fresh=['dotdiffusion','stipple','spiral','waves','hexagons','crackle','scanlines'];
test('each new pattern carries tone from light to dark',()=>{for(const m of fresh){const a=[235,190,128,64,20].map(v=>dark(m,v));for(let i=1;i<a.length;i++)assert.ok(a[i]>=a[i-1],m+' '+a);assert.ok(a[0]<.3&&a[4]>.7&&a[2]>.25&&a[2]<.75,m+' '+a.map(v=>v.toFixed(2)))}});
test('dot diffusion keeps the overall tone',()=>{for(const v of [64,128,192])assert.ok(Math.abs(dark('dotdiffusion',v)-(1-v/255))<.04,v+' '+dark('dotdiffusion',v))});
test('the same settings print the same picture',()=>{for(const m of fresh){const f=()=>Buffer.from(D.render(flat(120),{...D.defaults,method:m,cell:1,width:320},0).data).toString('base64');assert.equal(f(),f())}});
