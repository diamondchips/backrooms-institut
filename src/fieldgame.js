// Feld-Minigames der Forschungsauftraege (fieldtasks.js): Helmkamera-Sucher im VHS-Look ueber dem Spiel.
// Das Spiel laeuft weiter – waehrend man fotografiert oder sucht, kann etwas kommen (Herzschlag/Brummen bleiben hoerbar).
// openField(kind, alive, done): Fenster und Bewertung kommen aus minigame.js; done(Ergebnis) oder done(null) = abgebrochen.
// Ergebnis: { score 0..1, notes: [Text], scare, loud }
import { company, clock } from './company.js';
import { fear } from './bacteria.js';
import { sfx } from './sound.js';
import { openGame, W, H } from './minigame.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
export const openField = (kind, alive, done) => openGame(GAMES[kind], { alive, done, filter: vhs });

// Helmkamera: Zeilen, Rauschen, REC, Datum/Uhrzeit, Warnung wenn etwas nah ist
function vhs(g, t) {
  g.fillStyle = 'rgba(0,0,0,0.13)';
  for (let y = 0; y < H; y += 2) g.fillRect(0, y, W, 1);
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${rnd(0.03, 0.12)})`; g.fillRect(rnd(0, W), rnd(0, H), 1, 1); }
  g.font = '9px monospace'; g.textBaseline = 'top';
  if (t % 1 < 0.6) { g.fillStyle = '#ff3b2a'; g.fillRect(10, 11, 5, 5); }
  g.fillStyle = '#f0f0e0'; g.fillText('REC', 19, 9);
  g.fillText(`TAG ${company.day}  ${clock()}`, W - 92, H - 17);
  if (fear.level > 0.25 && t % 0.8 < 0.5) { g.fillStyle = '#ff5a40'; g.fillText('! BEWEGUNG IN DER NÄHE', W / 2 - 58, 9); }
}

// ---------- Hintergruende in Backrooms-Farben ----------
function wall(g, ox = 0) {
  g.fillStyle = '#c9b45a'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#bba64c';
  for (let x = (ox % 14 + 14) % 14 - 14; x < W; x += 14) g.fillRect(Math.round(x), 0, 2, H * 0.72);   // Tapetenstreifen
  g.fillStyle = '#8f7d35'; g.fillRect(0, H * 0.72, W, 3);                                            // Fussleiste
  g.fillStyle = '#8a7a44'; g.fillRect(0, H * 0.72 + 3, W, H);                                        // Teppich
  g.fillStyle = 'rgba(255,250,210,0.25)'; g.fillRect(0, 0, W, 16);                                    // Neonlicht von oben
}

const GAMES = {
  // Foto: Schaerfe mit dem Mausrad einstellen, die Gestalt ins Fadenkreuz nehmen, abdruecken. 3 Bilder, das beste zaehlt.
  foto({ help, ctl, end }) {
    const want = rnd(0.25, 0.85), off = document.createElement('canvas');
    off.width = W; off.height = H;
    const o = off.getContext('2d');
    let focus = 0.5, t = 0, shots = 3, best = 0, flash = 0, last = '';
    ctl.innerHTML = '<label>Schärfe <input type="range" min="0" max="100" value="50"></label>';
    const slider = ctl.querySelector('input');
    slider.oninput = () => { focus = slider.value / 100; };
    const pos = () => ({ x: W / 2 + Math.sin(t * 0.6) * 95 + Math.sin(t * 1.7) * 20, y: H * 0.45 + Math.sin(t * 0.8 + 1) * 22 });
    const sharp = () => Math.max(0, 1 - Math.abs(focus - want) * 4);
    const show = () => { help.textContent = `Mausrad/Regler = Schärfe · Klick = Foto (${shots} übrig)${last}`; };
    show();
    return {
      wheel(d) { focus = Math.max(0, Math.min(1, focus - d * 0.04)); slider.value = focus * 100; },
      down(m) {
        if (!shots) return;
        const p = pos(), aim = Math.max(0, 1 - Math.hypot(m.x - p.x, m.y - p.y) / 45), q = sharp() * aim;
        best = Math.max(best, q); shots--; flash = 1; sfx.click();
        last = ` · Bild: ${Math.round(q * 100)} %`;
        show();
        if (!shots) setTimeout(() => end({ score: best, notes: [best > 0.7 ? 'Das Foto zeigt die Gestalt gestochen scharf.' : best > 0.35 ? 'Auf dem Foto ist etwas zu erkennen.' : 'Das Foto ist unbrauchbar verwackelt.'] }), 500);
      },
      update(dt) { t += dt; flash = Math.max(0, flash - dt * 3); },
      draw(g, m) {
        wall(o, -t * 6);
        const p = pos(), a = 0.75 + 0.2 * Math.sin(t * 13) * Math.sin(t * 5);   // Gestalt: duenn, zu gross, flackert
        o.fillStyle = `rgba(20,16,8,${a})`;
        o.fillRect(p.x - 5, p.y - 40, 10, 9); o.fillRect(p.x - 7, p.y - 31, 14, 40); o.fillRect(p.x - 12, p.y - 29, 4, 34); o.fillRect(p.x + 8, p.y - 29, 4, 34);
        o.fillRect(p.x - 6, p.y + 9, 4, 34); o.fillRect(p.x + 2, p.y + 9, 4, 34);
        g.filter = `blur(${((1 - sharp()) * 5).toFixed(1)}px)`; g.drawImage(off, 0, 0); g.filter = 'none';
        g.strokeStyle = 'rgba(240,240,220,0.8)'; g.lineWidth = 1;   // Fadenkreuz an der Maus
        g.strokeRect(Math.round(m.x) - 14.5, Math.round(m.y) - 14.5, 29, 29);
        g.fillStyle = 'rgba(240,240,220,0.8)'; g.fillRect(Math.round(m.x) - 1, Math.round(m.y) - 1, 2, 2);
        g.fillStyle = '#f0f0e0'; g.fillRect(W - 14, 40, 4, 120); g.fillStyle = '#222'; g.fillRect(W - 13, 41 + 118 * (1 - focus), 2, 4);   // Schaerfeskala
        if (flash) { g.fillStyle = `rgba(255,255,255,${flash})`; g.fillRect(0, 0, W, H); }
      },
    };
  },

  // Deckenplatte: Maus auf der markierten Platte gedrueckt halten, im gruenen Bereich loslassen. Zu weit = sie faellt laut herunter.
  // Danach reinleuchten: alte Notiz, nichts oder etwas, das zurueckschaut.
  decke({ help, ctl, end }) {
    const T = { x: 130, y: 80, w: 60, h: 60 }, inT = m => m.x > T.x && m.x < T.x + T.w && m.y > T.y && m.y < T.y + T.h;
    const what = pick(['notiz', 'notiz', 'nichts', 'schreck']);
    let lift = 0, holding = false, phase = 'lift', loud = false, light = null, t = 0, shown = 0;
    help.textContent = 'Maus auf der Platte gedrückt halten – im grünen Bereich loslassen.';
    const open = () => { phase = 'open'; help.textContent = 'Klick in die Öffnung = reinleuchten.'; };
    return {
      down(m) {
        if (phase === 'lift' && inT(m)) holding = true;
        else if (phase === 'open' && inT(m)) {
          phase = 'look'; light = { x: m.x, y: m.y };
          if (what === 'schreck') sfx.scream(0.12);
          help.textContent = what === 'notiz' ? 'Ein zusammengefalteter Zettel!' : what === 'schreck' ? 'Da oben war etwas …' : 'Nur Kabel und Staub.';
          setTimeout(() => end({ score: loud ? 0.4 : 1, scare: what === 'schreck', loud,
            notes: [what === 'notiz' ? 'Hinter der Deckenplatte klemmte eine Notiz: „Sie hören uns durch die Decke.“' : what === 'schreck' ? 'Hinter der Deckenplatte hat sich etwas bewegt.' : 'Hinter der Deckenplatte: nichts als Kabel.'] }), 1600);
        }
      },
      up() {
        if (!holding) return;
        holding = false;
        if (lift >= 0.55) { sfx.click(); open(); } else help.textContent = 'Zu wenig – die Platte rutscht zurück. Nochmal.';
      },
      update(dt, m) {
        t += dt;
        if (phase === 'lift') {
          lift = holding && inT(m) ? lift + dt * 0.45 : Math.max(0, lift - dt * 0.8);
          if (lift > 0.85) { holding = false; loud = true; sfx.knock(); help.textContent = 'Zu fest – die Platte ist laut heruntergefallen!'; open(); }
        }
        if (light) shown = Math.min(1, shown + dt * 2);
      },
      draw(g, m) {
        g.fillStyle = '#d9cf9a'; g.fillRect(0, 0, W, H);   // abgehaengte Decke von unten
        g.fillStyle = '#9a8d58';
        for (let x = 10; x < W; x += 60) g.fillRect(x, 0, 2, H);
        for (let y = 20; y < H; y += 60) g.fillRect(0, y, W, 2);
        g.fillStyle = '#fffbe0'; g.fillRect(12, 142, 58, 36); g.fillRect(252, 22, 58, 36);   // Neonroehren
        if (phase === 'lift') {
          const j = holding ? rnd(-1, 1) : 0;
          g.fillStyle = '#e8dfac'; g.fillRect(T.x + 2 + j, T.y + 2 - lift * 6 + j, T.w - 2, T.h - 2);
          g.fillStyle = `rgba(0,0,0,${lift * 0.8})`; g.fillRect(T.x + 2, T.y + T.h - lift * 14, T.w - 2, lift * 14);   // Spalt wird sichtbar
          g.strokeStyle = inT(m) ? '#fff' : '#6ec8f0'; g.strokeRect(T.x + 0.5, T.y + 0.5, T.w + 1, T.h + 1);
          g.fillStyle = '#222'; g.fillRect(40, 205, 240, 10);   // Kraftbalken mit gruener Zone
          g.fillStyle = '#4f9a35'; g.fillRect(40 + 240 * 0.55, 205, 240 * 0.3, 10);
          g.fillStyle = '#c33'; g.fillRect(40 + 240 * 0.85, 205, 240 * 0.15, 10);
          g.fillStyle = '#fff'; g.fillRect(40 + 240 * Math.min(1, lift) - 1, 202, 3, 16);
        } else {
          g.fillStyle = '#050403'; g.fillRect(T.x + 2, T.y + 2, T.w - 2, T.h - 2);   // dunkle Oeffnung
          if (light) {
            g.save(); g.beginPath(); g.rect(T.x + 2, T.y + 2, T.w - 2, T.h - 2); g.clip();
            g.fillStyle = `rgba(255,236,170,${0.35 * shown})`; g.beginPath(); g.arc(light.x, light.y, 26, 0, 7); g.fill();
            g.fillStyle = '#2a2a2a'; g.fillRect(T.x + 6, T.y + 40, 48, 2); g.fillRect(T.x + 20, T.y + 10, 2, 40);   // Kabel
            if (what === 'notiz') { g.fillStyle = `rgba(236,230,205,${shown})`; g.fillRect(light.x - 6, light.y - 4, 12, 8); g.fillStyle = `rgba(90,90,110,${shown})`; g.fillRect(light.x - 4, light.y - 2, 8, 1); g.fillRect(light.x - 4, light.y + 1, 6, 1); }
            if (what === 'schreck' && t % 0.5 < 0.4) { g.fillStyle = '#f2f2e8'; g.fillRect(light.x - 7, light.y - 2, 3, 2); g.fillRect(light.x + 4, light.y - 2, 3, 2); }   // zwei Augen
            g.restore();
          }
          g.strokeStyle = '#6ec8f0'; g.strokeRect(T.x + 0.5, T.y + 0.5, T.w + 1, T.h + 1);
        }
      },
    };
  },

  // Deckenleuchte (wie in „Light and Tile Survey“): oben auf der Leiter 4 Halteklammern loesen, das Kabel abklemmen,
  // dann die Leuchte mit der Maus langsam herunterziehen. Zu schnell = sie rutscht weg und knallt (laut).
  licht({ help, ctl, end }) {
    const F = { x: 130, y: 80, w: 60, h: 120 }, inF = (m, dy = 0) => m.x > F.x && m.x < F.x + F.w && m.y > F.y + dy && m.y < F.y + F.h + dy;
    const clips = [[F.x, F.y], [F.x + F.w, F.y], [F.x, F.y + F.h], [F.x + F.w, F.y + F.h]].map(([x, y]) => ({ x, y, t: 0, done: false }));
    const plug = { x: F.x + F.w / 2, y: F.y + 3, t: 0 };
    let phase = 'clips', busy = null, drop = 0, grab = null, t = 0, loud = false, fall = 0, v = 0;
    const DROP = 110, SLIP = 160;   // so weit herunter, ab dieser Geschwindigkeit (px/s) rutscht sie weg
    help.textContent = 'Die 4 Halteklammern an den Ecken lösen – je kurz gedrückt halten.';
    const done = () => end({ score: loud ? 0.5 : 1, loud,
      notes: [loud ? 'Die Leuchte ist heruntergekracht – das hat man weit gehört.' : 'Leuchte sauber ausgebaut.', 'Seltsam: die Röhren leuchteten weiter, obwohl kein Kabel mehr dran war.'] });
    return {
      down(m) {
        if (phase === 'clips') busy = clips.find(c => !c.done && Math.hypot(m.x - c.x, m.y - c.y) < 12) ?? null;
        else if (phase === 'kabel' && Math.hypot(m.x - plug.x, m.y - plug.y) < 12) busy = plug;
        else if (phase === 'senken' && inF(m, drop)) { grab = { y: m.y - drop }; v = 0; }
      },
      up() { busy = null; grab = null; },
      update(dt, m) {
        t += dt;
        if (busy) {
          busy.t += dt;
          if (busy.t >= (busy === plug ? 1 : 0.6)) {
            busy.done = true; busy = null; sfx.click();
            if (phase === 'clips' && clips.every(c => c.done)) { phase = 'kabel'; help.textContent = 'Die Leuchte hängt nur noch am Kabel. Stecker gedrückt halten = abklemmen.'; }
            else if (phase === 'kabel') { phase = 'senken'; help.textContent = 'Abgeklemmt … aber die Röhren leuchten weiter. Leuchte packen und langsam nach unten ziehen.'; }
          }
        }
        if (phase === 'senken' && grab) {
          const want = Math.max(drop, Math.min(DROP, m.y - grab.y));
          v = v * 0.85 + (want - drop) / dt * 0.15;   // geglaettet: einzelnes Zucken der Maus zaehlt nicht
          if (v > SLIP) { phase = 'fall'; loud = true; grab = null; sfx.knock(); help.textContent = 'Zu schnell – sie ist dir weggerutscht!'; return setTimeout(done, 900); }
          drop = want;
          if (drop >= DROP) { phase = 'fertig'; grab = null; help.textContent = 'Geschafft – die Leuchte ist unten.'; setTimeout(done, 700); }
        }
        if (phase === 'fall') fall += dt * 600;
      },
      draw(g, m) {
        g.fillStyle = '#d9cf9a'; g.fillRect(0, 0, W, H);   // abgehaengte Decke von unten
        g.fillStyle = '#9a8d58';
        for (let x = 10; x < W; x += 60) g.fillRect(x, 0, 2, H);
        for (let y = 20; y < H; y += 60) g.fillRect(0, y, W, 2);
        const sag = phase === 'clips' ? clips.filter(c => c.done).length : 4, y = F.y + (phase === 'senken' || phase === 'fertig' ? drop : phase === 'fall' ? DROP / 2 + fall : sag);
        if (phase !== 'clips') {   // Loch in der Decke: Dunkel, Kabelkanal
          g.fillStyle = '#0a0806'; g.fillRect(F.x, F.y, F.w, F.h);
          g.fillStyle = '#3a3a3a'; g.fillRect(F.x + 4, F.y + 20, F.w - 8, 3); g.fillRect(plug.x - 1, F.y, 2, 20);
        }
        if (phase === 'kabel' || phase === 'clips') {   // Kabel mit Stecker oben an der Leuchte
          g.fillStyle = '#222'; g.fillRect(plug.x - 1, F.y - 14, 2, 14);
          g.fillStyle = plug.t > 0 ? '#e0a040' : '#f0c43a'; g.fillRect(plug.x - 4, plug.y - 4, 8, 6);
        }
        if (y < H) {   // die Leuchte: Blechrahmen, milchige Abdeckung, drei Roehren dahinter (leuchten immer)
          const f = 0.85 + 0.15 * Math.sin(t * 31) * Math.sin(t * 7);
          g.fillStyle = '#c8c5ba'; g.fillRect(F.x - 2, y - 2, F.w + 4, F.h + 4);
          g.fillStyle = `rgba(255,251,224,${f})`; g.fillRect(F.x, y, F.w, F.h);
          g.fillStyle = '#fffff6'; for (const tx of [0.2, 0.5, 0.8]) g.fillRect(F.x + F.w * tx - 3, y + 4, 6, F.h - 8);
          g.fillStyle = 'rgba(160,150,110,0.25)'; for (let gy = y + 6; gy < y + F.h; gy += 6) g.fillRect(F.x, gy, F.w, 1);   // Prismenmuster
        }
        for (const c of phase === 'clips' ? clips : []) {   // Halteklammern
          g.fillStyle = c.done ? '#6a6a62' : '#9a9a92'; g.fillRect(c.x - 5, c.y - 5, 10, 10);
          g.strokeStyle = c.done ? 'rgba(80,80,80,0.6)' : Math.hypot(m.x - c.x, m.y - c.y) < 12 ? '#fff' : '#6ec8f0'; g.strokeRect(c.x - 8.5, c.y - 8.5, 17, 17);
          if (c === busy) { g.fillStyle = '#fff'; g.fillRect(c.x - 8, c.y + 10, 16 * Math.min(1, c.t / 0.6), 3); }
        }
        if (phase === 'kabel') {
          g.strokeStyle = Math.hypot(m.x - plug.x, m.y - plug.y) < 12 ? '#fff' : '#6ec8f0'; g.strokeRect(plug.x - 9.5, plug.y - 9.5, 19, 19);
          if (busy === plug) { g.fillStyle = '#fff'; g.fillRect(plug.x - 9, plug.y + 11, 18 * Math.min(1, plug.t), 3); }
        }
        if (phase === 'senken') {   // Tempo-Anzeige: wie weit unten, Hinweis bei zu schnell
          g.strokeStyle = grab ? '#fff' : inF(m, drop) ? '#fff' : '#6ec8f0'; g.strokeRect(F.x - 3.5, y - 3.5, F.w + 7, F.h + 7);
          g.fillStyle = '#222'; g.fillRect(W - 24, 40, 8, 160); g.fillStyle = '#4f9a35'; g.fillRect(W - 23, 41, 6, 158 * drop / DROP);
        }
      },
    };
  },

  // Leiche: Taschen und Ausruestung absuchen (jede Stelle braucht etwas Zeit), dann "Fertig".
  leiche({ help, ctl, end }) {
    const NAMES = ['M. Keller', 'J. Brandt', 'S. Novak', 'T. Hagen', 'L. Ortmann'];
    const NOTES = ['„Die Wände waren gestern woanders.“', '„Nicht dem Summen folgen.“', '„Ebene 0 hört nicht auf. Wir sind seit 3 Tagen …“', '„Es steht still, wenn man hinsieht.“'];
    const loot = ['ausweis', 'notiz', 'leer', 'leer', 'leer', 'leer'].sort(() => Math.random() - 0.5);   // je Stelle eins
    const SPOTS = [['Helm', 160, 62], ['Brusttasche', 145, 100], ['Gürtel', 160, 132], ['Hosentasche', 135, 160], ['Beintasche', 186, 165], ['Hand', 222, 112]]
      .map(([name, x, y], i) => ({ name, x, y, item: loot[i], t: 0, done: false }));
    const got = []; let busy = null;
    const finish = () => {
      const id = got.includes('ausweis'), name = id ? pick(NAMES) : null, team = 1 + Math.floor(Math.random() * 5), note = got.includes('notiz') ? pick(NOTES) : null;
      const notes = [id ? `Ausweis gefunden: ${name}, Expeditionsteam ${team}.` : '', note ? `Notiz in der Tasche: ${note}` : ''].filter(Boolean);
      end({ score: got.filter(k => k !== 'leer').length / 2, notes, name, team, note });
    };
    ctl.innerHTML = '<button>Fertig</button>';
    ctl.querySelector('button').onclick = finish;
    help.textContent = 'Stellen anklicken und absuchen – dauert jeweils einen Moment.';
    const near = m => SPOTS.find(s => !s.done && Math.hypot(m.x - s.x, m.y - s.y) < 13);
    return {
      down(m) { if (!busy) busy = near(m) ?? null; },
      update(dt) {
        if (!busy) return;
        busy.t += dt;
        if (busy.t < 1.2) return;
        busy.done = true; got.push(busy.item); sfx.click();
        help.textContent = `${busy.name}: ${{ ausweis: 'ein Ausweis!', notiz: 'ein zerknitterter Zettel.', leer: 'leer.' }[busy.item]}`;
        busy = null;
        if (SPOTS.every(s => s.done)) setTimeout(finish, 700);
      },
      draw(g, m) {
        g.fillStyle = '#8a7a44'; g.fillRect(0, 0, W, H);   // Teppich von oben
        g.fillStyle = '#7c6d3b'; for (let i = 0; i < 300; i++) g.fillRect((i * 97) % W, (i * 53) % H, 2, 1);
        g.fillStyle = '#4e0e0b'; g.beginPath(); g.ellipse(165, 120, 95, 58, 0.2, 0, 7); g.fill();   // Blutlache
        const S = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
        S('#aa9a40', 148, 48, 24, 26); S('#3a3a3a', 152, 54, 16, 12);   // Helm mit Visier
        S('#d8c662', 134, 76, 52, 66); S('#bdac4c', 134, 128, 52, 8);   // Rumpf, Guertel
        S('#d8c662', 108, 80, 26, 14); S('#d8c662', 186, 98, 40, 14);   // Arme
        S('#d8c662', 136, 142, 22, 50); S('#d8c662', 162, 142, 22, 50);   // Beine
        S('#222', 136, 190, 22, 8); S('#222', 162, 190, 22, 8);
        for (const s of SPOTS) {
          const hot = !busy && near(m) === s;
          g.strokeStyle = s.done ? 'rgba(80,80,80,0.6)' : hot ? '#fff' : '#6ec8f0';
          g.strokeRect(s.x - 9.5, s.y - 9.5, 19, 19);
          if (s === busy) { g.fillStyle = '#fff'; g.fillRect(s.x - 9, s.y + 12, 18 * Math.min(1, s.t / 1.2), 3); }
        }
        const h = near(m);
        if (h && !busy) { g.font = '9px monospace'; g.fillStyle = '#fff'; g.fillText(h.name, h.x + 12, h.y - 4); }
      },
    };
  },
};
