/** M01: legacy 8-bit conversion, extracted without changing its math. */
export interface NegativeSettings {
  autoMask: boolean;
  exposure: number;
  contrast: number;
  red: number;
  green: number;
  blue: number;
}

export const LEGACY_PREVIEW_MAX_SIDE = 1800;

/** Mutates only the supplied working pixel buffer, never the source file. */
export function convertLegacyNegative(data: Uint8ClampedArray, width: number, height: number, settings: NegativeSettings): void {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || data.length !== width * height * 4) {
    throw new RangeError("Invalid RGBA buffer dimensions");
  }
  const { autoMask, exposure, contrast, red, green, blue } = settings;

  const border = Math.max(1, Math.floor(Math.min(width, height) * 0.04));
  let rSum = 0, gSum = 0, bSum = 0, count = 0;
  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      if (x >= border && x < width - border && y >= border && y < height - border) continue;
      const i = (y * width + x) * 4;
      rSum += data[i]; gSum += data[i + 1]; bSum += data[i + 2]; count += 1;
    }
  }
  const mask = count > 0 ? [rSum / count, gSum / count, bSum / count] : [255, 255, 255];
  const baseInv = mask.map((value) => 255 - value);
  const exposureGain = Math.pow(2, exposure);
  const contrastGain = Math.max(0, 1 + contrast / 100);
  const channelGain = [red / 100, green / 100, blue / 100];

  for (let i = 0; i < data.length; i += 4) {
    for (let channel = 0; channel < 3; channel += 1) {
      let value = 255 - data[i + channel];
      if (autoMask) {
        const black = baseInv[channel];
        value = ((value - black) * 255) / Math.max(1, 255 - black);
      }
      value *= exposureGain;
      value = (value - 128) * contrastGain + 128;
      value *= channelGain[channel];
      data[i + channel] = Math.max(0, Math.min(255, Math.round(value)));
    }
  }
}
