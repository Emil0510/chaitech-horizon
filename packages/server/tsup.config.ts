import { defineConfig } from 'tsup';

// Bundles the server into dist/index.js. @chaitech/shared is TS source, so it is bundled in;
// real npm deps (socket.io) stay external.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node20',
  noExternal: ['@chaitech/shared'],
  clean: true,
});
