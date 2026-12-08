export type Point={x:number;y:number};
export type Quad=readonly [Point,Point,Point,Point]; // TL, TR, BR, BL in source normalized coordinates
export const FULL_FRAME:Quad=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
const cross=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
export function validQuad(q:Quad):boolean{
  return q.length===4&&q.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)&&q.every((p,i)=>cross(p,q[(i+1)%4],q[(i+2)%4])>0.0001);
}
export function quadSize(q:Quad,w:number,h:number){
  if(!validQuad(q))throw new RangeError("Invalid frame");
  const d=(a:Point,b:Point)=>Math.hypot((a.x-b.x)*w,(a.y-b.y)*h);
  return {width:Math.max(1,Math.round((d(q[0],q[1])+d(q[3],q[2]))/2)),height:Math.max(1,Math.round((d(q[0],q[3])+d(q[1],q[2]))/2))};
}
/** Projective mapping from unit rectangle to source quadrilateral, not a bilinear corner interpolation. */
export function projectiveMap(q:Quad):(u:number,v:number)=>Point{
  if(!validQuad(q))throw new RangeError("Invalid frame");
  const [a,b,c,d]=q;
  const dx1=b.x-c.x,dx2=d.x-c.x,dx3=a.x-b.x+c.x-d.x;
  const dy1=b.y-c.y,dy2=d.y-c.y,dy3=a.y-b.y+c.y-d.y;
  const det=dx1*dy2-dx2*dy1;
  if(Math.abs(det)<1e-10)throw new RangeError("Degenerate frame");
  const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
  const A=b.x-a.x+g*b.x,B=d.x-a.x+h*d.x,C=b.y-a.y+g*b.y,D=d.y-a.y+h*d.y;
  return (u,v)=>{const z=1+g*u+h*v;return {x:(A*u+B*v+a.x)/z,y:(C*u+D*v+a.y)/z};};
}
export type FrameCandidate={quad:Quad;score:number};
/** Conservative connected-component detector on a small luma raster. Tests both contrast polarities;
 * a closed, convex, interior region with four distinct corners is required. No auto-apply. */
