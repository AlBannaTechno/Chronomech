import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so a build can be hosted under any folder.
  base: './',
  plugins: [react()],
  build: { target: 'es2023', chunkSizeWarningLimit: 1500 },
});
