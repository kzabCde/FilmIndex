import { test, expect } from "@playwright/test";
async function mockCamera(page,{denied=false,delayed=false}={}){
  await page.addInitScript(({denied,delayed})=>{
    window.__scannerTracks=[];
    window.__scannerRequests=[];
    Object.defineProperty(window,"ImageCapture",{value:undefined,configurable:true});
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{configurable:true,value:async constraints=>{
      window.__scannerRequests.push(constraints);
      if(denied)throw new DOMException("denied","NotAllowedError");
      if(delayed)await new Promise(resolve=>{window.__resolveCamera=resolve;});
      const c=document.createElement("canvas");c.width=960;c.height=640;
      const ctx=c.getContext("2d");const draw=()=>{ctx.fillStyle="#dc9650";ctx.fillRect(0,0,960,640);ctx.fillStyle="#643c20";ctx.fillRect(100,100,760,440);};draw();
      const stream=c.captureStream(10);const track=stream.getVideoTracks()[0];
      const timer=setInterval(draw,100);const stop=track.stop.bind(track);track.stop=()=>{clearInterval(timer);stop();};
      window.__scannerTracks.push(track);return stream;
    }});
    Object.defineProperty(navigator.mediaDevices,"enumerateDevices",{configurable:true,value:async()=>[{kind:"videoinput",deviceId:"rear",label:"Synthetic rear"},{kind:"videoinput",deviceId:"other",label:"Synthetic other"}]});
  },{denied,delayed});
}
const tracksEnded=page=>page.evaluate(()=>window.__scannerTracks.length>0&&window.__scannerTracks.every(t=>t.readyState==="ended"));
test("camera live preview, guide, capture, retake and editor handoff",async({page})=>{
  await mockCamera(page);await page.goto("/tools/film-scanner?lang=en");
  await expect.poll(()=>page.evaluate(()=>window.__scannerRequests.length)).toBe(0);
  await page.getByRole("button",{name:"Start camera"}).click();
  const capture=page.getByRole("button",{name:"Capture photo"});
  await expect(capture).toBeVisible();
  const live=page.getByLabel("Live film preview");
  await expect.poll(()=>live.evaluate(c=>c.width)).toBe(640);
  const pixel=()=>live.evaluate(c=>Array.from(c.getContext("2d").getImageData(5,5,1,1).data));
  await page.getByRole("button",{name:"Live negative"}).click();
  await expect.poll(async()=>(await pixel())[0]).toBeGreaterThan(150);
  await page.getByRole("button",{name:"Live positive"}).click();
  await expect.poll(async()=>(await pixel())[0]).toBeLessThan(30);
  await page.getByLabel("Frame guide").selectOption("6x6");
  await page.getByRole("button",{name:"Landscape guide"}).click();
  await page.getByLabel("Camera",{exact:true}).selectOption("other");
  await expect(capture).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.__scannerRequests.at(-1)?.video.deviceId?.exact)).toBe("other");
  await page.getByRole("button",{name:"Capture photo"}).click();
  await expect(page.getByAltText("Captured original")).toBeVisible();
  await expect(page.getByText("960 × 640 px · Video frame")).toBeVisible();
  await expect.poll(()=>tracksEnded(page)).toBe(true);
  await page.getByRole("button",{name:"Retake"}).click();
  await expect(capture).toBeVisible();
  await page.getByRole("region",{name:"Camera mode"}).getByLabel("Film type").selectOption("black-white");
  await capture.click();
  await page.getByRole("button",{name:"Use photo"}).click();
  await expect(page.getByText(/film-camera-.*\.jpg · 960 × 640 px/)).toBeVisible();
  await expect(page.getByLabel("Film type")).toHaveValue("black-white");
  await expect(page.getByText(/Output after crop and rotation · 960 × 640 px/)).toBeVisible();
  await expect.poll(()=>tracksEnded(page)).toBe(true);
});
test("denied permission exposes device-camera fallback and native image reaches editor",async({page})=>{
  await mockCamera(page,{denied:true});await page.setViewportSize({width:390,height:844});await page.goto("/tools/film-scanner?lang=en");
  await page.getByRole("button",{name:"Start camera"}).click();
  await expect(page.getByRole("alert").filter({hasText:"Camera permission was denied"})).toBeVisible();
  const input=page.getByLabel("Device camera photo");
  await expect(input).toHaveAttribute("capture","environment");
  const payload=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=80;c.height=60;c.getContext("2d").fillRect(0,0,80,60);return c.toDataURL("image/png").split(",")[1];});
  await input.setInputFiles({name:"native.png",mimeType:"image/png",buffer:Buffer.from(payload,"base64")});
  await expect(page.getByText("80 × 60 px · Device camera")).toBeVisible();
  await page.getByRole("button",{name:"Use photo"}).click();
  await expect(page.getByText("native.png · 80 × 60 px")).toBeVisible();
});
test("switching away while camera permission is pending stops the late stream",async({page})=>{
  await mockCamera(page,{delayed:true});await page.goto("/tools/film-scanner?lang=en");
  await page.getByRole("button",{name:"Start camera"}).click();
  await expect(page.getByText("Waiting for camera…")).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>typeof window.__resolveCamera)).toBe("function");
  await page.getByRole("button",{name:"Import an image"}).click();
  await page.evaluate(()=>window.__resolveCamera());
  await expect.poll(()=>tracksEnded(page)).toBe(true);
  await expect(page.getByText("Import a negative to begin")).toBeVisible();
});
test("stop and mode switch release live tracks",async({page})=>{
  await mockCamera(page);await page.goto("/tools/film-scanner?lang=en");
  await page.getByRole("button",{name:"Start camera"}).click();
  await expect(page.getByRole("button",{name:"Capture photo"})).toBeVisible();
  await page.getByRole("button",{name:"Stop camera"}).click();
  await expect.poll(()=>tracksEnded(page)).toBe(true);
  await page.getByRole("button",{name:"Start camera"}).click();
  await expect(page.getByRole("button",{name:"Capture photo"})).toBeVisible();
  await page.getByRole("button",{name:"Import an image"}).click();
  await expect.poll(()=>tracksEnded(page)).toBe(true);
});
