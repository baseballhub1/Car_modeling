import { mkdir, copyFile } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist/models', { recursive: true });
await copyFile('src/showroom.css', 'dist/showroom.css');
await copyFile('public/models/g80_base.glb', 'dist/models/g80_base.glb');
await build({ entryPoints: ['src/showroom.js'], bundle: true, format: 'iife', outfile: 'dist/showroom.js', minify: true });
