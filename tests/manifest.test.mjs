// Every update manifest must pass the checks a device makes, and point at a file that is really there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const raw = 'https://raw.githubusercontent.com/ZerGint/flasher/main/';
const boards = {
  'waveshare_p4_4.3': { board: 'waveshare-p4-4.3', chip: 'esp32p4', slot: 0x700000 },
  guition_jc4880p443c: { board: 'guition-jc4880p443c', chip: 'esp32p4', slot: 0x800000 },
  ES3C40P: { board: 'es3c40p', chip: 'esp32s3' },
  ES3C28P: { board: 'es3c28p', chip: 'esp32s3' },
};

for (const [folder, expected] of Object.entries(boards)) {
  test(`update/${folder}/stable.json`, async () => {
    const bytes = await readFile(new URL(`update/${folder}/stable.json`, root));
    assert.ok(bytes.length <= 8 * 1024, 'a device reads at most 8 KiB');
    const manifest = JSON.parse(bytes.toString('utf8'));
    assert.equal(manifest.schema, 2);
    assert.equal(manifest.channel, 'stable');
    assert.equal(manifest.board, expected.board);
    assert.equal(manifest.chip, expected.chip);
    for (const [language, entry] of Object.entries(manifest.variants)) {
      assert.match(language, /^[A-Z]{2,3}$/);
      assert.equal(entry.language, language);
      assert.equal(entry.board, expected.board);
      assert.equal(entry.chip, expected.chip);
      assert.match(entry.version, /^\d+\.\d+\.\d+$/);
      assert.ok(entry.release_id);
      const path = `update/${folder}/${entry.version}/${language}/firmware.bin`;
      assert.equal(entry.url, raw + path);
      const image = await readFile(new URL(path, root));
      assert.equal(entry.size, image.length);
      if (expected.slot) assert.ok(image.length <= expected.slot, 'does not fit the application slot');
      assert.equal(entry.sha256, createHash('sha256').update(image).digest('hex'));
      if (!folder.startsWith('ES3C')) continue;
      // The history of changes: the newest version first, the offered one on top.
      const history = await readFile(new URL(`update/${folder}/changes-${language}.txt`, root));
      assert.ok(history.length <= 8 * 1024, 'a device reads at most 8 KiB: drop the oldest versions');
      const lines = history.toString('utf8').split(/\r?\n/);
      assert.equal(lines[0], entry.version);
      const order = lines.filter((line) => /^\d+\.\d+\.\d+$/.test(line));
      const number = (version) => version.split('.').reduce((sum, part) => sum * 1000 + Number(part), 0);
      for (let i = 1; i < order.length; i++) assert.ok(number(order[i - 1]) > number(order[i]), order[i]);
    }
  });
}

test('the page offers every firmware language a release is published in, and no other', async () => {
  const catalog = JSON.parse(await readFile(new URL('catalog.json', root), 'utf8'));
  for (const board of catalog.boards) {
    if (!board.release) continue;
    const published = board.release.variants.map((variant) => variant.language);
    assert.deepEqual([...board.languages].sort(), [...published].sort(), `${board.id}: the languages of the card and of the release`);
  }
});