export function detectFrame(data:Uint8ClampedArray,w:number,h:number):FrameCandidate|null{
  if(w<24||h<24||data.length!==w*h*4)return null;
  const n=w*h,gray=new Uint8Array(n),hist=new Uint32Array(256);
  for(let i=0;i<n;i++){const p=i*4;const v=Math.round(.2126*data[p]+.7152*data[p+1]+.0722*data[p+2]);gray[i]=v;hist[v]++;}
  let total=0;for(let i=0;i<256;i++)total+=i*hist[i];
  let count=0,sum=0,best=0,threshold=0;
  for(let i=0;i<255;i++){count+=hist[i];sum+=i*hist[i];if(!count||count===n)continue;const v=count*(n-count)*(sum/count-(total-sum)/(n-count))**2;if(v>best){best=v;threshold=i;}}
  if(best===0)return null;
  let result:FrameCandidate|null=null;
  for(const bright of [true,false]){
    const seen=new Uint8Array(n),queue=new Int32Array(n);
    for(let i=0;i<n;i++){
      if(seen[i]||(gray[i]>threshold)!==bright)continue;
      let head=0,tail=1;queue[0]=i;seen[i]=1;let touches=false,inside=0,edgeContrast=0,edgeCount=0;
      const corners=[i,i,i,i],ext=[Infinity,-Infinity,-Infinity,Infinity];
      while(head<tail){const k=queue[head++],x=k%w,y=Math.floor(k/w);inside+=gray[k];
        if(x<=1||y<=1||x>=w-2||y>=h-2)touches=true;
        const s=x+y,d=x-y;
        if(s<ext[0]){ext[0]=s;corners[0]=k;}if(d>ext[1]){ext[1]=d;corners[1]=k;}if(s>ext[2]){ext[2]=s;corners[2]=k;}if(d<ext[3]){ext[3]=d;corners[3]=k;}
        for(const j of [x>0?k-1:-1,x<w-1?k+1:-1,y>0?k-w:-1,y<h-1?k+w:-1]){
          if(j<0)continue;if((gray[j]>threshold)!==bright){edgeContrast+=Math.abs(gray[k]-gray[j]);edgeCount++;continue;}
          if(!seen[j]){seen[j]=1;queue[tail++]=j;}
        }
      }
      if(touches||tail<n*.09||tail>n*.88||edgeCount===0)continue;
      const q=corners.map(k=>({x:(k%w+.5)/w,y:(Math.floor(k/w)+.5)/h})) as unknown as Quad;
      if(!validQuad(q))continue;
      const area=Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%4].y-p.y*q[(i+1)%4].x,0))/2;
      const fill=tail/(area*n),contrast=edgeContrast/edgeCount;
      if(area<.08||fill<.75||fill>1.25||contrast<18)continue;
      const score=Math.min(1,contrast/90)*.55+Math.min(1,1-Math.abs(1-fill))*.25+Math.min(1,area/.5)*.2;
      if(score>=.48&&(!result||score>result.score))result={quad:q,score};
    }
  }
  return result;
}
export type Quality={detail:"low"|"moderate"|"high";exposure:"dark"|"bright"|"mixed"|"ok";shadowClip:number;highlightClip:number};
/** Relative heuristics on the central area, not optical focus or calibrated exposure measurements. */
export function assessQuality(data:Uint8ClampedArray,w:number,h:number):Quality{
  if(w<4||h<4||data.length!==w*h*4)return {detail:"low",exposure:"ok",shadowClip:0,highlightClip:0};
  const gray=(i:number)=>.2126*data[i*4]+.7152*data[i*4+1]+.0722*data[i*4+2];
  let n=0,low=0,high=0,sum=0,sq=0;
  for(let y=Math.max(1,Math.floor(h*.2));y<Math.min(h-1,Math.ceil(h*.8));y++)for(let x=Math.max(1,Math.floor(w*.2));x<Math.min(w-1,Math.ceil(w*.8));x++){
    const i=y*w+x,v=gray(i);if(data[i*4+3]<240)continue;n++;if(v<=8)low++;if(Math.max(data[i*4],data[i*4+1],data[i*4+2])>=250)high++;
    const lap=4*v-gray(i-1)-gray(i+1)-gray(i-w)-gray(i+w);sum+=lap;sq+=lap*lap;
  }
  const l=low/Math.max(1,n),r=high/Math.max(1,n),variance=sq/Math.max(1,n)-(sum/Math.max(1,n))**2;
  return {detail:variance<30?"low":variance<180?"moderate":"high",exposure:l>.1&&r>.1?"mixed":l>.1?"dark":r>.1?"bright":"ok",shadowClip:l,highlightClip:r};
}
/** Write one output tile using pixel-center mapping and bilinear sampling of source. */
export function warpTile(src:Uint8ClampedArray,sw:number,sh:number,dst:Uint8ClampedArray,ow:number,oh:number,yStart:number,map:(u:number,v:number)=>Point,rect:{x:number;y:number;width:number;height:number},rw:number,rh:number,rotation:0|90|180|270){
  for(let i=0;i<dst.length/4;i++){
    const x=(i%ow+.5)/ow,y=(yStart+Math.floor(i/ow)+.5)/oh;
    const u=rotation===90?y:rotation===180?1-x:rotation===270?1-y:x;
    const v=rotation===90?1-x:rotation===180?1-y:rotation===270?x:y;
    const p=map((rect.x+u*rect.width)/rw,(rect.y+v*rect.height)/rh);
    const sx=Math.min(sw-1,Math.max(0,p.x*sw-.5)),sy=Math.min(sh-1,Math.max(0,p.y*sh-.5));
    const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(sw-1,x0+1),y1=Math.min(sh-1,y0+1),fx=sx-x0,fy=sy-y0;
    for(let c=0;c<4;c++)dst[i*4+c]=(src[(y0*sw+x0)*4+c]*(1-fx)+src[(y0*sw+x1)*4+c]*fx)*(1-fy)+(src[(y1*sw+x0)*4+c]*(1-fx)+src[(y1*sw+x1)*4+c]*fx)*fy;
  }
}
