import { defineConfig } from 'vitest/config'

// Tests du serveur (Vitest) : quatre processus au plus (machine partagée).
export default defineConfig({
  test: {
    include: ['server/**/*.test.ts'],
    environment: 'node',
    maxWorkers: 4,
  },
})
