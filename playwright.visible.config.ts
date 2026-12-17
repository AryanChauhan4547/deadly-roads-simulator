import { defineConfig } from '@playwright/test';
import config from './playwright.config.ts';

// Use the installed browser's default renderer for manual review on a desktop.
// Keep the same assertions, time limits and device profiles as the CI suite.
export default defineConfig({
  ...config,
  reporter: 'list',
  outputDir: 'test-results/visible',
  use: {...config.use, headless: false, launchOptions: {args: []}},
});
