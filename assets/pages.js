// Text pages carry their languages side by side; the buttons show one. The choice is shared with the other pages.
import { initialLanguage, rememberLanguage } from './i18n.js?v=99e12be0';
import { countVisit } from './stats.js?v=5dfe5750';

function show(lang) {
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll('[data-in]')) node.hidden = node.dataset.in !== lang;
  for (const button of document.querySelectorAll('[data-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  }
  // the tab title in the language on screen: the heading, and the board the page is about
  const heading = document.querySelector('h1');
  const shown = [...heading.querySelectorAll('[data-in]')].find((node) => !node.hidden) ?? heading;
  const board = document.querySelector('nav.family [aria-current]');
  document.title = board ? `${shown.textContent} — ${board.textContent}` : shown.textContent;
}

for (const button of document.querySelectorAll('[data-lang]')) {
  button.addEventListener('click', () => { rememberLanguage(button.dataset.lang); show(button.dataset.lang); });
}
countVisit();   // before the title follows the language: the counter keeps one title for a page
show(initialLanguage([...document.querySelectorAll('[data-lang]')].map((button) => button.dataset.lang)));

// A link to a folded section opens it.
function unfold(hash) {
  const target = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
  const fold = target?.closest('details');
  if (fold) fold.open = true;
  return target;
}
document.addEventListener('click', (event) => {
  const link = event.target.closest?.('a[href^="#"]');
  if (link) unfold(link.getAttribute('href'));
});
unfold(location.hash)?.scrollIntoView();

// The "Copy" buttons of the wallet addresses.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');   // an older browser, or a page that is not secure
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    document.body.append(area);
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}
for (const button of document.querySelectorAll('button.copy')) {
  button.addEventListener('click', async () => {
    if (!(await copyText(button.dataset.copy))) return;
    button.textContent = button.dataset.done;
    setTimeout(() => { button.textContent = button.dataset.label; }, 1500);
  });
}

// Screens of the device: a click on a small copy opens the full picture over the page.
// Without this script the link simply opens the picture.
const shots = [...document.querySelectorAll('.shots a')];
if (shots.length && typeof HTMLDialogElement === 'function') {
  const words = {
    ru: { back: 'Назад', next: 'Дальше', close: 'Закрыть' },
    en: { back: 'Back', next: 'Next', close: 'Close' },
    pl: { back: 'Wstecz', next: 'Dalej', close: 'Zamknij' },
    de: { back: 'Zurück', next: 'Weiter', close: 'Schließen' },
    uk: { back: 'Назад', next: 'Далі', close: 'Закрити' },
  };
  const make = (tag, parent) => parent.appendChild(document.createElement(tag));
  const viewer = make('dialog', document.body);
  viewer.className = 'viewer';
  const picture = make('img', viewer);
  picture.width = 800;
  picture.height = 480;
  const bar = make('div', viewer);
  bar.className = 'bar';
  const caption = make('p', bar);
  const back = make('button', bar);
  const next = make('button', bar);
  const close = make('button', bar);
  for (const button of [back, next, close]) button.type = 'button';
  let group = [];
  let at = 0;

  function showShot(index) {
    at = (index + group.length) % group.length;
    const link = group[at];
    picture.src = link.href;
    picture.alt = link.querySelector('img').alt;
    caption.textContent = link.textContent.trim();
    make('small', caption).textContent = `${at + 1} / ${group.length}`;
  }

  for (const link of shots) {
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;   // a new tab was asked for
      event.preventDefault();
      const text = words[document.documentElement.lang] ?? words.en;
      back.textContent = text.back;
      next.textContent = text.next;
      close.textContent = text.close;
      group = [...link.closest('main').querySelectorAll('.shots a')];   // the pictures of the language on screen
      showShot(group.indexOf(link));
      viewer.showModal();
      close.focus();
    });
  }
  back.addEventListener('click', () => showShot(at - 1));
  next.addEventListener('click', () => showShot(at + 1));
  picture.addEventListener('click', () => showShot(at + 1));
  close.addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', (event) => { if (event.target === viewer) viewer.close(); });   // the dimmed page around
  viewer.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') showShot(at - 1);
    if (event.key === 'ArrowRight') showShot(at + 1);
  });
}
