import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// npm run build          -> normal multi-asset build in dist/
// npm run build:single   -> one self-contained dist-single/index.html, handy for
//                           emailing the dashboard or dropping it on a static host
//
// The single-file switch is driven by Vite's --mode flag rather than a shell
// environment variable, because `SINGLE=1 vite build` is POSIX syntax and does
// not work in Windows cmd.exe. The env var is still honoured as a fallback.
export default defineConfig(({ mode }) => {
  const single = mode === 'single' || Boolean(process.env.SINGLE);
  return {
    plugins: [react(), ...(single ? [viteSingleFile()] : [])],
    build: {
      outDir: single ? 'dist-single' : 'dist',
      chunkSizeWarningLimit: 1200,
    },
    // The live pages talk to the Python engine. In dev the two run on
    // different ports, so /api is proxied; in a static build served by the
    // engine itself, /api is already correct and this never applies.
    server: {
      proxy: {
        '/api': {
          target: process.env.VITE_ENGINE ?? 'http://127.0.0.1:8000',
          changeOrigin: true,
          // server-sent events must not be buffered by the proxy
          configure: (proxy) => {
            proxy.on('proxyRes', (proxyRes) => {
              if (proxyRes.headers['content-type']?.includes('text/event-stream')) {
                proxyRes.headers['cache-control'] = 'no-cache, no-transform';
              }
            });
          },
        },
      },
    },
  };
});
