"use client";
import {useEffect,useRef,useState} from "react";
import {detectFrame,validQuad,FULL_FRAME,assessQuality,type Quad,type Point} from "@/lib/film-scanner/frame";
import styles from "./frame-editor.module.css";
const names=["Top left","Top right","Bottom right","Bottom left"];
const thai=["ซ้ายบน","ขวาบน","ขวาล่าง","ซ้ายล่าง"];
const clamp=(n:number)=>Math.min(1,Math.max(0,n));
export function FrameEditor({sample,quad,isTh,disabled,onApply,onClose}:{sample:ImageData;quad:Quad|null;isTh:boolean;disabled:boolean;onApply:(q:Quad)=>void;onClose:()=>void}){
  const t=(en:string,th:string)=>isTh?th:en;
  const canvas=useRef<HTMLCanvasElement>(null),svg=useRef<SVGSVGElement>(null),drag=useRef<number|null>(null);
  const [draft,setDraft]=useState<Quad>(quad??FULL_FRAME);
  const [message,setMessage]=useState<"found"|"missing"|null>(null);
  const [score,setScore]=useState(0);
  const [quality]=useState(()=>assessQuality(sample.data,sample.width,sample.height));
  useEffect(()=>{const c=canvas.current;if(c){c.width=sample.width;c.height=sample.height;c.getContext("2d")?.putImageData(sample,0,0);}},[sample]);
  function move(i:number,p:Point){
    setDraft(q=>q.map((v,j)=>i===j?{x:clamp(p.x),y:clamp(p.y)}:v) as unknown as Quad);
    setMessage(null);
  }
  function detect(){
    const result=detectFrame(sample.data,sample.width,sample.height);
    if(result){setDraft(result.quad);setScore(result.score);setMessage("found");}
    else setMessage("missing");
  }
  const ok=validQuad(draft);
  return <section className={styles.panel} aria-label={t("Film frame editor","ตัวแก้ไขกรอบฟิล์ม")}>
    <div className={styles.bar}><div><h3>{t("Four-point frame correction","แก้กรอบฟิล์มสี่จุด")}</h3><p className="micro">{t("Find a candidate or drag the corners. Nothing changes until you apply.","ค้นหากรอบที่เป็นไปได้หรือลากมุม ภาพจะไม่เปลี่ยนจนกดยืนยัน")}</p></div><button type="button" onClick={onClose}>{t("Cancel frame edit","ยกเลิกการแก้กรอบ")}</button></div>
    <div className={styles.bar}>
      <button type="button" disabled={disabled} onClick={detect}>{t("Auto detect frame","ตรวจจับกรอบอัตโนมัติ")}</button>
      <button type="button" disabled={disabled} onClick={()=>{setDraft(FULL_FRAME);setMessage(null);}}>{t("Reset corners","คืนค่ามุม")}</button>
    </div>
    {message&&<p role="status" className="micro">{message==="found"?t(`Candidate found · heuristic score ${Math.round(score*100)}/100. Check all corners.`,`พบกรอบที่เป็นไปได้ · คะแนนประมาณ ${Math.round(score*100)}/100 กรุณาตรวจทุกมุม`):t("No reliable frame found. Adjust corners manually.","ไม่พบกรอบที่เชื่อถือได้ กรุณาปรับมุมเอง")}</p>}
    <div className={styles.stage} style={{aspectRatio:sample.width/sample.height}}>
      <canvas ref={canvas} aria-label={t("Original frame image","ภาพต้นฉบับสำหรับจัดกรอบ")}/>
      <svg ref={svg} viewBox={`0 0 ${sample.width} ${sample.height}`} className={styles.overlay} aria-hidden="true"
        onPointerMove={e=>{if(drag.current===null||disabled)return;const r=e.currentTarget.getBoundingClientRect();if(r.width&&r.height)move(drag.current,{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height});}}
        onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}}>
        <polygon points={draft.map(p=>`${p.x*sample.width},${p.y*sample.height}`).join(" ")} fill="rgba(255,255,255,.08)" stroke={ok?"#fff":"#ff7676"} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        {draft.map((p,i)=><g key={i} transform={`translate(${p.x*sample.width} ${p.y*sample.height})`}>
          <circle r={Math.max(9,sample.width*.025)} fill="transparent" onPointerDown={e=>{if(disabled)return;drag.current=i;svg.current?.setPointerCapture(e.pointerId);e.preventDefault();}}/>
          <circle r={Math.max(4,sample.width*.01)} fill="#fff" stroke="#111" strokeWidth="2" vectorEffect="non-scaling-stroke" pointerEvents="none"/>
        </g>)}
      </svg>
    </div>
    <div className={styles.coords}>
      {draft.map((p,i)=><fieldset key={i} disabled={disabled}><legend>{isTh?thai[i]:names[i]}</legend>
        <label>X (%)<input type="number" min="0" max="100" step="1" value={Math.round(p.x*1000)/10} onChange={e=>move(i,{x:Number(e.target.value)/100,y:p.y})}/></label>
        <label>Y (%)<input type="number" min="0" max="100" step="1" value={Math.round(p.y*1000)/10} onChange={e=>move(i,{x:p.x,y:Number(e.target.value)/100})}/></label>
      </fieldset>)}
    </div>
    {!ok&&<p role="alert">{t("Corners must form a convex, non-crossing frame.","มุมต้องเป็นสี่เหลี่ยมนูนและไม่ตัดกัน")}</p>}
    <p className="micro">{t("Original image quality estimate","ประเมินคุณภาพภาพต้นฉบับ")}: {quality.detail==="low"?t("low detail; check focus","รายละเอียดต่ำ ตรวจโฟกัส"):quality.detail==="moderate"?t("moderate detail","รายละเอียดปานกลาง"):t("high detail","รายละเอียดสูง")} · {t("Dark clipping","คลิปส่วนมืด")} {Math.round(quality.shadowClip*100)}% · {t("Bright clipping","คลิปส่วนสว่าง")} {Math.round(quality.highlightClip*100)}%</p>
    <p className="micro">{t("Perspective correction straightens the selected quadrilateral. Output size is estimated from its opposite edges. Automatic detection and detail estimates are heuristic, not calibrated measurements.","ระบบแก้เพอร์สเปกทีฟให้กรอบเป็นสี่เหลี่ยมตรง ขนาดผลลัพธ์ประมาณจากขอบด้านตรงข้าม การตรวจจับและประเมินรายละเอียดเป็นค่าประมาณ")}</p>
    <button type="button" className="tool-primary-button" disabled={disabled||!ok} onClick={()=>onApply(draft)}>{t("Apply frame correction","ใช้การแก้กรอบ")}</button>
  </section>;
}
