import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// A few tests on what's easy to break and costly when it does: edit ops, the export, disk safety. Node, except the
// canvas smoke test (*.test.tsx, jsdom): each canvas mounts without a render loop.
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': fileURLToPath(new URL('./', import.meta.url)) } },
  test: { environment: 'node', include: ['**/*.test.ts', '**/*.test.tsx'], exclude: ['node_modules', '.next', '.next-check'] },
});
