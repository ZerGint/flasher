// The pages: every language a page offers is complete, its pictures exist and its links lead somewhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, access } from 'node:fs/promises';
import { TEXT, initialLanguage, offeredFirmware } from '../assets/i18n.js';
import { stale } from '../tools/stamp.mjs';

const root = new URL('../', import.meta.url);
const pages = {};
for (const name of (await readdir(root)).filter((file) => file.endsWith('.html'))) {
  pages[name] = await readFile(new URL(name, root), 'utf8');
}
const buttons = (html) => [...html.matchAll(/data-lang="(\w+)"/g)].map((match) => match[1]);

test('every screen of a features page exists, as a small copy and in full size, in every language', async () => {
  for (const [name, html] of Object.entries(pages)) {
    const links = [...html.matchAll(/<a href="(assets\/screens\/[^"]+)"><img src="(assets\/screens\/[^"]+)"/g)];
    for (const [, full, small] of links) {
      await access(new URL(full, root));
      await access(new URL(small, root));
    }
    if (!links.length) continue;
    const mains = [...html.matchAll(/<main data-in="(\w+)"[^>]*>([\s\S]*?)<\/main>/g)];
    assert.deepEqual(mains.map((match) => match[1]), buttons(html), `${name}: a text for every button`);
    const screens = (text) => (text.match(/assets\/screens\/[^"]+\.png/g) ?? []).join();
    for (const [, lang, text] of mains) {
      assert.equal(screens(text), screens(mains[0][2]), `${name}: ${lang} shows other screens than ${mains[0][1]}`);
    }
  }
});

test('a page has every text in each language of its buttons', () => {
  for (const [name, html] of Object.entries(pages)) {
    const count = {};
    for (const [, lang] of html.matchAll(/\bdata-in="(\w+)"/g)) count[lang] = (count[lang] ?? 0) + 1;
    if (!Object.keys(count).length) continue;          // the flasher page takes its texts from the table
    assert.deepEqual(Object.keys(count).sort(), buttons(html).sort(), `${name}: languages of the texts and of the buttons`);
    for (const lang of Object.keys(count)) assert.equal(count[lang], count.ru, `${name}: ${lang} has ${count[lang]} texts, ru has ${count.ru}`);
  }
});

test('the flasher page has a text table for each of its buttons, with the same keys', () => {
  assert.deepEqual(buttons(pages['index.html']), Object.keys(TEXT));
  const keys = (table) => Object.keys(table).join();
  for (const [lang, table] of Object.entries(TEXT)) {
    assert.equal(keys(table), keys(TEXT.en), `${lang}: other keys than English`);
    for (const [key, value] of Object.entries(table)) {
      assert.equal(typeof value, typeof TEXT.en[key], `${lang}.${key}`);
      if (value && typeof value === 'object') assert.equal(keys(value), keys(TEXT.en[key]), `${lang}.${key}`);
    }
  }
});

test('a link to a section leads to a section that exists', () => {
  const ids = {};
  for (const [name, html] of Object.entries(pages)) {
    ids[name] = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids[name]).size, ids[name].length, `${name}: an id is used twice`);
  }
  for (const [name, html] of Object.entries(pages)) {
    for (const [, target, section] of html.matchAll(/href="([^"#:]*)#([^"]+)"/g)) {
      const page = target === '' ? name : target === './' ? 'index.html' : target;
      if (!(page in ids)) continue;                    // a page outside this folder
      assert.ok(ids[page].includes(section), `${name}: ${target}#${section}`);
    }
  }
});

test('a page opens in the chosen language when it has it, else in English', () => {
  const chosen = (lang) => { globalThis.localStorage = { getItem: () => lang }; };
  try {
    chosen('pl');
    assert.equal(initialLanguage(['ru', 'en', 'pl', 'de', 'uk']), 'pl');
    assert.equal(initialLanguage(['ru', 'en']), 'en');
    chosen('ru');
    assert.equal(initialLanguage(['ru', 'en']), 'ru');
    chosen('de');                                      // off for now
    assert.equal(initialLanguage(['ru', 'en', 'de']), 'en');
    chosen('xx');
    assert.equal(initialLanguage(['ru', 'en', 'pl']), 'en');
  } finally {
    delete globalThis.localStorage;
  }
});

test('German firmware is not offered for now', () => {
  assert.deepEqual(offeredFirmware(['RU', 'EN', 'PL', 'UK', 'DE']), ['RU', 'EN', 'PL', 'UK']);
  assert.deepEqual(offeredFirmware(undefined), []);
});

test('the language set before the first drawing is the one the modules choose', async () => {
  const code = await readFile(new URL('assets/lang.js', root), 'utf8');
  for (const html of Object.values(pages)) assert.ok(html.indexOf('assets/lang.js') > 0 && html.indexOf('assets/lang.js') < html.indexOf('<body'));
  const real = { storage: globalThis.localStorage, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator') };
  try {
    for (const stored of [null, 'ru', 'pl', 'de', 'xx']) for (const language of ['de-DE', 'uk', 'fr-FR', '']) {
      const storage = { getItem: () => stored };
      Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
      Object.defineProperty(globalThis, 'navigator', { value: { language }, configurable: true });
      const document = { documentElement: {}, addEventListener() {} };
      new Function('document', 'localStorage', 'navigator', 'MutationObserver', code)(document, storage, { language }, class { observe() {} });
      assert.equal(document.documentElement.lang, initialLanguage(), `stored ${stored}, browser ${language}`);
    }
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: real.storage, configurable: true });
    if (real.navigator) Object.defineProperty(globalThis, 'navigator', real.navigator);
  }
});

test('the addresses of styles and scripts carry the marks of their contents', async () => {
  assert.deepEqual(Object.keys(await stale()), [], 'run: node tools/stamp.mjs');
});

test('every photograph of a board has its small copy for the card, and a brand begins the name', async () => {
  const catalog = JSON.parse(await readFile(new URL('catalog.json', root), 'utf8'));
  for (const b of catalog.boards) {
    for (const src of b.photos ?? []) {
      await access(new URL(src, root));
      await access(new URL(src.replace(/\.jpg$/, '-thumb.webp'), root));
    }
    if (b.brand) assert.ok(b.name.startsWith(`${b.brand} `), b.name);
  }
});
