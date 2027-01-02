import { Transport } from '../vendor/esptool-js/bundle.js';
import { LANGUAGE_NAMES, TEXT, initialLanguage, rememberLanguage, offeredFirmware } from './i18n.js?v=671805b3';
import { checkDevice, downloadParts, writeParts } from './flash.js?v=132c737d';
import { BoardLoader } from './loader.js?v=93da2ef5';
import { FLASHES, VISITS, countFlash, countModuleFlash, countVisit, readCount } from './stats.js?v=5dfe5750';
import { XIAOZHI_SLOTS, blankParts, downloadSelected, inspectBoard, switchBoot, warnings } from './board.js?v=f98ca2e8';

const $ = (id) => document.getElementById(id);
const BAUD = 921600; // the loader connects at 115200 and switches; it stays there if the adapter cannot

// A test catalog is read only on the developer's own computer: the public page must never take files from a link.
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const wantsTest = isLocal && new URLSearchParams(location.search).has('local');
let testCatalog = false; // set once the trial catalog has really been read

let lang = initialLanguage();
let boards = [];
let boardId = '';
let mode = 'update';
let chosenLanguage = ''; // of the firmware; until the visitor picks one it follows the language of the page
let busy = false;
let session = null; // an open connection to a checked board: { loader, transport, target, release, report, chosen, start }
let counts = null; // { visits, flashes } once the counter has answered

const t = () => TEXT[lang];
const board = () => boards.find((b) => b.id === boardId);
// the P4 board has Game OS with emulators and gamepads; the boards of the other family have the assistant only
const hasGames = () => (board()?.pages || 'p4') === 'p4';

function firmwareLanguage() {
  const offered = offeredFirmware(board()?.languages);
  const wanted = chosenLanguage || lang.toUpperCase();
  return offered.includes(wanted) ? wanted : offered[0];
}

// the release of the chosen board in the chosen firmware language, if it has been published
function selectedRelease() {
  const release = board()?.release;
  const variant = release?.variants.find((v) => v.language === firmwareLanguage());
  return variant && { ...release, language: variant.language, parts: variant.parts };
}
const md5 = (bytes) => window.SparkMD5.ArrayBuffer.hash(bytes.slice().buffer);

let logId = 'log'; // the log of the flasher at work: the main one or the one of the Bluetooth module
function log(line) {
  $(logId).textContent += `${line}\n`;
  $(logId).scrollTop = $(logId).scrollHeight;
}

function status(text, kind = '', id = 'status') {
  $(id).textContent = text;
  $(id).className = kind;
}
const btStatus = (text, kind = '') => status(text, kind, 'btStatus');
const BT_BAUD = 460800; // the USB chips of DevKit boards (CP210x, CH340) are reliable at this speed
const BT_ANCHOR = '#bluetooth-module';

function boardCard(b) {
  const card = document.createElement('label');
  card.className = 'card';
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'board';
  input.value = b.id;
  input.checked = b.id === boardId;
  input.disabled = busy || Boolean(session);
  input.addEventListener('change', () => { boardId = b.id; status(''); render(); });
  const picture = document.createElement('span');
  picture.className = b.photos ? 'sides' : `picture ${b.picture || ''}`;
  if (b.photos) picture.append(...b.photos.slice(0, 2).map((src) => photo(src.replace(/\.jpg$/, '-thumb.webp'), '')));
  const brand = document.createElement('small');
  brand.className = 'brand';
  brand.textContent = b.brand || '';
  const name = document.createElement('strong');
  name.textContent = b.brand ? b.name.slice(b.brand.length).trim() : b.name;
  const info = document.createElement('small');
  info.textContent = b.info;
  const state = document.createElement('em');
  state.textContent = b.release ? `${t().version} ${b.release.version}` : t().soon;
  state.className = b.release ? 'ready' : '';
  card.append(input, picture, brand, name, info, state);
  if (b.photos) card.append(zoomButton(b));
  return card;
}

