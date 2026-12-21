import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    env: { DB_PATH: ':memory:', DISABLE_WEATHER: '1' },
    execArgv: ['--disable-warning=ExperimentalWarning'],
  },
});
