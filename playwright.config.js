import { defineConfig, devices } from "@playwright/test";

const layouts = [
  [320, 568],
  [360, 800],
  [390, 844],
  [412, 915],
  [667, 375],
  [768, 1024],
];
const engines = [
  { name: "iOS WebKit", device: devices["iPhone 13"], browserName: "webkit" },
  { name: "Android Chromium", device: devices["Pixel 7"], browserName: "chromium" },
];
const baseURL = "http://127.0.0.1:4183";

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./output/mobile/artifacts",
  reporter: [
    ["list"],
    ["json", { outputFile: "./output/mobile/results.json" }],
  ],
  fullyParallel: true,
  workers: 2,
  timeout: 60_000,
  use: {
    baseURL,
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: engines.flatMap(({ name, device, browserName }) =>
    layouts.map(([width, height]) => ({
      name: `${name} ${width}x${height}`,
      testIgnore: [
        ...(name === "Android Chromium" && width === 390 ? [] : ["**/full-match.spec.js"]),
        ...(width === 390 ? [] : ["**/bot-ui.spec.js"]),
      ],
      use: {
        ...device,
        browserName,
        viewport: { width, height },
        screen: { width, height },
        deviceScaleFactor: 1,
      },
    })),
  ),
  webServer: {
    command: "npm run dev",
    env: { PORT: "4183" },
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