function languageChoice(code) {
  const label = document.createElement('label');
  label.className = 'mode';
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'firmware-language';
  input.checked = code === firmwareLanguage();
  input.disabled = busy || Boolean(session);
  input.addEventListener('change', () => { chosenLanguage = code; status(''); render(); });
  const name = document.createElement('strong');
  name.textContent = LANGUAGE_NAMES[code] || code;
  label.append(input, name);
  return label;
}

function photo(src, alt) {
  const image = document.createElement('img');
  image.src = src;
  image.alt = alt;
  return image;
}

// Opens the photographs of a board in full size: on the back are the connectors by which the board is recognised.
function zoomButton(b) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'zoom';
  button.title = t().photosLarge;
  button.setAttribute('aria-label', `${t().photosLarge}: ${b.name}`);
  button.addEventListener('click', () => {
    $('photosName').textContent = b.name;
    $('photosBox').replaceChildren(...b.photos.map((src, i) => {
      const figure = document.createElement('figure');
      const caption = document.createElement('figcaption');
      caption.textContent = t().photoSides[i] || t().photoSides.at(-1);
      figure.append(photo(src, `${b.name}, ${caption.textContent}`), caption);
      return figure;
    }));
    $('photos').showModal();
  });
  return button;
}
$('photos').addEventListener('click', (event) => { if (event.target === $('photos')) $('photos').close(); }); // the dimmed page around

function link(href, text) {
  const item = document.createElement('li');
  const a = document.createElement('a');
  a.href = href;
  a.textContent = text;
  item.append(a);
  return item;
}

const SLOT_PARTS = { ...XIAOZHI_SLOTS, game_os: 'game-os', mini: 'mini-os' };
const partName = (name) => t().parts[SLOT_PARTS[name] || name] || name;

