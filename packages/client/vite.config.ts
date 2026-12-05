import { defineConfig } from 'vite';

// host: true exposes the dev server on the LAN (see docs/architecture.md).
// fs.allow: the client imports track JSON from /tracks at the repo root.
export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    host: true,
    fs: { allow: ['../..'] },
  },
});
