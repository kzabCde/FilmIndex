import test from "node:test";
import assert from "node:assert/strict";
import { createFilmTransform, DEFAULT_SETTINGS, estimateFilmBase, sampleFilmBase } from "../../lib/film-scanner/conversion.ts";
import { cropRect, renderSize, rotateBy, NO_CROP } from "../../lib/film-scanner/geometry.ts";
const apply=(values,settings={})=>{const data=new Uint8ClampedArray(values);createFilmTransform({...DEFAULT_SETTINGS,...settings})(data);return [...data];};
test("film base maps to black and lower transmission maps brighter",()=>{
  const out=apply([220,150,80,255,110,75,40,255,55,38,20,255],{base:[220,150,80]});
  assert.deepEqual(out.slice(0,4),[0,0,0,255]);
  for(let c=0;c<3;c++){assert.ok(out[4+c]>out[c]);assert.ok(out[8+c]>out[4+c]);}
});
test("density mode preserves transparent and partial alpha",()=>{
  const out=apply([1,2,3,0,120,80,40,123]);assert.deepEqual(out.slice(0,4),[1,2,3,0]);assert.equal(out[7],123);
});
test("slide default does not invert or change RGB",()=>{assert.deepEqual(apply([15,120,250,255,0,255,128,99],{mode:"slide"}),[15,120,250,255,0,255,128,99]);});
test("black-white always outputs neutral RGB",()=>{const out=apply([150,90,50,255],{mode:"black-white",base:[220,180,100],red:200});assert.equal(out[0],out[1]);assert.equal(out[1],out[2]);});
test("positive exposure brightens without modifying alpha",()=>{const a=apply([180,180,180,190]);const b=apply([180,180,180,190],{exposure:1});assert.ok(b[0]>a[0]);assert.equal(b[3],190);});
test("auto base ignores transparent border samples and center",()=>{
  const data=new Uint8ClampedArray(5*5*4);
  for(let i=0;i<data.length;i+=4)data.set([220,160,90,255],i);
  data.set([255,255,255,0],0);data.set([255,255,255,255],12*4);
  assert.deepEqual(estimateFilmBase(data,5,5),[220,160,90]);
});
test("manual base samples bounded opaque pixels",()=>{
  assert.deepEqual(sampleFilmBase(new Uint8ClampedArray([90,60,30,255,255,255,255,0]),2,1,0,0),[90,60,30]);
  assert.equal(sampleFilmBase(new Uint8ClampedArray([255,255,255,0]),1,1,0,0),null);
});
test("crop and rotate preserve exact output dimensions; preview is independent",()=>{
  const rect=cropRect(6000,4000,{left:10,right:10,top:5,bottom:5});
  assert.deepEqual(rect,{x:600,y:200,width:4800,height:3600});
  assert.deepEqual(renderSize(rect,90),{width:3600,height:4800,drawWidth:4800,drawHeight:3600});
  assert.deepEqual(renderSize(rect,90,1800),{width:1350,height:1800,drawWidth:1800,drawHeight:1350});
  assert.equal(rotateBy(0,-90),270);assert.equal(rotateBy(270,90),0);
  assert.deepEqual(cropRect(1,1,NO_CROP),{x:0,y:0,width:1,height:1});
});
test("tile processing matches whole-buffer output",()=>{
  const src=[120,90,60,255,180,90,30,255,90,150,180,255];
  const transform=createFilmTransform({...DEFAULT_SETTINGS,base:[240,180,110]});
  const whole=new Uint8ClampedArray(src);transform(whole);
  const a=new Uint8ClampedArray(src.slice(0,4)),b=new Uint8ClampedArray(src.slice(4));transform(a);transform(b);
  assert.deepEqual([...a,...b],[...whole]);
});
