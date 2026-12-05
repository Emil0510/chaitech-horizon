import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    testTimeout: 30_000,
    // socket.io-client's Node ESM build fails to load under Vitest's runner (require(esm) cycle);
    // inlining lets Vite transform it instead.
    server: { deps: { inline: ['socket.io-client', 'engine.io-client'] } },
  },
});
