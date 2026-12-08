/** Browser-native decoding normalizes EXIF orientation and color management. */
export const MAX_FILE_BYTES=80*1024*1024;
export const MAX_SOURCE_PIXELS=40_000_000;
export type RasterSource={file:File;image:ImageBitmap|HTMLImageElement;width:number;height:number;dispose:()=>void};
export type InputKind="jpeg"|"png"|"webp";
export function detectRasterKind(bytes:Uint8Array):InputKind|null {
  if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return "jpeg";
  if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return "png";
  if(bytes.length>=12&&[82,73,70,70].every((v,i)=>bytes[i]===v)&&[87,69,66,80].every((v,i)=>bytes[i+8]===v))return "webp";
  return null;
}
export type DecodeErrorCode="format"|"size"|"decode"|"pixels";
export class RasterError extends Error { readonly code:DecodeErrorCode; constructor(code:DecodeErrorCode){super(code);this.code=code;this.name="RasterError";} }
function checkPixels(width:number,height:number){
  if(!width||!height)throw new RasterError("decode");
  if(width*height>MAX_SOURCE_PIXELS)throw new RasterError("pixels");
}
export async function decodeRaster(file:File):Promise<RasterSource>{
  if(file.size>MAX_FILE_BYTES)throw new RasterError("size");
  if(!detectRasterKind(new Uint8Array(await file.slice(0,12).arrayBuffer())))throw new RasterError("format");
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
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new RasterError("decode"));image.src=url;});
    checkPixels(image.naturalWidth,image.naturalHeight);
    return {file,image,width:image.naturalWidth,height:image.naturalHeight,dispose:()=>{image.src="";}};
  }catch(e){image.src="";throw e;}finally{URL.revokeObjectURL(url);}
}
