// Papiere fuer den Schreibtisch (Aufbau siehe desk.js): festes Memo der Leitung und Vorgaenge mit Minispielen:
// Bewerbung, Antrag auf Sondereinsatz, Messreihe, Fax der Leitung, Todesbericht.
// Ein Vorgang ist { title, cls, cb, ref?, fixed?, stale?(), render(el), tool?(name, el, at, done) }.
import { company, HIRE_COST, earn, fine } from './company.js';
import { imprint, signed, tearOff } from './desk.js';
import { ROLES, TRAITS, JOBS, traitEffects, randomPerson } from './staff.js';
import { sfx } from './sound.js';

const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => a.map(v => [Math.random(), v]).sort((p, q) => p[0] - q[0]).map(p => p[1]);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const YEAR = 1996;                     // "heute" fuer Ausweise

// Einfachauswahl unter .pick-Elementen mit data-Attribut; ruft set(wert)
export function choose(el, attr, set) {
  el.querySelectorAll(`[data-${attr}]`).forEach(p => p.onclick = () => {
    el.querySelectorAll(`[data-${attr}]`).forEach(q => q.classList.toggle('on', q === p));
    set(p.dataset[attr]);
  });
}
// Unterschriftsfeld unten auf Formularen: erst mit dem Stift unterschreiben (desk.js), dann stempeln
export const SIGN = '<div class="signline"><canvas class="sign" width="240" height="46"></canvas><span>Unterschrift Leitung</span></div>';
// Stempel nur, wenn check() keinen Fehlertext liefert und unterschrieben ist; after(el, go) = was nach dem Stempeln passiert
export function stampWith(text, check, result, kind = 'ok', after = (el, go) => setTimeout(go, 600)) {
  return (name, el, at, done) => {
    if (name !== 'stempel' || el.querySelector('.imprint')) return;
    const err = check?.() || (!signed(el) && 'Erst unterschreiben: Stift nehmen und im Feld unten schreiben.');
    if (err) return company.notify(err, 'warn');
    imprint(el, at, text, kind);
    after(el, () => done(result()));
  };
}

// ---------- feste Blaetter ----------
// Memo: der aktuelle Forschungsauftrag (fieldtasks.js setzt company.orderInfo; hier kein Import, sonst Kreis beim Laden)
const memoDoc = {
  cls: 'memo', fixed: true, key: '',
  state: () => { const o = company.orderInfo?.(); return o ? `${o.step}|${o.title}|${o.text}` : ''; },
  stale() { return this.key !== this.state(); },
  render(el) {
    this.key = this.state();
    const o = company.orderInfo?.();
    el.innerHTML = `<h3>Memo der Leitung · Tag ${company.day}</h3>
      ${o ? `<p>Forschung · Spur ${o.step}: <b>${o.title}</b></p><p class="small">${o.text}</p>` : '<p class="small">Noch kein Forschungsauftrag.</p>'}
      <p class="small">Keine Fristen: Forschungsaufträge in Ruhe erledigen.</p>`;
  },
};

// [Vorgang, x, y]: feste Blaetter, die immer auf dem Tisch liegen
export const FIXED = [[memoDoc, 20, 20]];

const hms = s => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(v => String(v).padStart(2, '0')).join(':');

// ---------- Bewerbung: lesen, unterschreiben, stempeln – dann den Institutsausweis durch den Laminator ziehen ----------
const JOB = { forscher: 'Labortechnik', verwaltung: 'Buchhaltung', techniker: 'Elektroinstallation', erkunder: 'Höhlenrettung' };
const date = (d, m, y) => `${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}.${y}`;
const LAM_FAST = 700, LAM_XP = 5;   // schneller als 700 px/s gezogen = Luftblase; glatt laminiert = +5 XP

