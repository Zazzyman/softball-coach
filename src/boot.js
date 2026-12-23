// Runs before the app. If a part of the app does not arrive, on a weak signal
// for one, it tries once more by itself and then says so.
addEventListener('error', ({ target }) => {
  if (target?.tagName !== 'SCRIPT') return;
  const key = 'softball-again';
  let tried = true;
  try { tried = !!sessionStorage.getItem(key); sessionStorage.setItem(key, '1'); } catch { /* then without a second try */ }
  if (!tried) { setTimeout(() => location.reload(), 1500); return; }
  try { sessionStorage.removeItem(key); } catch { /* nothing to clear */ }
  const button = document.createElement('button');
  button.className = 'main';
  button.textContent = 'Try again';
  button.onclick = () => location.reload();
  const text = document.createElement('p');
  text.textContent = 'Softball coach did not load all the way. Check your connection.';
  document.querySelector('.boot')?.replaceChildren(text, button);
}, true);
