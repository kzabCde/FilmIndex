import {test,expect} from "@playwright/test";import {tiffFixture} from "./tiff-fixture.mjs";
test("16-bit baseline TIFF input discloses 8-bit output",async({page})=>{
 await page.goto("/tools/negative-conversion?lang=en");
 await page.locator('input[type=file]').setInputFiles({name:"baseline.tiff",mimeType:"image/tiff",buffer:Buffer.from(tiffFixture())});
 await expect(page.getByText("baseline.tiff · 2 × 2 px")).toBeVisible();
 await expect(page.getByText("16-bit TIFF input is converted to 8-bit for editing and export.")).toBeVisible();
 await page.getByLabel("Film type").selectOption("slide");const c=page.getByLabel("Film image preview");
 await expect.poll(()=>c.evaluate(c=>Array.from(c.getContext("2d").getImageData(0,0,2,2).data).filter((_,i)=>i%4===0))).toEqual([0,64,128,255]);
 const pending=page.waitForEvent("download");await page.getByRole("button",{name:"Export full resolution"}).click();expect((await pending).suggestedFilename()).toBe("baseline-positive.jpg");
});
test("worker unavailable fallback still exports",async({page})=>{
 await page.addInitScript(()=>{Object.defineProperty(window,"Worker",{value:class{constructor(){throw new Error("blocked");}},configurable:true});});
 await page.goto("/tools/negative-conversion?lang=en");
 await page.locator('input[type=file]').setInputFiles({name:"baseline.tiff",mimeType:"image/tiff",buffer:Buffer.from(tiffFixture({depth:8}))});
 await expect(page.getByText("baseline.tiff · 2 × 2 px")).toBeVisible();const pending=page.waitForEvent("download");await page.getByRole("button",{name:"Export full resolution"}).click();expect((await pending).suggestedFilename()).toBe("baseline-positive.jpg");
});
