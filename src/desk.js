// Schreibtisch im Stil von Papers, Please: freie Tischflaeche, Papiere lassen sich greifen und verschieben.
// Stift und Stempel: anklicken = anheben, Klick benutzt, links ablegen.
// Vorgaenge liegen in company.inbox (papers.js); done(ergebnis) nimmt einen heraus und ruft sein cb(ergebnis).
import { company } from './company.js';
import { FIXED } from './papers.js';
import { sfx } from './sound.js';
import { icon, iconURL } from './icons.js';
import { openPC } from './pcui.js';
import { addDecor } from './deskdecor.js';

const root = document.getElementById('desk');
export const deskOpen = () => !root.hidden;
const els = new Map();       // Vorgang -> Papier auf dem Tisch
const docOf = new WeakMap(); // Papier -> Vorgang
let z = 10, slot = 0, built = false, decor = null;   // decor: Lampe, Uhr, Tasse, Ablagen (deskdecor.js)

// ---------- Greifen und Verschieben ----------
function grab(el, onDrop) {
  el.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 || ev.target.closest('button, input, li, .pick, .carbon, .clue')) return;
    ev.preventDefault();
    const r = el.getBoundingClientRect(), t = root.getBoundingClientRect();
    const ox = ev.clientX - r.left, oy = ev.clientY - r.top;
    el.style.zIndex = ++z;
    el.classList.add('held');
    if (el.classList.contains('paper')) sfx.paper();
    const move = e => { el.style.left = `${e.clientX - t.left - ox}px`; el.style.top = `${e.clientY - t.top - oy}px`; };
    const up = e => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      el.classList.remove('held');
      onDrop?.(e);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
}

// ---------- Werkzeuge: Klick hebt an (folgt der Maus), Klick benutzt (Stift: gedrueckt halten = schreiben),
// zurueck in die Ablage: wieder ganz nach links bringen und klicken ----------
const TOOLS = [['stempel', 'Stempel: anklicken zum Anheben, Klick aufs Papier stempelt'], ['stift', 'Stift: anklicken zum Anheben, gedrückt halten schreibt']];
const TIP = { stift: { x: 6, y: 66 }, stempel: { x: 36, y: 66 } };   // Spitze / Stempelflaeche im 72er-Kasten
const SHELF = 120;   // links davon wird ein gehaltenes Werkzeug abgelegt
let held = null, inking = false, swallow = false;   // held = { el, name, home }; swallow: Klick gehoerte dem Werkzeug

function follow(e) {
  if (!held) return;
  const t = root.getBoundingClientRect(), tp = TIP[held.name];
  held.el.style.left = `${e.clientX - t.left - tp.x}px`; held.el.style.top = `${e.clientY - t.top - tp.y}px`;
  if (inking) write(e);
}
function useTool(ev) {
  swallow = false;
  if (!held || ev.button !== 0 || ev.target.closest('button')) return;
  ev.preventDefault(); ev.stopPropagation();   // Papier darunter nicht greifen
  swallow = true; follow(ev);
  if (ev.clientX - root.getBoundingClientRect().left < SHELF) return putBack();
  if (held.name === 'stift') { inking = true; last = null; write(ev); return; }
  held.el.classList.add('press'); setTimeout(() => held?.el.classList.remove('press'), 150);
  const paper = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.paper'), doc = paper && docOf.get(paper);
  if (!doc?.tool) return;
  const r = paper.getBoundingClientRect();
  doc.tool(held.name, paper, { x: ev.clientX - r.left, y: ev.clientY - r.top }, res => finish(doc, res));
}
function putBack() {
  if (!held) return;
  held.el.classList.remove('held'); held.home(); held = null; inking = false;
  sfx.click();
}

// Stift auf einem Unterschriftsfeld (canvas.sign): Linie ziehen; dataset.ink = geschriebene Strecke
let last = null;
function write(e) {
  const c = document.elementFromPoint(e.clientX, e.clientY);
  if (!c?.classList.contains('sign')) { last = null; return; }
  const r = c.getBoundingClientRect(), p = { c, x: (e.clientX - r.left) * c.width / r.width, y: (e.clientY - r.top) * c.height / r.height };
  if (last?.c === c) {
    const g = c.getContext('2d');
    g.strokeStyle = '#1c2a6a'; g.lineWidth = 2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x, p.y); g.stroke();
    c.dataset.ink = (+c.dataset.ink || 0) + Math.hypot(p.x - last.x, p.y - last.y);
    if (Math.random() < 0.3) sfx.pen();
  }
  last = p;
}
export const signed = el => { const c = el.querySelector('canvas.sign'); return !c || +c.dataset.ink > 80; };

