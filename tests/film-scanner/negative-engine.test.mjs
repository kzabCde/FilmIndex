import test from "node:test";
import assert from "node:assert/strict";
import { convertLegacyNegative, LEGACY_PREVIEW_MAX_SIDE } from "../../lib/film-scanner/negative-engine.ts";

const defaults = { autoMask: false, exposure: 0, contrast: 0, red: 100, green: 100, blue: 100 };

test("legacy inversion preserves alpha and inverts channels", () => {
  const rgba = new Uint8ClampedArray([0, 64, 255, 127, 255, 128, 0, 255]);
  convertLegacyNegative(rgba, 2, 1, defaults);
  assert.deepEqual([...rgba], [255, 191, 0, 127, 0, 127, 255, 255]);
});

test("border base maps to black when auto mask is enabled", () => {
  const rgba = new Uint8ClampedArray([220, 150, 80, 255]);
  convertLegacyNegative(rgba, 1, 1, { ...defaults, autoMask: true });
  assert.deepEqual([...rgba], [0, 0, 0, 255]);
});

test("exposure and channel gain use the legacy clipping order", () => {
  const rgba = new Uint8ClampedArray([155, 155, 155, 200]);
  convertLegacyNegative(rgba, 1, 1, { ...defaults, exposure: 1, red: 200, green: 50 });
  assert.deepEqual([...rgba], [255, 100, 200, 200]);
});

test("reject malformed pixel buffer and retain M01 preview limit", () => {
  assert.throws(() => convertLegacyNegative(new Uint8ClampedArray(3), 1, 1, defaults), RangeError);
  assert.equal(LEGACY_PREVIEW_MAX_SIDE, 1800);
});
