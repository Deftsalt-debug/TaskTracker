import { defineConfig } from '@playwright/test';

const port = 4179;
const baseURL = 'http://127.0.0.1:' + port;

export default defineConfig({
  testDir: './tests',
  workers: 1,
  use: {
    baseURL,
    viewport: { width: 1440, height: 950 },
    launchOptions: { executablePath: process.env.BROWSER_EXECUTABLE_PATH },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node backend/src/server.js',
    env: {
      HOST: '127.0.0.1',
      PORT: String(port),
      DATABASE_PATH: ':memory:',
      NODE_ENV: 'test',
      SESSION_SECRET: '',
    },
    url: baseURL + '/health',
    reuseExistingServer: false,
    timeout: 20_000,
  },
});
