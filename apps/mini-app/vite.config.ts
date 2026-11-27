import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(() => {
  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@flagora/core': path.resolve(__dirname, '../../packages/core/src/index.ts'),
      },
    },
    server: {
      port: 5173,
    },
  };
});
