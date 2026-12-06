#!/usr/bin/env node
// Builds dist/: index.html (all app code, styles and themes inlined) plus vendor/three.
// Runs the office in demo mode with no server. Handy for GitHub Pages or a quick preview.
//   node scripts/build-standalone.mjs [--cdn]   (--cdn loads three.js from jsDelivr: one file only)

import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const WEB = join(ROOT, 'web');
const entry = join(WEB, 'js', 'main.js');
const THREE_VERSION = '0.187.0';
const useCdn = process.argv.includes('--cdn');

const order = [];
const seen = new Set();
async function visit(file) {
  if (seen.has(file)) return;
  seen.add(file);
  const src = await readFile(file, 'utf8');
  for (const m of src.matchAll(/^import\s+[^'"]*from\s+['"](\.[^'"]+)['"];?/gm)) {
    await visit(resolve(dirname(file), m[1]));
  }
  order.push({ file, src });
}
await visit(entry);

const declared = new Map();
const bare = new Set();
const chunks = order.map(({ file, src }) => {
  for (const m of src.matchAll(/^import\s+[^;]*?from\s+['"]([^.'"][^'"]*)['"];?\s*$/gm)) bare.add(m[0].trim());
  const body = src
    .replace(/^import\s+[^;]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^export\s+(?=(async\s+)?(function|const|let|class)\b)/gm, '');
  for (const m of body.matchAll(/^(?:async\s+)?(?:function\*?|const|let|class)\s+([A-Za-z_$][\w$]*)/gm)) {
    const prev = declared.get(m[1]);
    if (prev) throw new Error(`"${m[1]}" is declared in both ${prev} and ${relative(ROOT, file)}`);
    declared.set(m[1], relative(ROOT, file));
  }
  return `// ---- ${relative(ROOT, file).replace(/\\/g, '/')}\n${body}`;
});

const themes = {};
for (const id of await readdir(join(ROOT, 'themes'))) {
  try { themes[id] = JSON.parse(await readFile(join(ROOT, 'themes', id, 'theme.json'), 'utf8')); } catch { /* skip */ }
}

// Fonts are inlined too, so the single file needs nothing but itself (and three.js).
const css = await inlineFonts(await readFile(join(WEB, 'style.css'), 'utf8'));
async function inlineFonts(text) {
  const out = [];
  let last = 0;
  for (const m of text.matchAll(/url\("(vendor\/fonts\/[^"]+\.woff2)"\)/g)) {
    const data = (await readFile(join(WEB, m[1]))).toString('base64');
    out.push(text.slice(last, m.index), `url("data:font/woff2;base64,${data}")`);
    last = m.index + m[0].length;
  }
  return out.join('') + text.slice(last);
}
let html = await readFile(join(WEB, 'index.html'), 'utf8');
const markSvg = (await readFile(join(WEB, 'assets', 'kantor-mark.svg'))).toString('base64');
html = html
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>\n${css}</style>`)
  .replaceAll('assets/kantor-mark.svg', () => `data:image/svg+xml;base64,${markSvg}`)
  .replace(/<script type="importmap">[\s\S]*?<\/script>/, (tag) => (useCdn
    ? `<script type="importmap">{ "imports": { "three": "https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/build/three.module.js" } }</script>`
    : tag))
  .replace('<script type="module" src="js/main.js"></script>', () =>
    `<script>window.__KANTOR__ = ${JSON.stringify({ themes })};</script>\n<script type="module">\n${[...bare].join('\n')}\n{\n${chunks.join('\n')}\n}\n</script>`);

await mkdir(join(ROOT, 'dist', 'vendor'), { recursive: true });
const out = join(ROOT, 'dist', useCdn ? 'kantor-demo.html' : 'index.html');
await writeFile(out, html);
if (!useCdn) await copyFile(join(WEB, 'vendor', 'three.module.min.js'), join(ROOT, 'dist', 'vendor', 'three.module.min.js'));
console.log(`${relative(ROOT, out)}  (${(html.length / 1024).toFixed(0)} KB, ${order.length} modules)`);
