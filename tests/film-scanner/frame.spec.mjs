import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
test("automatic candidate and manual perspective preserve full source resolution",async({page})=>{
 await page.goto("/tools/negative-conversion?lang=en");
 const payload=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=2400;c.height=1600;const ctx=c.getContext("2d");ctx.fillStyle="#ddd";ctx.fillRect(0,0,2400,1600);ctx.fillStyle="#543";ctx.fillRect(480,320,1440,960);return c.toDataURL("image/png").split(",")[1];});
 await page.locator('input[type="file"]').filter({visible:true}).setInputFiles({name:"frame.png",mimeType:"image/png",buffer:Buffer.from(payload,"base64")});
 await expect(page.getByText("frame.png · 2400 × 1600 px")).toBeVisible();
 await page.getByRole("button",{name:"Detect / adjust film frame"}).click();
 await page.getByRole("button",{name:"Auto detect frame"}).click();
 await expect(page.getByText(/Candidate found/)).toBeVisible();
 const region=page.getByRole("region",{name:"Film frame editor"});
 // Explicit rectangle: 10%/90%, 20%/80% -> 1920x960 source pixels, not the preview size.
 const groups=region.locator("fieldset");
 for(const [i,x,y] of [[0,10,20],[1,90,20],[2,90,80],[3,10,80]]){await groups.nth(i).getByLabel("X (%)").fill(String(x));await groups.nth(i).getByLabel("Y (%)").fill(String(y));}
 await page.getByRole("button",{name:"Apply frame correction"}).click();
 await expect(page.getByText(/Output after crop and rotation · 1920 × 960 px/)).toBeVisible();
 await page.getByLabel("Export format").selectOption("image/png");
 const pending=page.waitForEvent("download");await page.getByRole("button",{name:"Export full resolution"}).click();
 const d=await pending,bytes=await readFile(await d.path());expect(bytes.readUInt32BE(16)).toBe(1920);expect(bytes.readUInt32BE(20)).toBe(960);
 await page.getByRole("button",{name:"Clear perspective correction"}).click();
 await expect(page.getByText(/Output after crop and rotation · 2400 × 1600 px/)).toBeVisible();
});
