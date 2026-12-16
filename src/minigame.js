// Gemeinsames Minigame-Fenster ueber dem Spiel (Feld-Tasks in fieldgame.js, Welt-Aktionen in actiongames.js). Das Spiel laeuft weiter.
// openGame(make, { alive, done, filter, anchor }): make({ help, ctl, end }) liefert { down?, up?, wheel?, update(dt, maus), draw(g, maus), view? }.
// view = [x, y, w, h]: nur dieser Ausschnitt der 320x240-Flaeche wird gezeigt (Koordinaten im Spiel bleiben gleich).
// end(Ergebnis) schliesst kurz danach und ruft done(Ergebnis); Abbrechen/Esc oder alive() false = done(null).
// filter(g, t) malt nach jedem Bild drueber (z. B. Helmkamera-Rauschen).
// anchor() = Element (Personal-Fenster unten): dann halb durchsichtig direkt darueber statt gross in der Mitte.
export const W = 320, H = 240;
let close = null;   // Schliessen des offenen Fensters (hoechstens eins gleichzeitig)

export function openGame(make, { alive = () => true, done = () => {}, filter, anchor } = {}) {
  close?.(null);
  const root = document.createElement('div');
  root.id = 'fg';
  if (anchor) root.className = 'docked';
  root.innerHTML = `<div class="fg-box"><canvas width="${W}" height="${H}"></canvas>
    <div class="fg-bar"><span class="fg-help"></span><span class="fg-ctl"></span><button class="fg-x">${anchor ? '✕' : 'Abbrechen (Esc)'}</button></div></div>`;
  document.body.append(root);
  const box = root.querySelector('.fg-box'), cv = root.querySelector('canvas'), g = cv.getContext('2d'), help = root.querySelector('.fg-help'), ctl = root.querySelector('.fg-ctl');
  let result = null;   // gesetzt = fertig, Eingaben zaehlen nicht mehr
  const end = r => { if (result || close !== shut) return; result = r; setTimeout(() => shut(r), 250); };
  const game = make({ help, ctl, end });
  const [vx, vy, vw, vh] = game.view ?? [0, 0, W, H];
  cv.width = vw; cv.height = vh;
  const mouse = { x: W / 2, y: H / 2, down: false };
  const at = ev => { const r = cv.getBoundingClientRect(); mouse.x = vx + (ev.clientX - r.left) / r.width * vw; mouse.y = vy + (ev.clientY - r.top) / r.height * vh; };
  cv.onpointermove = ev => at(ev);
  cv.onpointerdown = ev => { at(ev); mouse.down = true; if (!result) game.down?.(mouse); };
  cv.onwheel = ev => { ev.preventDefault(); if (!result) game.wheel?.(Math.sign(ev.deltaY)); };
  root.querySelector('.fg-x').onclick = () => shut(null);
  addEventListener('pointermove', at);   // auch ausserhalb des Bildes weiterziehen (Teil ueber den Rand hinaus)
  addEventListener('pointerup', up);
  addEventListener('keydown', key, true);
  function up() { if (mouse.down) { mouse.down = false; if (!result) game.up?.(mouse); } }
  function key(ev) { if (ev.key === 'Escape') { ev.stopImmediatePropagation(); shut(null); } }
  function shut(r) {
    if (close !== shut) return;
    close = null;
    root.remove();
    removeEventListener('pointermove', at); removeEventListener('pointerup', up); removeEventListener('keydown', key, true);
    done(r);
  }
  close = shut;
  let last = performance.now();
  (function frame(now) {
    if (close !== shut) return;
    if (!result && !alive()) return shut(null);
    const a = anchor?.();   // ueber dem Anker halten (Fenster kann auf/zu gehen, daher jedes Bild suchen)
    if (a) {
      const p = a.getBoundingClientRect(), w = box.offsetWidth;
      box.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, p.left + p.width / 2 - w / 2))}px`;
      box.style.bottom = `${innerHeight - p.top + 10}px`;
    }
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!result) game.update(dt, mouse);
    g.setTransform(1, 0, 0, 1, -vx, -vy);
    g.clearRect(vx, vy, vw, vh);
    game.draw(g, mouse);
    filter?.(g, now / 1000);
    requestAnimationFrame(frame);
  })(last);
}
