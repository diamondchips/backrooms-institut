// Golfcart: weisses Elektro-Nutzfahrzeug fuer Expeditionen. Faehrt auf Kachelwegen (path.js, Weg plant main.js ueber driveRover),
// beschleunigt und bremst weich und lenkt in Kurven statt auf der Stelle zu drehen.
// Gezeichnet wie die Figuren: 3D-Punkte -> Pixel in einem eigenen Sprite, dann dunkler 1-Pixel-Umriss.
// Zwei Ebenen (hinter / vor den Sitzenden), damit Fahrer und Beifahrer richtig im Sitz stecken.
import { toScreen, fillConvex } from './iso.js';
import { box } from './rover.js';
import { walkable } from './path.js';
import { FOLD } from './props.js';

const MAX = 2.0, ACC = 1.4, BRAKE = 2.4, TURN = 1.8, TURN_ACC = 5;   // Kacheln/s, Kacheln/s², Bremsen, Lenken (rad/s, rad/s²)
const K = 1.5, KZ = 1.3;                                // Groesse: Masse unten (Kacheln / Hoehen-Einheiten) werden so skaliert
const WR = 0.15, WRZ = 4.2;                             // Radius der Raeder (Kacheln vor K, Hoehe vor KZ)

export const makeCart = (room, x, y, angle = Math.PI / 4) => ({ room, x, y, angle, v: 0, w: 0, roll: 0, path: [], driver: null, passenger: null });

const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v, m) => Math.max(-m, Math.min(m, v));
export function updateCart(c, dt) {
  c.w ??= 0; c.roll ??= 0;
  const n = c.path[0];
  if (!n) { c.v = Math.max(0, c.v - BRAKE * dt); c.w += clamp(-c.w, TURN_ACC * dt); c.angle += c.w * dt; c.steer = c.w / TURN; c.roll += c.v * dt / (WR * K); return; }
  const gx = n.x + 0.5, gy = n.y + 0.5, dx = gx - c.x, dy = gy - c.y, d = Math.hypot(dx, dy);
  if (d < 0.35 && c.path.length > 1 || d < 0.2) { c.path.shift(); return; }   // Ecken schneiden: schon zur naechsten Kachel lenken
  const diff = wrap(Math.atan2(dy, dx) - c.angle);
  c.w += clamp(clamp(diff * 3, TURN) - c.w, TURN_ACC * dt);   // Lenkrad wird weich eingeschlagen und zurueckgedreht
  c.angle += c.w * dt; c.steer = c.w / TURN;   // Einschlag -1..1 fuer Lenkrad und Haende des Fahrers
  let rest = d;   // Restweg bis zum Ziel: rechtzeitig bremsen
  for (let i = 1; i < c.path.length; i++) rest += Math.hypot(c.path[i].x - c.path[i - 1].x, c.path[i].y - c.path[i - 1].y);
  const want = Math.min(MAX * Math.max(0.15, Math.cos(diff)), Math.sqrt(2 * BRAKE * rest) + 0.15);   // in Kurven langsamer
  c.v += Math.max(-BRAKE * dt, Math.min(ACC * dt, want - c.v));
  const step = c.v * dt, fx = Math.cos(c.angle), fy = Math.sin(c.angle);
  const nx = d <= step ? gx : c.x + fx * step, ny = d <= step ? gy : c.y + fy * step;   // faehrt in Blickrichtung: lenkt im Bogen zum Ziel
  if (!walkable(c.room, Math.floor(nx + fx * 0.8), Math.floor(ny + fy * 0.8)) || !walkable(c.room, Math.floor(nx), Math.floor(ny))) { c.v = 0; if (Math.abs(diff) < 0.3) c.path = []; return; }   // Wand vorn: anhalten (dreht weiter, falls das Ziel woanders liegt)
  c.roll += step / (WR * K);   // Raeder drehen sich mit
  c.x = nx; c.y = ny;
  if (d <= step) c.path.shift();
}

// Sitzplatz: side -1 = Fahrer, +1 = Beifahrer (Fusspunkt der sitzenden Figur)
export function cartSeat(c, side) {
  const f = { x: Math.cos(c.angle), y: Math.sin(c.angle) }, q = { x: -f.y, y: f.x };
  return { x: c.x + (f.x * 0.02 + q.x * side * 0.17) * K, y: c.y + (f.y * 0.02 + q.y * side * 0.17) * K };
}

// Farben nach der Vorlage: weisser Kunststoff, cremefarbenes Polster, schwarzes Fahrgestell, helle Felgen
const WHITE = { top: '#f2f0e6', light: '#e0ddd0', dark: '#bab6a8' };
const CREAM = { top: '#f4ecd2', light: '#e2d8b8', dark: '#c4b998' };
const DARK = { top: '#38383c', light: '#2a2a2e', dark: '#1c1c20' };
const TIRE = { top: '#2c2c30', light: '#1c1c1f', dark: '#121214' };
const STEEL = { top: '#c8c8c4', light: '#a8a8a4', dark: '#7c7c78' };
const CASE = { top: '#2a2a31', light: '#1d1d22', dark: '#131316' };   // schwarzer Ausruestungskoffer (wie player.js)

