// Rover: ferngesteuertes Kettenfahrzeug mit Kamerakopf (Expeditionsausruestung). Faehrt langsam auf Kachelwegen (path.js),
// gezeichnet als gedrehte Iso-Quader: Ketten, Wanne, Hals, Kamerakopf mit Linse in Fahrtrichtung.
import { findPath } from './path.js';
import { toScreen, fillConvex } from './iso.js';

export const ROVER_SPEED = 0.8, ROVER_SIGHT = 5;   // Kacheln pro Sekunde (Mensch ~2), Sichtradius der Kamera

export const makeRover = (room, x, y, angle = Math.PI / 4) => ({ room, x, y, angle, path: [] });

// Weg zur Kachel (tx, ty) planen; false, wenn er dort nicht hinkommt
export function driveRover(r, tx, ty) {
  const p = findPath(r.room, r, (a, b) => a === tx && b === ty);
  if (p) r.path = p;
  return !!p;
}

export function updateRover(r, dt, speed = ROVER_SPEED) {   // auch fuer den Golfcart (cart.js), nur schneller
  const n = r.path[0];
  if (!n) return;
  const gx = n.x + 0.5, gy = n.y + 0.5, dx = gx - r.x, dy = gy - r.y, d = Math.hypot(dx, dy);
  const diff = Math.atan2(Math.sin(Math.atan2(dy, dx) - r.angle), Math.cos(Math.atan2(dy, dx) - r.angle));
  r.angle += diff * Math.min(1, dt * 5);
  if (Math.abs(diff) > 0.6) return;   // erst drehen, dann fahren (Kettenfahrzeug)
  const step = speed * dt;
  if (d <= step) { r.x = gx; r.y = gy; r.path.shift(); } else { r.x += dx / d * step; r.y += dy / d * step; }
}

// Gedrehter Quader: Mitte (cx, cy) in Kacheln, Laenge entlang der Fahrtrichtung, Breite quer, z0..z0+h in Hoehen-Einheiten.
// Sichtbar sind Seiten, deren Normale zur Kamera (+x+y) zeigt, dann die Oberseite.
export function box(ctx, r, along, side, len, wid, z0, h, { top, light, dark }) {
  const f = { x: Math.cos(r.angle), y: Math.sin(r.angle) }, q = { x: -f.y, y: f.x };
  const cx = r.x + f.x * along + q.x * side, cy = r.y + f.y * along + q.y * side;
  const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => ({ x: cx + f.x * a * len / 2 + q.x * b * wid / 2, y: cy + f.y * a * len / 2 + q.y * b * wid / 2 }));
  const P = (p, z) => toScreen(p.x, p.y, z);
  c.forEach((a, i) => {
    const b = c[(i + 1) % 4], nx = (a.x + b.x) / 2 - cx, ny = (a.y + b.y) / 2 - cy;   // Aussennormale: Kantenmitte minus Mitte
    if (nx + ny > 0) fillConvex(ctx, [P(a, z0), P(b, z0), P(b, z0 + h), P(a, z0 + h)], nx > ny ? dark : light);
  });
  fillConvex(ctx, c.map(p => P(p, z0 + h)), top);
}

