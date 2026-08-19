import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build`        -> normal multi-asset build in dist/
// `SINGLE=1 npm run build` -> one self-contained dist/index.html, handy for
//                             emailing the dashboard or dropping it on a static host
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(process.env.SINGLE ? [viteSingleFile()] : [])],
  build: {
    outDir: process.env.SINGLE ? 'dist-single' : 'dist',
    chunkSizeWarningLimit: 1200,
  },
}));
