import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: { bin: 'src/bin.ts' },
  format: ['esm'],
  platform: 'node',
  target: 'es2022',
  banner: '#!/usr/bin/env node',
  dts: false,
  clean: true,
  exports: false,
  fixedExtension: false,
  deps: { neverBundle: ['@fianto/sdk'] },
});
