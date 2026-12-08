import test from "node:test";
import assert from "node:assert/strict";
import {detectFrame,validQuad,quadSize,projectiveMap,FULL_FRAME,warpTile,assessQuality} from "../../lib/film-scanner/frame.ts";
const rect=(w,h,inside,outside)=>{const a=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const v=x>=w*.2&&x<w*.8&&y>=h*.2&&y<h*.8?inside:outside;a.set([v,v,v,255],(y*w+x)*4);}return a;};
test("detects both contrast polarities and rejects flat image",()=>{
 for(const [inside,outside] of [[30,220],[220,30]]){const f=detectFrame(rect(100,80,inside,outside),100,80);assert.ok(f);assert.ok(validQuad(f.quad));assert.ok(Math.abs(f.quad[0].x-.2)<.03);assert.ok(Math.abs(f.quad[2].y-.8)<.03);}
 assert.equal(detectFrame(rect(100,80,100,100),100,80),null);
});
test("projective map reproduces all corners; crossing and collinear quads rejected",()=>{
 const q=[{x:.1,y:.2},{x:.9,y:.1},{x:.8,y:.9},{x:.2,y:.8}];const map=projectiveMap(q);
 for(const [i,[u,v]] of [[0,[0,0]],[1,[1,0]],[2,[1,1]],[3,[0,1]]]){const p=map(u,v);assert.ok(Math.abs(p.x-q[i].x)<1e-10);assert.ok(Math.abs(p.y-q[i].y)<1e-10);}
 assert.equal(validQuad([q[0],q[2],q[1],q[3]]),false);assert.equal(validQuad([q[0],q[0],q[2],q[3]]),false);
 assert.deepEqual(quadSize(FULL_FRAME,6000,4000),{width:6000,height:4000});
});
test("identity and rotation preserve pixel ordering across tiles",()=>{
 const src=new Uint8ClampedArray([10,10,10,255,20,20,20,255,30,30,30,255,40,40,40,255]);
 const out=new Uint8ClampedArray(16),map=projectiveMap(FULL_FRAME),rect={x:0,y:0,width:2,height:2};
 warpTile(src,2,2,out,2,2,0,map,rect,2,2,0);assert.deepEqual(out,src);
 const row=new Uint8ClampedArray(8);warpTile(src,2,2,row,2,2,0,map,rect,2,2,90);assert.deepEqual([...row],[30,30,30,255,10,10,10,255]);
 warpTile(src,2,2,row,2,2,1,map,rect,2,2,90);assert.deepEqual([...row],[40,40,40,255,20,20,20,255]);
});
test("quality estimates clipping and relative detail",()=>{
 assert.equal(assessQuality(rect(100,80,0,0),100,80).exposure,"dark");
 assert.equal(assessQuality(rect(100,80,255,255),100,80).exposure,"bright");
 assert.equal(assessQuality(rect(100,80,100,100),100,80).detail,"low");
 const a=new Uint8ClampedArray(32*32*4);for(let i=0;i<32*32;i++){const v=(i%32+Math.floor(i/32))%2?40:210;a.set([v,v,v,255],i*4);}assert.equal(assessQuality(a,32,32).detail,"high");
});
