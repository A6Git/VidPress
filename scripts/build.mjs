// Xfiler build: bundles the shared UI for desktop (app/) and Android (www/). AntonInnovaticA Labs
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const prod = process.argv.includes('--prod');
const rm = (p) => fs.rmSync(p, { recursive: true, force: true });
const cp = (a, b) => { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); };

async function ui(out) {
  rm(out); fs.mkdirSync(out, { recursive: true });
  await esbuild.build({ entryPoints: [path.join(root, 'src/ui/app.js')], bundle: true, format: 'iife', outfile: path.join(out, 'app.bundle.js'), target: ['chrome110'], minify: prod, sourcemap: !prod, loader: { '.md': 'text' }, legalComments: 'eof', define: { XF_VERSION: JSON.stringify(pkg.version) }, banner: { js: '/* Xfiler © AntonInnovaticA Labs, Tirunelveli, Tamil Nadu, India */' } });
  cp(path.join(root, 'src/ui/index.html'), path.join(out, 'index.html'));
  cp(path.join(root, 'src/ui/styles.css'), path.join(out, 'styles.css'));
  cp(path.join(root, 'build/icon.png'), path.join(out, 'icon.png'));
  cp(path.join(root, 'node_modules/@fontsource-variable/anek-latin/files/anek-latin-latin-standard-normal.woff2'), path.join(out, 'fonts/anek-latin-latin-standard-normal.woff2'));
}

// desktop app dir
const app = path.join(root, 'app');
rm(app);
await ui(path.join(app, 'ui'));
await esbuild.build({ entryPoints: [path.join(root, 'electron/main.js')], bundle: true, platform: 'node', format: 'esm', outfile: path.join(app, 'main.mjs'), external: ['electron'], target: 'node20', minify: prod, banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" } });
cp(path.join(root, 'electron/preload.cjs'), path.join(app, 'preload.cjs'));
cp(path.join(root, 'build/icon.png'), path.join(app, 'icon.png'));
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'xfiler', productName: 'Xfiler', version: pkg.version, description: 'Xfiler — file manager with encryption and a hidden vault', author: { name: 'AntonInnovaticA Labs', email: 'hello@antoninnovatica.dev' }, main: 'main.mjs', type: 'module', license: 'UNLICENSED' }, null, 2));

// android / web
await ui(path.join(root, 'www'));
console.log('built app/ and www/', prod ? '(prod)' : '');
