// Isometrische 2D-Grundlagen: Projektion und pixelgenaues Fuellen von Flaechen.
// Welt: x/y in Kacheln, z in Hoehen-Einheiten. Eine Kachel = 32S x 16S Pixel (2:1), 1 z-Einheit = S Pixel.
export const S = 1.5;                     // Detailfaktor: alle Masse sind in "S=1-Einheiten" angegeben
// Groesse der gezeichneten Welt: passt fuer Backrooms bis 169 breit x 48 hoch (brmap.js "main chambre").
// Grenzen: links ORIGIN.x >= Hoehe * 24, rechts ORIGIN.x + Breite * 24, unten ORIGIN.y + (Breite + Hoehe) * 12.
// Pro Bild wird nur der sichtbare Ausschnitt gezeichnet (main.js), Hintergruende sind nur so gross wie ihre Karte (office.js).
export const VIEW_W = 5340, VIEW_H = 2770;
const HALF_W = 16 * S, HALF_H = 8 * S;
const ORIGIN = { x: 1212, y: 100 };       // Bildschirmposition von Welt (0, 0)

export const toScreen = (x, y, z = 0) => ({
  x: ORIGIN.x + (x - y) * HALF_W,
  y: ORIGIN.y + (x + y) * HALF_H - z * S,
});

export function toWorld(sx, sy) {
  const a = (sx - ORIGIN.x) / HALF_W, b = (sy - ORIGIN.y) / HALF_H;
  return { x: (a + b) / 2, y: (b - a) / 2 };
}
// Bildschirm -> Punkt auf einer senkrechten Flaeche (fuer Muster auf Moebelseiten).
export function onFaceY(sx, sy, Y) {          // Flaeche bei festem y
  const x = (sx - ORIGIN.x) / HALF_W + Y;
  return { x, z: (toScreen(x, Y).y - sy) / S };
}
export function onFaceX(sx, sy, X) {          // Flaeche bei festem x
  const y = X - (sx - ORIGIN.x) / HALF_W;
  return { y, z: (toScreen(X, y).y - sy) / S };
}

const back = toWorld(toScreen(2.5, 1.25).x, toScreen(2.5, 1.25).y);
console.assert(Math.abs(back.x - 2.5) < 1e-9 && Math.abs(back.y - 1.25) < 1e-9, 'toWorld ist nicht die Umkehrung von toScreen');

// Fester Pseudo-Zufall pro Pixel – gleiche Koordinate = gleiches Ergebnis (fuer Texturrauschen).
export function hash(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Farbe mit leichtem Pixelrauschen (macht Flaechen "pixel-artig").
export const noisy = (base, dark, amount = 0.15) => (sx, sy) => (hash(sx, sy) < amount ? dark : base);

// Fuellt ein konvexes Polygon spaltenweise. Kein Antialiasing = harte Pixelkanten.
// color: Farbstring oder Funktion (sx, sy) => Farbe (null = Pixel frei lassen).
// Grosse Flaechen (Boden, auch die 128er-Bodenstuecke) mit Farb-Funktion: Pixelpuffer statt tausender fillRect-Laeufe.
// Kleine (Sprites) bleiben bei fillRect: dort kostet das Kopieren eines Puffers pro Flaeche mehr als es spart.
const BIG = 12000, pixels = new Map(), norm = document.createElement('canvas').getContext('2d');
function pixel(c) {                       // Farbstring -> 32-Bit-Pixel (RGBA im Speicher, little endian)
  let v = pixels.get(c);
  if (v === undefined) {
    norm.fillStyle = '#000'; norm.fillStyle = c;   // Browser normalisiert auf #rrggbb oder rgba(r, g, b, a)
    const s = norm.fillStyle, n = s[0] === '#' ? [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)) : s.match(/[\d.]+/g).map(Number);
    v = ((Math.round((n[3] ?? 1) * 255) << 24) | (n[2] << 16) | (n[1] << 8) | n[0]) >>> 0;
    pixels.set(c, v);
  }
  return v;
}

export function fillConvex(ctx, pts, color) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const X0 = Math.floor(Math.min(...xs)), X1 = Math.ceil(Math.max(...xs)), Y0 = Math.floor(Math.min(...ys)), Y1 = Math.ceil(Math.max(...ys)) + 1;
  const bw = X1 - X0, bh = Y1 - Y0, big = typeof color !== 'string' && bw * bh > BIG;
  const img = big && new ImageData(bw, bh), buf = big && new Uint32Array(img.data.buffer);
  for (let cx = X0; cx < X1; cx++) {
    const x = cx + 0.5;
    let top = Infinity, bottom = -Infinity;
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      if (a.x === b.x || x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x)) return;
      const y = a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    });
    const y0 = Math.round(top), y1 = Math.round(bottom);
    if (y1 <= y0) continue;
    if (typeof color === 'string') {
      ctx.fillStyle = color;
      ctx.fillRect(cx, y0, 1, y1 - y0);
    } else if (big) {
      for (let cy = y0; cy < y1; cy++) {
        const c = color(cx, cy);
        if (c) buf[(cy - Y0) * bw + cx - X0] = pixel(c);
      }
    } else {
      // gleichfarbige Pixel einer Spalte als ein Rechteck zeichnen (spart den Grossteil der fillRect-Aufrufe)
      let run = null, start = y0;
      for (let cy = y0; cy <= y1; cy++) {
        const c = cy < y1 ? color(cx, cy) : null;
        if (c === run) continue;
        if (run) { ctx.fillStyle = run; ctx.fillRect(cx, start, 1, cy - start); }
        run = c; start = cy;
      }
    }
  }
  if (!big) return;
  // ueber eine Zwischenflaeche: drawImage mischt Transparenz und beachtet ctx.translate (putImageData nicht)
  const tmp = document.createElement('canvas');
  tmp.width = bw; tmp.height = bh;
  tmp.getContext('2d').putImageData(img, 0, 0);
  ctx.drawImage(tmp, X0, Y0);
}
console.assert(pixel('#102030') === 0xff302010 && pixel('rgba(255,0,0,0.5)') >>> 24 === 128, 'pixel: Farbumrechnung falsch');

// Iso-Quader. Sichtbar sind Oberseite, +y-Seite (links vorn) und +x-Seite (rechts vorn).
export function isoBox(ctx, x, y, w, d, z, h, { top, left, right }) {
  const P = (a, b, c) => toScreen(a, b, c);
  if (h > 0) {
    fillConvex(ctx, [P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x, y + d, z + h)], left);
    fillConvex(ctx, [P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, z + h), P(x + w, y, z + h)], right);
  }
  fillConvex(ctx, [P(x, y, z + h), P(x + w, y, z + h), P(x + w, y + d, z + h), P(x, y + d, z + h)], top);
}

// Farbe abdunkeln/aufhellen (f < 1 dunkler, f > 1 heller)
const shadeCache = new Map();   // Farbe -> Lichtstufe -> Ergebnis; Zahl als Schluessel statt hex + f (String bauen je Bodenpixel war teuer)
export function shade(hex, f) {
  let m = shadeCache.get(hex);
  if (!m) shadeCache.set(hex, m = new Map());
  let v = m.get(f);
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    const c = x => Math.min(255, Math.round(x * f));
    v = '#' + ((c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).padStart(6, '0');   // wieder Hex, damit man shade verschachteln kann
    m.set(f, v);
  }
  return v;
}
