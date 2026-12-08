/** M05 post-conversion adjustments on encoded sRGB; defaults are pixel-identical. */
export type CurveChannel="master"|"red"|"green"|"blue";
export type Curve=readonly [number,number,number,number,number];
export type DarkroomSettings={
  highlights:number;shadows:number;whites:number;blacks:number;temperature:number;tint:number;
  saturation:number;vibrance:number;sharpen:number;denoise:number;
  curves:Record<CurveChannel,Curve>;
};
export const IDENTITY_CURVE:Curve=[0,64,128,192,255];
export const DEFAULT_DARKROOM:DarkroomSettings={highlights:0,shadows:0,whites:0,blacks:0,temperature:0,tint:0,saturation:0,vibrance:0,sharpen:0,denoise:0,curves:{master:IDENTITY_CURVE,red:IDENTITY_CURVE,green:IDENTITY_CURVE,blue:IDENTITY_CURVE}};
export const adjustmentKeys=["highlights","shadows","whites","blacks","temperature","tint","saturation","vibrance","sharpen","denoise"] as const;
export type AdjustmentKey=typeof adjustmentKeys[number];
export type FilmStockOption={slug:string;name:string;iso:number;process:string;filmType:string};
export function stockMode(stock:FilmStockOption):"color-negative"|"black-white"|"slide"|null{
  const type=stock.filmType.toLowerCase();
  if(/slide|reversal|positive/.test(type))return "slide";
  if(/black|white|monochrome|b&w/.test(type))return "black-white";
  if(/color|colour/.test(type)&&/negative/.test(type))return "color-negative";
  return null;
}
const clamp=(v:number,min=0,max=255)=>Math.min(max,Math.max(min,v));
export function curveLut(curve:Curve):Uint8ClampedArray{
  const xs=[0,64,128,192,255];
  return Uint8ClampedArray.from({length:256},(_,i)=>{const k=i<64?0:i<128?1:i<192?2:3;return curve[k]+(curve[k+1]-curve[k])*(i-xs[k])/(xs[k+1]-xs[k]);});
}
export function normalizeDarkroom(input:unknown):DarkroomSettings|null{
  if(!input||typeof input!=="object")return null;
  const obj=input as Record<string,unknown>;
  const result={...DEFAULT_DARKROOM,curves:{...DEFAULT_DARKROOM.curves}};
  for(const key of adjustmentKeys){const value=obj[key];if(typeof value!=="number"||!Number.isFinite(value))return null;result[key]=clamp(value,key==="sharpen"||key==="denoise"?0:-100,100);}
  if(!obj.curves||typeof obj.curves!=="object")return null;
  for(const channel of ["master","red","green","blue"] as const){
    const v=(obj.curves as Record<string,unknown>)[channel];
    if(!Array.isArray(v)||v.length!==5||!v.every(n=>typeof n==="number"&&Number.isFinite(n)))return null;
    result.curves[channel]=v.map(n=>clamp(n)) as unknown as Curve;
  }
  return result;
}
export function createDarkroomTransform(s:DarkroomSettings,monochrome=false):(data:Uint8ClampedArray)=>void{
  const master=curveLut(s.curves.master),channels=[curveLut(s.curves.red),curveLut(s.curves.green),curveLut(s.curves.blue)];
  const tone=Uint8ClampedArray.from({length:256},(_,i)=>{
    const x=i/255;
    return master[Math.round(clamp(i+64*(s.shadows/100)*(1-x)**2*4*x+64*(s.highlights/100)*x*x*4*(1-x)+48*(s.whites/100)*x**5+48*(s.blacks/100)*(1-x)**5))];
  });
  const temp=monochrome?0:s.temperature*.35,tint=monochrome?0:s.tint*.25;
  const sat=monochrome?0:s.saturation/100,vib=monochrome?0:s.vibrance/100;
  const tables=[temp+tint/2,-tint,-temp+tint/2].map((shift,c)=>Uint8ClampedArray.from({length:256},(_,i)=>monochrome?tone[i]:channels[c][Math.round(clamp(tone[i]+shift))]));
  return data=>{
    for(let i=0;i<data.length;i+=4){
      if(!data[i+3])continue;
      let r=tables[0][data[i]],g=tables[1][data[i+1]],b=tables[2][data[i+2]];
      if(!monochrome&&(sat!==0||vib!==0)){
        const l=.2126*r+.7152*g+.0722*b,spread=(Math.max(r,g,b)-Math.min(r,g,b))/255;
        const gain=Math.max(0,1+sat+vib*(1-spread));
        r=clamp(l+(r-l)*gain);g=clamp(l+(g-l)*gain);b=clamp(l+(b-l)*gain);
      }
      data[i]=r;data[i+1]=g;data[i+2]=b;
    }
  };
}
export type Histogram={red:number[];green:number[];blue:number[];luma:number[]};
export function histogram(data:Uint8ClampedArray):Histogram{
  const result:Histogram={red:Array(64).fill(0),green:Array(64).fill(0),blue:Array(64).fill(0),luma:Array(64).fill(0)};
  for(let i=0;i<data.length;i+=4){if(!data[i+3])continue;result.red[data[i]>>2]++;result.green[data[i+1]>>2]++;result.blue[data[i+2]>>2]++;result.luma[Math.floor((.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])/4)]++;}
  return result;
}
/** One-pixel halo; output depends only on untouched input neighbors. Transparent neighbors are excluded. */
export function detailRows(input:Uint8ClampedArray,width:number,height:number,start:number,count:number,s:Pick<DarkroomSettings,"sharpen"|"denoise">):Uint8ClampedArray{
  const out=new Uint8ClampedArray(width*count*4),strength=s.sharpen/100,noise=s.denoise/100;
  for(let y=0;y<count;y++)for(let x=0;x<width;x++){
    const iy=y+start,i=(iy*width+x)*4,j=(y*width+x)*4;out[j+3]=input[i+3];
    if(!input[i+3]){out.set(input.subarray(i,i+4),j);continue;}
    const neighbors=[(iy*width+Math.max(0,x-1))*4,(iy*width+Math.min(width-1,x+1))*4,(Math.max(0,iy-1)*width+x)*4,(Math.min(height-1,iy+1)*width+x)*4];
    for(let c=0;c<3;c++){const center=input[i+c];let sum=center*2,n=2;for(const k of neighbors)if(input[k+3]){sum+=input[k+c];n++;}
      const avg=sum/n,delta=center-avg;const smoothing=Math.abs(delta)<24?noise*.8:noise*.15;out[j+c]=center+delta*(strength*1.4-smoothing);}
  }
  return out;
}
export type SavedPreset={id:string;name:string;settings:DarkroomSettings};
export const PRESET_KEY="filmindex.darkroom.presets.v1";
export function parsePresets(raw:string|null):SavedPreset[]{
  try{const list:unknown=JSON.parse(raw??"[]");if(!Array.isArray(list))return [];
    return list.slice(0,30).flatMap(p=>{if(!p||typeof p.id!=="string"||typeof p.name!=="string"||!p.name.trim())return [];const settings=normalizeDarkroom(p.settings);return settings?[{id:p.id.slice(0,100),name:p.name.slice(0,60),settings}]:[];});}catch{return [];}
}
export type History<T>={past:T[];present:T;future:T[];group:string|null;time:number};
export function initialHistory<T>(present:T):History<T>{return {past:[],present,future:[],group:null,time:0};}
export function recordEdit<T>(h:History<T>,next:T,group:string|null=null,time=0):History<T>{
  if(JSON.stringify(h.present)===JSON.stringify(next))return h;
  const coalesce=!!group&&group===h.group&&time>=h.time&&time-h.time<500&&h.future.length===0;
  return {past:coalesce?h.past:[...h.past.slice(-49),h.present],present:next,future:[],group,time};
}
export function undoEdit<T>(h:History<T>):History<T>{return h.past.length?{past:h.past.slice(0,-1),present:h.past[h.past.length-1],future:[h.present,...h.future],group:null,time:0}:h;}
export function redoEdit<T>(h:History<T>):History<T>{return h.future.length?{past:[...h.past,h.present],present:h.future[0],future:h.future.slice(1),group:null,time:0}:h;}
