import test from "node:test";import assert from "node:assert/strict";
import {decodeBaselineTiff} from "../../lib/film-scanner/tiff.ts";
import {detectRasterKind} from "../../lib/film-scanner/decoder.ts";
import {tiffFixture} from "./tiff-fixture.mjs";
test("baseline TIFF 8 and 16-bit inputs, both byte orders",()=>{for(const depth of [8,16])for(const little of [true,false]){const b=tiffFixture({depth,little});assert.equal(detectRasterKind(new Uint8Array(b)),"tiff");const image=decodeBaselineTiff(b);assert.equal(image.bitDepth,depth);assert.deepEqual([image.width,image.height],[2,2]);assert.deepEqual([...image.data.filter((_,i)=>i%4===0)],[0,64,128,255]);}});
test("orientation rotates and malformed/unsupported TIFF rejected",()=>{const r=decodeBaselineTiff(tiffFixture({orientation:6}));assert.deepEqual([...r.data.filter((_,i)=>i%4===0)],[128,0,255,64]);assert.throws(()=>decodeBaselineTiff(tiffFixture({compression:5})));assert.throws(()=>decodeBaselineTiff(tiffFixture(),3),RangeError);assert.throws(()=>decodeBaselineTiff(tiffFixture().slice(0,20)));});
test("HEIC signature recognized without claiming decoder availability",()=>{const b=new Uint8Array([0,0,0,24,...new TextEncoder().encode("ftypheic"),0,0,0,0]);assert.equal(detectRasterKind(b),"heic");});
