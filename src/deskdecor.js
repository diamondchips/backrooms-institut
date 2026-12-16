// Ausstattung des Schreibtischs (desk.js): Lampe (an/aus), Uhr mit Spielzeit, Kaffeetasse (Schluck nehmen),
// Ablage EINGANG (neue Papiere kommen hier an) und AUSGANG (Erledigtes landet hier, Stapel waechst pro Tag).
// Reine Stimmung, keine Spielwerte. Pixel-Art auf kleinen Canvas, per CSS hochskaliert.
import { company, clock } from './company.js';
import { sfx } from './sound.js';
import { INK, r, box, disc } from './actiongames.js';

const pix = (cls, w, h, s, tip) => {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h; cv.className = `decor ${cls}`;
  cv.style.width = `${w * s}px`; cv.style.height = `${h * s}px`;
  if (tip) cv.dataset.tip = tip;
  return cv;
};
const line = (g, c, x0, y0, x1, y1, t = 2) => {   // dicke Pixel-Linie (Lampenarm)
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) r(g, c, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, t, t);
};

export function addDecor(root) {
  let on = true, sips = 4, cupDay = company.day, done = 0, doneDay = company.day;

  // ---------- Lampe: schwarze Gelenklampe, Licht faellt nach unten links ----------
  const lamp = pix('lamp', 40, 48, 3, 'Schreibtischlampe: an/aus');
  const light = document.createElement('div');
  light.className = 'desk-light';
  const drawLamp = () => {
    const g = lamp.getContext('2d');
    g.clearRect(0, 0, 40, 48);
    box(g, '#2a2a2e', 18, 42, 18, 5); r(g, '#44444a', 18, 42, 18, 1);                 // Fuss
    line(g, INK, 27, 42, 31, 22, 3); line(g, '#3a3a40', 27, 42, 31, 22, 2);             // unterer Arm
    line(g, INK, 31, 22, 14, 10, 3); line(g, '#3a3a40', 31, 22, 14, 10, 2);             // oberer Arm
    disc(g, '#55555c', 31, 22, 2);                                                      // Gelenk
    box(g, '#2e5a3a', 4, 8, 14, 7); box(g, '#2e5a3a', 2, 14, 16, 4); r(g, '#3e7a4e', 4, 8, 14, 1);   // Schirm
    r(g, on ? '#fff2b0' : '#6a6a5a', 4, 18, 12, 2);                                     // Gluehbirne
    if (on) r(g, 'rgba(255,240,170,0.35)', 0, 20, 18, 4);
  };
  lamp.onclick = () => { on = !on; sfx.lamp(); drawLamp(); light.classList.toggle('off', !on); };

  // ---------- Uhr: kleine Tischuhr, Zeiger nach Spielzeit ----------
  const watch = pix('clock', 26, 30, 3, 'Uhrzeit im Institut');
  let shown = '';
  const drawClock = () => {
    const t = clock();
    if (t === shown) return;
    shown = t;
    const [h, m] = t.split(':').map(Number), g = watch.getContext('2d');
    g.clearRect(0, 0, 26, 30);
    box(g, '#5a4430', 5, 25, 16, 4);                                                    // Sockel
    disc(g, '#8a6a3a', 13, 13, 11); disc(g, '#f2ecd8', 13, 13, 9);
    for (let i = 0; i < 12; i += 3) { const a = i / 12 * Math.PI * 2; r(g, INK, 13 + Math.sin(a) * 8 - 0.5, 13 - Math.cos(a) * 8 - 0.5, 1, 1); }
    const hand = (a, len, c) => { for (let k = 0; k <= len; k++) r(g, c, 13 + Math.sin(a) * k - 0.5, 13 - Math.cos(a) * k - 0.5, 1, 1); };
    hand(((h % 12) + m / 60) / 12 * Math.PI * 2, 5, INK);
    hand(m / 60 * Math.PI * 2, 7, '#a03028');
  };

  // ---------- Kaffeetasse: dampft, 4 Schluck, morgens wieder voll ----------
  const cup = pix('cup', 24, 26, 3, 'Kaffee: Schluck nehmen');
  const drawCup = now => {
    if (company.day !== cupDay) { cupDay = company.day; sips = 4; }
    const g = cup.getContext('2d');
    g.clearRect(0, 0, 24, 26);
    if (sips) for (let k = 0; k < 3; k++) {                                            // Dampf steigt und schwankt
      const y = 10 - ((now / 90 + k * 4) % 10), x = 7 + k * 3 + Math.round(Math.sin(now / 300 + k) * 1.5);
      r(g, 'rgba(240,240,240,0.5)', x, y, 1, 2);
    }
    box(g, '#e8e4d8', 4, 12, 13, 12); r(g, '#f8f6ee', 4, 12, 13, 2);                   // Becher
    box(g, '#e8e4d8', 17, 15, 3, 1); box(g, '#e8e4d8', 19, 15, 1, 6); box(g, '#e8e4d8', 17, 20, 3, 1);   // Henkel
    r(g, sips ? '#3a2014' : '#8a6a4a', 5, 12, 11, 1);                                    // Kaffee bzw. leerer Rand
    r(g, '#2a6a8a', 7, 16, 7, 4); r(g, '#f8f6ee', 9, 17, 3, 2);                         // Institutslogo
  };
  cup.onclick = () => {
    if (!sips) { sfx.click(); return; }
    sips--; sfx.sip();
  };

  // ---------- Ablagen ----------
  const tray = (cls, label) => {
    const el = document.createElement('div');
    el.className = `tray ${cls}`;
    el.innerHTML = `<div class="pile"></div><span>${label}</span>`;
    return el;
  };
  const inbox = tray('in', 'EINGANG'), outbox = tray('out', 'AUSGANG');
  const pile = outbox.querySelector('.pile'), inPile = inbox.querySelector('.pile');
  const drawPile = () => {
    if (company.day !== doneDay) { doneDay = company.day; done = 0; }
    pile.style.height = `${Math.min(done, 12) * 3}px`;
    outbox.dataset.tip = `Heute erledigt: ${done}`;
    const open = company.inbox.filter(d => !d.fixed).length;   // Eingang: so hoch wie noch offen
    inPile.style.height = `${Math.min(open, 12) * 3}px`;
    inbox.dataset.tip = `Offen: ${open}`;
  };

  root.append(light, lamp, watch, cup, inbox, outbox);
  drawLamp(); drawClock(); drawCup(0); drawPile();

  return {
    // neue Papiere rutschen aus dem Eingang auf den Tisch (leicht versetzt)
    inAt(i) { return { x: 240 + (i % 5) * 36, y: 90 + (i % 5) * 30 }; },
    // erledigtes Papier fliegt in den Ausgang und verschwindet; weggeworfenes wird nur ausgeblendet
    file(el, trash) {
      el.style.pointerEvents = 'none';
      el.classList.add(trash ? 'gone' : 'filed');
      if (!trash) {
        el.style.left = `${outbox.offsetLeft + outbox.offsetWidth / 2 - el.offsetWidth / 2}px`;
        el.style.top = `${outbox.offsetTop - el.offsetHeight / 2 + 20}px`;
        setTimeout(() => { done++; drawPile(); sfx.paper(); }, 350);
      }
      setTimeout(() => el.remove(), 400);
    },
    tick(now) { drawClock(); drawCup(now); drawPile(); },
  };
}
