"use client";
import {useEffect,useState} from "react";
import {adjustmentKeys,DEFAULT_DARKROOM,IDENTITY_CURVE,PRESET_KEY,parsePresets,type AdjustmentKey,type Curve,type CurveChannel,type DarkroomSettings,type Histogram,type SavedPreset} from "@/lib/film-scanner/darkroom";
import styles from "./darkroom-panel.module.css";
const labels:Record<AdjustmentKey,[string,string]>={highlights:["Highlights","ไฮไลต์"],shadows:["Shadows","เงา"],whites:["Whites","จุดขาว"],blacks:["Blacks","จุดดำ"],temperature:["Temperature","อุณหภูมิสี"],tint:["Tint","โทนเขียว/ม่วงแดง"],saturation:["Saturation","ความอิ่มสี"],vibrance:["Vibrance","ความสดของสี"],sharpen:["Sharpening","ความคมชัด"],denoise:["Noise reduction","ลดนอยส์"]};
export function RGBHistogram({value,isTh}:{value:Histogram|null;isTh:boolean}){
  if(!value)return null;
  const peak=Math.max(1,...value.red,...value.green,...value.blue,...value.luma);
  const series=[["red","#f87171"],["green","#4ade80"],["blue","#60a5fa"],["luma","#ddd"]] as const;
  return <section className={styles.histogram}><strong>{isTh?"ฮิสโตแกรม RGB":"RGB histogram"}</strong><svg viewBox="0 0 256 84" role="img" aria-label={isTh?"ฮิสโตแกรมภาพตัวอย่าง":"Preview RGB histogram"}>{[0,64,128,192,256].map(x=><path key={x} d={`M${x} 0V84`} stroke="#555" strokeWidth=".5"/>)}{series.map(([key,color])=><polyline key={key} points={value[key].map((n,i)=>`${i*256/63},${82-80*n/peak}`).join(" ")} fill="none" stroke={color} strokeWidth="1.5"/>)}</svg><span className="micro">{isTh?"ภาพตัวอย่างที่แสดง · RGB และความสว่าง":"Displayed preview · RGB and luminance"}</span></section>;
}
export function DarkroomPanel({value,isTh,monochrome,onChange}:{value:DarkroomSettings;isTh:boolean;monochrome:boolean;onChange:(next:DarkroomSettings,group?:string)=>void}){
  const t=(en:string,th:string)=>isTh?th:en;
  const [channel,setChannel]=useState<CurveChannel>("master");
  const [presets,setPresets]=useState<SavedPreset[]>([]);
  const [name,setName]=useState(""),[selected,setSelected]=useState(""),[message,setMessage]=useState("");
  useEffect(()=>{try{setPresets(parsePresets(localStorage.getItem(PRESET_KEY)));}catch{setMessage(t("Preset storage unavailable.","ไม่สามารถใช้พื้นที่บันทึกพรีเซ็ต"));}},[]);
  function write(next:SavedPreset[]){try{localStorage.setItem(PRESET_KEY,JSON.stringify(next));setPresets(next);setMessage("");return true;}catch{setMessage(t("Unable to save presets on this device.","ไม่สามารถบันทึกพรีเซ็ตบนเครื่องนี้"));return false;}}
  function save(){const label=name.trim().slice(0,60);if(!label)return;const preset={id:globalThis.crypto?.randomUUID?.()??String(Date.now()),name:label,settings:value};if(write([preset,...presets].slice(0,30))){setSelected(preset.id);setName("");setMessage(t("Preset saved locally.","บันทึกพรีเซ็ตในเครื่องแล้ว"));}}
  const current=monochrome?"master":channel,curve=value.curves[current];
  const updateCurve=(i:number,n:number)=>{const next=curve.map((v,j)=>j===i?Math.min(255,Math.max(0,n)):v) as unknown as Curve;onChange({...value,curves:{...value.curves,[current]:next}},`curve-${current}-${i}`);};
  return <div className={styles.panel}>
    <details open><summary>{t("Tone & color","โทนและสี")}</summary><div className={styles.fields}>
      {adjustmentKeys.filter(k=>k!=="sharpen"&&k!=="denoise"&&(!monochrome||!["temperature","tint","saturation","vibrance"].includes(k))).map(key=><label key={key}>{t(...labels[key])} · {value[key]}<input type="range" min="-100" max="100" step="1" value={value[key]} onChange={e=>onChange({...value,[key]:Number(e.target.value)},key)}/></label>)}
    </div></details>
    <details open><summary>{t("RGB & tone curves","เส้นโค้ง RGB และโทน")}</summary><div className={styles.fields}>
      <label>{t("Curve channel","ช่องเส้นโค้ง")}<select data-no-search-enhance="true" value={current} onChange={e=>setChannel(e.target.value as CurveChannel)}>{(monochrome?["master"]:["master","red","green","blue"]).map(c=><option key={c} value={c}>{c==="master"?t("Master","รวม"):c==="red"?t("Red","แดง"):c==="green"?t("Green","เขียว"):t("Blue","น้ำเงิน")}</option>)}</select></label>
      <svg viewBox="0 0 256 256" role="img" aria-label={t("Tone curve graph","กราฟเส้นโค้งโทน")} className={styles.curve}>
        {[0,64,128,192,255].map(x=><path key={x} d={`M${x} 0V255 M0 ${x}H255`} stroke="#555" strokeWidth=".8"/>)}<path d="M0 255L255 0" stroke="#888" strokeDasharray="4 4" fill="none"/>
        <polyline points={curve.map((v,i)=>`${IDENTITY_CURVE[i]},${255-v}`).join(" ")} fill="none" stroke="#f5f5f5" strokeWidth="2"/>{curve.map((v,i)=><circle key={i} cx={IDENTITY_CURVE[i]} cy={255-v} r="4" fill="#fff"/>)}
      </svg>
      {curve.map((v,i)=><label key={i}>{t("Input","อินพุต")} {IDENTITY_CURVE[i]} → {Math.round(v)}<input type="range" min="0" max="255" value={v} onChange={e=>updateCurve(i,Number(e.target.value))}/></label>)}
      <button type="button" onClick={()=>onChange({...value,curves:{...value.curves,[current]:IDENTITY_CURVE}})}>{t("Reset curve","คืนค่าเส้นโค้ง")}</button>
    </div></details>
    <details><summary>{t("Detail","รายละเอียด")}</summary><div className={styles.fields}>
      {(["sharpen","denoise"] as const).map(key=><label key={key}>{t(...labels[key])} · {value[key]}<input type="range" min="0" max="100" value={value[key]} onChange={e=>onChange({...value,[key]:Number(e.target.value)},key)}/></label>)}
      <span className="micro">{t("Local pixel-radius filter; preview and full-size detail can look different. Noise reduction can soften film grain.","ตัวกรองระดับพิกเซล รายละเอียดภาพตัวอย่างอาจต่างจากภาพเต็ม การลดนอยส์อาจลดเกรนฟิล์ม")}</span>
    </div></details>
    <details><summary>{t("Custom presets","พรีเซ็ตส่วนตัว")}</summary><div className={styles.fields}>
      <label>{t("Preset name","ชื่อพรีเซ็ต")}<input maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
      <button type="button" disabled={!name.trim()} onClick={save}>{t("Save preset","บันทึกพรีเซ็ต")}</button>
      <label>{t("Saved presets","พรีเซ็ตที่บันทึก")}<select data-no-search-enhance="true" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">{t("Select preset","เลือกพรีเซ็ต")}</option>{presets.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
      <div className={styles.buttons}><button type="button" disabled={!presets.some(p=>p.id===selected)} onClick={()=>{const p=presets.find(p=>p.id===selected);if(p)onChange(p.settings);}}>{t("Apply preset","ใช้พรีเซ็ต")}</button><button type="button" disabled={!selected} onClick={()=>{if(write(presets.filter(p=>p.id!==selected)))setSelected("");}}>{t("Delete preset","ลบพรีเซ็ต")}</button></div>
      <span className="micro">{t("Presets store tone/color/detail settings only, not photos, stock, crop or film base.","พรีเซ็ตเก็บเฉพาะโทน สี และรายละเอียด ไม่เก็บภาพ รุ่นฟิล์ม การครอป หรือฐานฟิล์ม")}</span>{message&&<p role="status" className="micro">{message}</p>}
    </div></details>
    <button type="button" onClick={()=>onChange(DEFAULT_DARKROOM)}>{t("Reset darkroom","คืนค่าการแต่งภาพ")}</button>
  </div>;
}
