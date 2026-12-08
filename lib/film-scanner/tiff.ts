/** Limited, baseline classic TIFF: single first IFD, contiguous uncompressed strips,
 * unsigned 8/16-bit gray or RGB, orientations 1–8. Output is explicitly quantized to 8-bit. */
export type TiffRaster={width:number;height:number;data:Uint8ClampedArray<ArrayBuffer>;bitDepth:8|16};
export function decodeBaselineTiff(buffer:ArrayBuffer,maxPixels=40_000_000):TiffRaster{
 const v=new DataView(buffer),bad=()=>{throw new Error("Unsupported or invalid baseline TIFF");};
 if(v.byteLength<8)throw new Error("Invalid TIFF");
 const le=v.getUint16(0)===0x4949;
 if(!le&&v.getUint16(0)!==0x4d4d||v.getUint16(2,le)!==42)return bad();
 const ifd=v.getUint32(4,le);
 if(ifd+2>v.byteLength)return bad();
 const count=v.getUint16(ifd,le);if(count>512||ifd+2+count*12+4>v.byteLength)return bad();
 const tags=new Map<number,number[]>();
 for(let i=0;i<count;i++){
  const off=ifd+2+i*12,tag=v.getUint16(off,le),type=v.getUint16(off+2,le),n=v.getUint32(off+4,le);
  if(tag===50706||tag===50707||tag===33421||tag===33422)return bad(); // Do not interpret DNG/CFA as a baseline scan.
  if(![256,257,258,259,262,273,274,277,278,279,284,339].includes(tag))continue;
  const size=type===3?2:type===4?4:0;
  if(!size||n<1||n>100000)return bad();
  const at=n*size<=4?off+8:v.getUint32(off+8,le);
  if(at+n*size>v.byteLength)return bad();
  tags.set(tag,Array.from({length:n},(_,j)=>size===2?v.getUint16(at+j*size,le):v.getUint32(at+j*size,le)));
 }
 const one=(tag:number,fallback=0)=>tags.get(tag)?.[0]??fallback;
 const w=one(256),h=one(257),samples=one(277,1),bits=tags.get(258)??[1],depth=bits[0],photo=one(262),orientation=one(274,1);
 if(!w||!h||w*h>maxPixels||!Number.isSafeInteger(w*h))throw new RangeError("TIFF pixel limit");
 if(one(259,1)!==1||one(284,1)!==1||!bits.every(b=>b===depth)||![8,16].includes(depth)||![1,3].includes(samples)||bits.length!==samples||!(tags.get(339)??[1]).every(x=>x===1)||orientation<1||orientation>8)return bad();
 if(samples===1&&photo!==0&&photo!==1||samples===3&&photo!==2)return bad();
 const offsets=tags.get(273),sizes=tags.get(279),rows=one(278,h),bytes=depth/8;
 if(!offsets||!sizes||!rows||offsets.length!==sizes.length||offsets.length!==Math.ceil(h/rows))return bad();
 const width=orientation>=5?h:w,height=orientation>=5?w:h;
 // Validate all strips before allocating output.
 for(let s=0;s<offsets.length;s++){const needed=Math.min(rows,h-s*rows)*w*samples*bytes;if(sizes[s]<needed||offsets[s]+sizes[s]>v.byteLength)return bad();}
 const data=new Uint8ClampedArray(width*height*4);
 const value=(at:number)=>depth===8?v.getUint8(at):Math.round(v.getUint16(at,le)*255/65535);
 for(let y=0;y<h;y++){
  const s=Math.floor(y/rows),row=offsets[s]+(y%rows)*w*samples*bytes;
  for(let x=0;x<w;x++){
   const xx=orientation===2||orientation===3?w-1-x:orientation===5||orientation===8?y:orientation===6||orientation===7?h-1-y:x;
   const yy=orientation===3||orientation===4?h-1-y:orientation===5||orientation===6?x:orientation===7||orientation===8?w-1-x:y;
   const i=(yy*width+xx)*4,at=row+x*samples*bytes;
   if(samples===1){const p=value(at);data[i]=data[i+1]=data[i+2]=photo===0?255-p:p;}else{data[i]=value(at);data[i+1]=value(at+bytes);data[i+2]=value(at+2*bytes);}
   data[i+3]=255;
  }
 }
 return {width,height,data,bitDepth:depth as 8|16};
}
