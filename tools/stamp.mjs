// Puts a mark of its contents after the address of every style and script: style.css?v=1a2b3c4d. The browser keeps
// files for ten minutes, and after a release it would show a new page with the old style. Run after a change in
// assets/*.js or assets/style.css:  node tools/stamp.mjs   (a test fails when it was forgotten)
import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);

// The files whose marks are out of date, as { name: text with the right marks }.
export async function stale() {
  const scripts = (await readdir(new URL('assets/', root))).filter((name) => /\.(js|css)$/.test(name));
  const pages = (await readdir(root)).filter((name) => name.endsWith('.html'));
  const before = {};
  for (const name of [...scripts.map((file) => `assets/${file}`), ...pages]) before[name] = await readFile(new URL(name, root), 'utf8');

  const after = {};
  const mark = (name) => createHash('sha256').update(stamped(name).replaceAll('\r\n', '\n')).digest('hex').slice(0, 8);
  // a script is marked with its own imports already marked: a change deep down changes every mark above it
  function stamped(name) {
    after[name] ??= name.endsWith('.html')
      ? before[name].replace(/((?:src|href)=")(assets\/[\w-]+\.(?:js|css))(?:\?v=\w+)?(")/g, (all, a, file, b) => `${a}${file}?v=${mark(file)}${b}`)
      : before[name].replace(/(from '\.\/)([\w-]+\.js)(?:\?v=\w+)?(')/g, (all, a, file, b) => `${a}${file}?v=${mark(`assets/${file}`)}${b}`);
    return after[name];
  }
  return Object.fromEntries(Object.keys(before).filter((name) => stamped(name) !== before[name]).map((name) => [name, after[name]]));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = await stale();
  for (const [name, text] of Object.entries(files)) await writeFile(new URL(name, root), text);
  console.log(Object.keys(files).join('\n') || 'nothing to change');
}
