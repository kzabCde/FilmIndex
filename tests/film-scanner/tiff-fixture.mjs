export function tiffFixture({depth=16,orientation=1,little=true,compression=1}={}){
 const count=10,offset=8+2+count*12+4,bytes=depth/8;
 const buffer=new ArrayBuffer(offset+4*bytes),v=new DataView(buffer);
 v.setUint16(0,little?0x4949:0x4d4d);v.setUint16(2,42,little);v.setUint32(4,8,little);v.setUint16(8,count,little);
 const entries=[[256,4,2],[257,4,2],[258,3,depth],[259,3,compression],[262,3,1],[273,4,offset],[274,3,orientation],[277,3,1],[278,4,2],[279,4,4*bytes]];
 entries.forEach(([tag,type,value],i)=>{const at=10+i*12;v.setUint16(at,tag,little);v.setUint16(at+2,type,little);v.setUint32(at+4,1,little);if(type===3)v.setUint16(at+8,value,little);else v.setUint32(at+8,value,little);});
 [0,64,128,255].forEach((n,i)=>{if(depth===8)v.setUint8(offset+i,n);else v.setUint16(offset+i*2,n*257,little);});
 return buffer;
}
