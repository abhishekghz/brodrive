import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

// The fare engine is shared with Cloud Functions so the pricing editor previews exactly what riders will pay.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@fare': fileURLToPath(new URL('../backend/functions/src/fare.ts', import.meta.url)) } },
  server: { fs: { allow: ['..'] } },
  build: { sourcemap: false, chunkSizeWarningLimit: 1500 },
});
