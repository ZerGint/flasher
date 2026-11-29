// node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDevice, checkSameLayout, downloadParts, sha256Hex, writeParts } from '../assets/flash.js';

const table = Uint8Array.of(1, 2, 3, 4);
const app = Uint8Array.of(9, 9, 9);
const files = { 'pt.bin': table, 'app.bin': app, 'nvs.bin': Uint8Array.of(0, 0) };
const part = async (name, url, address, extra = {}) =>
  ({ name, url, address, size: files[url].length, sha256: await sha256Hex(files[url]), ...extra });
const release = {
  flashSize: '32MB',
  parts: [
    await part('partition-table', 'pt.bin', 0x8000),
    await part('nvs', 'nvs.bin', 0x3b000, { fullOnly: true }),
    await part('app-a', 'app.bin', 0x200000),
    await part('app-b', 'app.bin', 0x900000),
  ],
};
const board = { chip: 'ESP32-P4', minRevision: 301 };

function fetcher(log = []) {
  return async (url) => {
    log.push(url);
    return files[url] ? { ok: true, arrayBuffer: async () => files[url].slice().buffer } : { ok: false, status: 404 };
  };
}

function loader({ chip = 'ESP32-P4', revision = 301, size = '32MB', flash = table } = {}) {
  const writes = [];
  return {
    writes,
    chip: { CHIP_NAME: chip, getChipRevision: async () => revision },
    detectFlashSize: async () => size,
    readFlash: async (address, length) => flash.slice(0, length),
    writeFlash: async (options) => {
      writes.push(options);
      options.fileArray.forEach((f, i) => options.reportProgress(i, f.data.length, f.data.length));
    },
  };
}

test('an update leaves out the parts that would reset the settings', async () => {
  const parts = await downloadParts(release, 'update', fetcher());
  assert.deepEqual(parts.map((p) => p.name), ['partition-table', 'app-a', 'app-b']);
});

test('a clean install takes everything and downloads a shared file once', async () => {
  const log = [];
  const parts = await downloadParts(release, 'full', fetcher(log));
  assert.equal(parts.length, 4);
  assert.deepEqual(log, ['pt.bin', 'nvs.bin', 'app.bin']);
});

test('a damaged or missing file stops everything', async () => {
  const damaged = { ...release, parts: [{ ...release.parts[2], sha256: '0'.repeat(64) }] };
  await assert.rejects(downloadParts(damaged, 'full', fetcher()), { code: 'checksum' });
  const missing = { ...release, parts: [{ ...release.parts[2], url: 'no.bin' }] };
  await assert.rejects(downloadParts(missing, 'full', fetcher()), { code: 'download' });
});

test('parts can be regions of one full image, downloaded once', async () => {
  const image = Uint8Array.of(1, 2, 255, 255, 7, 8, 9);
  const region = async (name, offset, size) =>
    ({ name, address: offset, url: 'full.bin', offset, size, sha256: await sha256Hex(image.subarray(offset, offset + size)) });
  const full = { parts: [await region('head', 0, 2), await region('tail', 4, 3)] };
  const log = [];
  const fetchImage = async (url) => { log.push(url); return { ok: true, arrayBuffer: async () => image.slice().buffer }; };
  const parts = await downloadParts(full, 'full', fetchImage);
  assert.deepEqual(parts.map((p) => Array.from(p.data)), [[1, 2], [7, 8, 9]]);
  assert.deepEqual(log, ['full.bin']);
  const truncated = async () => ({ ok: true, arrayBuffer: async () => image.slice(0, 6).buffer });
  await assert.rejects(downloadParts(full, 'full', truncated), { code: 'checksum', detail: 'tail' });
});

test('the wrong board is refused', async () => {
  await checkDevice(loader(), board, release);
  await checkDevice(loader({ revision: 302 }), board, release);
  await assert.rejects(checkDevice(loader({ chip: 'ESP32-S3' }), board, release), { code: 'chip' });
  await assert.rejects(checkDevice(loader({ revision: 103 }), board, release), { code: 'revision', detail: 'v1.3' });
  await assert.rejects(checkDevice(loader({ size: '16MB' }), board, release), { code: 'flashSize' });
  await assert.rejects(checkDevice(loader({ size: null }), board, release), { code: 'flashSize' });
});

test('an update needs the same partition table on the board', async () => {
  const parts = await downloadParts(release, 'update', fetcher());
  await checkSameLayout(loader(), parts);
  await assert.rejects(checkSameLayout(loader({ flash: Uint8Array.of(1, 2, 3, 5) }), parts), { code: 'layout' });
  await assert.rejects(checkSameLayout(loader({ flash: Uint8Array.of(255, 255, 255, 255) }), parts), { code: 'layout' });
});

test('only a clean install erases the flash, and progress ends at 100 %', async () => {
  for (const mode of ['update', 'full']) {
    const device = loader();
    const parts = await downloadParts(release, mode, fetcher());
    const progress = [];
    await writeParts(device, parts, mode, () => 'md5', (done) => progress.push(done));
    assert.equal(device.writes[0].eraseAll, mode === 'full');
    assert.equal(device.CHIP_ERASE_TIMEOUT, mode === 'full' ? 600000 : undefined);
    assert.equal(typeof device.writes[0].calculateMD5Hash, 'function');
    assert.equal(progress.at(-1), 1);
  }
});
