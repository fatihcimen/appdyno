/** What every page outside the docs does with a click: copy a command, switch the look, open the menu. */

const copyFrom = (button: HTMLButtonElement) => {
  const said = button.parentElement?.querySelector<HTMLElement>('[data-said]');
  const words = button.textContent ?? '';
  const done = () => {
    button.textContent = button.dataset['copied'] ?? words;
    button.dataset['done'] = '';
    if (said) said.textContent = button.dataset['copied'] ?? '';
    setTimeout(() => {
      button.textContent = words;
      delete button.dataset['done'];
      if (said) said.textContent = '';
    }, 1600);
  };
  // with no clipboard to write to, the command is selected for the person to copy
  const select = () => {
    const code = button.parentElement?.querySelector('code');
    if (!code) return;
    const range = document.createRange();
    range.selectNodeContents(code);
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(range);
  };
  if (navigator.clipboard)
    navigator.clipboard.writeText(button.dataset['copy'] ?? '').then(done, select);
  else select();
};

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  const copy = target?.closest<HTMLButtonElement>('[data-copy]');
  if (copy) copyFrom(copy);

  // the switch turns the page to the other look and keeps the choice where the docs keep theirs
  if (target?.closest('[data-theme-switch]')) {
    const root = document.documentElement;
    const dark = root.dataset['theme']
      ? root.dataset['theme'] === 'dark'
      : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset['theme'] = dark ? 'light' : 'dark';
    try {
      localStorage.setItem('starlight-theme', root.dataset['theme']);
    } catch {
      // nothing to keep it in: the page still turns
    }
  }

  const menu = target?.closest<HTMLButtonElement>('[data-menu]');
  const nav = document.getElementById('site-nav');
  if (menu && nav) {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(open));
    nav.dataset['open'] = String(open);
  }
});

// Escape closes the menu and gives the button back its focus
document.addEventListener('keydown', (event) => {
  const menu = document.querySelector<HTMLButtonElement>('[data-menu][aria-expanded="true"]');
  if (event.key !== 'Escape' || !menu) return;
  menu.click();
  menu.focus();
});
