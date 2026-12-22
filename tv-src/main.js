import { spust } from './hra.js';

function start() {
  try { spust(); } catch (e) {
    console.error(e);
    const m = document.getElementById('msg');
    if (m) { m.style.display = 'block'; m.textContent = 'Chyba při startu hry: ' + (e && e.message ? e.message : e); }
  }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
