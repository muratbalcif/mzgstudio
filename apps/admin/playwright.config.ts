import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir:"tests",
  use:{baseURL:"http://localhost:5173",channel:process.env.PLAYWRIGHT_CHANNEL},
  projects:[
    {name:"desktop",use:{...devices["Desktop Chrome"]}},
    {name:"mobile",use:{...devices["Pixel 7"]}},
  ],
  webServer:{command:"pnpm dev --host localhost",url:"http://localhost:5173",reuseExistingServer:!process.env.CI},
});
