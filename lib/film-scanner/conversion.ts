/** M02 conversion for browser-decoded sRGB raster data. Not a calibrated scanner/RAW profile. */
export type FilmMode = "color-negative" | "black-white" | "slide";
export type RGB = readonly [number, number, number];
export type ConversionSettings = {
  mode: FilmMode;
  base: RGB;
  exposure: number;
  contrast: number;
  red: number;
  green: number;
  blue: number;
  densityRange: number;
};
export const PREVIEW_MAX_SIDE = 1800;
export const DEFAULT_SETTINGS: ConversionSettings = {
  mode: "color-negative", base: [255,255,255], exposure: 0, contrast: 0,
  red: 100, green: 100, blue: 100, densityRange: 1.4,
};
const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
const linear = (v: number) => { const x=clamp(v/255); return x<=0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4; };
const srgb = (v: number) => { const x=clamp(v); return x<=0.0031308 ? 12.92*x : 1.055*x**(1/2.4)-0.055; };
const luminance = (r:number,g:number,b:number) => 0.2126*r+0.7152*g+0.0722*b;
const linearLut = Array.from({length:256},(_,i)=>linear(i));
const density = (value: number, base: number) => Math.max(0,-Math.log10(Math.max(1e-5,value)/Math.max(1e-5,base)));
function validate(data: Uint8ClampedArray,width:number,height:number) {
  if (!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<1||height<1||data.length!==width*height*4) throw new RangeError("Invalid RGBA buffer");
}
/** Heuristic: brightest 20% of opaque border samples, retaining actual RGB triplets. */
export function estimateFilmBase(data: Uint8ClampedArray,width:number,height:number): RGB {
  validate(data,width,height);
  const border=Math.max(1,Math.round(Math.min(width,height)*0.05));
  const stride=Math.max(1,Math.floor(Math.max(width,height)/400));
  const samples: {rgb: RGB; score:number}[]=[];
  for(let y=0;y<height;y+=stride) for(let x=0;x<width;x+=stride) {
    if(x>=border&&x<width-border&&y>=border&&y<height-border) continue;
    const i=(y*width+x)*4;
    if(data[i+3]<240) continue;
    const rgb:RGB=[data[i],data[i+1],data[i+2]];
    samples.push({rgb,score:luminance(...rgb)});
  }
  if(!samples.length) return [255,255,255];
  samples.sort((a,b)=>b.score-a.score);
  const n=Math.max(1,Math.ceil(samples.length*0.2));
  const median=(c:0|1|2)=>{const sorted=samples.slice(0,n).map(s=>s.rgb[c]).sort((a,b)=>a-b);return Math.max(1,sorted[Math.floor(n/2)]);};
  return [median(0),median(1),median(2)];
}
/** Sample a bounded opaque neighborhood on the uncropped, unconverted preview. */
export function sampleFilmBase(data: Uint8ClampedArray,width:number,height:number,x:number,y:number,radius=3): RGB | null {
  validate(data,width,height);
  const cx=Math.round(clamp(x,0,width-1)),cy=Math.round(clamp(y,0,height-1));
  const r=Math.max(0,Math.min(20,Math.round(radius)));
  const sum=[0,0,0];let n=0;
  for(let yy=Math.max(0,cy-r);yy<=Math.min(height-1,cy+r);yy++) for(let xx=Math.max(0,cx-r);xx<=Math.min(width-1,cx+r);xx++){
    const i=(yy*width+xx)*4;if(data[i+3]<240)continue;
    for(let c=0;c<3;c++)sum[c]+=data[i+c];n++;
  }
  return n?[Math.max(1,Math.round(sum[0]/n)),Math.max(1,Math.round(sum[1]/n)),Math.max(1,Math.round(sum[2]/n))]:null;
}
/** Reusable transform with fixed LUTs: identical color math for preview and full-resolution tiles. */
export function createFilmTransform(settings: ConversionSettings): (data: Uint8ClampedArray)=>void {
  const {mode,base}=settings;
  const gain=2**clamp(settings.exposure,-3,3);
  const contrast=Math.max(0,1+clamp(settings.contrast,-80,100)/100);
  const range=clamp(settings.densityRange,0.2,3);
  const gains=[settings.red,settings.green,settings.blue].map(v=>clamp(v,25,200)/100);
  const tone=(v:number,c:number)=>Math.round(255*srgb(clamp(((v*gain-0.18)*contrast+0.18)*gains[c])));
  const tables=[0,1,2].map(c=>Uint8ClampedArray.from(linearLut,v=>tone(mode==="slide"?v:density(v,linear(base[c]))/range,c)));
  const bw=Float64Array.from(linearLut,v=>v);
  const baseLuma=luminance(linear(base[0]),linear(base[1]),linear(base[2]));
  return data=>{
    if(data.length%4!==0) throw new RangeError("Invalid RGBA buffer");
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]===0) continue;
      if(mode==="black-white"){
        const d=density(luminance(bw[data[i]],bw[data[i+1]],bw[data[i+2]]),baseLuma)/range;
        const v=Math.round(255*srgb(clamp((d*gain-0.18)*contrast+0.18)));
        data[i]=v;data[i+1]=v;data[i+2]=v;
      }else{
        data[i]=tables[0][data[i]];data[i+1]=tables[1][data[i+1]];data[i+2]=tables[2][data[i+2]];
      }
    }
  };
}
