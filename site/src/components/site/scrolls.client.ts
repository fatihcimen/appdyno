/**
 * What is wider than its place scrolls by itself, and while it does, the keyboard can stop on it: `data-scrolls` is the
 * name it has then. What fits is no stop at all. A group and no region: a page of the docs may have twenty, and they
 * would be all a screen reader lists of its landmarks.
 */
const sized = new ResizeObserver((entries) => {
  for (const { target } of entries)
    if (target instanceof HTMLElement) {
      const scrolls = target.scrollWidth > target.clientWidth + 1;
      if (scrolls === target.hasAttribute('tabindex')) continue;
      if (scrolls) {
        target.tabIndex = 0;
        target.setAttribute('role', 'group');
        target.setAttribute('aria-label', target.dataset['scrolls'] ?? '');
      } else for (const name of ['tabindex', 'role', 'aria-label']) target.removeAttribute(name);
    }
});
for (const it of document.querySelectorAll('[data-scrolls]')) sized.observe(it);
