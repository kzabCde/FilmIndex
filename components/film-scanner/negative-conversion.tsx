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

import {DEFAULT_DARKROOM,initialHistory,recordEdit,undoEdit,redoEdit,histogram,stockMode,type DarkroomSettings,type Histogram,type FilmStockOption,type History} from "@/lib/film-scanner/darkroom";
import {DarkroomPanel,RGBHistogram} from "./darkroom-panel";
import {queueCapacity,frameName,createZip,readRolls,readScanNotes,ROLL_KEY,SCAN_KEY,MAX_ZIP_BYTES,type RollOption} from "@/lib/film-scanner/batch";
type QueueFrame={id:string;file:File;input?:CameraInput;history?:History<EditState>;failed?:boolean};
type View = "positive" | "negative" | "calibration" | "split";
type BaseMode = "auto" | "manual" | "off";
type Loaded = {source:RasterSource; sample:ImageData; autoBase:RGB};
type EditState={settings:ConversionSettings;baseMode:BaseMode;manualBase:RGB;crop:CropMargins;rotation:Rotation;quad:Quad|null;darkroom:DarkroomSettings;stock:string};
function initialEdit(stock="",mode:FilmMode="color-negative",base:RGB=[255,255,255],baseMode:BaseMode="auto"):EditState{return {settings:{...DEFAULT_SETTINGS,mode},baseMode,manualBase:base,crop:NO_CROP,rotation:0,quad:null,darkroom:DEFAULT_DARKROOM,stock};}
const ACCEPT="image/jpeg,image/png,image/webp,image/tiff,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.tif,.tiff,.heic,.heif";
const rgbHex=(rgb:RGB)=>"#"+rgb.map(v=>Math.round(v).toString(16).padStart(2,"0")).join("");
const hexRgb=(hex:string):RGB=>[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];

