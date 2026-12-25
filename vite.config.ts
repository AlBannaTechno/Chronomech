import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { home, homeOf } from './vite.home.ts';

export default defineConfig(({ mode }) => {
  const address = homeOf(loadEnv(mode, process.cwd(), 'VITE_').VITE_HOME);
  return {
    // Relative asset paths, so a build can be hosted under any folder.
    base: './',
    plugins: [react(), home(address)],
    define: { 'import.meta.env.VITE_HOME': JSON.stringify(address) },
    build: { target: 'es2023', chunkSizeWarningLimit: 1500 },
    // Some tests go through every example, and more are added.
    test: { testTimeout: 30_000 },
  };
});