const SPR = document.createElement('canvas');
SPR.width = 240; SPR.height = 200;
const sg = SPR.getContext('2d', { willReadFrequently: true });
function outline() {   // wie Player.outline: dunkler 1-Pixel-Rand um alles Gemalte
  const W = SPR.width, H = SPR.height, img = sg.getImageData(0, 0, W, H), d = img.data, edge = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (!d[i * 4 + 3] && (d[i * 4 - 1] || d[i * 4 + 7] || d[(i - W) * 4 + 3] || d[(i + W) * 4 + 3])) edge.push(i);
  }
  for (const i of edge) d.set([0x17, 0x12, 0x1d, 255], i * 4);
  sg.putImageData(img, 0, 0);
}

// riders(): zeichnet die Sitzenden (main.js) – zwischen den beiden Ebenen
export function drawCart(ctx, c, riders) {
  const f = { x: Math.cos(c.angle), y: Math.sin(c.angle) }, q = { x: -f.y, y: f.x };
  const near = q.x + q.y > 0 ? 1 : -1, front = f.x + f.y > 0;   // Seite zur Kamera; Bug zur Kamera?
  const W = (a, s, z) => toScreen(c.x + (f.x * a + q.x * s) * K, c.y + (f.y * a + q.y * s) * K, z * KZ);
  const B = (a, s, len, wid, z0, h, col) => box(sg, c, a * K, s * K, len * K, wid * K, z0 * KZ, h * KZ, col);
  const disc = (a, s, z, r, rz, col, onFront) => fillConvex(sg, Array.from({ length: 14 }, (_, i) => {
    const t = i / 7 * Math.PI;
    return onFront ? W(a, s + Math.cos(t) * r, z + Math.sin(t) * rz) : W(a + Math.cos(t) * r, s, z + Math.sin(t) * rz);
  }), col);
  const dots = (pts, col) => { sg.fillStyle = col; for (const p of pts) sg.fillRect(Math.round(p.x), Math.round(p.y), 2, 2); };
  const bar = (p, q2, col, n = 12) => dots(Array.from({ length: n + 1 }, (_, i) => ({ x: p.x + (q2.x - p.x) * i / n, y: p.y + (q2.y - p.y) * i / n })), col);

  const wheel = (a, s) => {   // rund: Reifen als Scheiben ueber die Breite, aussen helle Felge mit Speichen, die sich mit c.roll drehen
    for (let j = -2; j <= 2; j++) disc(a, s + j * near * 0.03, WRZ, WR, WRZ, j === 2 ? TIRE.light : TIRE.dark);   // von hinten nach vorn
    if (s * near < 0) return;
    const o = s + near * 0.066;
    disc(a, o, WRZ, WR * 0.62, WRZ * 0.62, '#d4d4cc');
    for (let k = 0; k < 4; k++) {
      const t = (c.roll ?? 0) * -near + k * Math.PI / 2;   // Drehsinn passend zur Fahrtrichtung auf der sichtbaren Seite
      bar(W(a, o, WRZ), W(a + Math.cos(t) * WR * 0.58, o, WRZ + Math.sin(t) * WRZ * 0.58), '#77777a', 4);
    }
    disc(a, o, WRZ, WR * 0.2, WRZ * 0.2, '#5a5a5e');
  };
  const chassis = () => { B(0, 0, 1.36, 0.5, 2.5, 2, DARK); B(0.02, 0, 1.28, 0.62, 3, 2.5, DARK); };   // Rahmen, schwarze Schuerze
  const cowl = () => {   // runde weisse Nase: drei Stufen nach oben schmaler; Scheinwerfer, schwarze Stossleiste
    B(0.57, 0, 0.3, 0.64, 5.5, 6.5, WHITE); B(0.55, 0, 0.26, 0.6, 12, 2.2, WHITE); B(0.52, 0, 0.2, 0.52, 14.2, 1.4, WHITE);
    B(0.73, 0, 0.03, 0.5, 4, 2.2, DARK);
    if (front) for (const s of [-0.2, 0.2]) { disc(0.722, s, 10.5, 0.055, 1.7, '#2a2a2e', true); disc(0.723, s, 10.5, 0.032, 1, '#f0ecc8', true); }
  };
  const steer = () => {   // schraege Lenksaeule, ovales Lenkrad vor dem Fahrer
    const rot = (c.steer ?? 0) * 1.3, rim = t => W(0.3 + Math.sin(t) * 0.03, -0.17 + Math.cos(t) * 0.1, 15 - Math.sin(t) * 1.8);   // Hoehe/Lage passend zu den Haenden (player.js 'drive')
    bar(W(0.42, -0.17, 6), W(0.31, -0.17, 14.5), '#1c1c20');
    dots(Array.from({ length: 20 }, (_, i) => rim(i / 10 * Math.PI)), '#1c1c20');
    bar(rim(rot), rim(rot + Math.PI), '#3a3a40', 8);   // Speiche dreht mit dem Einschlag
  };
  const floor = () => { B(0.27, 0, 0.3, 0.58, 5, 0.6, DARK); B(0.27, near * 0.31, 0.26, 0.02, 3.4, 2, STEEL); };   // Trittbrett, Blech-Stufe
  const seat = () => {
    B(-0.04, 0, 0.34, 0.62, 5, 6, WHITE); B(-0.04, 0, 0.36, 0.64, 11, 1.6, CREAM);          // Sitzkasten, Polster
    for (const s of [-0.31, 0.31]) B(0.06, s, 0.22, 0.03, 12.8, 0.8, DARK);                  // Haltegriffe
  };
  const back = () => { for (const s of [-0.15, 0.15]) { B(-0.2, s, 0.08, 0.28, 12.6, 7, WHITE); B(-0.2, s, 0.07, 0.24, 19.6, 1, WHITE); } };   // zwei runde Lehnen-Polster
  const rear = () => {   // dunkles Regal hinter dem Sitz, weisser Heckkasten, leere Ladeflaeche, Buegel hinten
    B(-0.3, 0, 0.18, 0.6, 5, 6.5, DARK);
    for (const z of [7.5, 9.5]) bar(W(-0.38, near * 0.301, z), W(-0.22, near * 0.301, z), '#8a8a86', 6);
    B(-0.58, 0, 0.4, 0.62, 5, 6.5, WHITE); B(-0.55, 0, 0.52, 0.68, 11.5, 1.4, DARK);
    for (const s of [-0.12, 0.12]) B(-0.79, s, 0.03, 0.03, 12.9, 6, DARK);
    B(-0.79, 0, 0.03, 0.27, 18.9, 0.8, DARK);
    // Koffer der Sitzenden liegen flach auf der Ladeflaeche, der zweite obenauf
    // wie in der Hand: schwarzer flacher Koffer, hellere Deckelfuge rundum, Griff an der Schmalseite (hier nach hinten)
    [c.driver, c.passenger].filter(e => e?.hasCase).forEach((_, i) => {
      const z = 12.9 + i * 2.3, end = -0.55 - 0.22;
      B(-0.55, 0, 0.44, 0.46, z, 2.2, CASE);
      bar(W(-0.77, near * 0.23, z + 1.3), W(-0.33, near * 0.23, z + 1.3), '#3c3c46', 10);   // Deckelfuge (nur sichtbare Seiten)
      if (!front) { bar(W(end, -0.23, z + 1.3), W(end, 0.23, z + 1.3), '#3c3c46', 10);
      bar(W(end - 0.03, -0.08, z + 1.1), W(end - 0.03, 0.08, z + 1.1), '#08080a', 5); }   // Griff
    });
    // Klappmoebel (props.js) zusammengeklappt obenauf gestapelt, quer zur Fahrtrichtung
    const z0 = 12.9 + [c.driver, c.passenger].filter(e => e?.hasCase).length * 2.3;
    // Klappmoebel flach gestapelt, PCs als Wuerfel obenauf, je zwei nebeneinander (Masse vor K/KZ: 0.27 x 0.27 Kacheln, 7 hoch = Gehaeuse wie props.js)
    const load = c.load ?? [], flat = load.filter(k => k !== 'pc'), pcs = load.length - flat.length;
    flat.forEach((k, i) => B(-0.55, 0, FOLD[k].wid, FOLD[k].len * 0.8, z0 + i * 1.6, 1.6, FOLD[k].col));
    const zp = z0 + flat.length * 1.6;
    for (let j = 0; j < pcs; j++) {
      const s = pcs - (j & ~1) > 1 ? (j % 2 ? 0.15 : -0.15) * -near : 0;   // hintere Seite zuerst; ein einzelner steht mittig
      B(-0.55, s, 0.27, 0.27, zp + (j >> 1) * 7, 7, FOLD.pc.col);
    }
  };
  const layer = paint => {
    const o = toScreen(c.x, c.y), ox = Math.round(o.x) - SPR.width / 2, oy = Math.round(o.y) - 130;
    sg.clearRect(0, 0, SPR.width, SPR.height);
    sg.save(); sg.translate(-ox, -oy); paint(); sg.restore();
    outline();
    ctx.globalAlpha = c.alpha ?? 1; ctx.drawImage(SPR, ox, oy); ctx.globalAlpha = 1;   // alpha < 1: faehrt gerade ins Portal
  };

  fillConvex(ctx, [[0.82, 0.4], [0.82, -0.4], [-0.86, -0.4], [-0.86, 0.4]].map(([a, s]) => W(a, s, 0)), 'rgba(20, 10, 30, 0.3)');   // Schatten dreht mit
  // was hinter den Sitzenden liegt, dann sie selbst, dann was davor liegt
  layer(() => {
    wheel(0.48, -near * 0.33); wheel(-0.5, -near * 0.33); chassis();
    if (front) { rear(); back(); seat(); floor(); } else { cowl(); steer(); floor(); seat(); }
  });
  riders();
  layer(() => {
    if (front) { steer(); cowl(); } else { back(); rear(); }
    wheel(0.48, near * 0.33); wheel(-0.5, near * 0.33);
  });
}