export function NegativeConversionTool({isTh,cameraInput,onBusyChange,stocks=[],initialStock,initialRoll}:{isTh:boolean;cameraInput?:CameraInput|null;onBusyChange?:(busy:boolean)=>void;stocks?:FilmStockOption[];initialStock?:string;initialRoll?:string}) {
  const t=(en:string,th:string)=>isTh?th:en;
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const beforeRef=useRef<HTMLCanvasElement>(null);
  const [split,setSplit]=useState(50);
  const [hist,setHist]=useState<Histogram|null>(null);
  const loadedRef=useRef<Loaded|null>(null);
  const loadId=useRef(0);
  const exportRef=useRef<AbortController|null>(null);
  const mounted=useRef(false);
  const [loaded,setLoaded]=useState<Loaded|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [previewError,setPreviewError]=useState(false);
  const [history,setHistory]=useState(()=>{const stock=stocks.find(s=>s.slug===initialStock);return initialHistory(initialEdit(stock?.slug??"",stock?stockMode(stock)??"color-negative":"color-negative"));});
  const {settings,baseMode,manualBase,crop,rotation,quad,darkroom,stock}=history.present;
  function patch(next:Partial<EditState>,group:string|null=null){const time=Date.now();setHistory(h=>recordEdit(h,{...h.present,...next},group,time));}
  function update<K extends keyof EditState>(key:K,value:EditState[K]|((old:EditState[K])=>EditState[K]),group:string|null=null){
    const time=Date.now();setHistory(h=>recordEdit(h,{...h.present,[key]:typeof value==="function"?(value as (old:EditState[K])=>EditState[K])(h.present[key]):value},group,time));
  }
  const setSettings=(v:ConversionSettings|((s:ConversionSettings)=>ConversionSettings))=>update("settings",v);
  const setBaseMode=(v:BaseMode)=>update("baseMode",v);
  const setCrop=(v:CropMargins|((s:CropMargins)=>CropMargins))=>update("crop",v,"crop");
  const setRotation=(v:Rotation|((r:Rotation)=>Rotation))=>update("rotation",v);
  const setQuad=(v:Quad|null)=>update("quad",v);
  const selectedStock=stocks.find(s=>s.slug===stock);
  const [queue,setQueue]=useState<QueueFrame[]>([]);
  const [activeId,setActiveId]=useState("");
  const [rolls,setRolls]=useState<RollOption[]>([]);
  const [rollId,setRollId]=useState("");
  const [batchStatus,setBatchStatus]=useState("");
  const nextFrameId=useRef(0);
  useEffect(()=>{try{const list=readRolls(localStorage.getItem(ROLL_KEY));setRolls(list);if(list.some(r=>r.id===initialRoll))setRollId(initialRoll??"");}catch{/* optional local metadata */}},[initialRoll]);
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
        else renderPreview(canvas,loaded.source,{crop,rotation,quad},PREVIEW_MAX_SIDE,view==="positive"||view==="split"?{...settings,base:baseMode==="off"?[255,255,255]:baseMode==="manual"?manualBase:loaded.autoBase}:undefined,darkroom);
        if(view==="split"&&beforeRef.current)renderPreview(beforeRef.current,loaded.source,{crop,rotation,quad},PREVIEW_MAX_SIDE,{...DEFAULT_SETTINGS,mode:settings.mode,base:baseMode==="off"?[255,255,255]:baseMode==="manual"?manualBase:loaded.autoBase});
        const ctx=canvas.getContext("2d");if(ctx)setHist(histogram(ctx.getImageData(0,0,canvas.width,canvas.height).data));
        setPreviewError(false);
      }catch{setPreviewError(true);}
    });
    return ()=>cancelAnimationFrame(id);
  },[loaded,settings,baseMode,manualBase,crop,rotation,view,quad,darkroom]);

  async function loadFile(file:File|undefined,input?:CameraInput,target?:QueueFrame){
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
      const chosen=stocks.find(s=>s.slug===stock);
      setHistory(target?.history??initialHistory(initialEdit(stock,input?.mode??(chosen?stockMode(chosen)??DEFAULT_SETTINGS.mode:DEFAULT_SETTINGS.mode),input?.base??autoBase,input?.base?"manual":"auto")));
      if(target){setActiveId(target.id);setQueue(q=>q.map(f=>f.id===target.id?{...f,failed:false}:f));}
      setFrameOpen(false);setView("positive");setPreviewError(false);setHist(null);
    }catch(e){
      next?.dispose();
      if(mounted.current&&id===loadId.current){
        if(target)setQueue(q=>q.map(f=>f.id===target.id?{...f,failed:true}:f));
        const code=e instanceof RasterError?e.code:"decode";
        setError(code==="format"?t("Unsupported file. Select JPEG, PNG, WebP, baseline TIFF or browser-supported HEIC.","ไม่รองรับไฟล์นี้ กรุณาเลือก JPEG, PNG, WebP, TIFF แบบพื้นฐาน หรือ HEIC ที่เบราว์เซอร์รองรับ"):
          code==="size"?t("File exceeds 80 MiB.","ไฟล์มีขนาดเกิน 80 MiB"):
          code==="pixels"?t("Image exceeds the 40 MP limit.","ภาพมีความละเอียดเกิน 40 MP"):
          code==="advanced"?t("Unsupported TIFF variant or HEIC decoder unavailable. Convert to JPEG or PNG first.","ไม่รองรับ TIFF รูปแบบนี้ หรือเบราว์เซอร์ไม่มีตัวอ่าน HEIC กรุณาแปลงเป็น JPEG หรือ PNG ก่อน"):
          t("Could not decode this image. Try another file.","ไม่สามารถอ่านภาพนี้ได้ กรุณาลองไฟล์อื่น"));
      }
    }finally{if(mounted.current&&id===loadId.current)setLoading(false);}
  }
  function snapshot(){return queue.map(f=>f.id===activeId?{...f,history}:f);}
  function addFiles(files:File[],input?:CameraInput){
    if(!files.length||busy)return;
    const accepted=queueCapacity(queue.map(f=>f.file),files);
    const additions=files.slice(0,accepted).map(file=>({id:String(++nextFrameId.current),file,input}));
    setBatchStatus(accepted<files.length?t("Queue limit: 100 frames / 512 MiB.","คิวสูงสุด 100 เฟรม / 512 MiB"):"");
    if(!additions.length)return;
    setQueue([...snapshot(),...additions]);void loadFile(additions[0].file,input,additions[0]);
  }
  function selectFrame(frame:QueueFrame){
    if(busy||frame.id===activeId)return;
    setQueue(snapshot());void loadFile(frame.file,frame.input,frame);
  }
  function removeFrame(id:string){
    if(busy)return;
    const remaining=snapshot().filter(f=>f.id!==id);setQueue(remaining);
    if(id===activeId){
      setActiveId("");loadedRef.current?.source.dispose();loadedRef.current=null;setLoaded(null);setHist(null);setFrameOpen(false);setView("positive");
      if(remaining.length)void loadFile(remaining[0].file,remaining[0].input,remaining[0]);
    }
  }
  function applyAll(includeBase:boolean){
    if(!source||busy)return;
    setQueue(snapshot().map(f=>{
      if(f.id===activeId)return f;
      const old=f.history??initialHistory(initialEdit(stock,f.input?.mode??settings.mode,f.input?.base??[255,255,255],f.input?.base?"manual":"auto"));
      const next={...old.present,settings:{...settings},darkroom,stock,...(includeBase?{baseMode:"manual" as const,manualBase:base}:{})};
      return {...f,history:recordEdit(old,next)};
    }));
    setBatchStatus(includeBase?t("Shared film base applied to other frames.","ใช้ฐานฟิล์มร่วมกับเฟรมอื่นแล้ว"):t("Color settings applied; each frame keeps its geometry and base.","ใช้ค่าสีร่วมกัน โดยคงกรอบและฐานฟิล์มแต่ละเฟรม"));
  }
  function recordRoll(count:number){
    if(!rollId)return;
    try{const notes=readScanNotes(localStorage.getItem(SCAN_KEY));localStorage.setItem(SCAN_KEY,JSON.stringify({...notes,[rollId]:{count,date:new Date().toISOString()}}));}catch{setBatchStatus(t("Unable to save roll scan metadata.","บันทึกข้อมูลการสแกนม้วนไม่สำเร็จ"));}
  }
  async function saveBatch(){
    if(!queue.length||busy||exportRef.current)return;
    const frames=snapshot(),controller=new AbortController();exportRef.current=controller;setProgress(0);setError("");setBatchStatus("");
    const entries:{name:string;blob:Blob}[]=[],failed:string[]=[];let bytes=0;
    try{
      for(let i=0;i<frames.length;i++){
        if(controller.signal.aborted)throw new DOMException("Cancelled","AbortError");
        const f=frames[i];let raster:RasterSource|undefined;
        try{
          raster=await decodeRaster(f.file);
          const temp=document.createElement("canvas");let auto:RGB;
          try{const ctx=drawRaster(temp,raster,{crop:NO_CROP,rotation:0},720);auto=estimateFilmBase(ctx.getImageData(0,0,temp.width,temp.height).data,temp.width,temp.height);}finally{temp.width=1;temp.height=1;}
          const chosen=stocks.find(s=>s.slug===stock);
          const edit=f.history?.present??initialEdit(stock,f.input?.mode??(chosen?stockMode(chosen)??DEFAULT_SETTINGS.mode:DEFAULT_SETTINGS.mode),f.input?.base??auto,f.input?.base?"manual":"auto");
          const calibrated=edit.baseMode==="manual"?edit.manualBase:edit.baseMode==="off"?[255,255,255] as RGB:auto;
          const blob=await exportRaster(raster,{crop:edit.crop,rotation:edit.rotation,quad:edit.quad},{...edit.settings,base:calibrated},format,controller.signal,p=>{if(mounted.current)setProgress(Math.floor((i+p/100)*95/frames.length));},edit.darkroom);
          if(bytes+blob.size>MAX_ZIP_BYTES)throw new RangeError("ZIP limit");
          bytes+=blob.size;entries.push({name:frameName(f.file.name,i,format==="image/png"?"png":"jpg"),blob});
        }catch(err){if(controller.signal.aborted||err instanceof RangeError&&err.message==="ZIP limit")throw err;failed.push(f.file.name);}
        finally{raster?.dispose();}
      }
      if(!entries.length)throw new Error("No frames exported");
      const manifest={version:1,rollId:rollId||null,exported:entries.map(e=>e.name),failed};
      entries.push({name:"manifest.json",blob:new Blob([JSON.stringify(manifest,null,2)],{type:"application/json"})});
      const blob=await createZip(entries,controller.signal);
      if(!mounted.current||controller.signal.aborted)return;
      const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="filmindex-roll.zip";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      setBatchStatus(t(`Exported ${entries.length-1}/${frames.length} frames${failed.length?" — failed: "+failed.join(", "):""}`,`ส่งออก ${entries.length-1}/${frames.length} เฟรม${failed.length?" — ไม่สำเร็จ: "+failed.join(", "):""}`));
      recordRoll(entries.length-1);
    }catch(err){if(mounted.current&&!controller.signal.aborted)setError(err instanceof RangeError?t("ZIP exceeds 256 MiB. Export fewer frames or JPEG.","ZIP เกิน 256 MiB กรุณาส่งออกเฟรมน้อยลงหรือใช้ JPEG"):t("Batch export failed.","ส่งออกหลายเฟรมไม่สำเร็จ"));}
    finally{if(exportRef.current===controller)exportRef.current=null;if(mounted.current)setProgress(null);}
  }
  useEffect(()=>{
    if(cameraInput&&consumedInput.current!==cameraInput){consumedInput.current=cameraInput;addFiles([cameraInput.file],cameraInput);}
  },[cameraInput]);
  function pickBase(event:React.PointerEvent<HTMLCanvasElement>){
    if(view!=="calibration"||!loaded||busy)return;
    const rect=event.currentTarget.getBoundingClientRect();
    if(!rect.width||!rect.height)return;
    const x=(event.clientX-rect.left)/rect.width*loaded.sample.width;
    const y=(event.clientY-rect.top)/rect.height*loaded.sample.height;
    const rgb=sampleFilmBase(loaded.sample.data,loaded.sample.width,loaded.sample.height,x,y);
    if(rgb){patch({manualBase:rgb,baseMode:"manual"});setView("positive");}
    else setError(t("Choose an opaque, unexposed film base.","เลือกฐานฟิล์มที่ไม่โปร่งใสและไม่ถูกแสง"));
  }
  async function save(){
    if(!source||busy||exportRef.current)return;
    const controller=new AbortController();exportRef.current=controller;setProgress(0);setError("");
    try{
      const blob=await exportRaster(source,{crop,rotation,quad},effective,format,controller.signal,p=>{if(mounted.current)setProgress(p);},darkroom);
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
  function adjust(key:"exposure"|"contrast"|"red"|"green"|"blue"|"densityRange",value:number){update("settings",s=>({...s,[key]:value}),key);}
  function reset(){const next=initialEdit(stock,selectedStock?stockMode(selectedStock)??settings.mode:settings.mode,loaded?.autoBase??[255,255,255]);patch(next);setFrameOpen(false);setView("positive");setError("");}
  const sliders:[key:"exposure"|"contrast"|"red"|"green"|"blue"|"densityRange",label:string,min:number,max:number,step:number][]=[
    ["exposure",t("Exposure (EV)","ค่าแสง (EV)"),-3,3,0.1],["contrast",t("Contrast","ความเปรียบต่าง"),-80,100,1],
    ["densityRange",t("Density range","ช่วงความหนาแน่น"),0.2,3,0.05],
    ["red",t("Red (%)","แดง (%)"),25,200,1],["green",t("Green (%)","เขียว (%)"),25,200,1],["blue",t("Blue (%)","น้ำเงิน (%)"),25,200,1]
  ];
  return <section className={`tool-card tool-detail-card ${styles.editor}`}>
    <label className="negative-drop"><strong>{t("Choose negative image","เลือกภาพเนกาทีฟ")}</strong><span>{t("JPEG / PNG / WebP / baseline TIFF / supported HEIC · 80 MiB / 40 MP · local","JPEG / PNG / WebP / TIFF พื้นฐาน / HEIC ที่รองรับ · 80 MiB / 40 MP · ในเครื่อง")}</span>
      <input type="file" multiple accept={ACCEPT} disabled={busy} onChange={e=>{addFiles(Array.from(e.target.files??[]));e.target.value="";}}/>
    </label>
    {queue.length>0&&<section className={styles.rollQueue} aria-label={t("Frame queue","คิวเฟรม")}>
      <div className={styles.toolbar}><strong>{t("Film roll","ม้วนฟิล์ม")} · {queue.length} {t("frames","เฟรม")}</strong><span className="micro">{t("Files and edits remain in memory until you leave.","ไฟล์และการแก้ไขอยู่ในหน่วยความจำจนออกจากหน้า")}</span></div>
      <div className={styles.filmstrip}>{queue.map((f,i)=><div key={f.id} className={styles.frameItem}><button type="button" aria-pressed={f.id===activeId} disabled={busy} onClick={()=>selectFrame(f)}><strong>{String(i+1).padStart(2,"0")}</strong><span>{f.file.name}</span><small>{f.failed?t("Decode failed","อ่านไม่สำเร็จ"):f.id===activeId?t("Editing","กำลังแก้ไข"):f.history?t("Edited / opened","แก้ไข / เปิดแล้ว"):t("Queued","รอประมวลผล")}</small></button><button type="button" aria-label={t(`Remove frame ${i+1}`,`ลบเฟรม ${i+1}`)} disabled={busy} onClick={()=>removeFrame(f.id)}>×</button></div>)}</div>
      <div className={styles.toolbar}><button type="button" disabled={busy||!source||queue.length<2} onClick={()=>applyAll(false)}>{t("Apply color to all frames","ใช้ค่าสีกับทุกเฟรม")}</button><button type="button" disabled={busy||!source||queue.length<2||settings.mode==="slide"} onClick={()=>applyAll(true)}>{t("Share color & film base","ใช้สีและฐานฟิล์มร่วมกัน")}</button></div>
      <span className="micro">{t("Use shared base only for the same film and lighting. Geometry stays per frame.","ใช้ฐานร่วมเฉพาะฟิล์มและแสงเดียวกัน กรอบภาพแยกตามเฟรม")}</span>
      <label>{t("Link roll logbook","เชื่อมสมุดบันทึกม้วน")}<select data-no-search-enhance="true" disabled={busy} value={rollId} onChange={e=>setRollId(e.target.value)}><option value="">{t("No roll linked","ไม่เชื่อมม้วน")}</option>{rolls.map(r=><option key={r.id} value={r.id}>{r.film} · {r.camera}</option>)}</select></label>
      <a href={`/tools/roll-logbook?lang=${isTh?"th":"en"}`}>{t("Open roll logbook","เปิดสมุดบันทึกม้วน")}</a>
      <button type="button" className="tool-primary-button" disabled={busy} onClick={()=>void saveBatch()}>{t("Export roll ZIP","ส่งออกม้วน ZIP")}</button>
    </section>}
    {batchStatus&&<p role="status" className="micro">{batchStatus}</p>}
    {loading&&<p role="status">{t("Decoding image…","กำลังอ่านไฟล์ภาพ…")}</p>}
    {error&&<p role="alert" className={styles.error}>{error}</p>}
    {source&&<div className={styles.toolbar} role="group" aria-label={t("Editing history","ประวัติการแก้ไข")}><button type="button" disabled={busy||!history.past.length} onClick={()=>{setHistory(undoEdit);setFrameOpen(false);setView("positive");}}>{t("Undo","ย้อนกลับ")}</button><button type="button" disabled={busy||!history.future.length} onClick={()=>{setHistory(redoEdit);setFrameOpen(false);setView("positive");}}>{t("Redo","ทำซ้ำ")}</button><span className="micro">{t("Undo steps","จำนวนขั้นตอนย้อนหลัง")} · {history.past.length}/50</span></div>}
    {source?.bitDepth===16&&<p className="micro">{t("16-bit TIFF input is converted to 8-bit for editing and export.","TIFF ต้นฉบับ 16-bit ถูกแปลงเป็น 8-bit สำหรับการแก้ไขและส่งออก")}</p>}
    {source&&<p className={styles.file}>{source.file.name} · {source.width} × {source.height} px</p>}
    <div className={styles.workspace}>
      <div className={styles.previewColumn}>
        <div className={styles.toolbar} role="group" aria-label={t("Preview mode","โหมดภาพตัวอย่าง")}>
          <button type="button" disabled={!source||busy} aria-pressed={view==="positive"} onClick={()=>setView("positive")}>{t("Positive","ภาพกลับสี")}</button>
          <button type="button" disabled={!source||busy} aria-pressed={view==="negative"} onClick={()=>setView("negative")}>{t("Original","ต้นฉบับ")}</button>
          <button type="button" disabled={!source||busy} aria-pressed={view==="split"} onClick={()=>setView("split")}>{t("Before / after","ก่อน / หลัง")}</button>
          <button type="button" disabled={!source||busy||settings.mode==="slide"} aria-pressed={view==="calibration"} onClick={()=>setView("calibration")}>{t("Pick film base","เลือกฐานฟิล์ม")}</button>
        </div>
        {view==="calibration"&&<p className="micro">{t("Tap a clear unexposed part of the film, not the light source or holder. The uncropped original is shown.","แตะบริเวณฐานฟิล์มที่ไม่ถูกแสง ไม่ใช่แหล่งกำเนิดแสงหรือที่จับฟิล์ม ระบบแสดงภาพต้นฉบับก่อนครอป")}</p>}
        <div className={styles.preview}>
          <div className={styles.canvasWrap} hidden={!loaded||previewError}><canvas ref={canvasRef} hidden={!loaded||previewError} className={view==="calibration"?styles.picker:undefined} onPointerDown={pickBase} aria-label={t("Film image preview","ภาพตัวอย่างฟิล์ม")}/>{view==="split"&&<canvas ref={beforeRef} className={styles.before} style={{clipPath:`inset(0 ${100-split}% 0 0)`}} aria-label={t("Before adjustments","ก่อนปรับแต่ง")}/>}</div>
          {!loaded&&<p>{t("Import a negative to begin","นำเข้าเนกาทีฟเพื่อเริ่มต้น")}</p>}
          {previewError&&<p role="alert">{t("Preview unavailable on this device.","อุปกรณ์นี้ไม่สามารถแสดงภาพตัวอย่างได้")}</p>}
        </div>
        {view==="split"&&<label className={styles.split}>{t("Comparison divider — left: default conversion, right: current edits","เส้นแบ่ง — ซ้าย: กลับสีเริ่มต้น ขวา: ภาพที่แต่ง")}<input type="range" min="0" max="100" value={split} onChange={e=>setSplit(Number(e.target.value))}/></label>}
        {source&&!previewError&&<RGBHistogram value={hist} isTh={isTh}/>}
        {size&&<p className="micro">{t("Output after crop and rotation","ขนาดส่งออกหลังครอปและหมุน")} · {size.width} × {size.height} px · {(size.width*size.height/1e6).toFixed(2)} MP</p>}
        <p className="micro">{t("Preview is reduced for editing. Export renders the original at the displayed output dimensions.","ภาพตัวอย่างลดขนาดเพื่อแก้ไข แต่ส่งออกจากต้นฉบับตามขนาดที่แสดง")}</p>
      </div>
      <fieldset className={styles.controls} disabled={!loaded||busy}>
        <legend>{t("Film processing","ประมวลผลฟิล์ม")}</legend>
        {stocks.length>0&&<div className={styles.group}><label>{t("Film stock","รุ่นฟิล์ม")}<select data-no-search-enhance="true" value={stock} onChange={e=>{const slug=e.target.value,found=stocks.find(s=>s.slug===slug);patch({stock:slug,settings:{...settings,mode:found?stockMode(found)??settings.mode:settings.mode}});setView("positive");}}><option value="">{t("Generic / unknown","ทั่วไป / ไม่ทราบรุ่น")}</option>{stocks.map(s=><option key={s.slug} value={s.slug}>{s.name} · ISO {s.iso}</option>)}</select></label>{selectedStock&&<a href={`/films/${selectedStock.slug}?lang=${isTh?"th":"en"}`}>{selectedStock.name} · {selectedStock.process} ↗</a>}<span className="micro">{t("Catalog stock selects film family and reference only; not a measured color profile.","รุ่นฟิล์มใช้เลือกชนิดและดูข้อมูลอ้างอิงเท่านั้น ไม่ใช่โปรไฟล์สีที่สอบเทียบ")}</span></div>}
        <label>{t("Film type","ชนิดฟิล์ม")}<select data-no-search-enhance="true" value={settings.mode} onChange={e=>{const mode=e.target.value as FilmMode;setSettings(s=>({...s,mode}));setView("positive");}}>
          <option value="color-negative">{t("Color negative","เนกาทีฟสี")}</option><option value="black-white">{t("Black & white negative","เนกาทีฟขาวดำ")}</option><option value="slide">{t("Slide / positive","ฟิล์มสไลด์ / ภาพโพซิทีฟ")}</option></select></label>
        {settings.mode!=="slide"&&<div className={styles.group}>
          <label>{t("Film base correction","ปรับฐานฟิล์ม")}<select data-no-search-enhance="true" value={baseMode} onChange={e=>{setBaseMode(e.target.value as BaseMode);setView("positive");}}>
            <option value="auto">{t("Auto border estimate","ประมาณจากขอบอัตโนมัติ")}</option><option value="manual">{t("Manual RGB","ปรับ RGB เอง")}</option><option value="off">{t("Off / white base","ปิด / ฐานสีขาว")}</option></select></label>
          <label>{t("Base color","สีฐานฟิล์ม")} <input type="color" value={rgbHex(base)} onChange={e=>{patch({manualBase:hexRgb(e.target.value),baseMode:"manual"},"base-color");}}/></label>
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
        <DarkroomPanel value={darkroom} isTh={isTh} monochrome={settings.mode==="black-white"} onChange={(v,group)=>{update("darkroom",v,group??null);if(view!=="split")setView("positive");}}/>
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
