// Shows the texts of a page in the chosen language before the browser draws them. The pages carry Russian in
// plain sight, and the modules run only after the whole page is read: without this it flashes at every opening.
// A classic script in the head. The choice is the one of initialLanguage() in i18n.js, which a test compares.
(() => {
  const available = ['ru', 'en', 'pl', 'uk'];   // German is off for now, see PAUSED in i18n.js
  let lang = '';
  try { lang = localStorage.getItem('lang') || ''; } catch { /* storage may be unavailable */ }
  if (!lang) lang = (navigator.language || '').toLowerCase().slice(0, 2);
  if (!available.includes(lang)) lang = 'en';
  document.documentElement.lang = lang;
  const apply = (node) => {
    if (node.dataset.in) node.hidden = node.dataset.in !== lang;
    if (node.dataset.lang) node.setAttribute('aria-pressed', String(node.dataset.lang === lang));
  };
  // called for each part of the page as it is read, before that part is drawn
  const observer = new MutationObserver((changes) => {
    for (const change of changes) for (const node of change.addedNodes) {
      if (node.nodeType !== 1) continue;
      apply(node);
      node.querySelectorAll('[data-in], [data-lang]').forEach(apply);
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', () => observer.disconnect());
})();
