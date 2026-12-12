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
