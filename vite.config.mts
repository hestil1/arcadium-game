import path from 'node:path';
import { defineConfig } from 'vite';

const serverTarget = process.env.VITE_SERVER_URL || 'http://localhost:3000';

export default defineConfig({
  root: path.resolve(__dirname, 'client'),
  publicDir: path.resolve(__dirname, 'public'),
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      '/socket.io': {
        target: serverTarget,
        ws: true,
        changeOrigin: true,
      },
      '/health': {
        target: serverTarget,
        changeOrigin: true,
      },
    },
  },
});
