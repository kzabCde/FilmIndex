/** Browser-native decoding normalizes EXIF orientation and color management. */
export const MAX_FILE_BYTES=80*1024*1024;
export const MAX_SOURCE_PIXELS=40_000_000;
export type RasterSource={file:File;image:ImageBitmap|HTMLImageElement|HTMLCanvasElement;bitDepth?:8|16;width:number;height:number;dispose:()=>void};
export type InputKind="jpeg"|"png"|"webp"|"tiff"|"heic";
export function detectRasterKind(bytes:Uint8Array):InputKind|null {
  if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return "jpeg";
  if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return "png";
  if(bytes.length>=12&&[82,73,70,70].every((v,i)=>bytes[i]===v)&&[87,69,66,80].every((v,i)=>bytes[i+8]===v))return "webp";
  if(bytes.length>=4&&((bytes[0]===73&&bytes[1]===73&&bytes[2]===42&&bytes[3]===0)||(bytes[0]===77&&bytes[1]===77&&bytes[2]===0&&bytes[3]===42)))return "tiff";
  if(bytes.length>=12&&String.fromCharCode(...bytes.slice(4,8))==="ftyp"){
    const brands=["heic","heix","hevc","hevx","heim","heis","mif1","msf1"];
    if(brands.includes(String.fromCharCode(...bytes.slice(8,12))))return "heic";
    for(let i=16;i+4<=bytes.length;i+=4)if(brands.includes(String.fromCharCode(...bytes.slice(i,i+4))))return "heic";
  }
  return null;
}
export type DecodeErrorCode="format"|"size"|"decode"|"pixels"|"advanced";
export class RasterError extends Error { readonly code:DecodeErrorCode; constructor(code:DecodeErrorCode){super(code);this.code=code;this.name="RasterError";} }
function checkPixels(width:number,height:number){
  if(!width||!height)throw new RasterError("decode");
  if(width*height>MAX_SOURCE_PIXELS)throw new RasterError("pixels");
}
export async function decodeRaster(file:File):Promise<RasterSource>{
  if(file.size>MAX_FILE_BYTES)throw new RasterError("size");
  const header=new Uint8Array(await file.slice(0,256).arrayBuffer()),kind=detectRasterKind(header);
  if(!kind)throw new RasterError("format");
  if(kind==="png"&&header.length>=24){const view=new DataView(header.buffer);checkPixels(view.getUint32(16),view.getUint32(20));}
  if(kind==="webp"&&header.length>=30&&String.fromCharCode(...header.slice(12,16))==="VP8X"){const n=(i:number)=>1+header[i]+header[i+1]*256+header[i+2]*65536;checkPixels(n(24),n(27));}
  if(kind==="tiff"){
    try{
      const {decodeBaselineTiff}=await import("./tiff");
      const raster=decodeBaselineTiff(await file.arrayBuffer(),MAX_SOURCE_PIXELS);
      const canvas=document.createElement("canvas");canvas.width=raster.width;canvas.height=raster.height;
      const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas unavailable");
      ctx.putImageData(new ImageData(raster.data,raster.width,raster.height),0,0);
      return {file,image:canvas,width:raster.width,height:raster.height,bitDepth:raster.bitDepth,dispose:()=>{canvas.width=1;canvas.height=1;}};
    }catch(e){throw new RasterError(e instanceof RangeError?"pixels":"advanced");}
  }
  if(typeof createImageBitmap==="function"){
    let bitmap:ImageBitmap|undefined;
    try {bitmap=await createImageBitmap(file,{imageOrientation:"from-image",colorSpaceConversion:"default"});}catch{ /* browser image fallback */ }
    if(bitmap){
      try{checkPixels(bitmap.width,bitmap.height);}catch(e){bitmap.close();throw e;}
      const image=bitmap;
      return {file,image,width:image.width,height:image.height,dispose:()=>image.close()};
    }
  }
  const url=URL.createObjectURL(file);
  const image=new Image();
  try{
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new RasterError(kind==="heic"?"advanced":"decode"));image.src=url;});
    checkPixels(image.naturalWidth,image.naturalHeight);
    return {file,image,width:image.naturalWidth,height:image.naturalHeight,dispose:()=>{image.src="";}};
  }catch(e){image.src="";throw e;}finally{URL.revokeObjectURL(url);}
}
