// node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha256Hex } from '../assets/flash.js';
import {
  appSlots, appVersion, blankParts, bootEntry, bootSlot, downloadSelected, inspectBoard, parsePartitions, switchBoot, warnings,
} from '../assets/board.js';

const hex = (digits) => Uint8Array.from(Buffer.from(digits, 'hex'));
// the two otadata entries of a real board of this layout; it was starting the first of its seven slots
const REAL = [
  hex('3a020000ffffffffffffffffffffffffffffffffffffffff020000005433ed63'),
  hex('3f020000ffffffffffffffffffffffffffffffffffffffffffffffff66c33354'),
];
function otadata(first = REAL[0], second = REAL[1]) {
  const bytes = new Uint8Array(0x2000).fill(0xff);
  bytes.set(first, 0);
  bytes.set(second, 0x1000);
  return bytes;
}

const SLOTS = [['xiaozhi_a', 0x200000], ['xiaozhi_b', 0x900000], ['game_os', 0x1600000], ['snes', 0x1800000],
  ['md', 0x1a00000], ['gba', 0x1c00000], ['gbc', 0x1e00000]];
function partitionTable(rows = [['nvs', 1, 2, 0x3b000], ['otadata', 1, 0, 0x10d000],
  ...SLOTS.map(([label, address], i) => [label, 0, 0x10 + i, address])]) {
  const bytes = new Uint8Array(0xc00).fill(0xff);
  rows.forEach(([label, type, subtype, address], i) => {
    const row = new Uint8Array(32);
    row.set([0xaa, 0x50, type, subtype]);
    new DataView(row.buffer).setUint32(4, address, true);
    new DataView(row.buffer).setUint32(8, label === 'otadata' ? 0x2000 : 0x1000, true);
    row.set(new TextEncoder().encode(label), 12);
    bytes.set(row, i * 32);
  });
  return bytes;
}

function app(version, fill = 0) {
  const bytes = new Uint8Array(0x80).fill(fill);
  bytes[0] = 0xe9;
  new DataView(bytes.buffer).setUint32(0x20, 0xabcd5432, true);
  bytes.set(new TextEncoder().encode(`${version}\u0000`), 0x30);
  return bytes;
}

const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
const part = (name, address, data, extra = {}) => ({ name, address, size: data.length, md5: md5(data), ...extra });

function fakeBoard(regions) {
  const flash = new Map(regions);
  const read = (address, size) => {
    const data = new Uint8Array(size).fill(0xff);
    if (flash.has(address)) data.set(flash.get(address).subarray(0, size));
    return data;
  };
  return {
    readFlash: async (address, size) => read(address, size),
    flashMd5sum: async (address, size) => md5(read(address, size)).toUpperCase(),
  };
}

const table = partitionTable();
const ru = app('1.0.5', 1);
const en = app('1.0.5', 2);
const game = Uint8Array.of(1, 2, 3);
const variant = (language, image) => ({
  language,
  parts: [part('bootloader', 0x2000, game), part('partition-table', 0x8000, table),
    part('otadata', 0x10d000, otadata(), { fullOnly: true }), part('xiaozhi-a', 0x200000, image),
    part('xiaozhi-b', 0x900000, image), part('assets', 0x1000000, game), part('game-os', 0x1600000, game)],
});
const variants = [variant('RU', ru), variant('EN', en)];

test('the boot slot of a real otadata, and a damaged entry', () => {
  assert.deepEqual(bootEntry(otadata()), { seq: 575, sector: 1 });
  assert.equal(bootSlot(otadata(), 7), 0);
  const damaged = REAL[1].slice();
  damaged[28] ^= 1;
  assert.deepEqual(bootEntry(otadata(REAL[0], damaged)), { seq: 570, sector: 0 });
  assert.equal(bootSlot(otadata(REAL[0], damaged), 7), 2);
  assert.equal(bootSlot(new Uint8Array(0x2000).fill(0xff), 7), 0);
});

