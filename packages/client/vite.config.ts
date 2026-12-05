import { defineConfig } from 'vite';

// host: true exposes the dev server on the LAN (see docs/architecture.md).
export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    host: true,
  },
});
