// Weltkarte (Taste M): alle Teile der begrenzten Welt nebeneinander, Kacheln wie im Kachel-Editor, je Biom eingefaerbt.
// Gezeigt wird nur, was je aufgedeckt wurde (room.mapped + room.explored); Cheat worldMap.all zeigt alles. Mausrad = Zoom, Ziehen = Verschieben.
import { walkable } from './path.js';
import { MAIN_NAME, worldPlan } from './brmap.js';

export const worldMap = { all: false };
const TINT = { generic: '#c9b94e', classic: '#dcc55a', haus: '#d8cfa0', schule: '#e0dccb', buero: '#b9b6a8', galerie: '#f0f0ea', gemaelde: '#c8843e', fliesen: '#b8d2cc',
  spielzimmer: '#8fb873', musik: '#a3b4c8', wartung: '#8c8a86', weihnacht: '#c8503c', wald: '#5c8a42', waesche: '#a0987c', gemaeldesaal: '#c8843e', draussen: '#c0343a', kopie: '#8a7c38', commercial: '#8a90a0', kelowna: '#d8cf9a' };
const NAME = { generic: 'Generic', classic: 'Classic', haus: 'Haushalt', schule: 'Klassenzimmer', buero: 'Büros', galerie: 'Galerie', gemaelde: 'Gemälde-Galerie', fliesen: 'Fliesenbad',
  spielzimmer: 'Spielzimmer', musik: 'Musik-Zone', wartung: 'Wartung', weihnacht: 'Weihnachts-Zone', wald: 'Hütten-Wald', waesche: 'Wäscheberge', gemaeldesaal: 'Gemälde-Saal', draussen: 'Rotes Draußen', kopie: 'Kopie-Zone', commercial: 'Commercial Office', kelowna: 'Kelowna Branch' };
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

// Lage der Teile: der Weltplan (brmap.js worldPlan), dort liegen Ausgang und Eingang schon Wand an Wand
function layout(parts, seed) {
  const plan = worldPlan(seed), list = [...parts.values()].filter(r => plan.has(r.name));
  return { at: new Map(list.map(r => [r.name, plan.get(r.name)])), list };
}

// ganze Welt einmal in ein Bild malen, 1 Pixel je Kachel
function paint(L) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of L.list) { const o = L.at.get(r.name); x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + r.W); y1 = Math.max(y1, o.y + r.H); }
  const W = x1 - x0, H = y1 - y0, img = new ImageData(W, H), d = img.data;
  const known = (r, x, y) => worldMap.all || r.mapped.has(`${x},${y}`) || r.explored.has(`${x},${y}`);
  const set = (x, y, [a, b, c]) => { const i = (y * W + x) * 4; d[i] = a; d[i + 1] = b; d[i + 2] = c; d[i + 3] = 255; };
  const labels = [];
  for (const r of L.list) {
    const o = L.at.get(r.name), wall = hex(TINT[r.style ?? 'generic'] ?? TINT.generic), floor = wall.map(v => v * 0.42);
    let any = 0;
    const floorAt = (x, y) => walkable(r, x, y);
    for (let y = 0; y < r.H; y++) for (let x = 0; x < r.W; x++) {
      if (!known(r, x, y)) continue;
      if (floorAt(x, y)) { set(o.x - x0 + x, o.y - y0 + y, floor); any++; }
      else if ([-1, 0, 1].some(a => [-1, 0, 1].some(b => floorAt(x + a, y + b)))) set(o.x - x0 + x, o.y - y0 + y, wall);   // Wand wie im Editor, nur an Boden
    }
    for (const ex of r.exits ?? []) if (known(r, ex.x, ex.y)) set(o.x - x0 + ex.x, o.y - y0 + ex.y, [255, 255, 255]);
    if (any) labels.push({ x: o.x - x0 + r.W / 2, y: o.y - y0 + r.H / 2, text: r.style ? NAME[r.style] ?? r.style : r.name === MAIN_NAME ? 'Haupthalle' : r.name });
  }
  const c = document.createElement('canvas');
  c.width = W; c.height = H; c.getContext('2d').putImageData(img, 0, 0);
  return { c, x0, y0, labels };
}

let box = null, view = null, M = null, people = [];
export const mapOpen = () => !!box && !box.hidden;
// parts: Kartenname -> Raum; who: [{ x, y, room }] Leute drueben; seed: company.brSeed (Weltplan)
export function toggleWorldMap(parts, who = [], seed = 0) {
  if (mapOpen()) { box.hidden = true; return; }
  if (!parts.get(MAIN_NAME)) return false;
  if (!box) {
    box = Object.assign(document.createElement('div'), { id: 'worldmap', innerHTML: '<h4>Weltkarte <small>M / Esc schließt · Mausrad = Zoom · Ziehen = Verschieben</small></h4><canvas></canvas>' });
    document.body.append(box);
    const cv = box.querySelector('canvas');
    cv.onwheel = ev => { ev.preventDefault(); const k = ev.deltaY < 0 ? 1.25 : 0.8; view.ox = ev.offsetX - (ev.offsetX - view.ox) * k; view.oy = ev.offsetY - (ev.offsetY - view.oy) * k; view.s *= k; draw(); };
    cv.onpointerdown = ev => { cv.setPointerCapture(ev.pointerId); view.drag = { x: ev.clientX - view.ox, y: ev.clientY - view.oy }; };
    cv.onpointermove = ev => { if (view.drag) { view.ox = ev.clientX - view.drag.x; view.oy = ev.clientY - view.drag.y; draw(); } };
    cv.onpointerup = () => { view.drag = null; };
  }
  box.hidden = false;
  const L = layout(parts, seed);
  M = { ...paint(L), at: L.at };
  people = who;
  const cv = box.querySelector('canvas'), w = cv.width = cv.clientWidth, h = cv.height = cv.clientHeight, s = Math.min(w / M.c.width, h / M.c.height) * 0.95;
  view = { s, ox: (w - M.c.width * s) / 2, oy: (h - M.c.height * s) / 2 };
  const o = who[0] && M.at.get(who[0].room?.name);
  if (o) { view.s = Math.max(s, 4); view.ox = w / 2 - (o.x - M.x0 + who[0].x) * view.s; view.oy = h / 2 - (o.y - M.y0 + who[0].y) * view.s; }   // Erkunder drueben: auf ihn zoomen
  draw();
  return true;
}
function draw() {
  const cv = box.querySelector('canvas'), g = cv.getContext('2d'), { s, ox, oy } = view, P = (x, y) => [ox + x * s, oy + y * s];
  g.fillStyle = '#16151f'; g.fillRect(0, 0, cv.width, cv.height);
  g.imageSmoothingEnabled = false;
  g.drawImage(M.c, ox, oy, M.c.width * s, M.c.height * s);
  g.font = '12px monospace'; g.textAlign = 'center'; g.fillStyle = '#d8d0b8';
  for (const t of M.labels) g.fillText(t.text, ...P(t.x, t.y));
  for (const e of people) {   // Erkunder: roter Punkt
    const o = M.at.get(e.room?.name);
    if (!o) continue;
    const [x, y] = P(o.x - M.x0 + e.x, o.y - M.y0 + e.y);
    g.fillStyle = '#ff3a2a'; g.fillRect(x - 3, y - 3, 6, 6);
  }
}
