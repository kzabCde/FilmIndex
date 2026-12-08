import { MAX_SOURCE_PIXELS } from "./decoder";

/** Prefer a rear camera and a high-resolution stream, but never require an exact resolution. */
export function cameraConstraints(deviceId?:string): MediaStreamConstraints {
  return { audio:false, video:{ ...(deviceId?{deviceId:{exact:deviceId}}:{facingMode:{ideal:"environment"}}), width:{ideal:3840}, height:{ideal:2160} } };
}
export function stopStream(stream:MediaStream|null|undefined):void { stream?.getTracks().forEach(track=>track.stop()); }
export type CameraIssue="unsupported"|"permission"|"missing"|"busy"|"failed"|"interrupted"|"capture"|"file";
export function cameraIssue(error:unknown):CameraIssue {
  const name=typeof error==="object"&&error!==null&&"name" in error?String(error.name):"";
  if(["NotAllowedError","SecurityError","PermissionDeniedError"].includes(name))return "permission";
  if(["NotFoundError","DevicesNotFoundError","OverconstrainedError"].includes(name))return "missing";
  if(["NotReadableError","TrackStartError","AbortError"].includes(name))return "busy";
  return "failed";
}
export function previewDimensions(width:number,height:number,maxSide=640){
  if(width<=0||height<=0)return {width:0,height:0};
  const scale=Math.min(1,maxSide/Math.max(width,height));
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))};
}
type PhotoCapture={takePhoto:()=>Promise<Blob>};
type PhotoConstructor=new(track:MediaStreamTrack)=>PhotoCapture;
export type CameraPhoto={file:File; method:"photo"|"video"|"native"};
export async function captureCameraPhoto(video:HTMLVideoElement,track:MediaStreamTrack,signal:AbortSignal):Promise<CameraPhoto>{
  const check=()=>{if(signal.aborted)throw new DOMException("Capture cancelled","AbortError");};
  check();
  const Photo=(globalThis as typeof globalThis & {ImageCapture?:PhotoConstructor}).ImageCapture;
  if(Photo){
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{
      const blob=await Promise.race([new Photo(track).takePhoto(),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error("Still photo timeout")),5000);})]);
      check();
      if(blob.size&&["image/jpeg","image/png","image/webp"].includes(blob.type)){
        const ext=blob.type==="image/png"?"png":blob.type==="image/webp"?"webp":"jpg";
        return {file:new File([blob],`film-camera-${Date.now()}.${ext}`,{type:blob.type}),method:"photo"};
      }
    }catch{check();}finally{if(timer!==undefined)clearTimeout(timer);}
  }
  check();
  const width=video.videoWidth,height=video.videoHeight;
  if(!width||!height||width*height>MAX_SOURCE_PIXELS||video.readyState<2)throw new Error("No usable video frame");
  const canvas=document.createElement("canvas");
  try{
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Canvas unavailable");
    ctx.drawImage(video,0,0,width,height);
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?.size&&b.type==="image/jpeg"?resolve(b):reject(new Error("Capture encoding failed")),"image/jpeg",0.98));
    check();
    return {file:new File([blob],`film-camera-${Date.now()}.jpg`,{type:blob.type}),method:"video"};
  }finally{canvas.width=1;canvas.height=1;}
}
