import { defineConfig } from '@playwright/test';
import baseConfig from './playwright.config.ts';

// The full gameplay suite runs with the installed browser's renderer and opens
// a visible desktop window. It is for functional review and GPU observations,
// not for headless software-rendering CI.
export default defineConfig({
  ...baseConfig,
  reporter: 'list',
  outputDir: 'test-results/visible',
  projects: baseConfig.projects?.filter((project) => project.name === 'desktop-chromium'),
  use: { ...baseConfig.use, headless: false, launchOptions: { args: [] } },
});
