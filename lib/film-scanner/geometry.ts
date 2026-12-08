export type CropMargins = {left:number;right:number;top:number;bottom:number};
export type Rotation = 0|90|180|270;
export const NO_CROP: CropMargins = {left:0,right:0,top:0,bottom:0};
export type PixelRect = {x:number;y:number;width:number;height:number};
const margin=(value:number)=>Math.min(45,Math.max(0,Number.isFinite(value)?value:0))/100;
/** Crop in EXIF-oriented source coordinates, then rotate clockwise. */
export function cropRect(width:number,height:number,crop:CropMargins):PixelRect {
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1)throw new RangeError("Invalid image size");
  const x=Math.floor(width*margin(crop.left)),y=Math.floor(height*margin(crop.top));
  const right=Math.max(x+1,width-Math.floor(width*margin(crop.right)));
  const bottom=Math.max(y+1,height-Math.floor(height*margin(crop.bottom)));
  return {x,y,width:right-x,height:bottom-y};
}
export function renderSize(rect:PixelRect,rotation:Rotation,maxSide?:number) {
  const scale=maxSide?Math.min(1,maxSide/Math.max(rect.width,rect.height)):1;
  const w=Math.max(1,Math.round(rect.width*scale)),h=Math.max(1,Math.round(rect.height*scale));
  return {width:rotation===90||rotation===270?h:w,height:rotation===90||rotation===270?w:h,drawWidth:w,drawHeight:h};
}
export function rotateBy(rotation:Rotation,delta:90|-90):Rotation {return ((rotation+delta+360)%360) as Rotation;}
