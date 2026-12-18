// Text pages carry both languages; the buttons show one. The choice is shared with the flasher page.
import { initialLanguage, rememberLanguage } from './i18n.js';
import { countVisit } from './stats.js';

function show(lang) {
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll('[data-in]')) node.hidden = node.dataset.in !== lang;
  for (const button of document.querySelectorAll('[data-lang]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  }
}

for (const button of document.querySelectorAll('[data-lang]')) {
  button.addEventListener('click', () => { rememberLanguage(button.dataset.lang); show(button.dataset.lang); });
}
show(initialLanguage());
countVisit();
if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();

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
