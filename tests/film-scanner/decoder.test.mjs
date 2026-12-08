import test from "node:test";
import assert from "node:assert/strict";
import { detectRasterKind, decodeRaster, MAX_FILE_BYTES } from "../../lib/film-scanner/decoder.ts";
test("file signatures are detected independently of extension and MIME",()=>{
  assert.equal(detectRasterKind(Uint8Array.of(255,216,255)),"jpeg");
  assert.equal(detectRasterKind(Uint8Array.of(137,80,78,71,13,10,26,10)),"png");
  assert.equal(detectRasterKind(Uint8Array.of(82,73,70,70,0,0,0,0,87,69,66,80)),"webp");
  assert.equal(detectRasterKind(Uint8Array.of(82,73,70,70,0,0,0,0,87,65,86,69)),null);
  assert.equal(detectRasterKind(Uint8Array.of(255,216)),null);
});
test("unsupported and oversized files rejected before decoding",async()=>{
  await assert.rejects(decodeRaster(new File(["not an image"],"fake.jpg",{type:"image/jpeg"})),{code:"format"});
  await assert.rejects(decodeRaster({size:MAX_FILE_BYTES+1}),{code:"size"});
});
