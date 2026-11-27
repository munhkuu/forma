import { defineConfig } from 'vitest/config'

// The undress tests (tests/): Node, with the real GLBs from public/avatar.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    environment: 'node',
    testTimeout: 120_000,
  },
})
