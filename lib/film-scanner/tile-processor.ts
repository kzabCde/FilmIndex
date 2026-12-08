import type {ConversionSettings} from "./conversion";
import type {DarkroomSettings} from "./darkroom";
/** One worker per export. Keep the original tile until successful reply for safe CPU fallback. */
export function createTileProcessor(settings:ConversionSettings,darkroom:DarkroomSettings|undefined,fallback:(pixels:Uint8ClampedArray)=>void,signal:AbortSignal){
 let worker:Worker|null=null,id=0;
 try{if(typeof Worker!=="undefined")worker=new Worker(new URL("./processing.worker.ts",import.meta.url),{type:"module"});}catch{/* synchronous fallback */}
 const dispose=()=>{worker?.terminate();worker=null;};
 async function run(pixels:Uint8ClampedArray){
  if(signal.aborted)throw new DOMException("Cancelled","AbortError");
  if(!worker){fallback(pixels);return;}
  const active=worker,request=++id;
  try{
   const result=await new Promise<ArrayBuffer>((resolve,reject)=>{
    const finish=()=>{clearTimeout(timer);active.removeEventListener("message",message);active.removeEventListener("error",error);signal.removeEventListener("abort",abort);};
    const message=(e:MessageEvent<{id:number;pixels?:ArrayBuffer;error?:boolean}>)=>{if(e.data.id!==request)return;finish();if(e.data.error||!e.data.pixels)reject(new Error("Worker failed"));else resolve(e.data.pixels);};
    const error=()=>{finish();reject(new Error("Worker failed"));};
    const abort=()=>{finish();reject(new DOMException("Cancelled","AbortError"));};
    const timer=setTimeout(error,5000);
    active.addEventListener("message",message);active.addEventListener("error",error);signal.addEventListener("abort",abort,{once:true});
    const copy=new Uint8ClampedArray(pixels);try{active.postMessage({id:request,pixels:copy.buffer,settings,darkroom},[copy.buffer]);}catch(e){finish();reject(e);}
   });
   if(signal.aborted)throw new DOMException("Cancelled","AbortError");
   if(result.byteLength!==pixels.byteLength)throw new Error("Worker size mismatch");
   pixels.set(new Uint8ClampedArray(result));
  }catch(e){dispose();if(signal.aborted)throw e;fallback(pixels);}
 }
 return {run,dispose};
}
