import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_DARKROOM,IDENTITY_CURVE,curveLut,createDarkroomTransform,histogram,detailRows,normalizeDarkroom,parsePresets,initialHistory,recordEdit,undoEdit,redoEdit,stockMode} from "../../lib/film-scanner/darkroom.ts";
test("neutral grade is exact and preserves alpha",()=>{
 const values=new Uint8ClampedArray(256*4);
 for(let i=0;i<256;i++)values.set([i,255-i,i,255],i*4);
 const original=values.slice();createDarkroomTransform(DEFAULT_DARKROOM)(values);assert.deepEqual(values,original);
 assert.deepEqual([...curveLut(IDENTITY_CURVE)],Array.from({length:256},(_,i)=>i));
});
test("grade adjusts shadows, curve channels, saturation and retains monochrome",()=>{
 const apply=(input,settings,mono=false)=>{const a=new Uint8ClampedArray(input);createDarkroomTransform({...DEFAULT_DARKROOM,...settings},mono)(a);return [...a];};
 assert.ok(apply([64,64,64,255],{shadows:80})[0]>64);
 const c=apply([128,128,128,123],{curves:{...DEFAULT_DARKROOM.curves,red:[0,64,180,192,255]}});
 assert.deepEqual(c,[180,128,128,123]);
 const gray=apply([200,80,40,255],{saturation:-100});assert.equal(gray[0],gray[1]);assert.equal(gray[1],gray[2]);
 assert.deepEqual(apply([100,100,100,255],{temperature:100,tint:100,saturation:100},true),[100,100,100,255]);
});
test("histogram counts opaque and partial alpha but skips transparent",()=>{
 const h=histogram(new Uint8ClampedArray([255,0,0,255,0,255,0,20,0,0,255,0]));
 assert.equal(h.red[63],1);assert.equal(h.green[63],1);assert.equal(h.blue[63],0);assert.equal(h.luma.reduce((a,b)=>a+b,0),2);
});
test("detail processing matches halo tiles and retains alpha",()=>{
 const w=5,h=7,a=new Uint8ClampedArray(w*h*4);for(let i=0;i<w*h;i++)a.set([i*7%256,i*13%256,i*3%256,i===3?0:255],i*4);
 const s={sharpen:60,denoise:40};const all=detailRows(a,w,h,0,h,s);
 const top=detailRows(a.slice(0,4*w*4),w,4,0,3,s),bottom=detailRows(a.slice(2*w*4),w,5,1,4,s);
 assert.deepEqual([...top,...bottom],[...all]);assert.equal(all[15],0);
 assert.deepEqual(detailRows(a,w,h,0,h,{sharpen:0,denoise:0}),a);
});
test("history is bounded and coalesces adjacent edits, undo redo and new branch",()=>{
 let h=initialHistory(0);h=recordEdit(h,1,"slider",100);h=recordEdit(h,2,"slider",200);assert.equal(h.past.length,1);
 h=undoEdit(h);assert.equal(h.present,0);h=redoEdit(h);assert.equal(h.present,2);h=undoEdit(h);h=recordEdit(h,3);assert.equal(h.future.length,0);
 for(let i=4;i<100;i++)h=recordEdit(h,i);assert.equal(h.past.length,50);
});
test("preset validation and film stock mapping",()=>{
 assert.equal(normalizeDarkroom({}),null);assert.equal(parsePresets("bad").length,0);
 const p=parsePresets(JSON.stringify([{id:"a",name:"Warm",settings:{...DEFAULT_DARKROOM,temperature:300}},{id:"b",name:"Bad",settings:{}}]));
 assert.equal(p.length,1);assert.equal(p[0].settings.temperature,100);
 assert.equal(stockMode({filmType:"Black & White"}),"black-white");assert.equal(stockMode({filmType:"Slide / Reversal"}),"slide");assert.equal(stockMode({filmType:"Color Negative"}),"color-negative");
});
