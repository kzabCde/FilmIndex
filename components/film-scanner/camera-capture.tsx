"use client";

import { useEffect, useRef, useState } from "react";
import { cameraConstraints, cameraIssue, captureCameraPhoto, previewDimensions, stopStream, type CameraIssue, type CameraPhoto } from "@/lib/film-scanner/camera";
import { DEFAULT_SETTINGS, createFilmTransform, estimateFilmBase, type FilmMode, type RGB } from "@/lib/film-scanner/conversion";
import { assessQuality, type Quality } from "@/lib/film-scanner/frame";
import { decodeRaster } from "@/lib/film-scanner/decoder";
import styles from "./camera-capture.module.css";

export type CameraInput={file:File;mode:FilmMode;base?:RGB};
type Status="idle"|"starting"|"live"|"capturing"|"review";
type Review={photo:CameraPhoto;url:string;width:number;height:number};
type Guide="35mm"|"645"|"6x6"|"6x7"|"none";
const ratios:Record<Guide,number>={"35mm":1.5,"645":4/3,"6x6":1,"6x7":7/6,none:1};
export function CameraCapture({isTh,onUse,onImport}:{isTh:boolean;onUse:(input:CameraInput)=>void;onImport:()=>void}){
  const t=(en:string,th:string)=>isTh?th:en;
  const video=useRef<HTMLVideoElement>(null),canvas=useRef<HTMLCanvasElement>(null);
  const stream=useRef<MediaStream|null>(null),generation=useRef(0),alive=useRef(false);
  const captureAbort=useRef<AbortController|null>(null),reviewUrl=useRef<string|null>(null);
  const lastBase=useRef<RGB>([255,255,255]);
  const [status,setStatus]=useState<Status>("idle"),[issue,setIssue]=useState<CameraIssue|null>(null);
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]),[device,setDevice]=useState("");
  const [dims,setDims]=useState({width:0,height:0}),[mode,setMode]=useState<FilmMode>("color-negative");
  const [positive,setPositive]=useState(true),[guide,setGuide]=useState<Guide>("35mm"),[portrait,setPortrait]=useState(false);
  const [lockedBase,setLockedBase]=useState<RGB|undefined>(undefined),[review,setReview]=useState<Review|null>(null);
  const [previewFailed,setPreviewFailed]=useState(false);
  const [quality,setQuality]=useState<Quality|null>(null);
  function release(){
    generation.current++;captureAbort.current?.abort();captureAbort.current=null;
    const old=stream.current;stream.current=null;stopStream(old);
    if(video.current){video.current.pause();video.current.srcObject=null;}
  }
  function clearReview(){if(reviewUrl.current)URL.revokeObjectURL(reviewUrl.current);reviewUrl.current=null;setReview(null);}
  useEffect(()=>{
    alive.current=true;
    const suspend=()=>{if(!stream.current&&!captureAbort.current)return;release();setStatus("idle");setIssue("interrupted");};
    // Pending permission requests must also be invalidated when the page is hidden.
    const hide=()=>{if(document.visibilityState==="hidden"){generation.current++;suspend();setStatus(s=>s==="starting"?"idle":s);}};
    const pagehide=()=>{generation.current++;suspend();setStatus(s=>s==="starting"?"idle":s);};
    document.addEventListener("visibilitychange",hide);window.addEventListener("pagehide",pagehide);
    return ()=>{alive.current=false;release();if(reviewUrl.current)URL.revokeObjectURL(reviewUrl.current);reviewUrl.current=null;document.removeEventListener("visibilitychange",hide);window.removeEventListener("pagehide",pagehide);};
  },[]);
  async function start(id=device){
    release();clearReview();setIssue(null);setPreviewFailed(false);setQuality(null);setDims({width:0,height:0});setLockedBase(undefined);lastBase.current=[255,255,255];
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia){setIssue("unsupported");setStatus("idle");return;}
    const token=generation.current;setStatus("starting");
    let next:MediaStream|undefined;
    try{
      next=await navigator.mediaDevices.getUserMedia(cameraConstraints(id||undefined));
      if(!alive.current||token!==generation.current){stopStream(next);return;}
      const track=next.getVideoTracks()[0];
      if(!track||!video.current)throw new Error("No video track");
      stream.current=next;video.current.srcObject=next;
      track.addEventListener("ended",()=>{if(stream.current===next){release();setStatus("idle");setIssue("interrupted");}},{once:true});
      await video.current.play();
      if(!alive.current||token!==generation.current){stopStream(next);return;}
      setDims({width:video.current.videoWidth,height:video.current.videoHeight});
      setDevice(track.getSettings().deviceId??id);setStatus("live");
      try{const list=await navigator.mediaDevices.enumerateDevices();if(alive.current&&token===generation.current)setDevices(list.filter(d=>d.kind==="videoinput"&&d.deviceId));}catch{/* device chooser optional */}
    }catch(e){stopStream(next);if(alive.current&&token===generation.current){release();setIssue(cameraIssue(e));setStatus("idle");}}
  }
  useEffect(()=>{
    if(status!=="live"&&status!=="capturing")return;
    let lastCalibration=0,lastQuality=0;
    const tick=()=>{
      const v=video.current,c=canvas.current;
      if(!v||!c||v.readyState<2||!v.videoWidth||!v.videoHeight)return;
      try{
        const size=previewDimensions(v.videoWidth,v.videoHeight);
        if(c.width!==size.width||c.height!==size.height){c.width=size.width;c.height=size.height;}
        const ctx=c.getContext("2d",{willReadFrequently:true});if(!ctx)throw new Error("Canvas unavailable");
        ctx.drawImage(v,0,0,c.width,c.height);
        {
          const frame=ctx.getImageData(0,0,c.width,c.height);
          const now=performance.now();
          if(lastQuality===0||now-lastQuality>=800){setQuality(assessQuality(frame.data,c.width,c.height));lastQuality=now;}
          if(!lockedBase&&mode!=="slide"&&(lastCalibration===0||now-lastCalibration>=1000)){
            lastBase.current=estimateFilmBase(frame.data,c.width,c.height);lastCalibration=now;
          }
          if(positive){createFilmTransform({...DEFAULT_SETTINGS,mode,base:lockedBase??lastBase.current})(frame.data);ctx.putImageData(frame,0,0);}
        }
      }catch{setPreviewFailed(true);}
    };
    tick();const timer=window.setInterval(tick,125);return ()=>window.clearInterval(timer);
  },[status,mode,positive,lockedBase]);
  async function showReview(photo:CameraPhoto,token:number){
    const decoded=await decodeRaster(photo.file);
    const {width,height}=decoded;decoded.dispose();
    if(!alive.current||token!==generation.current)return;
    release();clearReview();
    const url=URL.createObjectURL(photo.file);reviewUrl.current=url;
    setReview({photo,url,width,height});setStatus("review");
  }
  async function capture(){
    const v=video.current,track=stream.current?.getVideoTracks()[0];
    if(!v||!track||status!=="live"||captureAbort.current)return;
    const token=generation.current,controller=new AbortController();captureAbort.current=controller;
    setStatus("capturing");setIssue(null);
    try{const photo=await captureCameraPhoto(v,track,controller.signal);if(alive.current&&token===generation.current)await showReview(photo,token);}
    catch{if(alive.current&&token===generation.current){setIssue("capture");setStatus(stream.current?"live":"idle");}}
    finally{if(captureAbort.current===controller)captureAbort.current=null;}
  }
  async function native(file:File|undefined){
    if(!file)return;
    release();clearReview();setIssue(null);setStatus("capturing");const token=generation.current;
    const controller=new AbortController();captureAbort.current=controller;
    try{await showReview({file,method:"native"},token);}
    catch{if(alive.current&&token===generation.current){setIssue("file");setStatus("idle");}}
    finally{if(captureAbort.current===controller)captureAbort.current=null;}
  }
  function stop(){release();clearReview();setStatus("idle");}
  const messages:Record<CameraIssue,string>={
    unsupported:t("Live camera requires HTTPS and a supported browser. Use device camera or import instead.","กล้องสดต้องใช้ HTTPS และเบราว์เซอร์ที่รองรับ ลองใช้กล้องของเครื่องหรือนำเข้าไฟล์"),
    permission:t("Camera permission was denied. Allow camera access in browser settings, or use device camera/import.","ไม่ได้รับอนุญาตให้ใช้กล้อง อนุญาตในเบราว์เซอร์หรือใช้กล้องของเครื่อง/นำเข้าไฟล์"),
    missing:t("Selected camera is unavailable. Try the default camera.","ไม่พบกล้องที่เลือก ลองเปิดกล้องเริ่มต้น"),
    busy:t("Camera is busy or unavailable. Close other camera apps and try again.","กล้องไม่พร้อมใช้งาน ปิดแอปอื่นที่ใช้กล้องแล้วลองใหม่"),
    failed:t("Unable to start camera. Use device camera or import.","เปิดกล้องไม่สำเร็จ ลองใช้กล้องของเครื่องหรือนำเข้าไฟล์"),
    interrupted:t("Camera stopped. Start again when ready.","หยุดกล้องแล้ว เปิดใหม่เมื่อพร้อม"),
    capture:t("Unable to capture a supported photo. Try again or use device camera.","จับภาพไม่สำเร็จ ลองใหม่หรือใช้กล้องของเครื่อง"),
    file:t("Unable to read this photo. Use JPEG, PNG, WebP, baseline TIFF or browser-supported HEIC within 80 MiB / 40 MP; RAW is unsupported.","อ่านภาพไม่สำเร็จ ใช้ JPEG, PNG, WebP, TIFF พื้นฐาน หรือ HEIC ที่เบราว์เซอร์รองรับ ไม่เกิน 80 MiB / 40 MP ยังไม่รองรับ RAW")
  };
  const active=status==="live"||(status==="capturing"&&!!stream.current);
  const ratio=portrait?1/ratios[guide]:ratios[guide];
  const gw=Math.min(dims.width*.76,dims.height*.76*ratio),gh=gw/ratio;
  return <section className={styles.camera} aria-label={t("Camera mode","โหมดกล้อง")}>
    <div className={styles.top}><div><h3>{t("Scan with camera","สแกนด้วยกล้อง")}</h3><p className="micro">{t("Use a uniform backlight, keep the film flat and the camera parallel.","ใช้แสงด้านหลังสม่ำเสมอ จัดฟิล์มให้ราบและกล้องขนานกับฟิล์ม")}</p></div>
      {active||status==="starting"?<button type="button" onClick={stop}>{t("Stop camera","หยุดกล้อง")}</button>:null}</div>
    {issue&&<p role="alert" className={styles.notice}>{messages[issue]}</p>}
    <video ref={video} muted playsInline autoPlay onResize={()=>{const v=video.current;if(v&&stream.current)setDims({width:v.videoWidth,height:v.videoHeight});}} className={styles.video} aria-hidden="true" />
    {review?<div className={styles.review}>
      <img src={review.url} alt={t("Captured original","ภาพต้นฉบับที่ถ่าย")}/>
      <p className="micro">{review.width} × {review.height} px · {review.photo.method==="photo"?t("Still photo","ภาพนิ่ง"):review.photo.method==="video"?t("Video frame","เฟรมจากวิดีโอ"):t("Device camera","กล้องของเครื่อง")}</p>
      <div className={styles.actions}><button type="button" onClick={()=>void start()}>{t("Retake","ถ่ายใหม่")}</button><button type="button" className="tool-primary-button" onClick={()=>onUse({file:review.photo.file,mode,base:mode!=="slide"&&review.photo.method==="video"?lockedBase:undefined})}>{t("Use photo","ใช้ภาพนี้")}</button></div>
    </div>:<div className={styles.stage}>
      <div className={styles.frame}>
        <canvas ref={canvas} aria-label={t("Live film preview","ภาพฟิล์มสด")} hidden={!active||previewFailed}/>
        {(!active||previewFailed)&&<div className={styles.empty}>{previewFailed?t("Live preview unavailable","ไม่สามารถแสดงภาพสด"):status==="starting"?t("Waiting for camera…","กำลังเปิดกล้อง…"):t("Camera is off","กล้องยังปิดอยู่")}</div>}
        {active&&!previewFailed&&guide!=="none"&&dims.width>0&&dims.height>0&&<svg className={styles.guide} viewBox={`0 0 ${dims.width} ${dims.height}`} preserveAspectRatio="xMidYMid meet" aria-hidden="true"><rect x={(dims.width-gw)/2} y={(dims.height-gh)/2} width={gw} height={gh} vectorEffect="non-scaling-stroke" fill="none" stroke="white" strokeDasharray="7 4"/></svg>}
      </div>
      <div className={styles.controls}>
        <label>{t("Film type","ชนิดฟิล์ม")}<select data-no-search-enhance="true" value={mode} disabled={status==="capturing"} onChange={e=>{setMode(e.target.value as FilmMode);setLockedBase(undefined);}}>
          <option value="color-negative">{t("Color negative","เนกาทีฟสี")}</option><option value="black-white">{t("Black & white negative","เนกาทีฟขาวดำ")}</option><option value="slide">{t("Slide / positive","ฟิล์มสไลด์ / โพซิทีฟ")}</option></select></label>
        <label>{t("Frame guide","กรอบช่วยจัดภาพ")}<select data-no-search-enhance="true" value={guide} onChange={e=>setGuide(e.target.value as Guide)}><option value="35mm">35mm · 3:2</option><option value="645">120 · 6×4.5</option><option value="6x6">120 · 6×6</option><option value="6x7">120 · 6×7</option><option value="none">{t("None","ไม่ใช้")}</option></select></label>
        <button type="button" disabled={guide==="none"} aria-pressed={portrait} onClick={()=>setPortrait(p=>!p)}>{portrait?t("Portrait guide","กรอบแนวตั้ง"):t("Landscape guide","กรอบแนวนอน")}</button>
        {devices.length>0&&<label>{t("Camera","กล้อง")}<select aria-label={t("Camera","กล้อง")} data-no-search-enhance="true" value={device} disabled={status==="starting"||status==="capturing"} onChange={e=>{setDevice(e.target.value);if(status==="live")void start(e.target.value);}}><option value="">{t("Default rear camera","กล้องหลังเริ่มต้น")}</option>{devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||t(`Camera ${i+1}`,`กล้อง ${i+1}`)}</option>)}</select></label>}
        <div className={styles.actions}><button type="button" aria-pressed={!positive} onClick={()=>setPositive(false)}>{t("Live negative","เนกาทีฟสด")}</button><button type="button" aria-pressed={positive} onClick={()=>setPositive(true)}>{t("Live positive","โพซิทีฟสด")}</button></div>
        {status==="live"&&mode!=="slide"&&<button type="button" aria-pressed={!!lockedBase} onClick={()=>setLockedBase(lockedBase?undefined:lastBase.current)}>{lockedBase?t("Unlock preview film base","ปลดล็อกฐานฟิล์ม"):t("Lock preview film base","ล็อกฐานฟิล์มตัวอย่าง")}</button>}
        <p className="micro">{t("Guide is visual only; crop in the editor. Preview color is approximate. Base locking does not lock camera exposure or focus.","กรอบใช้จัดภาพเท่านั้น ครอปใน Editor สีตัวอย่างเป็นค่าประมาณ การล็อกฐานฟิล์มไม่ใช่การล็อกค่าแสงหรือโฟกัส")}</p>
      </div>
    </div>}
    {!review&&<div className={styles.actions}>
      {status==="idle"&&<button type="button" className="tool-primary-button" onClick={()=>void start()}>{t("Start camera","เปิดกล้อง")}</button>}
      {status==="live"&&<button type="button" className="tool-primary-button" onClick={()=>void capture()}>{t("Capture photo","ถ่ายภาพ")}</button>}
      {status==="capturing"&&<p role="status">{t("Capturing photo…","กำลังจับภาพ…")}</p>}
      <label className={styles.native}>{t("Use device camera","ใช้กล้องของเครื่อง")}<input aria-label={t("Device camera photo","ภาพจากกล้องของเครื่อง")} type="file" accept="image/*" capture="environment" onClick={()=>{release();setStatus("idle");setLockedBase(undefined);}} disabled={status==="capturing"||status==="starting"} onChange={e=>{void native(e.target.files?.[0]);e.target.value="";}}/></label>
      <button type="button" onClick={onImport}>{t("Import an image","ไปที่นำเข้าไฟล์")}</button>
    </div>}
    {active&&quality&&<div role="status" className={styles.notice}><strong>{t("Capture quality estimate","ประเมินคุณภาพภาพ")}</strong><p className="micro">{t("Detail","รายละเอียด")}: {quality.detail==="low"?t("Low — check focus","ต่ำ — ตรวจโฟกัส"):quality.detail==="moderate"?t("Moderate","ปานกลาง"):t("High","สูง")} · {quality.exposure==="ok"?t("No major clipping detected","ไม่พบการคลิปมาก"):quality.exposure==="dark"?t("Dark clipping — add light","ส่วนมืดคลิป — เพิ่มแสง"):quality.exposure==="bright"?t("Bright clipping — reduce light","ส่วนสว่างคลิป — ลดแสง"):t("Mixed clipping — check lighting","คลิปทั้งมืดและสว่าง — ตรวจแสง")}</p><p className="micro">{t("Heuristic only; film texture and scene affect readings.","เป็นค่าประมาณ เกรนและเนื้อหาภาพมีผลต่อการวัด")}</p></div>}
    {active&&dims.width>0&&<p className="micro">{t("Stream resolution","ความละเอียดสตรีม")} · {dims.width} × {dims.height} px</p>}
    <p className="micro">{t("Still photo capture is preferred when supported; otherwise the full available video frame is used. Native capture can offer higher resolution. No photos are uploaded.","ใช้ภาพนิ่งเมื่ออุปกรณ์รองรับ มิฉะนั้นจะใช้เฟรมวิดีโอเต็มความละเอียดที่มี กล้องของเครื่องอาจให้ความละเอียดสูงกว่า ไม่มีการอัปโหลดภาพ")}</p>
  </section>;
}