// Laminator unter dem Papier: Karte gleichmaessig nach rechts durch die Walzen ziehen. go(glatt) am Ende.
function laminate(el, card, go) {
  const box = document.createElement('div');
  box.className = 'laminator';
  box.innerHTML = `<div class="lamtrack"><div class="lamcard">${card}<i class="film"></i></div><div class="rollers"><b>LAMINATOR</b><i class="led"></i></div></div>
    <p class="small">Ausweis gleichmäßig durch die Walzen ziehen – zu schnell gibt Luftblasen.</p>`;
  el.append(box);
  const c = box.querySelector('.lamcard'), film = box.querySelector('.film'), roll = box.querySelector('.rollers');
  let bubbles = 0, over = false;
  c.onpointerdown = ev => {
    if (over) return;
    ev.stopPropagation(); ev.preventDefault();
    const s = c.offsetWidth / c.getBoundingClientRect().width;   // Papier ist evtl. leicht gedreht/skaliert
    const end = roll.offsetLeft + roll.offsetWidth;               // ganz durch = Kartenanfang hinter den Walzen
    let x0 = ev.clientX - c.offsetLeft / s, lastX = ev.clientX, lastT = performance.now();
    const move = e => {
      const x = Math.max(c.offsetLeft, Math.min(end, (e.clientX - x0) * s)), now = performance.now();
      const v = (e.clientX - lastX) * s / Math.max(1, now - lastT) * 1000;
      lastX = e.clientX; lastT = now;
      if (x <= c.offsetLeft) return;
      // Folie bedeckt den Teil der Karte, der schon durch die Walzen ist
      const done = Math.max(0, Math.min(1, (x + c.offsetWidth - roll.offsetLeft) / c.offsetWidth));
      if (v > LAM_FAST && done > 0 && done < 1) {
        bubbles++;
        const b = document.createElement('i'); b.className = 'bubble';
        b.style.left = `${(1 - done) * 100}%`; b.style.top = `${15 + Math.random() * 70}%`; c.append(b);
      }
      c.style.left = `${x}px`; film.style.width = `${done * 100}%`;
      if (x >= end) finish();
    };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    const finish = () => {
      if (over) return;
      over = true; up(); sfx.paper(); box.classList.add('out');
      setTimeout(() => go(!bubbles), 700);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  };
}

export function applicationDoc(role) {
  const p = randomPerson(), born = [rnd(1, 28), rnd(1, 12), rnd(1940, 1975)];
  let lam = null;   // 'glatt' / 'blasen', sobald laminiert
  const card = `<b>INSTITUT</b><i class="photo"></i><span>${p.name}</span><span class="small">${ROLES[role].name}</span>`;
  return {
    title: `Bewerbung ${p.name}`, cls: 'form application', ref: true,
    render(el) {
      el.innerHTML = `<div class="cv"><h3>Lebenslauf</h3><p>Name: <b>${p.name}</b></p><p>Geboren: <b>${date(...born)}</b></p>
          <p>Bewirbt sich als: <b>${ROLES[role].name}</b></p><p>Erfahrung: ${JOB[role]}, ${rnd(2, 15)} Jahre</p>
          <p>Wesen laut Gutachten: <b>${TRAITS[p.trait].name}</b></p>
          <p class="small">${TRAITS[p.trait].desc} (${traitEffects(TRAITS[p.trait])})</p>
          <p class="small">Einstellen: unterschreiben, stempeln (${HIRE_COST} $), Ausweis laminieren. Ablehnen: wegwerfen.</p>${SIGN}</div>`;
    },
    tool: stampWith('EINGESTELLT', () => (company.money < HIRE_COST ? 'Zu wenig Geld zum Einstellen.' : ''), () => lam, 'ok',
      (el, go) => laminate(el, card, ok => { lam = ok ? 'glatt' : 'blasen'; go(); })),
    cb(res) {
      if (!res) return;   // weggeworfen
      company.hire(role, p);
      if (res === 'glatt') { earn(0, LAM_XP); company.notify(`Ausweis sauber laminiert (+${LAM_XP} XP).`, 'good'); }
      else company.notify('Ausweis mit Luftblasen – hält trotzdem.');
    },
  };
}

// Themen fuer Forschungsprojekte (Sondereinsatz forschung): Forscher misst an der Laborbank, danach Messreihe auswerten
const TOPICS = ['Akustik', 'Materialprüfung', 'Raumvermessung'];


// ---------- Antrag auf Sondereinsatz (Durchschlag-Formular): unterschreiben, stempeln, Durchschlag abreissen ----------
// Expeditionen haben ihren eigenen Antrag in vier Schritten (expedition.js).
export function permitDoc(e, job, cb) {
  const f = { topic: job === 'forschung' ? null : '-' }, j = JOBS[job], no = `${company.day}-${rnd(100, 999)}`;
  return {
    title: `Antrag ${j.name}`, cls: 'form permit', ref: true,
    render(el) {
      el.innerHTML = `<h3>Antrag auf Sondereinsatz <span class="small">Nr. ${no} · Freigabe ${j.special}</span></h3>
        <p>Einsatz: <b>${j.name}</b> · Tag ${company.day}</p><p>Mitarbeiter: <b>${e.name}</b> (${ROLES[e.role].name}) · Pers.-Nr. ${e.pnr}</p>
        ${job === 'forschung' ? `<p>Thema:</p><div>${TOPICS.map(t => `<span class="pick" data-topic="${t}">${t}</span>`).join('')}</div>` : ''}
        <p class="small">Unterschreiben, stempeln = genehmigen (${j.once ? 'einmalig, danach wieder der alte Auftrag' : 'gilt bis Feierabend'}), dann Durchschlag abreißen. Wegwerfen = ablehnen.</p>${SIGN}`;
      choose(el, 'topic', t => { f.topic = t; });
    },
    tool: stampWith('GENEHMIGT', () => (!f.topic ? 'Thema ankreuzen.' : ''), () => true, 'ok', tearOff),
    cb(ok) {
      if (ok) { e.topic = f.topic; company.notify(`${j.name} für ${e.name} genehmigt.`, 'good'); }
      cb(!!ok);
    },
  };
}
// Messschreiber: das Papier laeuft unter der Schreibfeder durch, die Maus fuehrt die Feder auf und ab.
// Vor der Feder zeigt das Geraet die Messung als graue Punktlinie (mit einem Ausschlag irgendwo – Backrooms eben);
// je genauer nachgezogen, desto mehr XP. Danach unterschreiben, stempeln.
const REC_W = 260, REC_H = 110, PEN_X = 170, REC_SPEED = 45, REC_LEN = 8;   // Pixel pro Sekunde, Laufzeit in s
export function curveDoc(e, topic) {
  const A = rnd(20, 34), F = rnd(6, 14) / 10, B = rnd(4, 10), G = rnd(25, 45) / 10, ph = Math.random() * 6;
  const spike = rnd(REC_SPEED * 2, REC_SPEED * (REC_LEN - 2)), up = Math.random() < 0.5 ? -1 : 1;
  const sig = w => REC_H / 2 + A * Math.sin(F * w / 30) + B * Math.sin(G * w / 30 + ph) + up * 26 * Math.exp(-(((w - spike) / 9) ** 2));
  const END = REC_SPEED * REC_LEN, ink = [];
  let pen = REC_H / 2, state = 'wait', err = 0, n = 0;   // wait → run → done
  return {
    title: `Messreihe ${topic}`, cls: 'form curve',
    render(el) {
      el.innerHTML = `<h3>Messreihe · ${topic} · ${e.name}</h3>
        <div class="recorder"><canvas width="${REC_W}" height="${REC_H}"></canvas></div>
        <div class="deck"><button class="go">▶ Papier ab</button><span class="dev"></span></div>
        <p class="small">Papier laufen lassen und die Feder mit der Maus auf der grauen Messlinie halten. Dann unterschreiben, stempeln.</p>${SIGN}`;
      const cv = el.querySelector('canvas'), g = cv.getContext('2d'), info = el.querySelector('.dev');
      cv.onpointermove = ev => { const r = cv.getBoundingClientRect(); pen = clamp((ev.clientY - r.top) / r.height * REC_H, 4, REC_H - 4); };
      let off = 0, last = 0;
      const draw = () => {
        g.fillStyle = '#f4f0e0'; g.fillRect(0, 0, REC_W, REC_H);
        g.fillStyle = '#d8ccb0';
        for (let y = 10; y < REC_H; y += 15) g.fillRect(0, y, REC_W, 1);                               // Rasterlinien
        for (let x = (PEN_X - off) % 30; x < REC_W; x += 30) g.fillRect(Math.round(x), 0, 1, REC_H);   // laufen mit dem Papier
        g.fillStyle = '#7a7468';                                                                        // Messung vor der Feder
        for (let x = PEN_X; x < REC_W; x += 2) { const w = off + x - PEN_X; if (w <= END) g.fillRect(x, Math.round(sig(w)), 2, 2); }
        g.fillStyle = '#1c3a8a';                                                                        // Tinte hinter der Feder
        for (let x = 0; x < PEN_X; x++) { const y = ink[Math.round(off + x - PEN_X)]; if (y !== undefined) g.fillRect(x, Math.round(y), 2, 2); }
        g.fillStyle = '#6a6a72'; g.fillRect(PEN_X, 0, 1, REC_H);                                        // Federarm
        g.fillStyle = '#c0281c'; g.fillRect(PEN_X - 2, Math.round(pen) - 2, 5, 5);                      // Feder
      };
      const tick = now => {
        if (!el.isConnected || state !== 'run') return;
        const dt = Math.min(0.1, (now - last) / 1000); last = now;
        const from = Math.round(off); off = Math.min(END, off + REC_SPEED * dt);
        for (let w = from; w <= Math.round(off); w++) ink[w] = pen;
        err += Math.abs(pen - sig(off)); n++;
        if (off >= END) { state = 'done'; sfx.ding(); info.textContent = `Abweichung ${(err / n).toFixed(1)} mm`; }
        draw(); requestAnimationFrame(tick);
      };
      el.querySelector('.go').onclick = () => {
        if (state !== 'wait') return;
        state = 'run'; last = performance.now(); sfx.click(); info.textContent = 'läuft …'; requestAnimationFrame(tick);
      };
      draw();
    },
    tool: (...a) => stampWith('AUSGEWERTET', () => (state !== 'done' ? 'Erst die Messung aufzeichnen.' : ''),
      () => Math.round(4 + 20 * clamp(1 - (err / n - 3) / 15, 0, 1)))(...a),   // bis 3 px daneben = volle 24 XP, ab 18 px = 4 XP
    cb(res) { earn(0, res); company.notify(`Auswertung ${topic}: +${res} XP.`, res > 15 ? 'good' : ''); },
  };
}

// ---------- Fax der Leitung: kommt jeden Morgen. Druckt Zeile fuer Zeile aus dem Geraet, dann abreissen,
// abzeichnen (unterschreiben, "GELESEN" stempeln) = +5 XP. Wegwerfen kostet nichts – die Leitung merkt es trotzdem. ----------
const FAX_XP = 5, FAX_LINE_MS = 700;
const FAX_NOTES = [
  'Expeditionen nur mit genehmigtem Antrag.', 'Leuchtröhren summen normal. Falls nicht: nicht hinhören.',
  'Zählen Sie Ihre Mitarbeiter. Zählen Sie noch einmal.', 'Türen, die gestern nicht da waren, bleiben zu.',
  'Feuchter Teppich ist kein Grund zur Sorge.', 'Geräusche hinter den Wänden bitte NICHT melden.',
  'Antrag auf neue Kaffeemaschine: abgelehnt.', 'Lächeln Sie bitte in Kamera 3.', 'Ausgang ist dort, wo er immer war.',
];
const FAX_GARBLE = ['▒▒ WIR ▒▒ SEHEN ▒▒ SIE ▒▒', 'ES IST ▒▒▒ HINTER ▒▒ DIR', '▒▒▒▒ NICHT ▒▒ AUFLEGEN ▒▒▒▒'];
export const faxLines = (night = false) => [
  `Tag ${company.day} · Mitteilung der Leitung`, `Kontostand: ${company.money} $ · Personal: ${company.staff.length}`,
  ...(night ? ['Nächtlicher Vorfall. Prüfen Sie Geräte und Räume.'] : []),
  ...shuffle(FAX_NOTES).slice(0, 2), ...(Math.random() < 0.25 ? [pick(FAX_GARBLE)] : []), 'Bitte abzeichnen.',
];
export function faxDoc(lines) {
  let torn = false;
  return {
    title: 'Fax der Leitung', cls: 'form fax', ref: true,
    render(el) {
      el.innerHTML = `<div class="faxhead">▤ FAX · LEITUNG · ${hms(14 * 3600 + rnd(0, 3000)).slice(0, 5)}</div><div class="faxbody"></div>${SIGN}`;
      const body = el.querySelector('.faxbody');
      el.classList.add('printing');
      lines.forEach((l, i) => setTimeout(() => {
        if (!el.isConnected) return;
        const p = document.createElement('p'); p.textContent = l;
        if (l.includes('▒')) p.className = 'garble';
        body.append(p); sfx.type();
        if (i === lines.length - 1) {
          el.classList.remove('printing'); sfx.ding();
          tearOff(el, () => { torn = true; el.classList.add('torn'); el.querySelector('.carbon')?.remove(); }, '✂ – – – hier abreißen (nach unten ziehen) – – –');
        }
      }, (i + 1) * FAX_LINE_MS));
    },
    tool: (...a) => stampWith('GELESEN', () => (!torn ? 'Erst das Fax fertig drucken lassen und abreißen.' : ''), () => true)(...a),
    cb(ok) { if (ok) { earn(0, FAX_XP); company.notify(`Fax abgezeichnet (+${FAX_XP} XP).`, 'good'); } },
  };
}

// ---------- Todesbericht an der Schreibmaschine: in die Zeilen klicken (Rahmen = du tippst), dann einfach drauflostippen –
// jede Taste schreibt den richtigen Buchstaben. Am Zeilenende klingelt es, die naechste Taste schiebt den Wagen zurueck (oder Enter/Hebel).
// Daneben klicken = raus. Abschliessen kostet immer etwas (Bestattung, Angehoerige); wegwerfen = vertuschen, fliegt immer auf. ----------
const CAUSES = ['verhungert', 'verdurstet', 'Erschöpfung', 'Angriff (Wesen)'];
const DEATH_COST = 80, DEATH_HIDDEN = 200, CLEAN_XP = 5;
export function deathDoc(e, why, where) {
  const cause = why.includes('verhungert') ? CAUSES[0] : why.includes('verdurstet') ? CAUSES[1] : why.includes('Erschöpfung') ? CAUSES[2] : CAUSES[3];
  const day = company.day, lines = [`Ursache: ${cause}.`, `Fundort: ${where}, Tag ${day}.`];
  let row = 0, col = 0, active = false;   // row === lines.length = fertig getippt; active = Tasten gehoeren der Schreibmaschine
  return {
    title: `Todesbericht ${e.name}`, cls: 'form death', ref: true,
    render(el) {
      el.innerHTML = `<h3>Todesbericht</h3>
        <p>Verstorben: <b>${e.name}</b> (${ROLES[e.role].name}) · Pers.-Nr. ${e.pnr}</p>
        <div class="typer">${lines.map((l, i) => `<div class="tline" data-r="${i}"><span class="ink"></span><span class="ghost">${l}</span></div>`).join('')}
          <button class="lever" data-tip="Wagen zurück (Enter)">⏎</button></div>
        <p class="small">In die Zeilen klicken und einfach tippen – jede Taste trifft. Daneben klicken = aufhören. Abschließen kostet ${DEATH_COST} $ (Bestattung, Angehörige).
        Wegwerfen = vertuschen (−${DEATH_HIDDEN} $, fliegt immer auf).</p>${SIGN}`;
      const typer = el.querySelector('.typer'), lineEl = r => el.querySelector(`.tline[data-r="${r}"]`);
      const show = () => {
        typer.classList.toggle('active', active && row < lines.length);
        el.querySelectorAll('.tline').forEach((t, i) => {
          t.classList.toggle('on', i === row);
          t.querySelector('.ghost').textContent = i === row ? lines[i].slice(col) : i > row ? lines[i] : '';
        });
      };
      const ret = () => { if (row < lines.length && col >= lines[row].length) { row++; col = 0; sfx.paper(); show(); } };
      el.querySelector('.lever').onclick = ret;
      const focus = ev => {   // rein- bzw. rausklicken
        if (!el.isConnected) return removeEventListener('pointerdown', focus, true);
        active = typer.contains(ev.target); show();
      };
      const key = ev => {
        if (!el.isConnected) return removeEventListener('keydown', key, true);
        if (!active || row >= lines.length || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        if (ev.key !== 'Enter' && ev.key.length !== 1) return;
        ev.preventDefault(); ev.stopImmediatePropagation();   // Tasten gehoeren jetzt der Schreibmaschine, nicht dem Spiel
        if (ev.key === 'Enter' || col >= lines[row].length) return ret();   // Zeile voll: jede Taste = Wagen zurueck
        const s = document.createElement('span');
        s.textContent = lines[row][col++];
        lineEl(row).querySelector('.ink').append(s);
        sfx.type();
        if (col === lines[row].length) sfx.ding();
        show();
      };
      addEventListener('pointerdown', focus, true);
      addEventListener('keydown', key, true);
      show();
    },
    tool: stampWith('ABGESCHLOSSEN', () => (row < lines.length && (row < lines.length - 1 || col < lines.at(-1).length) ? 'Erst den Bericht fertig tippen.' : ''), () => true),   // letzte Zeile braucht kein Enter
    cb(t) {
      if (t === undefined) return fine(DEATH_HIDDEN, `Todesfall ${e.name} nicht gemeldet`);
      company.money -= DEATH_COST;
      company.notify(`Todesbericht ${e.name} abgeschlossen: Bestattung und Angehörige (−${DEATH_COST} $).`, 'warn');
      earn(0, CLEAN_XP); company.notify(`Bericht getippt (+${CLEAN_XP} XP).`, 'good');
    },
  };
}
