import { defineConfig, devices } from '@playwright/test';

// so that a time written in a test means the same to the test and to the page
process.env.TZ = 'America/New_York';

// Two browsers that match up find each other by names on the local network, and a test machine does not always answer for them. Here
// they use the plain address instead. The app does nothing different.
const LOCAL = ['--disable-features=WebRtcHideLocalIpsWithMdns'];

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: [['list']],
  use: { actionTimeout: 6000, baseURL: process.env.SYNC_URL ?? 'http://localhost:4173', timezoneId: 'America/New_York', locale: 'en-US', launchOptions: { args: LOCAL } },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
  projects: [
    { name: 'phone', testIgnore: /(android|desk)\.spec\.ts/, use: { actionTimeout: 6000, viewport: { width: 375, height: 740 }, isMobile: true, hasTouch: true } },
    { name: 'android', testMatch: /(android|screens)\.spec\.ts/, use: { ...devices['Pixel 7'], actionTimeout: 6000 } },
    { name: 'phone sideways', testMatch: 'screens.spec.ts', use: { actionTimeout: 6000, viewport: { width: 812, height: 375 }, isMobile: true, hasTouch: true } },
    { name: 'small phone', testMatch: 'screens.spec.ts', use: { actionTimeout: 6000, viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true } },
    { name: 'desktop', testMatch: /(cancel|desk|screens|where|range|parts|weekstart|order|totals|volume)\.spec\.ts/, use: { actionTimeout: 6000, viewport: { width: 1360, height: 860 } } },
  ],
});
