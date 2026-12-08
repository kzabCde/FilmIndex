"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_SETTINGS, PREVIEW_MAX_SIDE, estimateFilmBase, sampleFilmBase, type RGB, type ConversionSettings, type FilmMode } from "@/lib/film-scanner/conversion";
import { decodeRaster, RasterError, type RasterSource } from "@/lib/film-scanner/decoder";
import { cropRect, NO_CROP, renderSize, rotateBy, type CropMargins, type Rotation } from "@/lib/film-scanner/geometry";
import { drawRaster, renderPreview, exportRaster, geometrySize, type ExportFormat } from "@/lib/film-scanner/render";
import styles from "./negative-editor.module.css";
import type { CameraInput } from "./camera-capture";
import { FrameEditor } from "./frame-editor";
import type { Quad } from "@/lib/film-scanner/frame";

type View = "positive" | "negative" | "calibration";
type BaseMode = "auto" | "manual" | "off";
type Loaded = {source:RasterSource; sample:ImageData; autoBase:RGB};
const ACCEPT="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp";
const rgbHex=(rgb:RGB)=>"#"+rgb.map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");
const hexRgb=(hex:string):RGB=>[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];

export function NegativeConversionTool({isTh,cameraInput,onBusyChange}:{isTh:boolean;cameraInput?:CameraInput|null;onBusyChange?:(busy:boolean)=>void}) {
  const t=(en:string,th:string)=>isTh?th:en;
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const loadedRef=useRef<Loaded|null>(null);
  const loadId=useRef(0);
  const exportRef=useRef<AbortController|null>(null);
  const mounted=useRef(false);
  const [loaded,setLoaded]=useState<Loaded|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [previewError,setPreviewError]=useState(false);
  const [settings,setSettings]=useState<ConversionSettings>(DEFAULT_SETTINGS);
  const [baseMode,setBaseMode]=useState<BaseMode>("auto");
  const [manualBase,setManualBase]=useState<RGB>([255,255,255]);
  const [crop,setCrop]=useState<CropMargins>(NO_CROP);
  const [rotation,setRotation]=useState<Rotation>(0);
  const [quad,setQuad]=useState<Quad|null>(null);
  const [frameOpen,setFrameOpen]=useState(false);
  const [view,setView]=useState<View>("positive");
  const [progress,setProgress]=useState<number|null>(null);
  const [format,setFormat]=useState<ExportFormat>("image/jpeg");
  const busy=loading||progress!==null;
  const consumedInput=useRef<CameraInput|null>(null);
  useEffect(()=>{onBusyChange?.(busy);},[busy,onBusyChange]);
  const base:RGB=baseMode==="off"?[255,255,255]:baseMode==="manual"?manualBase:loaded?.autoBase??[255,255,255];
  const effective={...settings,base};
  const source=loaded?.source;
  const size=source?geometrySize(source,{crop,rotation,quad}):null;
  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;loadId.current++;exportRef.current?.abort();loadedRef.current?.source.dispose();loadedRef.current=null;};
  },[]);
  useEffect(()=>{
    if(!loaded||!canvasRef.current)return;
    const id=requestAnimationFrame(()=>{
      const canvas=canvasRef.current;if(!canvas)return;
      try{
        if(view==="calibration")renderPreview(canvas,loaded.source,{crop:NO_CROP,rotation:0},PREVIEW_MAX_SIDE);
        else renderPreview(canvas,loaded.source,{crop,rotation,quad},PREVIEW_MAX_SIDE,view==="positive"?{...settings,base:baseMode==="off"?[255,255,255]:baseMode==="manual"?manualBase:loaded.autoBase}:undefined);
        setPreviewError(false);
      }catch{setPreviewError(true);}
    });
    return ()=>cancelAnimationFrame(id);
  },[loaded,settings,baseMode,manualBase,crop,rotation,view,quad]);

  async function loadFile(file:File|undefined,input?:CameraInput){
    if(!file||exportRef.current)return;
    const id=++loadId.current;setLoading(true);setError("");
    let next:RasterSource|undefined;
    try{
      next=await decodeRaster(file);
      if(!mounted.current||id!==loadId.current){next.dispose();return;}
      const temp=document.createElement("canvas");
      let sample:ImageData;
      try{const ctx=drawRaster(temp,next,{crop:NO_CROP,rotation:0},720);sample=ctx.getImageData(0,0,temp.width,temp.height);}
      finally{temp.width=1;temp.height=1;}
      const autoBase=estimateFilmBase(sample.data,sample.width,sample.height);
      const value={source:next,sample,autoBase};
      loadedRef.current?.source.dispose();loadedRef.current=value;setLoaded(value);
      setManualBase(input?.base??autoBase);setBaseMode(input?.base?"manual":"auto");setCrop(NO_CROP);setRotation(0);setQuad(null);setFrameOpen(false);setView("positive");
      setSettings({...DEFAULT_SETTINGS,mode:input?.mode??DEFAULT_SETTINGS.mode});setPreviewError(false);
    }catch(e){
      next?.dispose();
      if(mounted.current&&id===loadId.current){
        const code=e instanceof RasterError?e.code:"decode";
        setError(code==="format"?t("Unsupported file. Select JPEG, PNG or WebP.","ไม่รองรับไฟล์นี้ กรุณาเลือก JPEG, PNG หรือ WebP"):
          code==="size"?t("File exceeds 80 MiB.","ไฟล์มีขนาดเกิน 80 MiB"):
          code==="pixels"?t("Image exceeds the 40 MP limit.","ภาพมีความละเอียดเกิน 40 MP"):
          t("Could not decode this image. Try another file.","ไม่สามารถอ่านภาพนี้ได้ กรุณาลองไฟล์อื่น"));
      }
    }finally{if(mounted.current&&id===loadId.current)setLoading(false);}
  }
  useEffect(()=>{
    if(cameraInput&&consumedInput.current!==cameraInput){consumedInput.current=cameraInput;void loadFile(cameraInput.file,cameraInput);}
  },[cameraInput]);
  function pickBase(event:React.PointerEvent<HTMLCanvasElement>){
    if(view!=="calibration"||!loaded||busy)return;
    const rect=event.currentTarget.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const x=(event.clientX-rect.left)/rect.width*loaded.sample.width;
    const y=(event.clientY-rect.top)/rect.height*loaded.sample.height;
    const rgb=sampleFilmBase(loaded.sample.data,loaded.sample.width,loaded.sample.height,x,y);
    if(rgb){setManualBase(rgb);setBaseMode("manual");setView("positive");}
    else setError(t("Choose an opaque, unexposed film base.","เลือกฐานฟิล์มที่ไม่โปร่งใสและไม่ถูกแสง"));
  }
  async function save(){
    if(!source||busy||exportRef.current)return;
    const controller=new AbortController();exportRef.current=controller;setProgress(0);setError("");
    try{
      const blob=await exportRaster(source,{crop,rotation,quad},effective,format,controller.signal,p=>{if(mounted.current)setProgress(p);});
      if(!mounted.current||controller.signal.aborted)return;
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");a.href=url;
      a.download=source.file.name.replace(/\.[^.]+$/,"")+"-positive."+(format==="image/png"?"png":"jpg");
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(e){
      if(mounted.current&&!controller.signal.aborted)setError(t("Full-resolution export failed. Your device may not have enough canvas memory. Try a smaller source or tighter crop; no image was silently resized.","ส่งออกเต็มความละเอียดไม่สำเร็จ อุปกรณ์อาจมีหน่วยความจำไม่เพียงพอ ลองใช้ไฟล์เล็กลงหรือครอปให้แคบลง ระบบไม่ได้ลดขนาดภาพโดยอัตโนมัติ"));
    }finally{if(exportRef.current===controller)exportRef.current=null;if(mounted.current)setProgress(null);}
  }
  function adjust(key:"exposure"|"contrast"|"red"|"green"|"blue"|"densityRange",value:number){setSettings(s=>({...s,[key]:value}));}
  function reset(){setSettings(DEFAULT_SETTINGS);setBaseMode("auto");setManualBase(loaded?.autoBase??[255,255,255]);setCrop(NO_CROP);setRotation(0);setQuad(null);setFrameOpen(false);setView("positive");setError("");}
  const sliders:[key:"exposure"|"contrast"|"red"|"green"|"blue"|"densityRange",label:string,min:number,max:number,step:number][]=[
    ["exposure",t("Exposure (EV)","ค่าแสง (EV)"),-3,3,0.1],["contrast",t("Contrast","ความเปรียบต่าง"),-80,100,1],
    ["densityRange",t("Density range","ช่วงความหนาแน่น"),0.2,3,0.05],
    ["red",t("Red (%)","แดง (%)"),25,200,1],["green",t("Green (%)","เขียว (%)"),25,200,1],["blue",t("Blue (%)","น้ำเงิน (%)"),25,200,1]
  ];
  return <section className={`tool-card tool-detail-card ${styles.editor}`}>
    <label className="negative-drop"><strong>{t("Choose negative image","เลือกภาพเนกาทีฟ")}</strong><span>{t("JPEG / PNG / WebP · up to 80 MiB and 40 MP · local processing","JPEG / PNG / WebP · สูงสุด 80 MiB และ 40 MP · ประมวลผลในเครื่อง")}</span>
      <input type="file" accept={ACCEPT} disabled={busy} onChange={e=>{void loadFile(e.target.files?.[0]);e.target.value="";}}/>
    </label>
    {loading&&<p role="status">{t("Decoding image…","กำลังอ่านไฟล์ภาพ…")}</p>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    {source&&<p className={styles.file}>{source.file.name} · {source.width} × {source.height} px</p>}
    <div className={styles.workspace}>
      <div className={styles.previewColumn}>
        <div className={styles.toolbar} role="group" aria-label={t("Preview mode","โหมดภาพตัวอย่าง")}>
          <button type="button" disabled={!source||busy} aria-pressed={view==="positive"} onClick={()=>setView("positive")}>{t("Positive","ภาพกลับสี")}</button>
          <button type="button" disabled={!source||busy} aria-pressed={view==="negative"} onClick={()=>setView("negative")}>{t("Original","ต้นฉบับ")}</button>
          <button type="button" disabled={!source||busy||settings.mode==="slide"} aria-pressed={view==="calibration"} onClick={()=>setView("calibration")}>{t("Pick film base","เลือกฐานฟิล์ม")}</button>
        </div>
        {view==="calibration"&&<p className="micro">{t("Tap a clear unexposed part of the film, not the light source or holder. The uncropped original is shown.","แตะบริเวณฐานฟิล์มที่ไม่ถูกแสง ไม่ใช่แหล่งกำเนิดแสงหรือที่จับฟิล์ม ระบบแสดงภาพต้นฉบับก่อนครอป")}</p>}
        <div className={styles.preview}>
          <canvas ref={canvasRef} hidden={!loaded||previewError} className={view==="calibration"?styles.picker:undefined} onPointerDown={pickBase} aria-label={t("Film image preview","ภาพตัวอย่างฟิล์ม")}/>
          {!loaded&&<p>{t("Import a negative to begin","นำเข้าเนกาทีฟเพื่อเริ่มต้น")}</p>}
          {previewError&&<p role="alert">{t("Preview unavailable on this device.","อุปกรณ์นี้ไม่สามารถแสดงภาพตัวอย่างได้")}</p>}
        </div>
        {size&&<p className="micro">{t("Output after crop and rotation","ขนาดส่งออกหลังครอปและหมุน")} · {size.width} × {size.height} px · {(size.width*size.height/1e6).toFixed(2)} MP</p>}
        <p className="micro">{t("Preview is reduced for editing. Export renders the original at the displayed output dimensions.","ภาพตัวอย่างลดขนาดเพื่อแก้ไข แต่ส่งออกจากต้นฉบับตามขนาดที่แสดง")}</p>
      </div>
      <fieldset className={styles.controls} disabled={!loaded||busy}>
        <legend>{t("Film processing","ประมวลผลฟิล์ม")}</legend>
        <label>{t("Film type","ชนิดฟิล์ม")}<select data-no-search-enhance="true" value={settings.mode} onChange={e=>{const mode=e.target.value as FilmMode;setSettings(s=>({...s,mode}));setView("positive");}}>
          <option value="color-negative">{t("Color negative","เนกาทีฟสี")}</option><option value="black-white">{t("Black & white negative","เนกาทีฟขาวดำ")}</option><option value="slide">{t("Slide / positive","ฟิล์มสไลด์ / ภาพโพซิทีฟ")}</option></select></label>
        {settings.mode!=="slide"&&<div className={styles.group}>
          <label>{t("Film base correction","ปรับฐานฟิล์ม")}<select data-no-search-enhance="true" value={baseMode} onChange={e=>{setBaseMode(e.target.value as BaseMode);setView("positive");}}>
            <option value="auto">{t("Auto border estimate","ประมาณจากขอบอัตโนมัติ")}</option><option value="manual">{t("Manual RGB","ปรับ RGB เอง")}</option><option value="off">{t("Off / white base","ปิด / ฐานสีขาว")}</option></select></label>
          <label>{t("Base color","สีฐานฟิล์ม")} <input type="color" value={rgbHex(base)} onChange={e=>{setManualBase(hexRgb(e.target.value));setBaseMode("manual");}}/></label>
          <span className="micro">{t("Automatic estimation is a heuristic; select a real film-base patch for best results.","การประมาณอัตโนมัติอาจคลาดเคลื่อน ควรเลือกบริเวณฐานฟิล์มจริง")}</span>
        </div>}
        <div className={styles.group}>
          <strong>{t("Crop & rotate","ครอปและหมุน")}</strong>
          <button type="button" onClick={()=>setFrameOpen(v=>!v)} aria-expanded={frameOpen}>{t("Detect / adjust film frame","ตรวจจับ / ปรับกรอบฟิล์ม")}</button>
          {quad&&<button type="button" onClick={()=>{setQuad(null);setView("positive");}}>{t("Clear perspective correction","ล้างการแก้เพอร์สเปกทีฟ")}</button>}
          <div className={styles.toolbar}>
            <button type="button" onClick={()=>{setRotation(r=>rotateBy(r,-90));setView("positive");}}>{t("Rotate left","หมุนซ้าย")}</button>
            <button type="button" onClick={()=>{setRotation(r=>rotateBy(r,90));setView("positive");}}>{t("Rotate right","หมุนขวา")}</button>
          </div>
          {(["left","right","top","bottom"] as const).map(side=><label key={side}>{({left:t("Left","ซ้าย"),right:t("Right","ขวา"),top:t("Top","บน"),bottom:t("Bottom","ล่าง")})[side]} · {crop[side]}%<input type="range" min="0" max="45" step="1" value={crop[side]} onChange={e=>{setCrop(c=>({...c,[side]:Number(e.target.value)}));setView("positive");}}/></label>)}
          <span className="micro">{t("Crop margins refer to the rectified frame (or original when no frame is applied), before rotation.","ขอบครอปอ้างอิงเฟรมที่แก้เพอร์สเปกทีฟแล้ว หรือภาพต้นฉบับเมื่อไม่ใช้กรอบ ก่อนหมุน")}</span>
        </div>
        {sliders.filter(([key])=>!(settings.mode==="slide"&&key==="densityRange")&&!(settings.mode==="black-white"&&["red","green","blue"].includes(key))).map(([key,label,min,max,step])=><label key={key}>{label} · {settings[key]}<input type="range" min={min} max={max} step={step} value={settings[key]} onChange={e=>{adjust(key,Number(e.target.value));setView("positive");}}/></label>)}
        <button type="button" onClick={reset}>{t("Reset adjustments","คืนค่าเริ่มต้น")}</button>
      </fieldset>
    </div>
    {loaded&&frameOpen&&<FrameEditor key={loaded.source.file.name+loaded.source.width+loaded.source.height} sample={loaded.sample} quad={quad} isTh={isTh} disabled={busy} onApply={q=>{setQuad(q);setView("positive");setFrameOpen(false);}} onClose={()=>setFrameOpen(false)}/>}
    <div className={styles.exportRow}>
      <label>{t("Export format","รูปแบบส่งออก")}<select data-no-search-enhance="true" disabled={busy} value={format} onChange={e=>setFormat(e.target.value as ExportFormat)}><option value="image/jpeg">JPEG · 95%</option><option value="image/png">PNG</option></select></label>
      <button type="button" className="tool-primary-button" disabled={!source||busy} onClick={()=>void save()}>{t("Export full resolution","บันทึกเต็มความละเอียด")}</button>
      {progress!==null&&<><progress aria-label={t("Export progress","ความคืบหน้าการส่งออก")} max="100" value={progress}/><span role="status">{progress}%</span><button type="button" onClick={()=>exportRef.current?.abort()}>{t("Cancel","ยกเลิก")}</button></>}
    </div>
    <p className="micro">{t("Original file remains unchanged. Browser-decoded 8-bit sRGB processing; generic profiles are not calibrated to a film stock. JPEG uses a white background for transparency.","ไฟล์ต้นฉบับไม่ถูกแก้ไข ประมวลผล sRGB 8-bit จากเบราว์เซอร์ โปรไฟล์ทั่วไปยังไม่ผ่านการสอบเทียบเฉพาะรุ่นฟิล์ม JPEG ใช้พื้นขาวแทนความโปร่งใส")}</p>
  </section>;
}
