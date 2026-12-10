import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      'packages/*',
      'apps/*',
      {
        test: {
          name: 'sound',
          include: ['art/sound/test/**/*.test.mjs'],
          testTimeout: 60_000,
        },
      },
    ],
  },
});
