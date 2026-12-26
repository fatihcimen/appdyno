/**
 * What the docs' own components leave for a screen reader to trip on. The search button is named by the word it shows,
 * which `docs.css` keeps for a reader where a narrow window has no room for it; the keys drawn beside it are said by
 * `aria-keyshortcuts` already, and are no part of its name. A block of code that scrolls becomes a landmark without a
 * name, one for each block of the page: a group with a name is as reachable, and is no landmark.
 */
for (const button of document.querySelectorAll('[data-open-modal]')) {
  const word = button.querySelector(':scope > span');
  if (!word?.textContent) continue;
  button.querySelector(':scope > kbd')?.setAttribute('aria-hidden', 'true');
  word.removeAttribute('aria-hidden');
  button.removeAttribute('aria-label');
}

const codeName = document.documentElement.lang === 'tr' ? 'Kod' : 'Code';
const named = (code: Element) => {
  const role = code.getAttribute('role');
  if (role === 'region') {
    code.setAttribute('aria-label', codeName);
    code.setAttribute('role', 'group');
  } else if (role === null) code.removeAttribute('aria-label');
};
const given = new MutationObserver((changes) => {
  for (const { target } of changes) if (target instanceof Element) named(target);
});
for (const code of document.querySelectorAll('.expressive-code pre')) {
  named(code);
  given.observe(code, { attributeFilter: ['role'] });
}
