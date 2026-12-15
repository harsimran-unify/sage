import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

const candidates = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
  'C:/Users/Harsimran.singh/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe',
].filter((x): x is string => !!x);
const executablePath = candidates.find((p) => existsSync(p));

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1440, height: 900 },
    launchOptions: executablePath ? { executablePath } : {},
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port 4173',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