test('switching the boot slot writes the other sector and the board then starts it', () => {
  for (let target = 0; target < 7; target++) {
    const board = otadata();
    const write = switchBoot(board, 0x10d000, target, 7);
    assert.equal(write.address, 0x10d000, 'the sector in use (the second) stays');
    board.set(write.data, write.address - 0x10d000);
    assert.equal(bootSlot(board, 7), target);
    assert.equal(switchBoot(board, 0x10d000, (target + 1) % 7, 7).address, 0x10e000);
  }
  const empty = new Uint8Array(0x2000).fill(0xff);
  const first = switchBoot(empty, 0x10d000, 1, 7);
  empty.set(first.data, 0);
  assert.equal(bootSlot(empty, 7), 1);
});

test('partitions and application versions are read from the bytes', () => {
  assert.deepEqual(appSlots(parsePartitions(table)).map((p) => p.label), SLOTS.map(([label]) => label));
  assert.equal(appVersion(app('1.0.4')), '1.0.4');
  assert.equal(appVersion(new Uint8Array(0x60).fill(0xff)), null);
});

test('a clean install blanks the data partitions the release does not fill', () => {
  const written = [{ name: 'partition-table', address: 0x8000, data: table }, { name: 'nvs', address: 0x3b000, data: game }];
  const blank = blankParts(written);
  assert.deepEqual(blank.map((p) => [p.address, p.data.length, p.data[0]]), [[0x10d000, 0x2000, 0xff]]);
});

test('what differs from the release is reported, with versions, language and the boot slot', async () => {
  const board = fakeBoard([[0x2000, game], [0x8000, table], [0x10d000, otadata()], [0x200000, en],
    [0x900000, app('1.0.4', 3)], [0x1000000, game]]);
  const release = { ...variants[0], version: '1.0.5' };
  const sums = [];
  const md5Of = board.flashMd5sum;
  board.flashMd5sum = async (address, size) => { sums.push(address); return md5Of(address, size); };
  const report = await inspectBoard(board, release, variants);
  assert.equal(report.boot, 'xiaozhi_a');
  assert.equal(sums.filter((address) => address === 0x900000).length, 0, 'no sum for a slot of another version');
  assert.deepEqual(report.parts.map((e) => [e.part.name, e.same, e.version, e.language]), [
    ['bootloader', true, null, null],
    ['xiaozhi-a', false, '1.0.5', 'EN'],
    ['xiaozhi-b', false, '1.0.4', null],
    ['assets', true, null, null],
    ['game-os', false, null, null],
  ]);
});

test('another partition table allows no update', async () => {
  const board = fakeBoard([[0x8000, new Uint8Array(0xc00)]]);
  await assert.rejects(inspectBoard(board, { ...variants[0], version: '1.0.5' }, variants), { code: 'layout' });
});

test('warnings about a slot that would start unchanged, an empty slot and unmatched assets', () => {
  const entry = (name, same, version = '1.0.4') => ({ part: { name }, same, version });
  const report = { parts: [entry('xiaozhi-a', false), entry('xiaozhi-b', false, null), entry('assets', false, null)] };
  assert.deepEqual(warnings(report, ['xiaozhi-a', 'xiaozhi-b', 'assets'], 'xiaozhi_a'), []);
  assert.deepEqual(warnings(report, ['xiaozhi-b', 'assets'], 'xiaozhi_a'), ['bootSlot']);
  assert.deepEqual(warnings(report, ['xiaozhi-a', 'assets'], 'xiaozhi_b'), ['emptySlot']);
  assert.deepEqual(warnings(report, ['xiaozhi-a', 'xiaozhi-b'], 'xiaozhi_a'), ['assets']);
  assert.deepEqual(warnings(report, ['assets'], 'game_os'), ['assets']);
  assert.deepEqual(warnings(report, [], 'game_os'), []);
  assert.deepEqual(warnings(report, ['xiaozhi-b', 'assets'], 'ota_0'), ['bootSlot'], 'the slot names of the ES3C boards');
});

