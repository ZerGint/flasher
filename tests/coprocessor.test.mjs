// The Bluetooth module of the P4 (ESP32 DevKit): every part the page writes is really in its full image.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const digest = (kind, bytes) => createHash(kind).update(bytes).digest('hex');

test('catalog: the coprocessor of the P4 points at a complete ESP32 image', async () => {
  const catalog = JSON.parse(await readFile(new URL('catalog.json', root), 'utf8'));
  const withModule = catalog.boards.filter((b) => b.coprocessor);
  assert.deepEqual(withModule.map((b) => b.id), ['waveshare-p4-4.3']);
  const module = withModule[0].coprocessor;
  assert.equal(module.chip, 'ESP32');
  assert.equal(module.flashSize, '4MB');
  assert.match(module.version, /^\d+\.\d+\.\d+$/);
  await readFile(new URL(module.licenses, root));

  assert.deepEqual(module.parts.map((p) => [p.name, p.address]),
    [['bootloader', 0x1000], ['partition-table', 0x8000], ['bt-module', 0x10000]]);
  let end = 0;
  for (const part of module.parts) {
    assert.ok(part.address >= end, `${part.name} overlaps the part before it`);
    end = part.address + part.size;
    const image = await readFile(new URL(part.url, root));
    const bytes = image.subarray(part.offset, part.offset + part.size);
    assert.equal(bytes.length, part.size);
    assert.equal(digest('sha256', bytes), part.sha256, part.name);
    assert.equal(digest('md5', bytes), part.md5, part.name);
  }
  const app = module.parts.at(-1);
  const head = (await readFile(new URL(app.url, root))).subarray(app.offset, app.offset + 0x70);
  assert.equal(head[0], 0xe9);
  assert.equal(head.readUInt16LE(12), 0, 'chip id of the ESP32');
  assert.equal(head.subarray(0x50, 0x70).toString('latin1').split('\0')[0], 'bt_audio_esp32');
});
