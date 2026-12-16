// Spielstaende und Karten zusaetzlich als save.json im Projektordner (serve.ps1), damit sie
// nicht vom Port oder Browser abhaengen. Datei gewinnt beim Start; nur lokal Vorhandenes kommt dazu.
const URL = '/save.json';
const dump = () => JSON.stringify(Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
let timer = 0;
const push = () => { clearTimeout(timer); timer = setTimeout(() => fetch(URL, { method: 'PUT', body: dump() }).catch(() => {}), 300); };

for (const name of ['setItem', 'removeItem']) {
  const orig = Storage.prototype[name];
  Storage.prototype[name] = function (...a) { orig.apply(this, a); if (this === localStorage) push(); };
}

try {
  const file = await (await fetch(URL, { cache: 'no-store' })).json();
  const localOnly = Object.keys(localStorage).some(k => !(k in file));
  for (const [k, v] of Object.entries(file)) if (localStorage.getItem(k) !== v) localStorage.setItem(k, v);
  if (localOnly) push();
} catch { push(); }   // noch keine Datei (oder kein serve.ps1): jetzige Daten anlegen
// shortcut: Loeschen auf Port A kommt zurueck, wenn Port B den Schluessel noch lokal hat; reicht fuer einen Spieler.
