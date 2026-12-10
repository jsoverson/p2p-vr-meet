import { defineConfig } from 'vite';

const webPort = Number(process.env.WEB_PORT ?? 5173);
const worker = `http://127.0.0.1:${process.env.WORKER_PORT ?? 8787}`;

export default defineConfig({
  server: {
    port: webPort,
    // E2E sets WEB_PORT and needs the exact port; plain dev may fall through to the next free one.
    strictPort: process.env.WEB_PORT !== undefined,
    proxy: {
      '/api': worker,
      '/ws': { target: worker, ws: true },
    },
  },
});