function element(tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

const size = (bytes) => (bytes < 104858 ? `${Math.ceil(bytes / 1024)} ${t().kilobytes}`
  : `${(bytes / 1048576).toFixed(1)} ${t().megabytes}`);

function boardState(entry) {
  if (entry.part.name.startsWith('xiaozhi')) {
    if (!entry.version) return t().empty;
    const language = entry.language ? `, ${LANGUAGE_NAMES[entry.language]}` : '';
    return `${entry.version}${language}${entry.same ? ` (${t().same})` : ''}`;
  }
  return entry.same ? t().same : t().differs;
}

function renderNotes() {
  const startLabel = session.start || session.report.boot;
  const found = warnings(session.report, [...session.chosen], startLabel);
  $('notes').replaceChildren(...found.map((code) => element('li', t().warnings[code])));
  $('write').disabled = busy || (session.chosen.size === 0 && !session.start);
}

function renderCheck() {
  $('check').hidden = !session;
  if (!session) return;
  const { report, release } = session;
  $('boot').textContent = `${t().bootNow}: ${partName(report.boot)}`;

  const head = element('tr');
  head.append(element('th'), ...['part', 'board', 'release', 'size'].map((key) => element('th', t().column[key])));
  const rows = report.parts.map((entry) => {
    const row = element('tr');
    const box = element('input');
    box.type = 'checkbox';
    box.id = `part-${entry.part.name}`;
    box.checked = session.chosen.has(entry.part.name);
    box.disabled = busy;
    box.addEventListener('change', () => {
      if (box.checked) session.chosen.add(entry.part.name); else session.chosen.delete(entry.part.name);
      renderNotes();
    });
    const name = element('label', partName(entry.part.name));
    name.htmlFor = box.id;
    const cells = [element('td'), element('td'), element('td', boardState(entry)), element('td', entry.same ? '' : release.version),
      element('td', size(entry.part.size))];
    cells[0].append(box);
    cells[1].append(name);
    row.className = entry.same ? 'same' : 'differs';
    row.append(...cells);
    return row;
  });
  $('parts').replaceChildren(head, ...rows);

  const options = [['', t().bootKeep], ...report.slots.filter((slot) => slot.label in XIAOZHI_SLOTS).map((slot) => [slot.label, partName(slot.label)])];
  $('start').replaceChildren(...options.map(([value, label]) => new Option(label, value, false, value === session.start)));
  $('start').disabled = busy;
  $('cancel').disabled = busy;
  renderNotes();
}

function renderStats() {
  if (!$('stats') || !t().stats) return; // right after a release the browser may still hold an older page or its texts
  $('stats').hidden = !counts;
  if (counts) $('statsText').textContent = t().stats.replace('{visits}', counts.visits).replace('{flashes}', counts.flashes);
}

function render() {
  document.documentElement.lang = lang;
  document.title = t().docTitle;
  // a text may have a wording of its own for one family of boards (Jc) or one for every board without games (Plain)
  const family = board()?.pages || 'p4';
  const wordings = hasGames() ? [''] : [family[0].toUpperCase() + family.slice(1), 'Plain', ''];
  for (const node of document.querySelectorAll('[data-t]')) {
    node.textContent = wordings.map((wording) => t()[node.dataset.t + wording]).find((text) => text !== undefined);
  }
  // the heading and the tabs carry their languages in the page, as on the other pages
  for (const node of document.querySelectorAll('[data-in]')) node.hidden = node.dataset.in !== lang;
  for (const button of document.querySelectorAll('[data-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  }
  renderStats();
  $('boards').replaceChildren(...boards.map(boardCard));
  for (const page of ['about', 'changes']) $(page).href = `${page}-${board()?.pages || 'p4'}.html`;

  $('languages').replaceChildren(...offeredFirmware(board()?.languages).map(languageChoice));

  const release = board()?.release;
  const ready = Boolean(selectedRelease());
  for (const input of document.querySelectorAll('input[name=mode]')) input.disabled = busy || Boolean(session);
  $('connect').textContent = mode === 'full' ? t().connect : t().checkBoard;
  $('connect').hidden = Boolean(session);
  $('connect').disabled = busy || !ready || !('serial' in navigator);
  renderCheck();
  $('test').hidden = !testCatalog;
  $('why').hidden = Boolean(session);
  $('why').textContent = !('serial' in navigator) ? t().noSerial
    : !release ? t().noRelease : !ready ? t().noLanguage : t().howto.replace('{button}', $('connect').textContent);

  $('sd').hidden = !release?.sdArchive;
  if (release?.sdArchive) {
    $('sdLink').href = release.sdArchive;
    $('sdSize').textContent = release.sdSize ? size(release.sdSize) : '';
  }

  const files = [];
  files.push(link(release?.licenses || 'licenses/', t().licenses));
  if (hasGames()) files.push(link(release?.sources || 'https://github.com/ZerGint/esp32-p4-emulator-cores', t().sources));
  if (board()?.caseAnchor) { // the section of the features page; every language but Russian has the anchor with its code
    files.push(link(`about-${board().pages}.html#${board().caseAnchor}${lang === 'ru' ? '' : `-${lang}`}`, t().caseModels));
  }
  if (release && board().needsSdArchive && !release.sdArchive) {
    const note = document.createElement('li');
    note.textContent = t().sdNone;
    files.push(note);
  }
  const coprocessor = board()?.coprocessor;
  if (coprocessor?.licenses) files.push(link(coprocessor.licenses, t().btLicenses));
  $('files').replaceChildren(...files);

  // the Bluetooth module of the P4: its own small flasher, shown with the board that uses it
  $('bt').hidden = !coprocessor;
  if (coprocessor) {
    $('btVersion').textContent = `${t().btVersion} ${coprocessor.version}`;
    $('btSteps').replaceChildren(...t().btSteps.map((step) => element('li', step)));
    $('btConnect').textContent = t().btConnect;
    $('btConnect').disabled = busy || Boolean(session) || !('serial' in navigator);
  }
}

function begin() {
  busy = true;
  render();
  $('bar').hidden = false;
  $('bar').value = 0;
}

function showProblem(error, writing, say = status, interrupted = t().interrupted) {
  // the DevKit did not answer the loader: most often BOOT was needed, or EN is still held low by the P4
  if (say === btStatus && /Failed to connect/i.test(error.message || '')) error.code = 'btNoAnswer';
  const known = error.code && t().errors[error.code];
  const reason = known ? `${known}${error.detail ? `: ${error.detail}` : ''}` : `${t().errors.unknown}: ${error.message}`;
  log(String(error.stack || error));
  say(`${reason} ${writing ? interrupted : t().untouched}`, 'bad');
}

// restarts the board and frees the port; safe to call with a half-made connection
async function closeBoard(connection) {
  try { await connection.loader?.after('hard_reset'); } catch (error) { log(String(error)); }
  try { await connection.transport?.disconnect(); } catch (error) { log(String(error)); }
}

async function openBoard(connection, port, target, release, say = status, baudrate = BAUD) {
  say(t().connecting);
  connection.transport = new Transport(port, false);
  connection.loader = new BoardLoader({
    transport: connection.transport,
    baudrate,
    romBaudrate: 115200,
    serialOptions: { bufferSize: 0x10000 }, // the browser's default of 255 bytes overflows while the page is busy
    terminal: { clean() {}, write(text) { $(logId).textContent += text; }, writeLine: log },
  });
  await connection.loader.main();
  say(t().checking);
  await checkDevice(connection.loader, target, release);
}

const progress = (done, part) => {
  $('bar').value = done;
  status(`${t().writing}: ${partName(part.name)} — ${Math.round(done * 100)} %`);
};

async function choosePort() {
  try {
    return await navigator.serial.requestPort();
  } catch {
    return null; // the visitor closed the list of ports
  }
}

async function cleanInstall(port) {
  const target = board();
  const release = selectedRelease();
  if (!confirm(t().confirmFull)) return;
  begin();
  const connection = {};
  let writing = false;
  try {
    const parts = await downloadParts(release, 'full', fetch, (part) => status(`${t().downloading}: ${partName(part.name)}…`));
    parts.push(...blankParts(parts));
    await openBoard(connection, port, target, release);
    writing = true;
    status(t().keepCable);
    await writeParts(connection.loader, parts, md5, progress);
    writing = false;
    $('bar').value = 1;
    status(t().done, 'good');
    countFlash(target.id, release.version, release.language, 'full');
  } catch (error) {
    showProblem(error, writing);
  } finally {
    await closeBoard(connection);
    busy = false;
    render();
  }
}

// Reads what the board holds and keeps the connection open while the visitor chooses.
async function check(port) {
  const target = board();
  const release = selectedRelease();
  begin();
  $('bar').hidden = true;
  const connection = {};
  try {
    await openBoard(connection, port, target, release);
    const report = await inspectBoard(connection.loader, release, target.release.variants,
      (part) => status(`${t().checkingPart}: ${partName(part.name)}…`));
    const chosen = new Set(report.parts.filter((entry) => !entry.same).map((entry) => entry.part.name));
    session = { ...connection, target, release, report, chosen, start: '' };
    status(chosen.size ? t().checked : t().allSame, 'good');
  } catch (error) {
    showProblem(error, false);
    await closeBoard(connection);
  } finally {
    busy = false;
    render();
  }
}

async function writeChosen() {
  const { loader, target: flashed, release, report, chosen, start } = session;
  begin();
  let writing = false;
  try {
    const wanted = release.parts.filter((part) => chosen.has(part.name));
    const parts = await downloadSelected(wanted, fetch, (part) => status(`${t().downloading}: ${partName(part.name)}…`));
    if (start && start !== report.boot) {
      // written last: the board is switched only after the new data is in place
      const target = report.slots.findIndex((slot) => slot.label === start);
      parts.push(switchBoot(report.otadata, report.otadataAddress, target, report.slots.length));
    }
    if (parts.length) {
      writing = true;
      status(t().keepCable);
      await writeParts(loader, parts, md5, progress);
      writing = false;
    }
    $('bar').value = 1;
    status(parts.length ? t().done : t().nothingChosen, 'good');
    if (wanted.length) countFlash(flashed.id, release.version, release.language, 'update');
  } catch (error) {
    showProblem(error, writing);
  } finally {
    await closeBoard(session);
    session = null;
    busy = false;
    render();
  }
}

async function cancel() {
  busy = true;
  render();
  await closeBoard(session);
  session = null;
  busy = false;
  $('bar').hidden = true;
  status(t().disconnected);
  render();
}

// The ESP32 DevKit of the Bluetooth module: every part is written, its settings (paired devices) are kept.
async function flashCoprocessor() {
  const coprocessor = board()?.coprocessor;
  if (!coprocessor || !confirm(t().btConfirm)) return;
  const port = await choosePort();
  if (!port) return;
  logId = 'btLog';
  $('btLog').textContent = '';
  busy = true;
  render();
  $('btBar').hidden = false;
  $('btBar').value = 0;
  const connection = {};
  let writing = false;
  try {
    const parts = await downloadParts(coprocessor, 'full', fetch, (part) => btStatus(`${t().downloading}: ${partName(part.name)}…`));
    await openBoard(connection, port, coprocessor, coprocessor, btStatus, BT_BAUD);
    writing = true;
    btStatus(t().keepCable);
    await writeParts(connection.loader, parts, md5, (done, part) => {
      $('btBar').value = done;
      btStatus(`${t().writing}: ${partName(part.name)} — ${Math.round(done * 100)} %`);
    });
    writing = false;
    $('btBar').value = 1;
    btStatus(t().btDone, 'good');
    countModuleFlash(coprocessor.version);
  } catch (error) {
    showProblem(error, writing, btStatus, t().btInterrupted);
    $('btLogBox').open = true;
  } finally {
    await closeBoard(connection);
    logId = 'log';
    busy = false;
    render();
  }
}

async function connect() {
  const port = await choosePort();
  if (!port) return;
  $('log').textContent = '';
  if (mode === 'full') await cleanInstall(port); else await check(port);
}

for (const button of document.querySelectorAll('[data-lang]')) {
  button.addEventListener('click', () => { lang = button.dataset.lang; rememberLanguage(lang); status(''); render(); });
}
for (const input of document.querySelectorAll('input[name=mode]')) {
  input.addEventListener('change', () => { mode = input.value; status(''); render(); });
}
$('connect').addEventListener('click', connect);
$('btConnect').addEventListener('click', flashCoprocessor);
$('write').addEventListener('click', writeChosen);
$('cancel').addEventListener('click', cancel);
$('start').addEventListener('change', () => { session.start = $('start').value; renderNotes(); });
window.addEventListener('beforeunload', (event) => { if (busy) event.preventDefault(); });

try {
  let response = wantsTest ? await fetch('local/catalog.json', { cache: 'no-store' }) : null;
  testCatalog = Boolean(response?.ok);
  if (!testCatalog) response = await fetch('catalog.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`catalog.json: HTTP ${response.status}`);
  boards = (await response.json()).boards;
  boardId = (boards.find((b) => b.release) || boards[0]).id;
  // a link to the Bluetooth module (from the features page) opens the board that has it
  if (location.hash === BT_ANCHOR) boardId = (boards.find((b) => b.coprocessor) || { id: boardId }).id;
} catch (error) {
  status(error.message, 'bad');
}
render();
// the section was hidden while the browser looked for the anchor: go there now that it is shown
if (location.hash === BT_ANCHOR && !$('bt').hidden) $('bluetooth-module').scrollIntoView();
countVisit();
const [visits, flashes] = await Promise.all([readCount(VISITS), readCount(FLASHES)]);
if (visits !== null && flashes !== null) {
  counts = { visits, flashes };
  renderStats();
}
