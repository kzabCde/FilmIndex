/** Local roll queue and uncompressed ZIP writer (JPEG/PNG are already compressed). */
export const MAX_FRAMES=100;
export const MAX_QUEUE_BYTES=512*1024*1024;
export const MAX_ZIP_BYTES=256*1024*1024;
export const ROLL_KEY="filmindex-roll-log-v1";
export const SCAN_KEY="filmindex-roll-scan-v1";
export type RollOption={id:string;film:string;camera:string;framesTotal:number};
export function readRolls(raw:string|null):RollOption[]{
 try{const list:unknown=JSON.parse(raw??"[]");if(!Array.isArray(list))return [];return list.filter(x=>x&&typeof x.id==="string"&&typeof x.film==="string"&&typeof x.camera==="string"&&Number.isFinite(x.framesTotal));}catch{return [];}
}
export type ScanNote={count:number;date:string};
export function readScanNotes(raw:string|null):Record<string,ScanNote>{
 try{const obj:unknown=JSON.parse(raw??"{}");if(!obj||typeof obj!=="object"||Array.isArray(obj))return {};
 return Object.fromEntries(Object.entries(obj).filter(([,v])=>v&&Number.isInteger(v.count)&&v.count>=0&&v.count<=MAX_FRAMES&&typeof v.date==="string"));}catch{return {};}
}
export function queueCapacity(existing:readonly {size:number}[],incoming:readonly {size:number}[]){
 let bytes=existing.reduce((sum,f)=>sum+f.size,0),count=existing.length,accepted=0;
 for(const f of incoming){if(count>=MAX_FRAMES||bytes+f.size>MAX_QUEUE_BYTES)break;bytes+=f.size;count++;accepted++;}
 return accepted;
}
export function frameName(name:string,index:number,extension:string){
 const clean=name.replace(/\.[^.]+$/,"").replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_").slice(0,100)||"frame";
 return String(index+1).padStart(3,"0")+"-"+clean+"-positive."+extension;
}
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes:Uint8Array,previous=0){let c=(previous^0xffffffff)>>>0;for(const b of bytes)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
const header=(length:number)=>{const buffer=new ArrayBuffer(length);return {buffer,view:new DataView(buffer)};};
const u16=(v:DataView,o:number,n:number)=>v.setUint16(o,n,true);
const u32=(v:DataView,o:number,n:number)=>v.setUint32(o,n,true);
export async function createZip(entries:readonly {name:string;blob:Blob}[],signal?:AbortSignal):Promise<Blob>{
 const check=()=>{if(signal?.aborted)throw new DOMException("Cancelled","AbortError");};
 if(entries.length>65535||entries.reduce((n,e)=>n+e.blob.size,0)>MAX_ZIP_BYTES)throw new RangeError("ZIP limit");
 const body:BlobPart[]=[],central:BlobPart[]=[];let offset=0,centralSize=0;
 for(const e of entries){
  check();const name=new TextEncoder().encode(e.name);if(name.length>65535)throw new RangeError("ZIP filename");
  let crc=0;for(let start=0;start<e.blob.size;start+=1024*1024){check();crc=crc32(new Uint8Array(await e.blob.slice(start,start+1024*1024).arrayBuffer()),crc);}
  const local=header(30),v=local.view;u32(v,0,0x04034b50);u16(v,4,20);u16(v,6,0x800);u16(v,12,33);u32(v,14,crc);u32(v,18,e.blob.size);u32(v,22,e.blob.size);u16(v,26,name.length);
  const cd=header(46),d=cd.view;u32(d,0,0x02014b50);u16(d,4,20);u16(d,6,20);u16(d,8,0x800);u16(d,14,33);u32(d,16,crc);u32(d,20,e.blob.size);u32(d,24,e.blob.size);u16(d,28,name.length);u32(d,42,offset);
  body.push(local.buffer,name,e.blob);central.push(cd.buffer,name);offset+=30+name.length+e.blob.size;centralSize+=46+name.length;
 }
 check();const end=header(22);u32(end.view,0,0x06054b50);u16(end.view,8,entries.length);u16(end.view,10,entries.length);u32(end.view,12,centralSize);u32(end.view,16,offset);
 return new Blob([...body,...central,end.buffer],{type:"application/zip"});
}
