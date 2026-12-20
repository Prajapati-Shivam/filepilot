import { build } from 'esbuild';
await build({ entryPoints: { main: 'src/main/index.ts', preload: 'src/preload/index.ts' }, bundle: true,
  external: ['electron'], platform: 'node', format: 'cjs', outExtension: { '.js': '.cjs' }, outdir: 'dist' });
