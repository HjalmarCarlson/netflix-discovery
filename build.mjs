// Bundles src/ into public/app.js and copies the stylesheet. Run on every Railway build.
import { build } from 'esbuild';
import { copyFileSync } from 'node:fs';

await build({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2019',
  define: { 'process.env.NODE_ENV': '"production"' },
  outfile: 'public/app.js',
  logLevel: 'info',
});
copyFileSync('src/styles.css', 'public/styles.css');
