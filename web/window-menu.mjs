const menu = document.getElementById('window-menu');
const desktop = window.gspecWindowMenu;

if (desktop) {
  const items = await desktop.items();
  let open = false;
  for (const { id, label } of items) {
    const button = document.createElement('button');
    button.className = 'button subtle';
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', async () => {
      if (open) return;
      open = true;
      button.setAttribute('aria-expanded', 'true');
      const { left, bottom } = button.getBoundingClientRect();
      try { await desktop.open(id, left, bottom); }
      finally {
        open = false;
        button.setAttribute('aria-expanded', 'false');
      }
    });
    menu.append(button);
  }
  menu.hidden = items.length === 0;
}
