import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The public website. Reads ONLY the website project (published content), never the business project.
const MODES = ['website', 'emulator'];
export default defineConfig(({ mode }) => {
  if (!MODES.includes(mode)) throw new Error(`Refused: unknown or missing environment "${mode}". Use website or emulator.`);
  return { plugins: [react()], define: { __SITE_ENV__: JSON.stringify(mode) }, server: { port: 5174, strictPort: true }, preview: { port: 5174, strictPort: true }, build: { sourcemap: false } };
});
