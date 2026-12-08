import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
test("shared studio imports a large negative, compares, crops, rotates and exports full size",async({page})=>{
  await page.goto("/tools/film-scanner?lang=en");
  await expect(page.getByRole("button",{name:"Start camera"})).toBeVisible();
  await page.getByRole("button",{name:"Import an image"}).click();
  const payload=await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=2400;c.height=1600;
    const ctx=c.getContext("2d");ctx.fillStyle="#dc9650";ctx.fillRect(0,0,2400,1600);ctx.fillStyle="#643c20";ctx.fillRect(100,100,2200,1400);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page.locator('input[type="file"]').filter({visible:true}).setInputFiles({name:"negative.png",mimeType:"image/png",buffer:Buffer.from(payload,"base64")});
  await expect(page.getByText("negative.png · 2400 × 1600 px")).toBeVisible();
  const canvas=page.locator('canvas[aria-label="Film image preview"]');
  await expect.poll(()=>canvas.evaluate(c=>c.width)).toBe(1800);
  await page.getByRole("button",{name:"Original",exact:true}).click();
  await page.getByRole("button",{name:"Pick film base"}).click();
  await expect(page.getByText("Tap a clear unexposed part", {exact:false})).toBeVisible();
  await canvas.click({position:{x:5,y:5}});
  await expect(page.getByLabel("Film base correction")).toHaveValue("manual");
  const left=page.getByLabel(/^Left ·/);
  await left.fill("10");
  await page.getByRole("button",{name:"Rotate right"}).click();
  await expect(page.getByText("Output after crop and rotation · 1600 × 2160 px",{exact:false})).toBeVisible();
  await page.getByLabel("Export format").selectOption("image/png");
  const pending=page.waitForEvent("download");
  await page.getByRole("button",{name:"Export full resolution"}).click();
  const d=await pending;
  const path=await d.path();const bytes=await readFile(path);
  expect(bytes.readUInt32BE(16)).toBe(1600);expect(bytes.readUInt32BE(20)).toBe(2160);
  expect(d.suggestedFilename()).toBe("negative-positive.png");
});
test("legacy URL retains import and reports invalid file in Thai",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto("/tools/negative-conversion?lang=th");
  const file=page.locator('input[type="file"]').filter({visible:true});
  await expect(file).toBeVisible();
  await file.setInputFiles({name:"fake.jpg",mimeType:"image/jpeg",buffer:Buffer.from("bad")});
  await expect(page.getByRole("alert").filter({hasText:"ไม่รองรับไฟล์นี้"})).toBeVisible();
});

test("EXIF orientation is normalized and JPEG export keeps oriented dimensions",async({page})=>{
  await page.goto("/tools/negative-conversion?lang=en");
  const jpeg=await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=64;c.height=32;
    const ctx=c.getContext("2d");ctx.fillStyle="#aa6633";ctx.fillRect(0,0,64,32);
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  const original=Buffer.from(jpeg,"base64");
  // APP1 EXIF, little-endian TIFF, one IFD0 orientation SHORT with value 6 (90 degrees CW).
  const exif=Buffer.from("ffe1002245786966000049492a0008000000010012010300010000000600000000000000","hex");
  const oriented=Buffer.concat([original.subarray(0,2),exif,original.subarray(2)]);
  await page.locator('input[type="file"]').filter({visible:true}).setInputFiles({name:"oriented.jpg",mimeType:"image/jpeg",buffer:oriented});
  await expect(page.getByText("oriented.jpg · 32 × 64 px")).toBeVisible();
  const pending=page.waitForEvent("download");
  await page.getByRole("button",{name:"Export full resolution"}).click();
  const download=await pending;
  const bytes=await readFile(await download.path());
  expect(bytes[0]).toBe(255);expect(bytes[1]).toBe(216);
  const dims=await page.evaluate(async(base64)=>{
    const img=new Image();img.src="data:image/jpeg;base64,"+base64;await img.decode();
    return [img.naturalWidth,img.naturalHeight];
  },bytes.toString("base64"));
  expect(dims).toEqual([32,64]);
  expect(download.suggestedFilename()).toBe("oriented-positive.jpg");
});
