import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev: Vite serves the React screen and forwards /api to FastAPI on :8000.
// Build: `npm run build` writes dist/, which FastAPI serves at the same address as the API.
export default defineConfig({
  plugins: [react()],
  build: { rollupOptions: { output: { manualChunks(id) {
    if (id.endsWith('/src/data/walking.json')) return 'seoul-walking';
  } } } },
  server: {
    port: 5173,
    proxy: { '/api': 'http://127.0.0.1:8000', '/healthz': 'http://127.0.0.1:8000' },
  },
});
