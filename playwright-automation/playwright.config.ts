import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '.env') });

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['html', { open: 'never' }],
    ['list'],
    // Read by scripts/sync-testplanit-status.mjs to set each case's status in the TestPlanIt run.
    ['json', { outputFile: 'test-results/results.json' }],
    // Creates a new TestPlanIt run (named by TESTPLANIT_RUN_NAME) when a token is set (CI) and no
    // run id is given. With TESTPLANIT_RUN_ID set (run started from TestPlanIt) the reporter stays
    // off: scripts/sync-testplanit-status.mjs records that run's results, and running both would
    // write every result twice (a JUnit result plus a normal one).
    ...(process.env.TESTPLANIT_API_TOKEN && !process.env.TESTPLANIT_RUN_ID
      ? ([
          [
            '@testplanit/playwright-reporter',
            {
              domain: process.env.TESTPLANIT_URL || 'https://testplanit.mtel.cloud',
              apiToken: process.env.TESTPLANIT_API_TOKEN,
              projectId: Number(process.env.TESTPLANIT_PROJECT_ID || 3),
              runName: process.env.TESTPLANIT_RUN_NAME || undefined,
            },
          ],
        ] as const)
      : []),
  ],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    // Every test ends with a screenshot: it is attached to the case result in TestPlanIt as evidence.
    screenshot: 'on',
    // Every case gets a video, passed or failed (ADR-0006); the sync script attaches the final attempt's.
    video: 'on',
  },
  projects: [
    { name: 'setup', testMatch: /.*\.setup\.ts/ },
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], storageState: '.auth/superadmin.json' },
      dependencies: ['setup'],
    },
    // { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    // { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
