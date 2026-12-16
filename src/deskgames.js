// Schreibtisch-Minigames zum Anfassen (Aufbau wie papers.js), je ein Anlass im Spiel:
// funk: waehrend einer Expedition kommt ein Funkspruch – am Feldfunkgeraet den wandernden Sender halten (main.js exploreTick)
import { company, earn, docKind } from './company.js';
import { monsters } from './bacteria.js';
import { sfx } from './sound.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Canvas-Koordinaten aus einem Zeiger-Ereignis
const local = (cv, ev) => { const r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) / r.width * cv.width, y: (ev.clientY - r.top) / r.height * cv.height }; };
// rAF-Schleife, solange das Papier auf dem Tisch liegt
function loop(el, f) {
  let last = performance.now();
  const frame = now => { if (!el.isConnected) return; f(Math.min(0.1, (now - last) / 1000), now / 1000); last = now; requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
}
const byName = n => company.staff.find(e => e.name === n);
const hold = cv => { cv.addEventListener('pointerdown', ev => ev.stopPropagation()); cv.oncontextmenu = ev => ev.preventDefault(); };   // nicht das Papier mitziehen

// ---------- Funkspruch: Feldfunkgeraet auf dem Tisch. Grossen Drehknopf ziehen (oder Mausrad) und den Sender halten –
// er wandert. Der Spruch kommt Wort fuer Wort; was bei gutem Empfang ankommt, steht lesbar auf dem Notizblock, der Rest wird Gekritzel.
const MSGS = ['HIER TEAM DREI. LICHT FLACKERT. WIR GEHEN WEITER.', 'NICHT DEM SUMMEN FOLGEN. ES IST NICHT DAS LICHT.', 'WIR HOEREN ES IN DEN WAENDEN. BITTE MELDEN.',
  'ES FOLGT DEM LAERM. LEISE BLEIBEN.', 'WER SPRICHT DA? WIR SIND NUR ZU DRITT.', 'DER GANG WAR GESTERN NOCH NICHT DA.', 'KOORDINATEN STIMMEN NICHT MEHR. KOMPASS DREHT.'];
const DIRS = ['rechts', 'rechts unten', 'unten', 'links unten', 'links', 'links oben', 'oben', 'rechts oben'];
const WORD_T = 0.6, GOOD_RX = 0.55;   // Sekunden pro Wort; ab diesem Empfang wird ein Wort lesbar mitgeschrieben
const KNOB = { x: 52, y: 106, r: 22 };
function radioDoc(name, cb) {
  const W = 300, H = 150, words = MSGS[Math.floor(Math.random() * MSGS.length)].split(' '), base = 25 + Math.random() * 50;
  let f = base > 50 ? 15 : 85, rx = 0, turn = 0, grab = null, touched = false, t0 = null, heard = [], given = false, needle = 0;
  const box = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  return {
    title: 'Funkspruch', cls: 'game', cb,
    render(el, done) {
      el.innerHTML = `<h3>Funkspruch · Kanal 7</h3><p class="small">${name} funkt aus den Backrooms. Drehknopf ziehen (oder Mausrad), bis die Nadel ausschlägt. Dann den wandernden Sender halten – was gut ankommt, wird mitgeschrieben.</p><canvas width="${W}" height="${H}"></canvas>`;
      const cv = el.querySelector('canvas'), g = cv.getContext('2d');
      hold(cv);
      const ang = p => Math.atan2(p.y - KNOB.y, p.x - KNOB.x);
      const tune = d => { f = clamp(f + d, 0, 100); turn += d / 8; touched = true; };
      cv.onpointerdown = ev => { const p = local(cv, ev); if (Math.hypot(p.x - KNOB.x, p.y - KNOB.y) < KNOB.r + 6) { grab = ang(p); cv.setPointerCapture(ev.pointerId); } };
      cv.onpointermove = ev => { if (grab === null) return; const a = ang(local(cv, ev)); let d = a - grab; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; grab = a; tune(d * 8); };
      cv.onpointerup = () => { grab = null; };
      cv.onwheel = ev => { ev.preventDefault(); tune(-Math.sign(ev.deltaY) * 1.5); };
      loop(el, (dt, t) => {
        const target = base + Math.sin(t * 0.3) * 8 + Math.sin(t * 0.9) * 2.5;
        rx = clamp(1 - Math.abs(f - target) / 14, 0, 1);
        if (rx >= GOOD_RX) t0 ??= t;   // Sender gefunden: erst jetzt beginnt der Spruch
        needle += (rx + (Math.random() - 0.5) * 0.08 - needle) * Math.min(1, dt * 8);
        const n = t0 === null ? 0 : Math.min(words.length, Math.floor((t - t0) / WORD_T));
        while (heard.length < n) heard.push(rx >= GOOD_RX);
        if (touched && n < words.length) sfx.static((1 - rx) * 0.5);
        if (!given && n === words.length) { given = true; setTimeout(() => done(heard.filter(Boolean).length / words.length), 900); }
        // Geraet: olivgruenes Gehaeuse, Skalenfenster, Signalmesser, Lautsprecher, Drehknopf
        box(g, '#d8d0b4', 0, 0, W, H);
        box(g, '#2a2a1e', 4, 4, 192, 142); box(g, '#5a6040', 6, 6, 188, 138); box(g, '#4c5236', 6, 138, 188, 6);
        box(g, '#16140f', 14, 14, 172, 30); box(g, '#e8dca0', 16, 16, 168, 26);   // Skala
        g.fillStyle = '#3a3428'; g.font = '7px monospace'; g.textBaseline = 'top';
        for (let k = 0; k <= 10; k++) { box(g, '#3a3428', 20 + k * 16, 16, 1, k % 5 ? 5 : 9); if (!(k % 2)) g.fillText(String(20 + k * 6), 16 + k * 16, 30); }
        box(g, '#c0281c', Math.round(20 + f / 100 * 160), 16, 2, 26);   // Zeiger
        box(g, '#16140f', 96, 54, 88, 44); box(g, '#e8dca0', 98, 56, 84, 40);   // Signalmesser
        g.fillStyle = '#3a3428'; g.fillText('SIGNAL', 101, 58);
        box(g, '#4f9a35', 150, 58, 30, 3);
        g.strokeStyle = '#16140f'; g.lineWidth = 1.5; g.beginPath();
        const na = Math.PI * (0.85 - 0.7 * needle);   // Ausschlag von links nach rechts
        g.moveTo(140, 94); g.lineTo(140 + Math.cos(na) * 34, 94 - Math.sin(na) * 34); g.stroke();
        for (let y = 106; y < 134; y += 4) for (let x = 100; x < 182; x += 4) box(g, '#2e321f', x, y, 2, 2);   // Lautsprecher
        const on = t0 !== null && n < words.length;
        box(g, on && t % 0.6 < 0.3 ? '#ff5a40' : '#5a2018', 176, 6 + 2, 6, 4);   // Empfangslampe
        box(g, '#16140f', KNOB.x - KNOB.r - 2, KNOB.y - KNOB.r - 2, (KNOB.r + 2) * 2, (KNOB.r + 2) * 2);
        g.fillStyle = '#2c2c26'; g.beginPath(); g.arc(KNOB.x, KNOB.y, KNOB.r, 0, 7); g.fill();
        g.fillStyle = '#3e3e36'; g.beginPath(); g.arc(KNOB.x, KNOB.y, KNOB.r - 6, 0, 7); g.fill();
        box(g, '#e8dca0', Math.round(KNOB.x + Math.cos(turn) * 14) - 2, Math.round(KNOB.y + Math.sin(turn) * 14) - 2, 4, 4);   // Markierung dreht mit
        g.fillStyle = '#e8dca0'; g.fillText('FREQ', KNOB.x - 8, KNOB.y + KNOB.r + 4);
        if (!touched) { g.fillStyle = '#e8dca0'; g.fillText('← drehen', 78, 102); }
        // Notizblock mit Mitschrift
        box(g, '#c8c0a4', 203, 9, 92, 136); box(g, '#f4efd8', 202, 6, 92, 136);
        for (let y = 22; y < 140; y += 10) box(g, '#bcd0e0', 204, y, 88, 1);
        box(g, '#c0281c', 214, 6, 1, 136);
        g.font = '8px monospace'; let x = 218, y = 14;
        heard.forEach((ok, i) => {
          const w = words[i], ww = g.measureText(w + ' ').width;
          if (x + ww > 292) { x = 218; y += 10; }
          if (ok) { g.fillStyle = '#28284a'; g.fillText(w, x, y); }
          else { g.strokeStyle = '#6a6a80'; g.lineWidth = 1; g.beginPath(); for (let k = 0; k < w.length * 4.8; k += 3) g.lineTo(x + k, y + 4 + (k % 6 ? -2 : 2)); g.stroke(); }
          x += ww;
        });
      });
    },
  };
}
docKind('funk', name => radioDoc(name, q => {
  if (q < 0.7) return company.notify('Funkspruch nur halb verstanden – nichts Brauchbares.', 'warn');
  earn(0, 10);
  const e = byName(name), m = e?.room && monsters.filter(m => m.room === e.room).sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y))[0];
  if (!m) return company.notify('Funk entschlüsselt (+10 XP): keine Bewegung in der Nähe.', 'good');
  const dx = m.x - e.x, dy = m.y - e.y, a = Math.atan2((dx + dy) / 2, dx - dy);   // Richtung auf dem Bildschirm (isometrisch)
  company.notify(`Funk entschlüsselt (+10 XP): Bewegung etwa ${Math.round(Math.hypot(dx, dy) * 2)} m ${DIRS[(Math.round(a / (Math.PI / 4)) + 8) % 8]} von ${name}.`, 'warn');
}));

