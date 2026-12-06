const button = document.getElementById('desktop-update');

if (window.gspecUpdates) {
  window.gspecUpdates.watch((tag) => {
    button.hidden = !tag;
    button.textContent = tag ? `${tag} 업데이트` : '';
  });
  button.addEventListener('click', () => window.gspecUpdates.open());
}
