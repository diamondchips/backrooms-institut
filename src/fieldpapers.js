// Schreibtisch-Mappen der Forschungsauftraege (fieldtasks.js), Aufbau wie papers.js:
// Foto in der Dunkelkammer entwickeln und auswerten, Vermisstenbericht als Pinnwand. Beides unterschreiben und stempeln.
import { company } from './company.js';
import { SIGN, stampWith, choose } from './papers.js';
import { sfx } from './sound.js';
import { Player } from './player.js';
import { Bacteria } from './bacteria.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const shuffle = a => a.map(v => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
let photoNo = 1;

// Foto aus dem Feld, als Dunkelkammer: das Papier liegt weiss im Entwickler. Gedrueckt halten = das Bild kommt,
// loslassen + "Fixierbad" = so bleibt es. Zu kurz = blass, zu lang = schwarz – die Gestalt ist dann kaum zu sehen.
// Danach die Gestalt einkreisen, unterschreiben, stempeln. Je schlechter die Aufnahme war (score), desto blasser die Gestalt.
// cb(true) = Gestalt eingekreist.
const DEV_RATE = 0.28;   // Belichtung pro Sekunde; 1 = genau richtig (also gut 3,5 s halten)
export function photoDoc(score, cb) {
  const W = 160, H = 120, no = photoNo++;
  const spots = shuffle([0.2, 0.5, 0.8]).map(x => ({ x: x * W + rnd(-10, 10), y: rnd(34, 56) }));
  const [fig, stain, shadow] = spots;
  let mark = null, dev = 0, fixed = false;
  return {
    title: `Foto ${no}`, cls: 'form fieldphoto', cb,
    render(el) {
      el.innerHTML = `<h3>Foto ${no} · Dunkelkammer</h3>
        <div class="darkroom"><canvas width="${W}" height="${H}"></canvas><span class="osd">ENTWICKLER</span></div>
        <div class="deck"><button class="fix" data-tip="Ins Fixierbad – danach ändert sich das Bild nicht mehr">Fixierbad</button><span class="dev"></span></div>
        <p class="small">Papier im Entwickler gedrückt halten, bis das Bild kräftig ist – nicht zu lange, sonst wird es schwarz. Dann Fixierbad, die Gestalt einkreisen (Flecken und Schatten zählen nicht), unterschreiben, stempeln.</p>${SIGN}`;
      const cv = el.querySelector('canvas'), g = cv.getContext('2d'), tray = el.querySelector('.darkroom'), meter = el.querySelector('.dev');
      const base = document.createElement('canvas'); base.width = W; base.height = H;
      const b = base.getContext('2d');
      {
        const g = b;
        g.fillStyle = '#c9b45a'; g.fillRect(0, 0, W, H);
        g.fillStyle = '#bba64c'; for (let x = 3; x < W; x += 9) g.fillRect(x, 0, 1, H * 0.72);
        g.fillStyle = '#8a7a44'; g.fillRect(0, H * 0.72, W, H);
        g.fillStyle = 'rgba(120,95,40,0.55)'; g.beginPath(); g.ellipse(stain.x, stain.y - 8, 7, 10, 0, 0, 7); g.fill();   // Wasserfleck
        g.fillStyle = 'rgba(40,32,14,0.35)'; g.fillRect(shadow.x - 4, shadow.y - 24, 8, 50);                              // Schatten einer Kante
        g.filter = `blur(${((1 - score) * 2.5).toFixed(1)}px)`;
        g.fillStyle = `rgba(20,16,8,${(0.3 + 0.6 * score).toFixed(2)})`;                                                  // Gestalt
        g.fillRect(fig.x - 2, fig.y - 20, 5, 5); g.fillRect(fig.x - 3, fig.y - 15, 7, 20); g.fillRect(fig.x - 3, fig.y + 5, 2, 17); g.fillRect(fig.x + 2, fig.y + 5, 2, 17);
        g.filter = 'none';
        for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(255,255,255,${rnd(0.02, 0.1)})`; g.fillRect(rnd(0, W), rnd(0, H), 1, 1); }   // Korn
      }
      const paint = () => {   // Belichtung: unter 1 weiss ausgewaschen, ueber 1 schwarz zugelaufen
        g.drawImage(base, 0, 0);
        if (dev < 1) { g.fillStyle = `rgba(250,248,240,${(1 - dev) ** 0.7})`; g.fillRect(0, 0, W, H); }
        else { g.fillStyle = `rgba(8,6,4,${Math.min(0.97, (dev - 1) * 1.6)})`; g.fillRect(0, 0, W, H); }
        if (mark) { g.strokeStyle = '#c0281c'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(mark.x, mark.y, 12, 16, 0, 0, 7); g.stroke(); }
        meter.textContent = fixed ? '✓ fixiert' : dev === 0 ? '' : dev < 0.8 ? 'noch blass …' : dev <= 1.2 ? 'jetzt gut!' : 'zu dunkel!';
        tray.classList.toggle('fixed', fixed);
      };
      paint();
      let hold = null;
      const tick = now => {   // solange gedrueckt: entwickeln
        if (!hold || !el.isConnected) return;
        dev = Math.min(2, dev + DEV_RATE * (now - hold) / 1000); hold = now;
        paint(); requestAnimationFrame(tick);
      };
      cv.onpointerdown = ev => {
        ev.stopPropagation();
        if (!fixed) { hold = performance.now(); sfx.click(); return requestAnimationFrame(tick); }
        const r = cv.getBoundingClientRect();
        mark = { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H };
        sfx.pen(); paint();
      };
      cv.onpointerup = cv.onpointerleave = () => { hold = null; };
      el.querySelector('.fix').onclick = () => {
        if (fixed || !dev) return;
        fixed = true; hold = null; sfx.click(); el.querySelector('.osd').textContent = 'FIXIERT · EINKREISEN'; paint();
      };
    },
    tool: (...a) => stampWith('AUSGEWERTET', () => (!fixed ? 'Erst entwickeln und ins Fixierbad.' : !mark ? 'Erst die Auffälligkeit auf dem Foto einkreisen.' : ''),
      () => Math.hypot(mark.x - fig.x, mark.y - fig.y) < 16)(...a),
  };
}

// Vermisstenbericht nach der Leiche, als Pinnwand: die Fundstuecke (Ausweis, Notiz, Fundort) liegen lose unter der Korkwand.
// Jedes auf die Wand ziehen = Nadel rein, roter Faden zur Akte in der Mitte; der Ausweis traegt den Namen in die Akte ein.
// Alles angepinnt = unterschreiben, stempeln. Nichts abzugleichen – cb(true), sobald der Fall an der Wand haengt.
export function reportDoc(found, cb) {
  const who = found.name ? `${found.name}<br><span class="small">Team ${found.team}</span>` : 'Unbekannt';
  const clues = [
    found.name ? ['id', `<b>Ausweis</b><i class="photo"></i>${found.name}`] : ['id', '<b>Kein Ausweis</b><span class="small">nichts bei der Leiche</span>'],
    ...(found.note ? [['note', found.note]] : []),
    ['map', `<b>Fundort</b><i class="x">✕</i><span class="small">Level 0 · Tag ${company.day}</span>`],
  ];
  const pinned = new Set();
  return {
    title: 'Vermisstenbericht', cls: 'form missing', cb,
    render(el) {
      el.innerHTML = `<h3>Vermisstenbericht · Tag ${company.day}</h3>
        <div class="cork"><svg></svg><div class="case"><b>VERMISST</b><span class="who">?</span></div></div>
        <div class="loose">${clues.map(([k, h]) => `<div class="clue ${k}" data-k="${k}">${h}</div>`).join('')}</div>
        <p class="small">Fundstücke an die Wand ziehen. Hängt alles, unterschreiben und stempeln.</p>${SIGN}`;
      const cork = el.querySelector('.cork'), svg = el.querySelector('svg'), kase = el.querySelector('.case');
      const mid = (n, r0) => { const r = n.getBoundingClientRect(); return [(r.left + r.width / 2 - r0.left), (r.top + 4 - r0.top)]; };
      const strings = () => {   // roter Faden von der Akte zu jeder Nadel (in Kork-Pixeln, Wand ist evtl. gedreht – reicht fuers Auge)
        const r0 = cork.getBoundingClientRect(), s = cork.offsetWidth / r0.width, [ax, ay] = mid(kase, r0);
        svg.innerHTML = [...cork.querySelectorAll('.clue')].map(c => { const [x, y] = mid(c, r0); return `<line x1="${ax * s}" y1="${ay * s}" x2="${x * s}" y2="${y * s}"/>`; }).join('');
      };
      el.querySelectorAll('.clue').forEach(c => c.onpointerdown = ev => {
        ev.stopPropagation(); ev.preventDefault();
        const r = c.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
        const ghost = c.cloneNode(true); ghost.classList.add('lift');
        Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, zIndex: 950, pointerEvents: 'none' });
        document.body.append(ghost); c.style.visibility = 'hidden';
        const move = e => { ghost.style.left = `${e.clientX - dx}px`; ghost.style.top = `${e.clientY - dy}px`; };
        const up = e => {
          removeEventListener('pointermove', move); removeEventListener('pointerup', up); ghost.remove(); c.style.visibility = '';
          const k = cork.getBoundingClientRect(), s = cork.offsetWidth / k.width;
          if (e.clientX < k.left || e.clientX > k.right || e.clientY < k.top || e.clientY > k.bottom) return;   // daneben: bleibt liegen
          if (!cork.contains(c)) c.before(Object.assign(document.createElement('i'), { className: 'gap' }));   // Luecke, damit die anderen liegen bleiben
          cork.append(c);
          c.style.left = `${Math.max(0, Math.min(cork.offsetWidth - c.offsetWidth, (e.clientX - dx - k.left) * s))}px`;
          c.style.top = `${Math.max(0, Math.min(cork.offsetHeight - c.offsetHeight, (e.clientY - dy - k.top) * s))}px`;
          c.style.transform = `rotate(${(Math.random() * 8 - 4).toFixed(1)}deg)`;
          pinned.add(c.dataset.k); sfx.click();
          if (c.dataset.k === 'id') kase.querySelector('.who').innerHTML = who;
          strings();
        };
        addEventListener('pointermove', move); addEventListener('pointerup', up);
      });
    },
    tool: (...a) => stampWith('ABGELEGT', () => (pinned.size < clues.length ? 'Erst alle Fundstücke an die Pinnwand.' : ''), () => true)(...a),
  };
}

// Untersuchung der ausgebauten Deckenleuchte (wie im Labor-Teil von „Light and Tile Survey“), Schritt fuer Schritt auf einem Blatt:
// 1. Laenge messen: Massband von Kante zu Kante ziehen. 2. Deckel ab: 4 Schrauben loesen, Abdeckung herunterziehen.
// 3. Reinsehen: jedes Bauteil anklicken = notiert. Dann unterschreiben, stempeln. Nichts abzugleichen – cb(true), wenn alles notiert ist.
export function lampDoc(res, cb) {
  const W = 200, H = 130, L = { x: 22, y: 30, w: 156, h: 70 };   // Leuchte liegt laengs auf dem Labortisch (156 px = 120 cm)
  const CM = 120 / L.w, rows = [];
  const screws = [[L.x + 5, L.y + 5], [L.x + L.w - 5, L.y + 5], [L.x + 5, L.y + L.h - 5], [L.x + L.w - 5, L.y + L.h - 5]].map(([x, y]) => ({ x, y, out: false }));
  const PARTS = [   // [Name, Notiz, x, y, w, h]
    ['Röhre', 'Leuchtstoffröhren (3) – glimmen schwach, ohne Strom', L.x + 12, L.y + 14, L.w - 24, 6],
    ['Vorschaltgerät', 'Vorschaltgerät: verrußt, Typenschild unleserlich', L.x + 50, L.y + 30, 56, 10],
    ['Kabel', 'Anschlusskabel: abgeklemmt, führt nirgendwohin', L.x + L.w - 22, L.y + 30, 14, 10],
    ['Fassung', 'Fassungen: Kontakte blank, keine Brandspuren', L.x + 4, L.y + 28, 6, 14],
  ].map(([name, note, x, y, w, h]) => ({ name, note, x, y, w, h, seen: false }));
  let step = 'messen', tape = null, cover = 0, drag = null, len = 0;
  return {
    title: 'Untersuchung Deckenleuchte', cls: 'form lamplab', cb,
    render(el) {
      el.innerHTML = `<h3>Untersuchung · Deckenleuchte</h3><p class="small">Fundort: Level 0 · Ausbau ${res.loud ? 'mit Sturzschaden' : 'ohne Schaden'}</p>
        <canvas width="${W}" height="${H}"></canvas><p class="step"></p><ul class="log"></ul>${SIGN}`;
      const cv = el.querySelector('canvas'), g = cv.getContext('2d'), stepEl = el.querySelector('.step'), log = el.querySelector('.log');
      const note = t => { rows.push(t); log.innerHTML = rows.map(r => `<li>${r}</li>`).join(''); sfx.pen(); };
      const at = ev => { const r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H }; };
      const paint = () => {
        g.fillStyle = '#7d8a8c'; g.fillRect(0, 0, W, H);   // Labortisch, Schneidematte
        g.fillStyle = '#5f6d6f'; for (let x = 0; x < W; x += 10) g.fillRect(x, 0, 1, H); for (let y = 0; y < H; y += 10) g.fillRect(0, y, W, 1);
        g.fillStyle = '#c8c5ba'; g.fillRect(L.x - 2, L.y - 2, L.w + 4, L.h + 4);   // Blechwanne
        g.fillStyle = '#e8e5da'; g.fillRect(L.x, L.y, L.w, L.h);
        if (step === 'innen' || cover >= 1) {   // Innenleben
          for (const ty of [12, 34, 56]) { g.fillStyle = '#fffbe0'; g.fillRect(L.x + 12, L.y + ty, L.w - 24, 5); g.fillStyle = '#9a9a90'; g.fillRect(L.x + 8, L.y + ty, 4, 5); g.fillRect(L.x + L.w - 12, L.y + ty, 4, 5); }
          g.fillStyle = '#26262a'; g.fillRect(L.x + 50, L.y + 30, 56, 10); g.fillStyle = '#e6c23a'; g.fillRect(L.x + 54, L.y + 32, 12, 6);
          g.fillStyle = '#c02a1c'; g.fillRect(L.x + L.w - 20, L.y + 33, 10, 2); g.fillStyle = '#2a2a2e'; g.fillRect(L.x + L.w - 12, L.y + 31, 4, 6);
          for (const p of PARTS) { g.strokeStyle = p.seen ? 'rgba(60,60,60,0.5)' : '#2a6ad8'; g.strokeRect(p.x - 1.5, p.y - 1.5, p.w + 3, p.h + 3); }
        }
        if (cover < 1) {   // milchige Abdeckung mit Prismenmuster, wird nach rechts heruntergezogen
          const cx = L.x + cover * (L.w + 30);
          g.fillStyle = 'rgba(250,248,236,0.96)'; g.fillRect(cx, L.y, L.w, L.h);
          g.fillStyle = 'rgba(160,150,110,0.25)'; for (let y = L.y + 4; y < L.y + L.h; y += 4) g.fillRect(cx, y, L.w, 1);
          if (step === 'deckel') for (const s of screws) if (!s.out) { g.fillStyle = '#6a6a62'; g.fillRect(s.x - 3, s.y - 3, 6, 6); g.fillStyle = '#2a2a2a'; g.fillRect(s.x - 2, s.y, 4, 1); }
        }
        if (tape) {   // Massband
          g.fillStyle = '#f0c43a'; g.fillRect(Math.min(tape.x0, tape.x1), L.y + L.h + 8, Math.abs(tape.x1 - tape.x0), 6);
          g.fillStyle = '#2a2a2a'; for (let x = Math.min(tape.x0, tape.x1); x < Math.max(tape.x0, tape.x1); x += 6.5) g.fillRect(Math.round(x), L.y + L.h + 8, 1, 3);
          g.font = '9px monospace'; g.fillText(`${Math.round(Math.abs(tape.x1 - tape.x0) * CM)} cm`, (tape.x0 + tape.x1) / 2 - 12, L.y + L.h + 24);
        }
        stepEl.textContent = { messen: '1 · Länge messen: Maßband unten von einer Kante der Leuchte zur anderen ziehen.', deckel: '2 · Deckel ab: die 4 Schrauben anklicken, dann die Abdeckung nach rechts wegziehen.', innen: '3 · Reinsehen: jedes markierte Bauteil anklicken.', fertig: 'Alles notiert – unterschreiben und stempeln.' }[step];
      };
      cv.onpointerdown = ev => {
        ev.stopPropagation(); ev.preventDefault();
        const m = at(ev);
        if (step === 'messen') { tape = { x0: m.x, x1: m.x }; drag = 'tape'; }
        else if (step === 'deckel') {
          const s = screws.find(s => !s.out && Math.hypot(m.x - s.x, m.y - s.y) < 7);
          if (s) { s.out = true; sfx.click(); }
          else if (screws.every(s => s.out) && m.x > L.x && m.x < L.x + L.w && m.y > L.y && m.y < L.y + L.h) drag = { x: m.x };
        } else if (step === 'innen') {
          const p = PARTS.find(p => !p.seen && m.x > p.x - 3 && m.x < p.x + p.w + 3 && m.y > p.y - 3 && m.y < p.y + p.h + 3);
          if (p) { p.seen = true; note(p.note); if (PARTS.every(p => p.seen)) step = 'fertig'; }
        }
        paint();
      };
      cv.onpointermove = ev => {
        if (!drag) return;
        const m = at(ev);
        if (drag === 'tape') tape.x1 = m.x;
        else cover = Math.max(0, Math.min(1, (m.x - drag.x) / L.w));
        paint();
      };
      cv.onpointerup = cv.onpointerleave = () => {
        if (drag === 'tape') {   // beide Enden nah an den Kanten = gemessen, sonst nochmal
          const a = Math.min(tape.x0, tape.x1), b = Math.max(tape.x0, tape.x1);
          if (Math.abs(a - L.x) < 6 && Math.abs(b - L.x - L.w) < 6) { len = Math.round((b - a) * CM); note(`Länge: ${len} cm (Rasterleuchte 120 × 60 cm)`); step = 'deckel'; }
        } else if (drag && cover > 0.7) { cover = 1; step = 'innen'; note('Abdeckung: Acrylglas, Prismenmuster, vergilbt'); }
        else if (drag) cover = 0;
        drag = null; paint();
      };
      paint();
    },
    tool: (...a) => stampWith('UNTERSUCHT', () => (step !== 'fertig' ? 'Erst alle Schritte der Untersuchung machen.' : ''), () => true)(...a),
  };
}

// Obduktion der ueberwachsenen Leiche (main.js: ins Buero geschleppt), wie im „Autopsy Report“:
// Roentgenbild am Lichtkasten, Proben vom Bewuchs in Petrischalen, Kultur im Brutschrank anwachsen lassen. Dann unterschreiben + stempeln.
export function autopsyDoc(cb) {
  const W = 200, H = 130, rows = [];
  const lungs = [[82, 50], [118, 50]];
  const spots = shuffle([[80, 44, 'linker Lungenflügel: Gewebe von einer Kultur durchwachsen'], [120, 58, 'rechter Lungenflügel: Kultur bis in die Bronchien'],
    [100, 86, 'unter dem Zwerchfell: Wucherung reicht in den Verdauungstrakt']]).map(([x, y, note]) => ({ x: x + rnd(-4, 4), y: y + rnd(-4, 4), note, hit: false }));
  const growth = [[58, 56, 'von der Jacke'], [84, 78, 'von der Hand'], [106, 52, 'vom Bein']].map(([x, y, where]) => ({ x, y, where, taken: false }));   // auf dem Seziertisch
  const dishes = [0, 1, 2].map(i => ({ x: 152 + (i % 2) * 26, y: 34 + i * 30, from: null }));
  let step = 'licht', on = false, drag = null, grow = 0, hold = false;
  return {
    title: 'Obduktion', cls: 'form lamplab', cb,
    render(el) {
      el.innerHTML = `<h3>Obduktion · unbekannte Person</h3><p class="small">Fundort: missing persons · Stirnlampe, Jacke, starker Bewuchs</p>
        <canvas width="${W}" height="${H}"></canvas><p class="step"></p><ul class="log"></ul>${SIGN}`;
      const cv = el.querySelector('canvas'), g = cv.getContext('2d'), stepEl = el.querySelector('.step'), log = el.querySelector('.log');
      const note = t => { rows.push(t); log.innerHTML = rows.map(r => `<li>${r}</li>`).join(''); sfx.pen(); };
      const at = ev => { const r = cv.getBoundingClientRect(); return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H }; };
      const blob = (x, y, r, col, n = 7) => { g.fillStyle = col; for (let i = 0; i < n; i++) { const a = i * 2.4, d = r * 0.5; g.fillRect(Math.round(x + Math.cos(a) * d - r / 2), Math.round(y + Math.sin(a) * d - r / 2), Math.ceil(r), Math.ceil(r)); } };
      const xray = () => {
        g.fillStyle = '#3a4244'; g.fillRect(0, 0, W, H);   // Lichtkasten an der Wand, Film mit Klammern
        g.fillStyle = on ? '#dff2f6' : '#2a3236'; g.fillRect(40, 6, 120, 118);
        g.fillStyle = on ? '#0e2a32' : '#101618'; g.fillRect(56, 10, 88, 110);
        if (on) {
          g.fillStyle = '#6fa4b0'; g.fillRect(98, 14, 4, 100);   // Wirbelsaeule
          for (let i = 0; i < 7; i++) { g.fillRect(64, 24 + i * 9, 32, 2); g.fillRect(104, 24 + i * 9, 32, 2); }   // Rippen
          for (const [x, y] of lungs) { g.fillStyle = '#081a20'; g.fillRect(x - 13, y - 22, 26, 46); }
          for (const s of spots) { blob(s.x, s.y, 9, '#a8d4dc'); blob(s.x, s.y, 5, '#d8f0f4', 4); if (s.hit) { g.strokeStyle = '#d02a1c'; g.beginPath(); g.arc(s.x, s.y, 10, 0, 7); g.stroke(); } }
        }
        g.fillStyle = '#9a9a92'; for (const x of [70, 130]) g.fillRect(x, 4, 6, 6);
        g.fillStyle = '#1c1c1c'; g.fillRect(172, 54, 14, 22); g.fillStyle = on ? '#e8d24a' : '#6a6a62'; g.fillRect(175, on ? 57 : 65, 8, 8);   // Schalter
      };
      const table = () => {
        g.fillStyle = '#8e989a'; g.fillRect(0, 0, W, H); g.fillStyle = '#a6b0b2'; g.fillRect(6, 14, 128, 102);   // Seziertisch aus Stahl
        g.fillStyle = '#7a8486'; for (let x = 16; x < 134; x += 14) g.fillRect(x, 14, 1, 102);
        // liegende Figur von oben, Kopf links: Arme seitlich, Hosenbeine, Stiefel
        g.fillStyle = '#6b6650'; g.fillRect(34, 40, 48, 34); g.fillRect(36, 33, 44, 7); g.fillRect(36, 74, 44, 7);   // Jacke, Aermel
        g.fillStyle = '#5a5544'; g.fillRect(34, 56, 48, 2); g.fillRect(80, 40, 2, 34);   // Reissverschluss, Saum
        g.fillStyle = '#9a9078'; g.fillRect(80, 32, 8, 8); g.fillRect(80, 74, 8, 8);   // Haende, fahl
        g.fillStyle = '#3e3a30'; g.fillRect(82, 44, 38, 12); g.fillRect(82, 58, 38, 12);   // Beine
        g.fillStyle = '#26231c'; g.fillRect(120, 43, 9, 14); g.fillRect(120, 57, 9, 14);   // Stiefel
        g.fillStyle = '#9a9078'; g.fillRect(14, 46, 20, 22); g.fillStyle = '#6a5a46'; g.fillRect(12, 46, 6, 22);   // Kopf, Haare
        g.fillStyle = '#c9a63a'; g.fillRect(18, 44, 4, 26); g.fillStyle = '#f2ecc8'; g.fillRect(17, 54, 3, 6);   // Stirnlampe
        for (const [x, y] of [[42, 66], [70, 42], [96, 66], [26, 50], [112, 46], [50, 36]]) blob(x, y, 6, '#4c3018', 5);   // Bewuchs ueberall
        for (const s of growth) { blob(s.x, s.y, 10, s.taken ? '#3a2416' : '#4c3018'); if (!s.taken) { blob(s.x, s.y, 5, '#6a4a2a', 3); g.strokeStyle = '#2a6ad8'; g.strokeRect(s.x - 9, s.y - 9, 18, 18); } }
        for (const d of dishes) { g.fillStyle = '#e6eef0'; g.beginPath(); g.arc(d.x, d.y, 11, 0, 7); g.fill(); g.strokeStyle = '#7a8a8e'; g.stroke(); if (d.from) blob(d.x, d.y, 4, '#4c3018', 3); }
        if (drag?.s) { g.strokeStyle = '#f2ecdc'; g.lineWidth = 2; g.beginPath(); g.moveTo(drag.s.x, drag.s.y); g.lineTo(drag.x, drag.y); g.stroke(); g.lineWidth = 1; g.fillStyle = '#fff'; g.fillRect(drag.x - 2, drag.y - 2, 4, 4); }
      };
      const incubator = () => {
        g.fillStyle = '#2e3436'; g.fillRect(0, 0, W, H); g.fillStyle = hold ? '#5a3a1a' : '#3c4244'; g.fillRect(10, 10, 180, 110);   // Brutschrank, warm = orange
        dishes.forEach((d, i) => {
          const x = 44 + i * 56, y = 62;
          g.fillStyle = '#e6eef0'; g.beginPath(); g.arc(x, y, 22, 0, 7); g.fill();
          for (let k = 0; k < 6; k++) { const a = k * 1.05 + i, r = 4 + grow * 14; blob(x + Math.cos(a) * grow * 9, y + Math.sin(a) * grow * 9, r * 0.6, '#c89a3a', 6); blob(x + Math.cos(a) * grow * 9, y + Math.sin(a) * grow * 9, r * 0.3, '#e8c45a', 4); }
        });
        g.fillStyle = '#e8d24a'; g.fillRect(14, 112, 172 * grow, 4);
      };
      const paint = () => {
        (step === 'licht' || step === 'lunge' ? xray : step === 'proben' ? table : incubator)();
        stepEl.textContent = { licht: '1 · Röntgenbild: Lichtkasten rechts einschalten.', lunge: '2 · Auf dem Bild die 3 hellen Wucherungen anklicken.',
          proben: '3 · Proben: mit dem Tupfer vom markierten Bewuchs in eine leere Petrischale ziehen.', kultur: '4 · Brutschrank: gedrückt halten, bis die Kulturen angewachsen sind.',
          fertig: 'Alles notiert – unterschreiben und stempeln.' }[step];
      };
      const tick = () => {   // Kultur waechst nur, solange gehalten wird
        if (step !== 'kultur' || !hold) return;
        grow = Math.min(1, grow + 0.012);
        if (grow >= 1) { hold = false; step = 'fertig'; note('Kultur: wächst schnell, gelb, verzweigte Ränder'); note('Erreger: einem einfachen Bazillus ähnlich, aber verändert – unbekannter Stamm'); note('Tod vor etwa 5 Tagen, Gewebe stark zerstört'); }
        paint(); if (hold) requestAnimationFrame(tick);
      };
      cv.onpointerdown = ev => {
        ev.stopPropagation(); ev.preventDefault();
        const m = at(ev);
        if (step === 'licht' && m.x > 168 && m.y > 50 && m.y < 80) { on = true; step = 'lunge'; sfx.click(); }
        else if (step === 'lunge') {
          const s = spots.find(s => !s.hit && Math.hypot(m.x - s.x, m.y - s.y) < 10);
          if (s) { s.hit = true; note(s.note); if (spots.every(s => s.hit)) step = 'proben'; }
        } else if (step === 'proben') { const s = growth.find(s => !s.taken && Math.hypot(m.x - s.x, m.y - s.y) < 11); if (s) drag = { s, ...m }; }
        else if (step === 'kultur') { hold = true; requestAnimationFrame(tick); }
        paint();
      };
      cv.onpointermove = ev => { if (drag) { Object.assign(drag, at(ev)); paint(); } };
      cv.onpointerup = cv.onpointerleave = () => {
        hold = false;
        if (drag) {
          const d = dishes.find(d => !d.from && Math.hypot(drag.x - d.x, drag.y - d.y) < 13);
          if (d) { d.from = drag.s; drag.s.taken = true; note(`Probe ${dishes.filter(d => d.from).length}: Bewuchs ${d.from.where}`); if (growth.every(s => s.taken)) step = 'kultur'; }
          drag = null;
        }
        paint();
      };
      paint();
    },
    tool: (...a) => stampWith('OBDUZIERT', () => (step !== 'fertig' ? 'Erst alle Schritte der Obduktion machen.' : ''), () => true)(...a),
  };
}

// Ueberwachungskamera (Auftrag 'kamera', wie „Motion Detected“): Standbild ihres Blickfelds, darauf laufen die gemeldeten
// Bewegungen als Clips mit den echten Figuren quer durchs Bild (Team in Schutzanzuegen, Wissenschaftler im Kittel, Wesen).
// Jeden Clip ansehen und ankreuzen: Wesen = wichtig, eigene Leute = unwichtig. cb(true) = alle richtig.
// res = { still (JPEG), R (Welt-Ausschnitt des Bildes), cam {x, y, angle}, clips [{ who, at, a, b }] } – gespeichert (company.js mkDoc)
const CLIP_SPEED = { team: 1.7, forscher: 1.7, wesen: 1.1 };   // Kacheln/s; Leute wie player.js SPEED
export function camDoc(res, cb) {
  const { R, cam, clips } = res, W = 240, H = 180, k = W / R.w, still = new Image();
  still.src = res.still;
  const pick = clips.map(() => null);
  let play = null;   // { i, t, actors }
  // Figuren eines Clips: laufen quer durchs Bild von c.a nach c.b (fieldtasks.js crossPath), das Team hintereinander
  const actors = c => {
    const { a: A, b: B } = c.a ? c : { a: { x: cam.x + Math.cos(cam.angle) * 6 - 3 * Math.sin(cam.angle), y: cam.y + Math.sin(cam.angle) * 6 + 3 * Math.cos(cam.angle) }, b: cam };   // alte Mappe ohne Weg
    const L = Math.hypot(B.x - A.x, B.y - A.y) || 1, ux = (B.x - A.x) / L, uy = (B.y - A.y) / L;
    const n = c.who === 'team' ? 3 : 1;
    return Array.from({ length: n }, (_, j) => {
      const a = { x: A.x - ux * 1.1 * j, y: A.y - uy * 1.1 * j }, b = { x: B.x - ux * 1.1 * j, y: B.y - uy * 1.1 * j };
      const m = c.who === 'wesen' ? new Bacteria(null, a.x - 0.5, a.y - 0.5) : new Player(a.x, a.y, null);
      if (c.who !== 'wesen') Object.assign(m, { collide: false, suited: c.who === 'team', suit: 'gelb', outfit: 'kittel' });
      return { m, a, b };
    });
  };
  return {
    title: 'Überwachungskamera', cls: 'form shot video', cb,
    render(el) {
      el.innerHTML = `<h3>Überwachungskamera <span class="small">${clips.length} Bewegungsmeldungen</span></h3>
        <div class="vhs"><canvas width="${W}" height="${H}"></canvas></div>
        ${clips.map((c, i) => `<div class="deck clip"><button data-clip="${i}" data-tip="Clip abspielen">▶ ${c.at} Uhr</button>
          <span class="pick" data-c${i}="1">wichtig</span><span class="pick" data-c${i}="0">unwichtig</span></div>`).join('')}
        <p class="small">Jeden Clip abspielen. Eine Lebensform im Bild = „wichtig“, eigene Leute = „unwichtig“. Dann unterschreiben, stempeln.</p>${SIGN}`;
      const g = el.querySelector('canvas').getContext('2d');
      clips.forEach((c, i) => choose(el, `c${i}`, v => { pick[i] = v === '1'; }));
      el.querySelectorAll('[data-clip]').forEach(b => b.onclick = () => { const i = +b.dataset.clip; play = { i, t: 0, actors: actors(clips[i]) }; sfx.click(); });
      let last = performance.now();
      const frame = now => {
        if (!el.isConnected) return;
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        g.drawImage(still, 0, 0, W, H);
        const p = play, c = p && clips[p.i];   // p bleibt fuer die Einblendung, auch wenn der Clip gerade endet
        if (c) {
          play.t += dt;
          const sp = CLIP_SPEED[c.who];
          let gone = true;
          for (const o of play.actors) {
            const { m, a, b } = o, len = Math.hypot(b.x - a.x, b.y - a.y), u = o.u = Math.min(1, play.t * sp / len);
            if (u < 1) gone = false;
            m.x = a.x + (b.x - a.x) * u; m.y = a.y + (b.y - a.y) * u;
            if (m instanceof Bacteria) { m.moving = u < 1; m.clock += dt; m.anim = Math.floor(m.clock * 8) / 8; m.wig += dt * 1.6; m.sway = Math.sin(m.anim * 1.3) * 4; m.face = b.x - b.y > a.x - a.y ? 1 : -1; }
            else { m.update(dt, u < 1 ? { x: b.x - a.x, y: b.y - a.y } : null); m.x = a.x + (b.x - a.x) * u; m.y = a.y + (b.y - a.y) * u; }
          }
          g.save(); g.scale(k, k); g.translate(-R.x, -R.y);
          g.filter = 'saturate(0.6) contrast(1.15) sepia(0.15)';   // wie das Standbild (main.js takeSnap)
          for (const { m, u } of [...play.actors].sort((p, q) => p.m.x + p.m.y - q.m.x - q.m.y)) {
            g.globalAlpha = Math.max(0, Math.min(1, u * 8, (1 - u) * 8));   // tauchen am Rand (hinter Wand oder Bildkante) weich auf und ab
            m instanceof Bacteria ? m.paint(g) : m.draw(g);
          }
          g.restore();
          if (gone && play.t > 1) play = null;
        }
        // Ueberwachungsbild: Zeilen, Rauschen, Einblendungen
        g.fillStyle = 'rgba(0,0,0,0.18)'; for (let y = 0; y < H; y += 2) g.fillRect(0, y, W, 1);
        for (let i = 0; i < 300; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.14)'; g.fillRect(Math.random() * W | 0, Math.random() * H | 0, 1, 1); }
        g.font = 'bold 11px monospace'; g.fillStyle = '#f0ece0';
        g.fillText('CAM 1', 6, 14);
        if (c) {
          const [h, mi] = c.at.split(":"), s = Math.floor(p.t);
          g.fillText(`${company.day}. TAG ${h.padStart(2, '0')}:${mi}:${String(s).padStart(2, '0')}`, W - 128, 14);
          if (p.t < 1.2 && now % 500 < 300) { g.fillStyle = '#ff5a4a'; g.fillText('MOTION DETECTED', W / 2 - 52, H - 10); }
        } else g.fillText('▶ Clip wählen', W / 2 - 42, H - 10);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    tool: (...a) => stampWith('GEPRÜFT', () => (pick.includes(null) ? 'Jeden Clip ankreuzen: wichtig oder unwichtig.' : ''),
      () => clips.every((c, i) => pick[i] === (c.who === 'wesen')))(...a),
  };
}