test('chosen regions are fetched by range, shared bytes once, and a whole answer is cut', async () => {
  const image = Uint8Array.of(0, 1, 2, 3, 4, 5, 6, 7);
  const region = async (name, offset, size) => (
    { name, address: offset, offset, size, url: 'full.bin', sha256: await sha256Hex(image.subarray(offset, offset + size)) });
  const chosen = [await region('a', 2, 3), await region('twin', 2, 3), await region('b', 6, 2)];
  for (const ranges of [true, false]) {
    const asked = [];
    const server = async (url, options) => {
      asked.push(options.headers.Range);
      const [, from, to] = /bytes=(\d+)-(\d+)/.exec(options.headers.Range).map(Number);
      const body = ranges ? image.slice(from, to + 1) : image.slice();
      return { ok: true, status: ranges ? 206 : 200, arrayBuffer: async () => body.buffer };
    };
    const parts = await downloadSelected(chosen, server);
    assert.deepEqual(parts.map((p) => Array.from(p.data)), [[2, 3, 4], [2, 3, 4], [6, 7]]);
    assert.deepEqual(asked, ranges ? ['bytes=2-4', 'bytes=6-7'] : ['bytes=2-4']);
  }
  const wrong = async () => ({ ok: true, status: 206, arrayBuffer: async () => new ArrayBuffer(3) });
  await assert.rejects(downloadSelected(chosen, wrong), { code: 'checksum' });
});

// The JC4880 board: the mini OS is the factory application, XiaoZhi has one slot.
const jcTable = partitionTable([['nvs', 1, 2, 0x9000], ['otadata', 1, 0, 0x69000], ['mini', 0, 0, 0x80000],
  ['xiaozhi', 0, 0x10, 0x200000], ['assets', 1, 0x82, 0xa00000]]);
const blank = new Uint8Array(0x2000).fill(0xff);
const jcVariant = (language, image) => ({
  language,
  parts: [part('bootloader', 0x2000, game), part('partition-table', 0x8000, jcTable),
    part('otadata', 0x69000, blank, { fullOnly: true }), part('mini-os', 0x80000, app('1.0.0', 7)),
    part('xiaozhi', 0x200000, image), part('assets', 0xa00000, game)],
});
const jcVariants = [jcVariant('RU', app('1.0.12', 1)), jcVariant('EN', app('1.0.12', 2))];

test('a board with a factory application: an empty otadata starts it, and the page can switch to XiaoZhi', async () => {
  const release = { ...jcVariants[0], version: '1.0.12' };
  const regions = [[0x2000, game], [0x8000, jcTable], [0x80000, app('0.9.0', 7)], [0x200000, app('1.0.12', 2)], [0xa00000, game]];
  const report = await inspectBoard(fakeBoard(regions), release, jcVariants);
  assert.equal(report.boot, 'mini', 'no entry in otadata: the bootloader starts the factory application');
  assert.deepEqual(report.slots.map((slot) => slot.label), ['xiaozhi']);
  assert.deepEqual(report.parts.map((e) => [e.part.name, e.same, e.version, e.language]), [
    ['bootloader', true, null, null],
    ['mini-os', false, null, null],
    ['xiaozhi', false, '1.0.12', 'EN'],
    ['assets', true, null, null],
  ]);

  const sector = switchBoot(report.otadata, report.otadataAddress, 0, 1);
  assert.equal(sector.address, 0x69000);
  const written = blank.slice();
  written.set(sector.data, 0);
  const after = await inspectBoard(fakeBoard([...regions, [0x69000, written]]), release, jcVariants);
  assert.equal(after.boot, 'xiaozhi');
});

test('warnings for the one XiaoZhi slot of the JC4880 board', () => {
  const entry = (name, same, version = '1.0.11') => ({ part: { name }, same, version });
  const report = { parts: [entry('mini-os', false, null), entry('xiaozhi', false), entry('assets', false, null)] };
  assert.deepEqual(warnings(report, ['mini-os'], 'mini'), [], 'the mini OS alone may be written');
  assert.deepEqual(warnings(report, ['xiaozhi'], 'xiaozhi'), ['assets']);
  assert.deepEqual(warnings(report, ['xiaozhi', 'assets'], 'mini'), []);
  const empty = { parts: [entry('mini-os', true, null), entry('xiaozhi', false, null), entry('assets', true, null)] };
  assert.deepEqual(warnings(empty, ['mini-os'], 'xiaozhi'), ['emptySlot']);
});
