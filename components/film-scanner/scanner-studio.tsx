"use client";

import { useState } from "react";
import type { Locale } from "@/lib/i18n";
import { NegativeConversionTool } from "./negative-conversion";
import styles from "./scanner-studio.module.css";

type StudioMode = "camera" | "import";

export function ScannerStudio({ locale, initialMode }: { locale: Locale; initialMode: StudioMode }) {
  const [mode, setMode] = useState<StudioMode>(initialMode);
  const isTh = locale === "th";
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
          <button type="button" aria-pressed={mode === "camera"} onClick={() => setMode("camera")}>
            <span className={styles.code}>01 / CAMERA</span>
            <strong>{isTh ? "สแกนด้วยกล้อง" : "Scan with camera"}</strong>
            <span>{isTh ? "กำหนดไว้สำหรับ M03" : "Planned for M03"}</span>
          </button>
          <button type="button" aria-pressed={mode === "import"} onClick={() => setMode("import")}>
            <span className={styles.code}>02 / FILE</span>
            <strong>{isTh ? "นำเข้าไฟล์เนกาทีฟ" : "Import negative"}</strong>
            <span>JPEG / PNG / WebP</span>
          </button>
        </div>
        <p className={styles.note}>{isTh ? "ภาพของคุณอยู่ในเบราว์เซอร์ ไม่ส่งไปยังเซิร์ฟเวอร์" : "Your images stay in this browser and are not sent to a server."}</p>
      </section>
      <section hidden={mode !== "camera"} className={styles.camera} aria-label={isTh ? "โหมดกล้อง" : "Camera mode"}>
        <div className={styles.viewfinder} aria-hidden="true"><span /></div>
        <div>
          <h3>{isTh ? "โหมดกล้องยังไม่เปิดใช้งาน" : "Camera capture is not available yet"}</h3>
          <p>{isTh ? "M03 จะเพิ่มกล้องและ Live Preview ระหว่างนี้ถ่ายฟิล์มด้วยกล้องของเครื่องแล้วนำเข้าไฟล์ได้" : "M03 adds camera capture and live preview. For now, photograph your film with your device camera and import the image."}</p>
          <button type="button" className="tool-primary-button" onClick={() => setMode("import")}>{isTh ? "ไปที่นำเข้าไฟล์" : "Import an image"}</button>
        </div>
      </section>
      <div hidden={mode !== "import"}><NegativeConversionTool isTh={isTh} /></div>
    </div>
  );
}
