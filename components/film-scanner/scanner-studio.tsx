"use client";

import { useState } from "react";
import type { Locale } from "@/lib/i18n";
import { CameraCapture, type CameraInput } from "./camera-capture";
import { NegativeConversionTool } from "./negative-conversion";
import styles from "./scanner-studio.module.css";

import type { FilmStockOption } from "@/lib/film-scanner/darkroom";

type StudioMode = "camera" | "import";

export function ScannerStudio({ locale, initialMode, stocks=[],initialStock,initialRoll }: { locale: Locale; initialMode: StudioMode; stocks?:FilmStockOption[];initialStock?:string;initialRoll?:string }) {
  const [mode, setMode] = useState<StudioMode>(initialMode);
  const isTh = locale === "th";
  const [cameraInput,setCameraInput]=useState<CameraInput|null>(null);
  const [editorBusy,setEditorBusy]=useState(false);
  return (
    <div className={styles.studio} lang={locale}>
      <section className={styles.intro} aria-label={isTh ? "เลือกวิธีนำเข้าภาพ" : "Choose image source"}>
        <div className={styles.heading}>
          <div>
            <p className="eyebrow">FilmIndex / Digital Darkroom</p>
            <h2>{isTh ? "สตูดิโอสแกนฟิล์ม" : "Film Scanner Studio"}</h2>
          </div>
          <span className={styles.privacy}>{isTh ? "ประมวลผลในเครื่อง" : "Local processing"}</span>
        </div>
        <div className={styles.sources} role="group" aria-label={isTh ? "แหล่งภาพ" : "Image source"}>
          <button type="button" disabled={editorBusy} aria-pressed={mode === "camera"} onClick={() => setMode("camera")}>
            <span className={styles.code}>01 / CAMERA</span>
            <strong>{isTh ? "สแกนด้วยกล้อง" : "Scan with camera"}</strong>
            <span>{isTh ? "ภาพสด · ถ่ายภาพ · ตรวจสอบ" : "Live preview · capture · review"}</span>
          </button>
          <button type="button" disabled={editorBusy} aria-pressed={mode === "import"} onClick={() => setMode("import")}>
            <span className={styles.code}>02 / FILE</span>
            <strong>{isTh ? "นำเข้าไฟล์เนกาทีฟ" : "Import negative"}</strong>
            <span>JPEG / PNG / WebP / TIFF / HEIC*</span>
          </button>
        </div>
        <p className={styles.note}>{isTh ? "ภาพของคุณอยู่ในเบราว์เซอร์ ไม่ส่งไปยังเซิร์ฟเวอร์" : "Your images stay in this browser and are not sent to a server."}</p>
      </section>
      {mode==="camera"&&<CameraCapture isTh={isTh} onImport={()=>setMode("import")} onUse={input=>{setCameraInput(input);setMode("import");}}/>}
      <div hidden={mode !== "import"}><NegativeConversionTool isTh={isTh} cameraInput={cameraInput} onBusyChange={setEditorBusy} stocks={stocks} initialStock={initialStock} initialRoll={initialRoll}/></div>
    </div>
  );
}
