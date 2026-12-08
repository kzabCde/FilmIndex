import {defineConfig,devices} from "@playwright/test";
export default defineConfig({
 testDir:".",testMatch:"compat.spec.mjs",timeout:60000,
 use:{baseURL:"http://127.0.0.1:3100",acceptDownloads:true},
 projects:[
  {name:"desktop-chromium",use:{browserName:"chromium",viewport:{width:1280,height:900}}},
  {name:"desktop-firefox",use:{browserName:"firefox",viewport:{width:1280,height:900}}},
  {name:"desktop-webkit",use:{browserName:"webkit",viewport:{width:1280,height:900}}},
  {name:"android-emulated",use:{...devices["Pixel 7"],browserName:"chromium"}},
  {name:"ios-emulated",use:{...devices["iPhone 13"],browserName:"webkit"}}
 ],
 webServer:{command:"npm run start -- --hostname 127.0.0.1 --port 3100",url:"http://127.0.0.1:3100",reuseExistingServer:!process.env.CI,timeout:60000}
});
