"use client";

import { useEffect, useRef, useState } from "react";
import { convertLegacyNegative, LEGACY_PREVIEW_MAX_SIDE } from "@/lib/film-scanner/negative-engine";

export function NegativeConversionTool({ isTh }: { isTh: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const loadId = useRef(0);
  useEffect(() => () => { loadId.current += 1; }, []);
  const [autoMask, setAutoMask] = useState(true);
  const [exposure, setExposure] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [red, setRed] = useState(100);
  const [green, setGreen] = useState(100);
  const [blue, setBlue] = useState(100);

  useEffect(() => {
    const image = imageRef.current;
    const canvas = canvasRef.current;
    if (!image || !canvas) return;
    const maxSide = LEGACY_PREVIEW_MAX_SIDE;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(image, 0, 0, width, height);
    const frame = context.getImageData(0, 0, width, height);
    convertLegacyNegative(frame.data, width, height, { autoMask, exposure, contrast, red, green, blue });
    context.putImageData(frame, 0, 0);
  }, [imageVersion, autoMask, exposure, contrast, red, green, blue]);

  function loadFile(file: File | undefined) {
    if (!file) return;
    const id = ++loadId.current;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) && !(file.type === "" && /\.(jpe?g|png|webp)$/i.test(file.name))) {
      setError(isTh ? "รองรับ JPG, PNG และ WebP ในรุ่นนี้" : "This version supports JPG, PNG and WebP.");
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      if (id !== loadId.current) return;
      imageRef.current = image;
      setFileName(file.name);
      setImageVersion((value) => value + 1);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      if (id !== loadId.current) return;
      setError(isTh ? "ไม่สามารถอ่านภาพนี้ได้ กรุณาลองไฟล์อื่น" : "Could not decode this image. Try another file.");
    };
    image.src = url;
  }

  function exportPng() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${fileName.replace(/\.[^.]+$/, "") || "film-negative"}-positive.png`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }

  return <section className="tool-card tool-detail-card negative-tool">
    <div className="negative-upload">
      <label className="negative-drop"><strong>{isTh ? "เลือกภาพเนกาทีฟ" : "Choose negative image"}</strong><span>{isTh ? "JPG / PNG / WebP · ประมวลผลใน browser" : "JPG / PNG / WebP · processed in your browser"}</span><input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={(event) => { loadFile(event.target.files?.[0]); event.target.value = ""; }} /></label>
      {fileName ? <span className="tool-status-pill">{fileName}</span> : null}
    </div>
    {error ? <p role="alert" className="micro warning">{error}</p> : null}
    <div className="negative-workspace">
      <div className="negative-preview"><canvas ref={canvasRef} /><span className="negative-placeholder">{fileName ? "" : (isTh ? "ภาพ Preview จะแสดงที่นี่" : "Preview appears here")}</span></div>
      <div className="negative-controls">
        <label className="toggle-row"><input type="checkbox" checked={autoMask} onChange={(event) => setAutoMask(event.target.checked)} /><span>{isTh ? "ลดสีส้มของฐานฟิล์มอัตโนมัติ" : "Auto orange-mask neutralization"}</span></label>
        <label><span>{isTh ? "ค่าแสง" : "Exposure"} {exposure > 0 ? "+" : ""}{exposure.toFixed(1)} EV</span><input type="range" min="-3" max="3" step="0.1" value={exposure} onChange={(event) => setExposure(Number(event.target.value))} /></label>
        <label><span>{isTh ? "ความเปรียบต่าง" : "Contrast"} {contrast}</span><input type="range" min="-80" max="100" step="1" value={contrast} onChange={(event) => setContrast(Number(event.target.value))} /></label>
        <label><span>{isTh ? "แดง" : "Red"} {red}%</span><input type="range" min="25" max="200" value={red} onChange={(event) => setRed(Number(event.target.value))} /></label>
        <label><span>{isTh ? "เขียว" : "Green"} {green}%</span><input type="range" min="25" max="200" value={green} onChange={(event) => setGreen(Number(event.target.value))} /></label>
        <label><span>{isTh ? "น้ำเงิน" : "Blue"} {blue}%</span><input type="range" min="25" max="200" value={blue} onChange={(event) => setBlue(Number(event.target.value))} /></label>
        <button type="button" className="tool-primary-button" onClick={exportPng} disabled={!fileName}>{isTh ? "บันทึก PNG" : "Export PNG"}</button>
      </div>
    </div>
    <p className="micro">{isTh ? "ไฟล์ภาพไม่ถูกอัปโหลด การ neutralize orange mask ใช้ค่าเฉลี่ยจากขอบภาพ จึงควรมีพื้นที่ฟิล์มฐานติดอยู่ในสแกนเพื่อผลลัพธ์ที่ดีขึ้น" : "The image is never uploaded. Orange-mask neutralization samples the image border, so leaving some unexposed film base in the scan can improve the starting result."}</p>
    <p className="micro">{isTh ? "M01: ไฟล์ PNG ที่บันทึกมีด้านยาวไม่เกิน 1,800 พิกเซล (หรือเท่าต้นฉบับหากเล็กกว่า) ระบบส่งออกเต็มความละเอียดอยู่ใน M02" : "M01: PNG exports have a maximum long edge of 1,800 px (or the original size if smaller). Full-resolution export is planned for M02."}</p>
  </section>;
}

