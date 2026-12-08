import type { RasterSource } from "./decoder";
import { cropRect, renderSize, type CropMargins, type Rotation } from "./geometry";
import { createFilmTransform, type ConversionSettings } from "./conversion";
import { quadSize, projectiveMap, warpTile, type Quad } from "./frame";
import {createDarkroomTransform,detailRows,type DarkroomSettings} from "./darkroom";
import {createTileProcessor} from "./tile-processor";
function applyDetail(ctx:CanvasRenderingContext2D,y:number,rows:number,settings:DarkroomSettings,previous:Uint8ClampedArray|null){
  const w=ctx.canvas.width,h=ctx.canvas.height,top=Math.max(0,y-1),bottom=Math.min(h,y+rows+1);
  const raw=ctx.getImageData(0,top,w,bottom-top);
  if(previous&&y>0)raw.data.set(previous,0);
  const last=raw.data.slice((y-top+rows-1)*w*4,(y-top+rows)*w*4);
  const output=detailRows(raw.data,w,bottom-top,y-top,rows,settings);
  const tile=ctx.createImageData(w,rows);tile.data.set(output);ctx.putImageData(tile,0,y);
  return last;
}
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
export function renderPreview(canvas:HTMLCanvasElement,source:RasterSource,geometry:Geometry,maxSide:number,settings?:ConversionSettings,darkroom?:DarkroomSettings){
  const ctx=drawRaster(canvas,source,geometry,maxSide);
  if(settings){const frame=ctx.getImageData(0,0,canvas.width,canvas.height);createFilmTransform(settings)(frame.data);if(darkroom)createDarkroomTransform(darkroom,settings.mode==="black-white")(frame.data);ctx.putImageData(frame,0,0);
    if(darkroom&&(darkroom.sharpen||darkroom.denoise))applyDetail(ctx,0,canvas.height,darkroom,null);}
}
export type ExportFormat="image/jpeg"|"image/png";
export async function exportRaster(source:RasterSource,geometry:Geometry,settings:ConversionSettings,format:ExportFormat,signal:AbortSignal,onProgress:(value:number)=>void,darkroom?:DarkroomSettings):Promise<Blob>{
  const canvas=document.createElement("canvas");
  const check=()=>{if(signal.aborted)throw new DOMException("Export cancelled","AbortError");};
  let processor:ReturnType<typeof createTileProcessor>|undefined;
  try{
    check();
    const warp=geometry.quad?prepareWarp(canvas,source,geometry):null;
    const ctx=warp?warp.ctx:drawRaster(canvas,source,geometry);
    const convert=createFilmTransform(settings),grade=darkroom?createDarkroomTransform(darkroom,settings.mode==="black-white"):null;
    const transform=(data:Uint8ClampedArray)=>{convert(data);grade?.(data);};
    processor=createTileProcessor(settings,darkroom,transform,signal);
    const detail=!!(darkroom&&(darkroom.sharpen||darkroom.denoise));
    // Bound working RGBA memory; the full output canvas remains full-resolution.
    const rows=Math.max(1,Math.min(128,Math.floor(1_000_000/canvas.width)));
    for(let y=0;y<canvas.height;y+=rows){
      check();
      const height=Math.min(rows,canvas.height-y);
      if(warp)warp.write(y,height);
      const frame=ctx.getImageData(0,y,canvas.width,height);await processor.run(frame.data);ctx.putImageData(frame,0,y);
      onProgress(Math.round((detail?50:95)*Math.min(canvas.height,y+rows)/canvas.height));
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
    if(detail&&darkroom){let previous:Uint8ClampedArray|null=null;for(let y=0;y<canvas.height;y+=rows){check();previous=applyDetail(ctx,y,Math.min(rows,canvas.height-y),darkroom,previous);onProgress(50+Math.round(45*Math.min(canvas.height,y+rows)/canvas.height));await new Promise<void>(resolve=>setTimeout(resolve,0));}}
    check();
    if(format==="image/jpeg"){ctx.globalCompositeOperation="destination-over";ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);}
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value&&value.size&&value.type===format?resolve(value):reject(new Error("Export encoding unavailable")),format,0.95));
    check();onProgress(100);return blob;
  }finally{processor?.dispose();canvas.width=1;canvas.height=1;}
}