function addTool([name, tip], i) {
  const el = document.createElement('div');
  el.className = 'dtool'; el.dataset.tip = tip; el.dataset.tool = name;
  el.innerHTML = `<img src="${iconURL(name)}" alt="${name}">`;
  const home = () => { el.style.top = ''; el.style.left = '24px'; el.style.bottom = `${14 + i * 84}px`; };   // links uebereinander, neben dem Eingang
  home();
  el.addEventListener('pointerdown', ev => {
    if (held || ev.button !== 0) return;   // gehalten: useTool entscheidet
    ev.preventDefault(); ev.stopPropagation();
    held = { el, name, home }; el.classList.add('held'); el.style.zIndex = ++z;
    sfx.click(); follow(ev);
  });
  root.append(el);
}

export function imprint(el, at, text, kind = '') {
  sfx.stamp();
  const s = document.createElement('span');
  s.className = `imprint ${kind}`; s.textContent = text;
  s.style.left = `${at.x - 45}px`; s.style.top = `${at.y - 14}px`;
  el.append(s);
}

// Durchschlag unten am Formular: nach unten ziehen = abreissen, dann go()
export function tearOff(el, go, text = 'Durchschlag · Kopie für die Akte – nach unten abreißen') {
  const c = document.createElement('div');
  c.className = 'carbon'; c.textContent = text;
  c.onpointerdown = ev => {
    const y0 = ev.clientY;
    c.setPointerCapture(ev.pointerId);
    c.onpointermove = e => {
      c.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px) rotate(${Math.max(0, e.clientY - y0) / 12}deg)`;
      if (e.clientY - y0 < 40 || c.classList.contains('torn')) return;
      c.classList.add('torn'); sfx.paper();
      setTimeout(go, 350);
    };
  };
  el.append(c);
}

// ---------- Papiere auf dem Tisch ----------
function draw(doc, el) {
  el.innerHTML = '';
  doc.render(el, res => finish(doc, res));
  if (doc.ref) {                                           // ablehnen / wegwerfen
    const x = document.createElement('button');
    x.className = 'x'; x.textContent = '×'; x.title = 'Wegwerfen';
    x.onclick = () => finish(doc);
    el.append(x);
  }
}

function addPaper(doc, x, y) {
  const el = document.createElement('div');
  el.className = `paper ${doc.cls}`;
  els.set(doc, el); docOf.set(el, doc);
  draw(doc, el); grab(el);
  el.style.left = `${x}px`; el.style.top = `${y}px`; el.style.zIndex = ++z;
  root.append(el);
  return el;
}

function finish(doc, res) {
  const i = company.inbox.indexOf(doc);
  if (i < 0) return;                                       // schon erledigt (doppelt gestempelt)
  company.inbox.splice(i, 1);
  doc.trash = res === undefined;                           // weggeworfen: nicht in den Ausgang
  doc.cb?.(res);
}

// ---------- Tisch aufbauen und mit dem Posteingang abgleichen ----------
function build() {
  root.innerHTML = `<p class="desk-hint">Neues kommt im Eingang an · Werkzeug anklicken = anheben, links ablegen · erst unterschreiben, dann stempeln · Erledigtes wandert in den Ausgang</p>
    <button class="desk-close">Zurück ins Institut</button>
    <button class="desk-pc" data-tip="Computer: Kameras, Terminal, Einkaufen">${icon('computer')}<span>Computer</span></button>`;
  root.querySelector('.desk-close').onclick = () => toggleDesk(false);
  root.querySelector('.desk-pc').onclick = () => openPC(null, 'Schreibtisch der Leitung');
  decor = addDecor(root);
  for (const [doc, x, y] of FIXED) addPaper(doc, x < 0 ? root.clientWidth + x : x, y);
  root.addEventListener('click', ev => { if (ev.target.closest('.pick, button')) sfx.click(); });
  TOOLS.forEach(addTool);
  root.addEventListener('pointerdown', useTool, true);   // Capture: vor dem Greifen der Papiere
  root.addEventListener('click', ev => { if (swallow) { swallow = false; ev.stopPropagation(); } }, true);   // kein Klick auf Auswahlfelder darunter
  addEventListener('pointermove', follow);
  addEventListener('pointerup', () => { inking = false; last = null; });
}

// jeden Frame aus der Oberflaeche: neue Vorgaenge hinlegen, erledigte wegraeumen, veraltete neu zeichnen
export function refreshDesk() {
  if (root.hidden) return;
  for (const doc of company.inbox) if (!els.has(doc)) { const p = decor.inAt(slot++); addPaper(doc, p.x, p.y); }
  for (const [doc, el] of els) {
    if (!doc.fixed && !company.inbox.includes(doc)) { decor.file(el, doc.trash); els.delete(doc); }
    else if (doc.stale?.()) draw(doc, el);
  }
  decor.tick(performance.now());
}

export function toggleDesk(open = root.hidden) {
  if (!open) putBack();
  root.hidden = !open;
  if (open && !built) { built = true; build(); }
  refreshDesk();
}
