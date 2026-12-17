import { defineConfig } from '@playwright/test';

const previewPort = Number.parseInt(process.env.PLAYWRIGHT_PORT ?? '4173', 10);
if (!Number.isInteger(previewPort) || previewPort < 1024 || previewPort > 65535) {
  throw new Error('PLAYWRIGHT_PORT must be an integer between 1024 and 65535');
}

// Software rendering checks boot and state changes. Camera, detailed visual
// review, and frame-rate measurement are performed with a real desktop GPU.
export default defineConfig({
  testDir: './tests/smoke',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${previewPort}`,
    launchOptions: {
      args: ['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
    },
  },
  webServer: {
    command: `npm run preview -- --port ${previewPort}`,
    url: `http://127.0.0.1:${previewPort}`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
