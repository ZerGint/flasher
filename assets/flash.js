// What happens to the board. No DOM here, so tests/flash.test.mjs can run it with a fake loader.

export class FlashProblem extends Error {
  constructor(code, detail = '') {
    super(`${code} ${detail}`.trim());
    this.code = code;
    this.detail = detail;
  }
}

export function partsFor(release, mode) {
  return release.parts.filter((part) => mode === 'full' || !part.fullOnly);
}

export async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Every file is downloaded and checked before the board is touched. A part is either a whole file or, with `offset`,
// a region of a full flash image; its size and checksum always describe the bytes that will be written.
export async function downloadParts(release, mode, fetchFn, onFile = () => {}) {
  const cache = new Map();
  const result = [];
  for (const part of partsFor(release, mode)) {
    if (!cache.has(part.url)) {
      onFile(part);
      const response = await fetchFn(part.url, { cache: 'no-cache' });
      if (!response.ok) throw new FlashProblem('download', `${part.name}: HTTP ${response.status}`);
      cache.set(part.url, new Uint8Array(await response.arrayBuffer()));
    }
    const file = cache.get(part.url);
    const data = part.offset === undefined ? file : file.subarray(part.offset, part.offset + part.size);
    if (data.length !== part.size || (await sha256Hex(data)) !== part.sha256) {
      throw new FlashProblem('checksum', part.name);
    }
    result.push({ ...part, data });
  }
  return result;
}

function megabytes(label) {
  const match = /^(\d+)MB$/.exec(label || '');
  return match ? Number(match[1]) : 0;
}

export async function checkDevice(loader, board, release) {
  const chip = loader.chip.CHIP_NAME;
  if (chip !== board.chip) throw new FlashProblem('chip', chip);
  if (board.minRevision) {
    const revision = await loader.chip.getChipRevision(loader);
    if (revision < board.minRevision) {
      throw new FlashProblem('revision', `v${Math.floor(revision / 100)}.${revision % 100}`);
    }
  }
  const size = await loader.detectFlashSize();
  if (megabytes(size) < megabytes(release.flashSize)) throw new FlashProblem('flashSize', size || '?');
}

// An update keeps the settings, so it is only safe on a board that already has the same partition table.
export async function checkSameLayout(loader, parts) {
  const table = parts.find((part) => part.name === 'partition-table');
  if (!table) throw new FlashProblem('layout');
  const onDevice = await loader.readFlash(table.address, table.data.length);
  if (onDevice.length < table.data.length || table.data.some((b, i) => onDevice[i] !== b)) {
    throw new FlashProblem('layout');
  }
}

export async function writeParts(loader, parts, mode, md5, onProgress = () => {}) {
  const total = parts.reduce((sum, part) => sum + part.data.length, 0);
  // erasing 32 MB can take longer than the two minutes the loader waits by default
  if (mode === 'full') loader.CHIP_ERASE_TIMEOUT = 600000;
  await loader.writeFlash({
    fileArray: parts.map((part) => ({ data: part.data, address: part.address })),
    flashMode: 'keep',
    flashFreq: 'keep',
    flashSize: 'keep',
    eraseAll: mode === 'full',
    compress: true,
    calculateMD5Hash: md5, // the loader compares it with the checksum read back from the flash
    reportProgress: (index, written, size) => {
      const before = parts.slice(0, index).reduce((sum, part) => sum + part.data.length, 0);
      onProgress((before + (parts[index].data.length * written) / size) / total, parts[index]);
    },
  });
}
