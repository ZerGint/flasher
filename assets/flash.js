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

// Only the regions written are erased. Erasing the whole chip is not used: on a real board the loader reported it as
// done at once while the flash was still busy, and the next command timed out.
export async function writeParts(loader, parts, md5, onProgress = () => {}) {
  const total = parts.reduce((sum, part) => sum + part.data.length, 0);
  await loader.writeFlash({
    fileArray: parts.map((part) => ({ data: part.data, address: part.address })),
    flashMode: 'keep',
    flashFreq: 'keep',
    flashSize: 'keep',
    eraseAll: false,
    compress: true,
    calculateMD5Hash: md5, // the loader compares it with the checksum read back from the flash
    reportProgress: (index, written, size) => {
      const before = parts.slice(0, index).reduce((sum, part) => sum + part.data.length, 0);
      onProgress((before + (parts[index].data.length * written) / size) / total, parts[index]);
    },
  });
}
