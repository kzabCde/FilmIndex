import {createFilmTransform,type ConversionSettings} from "./conversion";
import {createDarkroomTransform,type DarkroomSettings} from "./darkroom";
type Request={id:number;pixels:ArrayBuffer;settings:ConversionSettings;darkroom?:DarkroomSettings};
const scope=globalThis as unknown as {onmessage:(e:MessageEvent<Request>)=>void;postMessage:(value:unknown,transfer:Transferable[])=>void};
scope.onmessage=({data})=>{
 try{const pixels=new Uint8ClampedArray(data.pixels);createFilmTransform(data.settings)(pixels);if(data.darkroom)createDarkroomTransform(data.darkroom,data.settings.mode==="black-white")(pixels);scope.postMessage({id:data.id,pixels:pixels.buffer},[pixels.buffer]);}
 catch{scope.postMessage({id:data.id,error:true},[]);}
};
