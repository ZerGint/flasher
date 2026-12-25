// The text pages: every picture they show is in the repository, in every language alike.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { initialLanguage } from '../assets/i18n.js';

const root = new URL('../', import.meta.url);

test('every screen of a features page exists, as a small copy and in full size, in every language', async () => {
  for (const name of (await readdir(root)).filter((file) => file.endsWith('.html'))) {
    const html = await readFile(new URL(name, root), 'utf8');
    const links = [...html.matchAll(/<a href="(assets\/screens\/[^"]+)"><img src="(assets\/screens\/[^"]+)"/g)];
    for (const [, full, small] of links) {
      await access(new URL(full, root));
      await access(new URL(small, root));
    }
    if (!links.length) continue;
    const mains = [...html.matchAll(/<main data-in="(\w+)"[^>]*>([\s\S]*?)<\/main>/g)];
    const buttons = [...html.matchAll(/data-lang="(\w+)"/g)].map((match) => match[1]);
    assert.deepEqual(mains.map((match) => match[1]), buttons, `${name}: a button for every language and a text for every button`);
    const screens = (text) => (text.match(/assets\/screens\/[^"]+\.png/g) ?? []).join();
    for (const [, lang, text] of mains) {
      assert.equal(screens(text), screens(mains[0][2]), `${name}: ${lang} shows other screens than ${mains[0][1]}`);
    }
  }
});

test('a page opens in the chosen language when it has it, else in English', () => {
  const chosen = (lang) => { globalThis.localStorage = { getItem: () => lang }; };
  try {
    chosen('pl');
    assert.equal(initialLanguage(['ru', 'en', 'pl', 'de', 'uk']), 'pl');
    assert.equal(initialLanguage(), 'en');          // a page with Russian and English only
    chosen('ru');
    assert.equal(initialLanguage(), 'ru');
    chosen('xx');
    assert.equal(initialLanguage(['ru', 'en', 'pl']), 'en');
  } finally {
    delete globalThis.localStorage;
  }
});
