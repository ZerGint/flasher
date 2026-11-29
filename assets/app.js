import { ESPLoader, Transport } from '../vendor/esptool-js/bundle.js';
import { LANGUAGE_NAMES, TEXT, initialLanguage, rememberLanguage } from './i18n.js';
import { checkDevice, checkSameLayout, downloadParts, writeParts } from './flash.js';

const $ = (id) => document.getElementById(id);
const BAUD = 921600;

// A test catalog is read only on the developer's own computer: the public page must never take files from a link.
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
const catalogUrl = isLocal && new URLSearchParams(location.search).has('local') ? 'local/catalog.json' : 'catalog.json';

let lang = initialLanguage();
let boards = [];
let boardId = '';
let mode = 'update';
let chosenLanguage = ''; // of the firmware; until the visitor picks one it follows the language of the page
let busy = false;

const t = () => TEXT[lang];
const board = () => boards.find((b) => b.id === boardId);

function firmwareLanguage() {
  const offered = board()?.languages || [];
  const wanted = chosenLanguage || lang.toUpperCase();
  return offered.includes(wanted) ? wanted : offered[0];
}

// the release of the chosen board in the chosen firmware language, if it has been published
function selectedRelease() {
  const release = board()?.release;
  const variant = release?.variants.find((v) => v.language === firmwareLanguage());
  return variant && { ...release, parts: variant.parts };
}
const md5 = (bytes) => window.SparkMD5.ArrayBuffer.hash(bytes.slice().buffer);

function log(line) {
  $('log').textContent += `${line}\n`;
  $('log').scrollTop = $('log').scrollHeight;
}

function status(text, kind = '') {
  $('status').textContent = text;
  $('status').className = kind;
}

function boardCard(b) {
  const card = document.createElement('label');
  card.className = 'card';
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'board';
  input.value = b.id;
  input.checked = b.id === boardId;
  input.disabled = busy;
  input.addEventListener('change', () => { boardId = b.id; status(''); render(); });
  const picture = document.createElement(b.photos ? 'img' : 'span');
  if (b.photos) { picture.src = b.photos[0]; picture.alt = ''; }
  picture.className = `picture ${b.picture || ''}`;
  const name = document.createElement('strong');
  name.textContent = b.name;
  const info = document.createElement('small');
  info.textContent = b.info;
  const state = document.createElement('em');
  state.textContent = b.release ? `${t().version} ${b.release.version}` : t().soon;
  state.className = b.release ? 'ready' : '';
  card.append(input, picture, name, info, state);
  return card;
}

function languageChoice(code) {
  const label = document.createElement('label');
  label.className = 'mode';
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'firmware-language';
  input.checked = code === firmwareLanguage();
  input.disabled = busy;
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

function link(href, text) {
  const item = document.createElement('li');
  const a = document.createElement('a');
  a.href = href;
  a.textContent = text;
  item.append(a);
  return item;
}

function render() {
  document.documentElement.lang = lang;
  document.title = t().title;
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = t()[node.dataset.t];
  for (const button of document.querySelectorAll('[data-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  }
  $('boards').replaceChildren(...boards.map(boardCard));
  $('gallery').replaceChildren(...(board()?.photos || []).map((src) => photo(src, board().name)));

  $('languages').replaceChildren(...(board()?.languages || []).map(languageChoice));

  const release = board()?.release;
  const ready = Boolean(selectedRelease());
  for (const input of document.querySelectorAll('input[name=mode]')) input.disabled = busy;
  $('connect').disabled = busy || !ready || !('serial' in navigator);
  $('why').textContent = !('serial' in navigator) ? t().noSerial
    : !release ? t().noRelease : !ready ? t().noLanguage : t().howto;

  const files = [];
  if (release?.sdArchive) files.push(link(release.sdArchive, t().sdArchive));
  files.push(link(release?.licenses || 'licenses/', t().licenses));
  files.push(link(release?.sources || 'https://github.com/ZerGint/esp32-p4-emulator-cores', t().sources));
  if (release && board().needsSdArchive && !release.sdArchive) {
    const note = document.createElement('li');
    note.textContent = t().sdNone;
    files.push(note);
  }
  $('files').replaceChildren(...files);
}

async function flash() {
  const target = board();
  const release = selectedRelease();
  const chosen = mode;
  let port;
  try {
    port = await navigator.serial.requestPort();
  } catch {
    return; // the user closed the list of ports
  }
  if (chosen === 'full' && !confirm(t().confirmFull)) return;

  busy = true;
  render();
  $('log').textContent = '';
  $('bar').hidden = false;
  $('bar').value = 0;
  let loader;
  let transport;
  let writing = false;
  try {
    const parts = await downloadParts(release, chosen, fetch, (part) => status(`${t().downloading}: ${part.name}…`));
    status(t().connecting);
    transport = new Transport(port, false);
    loader = new ESPLoader({
      transport,
      baudrate: BAUD,
      terminal: { clean() {}, write(text) { $('log').textContent += text; }, writeLine: log },
    });
    await loader.main();
    status(t().checking);
    await checkDevice(loader, target, release);
    if (chosen === 'update') await checkSameLayout(loader, parts);
    writing = true;
    status(chosen === 'full' ? t().erasing : t().keepCable);
    await writeParts(loader, parts, chosen, md5, (done, part) => {
      $('bar').value = done;
      status(`${t().writing}: ${part.name} — ${Math.round(done * 100)} %`);
    });
    writing = false;
    $('bar').value = 1;
    status(t().done, 'good');
  } catch (error) {
    const known = error.code && t().errors[error.code];
    const reason = known ? `${known}${error.detail ? `: ${error.detail}` : ''}` : `${t().errors.unknown}: ${error.message}`;
    log(String(error.stack || error));
    status(`${reason} ${writing ? t().interrupted : t().untouched}`, 'bad');
  } finally {
    try { await loader?.after('hard_reset'); } catch (error) { log(String(error)); }
    try { await transport?.disconnect(); } catch (error) { log(String(error)); }
    busy = false;
    render();
  }
}

for (const button of document.querySelectorAll('[data-lang]')) {
  button.addEventListener('click', () => { lang = button.dataset.lang; rememberLanguage(lang); status(''); render(); });
}
for (const input of document.querySelectorAll('input[name=mode]')) {
  input.addEventListener('change', () => { mode = input.value; });
}
$('connect').addEventListener('click', flash);
window.addEventListener('beforeunload', (event) => { if (busy) event.preventDefault(); });

try {
  const response = await fetch(catalogUrl, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`${catalogUrl}: HTTP ${response.status}`);
  boards = (await response.json()).boards;
  boardId = (boards.find((b) => b.release) || boards[0]).id;
} catch (error) {
  status(error.message, 'bad');
}
render();
