// Bundle the demo into one self-contained index.html: no CDN, no import map, opens from any host.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const out = await build({
	entryPoints: ['src/demo.js'],
	bundle: true,
	format: 'iife',
	minify: true,
	target: ['es2020'],
	write: false,
	legalComments: 'none'
});
const js = out.outputFiles[0].text;
const html = readFileSync('demo.html', 'utf8').replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '');
const inlined = html.replace(
	/<script type="module" src="\.\/src\/demo\.js"><\/script>/,
	() => `<script>\n${js}</script>`
);
if (inlined === html) throw new Error('build: could not find the demo script tag to inline');
mkdirSync('dist', { recursive: true });
writeFileSync('index.html', inlined);
writeFileSync('dist/index.html', inlined);
writeFileSync('dist/demo.js', js);
console.log(`dist/index.html ${(inlined.length / 1024).toFixed(0)} KB`);