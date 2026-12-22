import { defineConfig } from 'vite';

// Dev: `wrangler dev` serves the API on :8787, Vite proxies /api (incl. websockets) to it.
export default defineConfig({
  build: { target: 'es2022' },
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
});
