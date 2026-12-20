#!/usr/bin/env node
/*
 * Keeps every page's shared parts identical. The site itself needs no build:
 * pages are plain HTML. Run this after editing a partial or adding an icon.
 *
 *   node tools/sync.mjs            sync all pages
 *   node tools/sync.mjs join.html  sync only the pages you name
 *   node tools/sync.mjs --check    report problems, change nothing
 *   node tools/sync.mjs --icons chart     search icon names
 *
 * Each page carries marker pairs; everything between a pair is replaced:
 *   <!-- @head -->    <!-- /@head -->      partials/head.html
 *   <!-- @sprite -->  <!-- /@sprite -->    only the icons this page uses (#i-name)
 *   <!-- @nav -->     <!-- /@nav -->       partials/nav.html (current page marked)
 *   <!-- @footer -->  <!-- /@footer -->    partials/footer.html
 *   <!-- @scripts --> <!-- /@scripts -->   partials/scripts.html
 *   <!-- @layout bare -->                   opt out of nav + footer (admin tools)
 *
 * Icons: any Lucide icon works — write <svg class="ico"><use href="#i-NAME"/></svg>
 * and run the sync. Brand/custom icons live in partials/icons-custom.json.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const check = args.includes('--check');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

const lucide = JSON.parse(read('tools/lucide-icon-nodes.json'));
const custom = fs.existsSync(path.join(root, 'partials/icons-custom.json')) ? JSON.parse(read('partials/icons-custom.json')) : {};

if (args[0] === '--icons') {
  const q = (args[1] || '').toLowerCase();
  console.log([...Object.keys(custom), ...Object.keys(lucide)].filter(k => k.includes(q)).join('  '));
  process.exit(0);
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const node = ([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`;
function symbol(name) {
  if (custom[name]) return `<symbol id="i-${name}" viewBox="${custom[name].viewBox || '0 0 24 24'}">${custom[name].body}</symbol>`;
  if (lucide[name]) return `<symbol id="i-${name}" viewBox="0 0 24 24">${lucide[name].map(node).join('')}</symbol>`;
  return null;
}

const partials = { head: read('partials/head.html'), nav: read('partials/nav.html'), footer: read('partials/footer.html'), scripts: read('partials/scripts.html') };
const indent = (s, pad) => s.trimEnd().split('\n').map(l => (l ? pad + l : l)).join('\n');

function navFor(file) {
  // mark the current page in the dropdowns and the mobile sheet
  let nav = partials.nav.replace(new RegExp(`href="${file.replace(/\./g, '\\.')}"`, 'g'), `href="${file}" aria-current="page"`);
  nav = nav.split('<div class="nav__group">').map((chunk, i) => (i && chunk.split('</div>\n      </div>')[0].includes('aria-current="page"') ? '<div class="nav__group is-current">' + chunk : (i ? '<div class="nav__group">' : '') + chunk)).join('');
  return nav;
}

const only = args.filter(a => a.endsWith('.html'));
const pages = fs.readdirSync(root).filter(f => f.endsWith('.html') && (!only.length || only.includes(f))).sort();
let problems = 0;
const warn = (f, m) => { problems++; console.warn(`  ! ${f}: ${m}`); };

for (const file of pages) {
  let html = read(file);
  const before = html;
  const fill = (name, content) => {
    const re = new RegExp(`([ \\t]*)<!-- @${name} -->[\\s\\S]*?<!-- /@${name} -->`);
    if (!re.test(html)) { warn(file, `missing <!-- @${name} --> markers`); return; }
    html = html.replace(re, (m, pad) => `${pad}<!-- @${name} -->\n${indent(content, pad)}\n${pad}<!-- /@${name} -->`);
  };
  fill('head', partials.head);
  // a page marked <!-- @layout bare --> (e.g. the admin dashboard) has no site nav or footer
  const bare = html.includes('<!-- @layout bare -->');
  if (!bare) {
    fill('nav', navFor(file));
    fill('footer', partials.footer);
  }
  fill('scripts', partials.scripts);

  // sprite: every #i-name referenced anywhere in the page (markup or inline script)
  const names = [...new Set([...html.replace(/<!-- @sprite -->[\s\S]*?<!-- \/@sprite -->/, '').matchAll(/#i-([a-z0-9-]+)/g)].map(m => m[1]))].sort();
  // page scripts may reference icons too: assets/js/pages/<page>.js
  const js = path.join(root, 'assets/js/pages', file.replace('.html', '.js'));
  if (fs.existsSync(js)) for (const m of fs.readFileSync(js, 'utf8').matchAll(/#i-([a-z0-9-]+)/g)) if (!names.includes(m[1])) names.push(m[1]);
  const symbols = [];
  for (const n of names.sort()) { const s = symbol(n); if (s) symbols.push(s); else warn(file, `unknown icon "${n}" (try: node tools/sync.mjs --icons ${n.split('-')[0]})`); }
  fill('sprite', `<svg class="sprite" aria-hidden="true" focusable="false">\n${symbols.map(s => '  ' + s).join('\n')}\n</svg>`);

  // light lint: things the design system forbids
  const body = html.replace(/<!-- @(\w+) -->[\s\S]*?<!-- \/@\1 -->/g, '');
  if (/fonts\.googleapis|fonts\.gstatic/.test(body)) warn(file, 'third-party font request');
  if (/\p{Extended_Pictographic}/u.test(body.replace(/<script[\s\S]*?<\/script>/g, '').replace(/[©®™✓→↗↓↑←▲▼●•★]/g, ''))) warn(file, 'emoji found — use an icon from the sprite instead');
  if (!/<main[^>]*id="main"/.test(html)) warn(file, 'missing <main id="main">');
  if (!/<html lang="id"/.test(html)) warn(file, 'missing <html lang="id">');
  for (const m of body.matchAll(/(?:href|src)="((?!https?:|mailto:|tel:|#|data:|javascript:)[^"#?]+)/g)) {
    if (!fs.existsSync(path.join(root, m[1]))) warn(file, `broken local link: ${m[1]}`);
  }

  if (html !== before && !check) fs.writeFileSync(path.join(root, file), html);
  console.log(`${html !== before ? (check ? 'stale ' : 'synced') : 'ok    '} ${file}  (${names.length} icons)`);
}
console.log(problems ? `\n${problems} problem(s)` : '\nall good');
process.exit(check && problems ? 1 : 0);
