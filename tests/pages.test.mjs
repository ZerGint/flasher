// The text pages: every picture they show is in the repository, in both languages alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';

const root = new URL('../', import.meta.url);

test('every screen of a features page exists, as a small copy and in full size, in both languages', async () => {
  for (const name of (await readdir(root)).filter((file) => file.endsWith('.html'))) {
    const html = await readFile(new URL(name, root), 'utf8');
    const links = [...html.matchAll(/<a href="(assets\/screens\/[^"]+)"><img src="(assets\/screens\/[^"]+)"/g)];
    for (const [, full, small] of links) {
      await access(new URL(full, root));
      await access(new URL(small, root));
    }
    const parts = html.split('<main data-in="en"');
    if (links.length) {
      assert.equal(parts.length, 2, name);
      const count = (text) => (text.match(/assets\/screens\/[^"]+\.png/g) ?? []).sort().join();
      assert.equal(count(parts[0]), count(parts[1]), `${name}: the two languages show different screens`);
    }
  }
});
