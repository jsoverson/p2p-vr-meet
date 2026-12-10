import { createLogger, defineConfig, type Logger } from 'vite';

const webPort = Number(process.env.WEB_PORT ?? 5173);
const worker = `http://127.0.0.1:${process.env.WORKER_PORT ?? 8787}`;

/** Socket errors the WebSocket proxy reports when a client disconnects mid-write. */
const TEARDOWN_CODES: ReadonlySet<string> = new Set(['EPIPE', 'ECONNRESET']);

const isTeardownError = (err: unknown): boolean =>
  typeof err === 'object' &&
  err !== null &&
  'code' in err &&
  typeof err.code === 'string' &&
  TEARDOWN_CODES.has(err.code);

/** Default logger minus proxy teardown noise (closing a tab or E2E context triggers it). */
const quietProxyLogger = (base: Logger): Logger => ({
  ...base,
  error: (msg, options) => {
    if (!isTeardownError(options?.error)) base.error(msg, options);
  },
});

export default defineConfig({
  customLogger: quietProxyLogger(createLogger()),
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
