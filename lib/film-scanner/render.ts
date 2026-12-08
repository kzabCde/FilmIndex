import type { RasterSource } from "./decoder";
import { cropRect, renderSize, type CropMargins, type Rotation } from "./geometry";
import { createFilmTransform, type ConversionSettings } from "./conversion";
import { quadSize, projectiveMap, warpTile, type Quad } from "./frame";
export type Geometry={crop:CropMargins;rotation:Rotation;quad?:Quad|null};
export function geometrySize(source:Pick<RasterSource,"width"|"height">,geometry:Geometry,maxSide?:number){
  const bounds=geometry.quad?quadSize(geometry.quad,source.width,source.height):source;
  return renderSize(cropRect(bounds.width,bounds.height,geometry.crop),geometry.rotation,maxSide);
}
function prepareWarp(canvas:HTMLCanvasElement,source:RasterSource,geometry:Geometry,maxSide?:number){
  if(!geometry.quad)throw new Error("Frame missing");
  const bounds=quadSize(geometry.quad,source.width,source.height);
  const rect=cropRect(bounds.width,bounds.height,geometry.crop);
  const size=renderSize(rect,geometry.rotation,maxSide);
  const temp=document.createElement("canvas");
  try{
    const ctx=drawRaster(temp,source,{crop:{left:0,right:0,top:0,bottom:0},rotation:0},maxSide?Math.max(maxSide,2400):undefined);
    const raw=ctx.getImageData(0,0,temp.width,temp.height);
    canvas.width=size.width;canvas.height=size.height;
    const out=canvas.getContext("2d",{willReadFrequently:true});if(!out)throw new Error("Canvas unavailable");
    const map=projectiveMap(geometry.quad);
    return {ctx:out,write:(y:number,rows:number,transform?:(data:Uint8ClampedArray)=>void)=>{
      const tile=out.createImageData(size.width,rows);
      warpTile(raw.data,raw.width,raw.height,tile.data,size.width,size.height,y,map,rect,bounds.width,bounds.height,geometry.rotation);
      transform?.(tile.data);out.putImageData(tile,0,y);
    }};
  }finally{temp.width=1;temp.height=1;}
}
export function drawRaster(canvas:HTMLCanvasElement,source:RasterSource,geometry:Geometry,maxSide?:number){
  if(geometry.quad){const warp=prepareWarp(canvas,source,geometry,maxSide);for(let y=0;y<canvas.height;y+=64)warp.write(y,Math.min(64,canvas.height-y));return warp.ctx;}
  const rect=cropRect(source.width,source.height,geometry.crop);
  const size=renderSize(rect,geometry.rotation,maxSide);
  canvas.width=size.width;canvas.height=size.height;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  if(!ctx)throw new Error("Canvas unavailable");
  ctx.save();
  ctx.translate(size.width/2,size.height/2);
  ctx.rotate(geometry.rotation*Math.PI/180);
  ctx.drawImage(source.image,rect.x,rect.y,rect.width,rect.height,-size.drawWidth/2,-size.drawHeight/2,size.drawWidth,size.drawHeight);
  ctx.restore();
  return ctx;
}
export function renderPreview(canvas:HTMLCanvasElement,source:RasterSource,geometry:Geometry,maxSide:number,settings?:ConversionSettings){
  const ctx=drawRaster(canvas,source,geometry,maxSide);
  if(settings){const frame=ctx.getImageData(0,0,canvas.width,canvas.height);createFilmTransform(settings)(frame.data);ctx.putImageData(frame,0,0);}
}
export type ExportFormat="image/jpeg"|"image/png";
export async function exportRaster(source:RasterSource,geometry:Geometry,settings:ConversionSettings,format:ExportFormat,signal:AbortSignal,onProgress:(value:number)=>void):Promise<Blob>{
  const canvas=document.createElement("canvas");
  const check=()=>{if(signal.aborted)throw new DOMException("Export cancelled","AbortError");};
  try{
    check();
    const warp=geometry.quad?prepareWarp(canvas,source,geometry):null;
    const ctx=warp?warp.ctx:drawRaster(canvas,source,geometry);
    const transform=createFilmTransform(settings);
    // Bound working RGBA memory; the full output canvas remains full-resolution.
    const rows=Math.max(1,Math.min(128,Math.floor(1_000_000/canvas.width)));
    for(let y=0;y<canvas.height;y+=rows){
      check();
      const height=Math.min(rows,canvas.height-y);
      if(warp)warp.write(y,height,transform);else{const frame=ctx.getImageData(0,y,canvas.width,height);transform(frame.data);ctx.putImageData(frame,0,y);}
      onProgress(Math.round(95*Math.min(canvas.height,y+rows)/canvas.height));
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
    check();
    if(format==="image/jpeg"){ctx.globalCompositeOperation="destination-over";ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);}
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value&&value.size&&value.type===format?resolve(value):reject(new Error("Export encoding unavailable")),format,0.95));
    check();onProgress(100);return blob;
  }finally{canvas.width=1;canvas.height=1;}
}
