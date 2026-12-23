// Language: Indonesian or English. Default follows the device (id* → Indonesian, anything else → English);
// the settings choice is stored in localStorage.lang. Chosen once at load: switching reloads the page.

export const LANGS = { en: 'English', id: 'Bahasa Indonesia' };

export const LANG = (() => {
  const saved = localStorage.lang;
  if (saved in LANGS) return saved;
  const dev = (navigator.languages?.[0] ?? navigator.language ?? 'en').toLowerCase();
  return dev.startsWith('id') || dev.startsWith('ms') ? 'id' : 'en';
})();

/** The string for the current language: t('Indonesian', 'English'). */
export const t = (id, en) => (LANG === 'id' ? id : en);

/** Static HTML is written in Indonesian; elements with data-en get their English text when LANG is en. */
export function translatePage(root = document) {
  document.documentElement.lang = LANG;
  if (LANG !== 'en') return;
  for (const el of root.querySelectorAll('[data-en]')) el.innerHTML = el.dataset.en;
  for (const el of root.querySelectorAll('[data-en-title]')) el.title = el.dataset.enTitle;
  for (const el of root.querySelectorAll('[data-en-placeholder]')) el.placeholder = el.dataset.enPlaceholder;
  for (const el of root.querySelectorAll('[data-en-label]')) el.setAttribute('aria-label', el.dataset.enLabel);
}

export function setLang(lang) {
  localStorage.lang = lang;
  location.reload();
}
