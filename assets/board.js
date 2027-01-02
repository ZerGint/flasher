// What a board already holds: read-only, so that an update writes just the parts that differ from the release.
import { FlashProblem, sha256Hex } from './flash.js?v=132c737d';

const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const text = (bytes) => new TextDecoder().decode(bytes).split('\u0000')[0];

export function parsePartitions(table) {
  const list = [];
  for (let at = 0; at + 32 <= table.length && view(table).getUint16(at, true) === 0x50aa; at += 32) {
    list.push({
      type: table[at + 2],
      subtype: table[at + 3],
      address: view(table).getUint32(at + 4, true),
      size: view(table).getUint32(at + 8, true),
      label: text(table.subarray(at + 12, at + 28)),
    });
  }
  return list;
}

// the OTA application slots in the order the bootloader counts them
export function appSlots(partitions) {
  return partitions.filter((p) => p.type === 0 && p.subtype >= 0x10 && p.subtype < 0x20).sort((a, b) => a.subtype - b.subtype);
}

export function crc32(bytes, initial = 0) {
  let crc = ~initial;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

// The "otadata" partition: two sectors with one entry each; the valid entry with the highest number names the slot.
export function bootEntry(otadata) {
  let best = null;
  for (const sector of [0, 1]) {
    const at = sector * 0x1000;
    if (otadata.length < at + 32) continue;
    const entry = view(otadata.subarray(at, at + 32));
    const seq = entry.getUint32(0, true);
    const state = entry.getUint32(24, true);
    const intact = entry.getUint32(28, true) === crc32(otadata.subarray(at, at + 4), 0xffffffff);
    const refused = state === 3 || state === 4; // marked invalid or aborted
    if (seq !== 0xffffffff && intact && !refused && (!best || seq > best.seq)) best = { seq, sector };
  }
  return best;
}

export function bootSlot(otadata, count) {
  const entry = bootEntry(otadata);
  return entry ? (entry.seq - 1) % count : 0; // without a valid entry the bootloader starts the first slot
}

// The sector to write so that the board starts slot `target`; the entry in use stays untouched.
export function switchBoot(otadata, address, target, count) {
  const current = bootEntry(otadata);
  let seq = current ? current.seq + 1 : target + 1;
  while ((seq - 1) % count !== target) seq++;
  const data = new Uint8Array(0x1000).fill(0xff);
  view(data).setUint32(0, seq, true);
  view(data).setUint32(24, 2, true); // state: valid
  view(data).setUint32(28, crc32(data.subarray(0, 4), 0xffffffff), true);
  return { name: 'otadata', address: address + (current ? 1 - current.sector : 0) * 0x1000, data };
}

// the version an application image names, or null where there is no application
export function appVersion(head) {
  if (head.length < 0x50 || head[0] !== 0xe9 || view(head).getUint32(0x20, true) !== 0xabcd5432) return null;
  return text(head.subarray(0x30, 0x50));
}

// The chip computes MD5 over a region itself, so nothing is downloaded and the flash is not read to the computer.
export async function inspectBoard(loader, release, variants, onPart = () => {}) {
  const named = (name) => release.parts.find((part) => part.name === name);
  const matches = async (part) => (await loader.flashMd5sum(part.address, part.size)).toLowerCase() === part.md5;
  const table = named('partition-table');
  const otadata = named('otadata');
  if (!table?.md5 || !otadata) throw new FlashProblem('layout');
  if (!(await matches(table))) throw new FlashProblem('layout'); // other partitions: only a clean install fits

  const partitions = parsePartitions(await loader.readFlash(table.address, table.size));
  const slots = appSlots(partitions);
  // with no valid entry in "otadata" the bootloader starts the factory application (the mini OS of the JC4880 board)
  const fallback = partitions.find((p) => p.type === 0 && p.subtype === 0) || slots[0];
  const boardOtadata = await loader.readFlash(otadata.address, otadata.size);
  const parts = [];
  for (const part of release.parts.filter((p) => !p.fullOnly && p.name !== 'partition-table')) {
    onPart(part);
    const entry = { part, same: false, version: null, language: null };
    if (!part.name.startsWith('xiaozhi')) {
      entry.same = await matches(part);
    } else {
      entry.version = appVersion(await loader.readFlash(part.address, 0x60));
      // The chip needs about two seconds per megabyte, so a sum is computed only where it can match: another version
      // is neither this release nor any of its languages.
      if (entry.version === release.version) {
        entry.same = await matches(part);
        if (entry.same) entry.language = variants.find((v) => v.parts.some((p) => p.name === part.name && p.md5 === part.md5))?.language ?? null;
        for (const variant of variants) {
          const other = variant.parts.find((p) => p.name === part.name);
          if (!entry.language && other && other.md5 !== part.md5 && (await matches(other))) entry.language = variant.language;
        }
      }
    }
    parts.push(entry);
  }
  return {
    parts,
    slots,
    boot: (bootEntry(boardOtadata) ? slots[bootSlot(boardOtadata, slots.length)] : fallback)?.label,
    otadata: boardOtadata,
    otadataAddress: otadata.address,
  };
}

// A clean install: every data partition the release does not fill is blanked, so no old settings survive.
export function blankParts(parts) {
  const table = parts.find((part) => part.name === 'partition-table');
  if (!table) throw new FlashProblem('layout');
  return parsePartitions(table.data)
    .filter((p) => p.type === 1 && !parts.some((part) => part.address === p.address))
    .map((p) => ({ name: 'erase', address: p.address, data: new Uint8Array(p.size).fill(0xff) }));
}

// the partitions that hold XiaoZhi, as the P4 board, the ES3C boards and the JC4880 board (one slot) name them
// -> the part of the release
export const XIAOZHI_SLOTS = { xiaozhi_a: 'xiaozhi-a', xiaozhi_b: 'xiaozhi-b', ota_0: 'xiaozhi-a', ota_1: 'xiaozhi-b', xiaozhi: 'xiaozhi' };

// What the visitor should know before writing the chosen parts; `startLabel` is the slot the board will start.
export function warnings(report, chosen, startLabel) {
  const found = [];
  const entry = (name) => report.parts.find((e) => e.part.name === name);
  const started = XIAOZHI_SLOTS[startLabel];
  const writesApp = chosen.some((name) => name.startsWith('xiaozhi'));
  if (started) {
    const state = entry(started);
    if (state && !chosen.includes(started)) {
      if (!state.version) found.push('emptySlot');
      else if (writesApp && !state.same) found.push('bootSlot');
    }
  }
  const assets = entry('assets');
  const appDiffers = report.parts.some((e) => e.part.name.startsWith('xiaozhi') && !e.same && !chosen.includes(e.part.name));
  if ((assets && !assets.same && !chosen.includes('assets') && writesApp) || (chosen.includes('assets') && appDiffers && !writesApp)) {
    found.push('assets');
  }
  return found;
}

// Only the chosen regions are downloaded; a server that ignores the range sends the whole image, which is then cut.
export async function downloadSelected(parts, fetchFn, onPart = () => {}) {
  const regions = new Map(); // by checksum: both XiaoZhi slots hold the same bytes
  const images = new Map();
  const result = [];
  for (const part of parts) {
    let data = regions.get(part.sha256);
    if (!data) {
      onPart(part);
      let image = images.get(part.url);
      if (!image) {
        const range = `bytes=${part.offset}-${part.offset + part.size - 1}`;
        const response = await fetchFn(part.url, { cache: 'no-store', headers: { Range: range } });
        if (!response.ok) throw new FlashProblem('download', `${part.name}: HTTP ${response.status}`);
        const body = new Uint8Array(await response.arrayBuffer());
        if (response.status === 206) data = body;
        else images.set(part.url, (image = body));
      }
      if (image) data = image.subarray(part.offset, part.offset + part.size);
      if (data.length !== part.size || (await sha256Hex(data)) !== part.sha256) throw new FlashProblem('checksum', part.name);
      regions.set(part.sha256, data);
    }
    result.push({ ...part, data });
  }
  return result;
}
