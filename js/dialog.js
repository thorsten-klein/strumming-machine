// In-page dialogs. Use these instead of alert() / confirm().
// Both return a Promise. Escape cancels, Enter confirms.

const modal = document.getElementById('dialogModal');
const titleEl = document.getElementById('dialogTitle');
const textEl = document.getElementById('dialogText');
const okBtn = document.getElementById('dialogOk');
const cancelBtn = document.getElementById('dialogCancel');
const closeBtn = document.getElementById('dialogClose');

let finish = null;

function close(result) {
  if (!finish) return;
  const done = finish;
  finish = null;
  modal.classList.add('hidden');
  done(result);
}

okBtn.addEventListener('click', () => close(true));
cancelBtn.addEventListener('click', () => close(false));
closeBtn.addEventListener('click', () => close(false));
modal.addEventListener('click', (e) => { if (e.target === modal) close(false); });
document.addEventListener('keydown', (e) => {
  if (!finish) return;
  if (e.key === 'Escape') { close(false); e.preventDefault(); e.stopPropagation(); }
  else if (e.key === 'Enter') { close(true); e.preventDefault(); e.stopPropagation(); }
}, true);

function open({ title, text, okLabel, cancelLabel }) {
  close(false);
  titleEl.textContent = title;
  textEl.textContent = text;
  okBtn.textContent = okLabel;
  cancelBtn.textContent = cancelLabel || '';
  cancelBtn.classList.toggle('hidden', !cancelLabel);
  modal.classList.remove('hidden');
  okBtn.focus();
  return new Promise((resolve) => { finish = resolve; });
}

// Show a message with one OK button.
export function showMessage(title, text) {
  return open({ title, text, okLabel: 'OK' }).then(() => undefined);
}

// Ask a yes/no question. Resolves to true if confirmed.
export function showConfirm(title, text, okLabel = 'OK') {
  return open({ title, text, okLabel, cancelLabel: 'Cancel' });
}