// Farben nach den Vorlagen: helles Khaki fuer Wanne und Kopf, olivgraue Seitenplatten, fast schwarze Gummiketten
const BEIGE = { top: '#d8cc9a', light: '#c2b684', dark: '#9e9466' };
const CREAM = { top: '#e6dcae', light: '#d2c798', dark: '#ada276' };
const PLATE = { top: '#9a9878', light: '#86846a', dark: '#6a6954' };
const TRACK = { top: '#34342e', light: '#262622', dark: '#1a1a18' };
export function drawRover(ctx, r) {
  const f = { x: Math.cos(r.angle), y: Math.sin(r.angle) }, q = { x: -f.y, y: f.x };
  const near = q.x + q.y > 0 ? 1 : -1, front = f.x + f.y > -0.05;   // Seite (+q/-q) zur Kamera; Vorderseite sichtbar?
  const K = 0.75;   // Gesamtgroesse: alle Masse unten werden skaliert
  const W = (along, side, z) => toScreen(r.x + (f.x * along + q.x * side) * K, r.y + (f.y * along + q.y * side) * K, z * K);
  const B = (along, side, len, wid, z0, h, c) => box(ctx, r, along * K, side * K, len * K, wid * K, z0 * K, h * K, c);
  const seg = (a, b, col) => {   // 1-Pixel-Linie auf einer Flaeche
    const n = Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))) || 1;
    ctx.fillStyle = col;
    for (let i = 0; i <= n; i++) ctx.fillRect(Math.round(a.x + (b.x - a.x) * i / n), Math.round(a.y + (b.y - a.y) * i / n), 1, 1);
  };
  const disc = (along, side, z, ry, rz, col, flat = 'side') => fillConvex(ctx, Array.from({ length: 12 }, (_, i) => {
    const c = Math.cos(i / 6 * Math.PI), s = Math.sin(i / 6 * Math.PI);
    return flat === 'side' ? W(along + c * ry, side, z + s * rz) : W(along, side + c * ry, z + s * rz);   // auf Seiten- bzw. Vorderflaeche
  }), col);
  const track = side => {
    B(0, side, 0.72, 0.14, 0, 6, TRACK);
    if (side * near < 0) return;
    const o = side + near * 0.07;                                            // Aussenflaeche der vorderen Kette
    for (let a = -0.33; a <= 0.33; a += 0.1) seg(W(a, o, 0.5), W(a, o, 5.5), '#121210');   // Rippen
    for (const a of [-0.22, 0, 0.22]) { disc(a, o, 3, 0.07, 2, '#4a4a42'); disc(a, o, 3, 0.03, 1, '#8a8670'); }   // Laufraeder
  };
  const plate = side => B(-0.02, side, 0.62, 0.04, 4, 6, PLATE);   // hohe Seitenplatte ueber der Kette

  const s = toScreen(r.x, r.y);
  ctx.fillStyle = 'rgba(20, 10, 30, 0.3)'; ctx.fillRect(Math.round(s.x - 10), Math.round(s.y - 3), 20, 6);   // Schatten
  track(-near * 0.25); plate(-near * 0.3);                                   // hintere Seite
  B(0, 0, 0.54, 0.4, 2, 8, BEIGE);                                 // Wanne
  B(0.3, 0, 0.06, 0.34, 2, 4, CREAM);                              // Stossstange vorn
  if (front) {                                                               // Kuehlergitter und Griffmulde vorn
    for (const z of [5.5, 7, 8.5]) seg(W(0.27, -0.13, z), W(0.27, 0.13, z), '#5e5838');
    seg(W(0.33, -0.08, 3), W(0.33, 0.08, 3), '#6e6644');
  }
  B(-0.05, 0, 0.3, 0.26, 10, 1.5, CREAM);                         // Deckel oben
  track(near * 0.25); plate(near * 0.3);                                     // vordere Seite
  B(0.02, 0, 0.12, 0.12, 11.5, 1.5, TRACK);                        // Gewindestange
  B(0.02, 0, 0.16, 0.16, 13, 2.5, CREAM);                         // Pilzkappe
  B(0.02, 0, 0.3, 0.48, 15.5, 5.5, BEIGE);                         // Kamerakopf, breit quer
  B(0.02, 0, 0.31, 0.49, 21, 0.8, CREAM);                       // Kante oben
  if (front) {
    const a = 0.175, side = -near * 0.13;                                    // Linse an der Ecke zur Kamera, Fenster gegenueber
    disc(a, side, 18.3, 0.1, 2.6, '#7a7250', 'front');
    disc(a, side, 18.3, 0.075, 1.9, '#0c0c0e', 'front');
    ctx.fillStyle = '#6a6a70'; const g = W(a, side + 0.03, 19.2); ctx.fillRect(Math.round(g.x), Math.round(g.y), 1, 1);   // Glanz
    fillConvex(ctx, [W(a, -side - 0.06, 17.5), W(a, -side + 0.06, 17.5), W(a, -side + 0.06, 19.5), W(a, -side - 0.06, 19.5)], '#2a2820');   // Sichtfenster
  }
}
