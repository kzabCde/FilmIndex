import {test,expect} from "@playwright/test";import {readFile} from "node:fs/promises";
test("roll queue retains per-frame edits and exports ZIP",async({page})=>{
 await page.goto("/tools/negative-conversion?lang=en");
 const payload=await page.evaluate(()=>{const c=document.createElement("canvas");c.width=80;c.height=60;c.getContext("2d").fillRect(0,0,80,60);return c.toDataURL("image/png").split(",")[1];});
 const b=Buffer.from(payload,"base64");await page.locator('input[type=file]').setInputFiles([{name:"one.png",mimeType:"image/png",buffer:b},{name:"two.png",mimeType:"image/png",buffer:b}]);
 await expect(page.getByText("one.png · 80 × 60 px")).toBeVisible();await page.getByLabel("Film type").selectOption("slide");
 await page.getByRole("button",{name:"Rotate right"}).click();await page.getByRole("button",{name:/02 two.png/}).click();
 await expect(page.getByText("two.png · 80 × 60 px")).toBeVisible();await page.getByRole("button",{name:/01 one.png/}).click();
 await expect(page.getByText(/Output after crop and rotation · 60 × 80 px/)).toBeVisible();await expect(page.getByLabel("Film type")).toHaveValue("slide");
 await page.getByRole("button",{name:"Apply color to all frames"}).click();
 const pending=page.waitForEvent("download");await page.getByRole("button",{name:"Export roll ZIP"}).click();const d=await pending,bytes=await readFile(await d.path());
 expect(bytes.readUInt32LE(0)).toBe(0x04034b50);expect(bytes.includes(Buffer.from("001-one-positive.jpg"))).toBe(true);expect(bytes.includes(Buffer.from("002-two-positive.jpg"))).toBe(true);expect(bytes.includes(Buffer.from("manifest.json"))).toBe(true);
});
