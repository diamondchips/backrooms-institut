// Forschungs-Etage im Stil eines 90er-Instituts. Level sind Zeichenraster + Bereiche (Boden/Wandart);
// Waende und Moebel werden einmal als kleine Sprites vorgezeichnet.
import { S, VIEW_W, VIEW_H, toScreen, toWorld, onFaceX, onFaceY, hash, noisy, fillConvex, isoBox, shade } from './iso.js';
import { MAIN, LAMP, lampPool } from './brmap.js';
import { LampMan } from './lampman.js';
// Kelowna-Farben (Nutzer): Wand und Boden, im Spiel mit F8 live einstellbar (main.js), Abstufungen werden daraus abgeleitet
export const KEL_COLOR = { wall: '#feec76', floor: '#b4a452', ...JSON.parse(localStorage.getItem('kelColor') || '{}') };
export const hooks = { near: () => false };   // main.js: ist jemand im gerade gezeigten Teil nah bei x, y (Lampenmann '°')

// Waende: # Wand  W Glas  + Durchgang  D offene Tuer (begehbar)  B Whiteboard  N Pinnwand  E Treppenhaustuer
//         G Steckdose  X Wasserfleck  K dunkles Fenster  A Ausgang (Backrooms)
//         V Lueftungsgitter  F Feuerloescher  U Wanduhr
// Moebel: d Schreibtisch  c Stuhl  k Aktenschrank  p Trennwand  b Laborbank  t Konferenztisch  r Tisch
//         m Konsole  s Anzugstaender  h Regal  n Bank  e Schaltschrank  x Kartons
//         z Eindaemmungsbox  l Spinde  w Wasserspender  u Muelleimer  v TV-Wagen  q Bandlaufwerk  f Topfpflanze  a Snackautomat
//         O Portal  P Portalschwelle (begehbar)  T Portal-Eingang in den Backrooms  I Stuetze  i Absperrung  y Feldbett
// Testflaeche: alle Waende, Boeden und Moebel nebeneinander mit Abstand, jeweils beschriftet
export const TESTFLAECHE = (() => {
  const w = 33, h = 17, labels = [];   // groesser passt nicht in die Welt-Leinwand (VIEW_W/VIEW_H)
  const g = Array.from({ length: h }, () => Array(w).fill('.'));
  const put = (x, y, s, label) => { [...s].forEach((c, i) => { g[y][x + i] = c; }); if (label) labels.push({ x: x + s.length / 2, y: y + 1.6, text: label }); };
  const col = (x, y, s, label) => { [...s].forEach((c, i) => { g[y + i][x] = c; }); labels.push({ x: x + 1.8, y: y + s.length / 2, text: label }); };
  // Waende entlang x (Wandart haengt am Bereich davor, siehe zones); Deko immer mitten in einem Wandstueck
  put(1, 1, '#V#', 'Flurwand, Lueftung'); put(5, 1, '##', 'Betonstein'); put(8, 1, '##', 'Paneel');
  put(11, 1, '#BB#', 'Whiteboard'); put(16, 1, '#NN#', 'Pinnwand'); put(21, 1, '#D#', 'Tuer');
  put(25, 1, 'WW', 'Glaswand'); put(28, 1, '#+#', 'Durchgang');
  // Waende entlang y (zweite Ausrichtung, Deko auf der +x-Seite)
  col(0, 4, '#F#', 'Feuerloescher'); col(0, 8, '#U#', 'Wanduhr'); col(0, 12, '#E#', 'Treppenhaus');
  // Boeden als 3x3-Felder
  const floors = [['lino', 'Linoleum'], ['carpet', 'Teppich'], ['diag', 'Diagonalfliesen'], ['concrete', 'Beton'], ['tile', 'Vinylfliesen']];
  const zones = floors.map(([floor, l], i) => { labels.push({ x: 4.5 + i * 4, y: 7.6, text: l }); return { x0: 3 + i * 4, y0: 4, x1: 5 + i * 4, y1: 6, floor, wall: 'wainscot' }; });
  // Bereich auch rechts neben dem Wandstueck, damit die +x-Seite dieselbe Wandart zeigt
  zones.push({ x0: 5, y0: 1, x1: 7, y1: 2, floor: 'tile', wall: 'block', color: '#d8cfb2' });
  zones.push({ x0: 8, y0: 1, x1: 10, y1: 2, floor: 'tile', wall: 'panel', color: '#e2e1da' });
  // Moebel
  [['d', 'Schreibtisch'], ['c', 'Stuhl'], ['k', 'Aktenschrank'], ['b', 'Laborbank'], ['r', 'Tisch'], ['m', 'Konsole'], ['s', 'Anzuege'], ['l', 'Spinde']]
    .forEach(([c, l], i) => put(3 + i * 4, 9, c, l));
  [['h', 'Regal'], ['n', 'Bank'], ['e', 'Schaltschrank'], ['x', 'Kartons'], ['w', 'Wasserspender'], ['u', 'Muelleimer'], ['v', 'TV-Wagen'], ['q', 'Bandlaufwerk']]
    .forEach(([c, l], i) => put(3 + i * 4, 12, c, l));
  put(3, 15, 'ttt', 'Konferenztisch'); put(9, 15, 'pp', 'Trennwand');
  put(14, 15, 'p', 'Trennwand quer'); g[16][14] = 'p';
  put(18, 15, 'f', 'Pflanze'); put(22, 15, 'd', 'Arbeitsplatz'); g[16][22] = 'c';
  put(26, 15, 'a', 'Snackautomat');
  return { map: g.map(r => r.join('')), zones, labels, outside: '.', spawn: { x: 17, y: 10.6 } };
})();

// Backrooms: gelbe Tapete, Teppich, gleichmaessiges Deckenlicht. Vorerst eine feste Karte aus dem Kachel-Editor (brmap.js);
// weitere Orte kommen dazu und werden am Ende einzeln zufaellig (seed).
// shortcut: FEATURES/leiche sind noch nicht platziert – Bausteine fuer die naechsten Orte der festen Karte.
const NEST_CHANCE = 0.12;   // Anteil der Zufallsteile mit Lebensform-Nest (nie in festen Raeumen wie Weihnacht/Wald/Waesche: dort fehlt part.blocks)
const BODY_CHANCE = 0.08;   // Anteil der Zufallsteile mit einer ueberwachsenen Leiche wie in "missing persons"
const rng = seed => {   // einfacher Zufall mit Startwert; erst durchmischen, sonst ergeben aehnliche Startwerte fast dieselbe Folge
  seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0; seed = Math.imul(seed ^ (seed >>> 13), 3266489909) >>> 0;
  return () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
};
// part = { rows, links } aus brmap.js (Hauptkarte mit Portal-Eingang oder ein weiterer Teil hinter einem Ausgang)
export function backroomsMap(seed, part = MAIN) {
  // shortcut: Welt-Leinwand (iso.js VIEW_W/VIEW_H) reicht bis 169 breit und ca. 50 hoch, groessere Karten brauchen eine groessere Leinwand
  const rows = part.rows, w = rows[0].length, h = rows.length, labels = [], lights = [], r = rng(part.style && !part.blocks ? 1 : seed);   // feste Raeume: immer derselbe Zufall
  const ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const g = rows.map((row, y) => [...row].map((c, x) => (c === '_' ? ' ' : c !== 'A' && (!x || !y || x === w - 1 || y === h - 1) ? '#' : c)));   // '_' (Radierer) = Leerraum; sonst Rand immer Wand (Ausgaenge duerfen hinein)
  const monsters = [], bodies = [];
  g.forEach((row, y) => row.forEach((c, x) => {
    if (c === 'o') { row[x] = '.'; lights.push({ x: x + 0.5, y: y + 0.5, r: LAMP.r }); }   // Lampe: Boden mit Deckenlicht
    if (c === 'B') { row[x] = '.'; monsters.push({ x, y }); }                              // Bacteria: startet hier (bacteria.js)
    if (c === 'L') { row[x] = '.'; bodies.push({ x, y }); }                                // ueberwachsene Leiche (main.js openPart)
  }));
  // Leiche lehnt an der Wand dahinter (-y, sonst -x) und blickt in den Raum: angle wie die Klappmoebel (props.js)
  for (const b of bodies) b.angle = g[b.y][b.x - 1] === '#' && g[b.y - 1]?.[b.x] !== '#' ? 0 : Math.PI / 2;
  const lamp = (x, y, o) => lights.push({ x: x + 0.5, y: y + 0.5, r: LAMP.r, ...o });   // Deckenlampe wie aus dem Editor (o): Teil wird dunkel, nur Lampen leuchten
  const carve = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = '.'; };
  const wall = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = '#'; };
  // Stimmung je Biom: amb = Grundhelligkeit zwischen den Lampen, flick = Anteil flackernder Lampen, stain = Wasserflecken an Waenden
  // Form je Biom: jag = Einbuchtungen am Rand [Anzahl min, max, Tiefe min, max, Laenge min, max], odd = Sackgassen, stairs = sinnlose Treppenwaende, wide = keine 1 breiten Engstellen
  const STYLES = {   // Biome der Zufallsteile (brmap.js randomPart)
    classic: { wall: 'bclassic', skirt: '#e5d675', top: noisy('#bfae55', '#b7a651'), stain: 0.04, jag: [7, 12, 2, 6, 4, 12], odd: 2, stairs: 1, wide: true },   // Zickzack-Tapete
    generic: { stain: 0.03, jag: [6, 10, 2, 6, 4, 12], odd: 1, wide: true },   // Level-0-Gelb wie die Main Chamber (Grundwerte BR), gleichmaessiges Rasterlicht
    haus: { wall: 'bhaus', floor: 'bhaus', skirt: '#ece6c6', top: noisy('#cdc493', '#c5bc8c'), amb: 0.3, flick: 0.05, stain: 0.02, jag: [7, 11, 3, 8, 6, 16], odd: 2 },          // glatte gelblich-beige Wohnung
    schule: { wall: 'bschule', floor: 'bschule', skirt: '#1e1e20', top: noisy('#d8d2ba', '#d0cab2'), amb: 0.42, flick: 0.2, stain: 0.02, jag: [5, 9, 3, 7, 6, 14], odd: 2 },   // Klassenzimmer (Nutzer-Fotos): cremeweisse Waende, schwarze Leiste, Teppich, Neon faellt oft aus
    galerie: { wall: 'bgalerie', floor: 'bgalerie', skirt: '#d2d1cd', top: noisy('#d9d9d5', '#d2d2ce'), amb: 0.22, stain: 0.01, jag: [3, 6, 5, 11, 10, 24], odd: 2, stairs: 2 },         // weisse Saele, Holzboden; dunkel, nur Strahler
    gemaelde: { wall: 'bgemaelde', floor: 'bgemaelde', skirt: '#ece8e0', top: noisy('#9c6c40', '#94663c'), amb: 0.36, flick: 0.05, stain: 0.02, poster: 0.3, jag: [5, 9, 3, 7, 6, 14], odd: 1, wide: true },   // Painting Gallery Area (Nutzer-Bilder): orange Blumentapete, rosa Teppich, Gemaelde ('}')
    buero: { wall: 'bbuero', floor: 'bbuero', skirt: '#1e1e20', top: noisy('#d2cebf', '#cbc7b8'), amb: 0.28, flick: 0.15, stain: 0.02, jag: [5, 8, 3, 7, 6, 14], odd: 3, stairs: 1 },                 // cremeweisse Grossraum-Bueros, schwarze Vinylleiste, hellgrauer Teppich
    fliesen: { wall: 'bfliesen', floor: 'bfliesen', skirt: '#c4bc9e', top: noisy('#d6cfb4', '#cfc8ac'), amb: 0.25, flick: 0.1, stain: 0, jag: [10, 16, 2, 5, 3, 8], odd: 4 },           // Fliesenbad: alles cremefarbene Keramikfliesen
    spielzimmer: { wall: 'bspiel', floor: 'bspiel', skirt: '#a8a294', top: noisy('#e2d8bc', '#dbd1b5'), amb: 0.5, flick: 0.05, stain: 0.02, jag: [6, 10, 3, 7, 6, 14], odd: 1 },   // Spielzimmer: beige, gruener Teppich
    musik: { wall: 'bmusik', floor: 'bmusik', skirt: '#eef0f0', top: noisy('#d0d4d8', '#c8ccd0'), amb: 0.4, flick: 0.1, stain: 0.01, poster: 0.04, jag: [6, 10, 3, 7, 6, 14], odd: 2 },   // Fremde-Musik-Zone (Nutzer-Fotos): hellgrau-blaue Waende mit dunkler Linie, weisse Leiste, Honig-Eiche
    wartung: { wall: 'bwartung', floor: 'bwartung', skirt: '#cfcdc6', top: noisy('#6a6864', '#625f5b'), amb: 0.22, flick: 0.15, stain: 0.04, jag: [6, 10, 3, 7, 6, 14], odd: 3 },   // Wartungs-Zone (Nutzer-Bilder, GMod-Karte): hellgrauer Beton, Schmutz, Muell; meist dunkel
    commercial: { wall: 'bcomm', floor: 'bcomm', skirt: '#1e1e20', skirtH: 8, top: noisy('#4e4e50', '#48484a'), amb: 0.22, flick: 0.05, stain: 0.01, poster: 0.08, jag: [5, 9, 3, 7, 6, 14], odd: 1, wide: true },   // poster: verstreute Fotos   // Commercial Office (Nutzer-Fotos): cremeweisse Waende, schwarze Leiste, grau-blaue Teppichfliesen, dunkle Decke
    kopie: { wall: 'bkopie', skirt: '#cdb95a', top: noisy('#6e6230', '#665a2c'), amb: 0.1, flick: 0.05, stain: 0.03, jag: [5, 9, 3, 7, 6, 14], odd: 2, wide: true },   // Kopie-Zone (Still Life Area, docs): schlichte gelbe Tapete, Licht nur an den Raendern
    weihnacht: { wall: 'bweihnacht', floor: 'blichter', skirt: '#cfc4a8', top: noisy('#8a7e66', '#82765f'), amb: 0.12, stain: 0.01, tint: [1.45, 0.78, 0.55], jag: [6, 10, 3, 7, 6, 14], odd: 1, wide: true },   // Weihnachts-Zone (Nutzer-Fotos): glatt beige, alles dunkel und rot getoent (tint), Lichterketten
    wald: { wall: 'bwald', floor: 'bwald', skirt: '#5a4a38', top: noisy('#2a2c24', '#24261f'), amb: 0.08, stain: 0, jag: [6, 10, 3, 7, 6, 14], odd: 2, wide: true },   // Huetten-Wald (Nutzer-Fotos): gemalte Waldtapete, heller Holzboden, kein Licht – man sieht nur mit der Taschenlampe
    waesche: { wall: 'bwaesche', floor: 'bwaesche', skirt: '#8a8470', top: noisy('#3a3830', '#34322a'), amb: 0.2, flick: 0.3, stain: 0.06, jag: [6, 10, 2, 6, 4, 12], odd: 1, wide: true },   // Waescheberge (Film + Nutzer-Fotos): grau-beige Kachelwaende, Schimmel am Teppich, Neon teils tot und flackernd
    kelowna: { wall: 'bkelowna', floor: 'bkelowna', skirtH: 0, flat: true, amb: 0.4, flick: 0.03, top: noisy(shade(KEL_COLOR.wall, 0.78), shade(KEL_COLOR.wall, 0.75)), stain: 0.004, jag: [6, 10, 2, 6, 4, 12], odd: 1, wide: true },   // Kelowna Branch (Film): blassgelb-beige, schlicht, Common-Teppich, Neon-Rasterlicht
    gemaeldesaal: { wall: 'bgemaeldesaal', floor: 'bgemaelde', skirt: '#ece8e0', top: noisy('#9c6c40', '#94663c'), amb: 0.36, flick: 0.05, stain: 0.02 },   // Gemaelde-Saal (fester Raum): wie die Painting Gallery, aber keine Zufallsbilder (poster fehlt)
    draussen: { wall: 'brot', floor: 'brasen', skirt: '#1a1214', top: noisy('#1a1214', '#150f11'), amb: 0.24, tint: [1.45, 0.6, 0.6], stain: 0, jag: [0, 0, 0, 0, 0, 0], odd: 0, red: true, bare: true },   // jag aus: Einbuchtungen setzten Sternwand zwischen die Haeuser   // bare: keine Steckdosen/Gitter am Himmel   // Rotes Draussen (Serie, docs): Vorstadt-Kulisse in einer Halle, Himmel = dunkle Wand mit Lichtpunkten, rotes Licht
  };
  const BR = { floor: 'bcarpet', wall: 'bwall', skirt: '#dccb66', top: noisy('#84712a', '#7a6826'), ambient: 0.7, glow: 0.24, steady: true, ...STYLES[part.style] };
  const DARK = { ...BR, ambient: 0.14, glow: 0, steady: false, dead: 1, dim: 0.35 };   // ohne Licht: keine Lampen, Waende dunkel
  const zones = [], accents = [];   // accents: Flaechen mit eigener Wand-/Bodenart (Ziegelwand, Spielhaus, Gehweg), gleiches Licht wie der Rest

  // ---- Orte (noch nicht platziert: kommen nach und nach in die feste Karte) ----
  const COLS = [[1, 19], [20, 39], [40, w - 2]], ROWS = [[3, 17], [18, 32], [33, h - 2]];
  const block = (c, rw) => ({ x0: COLS[c][0], x1: COLS[c][1], y0: ROWS[rw][0], y1: ROWS[rw][1] });
  // Wand von a bis b, in jedem Stueck zwischen den Teilern (cuts) eine Tuer genau in der Mitte
  const doorAt = (a, b) => { const m = Math.floor((a + b) / 2); return b - a >= 3 ? [m, m + 1] : [m]; };
  const gridLine = (a, b, cuts, put) => {
    const ends = [a - 1, ...cuts, b + 1];
    for (let k = 0; k < ends.length - 1; k++) { const d = doorAt(ends[k] + 1, ends[k + 1] - 1); for (let i = ends[k] + 1; i < ends[k + 1]; i++) if (!d.includes(i)) put(i); }
  };
  const steps = (a, b, n) => { const s = []; for (let v = a + n; v < b - 1; v += n) s.push(v); return s; };
  const FEATURES = {
    offen(B) {                         // offene Flaeche mit verstreuten Wandstuecken (wie Level 0)
      // shortcut: Wandstuecke koennen selten eine Ecke abschliessen, bei Bedarf Erreichbarkeit pruefen
      carve(B.x0, B.y0, B.x1, B.y1);
      for (let k = 0; k < 10; k++) {
        const x = ri(B.x0 + 1, B.x1 - 1), y = ri(B.y0 + 1, B.y1 - 1), l = ri(1, 6);
        if (r() < 0.5) wall(x, y, Math.min(x + l, B.x1 - 1), y); else wall(x, y, x, Math.min(y + l, B.y1 - 1));
      }
    },
    haus(B) {                          // Haushalt: Flure teilen die Flaeche, dazwischen grosse Zimmer mit Holztueren und Einrichtung
      wall(B.x0, B.y0, B.x1, B.y1);   // alles zu, split hoehlt Raeume und Flure aus
      const xs = [], ys = [], doors = [];
      const plan = r();   // Grundriss: < 0.3 nur Zimmer an Zimmer, < 0.55 ein langer Flur quer durch, sonst Flurraster
      if (plan >= 0.3 && plan < 0.55) ys.push(ri(B.y0 + 12, B.y1 - 13));
      else if (plan >= 0.55) {
        for (let x = B.x0 + ri(9, 20); x < B.x1 - 9; x += ri(11, 26)) xs.push(x);   // Flure, 2 breit, unregelmaessige Abstaende
        for (let y = B.y0 + ri(7, 14); y < B.y1 - 7; y += ri(9, 20)) ys.push(y);
      }
      for (const x of xs) carve(x, B.y0, x + 1, B.y1);
      for (const x of xs) for (let y = B.y0 + ri(2, 5); y < B.y1; y += 8) lights.push({ x: x + 1, y: y + 0.5, r: LAMP.r });   // Flurlampen mittig im 2er-Flur
      for (const y of ys) carve(B.x0, y, B.x1, y + 1);
      for (const y of ys) for (let x = B.x0 + ri(2, 5); x < B.x1; x += 8) if (!xs.some(c => x >= c && x <= c + 1)) lights.push({ x: x + 0.5, y: y + 1, r: LAMP.r });
      const roomLamps = (x0, y0, x1, y1) => {   // eine Deckenlampe pro Zimmer (grosse: zwei), manche Zimmer ohne Licht
        if (r() < 0.15) return;
        const w = x1 - x0 + 1, cy = (y0 + y1 + 1) / 2;
        for (const cx of w >= 10 ? [x0 + w / 4, x1 + 1 - w / 4] : [(x0 + x1 + 1) / 2]) lights.push({ x: cx, y: cy, r: LAMP.r });
      };
      for (const x of xs) if (r() < 0.35) { const y = ri(B.y0 + 2, B.y1 - 3); if (!ys.some(c => Math.abs(c - y) < 3)) wall(x, y, x + 1, y); }   // Sackgassen
      for (const y of ys) if (r() < 0.35) { const x = ri(B.x0 + 2, B.x1 - 3); if (!xs.some(c => Math.abs(c - x) < 3)) wall(x, y, x, y + 1); }
      const door = (x, y) => { g[y][x] = 'D'; doors.push({ x, y }); };
      const free = (x, y) => g[y]?.[x] === '.' && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => g[y + b]?.[x + a] === 'D');
      const put = (x, y, c) => { if (free(x, y)) g[y][x] = c; };
      const furnish = (x0, y0, x1, y1) => {   // Zimmer x0..x1, y0..y1 (Boden), Wand oben (y0-1) und links (x0-1)
        const w = x1 - x0 + 1, h = y1 - y0 + 1, cx = Math.floor((x0 + x1) / 2), cy = Math.floor((y0 + y1) / 2);
        const wallX = () => ri(x0 + 1, x1 - 2), mid = c => put(ri(x0 + 2, x1 - 2), ri(y0 + 2, y1 - 2), c);
        const SETS = {   // Einrichtung eines Zimmers; Rueckwand = Reihe y0
          kueche() { for (let x = x0; x < x0 + Math.min(4, w - 2); x++) put(x, y0, 'Q'); if (h >= 6) for (let y = y0 + 1; y < y0 + 3; y++) put(x0, y, 'Q'); },
          sofa() { const s = ri(x0 + 1, Math.max(x0 + 1, x1 - 4)); for (let x = s; x < s + 3; x++) put(x, y0, 'S'); if (g[y0][s] === 'S') put(s, y0 + 1, 'S'); },
          essen() { put(cx, cy, 'R'); if (g[cy][cx] === 'R') for (const [a, b] of [[-1, 0], [1, 0], [0, -1]]) put(cx + a, cy + b, 'Y'); },
          schlaf() { const x = wallX(); put(x, y0, '8'); if (g[y0][x] === '8') put(x, y0 + 1, '8'); if (r() < 0.6) put(x1, y0, 'J'); },
          wasch() { put(x1, y0, 'M'); },
          schrank() { put(wallX(), y0, 'J'); },
          kommode() { const x = wallX(); put(x, y0, '9'); },
          bild() { put(wallX(), y0, 'Z'); },
          holzstuhl() { mid('C'); },
          buerostuhl() { mid('c'); },
          lehnstuhl() { mid('Y'); },
          thron() { put(cx, cy, '7'); },
          fernseher() { const x = wallX(); put(x, y0, 'v'); if (g[y0][x] === 'v') put(x, Math.min(y1, y0 + 3), 'Y'); },   // Roehren-TV, Sessel davor
          kartons() { for (const [a, b] of [[0, 0], [1, 0], [0, 1]]) if (r() < 0.8) put(x1 - a, y1 - b, 'x'); },        // Umzugskartons in der Ecke
          pflanze() { put(r() < 0.5 ? x0 : x1, y0, 'f'); },
        };
        if (r() < 0.45) return;   // viele Zimmer bleiben leer
        const opts = Object.keys(SETS).filter(k => (used[k] ?? 0) < (k === 'thron' ? 1 : 2));   // dasselbe hoechstens 2x pro Teil (Thron 1x)
        if (!opts.length) return;
        const k = opts[ri(0, opts.length - 1)];
        used[k] = (used[k] ?? 0) + 1;
        SETS[k]();
        if (k !== 'bild' && w >= 6 && r() < 0.25 && (used.bild ?? 0) < 2) { used.bild = (used.bild ?? 0) + 1; put(x1 - 1, y0, 'Z'); }   // manchmal noch ein Bild an der Wand
      };
      const used = {};
      const split = (x0, y0, x1, y1) => {   // Bodenrechteck rekursiv in Zimmer teilen, jede Trennwand mit Tuer
        const w = x1 - x0 + 1, h = y1 - y0 + 1;
        if ((w <= 13 && h <= 10 && r() < 0.6) || w < 11 && h < 9) { carve(x0, y0, x1, y1); roomLamps(x0, y0, x1, y1); return furnish(x0, y0, x1, y1); }   // manche Zimmer bleiben gross
        if (w / 13 > h / 10 ? w >= 11 : h < 9) {
          const c = ri(x0 + 5, x1 - 5);
          split(x0, y0, c - 1, y1); split(c + 1, y0, x1, y1); door(c, ri(y0, y1));
        } else {
          const c = ri(y0 + 4, y1 - 4);
          split(x0, y0, x1, c - 1); split(x0, c + 1, x1, y1); door(ri(x0, x1), c);
        }
      };
      const bx = [B.x0 - 1, ...xs.flatMap(x => [x, x + 1]), B.x1 + 1], by = [B.y0 - 1, ...ys.flatMap(y => [y, y + 1]), B.y1 + 1];
      for (let i = 0; i < bx.length; i += 2) for (let j = 0; j < by.length; j += 2) {
        const rx0 = bx[i] + 1, rx1 = bx[i + 1] - 1, ry0 = by[j] + 1, ry1 = by[j + 1] - 1;   // Block zwischen Fluren, Rand bleibt Wand
        split(rx0 + 1, ry0 + 1, rx1 - 1, ry1 - 1);
        // je Seite zum Flur eine Tuer (Kartenrand hat keinen Flur)
        if (i > 0) door(rx0, ri(ry0 + 1, ry1 - 1));
        if (i + 2 < bx.length) door(rx1, ri(ry0 + 1, ry1 - 1));
        if (j > 0) door(ri(rx0 + 1, rx1 - 1), ry0);
        if (j + 2 < by.length) door(ri(rx0 + 1, rx1 - 1), ry1);
      }
      // vor und hinter jeder Tuer frei (Trennwaende oder Moebel koennen davor liegen)
      for (const d of doors) {
        const alongX = '#D'.includes(g[d.y][d.x - 1]) || '#D'.includes(g[d.y][d.x + 1]);
        for (const s of [-1, 1]) { const x = alongX ? d.x : d.x + s, y = alongX ? d.y + s : d.y; if (g[y]?.[x] && g[y][x] !== 'D') g[y][x] = '.'; }
      }
    },
    buero(B) {                         // Konferenz-Bueros (Nutzer-Fotos): offene Grossraumflaeche mit dicken Saeulen, halboffene Besprechungsraeume,
      carve(B.x0, B.y0, B.x1, B.y1);   // Tischgruppen, leere Wandregale, dunkle Tueren ins Nichts, rotes Fenster zur Roten Stadt, Papier ueberall
      const used = {}, once = (k, n = 1) => (used[k] = (used[k] ?? 0) + 1) <= n;
      const line = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x > B.x0 + 1 && x < B.x1 - 1 && y > B.y0 + 1 && y < B.y1 - 1) g[y][x] = '#'; };
      const free = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (g[y]?.[x] !== '.') return false; return true; };
      const spot = test => { for (let t = 0; t < 80; t++) { const x = ri(B.x0 + 1, B.x1 - 1), y = ri(B.y0 + 1, B.y1 - 1); if (test(x, y)) return { x, y }; } return null; };
      const atWall = (x, y) => g[y][x] === '.' && g[y + 1][x] === '.' && [-1, 0, 1].every(a => g[y - 1][x + a] === '#') && !(g[y][x - 1] === '#' && g[y][x + 1] === '#');
      const put = (x, y, c) => { if (g[y]?.[x] === '.') g[y][x] = c; };
      const table = (cx, cy) => {   // Konferenztisch 3x2 mit Stuehlen rundum
        for (let x = cx - 1; x <= cx + 1; x++) for (const y of [cy, cy + 1]) put(x, y, 't');
        for (let x = cx - 1; x <= cx + 1; x++) for (const y of [cy - 1, cy + 2]) if (r() < 0.8) put(x, y, 'c');
      };
      const desks = (x, y) => {     // Tischgruppe 2x2, Stuehle davor/dahinter
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(x + a, y + b, '$');
        for (const a of [0, 1]) { if (r() < 0.6) put(x + a, y - 1, 'c'); if (r() < 0.6) put(x + a, y + 2, 'c'); }
      };
      // halboffene Raeume: Rueckwand + Seiten, vorn nur Wandstuecke oder ganz offen
      const rooms = [];
      for (let n = ri(6, 9), t = 0; n > 0 && t < 60; t++) {   // bis zu 60 Versuche fuer 6-9 Raeume
        const w = ri(7, 11), h = ri(5, 8), x0 = ri(B.x0 + 3, B.x1 - w - 3), y0 = ri(B.y0 + 3, B.y1 - h - 3);
        if (!free(x0 - 1, y0 - 1, x0 + w + 1, y0 + h + 1)) continue;
        n--;
        line(x0, y0, x0 + w, y0); line(x0, y0, x0, y0 + h); line(x0 + w, y0, x0 + w, y0 + h);
        if (r() < 0.5) { line(x0, y0 + h, x0 + 2, y0 + h); line(x0 + w - 2, y0 + h, x0 + w, y0 + h); }   // vorn breite Oeffnung
        rooms.push({ x0: x0 + 1, y0: y0 + 1, x1: x0 + w - 1, y1: y0 + h - 1 });
      }
      for (let n = ri(4, 7); n > 0; n--) { const x = ri(B.x0 + 3, B.x1 - 9), y = ri(B.y0 + 3, B.y1 - 6); if (free(x - 1, y - 1, x + 6, y + 1)) line(x, y, x + ri(3, 6), y); }   // Trennwaende
      for (let y = B.y0 + ri(3, 5); y < B.y1 - 2; y += ri(6, 8)) for (let x = B.x0 + ri(3, 5); x < B.x1 - 2; x += ri(6, 8)) if (free(x - 1, y - 1, x + 1, y + 1) && r() < 0.85) g[y][x] = '#';   // dicke Saeulen im Raster
      for (const R of rooms) {
        const cx = Math.floor((R.x0 + R.x1) / 2), cy = Math.floor((R.y0 + R.y1) / 2) - 1, k = r();
        if (k < 0.45 && once('konferenz', 3)) table(cx, cy);
        else if (k < 0.75) desks(cx - 1, cy);
        if (r() < 0.5) for (let x = R.x1 - 1; x > R.x1 - 3; x--) put(x, R.y0, '=');   // leere Wandregale
        if (r() < 0.4) put(R.x0 + 1, R.y0, '%');
        lamp(cx, cy + 1, { r: 4 });
      }
      if (r() < 0.5) {   // Variante: Kabinenfeld, Reihen aus Trennwaenden, davor Stuehle, dazwischen Gaenge
        const cw = ri(10, 15), ch = ri(7, 10), p = spot((x, y) => free(x - 1, y - 1, x + cw + 1, y + ch + 1));
        if (p) for (let y = p.y; y <= p.y + ch - 1; y += 3) for (let x = p.x; x < p.x + cw; x++) { if ((x - p.x) % 5 === 4) continue; put(x, y, 'p'); if (r() < 0.35) put(x, y + 1, 'c'); }
      }
      for (let n = ri(10, 15); n > 0; n--) { const p = spot((x, y) => free(x - 1, y - 2, x + 2, y + 3)); if (p) desks(p.x, p.y); }   // Tischgruppen in der offenen Flaeche
      for (const [c, k] of [['u', 3], ['f', 2], ['a', 1]]) for (let n = 0; n < k; n++) { const p = spot(atWall); if (p) g[p.y][p.x] = c; }   // Muelleimer, Pflanzen, Snackautomat
      if (once('grosser')) { const p = spot((x, y) => free(x - 2, y - 2, x + 2, y + 3)); if (p) table(p.x, p.y); }
      for (const [c, k] of [['!', 3], ['=', 3], ['%', 2], ['w', 1]]) for (let n = 0; n < k; n++) { const p = spot(atWall); if (p) g[p.y][p.x] = c; }
      // kleine rote Fenster ('~') entfernt (Nutzer): dafuer gibt es die Glasfront zur Roten Stadt am Kartenrand
      for (let n = 0; n < 3; n++) { const p = spot(atWall); if (p) for (let i = 0; i < ri(2, 3) && atWall(p.x + i, p.y); i++) g[p.y][p.x + i] = 'k'; }   // Aktenschraenke
      for (let n = ri(18, 30); n > 0; n--) { const p = spot((x, y) => g[y][x] === '.'); if (p) g[p.y][p.x] = '&'; }   // Papier ueberall
      for (let y = B.y0 + 2; y < B.y1; y += 6) for (let x = B.x0 + 3; x < B.x1; x += 7) if (g[y][x] !== '#' && r() < 0.6) lamp(x, y);   // Neonlampen, viele aus
    },
    fliesen(B) {                       // Fliesenbad (Nutzer-Fotos): enge gekachelte Flure, kleine Raeume, dunkle Becken mit Leitern, Lochreihen, Lounge
      const wall = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y][x] = '#'; };
      const rooms = [], halls = [];
      wall(B.x0, B.y0, B.x1, B.y1);   // alles zu, split hoehlt Raeume und Flure aus
      const big = r() < 0.35 ? 3 : r() < 0.4 ? -2 : 0;   // Variante je Teil: groessere Raeume (+3) oder besonders enge Kammern (-2)
      const split = (x0, y0, x1, y1) => {   // Innenflaeche x0..x1/y0..y1 rekursiv in Raeume + 2 breite Flure teilen
        const w = x1 - x0 + 1, h = y1 - y0 + 1, vert = w > h ? true : w < h ? false : r() < 0.5;
        if ((w < 13 + big && h < 11 + big) || (w < 16 + big && h < 13 + big && r() < 0.3)) { carve(x0, y0, x1, y1); rooms.push({ x0, y0, x1, y1 }); return; }
        const len = vert ? w : h, lo = vert ? x0 : y0, corr = len >= 16 && r() < 0.55;
        const s = ri(lo + 5, lo + len - (corr ? 8 : 6));   // erste Wandposition
        const open = (p, a0, a1) => { const q = ri(a0, a1); if (vert) g[q][p] = '.'; else g[p][q] = '.'; };
        if (corr) {   // Wand s, Flur s+1..s+2, Wand s+3; je Seite eine Oeffnung
          if (vert) { split(x0, y0, s - 1, y1); split(s + 3, y0, x1, y1); carve(s, y0, s + 2, y1); wall(s, y0, s, y1); wall(s + 3, y0, s + 3, y1); halls.push({ x0: s + 1, y0, x1: s + 2, y1 }); }
          else { split(x0, y0, x1, s - 1); split(x0, s + 3, x1, y1); carve(x0, s, x1, s + 2); wall(x0, s, x1, s); wall(x0, s + 3, x1, s + 3); halls.push({ x0, y0: s + 1, x1, y1: s + 2 }); }
          for (const p of [s, s + 3]) for (let k = ri(1, 2); k > 0; k--) open(p, vert ? y0 + 1 : x0 + 1, vert ? y1 - 1 : x1 - 1);
        } else {
          if (vert) { split(x0, y0, s - 1, y1); split(s + 1, y0, x1, y1); wall(s, y0, s, y1); }
          else { split(x0, y0, x1, s - 1); split(x0, s + 1, x1, y1); wall(x0, s, x1, s); }
          open(s, vert ? y0 + 1 : x0 + 1, vert ? y1 - 1 : x1 - 1);
        }
      };
      split(B.x0, B.y0, B.x1, B.y1);
      let lounge = 0, signs = 0;
      for (const R of rooms) {   // Rand von 1 Feld bleibt immer frei, damit Oeffnungen erreichbar sind
        const w = R.x1 - R.x0 + 1, h = R.y1 - R.y0 + 1, cx = (R.x0 + R.x1) >> 1, cy = (R.y0 + R.y1) >> 1, k = r();
        if (k < 0.3 && w >= 5 && h >= 5) {   // grosses dunkles Becken, 1-2 Leitern am oberen Rand
          for (let y = R.y0 + 1; y < R.y1; y++) for (let x = R.x0 + 1; x < R.x1; x++) g[y][x] = '(';
          for (let n = ri(1, 2); n > 0; n--) g[R.y0 + 1][ri(R.x0 + 1, R.x1 - 1)] = ')';
        } else if (k < 0.55 && w >= 6 && h >= 4) {   // Lochreihe: viele kleine Becken nebeneinander, jedes mit Leiter
          for (let x = R.x0 + 1; x + 1 < R.x1; x += 3) { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) g[R.y0 + 1 + b][x + a] = '('; g[R.y0 + 1][x] = ')'; }
        } else if (k < 0.85 && lounge < 2 && w >= 4 && h >= 4) { lounge++; g[cy][cx] = ']'; g[R.y0 + 1][R.x1 - 1] = 'f'; }
        if (signs < 2 && r() < 0.15 && g[R.y0 - 1][cx] === '#' && g[R.y0][cx] === '.') { signs++; g[R.y0][cx] = '^'; }   // Schilder haengen am freien Rand
        if (r() < 0.8) lamp(cx, cy, { r: 3.5 });
      }
      for (let y = B.y0; y <= B.y1; y++) for (let x = B.x0; x <= B.x1; x++) if (g[y][x] === '.' && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => g[y + b][x + a] === '#')) g[y][x] = '#';   // Oeffnung in eine spaetere Querwand: verschliessen
      for (const H of halls) for (let y = H.y0 + 2; y <= H.y1; y += 7) for (let x = H.x0 + 2; x <= H.x1; x += 7) lamp(Math.min(x, H.x1), Math.min(y, H.y1), { r: 3 });
    },
    schule(B) {                        // Klassenzimmer (Nutzer-Fotos): cremeweisse Raeume an oft dunklen Fluren, rotbraune Tueren mit Fenster,
      wall(B.x0, B.y0, B.x1, B.y1);   // lange weisse Tische mit Buerostuehlen, Sperrholzschraenke ums Whiteboard, Theken, Kabinen, Wartestuehle
      const rooms = [], put = (x, y, c) => { if (g[y]?.[x] === '.') g[y][x] = c; };
      const band = (y0, y1, doorY) => {   // eine Reihe Raeume nebeneinander, je 1 Wand dazwischen, eine Tuer (D) zum Flur
        for (let x = B.x0; x <= B.x1 - 8;) {
          let x1 = x + ri(10, 16) - 1;
          if (B.x1 - x1 < 9) x1 = B.x1;
          carve(x, y0, x1, y1);
          const d = ri(x + 1, x1 - 1);
          if (doorY !== null) g[doorY][d] = 'D';
          rooms.push({ x0: x, y0, x1, y1, d, doorY });
          x = x1 + 2;
        }
      };
      for (let y = B.y0; y + 7 <= B.y1;) {   // Raeume, Wand, Flur (3 breit), Wand, Raeume, Wand, ...
        const h1 = ri(6, 8), cy = y + h1 + 1;
        if (cy + 3 > B.y1) { band(y, B.y1, null); break; }
        band(y, y + h1 - 1, y + h1);
        carve(B.x0, cy, B.x1, cy + 2);
        if (r() < 0.45) for (let x = B.x0 + ri(2, 4); x < B.x1; x += 8) lamp(x, cy + 1);   // viele Flure bleiben dunkel
        const h2 = Math.min(ri(6, 8), B.y1 - cy - 3);
        if (h2 >= 5) band(cy + 4, cy + 3 + h2, cy + 3);
        y = cy + 5 + h2;
      }
      for (const R of rooms) {
        const front = (x, y) => Math.abs(x - R.d) <= 1 && Math.abs(y - R.doorY) <= 2;   // vor und neben der Tuer 2 Reihen frei
        const P = (x, y, c) => { if (!front(x, y)) put(x, y, c); };
        const cx = (R.x0 + R.x1) >> 1, cy = (R.y0 + R.y1) >> 1, k = r();
        const cabinets = () => { for (const [a, c] of [[-3, 'J'], [-2, 'J'], [-1, '%'], [0, '%'], [1, 'J'], [2, 'J']]) P(cx + a, R.y0, c); };   // Schrankwand ums Whiteboard
        if (k < 0.35) {   // Seminar: lange weisse Tischreihen, Buerostuehle auf beiden Seiten
          cabinets();
          for (let y = R.y0 + 3; y <= R.y1 - 2; y += 4) for (let x = R.x0 + 2; x <= R.x1 - 2; x++) { P(x, y, 't'); if (g[y][x] === 't') { if (r() < 0.7) P(x, y - 1, 'c'); if (r() < 0.7) P(x, y + 1, 'c'); } }
        } else if (k < 0.55) {   // Theke an der Rueckwand, Stuehle davor
          for (let x = R.x0 + 1; x < R.x1; x++) { P(x, R.y0, 't');   // an den Seiten frei: dort kann ein Ausgang anschliessen
            if (g[R.y0][x] === 't' && r() < 0.6) P(x, R.y0 + 1, 'c'); }
          for (let n = ri(1, 2); n > 0; n--) P(n === 1 ? R.x0 : R.x1, R.y1, 'J');
        } else if (k < 0.75) {   // Kabinen: Trennwaende quer, dazwischen Tisch und Stuhl
          for (let x = R.x0 + 1; x < R.x1 - 1; x += 3) { P(x, R.y0, 'p'); P(x, R.y0 + 1, 'p'); P(x + 1, R.y0, 't'); P(x + 1, R.y0 + 1, 'c'); }
        } else {   // fast leer: ein einzelner Stuhl mitten im Raum, Schrankwand
          cabinets();
          P(ri(R.x0 + 2, R.x1 - 2), ri(R.y0 + 2, R.y1 - 1), 'c');
        }
        if (R.doorY > R.y1 && r() < 0.6) for (const a of [-3, -2, 2, 3]) if (r() < 0.6) put(R.d + a, R.doorY + 1, 'C');   // Wartestuehle im Flur neben der Tuer
        if (r() < 0.3) accents.push({ x0: R.x0, y0: R.y0, x1: R.x1, y1: R.y0, wall: 'bziegel' });   // Rueckwand aus roten Ziegeln
        else if (r() < 0.4) for (let x = R.x0 + 2; x < R.x1 - 1; x += 4) if ([-1, 0, 1].every(a => g[R.y0 - 1]?.[x + a] === '#')) g[R.y0 - 1][x] = 'K';   // dunkle Fenster
        if (r() < 0.8) for (const lx of R.x1 - R.x0 >= 11 ? [R.x0 + 3, R.x1 - 3] : [cx]) lamp(lx, cy);   // manche Raeume dunkel
      }
    },
    spielzimmer(B) {                   // Spielzimmer (Nutzer-Fotos): cremefarbene Halle, gruener Teppich, weisse Fliesenwege und -inseln um Saeulen,
      carve(B.x0, B.y0, B.x1, B.y1);   // Spielhaus mit Sprossenfenstern und dunklem Dach, Rutschen, Strassenlaternen, Gruben im Boden; Nebenraeume
      const free = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (g[y]?.[x] !== '.') return false; return true; };
      const spot = (w, h, m = 1, y1 = B.y1) => { for (let t = 0; t < 80; t++) { const x = ri(B.x0 + m, B.x1 - w - m + 1), y = ri(B.y0 + m, y1 - h - m + 1); if (free(x - m, y - m, x + w - 1 + m, y + h - 1 + m)) return { x, y }; } return null; };
      let hy1 = B.y1;
      if (r() < 0.7) {   // Nebenraeume unten: graue Waende, Holztueren, je Raum ein paar Dinge (Schlagzeug, Waschbecken, Sofa, Pflanze, Schrank)
        const rh = ri(5, 6), yw = B.y1 - rh;
        hy1 = yw - 1;
        wall(B.x0, yw, B.x1, yw);
        for (let x = B.x0; x <= B.x1 - 4;) {
          let x1 = x + ri(5, 8) - 1;
          if (B.x1 - x1 < 5) x1 = B.x1;
          if (x1 < B.x1) wall(x1 + 1, yw + 1, x1 + 1, B.y1);
          const d = ri(x + 1, x1 - 1), cx = (x + x1) >> 1, cy = yw + 1 + (rh >> 1);
          g[yw][d] = 'D';
          accents.push({ x0: x, y0: yw + 1, x1, y1: B.y1, wall: 'bspielgrau' });
          const put = (px, py, c) => { if (g[py]?.[px] === '.' && !(Math.abs(px - d) <= 1 && py <= yw + 2)) g[py][px] = c; };   // vor der Tuer frei
          const k = r();
          if (k < 0.25) { put(cx, cy, '*'); put(cx + 1, cy - 1, 'f'); }
          else if (k < 0.45) put(x1, yw + 1, '-');
          else if (k < 0.65) { for (let i = 0; i < 2; i++) put(x + i, B.y1, 'S'); put(x1, yw + 1, '9'); }
          else if (k < 0.8) put(x, B.y1, 'f');
          if (r() < 0.6) lamp(cx, cy);   // manche Raeume dunkel
          x = x1 + 2;
        }
      }
      for (let y = B.y0 + ri(3, 5); y < hy1 - 3; y += ri(7, 10)) for (let x = B.x0 + ri(3, 6); x < B.x1 - 3; x += ri(7, 10)) {
        const sx = x + ri(-2, 2), sy = y + ri(-2, 2);   // Saeulen 2x2 auf einer weissen Fliesen-Insel, jede etwas versetzt
        if (sy + 3 < hy1 && free(sx - 1, sy - 1, sx + 2, sy + 2) && r() < 0.75) { wall(sx, sy, sx + 1, sy + 1); accents.push({ x0: sx - 1, y0: sy - 1, x1: sx + 2, y1: sy + 2, floor: 'bweg' }); }
      }
      const hw = ri(5, 7), hh = ri(3, 4), H = spot(hw + 1, hh + 1, 2, hy1);   // Spielhaus: Huelle mit Sprossenfenstern, dunkles Dach, Tuer vorn
      if (H) {
        const { x: hx, y: hy } = H;
        if (free(hx - 2, hy - 2, hx + hw + 2, hy + hh + 2)) {
          wall(hx, hy, hx + hw, hy); wall(hx, hy + hh, hx + hw, hy + hh); wall(hx, hy, hx, hy + hh); wall(hx + hw, hy, hx + hw, hy + hh);
          g[hy + hh][hx + 1 + ri(0, hw - 3)] = 'D';
          accents.push({ x0: hx - 1, y0: hy - 1, x1: hx + hw + 1, y1: hy + hh + 1, wall: 'bspielhaus', top: noisy('#3a2c22', '#33271e') });
        }
      }
      for (let n = ri(2, 4); n > 0; n--) {   // weisse Fliesenwege, 2 breit, knicken ab, laufen unter allem durch (nur Boden)
        let x = ri(B.x0, B.x1 - 1), y = r() < 0.5 ? B.y0 : ri(B.y0, hy1 - 1);
        for (let k = ri(2, 4); k > 0; k--) {
          if (k % 2) { const x1 = ri(B.x0, B.x1 - 1); accents.push({ x0: Math.min(x, x1), y0: y, x1: Math.max(x, x1) + 1, y1: y + 1, floor: 'bweg' }); x = x1; }
          else { const y1 = ri(B.y0, hy1 - 1); accents.push({ x0: x, y0: Math.min(y, y1), x1: x + 1, y1: Math.max(y, y1) + 1, floor: 'bweg' }); y = y1; }
        }
      }
      for (let n = ri(1, 3); n > 0; n--) { const p = spot(ri(2, 3), ri(3, 5), 2, hy1); if (p) for (let y = p.y; y < p.y + 3 + (n % 2); y++) for (let x = p.x; x < p.x + 2 + (n > 1); x++) g[y][x] = '?'; }   // Gruben im Boden
      for (let n = ri(1, 2); n > 0; n--) { const p = spot(2, 1, 2, hy1); if (p) { g[p.y][p.x] = '>'; g[p.y][p.x + 1] = '>'; } }   // Rutsche: Leiterturm + Bahn nach +x
      for (let n = ri(3, 6); n > 0; n--) { const p = spot(1, 1, 1, hy1); if (p) { g[p.y][p.x] = '/'; lamp(p.x, p.y, { r: 3 }); } }   // Strassenlaternen
      for (const c of ['u', 'u', 'n', 'n']) if (r() < 0.7) { const p = spot(1, 1, 1, hy1); if (p) g[p.y][p.x] = c; }   // Muelleimer, Baenke
      for (let y = B.y0 + 2; y < hy1; y += 6) for (let x = B.x0 + 3; x < B.x1; x += 6) if (g[y][x] === '.' && r() < 0.85) lamp(x, y, { night: true });   // grosse Deckenlichter, ab Tagesmitte aus (main.js isNight), Laternen bleiben
    },
    musik(B) {                         // Fremde-Musik-Zone (Nutzer-Fotos): hellgraue Raeume, Honig-Eiche, enge oft dunkle Flure dazwischen;
      carve(B.x0, B.y0, B.x1, B.y1);   // grosser Boxenraum (Saeulen mit Boxen, Kabel am Boden, Spiegelwand), Studio mit Geruestturm, Grammophon, Bilder
      const rooms = [], halls = [], put = (x, y, c) => { if (g[y]?.[x] === '.') g[y][x] = c; };
      const gap = (vert, k, a, b) => {   // 1-2 Durchgaenge in eine Trennwand: Tuer oder offen
        for (let n = ri(1, 2); n > 0; n--) { const p = ri(a + 1, b - 2); if (r() < 0.5) { if (vert) g[p][k] = 'D'; else g[k][p] = 'D'; } else if (vert) carve(k, p, k, p + 1); else carve(p, k, p + 1, k); }
      };
      const split = R => {   // teilen, bis die Raeume klein genug sind; manchmal ein enger Flur (2 breit) zwischen zwei Waenden
        const w = R.x1 - R.x0 + 1, h = R.y1 - R.y0 + 1, vert = w > h ? r() < 0.8 : r() < 0.2, len = vert ? w : h;
        if (len < 11 || (w <= 14 && h <= 11 && r() < 0.5)) return rooms.push(R);
        const hall = len >= 16 && r() < 0.4, k = vert ? ri(R.x0 + 5, R.x1 - 5 - (hall ? 3 : 0)) : ri(R.y0 + 4, R.y1 - 4 - (hall ? 3 : 0)), k2 = hall ? k + 3 : k;
        for (const c of hall ? [k, k2] : [k]) { if (vert) wall(c, R.y0, c, R.y1); else wall(R.x0, c, R.x1, c); gap(vert, c, vert ? R.y0 : R.x0, vert ? R.y1 : R.x1); }
        if (hall) halls.push(vert ? { x0: k + 1, y0: R.y0, x1: k + 2, y1: R.y1 } : { x0: R.x0, y0: k + 1, x1: R.x1, y1: k + 2 });
        split(vert ? { ...R, x1: k - 1 } : { ...R, y1: k - 1 }); split(vert ? { ...R, x0: k2 + 1 } : { ...R, y0: k2 + 1 });
      };
      split(B);
      const clear = (x, y) => [[0, 1], [1, 0], [-1, 0], [0, -1]].every(([a, b]) => g[y + b]?.[x + a] !== 'D');   // nie vor eine Tuer
      const P = (x, y, c) => { if (clear(x, y)) put(x, y, c); };
      const free = (x, y) => [-1, 0, 1].every(a => [-1, 0, 1].every(b => g[y + b]?.[x + a] === '.'));
      rooms.sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));   // groesster zuerst = Boxenraum
      rooms.forEach((R, i) => {
        const cx = (R.x0 + R.x1) >> 1, cy = (R.y0 + R.y1) >> 1, k = r();
        if (i === 0) {   // Boxenraum: Boxen frei im Raum, Kabel am Boden, Spiegelwand oben
          accents.push({ ...R, floor: 'bkabel' });
          for (let n = ri(5, 9), t = 0; n > 0 && t < 80; t++) { const x = ri(R.x0 + 1, R.x1 - 1), y = ri(R.y0 + 1, R.y1 - 1); if (free(x, y)) { g[y][x] = ';'; n--; } }
          if (R.x1 - R.x0 >= 7) for (let x = R.x0 + 1; x < R.x0 + 1 + Math.min(8, R.x1 - R.x0 - 2); x++) if (g[R.y0 - 1]?.[x] === '#' && g[R.y0][x] === '.') g[R.y0 - 1][x] = '|';
        } else if (i === 1 || (k < 0.12 && i < 4)) {   // Studio: Geruestturm, Kisten, Tisch, Boxen
          P(cx, cy, '`'); P(cx + 1, cy, 'x'); P(cx - 1, cy + 1, 'x'); P(R.x0, R.y0, '$'); P(R.x0 + 1, R.y0, '$'); P(R.x1, R.y0, ';');
        } else if (k < 0.3 && i < 6) {   // Proberaum: Schlagzeug, Boxen daneben
          P(cx, R.y0 + 1, '*'); P(cx - 2, R.y0, ';'); P(cx + 2, R.y0, ';');
        } else if (k < 0.5) {   // Grammophon an der Wand, ein Bild
          P(cx, R.y0, '{');
        } else if (k < 0.65) {   // Sitzecke
          for (let x = R.x0; x < R.x0 + 3; x++) P(x, R.y0, 'S');
          P(R.x1, R.y0, 'f');
        } else if (k < 0.8) P(ri(R.x0 + 1, R.x1 - 1), ri(R.y0 + 1, R.y1 - 1), r() < 0.5 ? ';' : 'C');   // ein einzelnes Ding im leeren Raum
        if (r() < 0.85) for (const lx of R.x1 - R.x0 >= 10 ? [R.x0 + 2, R.x1 - 2] : [cx]) lamp(lx, cy);
      });
      for (const H of halls) {   // enge Flure: oft dunkel, mal ein Holzstuhl an der Wand
        const vert = H.x1 - H.x0 < H.y1 - H.y0;
        if (r() < 0.4) for (let i = 4; i < (vert ? H.y1 - H.y0 : H.x1 - H.x0); i += 9) lamp(vert ? H.x0 : H.x0 + i, vert ? H.y0 + i : H.y0);
        if (r() < 0.5) { const p = vert ? { x: H.x0, y: ri(H.y0 + 2, H.y1 - 2) } : { x: ri(H.x0 + 2, H.x1 - 2), y: H.y0 }; P(p.x, p.y, 'C'); }
      }
    },
    wartung(B) {                       // Wartungs-Zone (Nutzer-Bilder, GMod-Karte): enge Betonflure (2-3 breit), eine Halle mit Warnstreifen, Raeume hinter
      const put = (x, y, c) => { if (g[y]?.[x] === '.') g[y][x] = c; };   // Tueren oder Wandluecken; der Rest bleibt massiver Beton
      const clear = (x, y) => [[0, 1], [1, 0], [-1, 0], [0, -1]].every(([a, b]) => g[y + b]?.[x + a] !== 'D');   // nie vor eine Tuer
      const P = (x, y, c) => { if (clear(x, y)) put(x, y, c); };
      const ORANGE = [1.5, 0.82, 0.42], GRUEN = [0.68, 1.22, 1.0], KALT = [0.9, 1.0, 1.12], KERZE = [1.3, 0.95, 0.6];   // Lampenfarben wie in den GMod-Bildern
      const farbe = () => { const k = r(); return k < 0.35 ? GRUEN : k < 0.6 ? ORANGE : KALT; };   // ein Flur hat durchgehend eine Farbe
      const lantern = (x, y) => { if (clear(x, y) && g[y]?.[x] === '.') { g[y][x] = ','; lamp(x, y, { r: 1.6, tint: KERZE }); } };   // Kerzenlicht am Boden
      const ys = [], xs = [];   // Flure: [Lage, Breite]
      for (let y = B.y0 + ri(1, 4), w; y + 2 <= B.y1; y += w + ri(7, 10)) ys.push([y, w = ri(2, 3)]);
      for (let x = B.x0 + ri(1, 5), w; x + 2 <= B.x1; x += w + ri(9, 13)) xs.push([x, w = ri(2, 3)]);
      for (const [y, w] of ys) carve(r() < 0.3 ? ri(B.x0, B.x0 + 12) : B.x0, y, r() < 0.3 ? ri(B.x1 - 12, B.x1) : B.x1, y + w - 1);   // manche Flure enden blind
      for (const [x, w] of xs) carve(x, r() < 0.3 ? ri(B.y0, B.y0 + 8) : B.y0, x + w - 1, r() < 0.3 ? ri(B.y1 - 8, B.y1) : B.y1);
      const spans = (a, b, cs) => { const out = []; let s = a; for (const [c, w] of [...cs, [b + 1, 0]]) { if (c - 1 >= s) out.push([s, c - 1]); s = c + w; } return out; };
      const rooms = [];
      for (const [sy, ey] of spans(B.y0, B.y1, ys)) for (const [sx, ex] of spans(B.x0, B.x1, xs)) {   // Zelle zwischen Fluren: 1 Wand stehen lassen, Rest ist Raum
        const R = { x0: sx + (sx > B.x0), y0: sy + (sy > B.y0), x1: ex - (ex < B.x1), y1: ey - (ey < B.y1) };
        if (R.x1 - R.x0 < 2 || R.y1 - R.y0 < 2 || r() < 0.25) continue;
        carve(R.x0, R.y0, R.x1, R.y1);
        const doors = [];   // Durchgang in eine Wand, hinter der ein Flur liegt: Tuer oder Luecke (2 breit)
        for (let x = R.x0 + 1; x < R.x1; x++) { if (g[R.y0 - 2]?.[x] === '.') doors.push([x, R.y0 - 1, 1, 0]); if (g[R.y1 + 2]?.[x] === '.') doors.push([x, R.y1 + 1, 1, 0]); }
        for (let y = R.y0 + 1; y < R.y1; y++) { if (g[y][R.x0 - 2] === '.') doors.push([R.x0 - 1, y, 0, 1]); if (g[y][R.x1 + 2] === '.') doors.push([R.x1 + 1, y, 0, 1]); }
        if (doors.length) {
          const [dx, dy, ax, ay] = doors[ri(0, doors.length - 1)];
          if (r() < 0.6) { if (g[dy][dx] === '#') g[dy][dx] = 'D'; } else carve(dx, dy, Math.min(dx + ax, R.x1), Math.min(dy + ay, R.y1));
        }
        rooms.push(R);
      }
      const deco = (x, y) => { if (g[y]?.[x] === '#') g[y][x] = ':'; };   // Stahltuer, Lueftungsgeraet oder Schaltkasten in der Wand (office.js DECO ':')
      rooms.sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));   // groesster Raum = Halle
      rooms.forEach((R, i) => {
        const cx = (R.x0 + R.x1) >> 1, cy = (R.y0 + R.y1) >> 1, k = r(), big = R.x1 - R.x0 >= 6 && R.y1 - R.y0 >= 5;
        if (i === 0 && big) {   // Halle: gelbe Warnstreifen, Pfeilerreihe, Absperrkram, Saecke an der Wand
          accents.push({ x0: R.x0, y0: R.y1 - 2, x1: R.x1, y1: R.y1, floor: 'bwarnung' });
          for (let x = R.x0 + 3; x < R.x1 - 1; x += 4) if (g[cy][x] === '.') g[cy][x] = '#';
          for (let n = ri(3, 5); n > 0; n--) P(ri(R.x0 + 1, R.x1 - 1), ri(R.y0 + 1, cy - 1), '3');
          for (let n = ri(2, 4); n > 0; n--) P(ri(R.x0, R.x1), R.y0, '1');
          deco(cx, R.y0 - 1);
          lamp(R.x0 + 2, R.y0 + 1, { tint: ORANGE }); lamp(R.x1 - 2, R.y1 - 1, { tint: GRUEN });
          return;
        }
        if (big && r() < 0.6 && [-1, 0, 1].every(a => [-1, 0, 1].every(b => g[cy + b][cx + a] === '.'))) g[cy][cx] = '#';   // Betonpfeiler mitten im Raum
        if (k < 0.3) {   // orange beleuchteter Raum: Lueftungsgeraet an der Wand, Sack in der Ecke, Bank oder Absperrkram
          deco(R.x1 - 1, R.y0 - 1); lamp(R.x1 - 1, R.y0, { r: 5, tint: ORANGE });
          P(R.x0, R.y0, '1'); if (r() < 0.5) P(R.x1, R.y1, 'n'); else P(R.x0 + 1, R.y1, '3');
          return;
        }
        if (k < 0.45) { P(cx, cy + 1, '3'); P(R.x0, R.y0, 'k'); P(R.x0 + 1, R.y0 + 1, 'c'); if (r() < 0.6) P(R.x1, R.y1, '1'); }   // Aktenschrank, Stuhl, Schild
        else if (k < 0.65) for (let x = R.x0; x <= R.x1; x++) { if (r() < 0.45) P(x, R.y0, r() < 0.6 ? '2' : '1'); }   // Abstellraum: Platten und Saecke an der Wand
        else if (k < 0.75) for (let n = ri(3, 6); n > 0; n--) P(ri(R.x0, R.x1), r() < 0.5 ? R.y0 : R.y1, '1');   // Muellraum
        if (r() < 0.4) lamp(cx, cy, { tint: r() < 0.5 ? ORANGE : KALT });   // viele Raeume dunkel
        if (r() < 0.25) lantern(R.x0, R.y1);
      });
      for (const [y, w] of ys) {   // Flure: Neonroehren stueckweise, Tueren und Kaesten an der Wand; Platten und Saecke nur in 3 breiten Fluren
        const tint = farbe(); if (r() < 0.6) for (let x = B.x0 + ri(2, 6); x < B.x1; x += ri(8, 12)) if (g[y][x] === '.') lamp(x, y, { tint });
        for (let x = B.x0; x <= B.x1; x++) {
          if (g[y][x] !== '.') continue;
          if (r() < 0.05) deco(x, y - 1);
          else if (w === 3 && g[y - 1]?.[x] === '#' && r() < 0.1) P(x, y, r() < 0.55 ? '1' : '2');
          else if (r() < 0.006) lantern(x, y + w - 1);
        }
      }
      for (const [x, w] of xs) {
        const tint = farbe(); if (r() < 0.5) for (let y = B.y0 + ri(2, 6); y < B.y1; y += ri(8, 12)) if (g[y][x] === '.') lamp(x, y, { tint });
        for (let y = B.y0; y <= B.y1; y++) {
          if (g[y][x] !== '.') continue;
          if (r() < 0.04 && g[y + 1]?.[x - 1] === '#') deco(x - 1, y);
          else if (w === 3 && g[y][x - 1] === '#' && r() < 0.1) P(x, y, r() < 0.55 ? '1' : '2');
        }
      }
      const wide = [...xs.filter(([, w]) => w === 3).map(([x]) => ({ x, y: ri(B.y0 + 2, B.y1 - 2) })), ...ys.filter(([, w]) => w === 3).map(([y]) => ({ x: ri(B.x0 + 2, B.x1 - 2), y }))];
      if (wide.length && r() < 0.6) { const p = wide[ri(0, wide.length - 1)]; P(p.x, p.y, '3'); }   // Schild am Rand eines breiten Flurs
    },
    draussen(B) {                      // Rotes Draussen (Serie: Fotos + Whiteboard "Room 14D-22B"): eine Strasse mit gelber Doppellinie von Tunnel zu Tunnel,
      carve(B.x0, B.y0, B.x1, B.y1);   // Haeuser mit Satteldach auf beiden Seiten hinter Lattenzaeunen, rundherum dichter Wald; alles Licht ist rot
      // Tunnel (Ausgaenge) liegen nur an Strassenenden (Nutzer): jede Tunnelreihe bekommt eine 4 breite Strasse, die genau dort endet
      const ex = []; g.forEach((row, y) => row.forEach((c, x) => { if (c === 'A') ex.push({ x, y }); }));
      const runs = []; for (const e of ex) { const side = e.x === 0 || e.x === w - 1, R = runs.find(q => q.side === side && (side ? q.x === e.x && e.y === q.b + 1 : q.y === e.y && e.x === q.b + 1)); if (R) R.b++; else runs.push({ side, x: e.x, y: e.y, a: side ? e.y : e.x, b: side ? e.y : e.x }); }
      const at4 = R => Math.max(R.a, Math.min(R.b - 3, ((R.a + R.b) >> 1) - 1));   // 4 breite Strasse mittig im Tunnel
      const main = runs.find(R => R.side), RED = [1.9, 0.45, 0.4];
      const ry = main ? at4(main) : ((B.y0 + B.y1) >> 1) - 2;   // Hauptstrasse quer, auf einem Seitentunnel
      const roads = [], road = (x0, y0, x1, y1, horiz) => roads.push({ x0, y0, x1, y1, horiz });
      const sx0 = runs.some(R => R.side && R.x === 0 && at4(R) === ry) ? B.x0 - 1 : B.x0 + 3, sx1 = runs.some(R => R.side && R.x === w - 1 && at4(R) === ry) ? B.x1 + 1 : B.x1 - 3;
      road(sx0, ry, sx1, ry + 3, true);   // ohne Tunnel endet die Hauptstrasse kurz vor der Hallenwand
      for (const R of runs) {
        const p = at4(R);
        if (R.side && p === ry) continue;
        if (R.side) { const x0 = R.x === 0 ? B.x0 - 1 : B.x1 - 9, x1 = R.x === 0 ? B.x0 + 9 : B.x1 + 1, cx = R.x === 0 ? B.x0 + 6 : B.x1 - 9; road(x0, p, x1, p + 3, true); road(cx, Math.min(p, ry), cx + 3, Math.max(p, ry) + 3, false); }   // Seitentunnel abseits: kurz rein, dann zur Hauptstrasse
        else road(p, R.y === 0 ? B.y0 - 1 : Math.min(ry, B.y1), p + 3, R.y === 0 ? ry + 3 : B.y1 + 1, false);   // Tunnel oben/unten: gerade zur Hauptstrasse
      }
      for (const R of roads) accents.push({ ...R, floor: 'bstrasse', mid: R.horiz ? R.y0 + 2 : R.x0 + 2, lo: R.horiz ? R.y0 : R.x0, hi: (R.horiz ? R.y0 : R.x0) + 4 });
      for (const R of roads) accents.push({ x0: R.x0 - 2, y0: R.y0 - 2, x1: R.x1 + 2, y1: R.y1 + 2, floor: 'bgehweg' });
      const onRoad = (x, y) => roads.some(R => x >= R.x0 - 2 && x <= R.x1 + 2 && y >= R.y0 - 2 && y <= R.y1 + 2), nearEx = (x, y) => ex.some(e => Math.abs(e.x - x) + Math.abs(e.y - y) < 5);
      const houses = [];
      for (const above of [true, false])
        for (let x = B.x0 + ri(2, 4), w = ri(6, 9); x + w - 1 <= B.x1 - 2; x += w + ri(2, 4), w = ri(6, 9)) {
          const d = ri(4, 6), fy = above ? ry - 3 : ry + 6, y0 = above ? fy - 2 - d : fy + 2, y1 = y0 + d - 1;
          if (y0 < B.y0 + 2 || y1 > B.y1 - 2 || nearEx(x, fy) || nearEx(x + w, fy)) continue;
          if ([...Array(w + 2)].some((_, i) => [y0, y1, fy].some(yy => onRoad(x - 1 + i, yy)))) continue;   // nicht auf eine Querstrasse
          wall(x, y0, x + w - 1, y1);
          accents.unshift({ x0: x - 1, y0: y0 - 1, x1: x + w, y1: y1 + 1, wall: 'brothaus', top: noisy('#3a3436', '#2e292b'), door: x + (w >> 1), hue: ri(0, 2),
            ...HOUSE(ri(0, 3), r), hx0: x, hx1: x + w, hy0: y0, hy1: y1 + 1 });
          const gate = x + (w >> 1);
          for (let fx = x - 1; fx <= x + w; fx++) if (Math.abs(fx - gate) > 1 && g[fy][fx] === '.') g[fy][fx] = 'p';   // weisser Lattenzaun mit Tor
          houses.push({ x, y0, w, d, above });
        }
      if (houses.length && r() < 0.5) {   // ein Haus ist offen: drinnen dunkel, ein Bacteria-Nest (docs)
        const H = houses[ri(0, houses.length - 1)], y1 = H.y0 + H.d - 1;
        carve(H.x + 1, H.y0 + 1, H.x + H.w - 2, y1 - 1);
        const m = H.x + (H.w >> 1); g[H.above ? y1 : H.y0][m] = '.';
        monsters.push({ x: m, y: H.y0 + (H.d >> 1) });
      }
      const free = (x, y) => !nearEx(x, y) && [-1, 0, 1].every(a => [-1, 0, 1].every(b => g[y + b]?.[x + a] === '.' && !onRoad(x + a, y + b)));
      const behind = (x, y) => (y <= ry - 13 || y >= ry + 16) && [-2, -1, 0, 1, 2].every(a => [-2, -1, 0, 1, 2].every(b => !onRoad(x + a, y + b) && g[y + b]?.[x + a] !== '#'));   // Palmen nur aussen hinter den Haeusern (Nutzer)
      const area = (B.x1 - B.x0) * (B.y1 - B.y0);
      for (let n = Math.floor(area / 14), t = 0; n > 0 && t < area * 2; t++) { const x = ri(B.x0 + 1, B.x1 - 1), y = ri(B.y0 + 1, B.y1 - 1); if (free(x, y) && behind(x, y)) { g[y][x] = 'f'; n--; } }   // dichter Palmenwald
      const post = (x, y) => { if (g[y][x] !== '.') return; g[y][x] = '/'; lamp(x, y, { r: 4.5, tint: RED }); };   // hohe Laterne, rotes Licht
      const lane = (x, y) => roads.some(R => x >= R.x0 && x <= R.x1 && y >= R.y0 && y <= R.y1);
      for (const R of roads) {   // Laternen auf dem Gehweg jeder Strasse
        if (R.horiz) for (const y of [R.y0 - 2, R.y1 + 2]) for (let x = Math.max(B.x0 + 1, R.x0) + ri(1, 4); x < Math.min(B.x1, R.x1); x += ri(7, 9)) { if (!lane(x, y)) post(x, y); }
        else for (const x of [R.x0 - 2, R.x1 + 2]) for (let y = Math.max(B.y0 + 1, R.y0) + ri(1, 4); y < Math.min(B.y1, R.y1); y += ri(7, 9)) { if (!lane(x, y)) post(x, y); }
      }
      for (let n = ri(2, 4); n > 0; n--) { const y = r() < 0.5 ? ry - 1 : ry + 4, x = ri(B.x0 + 2, B.x1 - 2); if (g[y][x] === '.' && !lane(x, y)) g[y][x] = 'u'; }   // Hydranten an der Bordsteinkante
      for (let n = ri(2, 3); n > 0; n--) { const y = r() < 0.5 ? ry - 2 : ry + 5, x = ri(B.x0 + 2, B.x1 - 2); if (g[y][x] === '.' && !lane(x, y)) g[y][x] = 'w'; }   // schwarze Briefkaesten
      for (let n = ri(1, 2), t = 0; n > 0 && t < 200; t++) { const x = ri(B.x0 + 2, B.x1 - 2), y = ri(B.y0 + 2, B.y1 - 2); if (free(x, y)) { g[y][x] = '3'; n--; } }   // Schilder
      houses.forEach(H => lamp(H.x + (H.w >> 1), H.above ? H.y0 + H.d : H.y0 - 1, { r: ri(8, 11), tint: RED }));   // grosse rote Strahler auf jedes Haus (Fotos)
      g.forEach((row, y) => row.forEach((c, x) => { if (c === 'f' && r() < 0.18) lamp(x, y, { r: ri(6, 9), tint: RED }); }));   // ... und in den Wald
    },
    galerie(B) {                       // Leere Galerie (Nutzer-Bilder): offene dunkle Holzflaeche, weisse Wandstuecke (gerade, L, U), duenne Saeulen,
      carve(B.x0, B.y0, B.x1, B.y1);   // Aktenschrank-Reihen, leere Fensterrahmen, in den U-Nischen seltsame Ausstellungsstuecke
      const used = {}, once = (k, n = 1) => (used[k] = (used[k] ?? 0) + 1) <= n;   // wenige Dinge: jedes hoechstens n-mal pro Teil
      const line = (x0, y0, x1, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x > B.x0 + 1 && x < B.x1 - 1 && y > B.y0 + 1 && y < B.y1 - 1) g[y][x] = '#'; };
      const open3 = (x, y) => [-1, 0, 1].every(a => [-1, 0, 1].every(b => g[y + b]?.[x + a] === '.'));
      const spot = test => { for (let t = 0; t < 60; t++) { const x = ri(B.x0 + 1, B.x1 - 1), y = ri(B.y0 + 1, B.y1 - 1); if (test(x, y)) return { x, y }; } return null; };
      const atWall = (x, y) => g[y][x] === '.' && g[y + 1][x] === '.' && [-1, 0, 1].every(a => g[y - 1][x + a] === '#') && !(g[y][x - 1] === '#' && g[y][x + 1] === '#');   // vor einer langen Wand, nie in einer Luecke
      const niches = [], saele = r() < 0.4;   // Variante: lange parallele Saalwaende mit je einem Durchgang, dazwischen weniger Wandstuecke
      if (saele) for (let x = B.x0 + ri(7, 10); x < B.x1 - 6; x += ri(9, 13)) { const d = ri(B.y0 + 5, B.y1 - 9); line(x, B.y0 + 3, x, d - 1); line(x, d + 3, x, B.y1 - 3); }
      for (let n = saele ? ri(7, 10) : ri(16, 22); n > 0; n--) {
        const x = ri(B.x0 + 3, B.x1 - 11), y = ri(B.y0 + 3, B.y1 - 8), w = ri(4, 9), h = ri(3, 6), k = r();
        if (k < 0.35) { if (r() < 0.5) line(x, y, x + w + 2, y); else line(x, y, x, y + h + 1); }   // gerades Wandstueck
        else if (k < 0.65) { line(x, y, x + w, y); line(x, y, x, y + h); }                           // L
        else { line(x, y, x + w, y); line(x, y, x, y + h); line(x + w, y, x + w, y + h); niches.push({ x: x + (w >> 1), y: y + 1 + (h >> 1) }); }   // U, vorn offen
      }
      for (const nb of niches) {   // Ausstellungsstueck mitten in der Nische, jedes Moebel nur einmal
        const c = [...'CY79MJcS8RQ'].filter(c => !used['ex' + c]);
        if (!c.length || g[nb.y][nb.x] !== '.') continue;
        const pick = c[ri(0, c.length - 1)]; used['ex' + pick] = 1; g[nb.y][nb.x] = pick;
        lamp(nb.x, nb.y, { r: 3, spot: true });   // Strahler auf das Ausstellungsstueck (bleibt unveraendert, s. warpAt)
      }
      for (let n = ri(6, 10); n > 0; n--) {   // Fenster mitten in Wandstuecken, egal ob sinnvoll
        const p = spot((x, y) => g[y][x] === '#' && x > B.x0 + 1 && x < B.x1 - 1 && y > B.y0 + 1 && y < B.y1 - 1 &&
          ((g[y][x - 1] === '#' && g[y][x + 1] === '#' && g[y - 1][x] === '.' && g[y + 1][x] === '.') || (g[y - 1][x] === '#' && g[y + 1][x] === '#' && g[y][x - 1] === '.' && g[y][x + 1] === '.')));
        if (p) g[p.y][p.x] = '6';
      }
      for (let y = B.y0 + 2; y < B.y1; y += 6) for (let x = B.x0 + 3; x < B.x1; x += 7) if (g[y][x] === '.' && r() < 0.7) lamp(x, y);   // Deckenlichter, einige fehlen
      for (let n = ri(18, 30); n > 0; n--) { const p = spot(open3); if (p) g[p.y][p.x] = 'H'; }   // Saeulen
      for (let n = 0; n < 3; n++) { const p = spot(atWall); if (p) for (let i = 0; i < ri(2, 4) && atWall(p.x + i, p.y); i++) g[p.y][p.x + i] = 'k'; }   // Aktenschrank-Reihen
      for (const [c, k] of [['0', 3], ['C', 2], ['g', 1]]) for (let n = 0; n < k; n++) { const p = spot(atWall); if (p) g[p.y][p.x] = c; }   // an der Wand
      for (const [c, k] of [['4', 1], ['5', 2], ['n', ri(1, 3)]]) for (let n = 0; n < k; n++) { const p = spot(open3); if (p) g[p.y][p.x] = c; }       // frei im Raum (n = Besucherbank)
    },
    gemaelde(B) {                      // Painting Gallery Area (Nutzer-Bilder): lange Saele mit breiten Durchgaengen, Deckenlichter in einer Reihe, Gemaelde kommen ueber BR.poster
      carve(B.x0, B.y0, B.x1, B.y1);
      const X = [B.x0 - 1], Y = [B.y0 - 1];
      for (let x = B.x0 + ri(7, 12); x < B.x1 - 5; x += ri(8, 13)) X.push(x);
      for (let y = B.y0 + ri(6, 9); y < B.y1 - 4; y += ri(7, 10)) Y.push(y);
      X.push(B.x1 + 1); Y.push(B.y1 + 1);
      for (const x of X.slice(1, -1)) wall(x, B.y0, x, B.y1);
      for (const y of Y.slice(1, -1)) wall(B.x0, y, B.x1, y);
      const gap = (a, b, cut) => { if (b - a < 3 || r() < 0.15) return; const w = ri(2, Math.min(4, b - a - 1)), p = ri(a + 1, b - w); for (let i = p; i < p + w; i++) cut(i); };   // Durchgang 2-4 breit, selten keiner
      for (const x of X.slice(1, -1)) for (let i = 0; i + 1 < Y.length; i++) gap(Math.max(B.y0, Y[i] + 1), Math.min(B.y1, Y[i + 1] - 1), y => { g[y][x] = '.'; });
      for (const y of Y.slice(1, -1)) for (let i = 0; i + 1 < X.length; i++) gap(Math.max(B.x0, X[i] + 1), Math.min(B.x1, X[i + 1] - 1), x => { g[y][x] = '.'; });
      for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Y.length; j++) {   // je Saal eine Lampenreihe laengs der Mitte (Fotos), manchmal eine Besucherbank
        const x0 = Math.max(B.x0, X[i] + 1), x1 = Math.min(B.x1, X[i + 1] - 1), y0 = Math.max(B.y0, Y[j] + 1), y1 = Math.min(B.y1, Y[j + 1] - 1), mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
        if (x1 - x0 >= y1 - y0) for (let x = x0 + 2; x <= x1 - 1; x += 4) lamp(x, my); else for (let y = y0 + 2; y <= y1 - 1; y += 4) lamp(mx, y);
        if (r() < 0.3 && g[my + 1]?.[mx] === '.') g[my + 1][mx] = 'n';
      }
    },
    commercial(B) {                    // Commercial Office (Nutzer-Fotos): fast nur Flure und Gaenge (2-3 breit), die kurz enden oder in groessere Raeume muenden, keine Tueren;
      wall(B.x0, B.y0, B.x1, B.y1);    // ueberall Wasserflaschen und Papier, Drucker, Muelleimer, Pflanzen, Sofas, Fotos an den Waenden, wenige Faecherregale; dunkle Fensterflure zur Roten Stadt
      const segs = [], RED = [1.9, 0.45, 0.4];
      const cut = (x0, y0, x1, y1, room) => {   // Flur/Raum ausschneiden, nie schmaler als 2
        x0 = Math.max(B.x0, x0); y0 = Math.max(B.y0, y0); x1 = Math.min(B.x1, x1); y1 = Math.min(B.y1, y1);
        if (x1 - x0 < 1 || y1 - y0 < 1) return null;
        const s = { x0, y0, x1, y1, room, vert: y1 - y0 > x1 - x0 }; carve(x0, y0, x1, y1); segs.push(s); return s;
      };
      const path = (ax, ay, bx, by, upFirst) => {   // L-foermiger Gang (2 breit): erst quer, dann laengs (upFirst: umgekehrt)
        [ax, bx] = [ax, bx].map(v => Math.min(v, B.x1 - 1)); [ay, by] = [ay, by].map(v => Math.min(v, B.y1 - 1));
        const cx = upFirst ? ax : bx, cy = upFirst ? by : ay;   // Knick
        cut(Math.min(ax, bx), cy, Math.max(ax, bx) + 1, cy + 1); cut(cx, Math.min(ay, by), cx + 1, Math.max(ay, by) + 1);
      };
      // Fensterflure quer durch den Teil: oben Fensterwand (Panorama, CITY), 3 breiter dunkler Flur
      const win = [], nWin = 0;   // Fensterflure vorerst aus (Nutzer); vorher: Hoehe >= 40 -> 2, >= 20 -> 1
      for (let i = 1; i <= nWin; i++) { const k = B.y0 + Math.floor((B.y1 - B.y0) * i / (nWin + 1)) - 2 + ri(-2, 2); cut(B.x0, k + 1, B.x1, k + 3).win = true; win.push(k); }
      // alles haengt an einem Punkt: Mitte des ersten Fensterflurs, sonst Mitte des Teils; jeder Ausgang bekommt einen Gang dorthin
      // Red-City-Tunnel (Nutzer-Skizze): senkrechte Schneise aus Nichts quer durch den Teil, ein kurzer Fenstertunnel verbindet beide Seiten
      const tun = B.x1 - B.x0 >= 34 && B.y1 - B.y0 >= 12 && r() < 0.8 ? (() => {
        for (let t = 0; t < 20; t++) {
          const bw = ri(4, 11), vx0 = ri(B.x0 + 10, B.x1 - 10 - bw), vx1 = vx0 + bw;   // Tunnel mal kuerzer, mal laenger (Nutzer)
          if (![0, h - 1].some(y => g[y].slice(vx0 - 3, vx1 + 4).includes('A'))) return { vx0, vx1, y: ri(B.y0 + 4, B.y1 - 6) };   // kein Ausgang oben/unten in der Schneise
        }
      })() : null;
      const band = (x0, x1) => tun && x1 >= tun.vx0 - 4 && x0 <= tun.vx1 + 4;   // Schneise samt Eingangsnischen: keine Aeste, keine Flaschen/Papier
      const hubs = tun ? [{ x: tun.vx0 - 7, y: tun.y }, { x: tun.vx1 + 7, y: tun.y }] : [win.length ? { x: (B.x0 + B.x1) >> 1, y: win[0] + 1 } : { x: (B.x0 + B.x1) >> 1, y: (B.y0 + B.y1) >> 1 }];
      const hubOf = x => hubs[tun && x > tun.vx1 ? 1 : 0], hub = hubs[0];
      if (!win.length) for (const q of hubs) cut(q.x - 2, q.y - 2, q.x + 2, q.y + 2, true);
      if (tun) carve(tun.vx0 - 5, tun.y, tun.vx1 + 5, tun.y + 2);
      for (const k of win.slice(1)) path((B.x0 + B.x1) >> 1, k + 1, hub.x, hub.y);
      g.forEach((row, y) => row.forEach((c, x) => {
        if (c !== 'A') return;
        const side = x === 0 || x === w - 1;
        if (side ? g[y - 1]?.[x] === 'A' : row[x - 1] === 'A') return;   // nur einmal je Ausgang
        { const q = hubOf(x); path(Math.min(Math.max(x, B.x0), B.x1), Math.min(Math.max(y, B.y0), B.y1), q.x, q.y, !side); }
      }));
      // Aeste: quer von einem bestehenden Flur weg, kurz oder lang, manchmal endet einer in einem groesseren Raum
      const area = (B.x1 - B.x0) * (B.y1 - B.y0);
      for (let n = Math.floor(area / 60), t = 0; n > 0 && t < 400; t++) {
        const s = segs[ri(0, segs.length - 1)], vert = !s.vert, px = ri(s.x0, s.x1), py = ri(s.y0, s.y1), len = ri(4, 16), wd = r() < 0.6 ? 2 : 3, dir = r() < 0.5 ? -1 : 1;
        const R = vert ? { x0: px, x1: px + wd - 1, y0: dir > 0 ? py : py - len, y1: dir > 0 ? py + len : py } : { y0: py, y1: py + wd - 1, x0: dir > 0 ? px : px - len, x1: dir > 0 ? px + len : px };
        let f = 0, all = 0;
        for (let y = Math.max(B.y0, R.y0); y <= Math.min(B.y1, R.y1); y++) for (let x = Math.max(B.x0, R.x0); x <= Math.min(B.x1, R.x1); x++) { all++; if (g[y][x] === '.') f++; }
        if (!all || f > all * 0.35 || band(R.x0, R.x1) || win.some(k => R.y0 - 1 <= k && R.y1 + 1 >= k)) continue;   // nicht in schon offene Flaechen, Fensterwand bleibt ganz
        if (!cut(R.x0, R.y0, R.x1, R.y1)) continue;
        n--;
        if (r() < 0.25) { const ex = vert ? px : dir > 0 ? R.x1 : R.x0, ey = vert ? (dir > 0 ? R.y1 : R.y0) : py, rw = ri(3, 5), rh = ri(2, 4); if (!band(ex - rw, ex + rw) && !win.some(k => ey - rh - 1 <= k && ey + rh + 1 >= k)) cut(ex - rw, ey - rh, ex + rw, ey + rh, true); }
      }
      // Fensterreihen, roter Lichtstreifen am Boden, nur am Flurende hell
      for (const k of win) {
        for (let x = B.x0 + 1; x < B.x1;) { const l = ri(4, 6); for (let i = 0; i < l && x + i < B.x1; i++) if (g[k][x + i] === '#' && g[k + 1][x + i] === '.') g[k][x + i] = 'K'; x += l + 1; }
        for (let x = B.x0 + 2; x < B.x1; x += 3) lamp(x, k + 1, { r: 1.6, tint: RED });
        lamp(r() < 0.5 ? B.x1 - 2 : B.x0 + 2, k + 2, { r: 4 });
      }
      if (tun) {   // Schneise: aussen Nichts, Hauswand an beiden Raendern; Tunnel 3 breit mit Fensterwaenden, Sechseckboden, rotem Lichtstreifen, Topfpflanzen
        const { vx0, vx1, y: ty } = tun;
        for (let y = 0; y < h; y++) for (let x = vx0; x <= vx1; x++)
          g[y][x] = y >= ty && y <= ty + 2 ? '.' : (y === ty - 1 || y === ty + 3) && x > vx0 && x < vx1 ? 'K' : x === vx0 || x === vx1 ? '#' : ' ';
        for (let x = vx0 - 3; x <= vx1 + 3; x++) { const c = x === vx0 - 3 || x === vx1 + 3 ? '#' : 'K'; g[ty - 1][x] = c; g[ty + 3][x] = c; }   // Fenster ueber fast die ganze Tunnellaenge, nur das letzte Wandstueck je Ende bleibt Wand (Nutzer)
        const T = { floor: 'bhex', tunnel: true, ambient: 0.12, glow: 0.45 };   // rotes Licht ueberall, nicht nur in der Mitte
        accents.push({ x0: vx0 - 3, y0: ty - 1, x1: vx1 + 3, y1: ty + 3, ...T });   // ganzer Tunnel: Sechseckboden, rotes Licht; beide Fensterwaende voll hoch (main.js schneidet vor Figuren einen Kreis aus)
        for (let x = vx0 - 3; x <= vx1 + 3; x++) for (let y = ty; y <= ty + 2; y++) lamp(x, y, { r: 1.6, tint: [2.6, 0.3, 0.25] });   // jede Kachel rot
        for (let x = vx0 + 1; x < vx1; x += ri(2, 3)) g[r() < 0.5 ? ty : ty + 2][x] = 'f';
      }
      for (const s of segs) if (!s.win && !(tun && !s.room && band(s.x0, s.x1))) {   // Licht: Raeume im Raster, Flure stueckweise (manche bleiben dunkel)
        if (s.room) { for (let y = s.y0 + 1; y < s.y1; y += 4) for (let x = s.x0 + 1; x < s.x1; x += 4) lamp(x, y); }
        else if (r() < 0.75) for (let i = 2; i < (s.vert ? s.y1 - s.y0 : s.x1 - s.x0); i += 6) lamp(s.vert ? (s.x0 + s.x1) >> 1 : s.x0 + i, s.vert ? s.y0 + i : (s.y0 + s.y1) >> 1);
      }
      // Dinge: nie zwei nebeneinander (auch nicht schraeg), damit 2 breite Gaenge frei bleiben; Papier ist begehbar und liegt ueberall
      const item = c => c !== undefined && !'.#K:}A'.includes(c);
      const lone = (x, y) => g[y][x] === '.' && !band(x, x) && [-1, 0, 1].every(a => [-1, 0, 1].every(b => !item(g[y + b]?.[x + a])));
      const byWall = (x, y) => lone(x, y) && [[0, -1], [-1, 0], [0, 1], [1, 0]].some(([a, b]) => g[y + b][x + a] === '#');
      const backWall = (x, y) => lone(x, y) && g[y - 1][x] === '#' && g[y + 1][x] === '.';
      const spot = test => { for (let t = 0; t < 120; t++) { const x = ri(B.x0, B.x1), y = ri(B.y0, B.y1); if (test(x, y)) return { x, y }; } return null; };
      const place = (c, k, test) => { for (; k > 0; k--) { const p = spot(test); if (p) g[p.y][p.x] = c; } };
      const run = (c, l, need) => {   // Reihe an der Wand oben (Regal, Sofa)
        const p = spot((x, y) => [...Array(l).keys()].every(i => backWall(x + i, y) && (!need || need(x + i, y))));
        if (p) for (let i = 0; i < l; i++) g[p.y][p.x + i] = c;
        return p;
      };
      const inRoom = (x, y) => segs.some(s => s.room && x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1);
      run('=', ri(3, 5), inRoom) || run('=', 3); if (r() < 0.4) run('=', ri(2, 4));   // wenige Faecherregale (Nutzer)
      for (let n = ri(1, 3); n > 0; n--) run('S', ri(1, 2));             // Sofas an der Wand
      const floor = g.reduce((s, row) => s + row.filter(c => c === '.').length, 0);
      place('@', Math.floor(floor / 12), byWall); place('@', Math.floor(floor / 50), lone);   // viele Wasserflaschen, ueberall verstreut, nie dicht nebeneinander (Nutzer)
      place('M', ri(3, 6), byWall); place('u', ri(3, 5), byWall); place('f', ri(3, 6), byWall); place('R', ri(0, 2), backWall); place('x', ri(1, 3), byWall);
      place('&', Math.floor(floor / 10), (x, y) => g[y][x] === '.' && !band(x, x));   // viel Papier am Boden
      for (let n = ri(0, 2); n > 0; n--) {   // Wand mit kleinen Loechern
        const p = spot(backWall);
        if (p) for (let x = p.x, e = p.x + ri(2, 5); x <= e && g[p.y - 1][x] === '#' && g[p.y][x] !== 'K'; x++) g[p.y - 1][x] = ':';
      }
    },
    kopie(B) {                         // Kopie-Zone (Still Life Area, docs): gleich grosse schlichte Raeume, Licht nur an den Deckenraendern, Mitte dunkel;
      carve(B.x0, B.y0, B.x1, B.y1);   // Stuehle vor einem Rolltor gestapelt, Buecher seltsam geordnet am Boden, Rucksack, Ball, Leiche in einer Wandnische
      const xs = [B.x0 - 1], ys = [B.y0 - 1], rooms = [], put = (x, y, c) => { if (g[y]?.[x] === '.') g[y][x] = c; };
      for (let x = B.x0 + ri(9, 13); x < B.x1 - 8; x += ri(9, 13)) xs.push(x);
      for (let y = B.y0 + ri(8, 11); y < B.y1 - 7; y += ri(8, 11)) ys.push(y);
      xs.push(B.x1 + 1); ys.push(B.y1 + 1);
      for (const x of xs.slice(1, -1)) { wall(x, B.y0, x, B.y1); for (let i = 0; i < ys.length - 1; i++) { const p = ri(ys[i] + 2, ys[i + 1] - 4); carve(x, p, x, p + 1); } }
      for (const y of ys.slice(1, -1)) { wall(B.x0, y, B.x1, y); for (let i = 0; i < xs.length - 1; i++) { const p = ri(xs[i] + 2, xs[i + 1] - 4); carve(p, y, p + 1, y); } }
      for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) rooms.push({ x0: xs[i] + 1, x1: xs[i + 1] - 1, y0: ys[j] + 1, y1: ys[j + 1] - 1 });
      for (let i = rooms.length - 1; i > 0; i--) { const j = ri(0, i); [rooms[i], rooms[j]] = [rooms[j], rooms[i]]; }
      for (const R of rooms) if (r() < 0.8) {   // schmale Lichter nur an den Raendern, die Raummitte bleibt dunkel
        for (let x = R.x0 + 1; x < R.x1; x += 4) { lamp(x, R.y0, { r: 2.5 }); lamp(x, R.y1, { r: 2.5 }); }
        for (let y = R.y0 + 3; y < R.y1 - 1; y += 4) { lamp(R.x0, y, { r: 2.5 }); lamp(R.x1, y, { r: 2.5 }); }
      }
      const [T, Bk, N] = rooms;
      if (T) for (let t = 0, y = T.y0 - 1; t < 12; t++) {   // Rolltor in der oberen Wand (nicht auf einem Durchgang), davor Stuehle gestapelt
        const x = ri(T.x0, T.x1 - 2);
        if (![0, 1, 2].every(i => g[y][x + i] === '#' && g[T.y0][x + i] === '.')) continue;
        for (let i = 0; i < 3; i++) { g[y][x + i] = ':'; put(x + i, T.y0, '\\'); if (r() < 0.5) put(x + i, T.y0 + 1, '\\'); }
        break;
      }
      if (Bk) { const cx = (Bk.x0 + Bk.x1) >> 1, cy = (Bk.y0 + Bk.y1) >> 1; for (let j = -2; j <= 2; j += 2) for (let i = -3; i <= 3; i += 2) put(cx + i, cy + j, '§'); }   // Buecher in exakten Reihen
      if (N) {   // Leiche in einer Wandnische
        const x = ri(N.x0 + 1, N.x1 - 1);
        if (g[N.y0][x - 1] === '.' && g[N.y0][x + 1] === '.') { wall(x - 1, N.y0, x - 1, N.y0); wall(x + 1, N.y0, x + 1, N.y0); bodies.push({ x, y: N.y0, angle: Math.PI / 2 }); }
      }
      for (const R of rooms.slice(3)) if (r() < 0.4) put(ri(R.x0 + 1, R.x1 - 1), ri(R.y0 + 1, R.y1 - 1), '@');   // Rucksack oder Ball, allein im Raum
    },
    saeulen(B) {                       // Saeulenhalle: weiter Saal, einzelne tapezierte Saeulen in strengem Raster
      carve(B.x0, B.y0, B.x1, B.y1);
      for (let y = B.y0 + 2; y < B.y1 - 1; y += 3) for (let x = B.x0 + 2; x < B.x1 - 1; x += 3) wall(x, y, x, y);
    },
    flur(B) {                          // langer Flur: 4 Kacheln breit, quer durch den Block, alle 7 Kacheln ein Durchgang
      carve(B.x0, B.y0, B.x1, B.y1);
      const m = Math.floor((B.y0 + B.y1) / 2);
      for (const y of [m - 3, m + 2]) { wall(B.x0, y, B.x1, y); for (let x = B.x0 + 3; x < B.x1; x += 7) carve(x, y, x + 1, y); }
    },
    raeume(B) {                        // gleiche Raeume: exakt gleiches Raster, jede Tuer genau in der Mitte – kein Zufall
      carve(B.x0, B.y0, B.x1, B.y1);
      const xs = steps(B.x0 - 1, B.x1 + 1, 5), ys = steps(B.y0 - 1, B.y1 + 1, 5);
      for (const x of xs) gridLine(B.y0, B.y1, ys, y => wall(x, y, x, y));
      for (const y of ys) { gridLine(B.x0, B.x1, xs, x => wall(x, y, x, y)); for (const x of xs) wall(x, y, x, y); }
    },
    leer(B) {                          // leerer Saal: nichts, nur ein einzelnes Wandstueck mitten im Raum
      carve(B.x0, B.y0, B.x1, B.y1);
      const cx = Math.floor((B.x0 + B.x1) / 2), cy = Math.floor((B.y0 + B.y1) / 2);
      if (r() < 0.5) wall(cx, cy - 1, cx, cy + 1); else wall(cx - 1, cy, cx + 1, cy);
    },
    pfeiler(B) {                       // dicke 2x2-Pfeiler ohne Raster, mit Abstand zueinander
      carve(B.x0, B.y0, B.x1, B.y1);
      for (let n = ri(6, 10), t = 0; n > 0 && t < 80; t++) {
        const x = ri(B.x0 + 2, B.x1 - 3), y = ri(B.y0 + 2, B.y1 - 3);
        if ([...Array(16)].every((_, i) => g[y - 1 + (i >> 2)][x - 1 + (i & 3)] === '.')) { wall(x, y, x + 1, y + 1); n--; }
      }
    },
    schleife(B) {                      // Ringflur um einen geschlossenen Raum mit nur einer Oeffnung, drinnen nichts
      carve(B.x0, B.y0, B.x1, B.y1);
      const x0 = B.x0 + 3, y0 = B.y0 + 3, x1 = B.x1 - 3, y1 = B.y1 - 3;
      wall(x0, y0, x1, y1); carve(x0 + 1, y0 + 1, x1 - 1, y1 - 1);
      const p = r() < 0.5 ? { x: ri(x0 + 2, x1 - 2), y: r() < 0.5 ? y0 : y1 } : { x: r() < 0.5 ? x0 : x1, y: ri(y0 + 2, y1 - 2) };
      g[p.y][p.x] = '.';
    },
    generic(B) {                       // Level-0-Gelb wie die Main Chamber: offene Flaeche mit halben Raeumen verschiedener Groesse, alles unordentlich
      carve(B.x0, B.y0, B.x1, B.y1);
      const side = (ax, ay, bx, by) => {   // Wand von a nach b (gerade), oft mit 2-4 breiter Oeffnung, manchmal gar nicht gebaut
        if (r() < 0.25) return;
        const dx = bx > ax ? 1 : 0, dy = 1 - dx, len = bx - ax + by - ay, gap = r() < 0.8 ? ri(-1, len - 1) : len + 9, gw = ri(2, 4);
        for (let i = 0; i <= len; i++) if (i < gap || i >= gap + gw) g[ay + dy * i][ax + dx * i] = '#';
      };
      for (let n = Math.round((B.x1 - B.x0) * (B.y1 - B.y0) / 110); n > 0; n--) {   // Raumumrisse, ueberlappen sich
        const rw = ri(5, 14), rh = ri(4, 10), x0 = ri(B.x0 + 2, B.x1 - rw - 2), y0 = ri(B.y0 + 2, B.y1 - rh - 2);
        side(x0, y0, x0 + rw, y0); side(x0, y0 + rh, x0 + rw, y0 + rh); side(x0, y0, x0, y0 + rh); side(x0 + rw, y0, x0 + rw, y0 + rh);
      }
      for (let n = ri(4, 8); n > 0; n--) { const x = ri(B.x0 + 2, B.x1 - 7), y = ri(B.y0 + 2, B.y1 - 7), l = ri(1, 5); if (r() < 0.5) wall(x, y, x + l, y); else wall(x, y, x, y + l); }   // einzelne Wandstuecke
      for (let n = ri(2, 5); n > 0; n--) { const x = ri(B.x0 + 2, B.x1 - 2), y = ri(B.y0 + 2, B.y1 - 2); wall(x, y, x, y); }   // einzelne Pfeiler
    },
    kelowna(B) {                       // Kelowna Branch (Film): Grundriss wie die normalen Backrooms (generic, Nutzer), dazu selten Rundbogen-Nischen (K), helle Tueren (!) und wenige Gruppen seltsamer Dinge
      FEATURES.generic(B);
      const thin = (x, y, dx, dy) => g[y]?.[x] === '#' && g[y + dx]?.[x + dy] === '.' && g[y - dx]?.[x - dy] === '.';   // Wandkachel mit Boden auf beiden Seiten
      for (let y = B.y0 + 1; y < B.y1; y++) for (let x = B.x0 + 1; x < B.x1; x++) {   // zuerst: offene Rundbogen-Durchgaenge, 2 Kacheln breit, in duennen Waenden
        for (const [dx, dy] of [[1, 0], [0, 1]]) {   // Wand entlang x bzw. y
          if (!thin(x, y, dx, dy) || !thin(x + dx, y + dy, dx, dy) || g[y - dy]?.[x - dx] !== '#' || g[y + 2 * dy]?.[x + 2 * dx] !== '#') continue;
          if (r() < 0.06) g[y][x] = g[y + dy][x + dx] = '+';   // Nutzer: nur wenige echte Durchgaenge
          break;
        }
      }
      for (let y = B.y0 + 1; y < B.y1 - 1; y++) for (let x = B.x0 + 1; x < B.x1 - 1; x++) {   // nicht am Blockrand: dort wird der Boden spaeter wieder Wand   // dann: an Wandseiten (+y und +x, die sichtbaren) zugesetzter Rundbogen (2 breit) oder Tuer
        for (const [dx, dy] of [[1, 0], [0, 1]]) {   // Wand entlang x (Boden bei +y) bzw. entlang y (Boden bei +x)
          const wl = (i) => g[y + i * dy]?.[x + i * dx] === '#', fl = (i) => g[y + i * dy + dx]?.[x + i * dx + dy] === '.';
          if (!wl(-1) || !wl(0) || !wl(1) || !wl(2) || !fl(0) || !fl(1)) continue;
          // kein anderer Bogen direkt daneben (auch nicht ums Eck): sonst wuerden zwei zu einem schiefen Bild verschmolzen (Nutzer: Bogen auf 1 Kachel)
          if ([-1, 0, 1, 2].some(a => [-1, 0, 1, 2].some(b => g[y + b]?.[x + a] === 'K'))) continue;
          if (r() < 0.15) { g[y][x] = g[y + dy][x + dx] = 'K'; break; }   // Nutzer: halb so viele wie zuvor
        }
      }
      for (let y = B.y0 + 2; y < B.y1; y += 5) for (let x = B.x0 + 2; x < B.x1; x += 5) if (g[y][x] === '.' && r() < 0.92) lamp(x, y, { r: 4 });   // echte Deckenleuchten im Raster (Nutzer-Fotos), selten eine aus
      // Moebel (Nutzer-Fotos): nur Holzstuehle in kleinen Gruppen an der Wand und Steuerraeder an der Wand (-y oder -x)
      const wallUp = (x, y) => g[y - 1]?.[x] === '#', wallLeft = (x, y) => g[y]?.[x - 1] === '#';
      const spot = () => { const x = ri(B.x0 + 1, B.x1 - 1), y = ri(B.y0 + 1, B.y1 - 1); return g[y][x] === '.' && (wallUp(x, y) || wallLeft(x, y)) ? { x, y } : null; };
      for (let n = ri(3, 6), t = 0; n > 0 && t < 300; t++) { const p = spot(); if (p) { g[p.y][p.x] = 'm'; n--; } }
      for (let n = ri(3, 6), t = 0; n > 0 && t < 300; t++) {
        const p = spot(); if (!p) continue;
        const [dx, dy] = wallUp(p.x, p.y) ? [1, 0] : [0, 1];   // Reihe entlang der Wand
        for (let i = ri(1, 3), x = p.x, y = p.y; i > 0 && g[y]?.[x] === '.' && (dx ? wallUp(x, y) : wallLeft(x, y)); i--, x += dx, y += dy) g[y][x] = 'C';
        n--;
      }
    },
  };
  // dunkle Flure zur Leiche: braucht zwei Bloecke nebeneinander, links (R) der helle Saal, rechts (A) die Flure.
  // Man kommt von unten in einen breiten Flur ohne Licht, biegt ab in einen zweiten, der geradeaus auf die Wand mit der Leiche zulaeuft.
  function leiche(R, A) {
    wall(R.x0, R.y0, A.x1, R.y1);
    carve(R.x0 + 1, R.y0 + 1, R.x1, R.y1 - 1);                             // heller Saal (linke Wand bleibt: dort liegt die Leiche)
    const fy = R.y0 + 2, fx = A.x0 + ri(6, 10);                            // Flur 2 (quer, 3 breit) und Flur 1 (laengs, 3 breit)
    carve(A.x0, fy, fx + 2, fy + 2);
    carve(fx, fy, fx + 2, A.y1 + 2);
    zones.push({ x0: A.x0, y0: fy, x1: fx + 2, y1: fy + 2, ...DARK }, { x0: fx, y0: fy, x1: fx + 2, y1: A.y1 + 2, ...DARK });
    const ly = fy + 1;                                                     // Leiche genau gegenueber dem Flur, darueber drei dunkle Fenster
    g[ly][R.x0 + 1] = 'L';
    for (const y of [ly - 2, ly, ly + 2]) g[y][R.x0] = 'K';
  }
  const BUNT = [[1.3, 0.75, 0.7], [0.85, 1.25, 0.85], [0.85, 0.9, 1.3], [1.25, 1.1, 0.8]], WARM = [1.4, 0.9, 0.55], MOON = [0.75, 0.88, 1.3];   // Kettenfarben rot, gruen, blau, gelb
  // Lichterketten: geschwungen ueber den Boden (Punkte je Kachel in BR.bulbs, FLOORS.blichter), alle 2 Kacheln ein buntes Licht
  const addPt = (x, y, c) => {
    const bulbs = BR.bulbs ??= new Map();
    for (const k of new Set([[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]].map(([a, b]) => Math.floor(y + b) * 4096 + Math.floor(x + a)))) bulbs.set(k, [...(bulbs.get(k) ?? []), [x, y, c]]);
  };
  const chain = (x, y, len) => {
    let a = r() * Math.PI * 2, ci = ri(0, 3);
    for (let s = 0; s < len / 0.08; s++) {
      a += (r() - 0.5) * 0.3 + Math.sin(s * 0.02) * 0.04;
      const nx = x + Math.cos(a) * 0.08, ny = y + Math.sin(a) * 0.08;
      if (g[Math.floor(ny)]?.[Math.floor(nx)] !== '.') { a += Math.PI * (0.5 + r()); continue; }   // an Waenden abbiegen
      x = nx; y = ny;
      addPt(x, y, s % 4 ? -1 : (ci = (ci + 1) % 4));
      if (s % 40 === 20) lamp(Math.floor(x), Math.floor(y), { r: 1.5, tint: BUNT[ci] });
    }
  };
  // Feste Raeume (brmap.js PARTS mit eigenem Stil, immer gleich): Grundriss und Moebel stehen in der Karte, hier nur Licht, Ketten, Wandbilder.
  // Koordinaten passen zur Karte in brmap.js; wer dort etwas verschiebt, muss es hier mitziehen.
  const FIXED = {
    weihnacht() {   // Weihnachten (Film): links der Baumraum, rechts der Raum mit dem Mini-Haus und einzelnen Geschenken am Boden
      g.forEach((row, y) => row.forEach((c, x) => {
        if (c === '"') lamp(x, y, { r: 4.5, tint: WARM });                       // Baum leuchtet
        if (c === '\\') lamp(x, y, { r: 1.6, tint: [1.5, 0.7, 0.65] });        // Leucht-Zuckerstangen
      }));
      for (const x of [11, 14]) { accents.unshift({ x0: x, y0: 5, x1: x, y1: 5, wall: 'bkranz' }); lamp(x, 5, { r: 1.5, tint: [1.5, 0.75, 0.6] }); }   // Kraenze an der Rueckwand
      accents.push({ x0: 25, y0: 8, x1: 29, y1: 11, wall: 'bminihaus', top: noisy('#5a2a24', '#4e241f') });   // Mini-Haus = Wandblock 26..28 / 9..10
      for (const [x, y] of [[27, 11], [21, 8], [33, 7], [22, 14], [31, 14], [12, 14]]) lamp(x, y, { r: 3, tint: WARM });   // warmes Licht (Haus, Geschenke, Puppen), sonst nur blasse Umrisse
      chain(4.5, 11.5, 30); chain(14.5, 16.5, 15); chain(22.5, 15.5, 25); chain(33.5, 8.5, 20);
    },
    wald() {        // Huetten-Wald (Film): Gang, Waldraum, dann der Hausraum mit dem Hausbild, Axt und Schubkarren
      accents.push({ x0: 32, y0: 2, x1: 39, y1: 2, wall: 'bfassade' });   // lebensgrosses Fachwerkhaus an der Rueckwand
      lamp(21, 7, { r: 2.5, tint: MOON }); lamp(36, 4, { r: 4.5, tint: MOON }); lamp(37, 10, { r: 3.5, tint: MOON });   // fahles Mondlicht, vor dem Hausbild am hellsten; der Gang bleibt dunkel
    },
    waesche() {     // Waescheberge (Film): langer gedrehter Flur (Boden = Kachelwand, links Teppich, rechts Decke), oben und unten je ein Raum voller Waesche
      const panels = new Set();
      for (let x = 7; x <= 43; x += 3) { panels.add(x + ',10'); if (r() < 0.6) lamp(x, 10); }   // Leuchtfelder im Flurboden, viele tot
      accents.push({ x0: 6, y0: 9, x1: 44, y1: 12, wall: 'bgedreht', floor: 'bgedreht', panels });
    },
  };
  if (!part.blocks) FIXED[part.style]?.();
  // Zufallsteil (brmap.js randomPart): Bloecke mit Orten fuellen, vor jedem Ausgang 2 Kacheln frei
  if (part.blocks) {
    for (const B of part.blocks) FEATURES[B.kind](B);
    // Umriss nie ein Rechteck: Einbuchtungen vom Rand her (Biom bestimmt Zahl/Tiefe/Laenge), nie an einem Ausgang
    const [j0, j1, d0, d1, l0, l1] = BR.jag ?? [6, 10, 2, 6, 4, 12];
    for (let n = ri(j0, j1); n > 0; n--) {
      const side = ri(0, 3), d = ri(d0, d1), l = ri(l0, l1);
      const x0 = side === 2 ? 1 : side === 3 ? w - 1 - d : ri(1, w - 1 - l), y0 = side === 0 ? 1 : side === 1 ? h - 1 - d : ri(1, h - 1 - l);
      const x1 = x0 + (side < 2 ? l : d) - 1, y1 = y0 + (side < 2 ? d : l) - 1;
      if (g.some((row, y) => y > y0 - 5 && y < y1 + 5 && row.some((c, x) => c === 'A' && x > x0 - 5 && x < x1 + 5))) continue;
      if (g.some((row, y) => y >= y0 - 1 && y <= y1 + 1 && row.some((c, x) => '()D?K+'.includes(c) && x >= x0 - 1 && x <= x1 + 1))) continue;   // Becken-Rand, Tueren und Boegen (K, +) nie zumauern, sonst ist dahinter alles abgeschnitten
      wall(x0, y0, x1, y1);
    }
    // Stellen ohne Sinn: Sackgassen (2 breit, 1 breit war zu eng) in Wandmassen hinein, Treppenwaende quer im Freien
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], inner = (x, y) => x > 1 && y > 1 && x < w - 2 && y < h - 2;
    for (let n = BR.odd ?? 0, t = 0; n > 0 && t < 300; t++) {
      const x = ri(2, w - 4), y = ri(2, h - 4), [a, b] = dirs[ri(0, 3)];   // (b, a) = quer dazu
      if (g[y][x] !== '.' || g[y + a][x + b] !== '.') continue;
      let k = 0;
      for (let cx = x + a, cy = y + b; k < 8 && inner(cx - b, cy - a) && inner(cx + 2 * b, cy + 2 * a) && inner(cx + a, cy + b) &&
        [[0, 0], [b, a], [-b, -a], [2 * b, 2 * a], [a, b], [a + b, b + a]].every(([p, q]) => g[cy + q][cx + p] === '#'); cx += a, cy += b) k++;
      if (k < 3) continue;
      for (let i = 1; i <= k; i++) { g[y + b * i][x + a * i] = '.'; g[y + b * i + a][x + a * i + b] = '.'; }
      n--;
    }
    for (let n = BR.stairs ?? 0, t = 0; n > 0 && t < 100; t++) {
      const x = ri(2, w - 10), y = ri(2, h - 9), k = ri(4, 6);
      if (![...Array((k + 3) * (k + 3))].every((_, i) => g[y - 1 + Math.floor(i / (k + 3))][x - 1 + (i % (k + 3))] === '.')) continue;
      for (let i = 0; i < k; i++) wall(x + i, y + i, x + i + 1, y + i);
      n--;
    }
    if (BR.wide) for (let pass = 0; pass < 3; pass++) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {   // keine 1 breiten Engstellen: eine Seite weg, nie der Kartenrand
      if (g[y][x] !== '.') continue;
      if (g[y][x - 1] === '#' && g[y][x + 1] === '#') g[y][x < w - 2 ? x + 1 : x - 1] = '.';
      if (g[y - 1][x] === '#' && g[y + 1][x] === '#') g[y < h - 2 ? y + 1 : y - 1][x] = '.';
    }
    if (part.style === 'classic') for (let k = ri(1, 3), t = 0; k > 0 && t < 200; t++) {   // Classic: ein paar verlorene Stuehle, an eine Wand geschoben
      const x = ri(2, w - 3), y = ri(2, h - 3), back = g[y - 1][x] === '#' ? [0, -1] : g[y][x - 1] === '#' ? [-1, 0] : null;
      if (g[y][x] !== '.' || !back || !dirs.every(([a, b]) => (a === back[0] && b === back[1]) || g[y + b][x + a] === '.')) continue;
      g[y][x] = 'CcY7'[ri(0, 3)]; k--;
    }
    g.forEach((row, y) => row.forEach((c, x) => {
      if (c !== 'A') return;
      const dx = x === 0 ? 1 : x === w - 1 ? -1 : 0, dy = y === 0 ? 1 : y === h - 1 ? -1 : 0;
      carve(Math.min(x + dx, x + 2 * dx), Math.min(y + dy, y + 2 * dy), Math.max(x + dx, x + 2 * dx), Math.max(y + dy, y + 2 * dy));
    }));
    // alles erreichbar: trennt eine Wand Erreichtes von Abgeschnittenem, kommt dort eine Tuer (Haushalt) bzw. Oeffnung hinein;
    // steht dort ein Moebel oder Beckenfeld, faellt es weg (Wandzeichen wie Fenster K bleiben)
    const open = c => c === '.' || c === 'D' || c === 'A', block = c => c === '#' || (c !== ' ' && !open(c) && !'WBNEVFUGXK}|'.includes(c));
    // Bueros (Nutzer-Bilder): manchmal eine lange Glasfront ganz oben am Kartenrand zur Roten Stadt, davor eine grosse freie Flaeche,
    // in die das rote Licht weit hineinfaellt; nahe dran spielt die Red-City-Musik (main.js). Vor der Erreichbarkeit, damit die Flaeche angebunden wird
    if (part.style === 'buero' && r() < 0.45) for (let t = 0; t < 30; t++) {
      const len = ri(10, 16), dep = ri(7, 9), x0 = ri(3, w - 4 - len), x1 = x0 + len - 1;
      const tops = []; for (let x = x0 - 1; x <= x1 + 1; x++) tops.push(g.findIndex(row => row[x] !== ' '));
      const yw = Math.max(...tops);
      if (Math.min(...tops) < 0 || yw - Math.min(...tops) > 4 || yw + dep >= h - 3) continue;   // Rand hier ungefaehr gerade
      if (g.some((row, y) => y <= yw + dep + 2 && row.some((c, x) => c === 'A' && x >= x0 - 3 && x <= x1 + 3))) continue;   // kein Ausgang in der Naehe
      for (let x = x0 - 1; x <= x1 + 1; x++) for (let y = 0; y < yw; y++) if (g[y][x] !== ' ') g[y][x] = '#';   // dahinter nur Wand/Nichts
      for (let x = x0; x <= x1; x++) g[yw][x] = 'K';
      for (let y = yw + 1; y <= yw + dep; y++) for (let x = x0 - 1; x <= x1 + 1; x++) g[y][x] = '.';   // davor viel frei
      // drumherum dunkel, zum Rand hin weich zurueck ins normale Licht (Nutzer: nicht hart enden): Grundlicht (ambF) und Lampen nach Abstand zum Glas
      const far = (x, y) => Math.min(1, Math.max(0, (Math.hypot(Math.max(0, x0 - x, x - x1), y - yw) - 8) / 8));   // 0 bis 8 Kacheln vom Glas, 1 ab 16
      const ambF = (x, y, a) => a * (0.36 + 0.64 * far(x, y));
      accents.push({ x0, y0: yw, x1, y1: yw, wall: 'bglas', ambF }, { x0: x0 - 1, y0: yw + 1, x1: x1 + 1, y1: yw + dep, redview: true, ambF },
        { x0: x0 - 16, y0: yw - 2, x1: x1 + 16, y1: yw + 16, ambF });   // Oberkante der Glaswand wie die Waende daneben (Nutzer)
      for (let i = lights.length - 1; i >= 0; i--) { const l = lights[i], f = far(l.x, l.y); if (l.tint) continue; if (f < 0.15) lights.splice(i, 1); else if (f < 1) l.k = f; }   // normale Lampen: nah aus, weiter weg gedimmt
      // Fensterlicht (Nutzer): weich, faellt mit dem Abstand zum Glas ab und laeuft auch zur Seite aus; viele schwache Lampen (l.k = Staerke)
      for (let y = yw + 1; y < Math.min(h - 1, yw + 14); y += 2) for (let x = Math.max(1, x0 - 8); x < Math.min(w - 1, x1 + 9); x += 2) {
        const d = Math.hypot(Math.max(0, x0 - x, x - x1) * 1.4, y - yw), k = 0.5 * Math.max(0, 1 - d / 12) ** 1.6;
        if (k > 0.02 && g[y][x] !== ' ') lamp(x, y, { r: 3, k, tint: [2.9, 0.2, 0.18] });
      }
      break;
    }
    for (let fixed = true, n = 0; fixed && n < 60; n++) {
      const seen = new Set(), q = [];
      g.forEach((row, y) => row.forEach((c, x) => { if (c === 'A' && !q.length) { seen.add(y * w + x); q.push([x, y]); } }));   // von einem Ausgang aus: alle anderen muessen daran haengen
      for (const [x, y] of q) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = (y + b) * w + x + a;
        if (!seen.has(k) && open(g[y + b]?.[x + a])) { seen.add(k); q.push([x + a, y + b]); }
      }
      fixed = false;
      for (let y = 1; y < h - 1 && !fixed; y++) for (let x = 1; x < w - 1 && !fixed; x++) {
        if (!block(g[y][x])) continue;
        for (const [a, b] of [[1, 0], [0, 1]]) for (const k of [1, 2, 3]) {   // Sperre 1–3 Felder dick (z. B. Wand + Tisch + Stuhlreihe)
          const ex = x + k * a, ey = y + k * b;
          if (fixed || g[ey]?.[ex] === undefined || [...Array(k).keys()].some(i => !block(g[y + i * b][x + i * a]))) continue;
          if (!open(g[y - b][x - a]) || !open(g[ey][ex]) || seen.has((y - b) * w + x - a) === seen.has(ey * w + ex)) continue;
          const door = k === 1 && g[y][x] === '#' && part.style === 'haus' && g[y + a][x + b] === '#' && g[y - a][x - b] === '#';
          for (let i = 0; i < k; i++) g[y + i * b][x + i * a] = door ? 'D' : '.';
          fixed = true;
        }
      }
    }
    // was danach noch abgeschnitten ist (hinter dicken Einbuchtungen), wird Wand: so entstehen weitere Ecken statt toter Inseln
    const seen = new Set(), q = [];
    g.forEach((row, y) => row.forEach((c, x) => { if (c === 'A' && !q.length) { seen.add(y * w + x); q.push([x, y]); } }));
    for (const [x, y] of q) for (const [a, b] of dirs) {
      const c = g[y + b]?.[x + a], k = (y + b) * w + x + a;
      if (c && c !== '#' && c !== ' ' && !seen.has(k)) { seen.add(k); q.push([x + a, y + b]); }
    }
    g.forEach((row, y) => row.forEach((c, x) => { if (c !== '#' && c !== ' ' && !seen.has(y * w + x)) row[x] = '#'; }));
    for (let i = lights.length - 1; i >= 0; i--) if (!lights[i].k && g[Math.floor(lights[i].y)][Math.floor(lights[i].x)] === '#') lights.splice(i, 1);   // Lampen ueber zugeschuetteten Stellen weg
  }
  // Ausgaenge (A): Wandzelle, davor die Bodenkachel, auf der man hinuebergeht (Seite zur Kamera zuerst: dort ist der Durchgang zu sehen)
  const exits = [];
  g.forEach((row, y) => row.forEach((c, x) => {
    if (c !== 'A') return;
    const front = [[0, 1], [1, 0], [0, -1], [-1, 0]].map(([a, b]) => ({ x: x + a, y: y + b })).find(p => g[p.y]?.[p.x] === '.');
    if (front) exits.push({ x, y, to: part.links[`${x},${y}`] ?? '', front }); else g[y][x] = '#';   // ohne Boden davor: normale Wand
  }));
  let spawn;
  const ty = g.findIndex(row => row.includes('T'));
  if (ty >= 0) {
    // Im Editor ist T die Mitte des Eingangs, gezeichnet wird er ab T 3 Kacheln breit: eine Kachel nach links ruecken
    const tx = g[ty].indexOf('T') - 1;
    g[ty][tx + 1] = '.'; g[ty][tx] = 'T';
    spawn = { x: tx + 1, y: ty + 2 };
    g[ty + 1][tx + 1] = 'P';                                               // Schwelle vor der Mitte des Portal-Eingangs = hinaus ins Buero
  } else {                                                                 // weiterer Teil ohne Portal: am ersten Ausgang, sonst erste Bodenkachel
    const fy = g.findIndex(row => row.includes('.'));
    spawn = exits[0]?.front ?? { x: g[fy].indexOf('.'), y: fy };
  }
  // Zufallsteile (brmap.js randomPart, part.blocks): manchmal ein Lebensform-Nest auf freiem Boden, weit weg vom Eingang
  if (part.blocks && r() < NEST_CHANCE) for (let i = 0; i < 80; i++) {
    const x = ri(1, w - 2), y = ri(1, h - 2);
    if (g[y][x] === '.' && Math.hypot(x - spawn.x, y - spawn.y) > 14) { monsters.push({ x, y }); break; }
  }
  // ... und manchmal eine ueberwachsene Leiche, an eine Wand gelehnt (Blickrichtung wie bei Kachel 'L' oben)
  if (part.blocks && r() < BODY_CHANCE) for (let i = 0; i < 120; i++) {
    const x = ri(1, w - 2), y = ri(1, h - 2), wl = g[y][x - 1] === '#', wu = g[y - 1][x] === '#';
    if (g[y][x] !== '.' || !(wl || wu) || Math.hypot(x - spawn.x, y - spawn.y) < 10 || monsters.some(m => Math.hypot(m.x - x, m.y - y) < 14)) continue;
    bodies.push({ x, y, angle: wl && !wu ? 0 : Math.PI / 2 }); break;
  }
  // Kelowna: spaetere Schritte (Einbuchtungen, Sackgassen) koennen Bogen-Paare (K zu, + offen) zerstoeren – was nicht mehr 2 breit mit Boden davor ist, wird Wand
  if (BR.wall === 'bkelowna') g.forEach((row, y) => row.forEach((c, x) => {
    if (c !== 'K' && c !== '+') return;
    const p = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([a, b]) => g[y + b]?.[x + a] === c), fl = (a, b) => g[y + b]?.[x + a] === '.';
    const ok = p && (p[1] ? fl(1, 0) && (c === 'K' || fl(-1, 0)) : fl(0, 1) && (c === 'K' || fl(0, -1)));   // Paar senkrecht: Boden bei +x (offen: beidseitig), waagerecht: bei +y
    if (!ok) { row[x] = '#'; if (p) g[y + p[1]][x + p[0]] = '#'; }
  }));
  // Wandschmuck auf sichtbaren Wandseiten: Steckdosen, Lueftungsgitter
  const nearBody = (x, y) => [...bodies, ...monsters].some(b => Math.abs(b.x - x) <= 5 && Math.abs(b.y - y) <= 5);   // dort kein Wandschmuck: der Bewuchs bedeckt die Wand
  const stain = BR.stain ?? 0;
  const tunnelAt = (x, y) => accents.some(a => a.tunnel && x >= a.x0 - 1 && x <= a.x1 + 1 && y >= a.y0 && y <= a.y1);   // Red-City-Tunnel: kein Wandschmuck
  brWalls(g, (x, y) => { const k = r(); return nearBody(x, y) || BR.bare || tunnelAt(x, y) ? '#' : k < 0.07 ? 'G' : k < 0.11 ? 'V' : k < 0.11 + stain ? 'X' : k < 0.11 + stain + (BR.poster ?? 0) ? '}' : '#'; });   // } = Plakat (Musik-Zone)
  for (const l of lights) if (!l.spot && !l.k && r() < (BR.flick ?? 0)) l.flicker = true;   // einzelne Lampen flackern (Biom-Stimmung)
  // mit Lampen: kein Lampenraster (dead 1), dunkler Grund, Waende werden mit beleuchtet (lamps)
  const lit = lights.length ? { steady: false, dead: 1, flick: 0, ambient: BR.amb ?? LAMP.ambient, glow: LAMP.glow, max: LAMP.max, lamps: true } : {};
  for (const b of bodies) zones.push({ x0: b.x - 4, y0: b.y - 4, x1: b.x + 4, y1: b.y + 4, ...BR, ...lit, floor: 'bmoss', wall: 'bmoss', base: BR.wall, baseFloor: BR.floor, gx: b.x + 0.5, gy: b.y + 0.5 });   // Bewuchs um die Leiche
  for (const m of monsters) zones.push({ x0: m.x - 6, y0: m.y - 6, x1: m.x + 6, y1: m.y + 6, ...BR, ...lit, floor: 'bnest', wall: 'bnest', base: BR.wall, baseFloor: BR.floor, gx: m.x + 0.5, gy: m.y + 0.5, gr: 4.5 });   // Nest des Bacteria: Bewuchs reicht weiter als bei der Leiche
  for (const a of accents) zones.push({ ...BR, ...lit, ...a });   // eigene Wand- oder Bodenart, gleiches Licht
  zones.push({ x0: 0, y0: 0, x1: w, y1: h, ...BR, ...lit });   // eine Kachel ueber den Rand: vordere Aussenwaende blicken dorthin und sollen Backrooms-Wand sein
  return { map: g.map(row => row.join('')), zones, labels, lights, outside: ' ', spawn, seed, tall: true, exits, monsters, bodies, exitKinds: part.exitKinds ?? {} };   // exitKinds: Tuer/EXIT-Tuer statt offenem Durchgang (brmap.js)
}
export const BACKROOMS_TEST = backroomsMap(1);   // ?map=backrooms

// nur Wandzellen direkt an einem Raum bleiben stehen, der volle Block dazwischen wird Leere (sonst grosse graue Wandoberseiten);
// sichtbare Wandseiten bekommen Schmuck: pick(x, y) liefert das Wandzeichen
function brWalls(g, pick) {
  const near = (x, y) => [-1, 0, 1].some(dy => [-1, 0, 1].some(dx => !'# '.includes(g[y + dy]?.[x + dx] ?? '#')));   // auch Moebel brauchen ihre Wand dahinter
  // nur verdeckte Wand, die mit dem Kartenrand zusammenhaengt, wird leer – das Innere freistehender Saeulen bleibt Wand (sonst Loch im Deckel)
  const hidden = (x, y) => g[y]?.[x] === '#' && !near(x, y), stack = [];
  g.forEach((r, y) => r.forEach((c, x) => { if ((!x || !y || y === g.length - 1 || x === r.length - 1) && hidden(x, y)) stack.push([x, y]); }));
  while (stack.length) {
    const [x, y] = stack.pop();
    if (!hidden(x, y)) continue;
    g[y][x] = ' ';
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  g.forEach((r, y) => r.forEach((c, x) => { if (c === '#' && (g[y + 1]?.[x] === '.' || r[x + 1] === '.')) r[x] = pick(x, y); }));
}

let MAP, W, H, ZONES, OUTSIDE, LIGHTS, EXITK = {};   // EXITK: Art je Ausgangskachel "x,y"            // aktuelles Level, gesetzt in createOffice
// Portalzustand: main setzt want (jemand geht durch / ist drueben), das Portal-Moebel fuehrt open (0..1) nach
export const portal = { want: false, open: 0 };
// Muellcontainer (x, y) der aktuellen Etage voll? – setzt main, damit office nichts von company wissen muss
export const stock = { full: () => false };

// Blick durch die offene Portaltuer: endlose, grell beleuchtete Teppichflaeche ohne Waende. Pixel (fx, fz auf der
// Vorderseite y = Y) als Sehstrahl x-t, y-t, z-t·ZPT nach hinten verfolgen, bis er den Boden (z = z0) trifft.
const ZPT = (toScreen(1, 0, 0).y - toScreen(0, 0, 0).y) / (toScreen(0, 0, 0).y - toScreen(0, 0, 1).y) * 2;   // z pro t
function behindDoor(fx, fz, Y, z0) {
  const t = (fz - z0) / ZPT, hx = fx - t, hy = Y - t;
  const lx = frac(hx / 3) - 0.5, ly = frac(hy / 3) - 0.5, lit = lx * lx + ly * ly < 0.05;   // Lichtflecken unter den Deckenlampen
  const c = hash(Math.floor(hx * 14), Math.floor(hy * 14)) < 0.15 ? '#d8c262' : '#e6d070';
  return shade(c, Math.round((1.2 + Math.min(t, 8) * 0.05 + (lit ? 0.15 : 0)) * 20) / 20);   // je weiter weg, desto greller
}
// Umgekehrt aus den Backrooms: Blick in die Portalhalle des Instituts – Betonplatten mit Fugen, hinten die blaugraue Wand mit Warnstreifen
function behindOffice(fx, fz, Y, z0) {
  const t = (fz - z0) / ZPT, hx = fx - t, hy = Y - t;
  if (t > 4.5) {                                             // Rueckwand der Halle
    const wz = (t - 4.5) * ZPT;
    if (wz < 3) return Math.floor(hx * 3 + wz / 2) % 2 ? '#d6b52c' : '#2a2826';
    if (wz > 14 && wz < 18) return '#5a6e82';
    return hash(Math.floor(hx * 10), Math.floor(wz)) < 0.12 ? '#a6aab0' : '#b2b6bc';
  }
  const joint = frac(hx / 1.5) < 0.04 || frac(hy / 1.5) < 0.04;
  const c = joint ? '#6e7076' : hash(Math.floor(hx * 12), Math.floor(hy * 12)) < 0.15 ? '#8a8c90' : '#94969a';
  return shade(c, Math.round((0.95 - t * 0.06) * 20) / 20);   // Halle ist eher duester, hinten dunkler
}

// Stahl-Schiebetuer des Portals, auf beiden Seiten gleich: a = Oeffnung 0..1, Oeffnung I0..I1 auf der Vorderseite y = Y1,
// z von Z0 bis ZT; behind(fx, fz) = Blick durch die Oeffnung, glow = Farbe des Lichtspalts, solange sie zu ist
function portalDoor(ctx, t, a, I0, I1, Y1, Z0, ZT, behind, glow) {
  const Lp = (I1 - I0) / 2, hazard = (q, z) => (Math.floor(q * 4 + z / 2) % 2 ? '#d6b52c' : '#2a2826');
  const quad = (lo, hi) => [toScreen(lo, Y1, Z0), toScreen(hi, Y1, Z0), toScreen(hi, Y1, ZT), toScreen(lo, Y1, ZT)];
  if (a > 0) fillConvex(ctx, quad(I0, I1), (sx, sy) => { const f = onFaceY(sx + 0.5, sy + 0.5, Y1); return behind(f.x, f.z); });
  // zwei Stahlplatten gleiten zur Seite in die Zarge (nur der Teil in der Oeffnung ist sichtbar)
  for (const [p0, lo, hi, edge] of [[I0 - a * Lp, I0, I0 + Lp * (1 - a), 1], [I0 + Lp * (1 + a), I0 + Lp * (1 + a), I1, 0]]) {
    if (hi - lo < 0.02) continue;
    fillConvex(ctx, quad(lo, hi), (sx, sy) => {
      const f = onFaceY(sx + 0.5, sy + 0.5, Y1), u = (f.x - p0) / Lp, z = Math.floor(f.z) - Z0;
      if (Math.abs(u - edge) < 0.12) return hazard(u * 2, z);                       // Warnkante an der Stossfuge
      if (u < 0.03 || u > 0.97 || z < 1) return '#3e4448';                          // Plattenrand
      const r = z % 10, k = frac(u * 3);
      if (r === 0) return '#4e5559';                                                // Plattenfuge
      if (r === 1) return '#b8c0c4';
      if ((r === 2 || r === 8) && (k < 0.12 || k > 0.88)) return '#2e3236';          // Nieten
      if (k > 0.47 && k < 0.53) return '#6c7478';                                   // Rippe
      if (k > 0.53 && k < 0.57) return '#a6aeb2';
      return hash(Math.floor(f.x * 24), z) < 0.12 ? '#848c90' : '#939b9f';
    });
    if (a < 1) fillConvex(ctx, quad(lo, hi), `rgba(6,8,16,${(0.62 * (1 - a)).toFixed(2)})`);   // im Schatten
  }
  if (a === 0) {                                              // zu: Licht von drueben in der Fuge
    ctx.fillStyle = `rgba(${glow},${(0.4 + 0.2 * Math.sin(t * 2)).toFixed(2)})`;
    for (let z = Z0; z < ZT + 4; z++) { const p = toScreen((I0 + I1) / 2, Y1, z); ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1); }
  }
}
const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? OUTSIDE : MAP[y][x]);
// Betten: je 2 nebeneinanderliegende y (entlang x) sind ein Bett; x0 = linke Kachel, len = 1 oder 2
function bedOf(x, y) {
  let i = 0;
  while (at(x - i - 1, y) === 'y') i++;
  return i % 2 ? { x0: x - 1, len: 2 } : { x0: x, len: at(x + 1, y) === 'y' ? 2 : 1 };
}
const SOLID = '#WBNEVFUGXKA}|:';                 // volle Wandzellen (} = Bild, | = Spiegel, : = Ventilator)
const isSolid = (x, y) => SOLID.includes(at(x, y));
const isWall = (x, y) => isSolid(x, y) || at(x, y) === '+' || at(x, y) === 'D';   // + und D sind Durchgaenge
const VOID = ' ';                                // Leerraum ausserhalb gebauter Raeume: kein Boden, nicht begehbar
// vordere Aussenwand: dahinter (Richtung Kamera) kommt nichts mehr – wird immer niedrig gezeichnet
let TALL = false;   // Backrooms: auch die vordere Aussenwand voll hoch
const isRim = (x, y) => !TALL && (x === W - 1 || y === H - 1 || at(x + 1, y) === VOID || at(x, y + 1) === VOID);

export const WALL_H = 56, CUT_H = 6;
const SIGHT_H = 34;   // ab dieser Hoehe verdeckt ein Moebel die Sicht der Wesen (etwa Brusthoehe)
const DOOR_H = 46;

const HALL = { floor: 'tile', wall: 'wainscot' };                                     // ausserhalb aller Bereiche = Flur
const zoneAt = (x, y) => ZONES.find(z => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1) ?? HALL;
const biomeAt = (x, y) => { const z = zoneAt(x, y); return z.base ?? z.wall; };   // Wandart des Bioms, auch im Nest/Bewuchs (dort ist zone.wall 'bnest'/'bmoss')

// ---------- Licht ----------
function makeLights() {
  const lights = [];
  for (let y = 1; y < H; y += 3) for (let x = 2; x < W; x += 3) {
    // steady (Backrooms): lueckenloses Lampenraster, auch ueber Waenden, ohne tote/flackernde Roehren – sonst dunkle Flecken wie Naesse
    const steady = zoneAt(x, y).steady;
    if ((isSolid(x, y) && !steady) || at(x, y) === VOID || zoneAt(x, y).type === 'portal') continue;   // Portalhalle ohne Deckenlicht
    const r = hash(x, y), z = zoneAt(x, y), dead = steady ? 0 : z.dead ?? 0.07, flick = steady ? 0 : z.flick ?? 0.09;   // je Bereich einstellbar
    if (r < dead) continue;                                  // tote Roehre
    lights.push({ x: x + 0.5, y: y + 0.5, flicker: r < dead + flick });
  }
  return [...lights, ...EXTRA_LIGHTS].filter(l => !OFF.has(`${l.x},${l.y}`));   // zusaetzliche Lampen aus der Level-Definition (z. B. im schmalen Gang); OFF = ausgebaute (main.js lampOut)
}
let EXTRA_LIGHTS = [], OFF = new Set();
const pool = (l, x, y) => lampPool(x - l.x, y - l.y, l.r ?? 2.4) * (l.k ?? 1);   // l.k: schwaecher (Fensterlicht der Glasfront)   // l.r: Lampe aus dem Editor (brmap.js LAMP), reicht weiter
// shortcut: Licht scheint auch durch Waende – faellt bei dem Raster kaum auf
// ambient/glow je Bereich: Backrooms dunkler im Grund, heller unter den Lampen
const lightSum = (x, y) => {
  const z = zoneAt(Math.floor(x), Math.floor(y)), glow = z.glow ?? 0.3;
  let sum = 0;   // nur Lampen der Nachbarkacheln: pool reicht hoechstens LAMP.r weit
  for (let ty = Math.floor(y) - LR; ty <= y + LR; ty++) for (let tx = Math.floor(x) - LR; tx <= x + LR; tx++)
    for (const l of LBUCKET.get(ty * 4096 + tx) ?? []) sum += glow * pool(l, x, y);
  return Math.min(z.max ?? 1.08 + glow - 0.3, (z.ambF ? z.ambF(x, y, z.ambient ?? 0.7) : z.ambient ?? 0.7) + sum);   // ambF: Grundlicht je Stelle (Glasfront der Bueros)
};
const LR = Math.ceil(LAMP.r);
let LBUCKET;   // Kachel (y * 4096 + x) -> Lampen darin
function bucketLights() {
  LBUCKET = new Map();
  for (const l of LIGHTS) { const k = Math.floor(l.y) * 4096 + Math.floor(l.x); LBUCKET.set(k, [...(LBUCKET.get(k) ?? []), l]); }
}
// Licht auf 1/8-Kachel-Raster vorberechnet (sonst Summe ueber alle Lampen pro Bodenpixel, beim Bauen zu langsam)
const LG = 8;
let LGRID;
const lightAt = (x, y) => {
  const i = Math.max(0, Math.min(H * LG, Math.round(y * LG))) * (W * LG + 1) + Math.max(0, Math.min(W * LG, Math.round(x * LG)));
  if (isNaN(LGRID[i])) LGRID[i] = lightSum(Math.round(x * LG) / LG, Math.round(y * LG) / LG);
  return LGRID[i];
};
// Farbige Lampen (l.tint = [r, g, b] als Faktoren, z. B. Wartungs-Zone): je Stelle gemischt, so stark wie die Lampe dort leuchtet; null = neutral
const TINTS = new WeakMap();   // je Licht-Raster (Level) ein Cache; null = Level ohne farbige Lampen
const tintAt = (x, y) => {
  let m = TINTS.get(LGRID);
  if (m === undefined) TINTS.set(LGRID, m = LIGHTS.some(l => l.tint) || ZONES.some(z => z.tint) ? new Map() : null);
  if (!m) return null;
  const gx = Math.round(x * 4) / 4, gy = Math.round(y * 4) / 4, k = gy * 65536 + gx;
  const hit = m.get(k);
  if (hit !== undefined) return hit;
  const zt = zoneAt(Math.floor(gx), Math.floor(gy)).tint, t = zt ? [...zt] : [1, 1, 1];   // zone.tint = Grundfarbe des ganzen Bereichs (Weihnachts-Zone: rot)
  let any = !!zt;
  for (let ty = Math.floor(gy) - LR; ty <= gy + LR; ty++) for (let tx = Math.floor(gx) - LR; tx <= gx + LR; tx++)
    for (const l of LBUCKET.get(ty * 4096 + tx) ?? []) if (l.tint) {
      const w = pool(l, gx, gy);
      if (w > 0.01) { any = true; for (let c = 0; c < 3; c++) t[c] += w * (l.tint[c] - 1); }
    }
  const v = any ? t.map(c => Math.round(Math.max(0.3, Math.min(1.7, c)) * 20) / 20) : null;
  if (v) v.key = v.join();   // fuer den Farb-Cache, nicht bei jedem Pixel neu bauen
  m.set(k, v);
  return v;
};
const TSHADE = new Map();
function shadeT(hex, f, t) {   // wie shade, aber je Farbkanal mit Lampenfarbe t
  if (!t) return shade(hex, f);
  const k = hex + f + t.key;
  let v = TSHADE.get(k);
  if (!v) {
    const n = parseInt(hex.slice(1), 16), c = (x, m) => Math.min(255, Math.round(x * f * m));
    v = '#' + ((c(n >> 16, t[0]) << 16) | (c((n >> 8) & 255, t[1]) << 8) | c(n & 255, t[2])).toString(16).padStart(6, '0');
    TSHADE.set(k, v);
  }
  return v;
}

function smooth(x, y) {                                      // weiches Wertrauschen fuer Flecken
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}
const frac = v => v - Math.floor(v);
// Bewuchs um die Leiche (Zone mit gx/gy, Mitte ihrer Kachel): ~1 an ihr, nach aussen und an der Wand nach oben (h) weniger, fleckig
// Wurzel-Adern im Nest: Hoehenlinien des Rauschens = gewundene Linien; dicke reichen weit, feine nur nah am Nest (g = growth)
const vein = (u, v, g) => (g > -0.6 && Math.abs(smooth(u * 1.6, v * 1.6) - 0.5) < 0.03) || (g > 0 && Math.abs(smooth(u * 4 + 9, v * 4 + 3) - 0.5) < 0.025);
const growth = (z, x, y, h = 0) => 1 - (Math.hypot(x - z.gx, y - z.gy) + h / 45) / (z.gr ?? 3) + (smooth(x * 2.4 + h / 8, y * 2.4 + h / 8) - 0.5) * 0.8;

// ---------- Boeden ----------
const FLOORS = {
  tile(x, y, sx, sy) {                                       // Vinylfliesen, halbe Kachel, Schachbrett
    const fx = x * 2, fy = y * 2;
    if (frac(fx) < 0.05 || frac(fy) < 0.05) return '#a9a493';
    const odd = (Math.floor(fx) + Math.floor(fy)) % 2;
    return hash(sx, sy) < 0.12 ? '#c4bea9' : odd ? '#d3cdb8' : '#dcd7c4';
  },
  diag(x, y, sx, sy) {                                       // grosse diagonale Fliesen
    const a = (x + y) * 0.75, b = (x - y) * 0.75;
    if (frac(a) < 0.035 || frac(b) < 0.035) return '#a7a8a6';
    return hash(sx, sy) < 0.08 ? '#d9d9d3' : '#e6e6e0';
  },
  lino: (x, y, sx, sy) => (hash(sx, sy) < 0.1 ? '#a9a596' : hash(sx + 3, sy) < 0.08 ? '#d6d2c4' : '#c6c2b3'),
  carpet: (x, y, sx, sy) => (hash(sx, sy) < 0.3 ? '#62666c' : '#6e7278'),
  // Backrooms: gleichmaessiger, olivbrauner Teppich, nur feines Korn
  bcarpet: (x, y, sx, sy) => (hash(sx, sy) < 0.3 ? '#857a4b' : '#8b8050'),
  bkelowna: (x, y, sx, sy) => (hash(sx, sy) < 0.3 ? shade(KEL_COLOR.floor, 0.98) : KEL_COLOR.floor),   // Kelowna: Farbe aus KEL_COLOR
  bhaus: (x, y, sx, sy) => (hash(sx, sy) < 0.3 ? '#ad9c74' : '#b4a37a'),   // Haushalt: hellbrauner Teppich
  bcomm(x, y, sx, sy) {                                      // Commercial Office (Nutzer-Foto): dunkler gesprenkelter Teppich (Marine, Blaugrau, etwas Braun),
    const tx = Math.floor(x * 2), ty = Math.floor(y * 2), turn = hash(tx, ty * 3) < 0.35, a = turn ? frac(x * 2) : frac(y * 2);   // helle Linien laengs, Fliesen teils gedreht
    for (let i = 0; i < 3; i++) if (Math.abs(a - 0.12 - hash(tx * 7 + i, ty * 5 + turn) * 0.76) < 0.025) return hash(sx, sy) < 0.35 ? '#5c6478' : '#7e879c';
    const k = hash(sx, sy);
    return k < 0.22 ? '#22263a' : k < 0.5 ? '#343a4c' : k < 0.6 ? '#485066' : k < 0.66 ? '#4a4038' : '#2c3040';
  },
  bschule: (x, y, sx, sy) => (hash(sx, sy) < 0.25 ? '#9a9578' : '#a39e80'),   // Klassenzimmer (Nutzer-Fotos): olivbeiger Teppich
  bspiel: (x, y, sx, sy) => (hash(sx, sy) < 0.22 ? '#567c48' : '#5e8550'),   // Spielzimmer: gruener Teppich
  bmusik(x, y, sx, sy) {                                     // Musik-Zone: honigfarbene Eichendielen laengs x, versetzte Stoesse
    const row = Math.floor(y * 4), u = frac(x / 2.5 + hash(row, 7) * 3);
    if (frac(y * 4) < 0.07 || u < 0.02) return '#8a6236';
    return hash(row, Math.floor(x / 2.5 + hash(row, 7) * 3)) < 0.5 ? '#c99358' : hash(sx, sy) < 0.15 ? '#b98650' : '#c08c54';
  },
  bkabel(x, y, sx, sy) {                                     // Musik-Zone, Boxenraum: Eiche mit schwarzen Kabeln in Schlaufen ueber den Boden
    const ry = Math.round(y / 3.5), rx = Math.round(x / 4.5);   // je Band eine geschwungene Leitung laengs x und eine laengs y
    const c = Math.min(Math.abs(y - ry * 3.5 - 1.1 * Math.sin(x * 0.55 + ry * 1.7)), Math.abs(x - rx * 4.5 - 1.4 * Math.sin(y * 0.6 + rx * 2.3)));
    return c < 0.035 ? '#1a1a1c' : FLOORS.bmusik(x, y, sx, sy);
  },
  bwartung(x, y, sx, sy) {                                   // Wartungs-Zone (Nutzer-Bilder, GMod-Karte): grauer Beton, dunkle Schmutzflecken, Papier, Pappe, Kabel
    const ry = Math.round(y / 5), cab = Math.abs(y - ry * 5 - 1.3 * Math.sin(x * 0.7 + ry * 2.1));
    if (cab < 0.03 && hash(Math.floor(x / 4), ry) < 0.3) return '#1c1c1e';                    // Kabel in Schlaufen, nur stueckweise
    const px = Math.floor(x * 5), py = Math.floor(y * 5), p = hash(px, py);
    if (p < 0.012) return hash(px + 1, py) < 0.5 ? '#d6d2c6' : '#b4bcc4';                       // Papierschnipsel
    if (hash(Math.floor(x * 1.4), Math.floor(y * 1.4)) < 0.012) return '#a49470';              // flache Pappe
    const blot = Math.sin(x * 1.9 + Math.sin(y * 1.3) * 2) * Math.sin(y * 2.3 - Math.sin(x * 0.9) * 2) + (hash(sx, sy) - 0.5) * 0.25;
    if (blot > 0.45) return hash(sx, sy) < 0.5 ? '#3c3c3e' : '#444446';                        // dunkle Schmutzflecken, unregelmaessig
    if (blot > 0.3) return '#525254';
    return hash(sx, sy) < 0.2 ? '#5c5c5e' : '#646466';
  },
  bwarnung(x, y, sx, sy) {                                   // Wartungs-Zone: gelbe Warnstreifen auf dem Beton (Halle)
    return frac((x + y) * 0.6) < 0.35 ? (hash(sx, sy) < 0.15 ? '#a88c28' : '#c4a430') : FLOORS.bwartung(x, y, sx, sy);
  },
  blichter(x, y, sx, sy, z) {                                // Weihnachts-Zone (Nutzer-Fotos): beiger Teppich, darauf geschwungene Lichterketten (z.bulbs: Punkte je Kachel, c = Farbe, -1 = Kabel)
    for (const [px, py, c] of z.bulbs?.get(Math.floor(y) * 4096 + Math.floor(x)) ?? []) {
      const d = Math.hypot(x - px, y - py);
      if (c >= 0 && d < 0.075) return ['#ff6a50', '#70ff70', '#7090ff', '#ffe070'][c];
      if (d < 0.03) return '#24261e';
    }
    return hash(sx, sy) < 0.3 ? '#a89a7c' : '#b0a283';
  },
  brasen: (x, y, sx, sy) => (hash(sx, sy) < 0.3 ? '#3a5a2c' : hash(sx + 7, sy) < 0.5 ? '#42632f' : '#466a32'),   // Rotes Draussen: Rasen (im roten Licht fast braun)
  bstrasse(x, y, sx, sy, z) {                               // Rotes Draussen: Asphalt, gestrichelte Mittellinie, ab und zu ein Gullydeckel
    const gx = Math.floor(x), gy = Math.floor(y), d = Math.hypot(x - gx - 0.5, y - gy - 0.5);
    if (hash(gx * 5, gy * 3) < 0.03 && d < 0.32) return d > 0.27 || (d < 0.22 && frac((x + y) * 6) < 0.3) ? '#1e1e20' : '#4a4a4c';
    const c = z.horiz ? y : x;
    if (Math.abs(Math.abs(c - z.mid) - 0.09) < 0.04) return '#d8b840';                  // gelbe Doppellinie
    if (Math.abs(c - z.lo - 0.25) < 0.03 || Math.abs(z.hi - 0.25 - c) < 0.03) return '#d8d8d0';   // weisse Randlinien
    return hash(sx, sy) < 0.2 ? '#343436' : '#3c3c3e';
  },
  bgehweg: (x, y, sx, sy) => (frac(x) < 0.03 || frac(y) < 0.03 ? '#6e6a64' : hash(sx, sy) < 0.15 ? '#8e8a84' : '#96928c'),   // Rotes Draussen: Gehwegplatten
  bweg(x, y, sx, sy) {                                    // Spielzimmer: weisse Fliesen mit grauen Fugen (Wege, Inseln um Saeulen)
    if (frac(x) < 0.04 || frac(y) < 0.04) return '#aeaca4';
    return hash(sx, sy) < 0.12 ? '#dddbd3' : '#e6e4dc';
  },
  bfliesen(x, y, sx, sy) {                                   // Fliesenbad: kleine weisse Bodenfliesen mit grauen Fugen
    if (frac(x * 3) < 0.06 || frac(y * 3) < 0.06) return '#b2aa8e';   // cremefarbene Kacheln, dunkle Fugen
    return hash(sx, sy) < 0.15 ? '#d4ccb0' : '#ddd6ba';
  },
  bbuero(x, y, sx, sy) {                                     // Konferenz-Bueros: graue Teppichfliesen, halbe Kachel
    if (frac(x * 2) < 0.02 || frac(y * 2) < 0.02) return '#7c8288';   // kaum sichtbare Fliesenfugen
    return hash(sx, sy) < 0.25 ? '#878d93' : '#8e9499';
  },
  bwaesche(x, y, sx, sy) {                                  // Waescheberge (Film): Common-Teppich mit Schimmelflecken (Growth), dunkler Kern, brauner Rand
    const g = smooth(x * 0.45 + 3, y * 0.45) * 0.7 + smooth(x * 1.6, y * 1.6 + 7) * 0.3;
    if (g > 0.72) return hash(sx, sy) < 0.3 ? '#3a2814' : '#2c1e0e';
    if (g > 0.66) return hash(sx, sy) < 0.35 ? '#5a4420' : '#6c5428';
    if (g > 0.62) return hash(sx, sy) < 0.5 ? '#7a6c3e' : '#857a4b';
    return FLOORS.bcarpet(x, y, sx, sy);
  },
  bgedreht(x, y, sx, sy, z) {                                // Waescheberge, gedrehter Raum (Nutzer-Fotos): Boden ist eine Kachelwand, mit Leuchtfeldern (z.panels)
    if (z.panels?.has(Math.floor(x) + ',' + Math.floor(y)) && Math.abs(frac(x) - 0.5) < 0.32 && Math.abs(frac(y) - 0.5) < 0.32) return Math.abs(frac(x) - 0.5) > 0.29 || Math.abs(frac(y) - 0.5) > 0.29 ? '#6a6450' : '#fff4c8';
    if (frac(x * 2) < 0.04 || frac(y * 2) < 0.04) return '#8a8470';
    return hash(sx, sy) < 0.04 ? '#9a9480' : hash(sx, sy) < 0.2 ? '#b0aa92' : '#b8b29a';
  },
  bwald(x, y, sx, sy) {                                     // Huetten-Wald (Nutzer-Fotos): helle, abgenutzte Holzdielen laengs x, Flecken und Kratzer
    const row = Math.floor(y * 3), u = x / 3 + hash(row, 11) * 2;
    if (frac(y * 3) < 0.06 || frac(u) < 0.015) return '#6e6252';
    if (hash(Math.floor(x * 6), Math.floor(y * 6)) < 0.015) return '#d8d0c0';   // helle Kratzer
    return hash(row, Math.floor(u)) < 0.5 ? (hash(sx, sy) < 0.15 ? '#9a8e7a' : '#a39782') : (hash(sx, sy) < 0.15 ? '#a89c86' : '#b0a48e');
  },
  bgemaelde(x, y, sx, sy) {                                  // Painting Gallery (Nutzer-Bilder): staubig-rosa Teppich, feines blasses Rankenmuster, fleckig abgetreten
    const k = hash(sx, sy), wear = hash(Math.floor(x * 0.7 + y * 0.35), Math.floor(y * 0.7 - x * 0.35)) < 0.4;   // schraege Flecken statt Kachelraster
    const u = frac(x * 2 + Math.floor(y * 2) * 0.5) - 0.5, v = frac(y * 2) - 0.5, curl = Math.abs(u - Math.sin(v * 6.3) * 0.18);   // geschwungene Ranke je halbes Feld
    if (curl < 0.07 && Math.abs(v) < 0.4) return wear ? (k < 0.5 ? '#c08a7c' : '#bb8576') : (k < 0.5 ? '#b37365' : '#ad6e60');
    if (k < 0.05) return '#d3a090';
    if (k > 0.96) return '#9e6254';
    return wear ? (k < 0.5 ? '#ca9586' : '#c58f80') : (k < 0.5 ? '#bf8373' : '#ba7e6e');
  },
  bgalerie(x, y, sx, sy) {                                   // Leere Galerie: dunkle Holzdielen, quer versetzt
    const row = Math.floor(y * 3), u = x / 2 + row * 0.37;
    if (frac(y * 3) < 0.07 || frac(u) < 0.02) return '#3e2818';
    return hash(row, Math.floor(u)) < 0.5 ? '#5a3c28' : '#634330';
  },
  bmoss(x, y, sx, sy, z) {                                   // Teppich um die ueberwachsene Leiche: dunkle, organische Flecken
    const g = growth(z, x, y);
    if (g > 0.62) return hash(sx, sy) < 0.25 ? '#4b3119' : '#301f0e';
    if (g > 0.45) return hash(sx, sy) < 0.3 ? '#3c2814' : '#5b4120';
    const base = FLOORS[z.baseFloor ?? 'bcarpet'](x, y, sx, sy, z);   // Biom-Boden darunter
    if (g > 0.32) return shade(base, hash(sx, sy) < 0.4 ? 0.5 : 0.72);   // Rand: Biom-Boden abgedunkelt (frueher fest olivgelb)
    return base;
  },
  bhex(x, y, sx, sy) {                                       // Red-City-Tunnel (Nutzer-Bilder): dunkle Sechseckfliesen; Kante = zwei naechste Mittelpunkte fast gleich weit
    const a = 0.62, b = a * 1.732; let m1 = 9, m2 = 9;
    for (const o of [0, 0.5]) for (let i = Math.floor(x / a - o); i <= Math.floor(x / a - o) + 1; i++) for (let j = Math.floor(y / b - o); j <= Math.floor(y / b - o) + 1; j++) {
      const d = Math.hypot(x - (i + o) * a, y - (j + o) * b); if (d < m1) { m2 = m1; m1 = d; } else if (d < m2) m2 = d;
    }
    return m2 - m1 < 0.04 ? '#221c1a' : hash(sx, sy) < 0.2 ? '#4a403c' : '#433a36';
  },
  bnest(x, y, sx, sy, z) {                                   // Nest des Bacteria (Nutzer-Bilder): Boden voller schwarzer Wurzeln auf Dreck
    if (vein(x, y, growth(z, x, y))) return hash(sx, sy) < 0.3 ? '#19150d' : '#0b0906';
    return FLOORS.bmoss(x, y, sx, sy, z);
  },
  concrete: (x, y, sx, sy) => (smooth(x * 1.3, y * 1.3) > 0.7 ? '#8c8980' : hash(sx, sy) < 0.15 ? '#929088' : '#9c9a92'),
  hangar(x, y, sx, sy, z) {                                  // Portalhalle: grosse hellgraue Vinylplatten, markierter Weg zum Portal
    const lx = x - z.x0, ly = y - z.y0, lane = lx >= 5 && lx < 8 && ly >= 3;
    if (lane && (lx < 5.12 || lx > 7.88)) return Math.floor((y + (lx < 6 ? 0 : 0.5)) * 3) % 2 ? '#d6b52c' : '#2a2826';   // Warnband
    if (frac(x) < 0.03 || frac(y) < 0.03) return '#9a9e9c';
    if (lane) return hash(sx, sy) < 0.1 ? '#d2d6d0' : '#dadfd8';
    return hash(sx, sy) < 0.12 ? '#b4b9b6' : (Math.floor(x) + Math.floor(y)) % 2 ? '#bfc4c0' : '#c6cac6';
  },
};

let fTile;   // pro Kachel gemerkt (Pixel einer Spalte liegen meist in derselben Kachel): Zone, leer, Wand links/rechts/hinten/vorn
function floor(sx, sy) {
  const w = toWorld(sx + 0.5, sy + 0.5), cx = Math.floor(w.x), cy = Math.floor(w.y);
  if (fTile?.x !== cx || fTile.y !== cy || fTile.map !== MAP) fTile = { x: cx, y: cy, map: MAP, zone: zoneAt(cx, cy), empty: at(cx, cy) === VOID, exit: at(cx, cy) === 'A',
    s: [isSolid(cx - 1, cy), isSolid(cx + 1, cy), isSolid(cx, cy - 1), isSolid(cx, cy + 1)] };
  if (fTile.empty) return null;
  if (fTile.exit) return '#000000';   // unter dem Ausgang: schwarz wie die Saeule
  // auch unter Waenden zeichnen: der Sichtkreis kann sie wegschneiden
  const fx = w.x - cx, fy = w.y - cy, s = fTile.s;
  const edge = Math.min(s[0] ? fx : 1, s[1] ? 1 - fx : 1, s[2] ? fy : 1, s[3] ? 1 - fy : 1);
  const ao = 0.74 + 0.26 * Math.min(1, edge / 0.4);
  const f = Math.round(lightAt(w.x, w.y) * ao * 25) / 25;   // in Stufen = Pixel-Banding
  const zone = fTile.zone;
  return shadeT(FLOORS[zone.floor](w.x, w.y, sx, sy, zone), f, zone.lamps && tintAt(w.x, w.y));
}

// ---------- Waende ----------
// a = absolute Position entlang der Wand (fuer Muster), z = Hoehe
// Rotes Draussen: Haeuser-Varianten nach dem Whiteboard (Room 14D-22B) - flacher Bungalow, Giebel zur Strasse, zweistoeckig, Bungalow mit Veranda
const STAR = '#f0eef4', SKY = '#0a0809';   // Sterne und Himmel der Hallenwand (Rotes Draussen), wallFaces faerbt sie nicht
const HOUSE_COLORS = ['#d8cc9a', '#dcd4c4', '#e4d08a', '#c4ccc8', '#c8d0b0', '#e6e2da'];
const HOUSE = (kind, r) => ({
  hue: Math.floor(r() * HOUSE_COLORS.length), win: r() < 0.5 ? 1 : 2, shutter: r() < 0.35,
  ...[{ eave: 30 + Math.floor(r() * 4), peak: 10 + Math.floor(r() * 4) },                          // Bungalow
      { eave: 32 + Math.floor(r() * 4), peak: 16 + Math.floor(r() * 6), front: true },             // Giebel zur Strasse
      { eave: 50, peak: 8 + Math.floor(r() * 4), upper: true },                                    // zweistoeckig
      { eave: 32, peak: 12, porch: true, win: 1 }][kind],                                          // Veranda
});
const WALLS = {
  bnest(a, z, sx, sy, zone, q) {                             // Nest: schwarze Wurzeln kriechen ueber die Wand bis unter die Decke
    if (vein(a * 1.4, z / 10, growth(zone, q.x, q.y, z * 0.3))) return hash(sx, sy) < 0.3 ? '#19150d' : '#0b0906';
    return WALLS.bmoss(a, z, sx, sy, zone, q);
  },
  wainscot: (a, z, sx) => (z < 22 ? (z === 21 ? '#a8933f' : hash(sx, z) < 0.12 ? '#c1aa50' : '#c9b35a')
    : hash(sx, z) < 0.1 ? '#d4d4cc' : '#dcdcd4'),                                        // unten gelb, oben weiss
  panel: (a, z, sx, sy, zone) => (frac(a * 2) < 0.04 ? shade(zone.color, 0.86) : hash(sx, sy) < 0.1 ? shade(zone.color, 0.96) : zone.color),
  lab(a, z, sx, sy, zone) {                                  // Portalhalle: gestrichener Betonstein, blaugraues Band, Fenster der Beobachtungskabine
    const w = ((a % 13) + 13) % 13;
    if (z >= 30 && z <= 44 && w >= 4 && w < 9) {
      if (z === 30 || z === 44 || frac(w) < 0.06) return '#3a3e44';
      return z === 43 ? '#bfe0ff' : hash(sx, sy) < 0.08 ? '#6a9ac8' : '#5486b8';
    }
    if (z >= 18 && z <= 21) return z === 18 ? '#46586a' : '#5a6e82';                         // Farbband auf Griffhoehe
    if (z >= 4 && z <= 6) return Math.floor(a * 3 + z) % 2 ? '#d6b52c' : '#2a2826';            // Warnstreifen am Boden
    const row = Math.floor(z / 7);
    if (z % 7 === 0 || frac(a * 2 + (row % 2) * 0.5) < 0.04) return shade(zone.color, 0.88);
    return hash(sx, sy) < 0.15 ? shade(zone.color, 0.95) : zone.color;
  },
  // Backrooms: gelbe Tapete, kaum Muster, nur feine Bahnen-Naehte und leichte Flecken
  bwall: (a, z, sx, sy) => (frac(a * 1.5) < 0.03 ? '#c2ab3e' : hash(sx, sy) < 0.1 ? '#cab344' : frac(a * 6) < 0.5 ? '#d2bb48' : '#cfb746'),   // Naehte + feine Streifen
  bcomm: (a, z, sx, sy) => (hash(sx, sy) < 0.06 ? '#dcd8cc' : '#e4e0d4'),   // Commercial Office: glatt cremeweiss
  bkopie: (a, z, sx, sy) => (hash(sx, sy) < 0.08 ? '#c9b552' : '#d0bc58'),   // Kopie-Zone: schlichte gelbe Tapete ohne Muster
  bhaus: (a, z, sx, sy) => (hash(sx, sy) < 0.08 ? '#d3cc98' : '#d9d29e'),   // Haushalt: glatte gelblich-beige Wand, kaum Struktur
  bschule: (a, z, sx, sy) => (z === 18 ? '#f2eee0' : hash(sx, sy) < 0.06 ? '#d8d2ba' : '#e0dac3'),   // Klassenzimmer (Nutzer-Fotos): cremeweiss, helle Leiste auf Stuhlhoehe
  bziegel: (a, z, sx, sy) => (z % 4 === 0 || frac(a * 2.5 + (Math.floor(z / 4) % 2) * 0.5) < 0.07 ? '#b9ad99' : hash(sx, sy) < 0.2 ? '#8e4f3c' : '#9c5a45'),   // Klassenzimmer: einzelne rote Ziegelwand
  bspiel: (a, z, sx, sy) => (hash(sx, sy) < 0.07 ? '#e0d6b8' : '#e8dec1'),   // Spielzimmer: glatte cremefarbene Wand
  bspielgrau: (a, z, sx, sy) => (hash(sx, sy) < 0.07 ? '#c2c4c6' : '#cbcdcf'),   // Spielzimmer-Nebenraeume: hellgrau
  bmusik: (a, z, sx, sy) => (z === 30 ? '#4e5256' : hash(sx, sy) < 0.06 ? '#cdd2d6' : '#d5dade'),   // Musik-Zone: hellgrau-blau, duenne dunkle Linie auf halber Hoehe
  bweihnacht: (a, z, sx, sy) => (hash(sx, sy) < 0.07 ? '#cfc4a6' : '#d6cbad'),   // Weihnachts-Zone (Nutzer-Fotos): glatt beige, im Dunkeln rot
  bkranz(a, z, sx, sy) {                                     // Weihnachts-Zone: Tannenkranz mit Lichterkette, mitten auf der Wandzelle
    const dx = (frac(a) - 0.5) * 16, dz = z - 34, d = Math.hypot(dx, dz), k = Math.round(Math.atan2(dz, dx) / (Math.PI / 6));
    if (Math.abs(d - 5) < 0.9 && Math.abs(Math.atan2(dz, dx) - k * Math.PI / 6) < 0.18) return ['#ffe070', '#ff6a50'][k & 1];   // Birnchen
    if (Math.abs(d - 5) < 1.8) return hash(sx, sy) < 0.4 ? '#2a4a26' : '#35582e';
    if (dz < -4 && dz > -9 && Math.abs(dx) < 1.2) return '#b02a24';   // Schleife unten
    return WALLS.bweihnacht(a, z, sx, sy);
  },
  bminihaus(a, z, sx, sy) {                                  // Weihnachts-Zone: Mini-Haus, Holzbretter, helle Fenster, Lichterkette an der Dachkante
    const u = frac(a);
    if (z > WALL_H - 5) return frac(a * 3) < 0.25 ? ['#ff6a50', '#70ff70', '#ffe070', '#7090ff'][Math.floor(a * 3) & 3] : '#2a1a14';
    if (u > 0.3 && u < 0.7 && z > 22 && z < 36) return Math.abs(u - 0.5) < 0.02 || z === 29 ? '#6a4024' : '#ffd890';   // Sprossenfenster, innen Licht
    return z % 5 === 0 ? '#5a3420' : hash(sx, sy) < 0.15 ? '#7a4a2c' : '#82502f';
  },
  bwald(a, z, sx, sy) {                                      // Huetten-Wald (Nutzer-Fotos): gemalte Waldtapete wie ein Wandteppich – helles Laub, braune Aeste, heller Grund
    const t = Math.abs(frac(a * 0.45 + 0.06 * Math.sin(z * 0.13 + Math.floor(a * 0.45) * 2)) - 0.5);   // geschwungene Staemme
    if (t < 0.035 && hash(Math.floor(a * 0.45), 5) < 0.7 && z < 46) return t < 0.015 ? '#9a6a3a' : '#7a5230';
    const n = smooth(a * 2.2, z / 6), m = smooth(a * 5 + 9, z / 3 + 4);
    if (n > 0.58) return m > 0.6 ? '#d4d070' : m > 0.35 ? '#a8b458' : '#6e8e44';   // Laubbuesche: gelbgruen bis gruen
    if (n > 0.48) return m > 0.5 ? '#4e7a42' : '#3e6438';                         // dunklere Blaetter am Rand
    if (z < 12) return hash(sx, sy) < 0.3 ? '#5a7a46' : '#668a50';                // Unterholz
    return z > 34 ? (hash(sx, sy) < 0.1 ? '#c8d0a4' : '#d0d8ae') : (hash(sx, sy) < 0.1 ? '#b8c08e' : '#c0c896');   // heller Grund (Himmel, Wiese)
  },
  bfassade(a, z, sx, sy, zone) {                             // Huetten-Wald (Nutzer-Foto): lebensgrosses Bild eines Fachwerkhauses, ueber die Akzent-Flaeche (zone) gespannt
    const u = (a - zone.x0) / (zone.x1 - zone.x0 + 1), beam = '#7a6e60', white = '#e8e4d8';
    if (u < 0.015 || u > 0.985 || z < 1) return '#2a2018';                                                     // Rand
    if (z > 42) {                                                                                               // Schieferdach mit zwei Gauben
      for (const g of [0.22, 0.72]) if (Math.abs(u - g) < 0.06 && z > 45 && z < 53) return Math.abs(u - g) > 0.05 || z < 46 || z > 52 ? white : Math.abs(u - g) < 0.005 ? white : '#5a6a78';
      return hash(sx, sy) < 0.2 ? '#2a303a' : '#323844';
    }
    for (const d0 of [0.08, 0.56]) if (u > d0 && u < d0 + 0.22 && z > 9 && z < 34) {                          // weisse Doppeltuer mit Sprossenfenstern
      const v = (u - d0) / 0.22;
      if (v < 0.04 || v > 0.96 || Math.abs(v - 0.5) < 0.02 || z < 11 || z > 32) return white;
      return z > 18 && (frac(v * 4) < 0.08 || (z - 18) % 5 === 0) ? white : z > 18 ? '#5a7080' : '#f0eee8';
    }
    if (z < 9) return z % 3 === 0 || frac(a * 3 + (Math.floor(z / 3) % 2) * 0.5) < 0.06 ? '#b8ad9c' : hash(sx, sy) < 0.3 ? '#8a3e2c' : '#9a4a34';   // Ziegelsockel
    if (z < 10.5 || (z > 34 && z < 36.5) || frac(u * 14) < 0.12) return beam;                                 // Balken waagerecht und senkrecht
    const p = Math.floor(u * 14), f = frac(u * 14);
    if (hash(p, 3) < 0.3 && Math.abs(f - (z - 10.5) / 24) < 0.06) return beam;                                 // Streben schraeg
    return hash(sx, sy) < 0.06 ? '#dcd8cc' : white;
  },
  bwaesche(a, z, sx, sy) {                                   // Waescheberge (Nutzer-Fotos): grau-beige quadratische Wandkacheln, ab und zu ein Leuchtfeld oder eine dunkle Nische
    const k = Math.floor(a * 2), u = frac(a * 2), row = Math.floor((z - 4) / 12), v = ((z - 4) % 12) / 12;
    if (row === 1 && hash(k, 7) < 0.1 && u > 0.12 && u < 0.88 && v > 0.1 && v < 0.9) return u < 0.18 || u > 0.82 || v < 0.18 || v > 0.82 ? '#5a5444' : '#fff6d4';
    if (row === 1 && hash(k, 9) < 0.04 && u > 0.1 && u < 0.9) return '#3a3628';
    if (u < 0.04 || v < 0.06) return '#8a8470';
    return hash(sx, sy) < 0.05 ? '#9a9480' : hash(k, row) < 0.5 ? '#b8b29a' : '#b2ac94';
  },
  bgedreht(a, z, sx, sy, zone, q) {                          // Waescheberge, gedrehter Raum: linke Seiten (+y) sind der Teppichboden, rechte Seiten (+x) die dunkle Decke
    if (Number.isInteger(q.y)) return FLOORS.bwaesche(a, z / 16, sx, sy);
    return hash(sx, sy) < 0.1 ? '#26241c' : '#2e2c22';
  },
  brot(a, z, sx, sy) {                                      // Rotes Draussen: Himmel = schwarze Hallenwand, nur weisse Sterne (Nutzer); wallFaces faerbt beides nicht
    return hash(Math.floor(a * 3), Math.floor(z / 3)) < 0.025 && (z % 3) && frac(a * 3) > 0.3 ? STAR : SKY;
  },
  brothaus(a, z, sx, sy, zone, q) {                             // Rotes Draussen: Haus-Attrappe (Variante aus HOUSE), Holzverkleidung, aufgemalte Fenster und Tuer
    const u = frac(a), side = Number.isInteger(q.y), door = side && Math.floor(a) === zone.door;   // side: Traufseite (laeuft entlang x), sonst Giebel
    const tri = (v, lo, hi) => 1 - Math.abs(2 * (v - lo) / (hi - lo) - 1);
    const gable = zone.front ? side : !side, roof = zone.eave + (gable ? zone.peak * (side ? tri(q.x, zone.hx0, zone.hx1) : tri(q.y, zone.hy0, zone.hy1)) : 0);
    if (z > roof + 1) return frac(a * 4) < 0.2 ? '#2a2527' : '#3a3436';                       // Dach, gerippt (Whiteboard-Skizze)
    if (z > roof - 1) return '#ece6da';                                                       // weisse Traufe/Giebelkante
    if (zone.porch && side && z < 30) {                                                         // Veranda: weisse Pfosten, dunkler Schatten dahinter
      if (z > 27 || u < 0.08) return '#e8e2d6';
      if (z < 3) return '#6a5e54';
    }
    if (door && u > 0.2 && u < 0.8 && z < 30) return u < 0.25 || u > 0.75 || z > 28 ? '#e8e0d0' : Math.abs(u - 0.7) < 0.04 && Math.abs(z - 14) < 1 ? '#c8a040' : '#5a3424';
    if (zone.porch && side && z < 30) return '#2e2a2a';
    const winRow = (lo, hi) => z > lo && z < hi;
    const tile = Math.floor(a) + Math.floor(q.y) * 7, ok = !door && tile % zone.win === 0;
    if (ok && (winRow(12, 30) || (zone.upper && winRow(32, 48)))) {
      const lo = z < 31 ? 12 : 32, hi = lo + 18;
      if (zone.shutter && u > 0.14 && u < 0.86 && (u < 0.25 || u > 0.75)) return '#2e3a34';  // dunkle Fensterlaeden
      if (u > 0.25 && u < 0.75) {                                                                 // Fenster mit weissem Rahmen, manche erleuchtet
        if (u < 0.3 || u > 0.7 || z < lo + 2 || z > hi - 2 || Math.abs(u - 0.5) < 0.02) return '#ece6da';
        return hash(tile, lo) < 0.2 ? '#f4e6b8' : '#26242a';
      }
    }
    if (zone.upper && Math.abs(z - 31) < 1) return '#ece6da';                                 // Geschossband
    const base = HOUSE_COLORS[zone.hue];
    return z % 4 === 0 ? shade(base, 0.85) : hash(sx, sy) < 0.1 ? shade(base, 0.95) : base;
  },
  bwartung(a, z, sx, sy) {                                   // Wartungs-Zone (Nutzer-Bilder, GMod-Karte): glatter hellgrauer Beton, senkrechte Schlieren, welliger Dreckrand unten
    const k = hash(sx, sy), band = 6 + 2.5 * Math.sin(a * 2.3) + 1.5 * Math.sin(a * 6.1 + 1);
    if (z < 1.5) return '#cfcdc6';                                                               // weisse Leiste
    if (z < band) return k < 0.3 ? '#55524a' : '#5e5b52';                                      // Dreck vom Boden hoch
    if (z < band + 2) return '#7e7b72';
    const streak = hash(Math.floor(a * 7), Math.floor(z / 14 + hash(Math.floor(a * 7), 9) * 3));
    if (streak < 0.2) return k < 0.4 ? '#9c9a92' : '#a6a49c';                                   // Schlieren von oben
    return k < 0.12 ? '#b4b2ab' : '#bebcb5';
  },
  bspielhaus(a, z, sx, sy) {                                 // Spielhaus (Nutzer-Fotos): cremefarben, weisse Sprossenfenster, alle 3 Felder eins
    const u = frac(a / 3);
    if (z >= 16 && z <= 40 && u > 0.18 && u < 0.82) {
      const fu = (u - 0.18) / 0.64, fz = z - 16;
      return fu < 0.04 || fu > 0.96 || fz < 2 || fz > 22 || frac(fu * 4) < 0.08 || fz % 6 < 1 ? '#f4f2ec' : hash(sx, sy) < 0.2 ? '#343a3e' : '#2c3236';
    }
    return hash(sx, sy) < 0.07 ? '#e4dbbf' : '#ece3c8';
  },
  bgemaelde(a, z, sx, sy) {                                  // Painting Gallery (Nutzer-Bilder): ockerorange Tapete, dicht mit geschwungenen Blaettern (Damast), wenig Kontrast
    const k = hash(sx, sy), leaf = (sc, oz, w) => {   // Blatt-Ranke: schwingt seitlich, ist in der Mitte am breitesten
      const row = Math.floor((z + oz) / sc), v = frac((z + oz) / sc), u = frac(a * 3 + (row % 2) * 0.5 + oz * 0.03) - 0.5;
      return Math.abs(u - Math.sin(v * 6.3) * 0.16) < w * Math.sin(v * Math.PI);
    };
    if (leaf(11, 0, 0.13)) return k < 0.35 ? '#dc9c50' : '#d6944a';   // helle Blaetter
    if (leaf(11, 5.5, 0.1)) return k < 0.35 ? '#b87030' : '#bc7533';  // dunkle Blaetter dazwischen
    return k < 0.12 ? '#cf8a40' : k > 0.94 ? '#b36c2e' : '#c8823c';
  },
  bgalerie: (a, z, sx, sy) => (hash(sx, sy) < 0.06 ? '#e2e2df' : '#ebebe8'),   // Leere Galerie: glatt weiss
  bbuero: (a, z, sx, sy) => (hash(sx, sy) < 0.06 ? '#ddd8c8' : '#e5e0d0'),
  bglas: (...a) => WALLS.bbuero(...a),   // Glasfront der Bueros: alles ausser dem Fenster wie die Buerowand   // Konferenz-Bueros: glatt cremeweiss (Nutzer-Fotos)
  bfliesen: (a, z, sx, sy) => (frac(a * 2 + (Math.floor(z / 5) % 2) * 0.5) < 0.05 || z % 5 === 0 ? '#b6ae92' : hash(sx, sy) < 0.1 ? '#ddd5b8' : '#e4ddc2'),   // lange liegende Kacheln, versetzt   // Fliesenbad: Wandfliesen
  // Classic-Backrooms (Nutzer-Fotos): blasse Creme-Tapete, feine graue Zickzack-Bahnen, duenne Holzleiste knapp ueber dem Boden
  bclassic(a, z, sx, sy) {
    if (z >= 10 && z <= 11) return z === 10 ? '#8a6e42' : '#a8895a';
    const u = frac(a * 2), v = frac(z / 6 + Math.abs(u - 0.5) * 2.6);   // Bahn = halbe Kachel, darin steile, gestapelte ^-Spitzen
    return Math.abs(u - 0.5) < 0.38 && v < 0.16 ? '#d4c35e' : u < 0.04 ? '#dccb66' : hash(sx, sy) < 0.1 ? '#dfce69' : '#e3d36c';   // dezent: wenig Kontrast
  },
  // Tapete um die Leiche: Bewuchs steigt hinter ihr wolkig auf, darueber laufen braune Schlieren von oben herab (q = Punkt auf der Wand)
  bmoss(a, z, sx, sy, zone, q) {
    const g = growth(zone, q.x, q.y, z), near = Math.max(0, 1 - Math.hypot(q.x - zone.gx, q.y - zone.gy) / 3.5), col = Math.floor(a * 20);
    if (g > 0.6) return hash(sx, sy) < 0.3 ? '#563818' : '#36230f';
    const fx = Math.floor(q.x), fy = Math.floor(q.y), under = ZONES.find(o => o !== zone && o.gx === undefined && fx >= o.x0 && fx <= o.x1 && fy >= o.y0 && fy <= o.y1);
    const base = under ? WALLS[under.wall](a, z, sx, sy, under, q) : WALLS[zone.base ?? 'bwall'](a, z, sx, sy, zone, q);   // Wand der Zone darunter (z. B. Haus im Roten Draussen), sonst Biom-Wand
    if (g > 0.44) return shade(base, hash(sx, sy) < 0.35 ? 0.42 : 0.58);   // Rand und Schlieren: Biom-Wand abgedunkelt (frueher fest ockergelb)
    if (hash(col, 11) < 0.45 * near && WALL_H - z < 50 * near * (0.3 + hash(col, 5))) return shade(base, hash(col, z >> 3) < 0.7 ? 0.5 : 0.65);   // Schliere
    return base;
  },
  block(a, z, sx, sy, zone) {                                // gestrichener Betonstein, versetzt gemauert
    const row = Math.floor(z / 7);
    const joint = z % 7 === 0 || frac(a * 2 + (row % 2) * 0.5) < 0.04;
    return joint ? shade(zone.color, 0.88) : hash(sx, sy) < 0.15 ? shade(zone.color, 0.95) : zone.color;
  },
};

// Zettel einer Pinnwand, fest aus seed gewuerfelt; x/z in z-Einheiten (1 Wandzelle ~ 16 breit), z = Unterkante
const notesCache = new Map();
function pinNotes(seed, W) {
  const key = seed + ':' + W;
  if (!notesCache.has(key)) {
    const s0 = Math.floor(seed * 1e6), r = i => hash(s0 + i * 131, i * 977 + 13);
    const kinds = [
      { c: '#f2efe6', w: 7, h: 9, lines: true },             // Blatt Papier
      { c: '#e8d870', w: 4, h: 4 },                          // Haftnotiz
      { c: '#cfe0ea', w: 6, h: 7, lines: true },             // Formular
      { c: '#e8a0a8', w: 4, h: 4 },
      { c: '#f2efe6', w: 6, h: 5, photo: true },             // Foto mit weissem Rand
    ];
    const notes = Array.from({ length: Math.floor(W / 4) }, (_, i) => {
      const k = kinds[Math.floor(r(i * 5) * kinds.length)];
      return { ...k, x: 3 + r(i * 5 + 1) * (W - 6 - k.w), z: 20 + Math.floor(r(i * 5 + 2) * (23 - k.h)), pin: ['#d03030', '#3050c0', '#30a040', '#e0c020'][Math.floor(r(i * 5 + 3) * 4)] };
    });
    notesCache.set(key, notes);
  }
  return notesCache.get(key);
}
WALLS.bgemaeldesaal = WALLS.bgemaelde;   // Gemaelde-Saal: gleiche Tapete, eigener Name nur fuer DECO '}'
WALLS.bkelowna = (a, z, sx, sy, zone, q) => (z >= 10 && z <= 11 && q && hash(Math.floor(q.x / 8) + 77, Math.floor(q.y / 8)) < 0.35 ? (z === 10 ? '#8a6e42' : '#a8895a') : shade(KEL_COLOR.wall, frac(a * 1.5) < 0.02 ? 0.95 : frac(a * 12) < 0.35 ? (hash(sx, sy) < 0.15 ? 0.965 : 0.98) : hash(sx, sy) < 0.1 ? 0.99 : 1));   // Kelowna; Holzleiste nur in manchen Gegenden (8x8-Felder) (Nutzer): Cremegelb, etwas blass, feine senkrechte Streifen, Holzleiste wie Classic

// Bemalte Wandteile; u = 0..1 ueber eine Reihe gleicher Zellen (n Stueck), undefined = normale Wand.
// X = u * n * 16 ist die Position in z-Einheiten (eine Zelle ist auf dem Bildschirm etwa 16 z breit).
// Gemaelde der Painting Gallery (Nutzer-Bilder): je Wandfeld eins, Holzrahmen; Portraet, Landschaft mit Baeumen und Fluss oder schmale Figur
function PAINTING(u, z, sx, sy, n, seed, only) {   // only: festes Motiv 0..2 (Gemaelde-Saal)
  const c = Math.min(n - 1, Math.floor(u * n)), lu = u * n - c, q = j => hash(c * 7 + 3 + j * 131, Math.floor(seed * 997) + j), kind = only ?? Math.floor(q(0) * 8), k = hash(sx, sy);
  const big = only !== undefined || q(1) < 0.6, [u0, u1, z0, z1] = [[0.15, 0.85, 18, 44], [0.05, 0.95, 22, 42], [0.25, 0.75, 22, 42], [0.08, 0.92, 24, 40], [0.2, 0.8, 22, 42], [0.06, 0.94, 22, 40], [0.18, 0.82, 22, 40], [0.22, 0.78, 26, 40]][kind];
  const s = big ? 0 : 0.06;   // manche kleiner
  if (lu < u0 + s || lu > u1 - s || z < z0 + s * 40 || z > z1 - s * 40) return undefined;
  const a0 = u0 + s, a1 = u1 - s, b0 = z0 + s * 40, b1 = z1 - s * 40;
  const fu = (lu - a0) / (a1 - a0), fz = (z - b0) / (b1 - b0), e = Math.min(fu * (a1 - a0) * 16, (1 - fu) * (a1 - a0) * 16, z - b0, b1 - z);
  const gold = q(2) < 0.35;   // Rahmen: dunkles Holz oder Gold
  if (e < 0.9) return gold ? '#5a4018' : '#3a2410';
  if (e < 2) return gold ? (k < 0.3 ? '#c8a050' : '#a8823a') : (k < 0.3 ? '#6a4626' : '#5c3c1e');
  const pick = (j, l) => l[Math.floor(q(j) * l.length)], cloud = hash(Math.floor(fu * 6), Math.floor(fz * 5)) < 0.3;
  const sky = pick(3, [['#6a8ab0', '#4a6a98'], ['#d8a868', '#c07848'], ['#8aa0a8', '#6a7a88'], ['#a8b8c8', '#8098b0']]);
  if (kind === 0) {                                                                    // Portraet: Haar, Kleid und Hintergrund je Bild anders
    const dx = fu - 0.5, dz = fz - 0.62, hair = pick(4, ['#1e1612', '#4a2a16', '#6a5a48', '#c8c0b0']), cloth = pick(5, ['#221a16', '#2a3048', '#4a1e1e', '#2a3a26']);
    if ((dx / 0.19) ** 2 + (dz / 0.17) ** 2 < 1) return dx > 0.09 ? '#b8947a' : '#dcbca0';
    if ((dx / 0.27) ** 2 + ((dz - 0.05) / 0.24) ** 2 < 1 && dz > -0.08) return hair;
    if (fz < 0.45 && Math.abs(dx) < 0.16 + (0.45 - fz) * 0.9) return fz > 0.39 && Math.abs(dx) < 0.09 ? '#e8e0d0' : cloth;
    return pick(6, [['#3a2e22', '#30261c'], ['#2a3a2a', '#22301f'], ['#4a3a30', '#40322a']])[k < 0.4 ? 0 : 1];
  }
  if (kind === 1) {                                                                    // Landschaft: Baumgruppe links (Sommer oder Herbst), Fluss
    const leafC = q(4) < 0.5 ? ['#9a8a3a', '#33502a'] : ['#c87830', '#7a4a20'];
    const tree = fz < 0.5 + 0.45 * (1 - fu * 1.8) + (hash(Math.floor(fu * 12), Math.floor(fz * 8)) - 0.5) * 0.25;
    if (tree && fu < 0.55) return hash(Math.floor(fu * 20), Math.floor(fz * 14)) < 0.35 ? leafC[0] : leafC[1];
    if (fz < 0.35) return Math.abs(fu - 0.62 - (0.35 - fz) * 0.4) < 0.06 ? '#c8d0c0' : k < 0.4 ? '#3e5a2c' : '#486634';
    if (fz < 0.5) return '#d8a868';
    return cloud ? '#ddd4b4' : fz > 0.8 ? sky[1] : sky[0];
  }
  if (kind === 2) {                                                                    // schmale Figur vor Himmel
    const fig = Math.abs(fu - 0.5) < 0.2 - (fz > 0.7 ? 0.08 : 0) && fz > 0.1 && fz < 0.85;
    return fig ? (fz > 0.7 ? '#a88870' : pick(5, ['#2a2420', '#3a2a4a', '#5a2020'])) : fz < 0.15 ? '#5a6a4a' : k < 0.3 ? sky[1] : sky[0];
  }
  if (kind === 3) {                                                                    // Seestueck: Meer mit Wellen, kleines Segelschiff
    const sx0 = 0.3 + q(4) * 0.4;
    if (fz > 0.38 && fz < 0.62 && Math.abs(fu - sx0) < 0.02) return '#2a2018';                         // Mast
    if (fz > 0.42 && fz < 0.6 && fu > sx0 + 0.02 && fu < sx0 + 0.02 + (0.6 - fz) * 0.5) return '#e8e0c8';   // Segel
    if (fz > 0.33 && fz < 0.4 && Math.abs(fu - sx0) < 0.09) return '#3a2a1a';                         // Rumpf
    if (fz < 0.4) return hash(Math.floor(fu * 14), Math.floor(fz * 10)) < 0.25 ? '#a8c0c8' : fz < 0.2 ? '#2a4a5a' : '#3a6070';
    return cloud ? '#e0dccc' : fz > 0.8 ? sky[1] : sky[0];
  }
  if (kind === 4) {                                                                    // Stillleben: Vase mit Blumen vor dunklem Grund
    const dx = fu - 0.5, vase = pick(4, ['#4a6a8a', '#8a3a2a', '#c8c0a8']);
    if (fz < 0.12) return '#5a3a22';                                                                  // Tisch
    if (fz < 0.5 && (dx / 0.16) ** 2 + ((fz - 0.3) / 0.2) ** 2 < 1) return dx > 0.06 ? shade(vase, 0.7) : vase;
    if (fz > 0.48 && (dx / 0.34) ** 2 + ((fz - 0.7) / 0.24) ** 2 < 1) { const h = hash(Math.floor(fu * 12), Math.floor(fz * 12)); return h < 0.3 ? '#d84a3a' : h < 0.5 ? '#e8d070' : h < 0.65 ? '#f0ece0' : '#2e4a24'; }
    return k < 0.4 ? '#2a221a' : '#221c16';
  }
  if (kind === 5) {                                                                    // Berge mit See
    const ridge = 0.5 + Math.abs(frac(fu * 2.2 + q(4)) - 0.5) * 0.5;
    if (fz < 0.25) return hash(Math.floor(fu * 14), Math.floor(fz * 10)) < 0.2 ? '#b8c8d0' : '#5a7a8a';   // See
    if (fz < 0.32) return '#3e5a2c';
    if (fz < ridge) return fz > ridge - 0.06 ? '#e8e8e0' : k < 0.4 ? '#6a6a78' : '#5a5a68';                // Berg mit Schneekante
    return cloud ? '#e0dccc' : fz > 0.8 ? sky[1] : sky[0];
  }
  if (kind === 6) {                                                                    // Nachtbild: Mond, Haus mit hellem Fenster
    if (Math.hypot((fu - 0.75) * 1.6, fz - 0.8) < 0.08) return '#f0e8c0';
    if (fu > 0.2 && fu < 0.55 && fz > 0.2 && fz < 0.45 + (0.18 - Math.abs(fu - 0.375)) * 0.8 && fz < 0.6) return fz > 0.28 && fz < 0.36 && Math.abs(fu - 0.37) < 0.05 ? '#f0c860' : '#1a1a22';
    if (fz < 0.2) return '#1a2418';
    return k < 0.04 ? '#c8c8d8' : '#1a2238';
  }
  return frac(fu * 3 + fz) < 0.5 ? pick(4, ['#8a3a2a', '#2a4a6a', '#c8a050']) : pick(5, ['#e0d8c0', '#1e1a16', '#4a6a3a']);   // kleine Studie: schraege Farbfelder
}
const DECO = {
  B(u, z, sx, sy, n) {                                       // Whiteboard: Alurahmen, Notizen, Diagramm, Stiftablage
    const W = n * 16, X = u * W, L = X - 4;
    if (z === 19 && X > 3 && X < W - 3) {
      if (X > 5 && X < 6.5) return '#2f4fa0';
      if (X > 7.5 && X < 9) return '#b03030';
      if (X > 10 && X < 11.5) return '#2a2a2a';
      return X > W - 9 && X < W - 5 ? '#3a3a3a' : '#8a8c8e';   // Schwamm / Ablage
    }
    if (z < 20 || z > 47 || X < 1 || X > W - 1) return undefined;
    if (z < 21 || z > 46 || X < 2 || X > W - 2) return z === 47 || X < 1.7 ? '#c4c6c8' : '#9a9c9e';
    const word = (row, end) => L > 0 && L < end && L % 6 < 4.6 && hash(Math.floor(X * 1.5), row) < 0.65;
    if (z === 43 && word(43, W * 0.35)) return '#b03030';                        // Ueberschrift
    if (z === 41 && L > 0 && L < W * 0.35) return '#b03030';                     // unterstrichen
    for (const [row, end] of [[38, 0.45], [35, 0.38], [32, 0.42]]) if (z === row && word(row, W * end)) return '#2f4fa0';
    if ((Math.abs(L) < 0.4 && z >= 23 && z <= 29) || (z === 23 && L >= 0 && L < W * 0.42)) return '#2a2a2a';   // Achsen
    if (L > 0 && L < W * 0.42 && Math.abs(z - (24 + 5 * (1 - Math.exp(-L / 5)))) < 0.6) return '#2f8a40';      // Kurve
    const bx = X - W * 0.6, bw = W * 0.26;
    const outline = (z0, z1) => bx >= 0 && bx <= bw && z >= z0 && z <= z1 && (bx < 0.7 || bx > bw - 0.7 || z === z0 || z === z1);
    if (outline(37, 43) || outline(25, 31)) return '#2a2a2a';
    if ((z === 40 || z === 28) && bx > 1.5 && bx < bw - 1.5 && hash(Math.floor(X * 1.5), z) < 0.6) return '#2f4fa0';
    const ax = Math.abs(X - W * 0.73);
    if ((ax < 0.4 && z > 32 && z < 37) || (z === 32 && ax < 1.4) || (z === 33 && ax < 0.8)) return '#b03030';   // Pfeil nach unten
    return (X + z * 0.7) % 14 < 1.5 ? '#fbfbf8' : hash(sx, sy) < 0.04 ? '#e4e4de' : '#efefea';                // Glanzstreifen
  },
  K(u, z, sx, sy, n, seed, zw) {                             // Backrooms: dunkles, leeres Fenster in der Tapete (hell abgesetzte Laibung)
    if (zw === 'bcomm') return CITY(u, z, sx, sy, n, seed);  // Commercial Office: Fensterreihe mit Blick auf die Rote Stadt
    if (zw === 'bglas') return GLASS(u, z, sx, sy, n, seed); // Bueros: raumhohe Glasfront zur Roten Stadt
    if (zw === 'bkelowna') {                                 // Kelowna: zugesetzter Rundbogen, dunkel, mit heller Laibung
      const e = ((u - 0.5) / 0.36) ** 2 + ((Math.max(0, z - 26)) / 20) ** 2;   // Nutzer: kein schwarzes Loch, sondern eingelassener Bogen in Wandfarbe (Zahl = Wand abdunkeln)
      if (e > 1) return undefined;
      return e > 0.85 ? (z > 26 || u < 0.5 ? 0.66 : 0.9) : 0.82;   // Laibung: oben/links im Schatten, sonst Rueckwand etwas dunkler
    }
    if (u < 0.28 || u > 0.72 || z < 24 || z > 42) return undefined;
    if (u < 0.33 || z > 39) return '#e6d888';                // Laibung oben und links fangen Licht
    return z < 26 ? '#3a3418' : '#0f0d07';
  },
  N(u, z, sx, sy, n, seed) {                                 // Pinnwand: Kork im Holzrahmen, Zettel mit Nadeln
    const W = n * 16, X = u * W;
    if (z < 17 || z > 45 || X < 1 || X > W - 1) return undefined;
    if (z < 18 || z > 44 || X < 2 || X > W - 2) return z === 45 || X < 1.7 ? '#8a6a44' : '#6e5232';
    const notes = pinNotes(seed, W);
    for (let i = notes.length - 1; i >= 0; i--) {
      const p = notes[i], lx = X - p.x, lz = z - p.z;
      if (lx < 0 || lx >= p.w || lz < 0 || lz >= p.h) continue;
      if (lz === p.h - 1 && Math.abs(lx - p.w / 2) < 0.7) return p.pin;
      if (p.photo) return lx < 0.8 || lx > p.w - 0.8 || lz < 1 || lz > p.h - 2 ? p.c : lz < p.h / 2 ? '#6a7a5a' : '#8aa0b8';
      if (p.lines && lz % 2 === 0 && lz < p.h - 2 && lx > 1 && lx < p.w - 1) return '#9a988e';
      return p.c;
    }
    if (notes.some(p => X - p.x >= p.w && X - p.x < p.w + 0.8 && z - p.z >= -1 && z - p.z < p.h - 1)) return '#7e5a34';   // Schatten
    const k = hash(sx, sy);
    return k < 0.2 ? '#a37a4c' : k < 0.28 ? '#c89e6a' : '#b48a58';
  },
  V(u, z) {                                                  // Lueftungsgitter knapp unter der Decke
    if (z < 40 || z > 49 || u < 0.25 || u > 0.75) return undefined;
    if (z === 40 || z === 49 || u < 0.28 || u > 0.72) return '#9a9a94';
    return z % 2 ? '#3a3a38' : '#b4b4ae';
  },
  G(u, z, sx, sy, n) {                                       // Steckdose knapp ueber der Leiste
    const c = frac(u * n);
    if (z < 7 || z > 14 || c < 0.38 || c > 0.62) return undefined;
    if (z >= 10 && z <= 11 && ((c > 0.43 && c < 0.48) || (c > 0.52 && c < 0.57))) return '#4a4232';
    return z === 7 || c > 0.59 ? '#c8c0a0' : '#ece4c4';
  },
  X(u, z, sx, sy, n, seed) {                                 // Wasserfleck, von der Decke herunter gelaufen (dunkelt die Wand ab)
    const c = frac(u * n), t = (56 - z) / 42;
    if (t < 0 || t > 1) return undefined;
    const wd = 0.38 * (1 - t) ** 0.6 + 0.04 * Math.sin(z * 0.9 + seed * 20), d = Math.abs(c - 0.5 - 0.06 * Math.sin(z * 0.3));
    if (d > wd) return undefined;
    return d > wd - 0.05 ? 0.72 : hash(sx, sy) < 0.2 ? 0.8 : 0.84;   // Abdunkeln statt Farbe: passt zur Wand jedes Bioms
  },
  ':'(u, z, sx, sy, n, seed, zw) {                           // Wartungs-Zone (GMod-Karte), je nach seed: Stahltuer ins Nichts, Lueftungsgeraet, Schaltkasten
    if (zw === 'bcomm') {                                    // Commercial Office (Nutzer-Fotos): Wand mit kleinen dunklen Loechern, unregelmaessig verteilt
      const X = u * n * 16, lx = frac(X / 4), lz = frac(z / 5);
      if (z < 12 || z > 50 || hash(Math.floor(X / 4) * 3 + 1, Math.floor(z / 5) * 7 + Math.floor(seed * 99)) > 0.22 || lx < 0.25 || lx > 0.7 || lz < 0.2) return undefined;
      return lx < 0.32 || lz > 0.7 ? '#8a8678' : '#1a1a18';
    }
    if (zw === 'bkopie') {                                   // Kopie-Zone: Rolltor ueber die ganze Reihe, waagrechte Lamellen
      if (z > 44) return undefined;
      if (z > 41 || u * n * 16 < 1 || (1 - u) * n * 16 < 1) return '#5a5a56';
      return z % 3 === 0 ? '#7e7e78' : hash(sx, sy) < 0.1 ? '#8c8c86' : '#9a9a94';
    }
    if (seed < 0.4) {                                        // dunkelgraue Stahltuer mit Zarge, Klinke, Beschlag
      if (z > 46 || u < 0.12 || u > 0.88) return undefined;
      if (z > 44 || u < 0.17 || u > 0.83) return '#8a8a84';
      if (u > 0.7 && u < 0.76 && z >= 21 && z <= 27) return z === 24 ? '#c8c8c0' : '#7a7a74';
      return hash(sx, sy) < 0.15 ? '#4c4e4c' : '#555755';
    }
    if (seed < 0.7) {                                        // Lueftungsgeraet: helle Kiste, runder Ventilator mit Kreuz
      const dx = (u - 0.5) * 16, dz = z - 38, r = Math.hypot(dx, dz);
      if (Math.abs(dx) > 6 || Math.abs(dz) > 6) return undefined;
      if (r > 5) return Math.abs(dx) > 5.5 || Math.abs(dz) > 5.5 ? '#9a9890' : '#d8d6ce';
      if (r < 1 || Math.abs(dx - dz) < 0.8 || Math.abs(dx + dz) < 0.8) return '#3a3a3a';   // Nabe, Fluegel
      return r > 4.3 ? '#8a8880' : '#1e1e20';
    }
    if (u < 0.2 || u > 0.8 || z < 22 || z > 42) return undefined;   // Schaltkasten: beige Kiste mit Tuerspalt und Schloss
    if (u > 0.62 && u < 0.66) return '#8a8676';
    if (u > 0.68 && u < 0.73 && z >= 31 && z <= 33) return '#3a3a3a';
    return u < 0.23 || z < 24 ? '#b8b2a0' : '#d4cebc';
  },
  '}'(u, z, sx, sy, n, seed, zw, x0) {                         // Bild (Musik-Zone, Nutzer-Fotos): Holzrahmen mit Fotos oder gelbes Sonnenbild
    if (zw === 'bgemaelde') return PAINTING(u, z, sx, sy, n, seed);
    if (zw === 'bgemaeldesaal') return PAINTING(u, z, sx, sy, n, seed, x0 % 3);   // Gemaelde-Saal: die drei Originale, je nach Spalte, jedes zweimal (brmap.js: x 5, 12, 19, 26, 33, 40)
    if (zw === 'bcomm') {                                    // Commercial Office (Nutzer-Foto): kleine Fotos mit weissem Rand, verstreut ueber die Wand
      const X = u * n * 16, cx = Math.floor(X / 7), cz = Math.floor((z - 14) / 9), q = i => hash(cx * 5 + i, cz * 3 + Math.floor(seed * 77) + i);
      if (z < 14 || z > 50 || q(0) > 0.45) return undefined;
      const lx = X - cx * 7 - 1 - q(1) * 1.5, lz = z - 14 - cz * 9 - Math.floor(q(2) * 3), pw = 3.5 + q(3) * 1.5;
      if (lx < 0 || lx >= pw || lz < 0 || lz > 4) return undefined;
      if (lx < 0.5 || lx > pw - 0.5 || lz === 0 || lz === 4) return '#eeeae2';
      const P = [['#7aa0c8', '#c8a870'], ['#1e2a3a', '#d8b868'], ['#3a4a3a', '#2a3020'], ['#8a9aa8', '#9a7a5a'], ['#1a2a4a', '#3a6a9a']][Math.floor(q(4) * 5)];
      return lz > 2 ? P[0] : P[1];                           // Himmel oben, Motiv unten
    }
    if (z < 18 || z > 48 || u < 0.22 || u > 0.78) return undefined;
    if (seed < 0.6) {                                        // Holzrahmen, weisses Passepartout, ein paar Fotos
      if (z < 20 || z > 46 || u < 0.25 || u > 0.75) return '#6a4428';
      const ph = [[0.35, 40], [0.6, 38], [0.4, 30], [0.62, 28], [0.48, 23]].find(([pu, pz]) => Math.abs(u - pu) < 0.05 && z >= pz && z < pz + 4);
      return ph ? (hash(Math.floor(u * 40), z) < 0.5 ? '#c8883a' : '#5a3a22') : '#dfe2e4';
    }
    const d = Math.hypot((u - 0.5) * 34, z - 33);           // Sonne mit Gesicht auf weissem Grund
    if (d < 5) return (z === 34 && Math.abs(u - 0.5) > 0.03 && Math.abs(u - 0.5) < 0.08) || (z === 31 && Math.abs(u - 0.5) < 0.05) ? '#3a3020' : '#f0d030';
    if (d < 6.5) return '#8ab0c8';
    if (d < 12 && Math.floor(Math.atan2(z - 33, u - 0.5) * 3) % 2 === 0) return '#f2e050';
    return '#f2f2ee';
  },
  '|'(u, z, sx, sy) {                                        // Spiegelwand (Musik-Zone, Tanzsaal): Glas bis Brusthoehe, weisse Ablage davor
    if (z < 4 || z > 32) return undefined;
    if (z < 7) return '#f4f4f2';
    return frac(u * 0.7 + z / 40) < 0.08 ? '#e4ecf0' : hash(sx, sy) < 0.1 ? '#a8b6bc' : '#b4c2c8';
  },
  F(u, z) {                                                  // Feuerloescher mit Schild darueber
    if (z >= 30 && z <= 35 && u > 0.4 && u < 0.6) return z === 33 && u > 0.46 && u < 0.54 ? '#f0ece0' : '#b8302a';
    if (z >= 22 && z <= 24 && u > 0.46 && u < 0.54) return '#2a2a2a';                  // Kopf
    if (z >= 7 && z < 22 && u > 0.42 && u < 0.58) return z === 14 ? '#e8e0c8' : u < 0.46 ? '#d85040' : u > 0.54 ? '#8a221e' : '#b8302a';
    return undefined;
  },
  U(u, z, sx, sy, n) {                                       // Wanduhr: schlichter Ring, Strich bei 12, Zeiger auf 3 Uhr
    const dx = (u - 0.5) * 16 * n, dz = z - 40, r = Math.hypot(dx, dz);
    if (r > 6) return undefined;
    if (r > 5) return '#2e2e2e';
    if (Math.abs(dx) < 0.4 && (dz === 4 || (dz >= 0 && dz <= 2))) return '#2e2e2e';   // 12-Strich + Minutenzeiger
    if (dz === 0 && dx > 0 && dx <= 2.4) return '#2e2e2e';                            // Stundenzeiger
    return '#f6f4ec';
  },
  E(u, z, sx, sy) {                                          // Treppenhaustuer aus Stahl mit Fenster, gruenes Notausgang-Schild
    if (z >= 46 && z < 51 && u > 0.3 && u < 0.7) return z === 48 && u > 0.45 && u < 0.55 ? '#e8f0e0' : '#2f9a58';
    if (z >= 44 || u < 0.1 || u > 0.9) return undefined;
    if (u < 0.15 || u > 0.85 || z >= 41) return '#4a5048';
    if (z >= 28 && z < 37 && u > 0.35 && u < 0.65) return z === 28 || z === 36 ? '#4a5048' : '#8fa6ac';
    if (z === 20 && u > 0.7 && u < 0.8) return '#d0d0c8';
    return hash(sx, sy) < 0.12 ? '#6c7a6a' : '#74826f';
  },
};

const top = noisy('#4a4846', '#43413f');
// Karten mit Lampen: Wand so hell wie der Boden davor, fein abgestuft (grobe Stufen gaeben Streifen); sonst unveraendert
const wallLight = (zone, x, y) => (zone.lamps ? Math.round(lightAt(x, y) * 64) / 64 : 1);
// Seiten einer Box: +y-Seite blickt in Zelle (cx, y+d), +x-Seite in (x+w, cy). deco nur auf passender Seite.
function wallFaces(x, y, w, d, deco = {}) {
  const face = (zone, a, u, z, sx, sy, f, paint, q) => {   // q = Punkt auf der Wand (Weltkoordinaten)
    z = Math.floor(z);
    const c = paint?.(u, z, sx, sy), t = zone.lamps && tintAt(q.x, q.y);   // t: Farbe farbiger Lampen in der Naehe
    if (typeof c === 'string' && c[0] === '!') return c.slice(1);   // '!' = leuchtet selbst (Fenster zur Roten Stadt)
    if (typeof c === 'number') f *= c;                          // Zahl = Wand dieses Bioms nur abdunkeln (Wasserfleck)
    else if (c !== undefined) return zone.dim ? shade(c, zone.dim) : zone.lamps ? shadeT(c, f, t) : c;   // Wandschmuck im Dunkeln mit abdunkeln
    f *= zone.dim ?? 1;                                          // Backrooms ohne Licht: Waende dunkel
    if (zone.wall === 'brot') return WALLS.brot(a, z, sx, sy);   // Hallenwand: unbeleuchtet, ohne Leiste
    if (z < (zone.skirtH ?? 4)) return shadeT(zone.skirt ?? '#3a3632', f, t);   // Fussleiste (Backrooms: hell), Hoehe je Biom
    return shadeT(WALLS[zone.wall](a, z, sx, sy, zone, q), zone.flat ? f : f * (0.9 + 0.1 * Math.min(1, z / 24)), t);   // flat: unten nicht abdunkeln
  };
  // Stirnseite am Ende einer Wandlinie: gleiche Wandart wie die sichtbare Laengsseite, nicht wie der Bereich davor.
  // Als Ende zaehlt auch der Anschluss an die vordere Aussenwand (rim), die niedrig gezeichnet wird (nicht in den Backrooms).
  const cx = Math.floor(x), cy = Math.floor(y);
  const open = (nx, ny) => !isWall(nx, ny) || isRim(nx, ny);
  const colEnd = isWall(cx, cy - 1) && open(cx, cy + 1) && !isWall(cx - 1, cy) && !isWall(cx + 1, cy);   // Spalte endet nach +y: linke Seite ist Stirn
  const rowEnd = isWall(cx - 1, cy) && open(cx + 1, cy) && !isWall(cx, cy - 1) && !isWall(cx, cy + 1);   // Reihe endet nach +x: rechte Seite ist Stirn
  const tz = zoneAt(cx, cy), tc = tz.top ?? top;
  const topTint = (sx, sy) => { const p = toWorld(sx + 0.5, sy + 0.5 + WALL_H * S); return tintAt(p.x, p.y); };
  const topLight = (sx, sy) => { const p = toWorld(sx + 0.5, sy + 0.5 + WALL_H * S); return wallLight(tz, p.x, p.y); };   // Pixel der Oberseite -> Stelle darunter
  return {
    top: tz.lamps ? (sx, sy) => (tz.wall === 'brothaus' ? shadeT(tc(sx, sy), topLight(sx, sy), topTint(sx, sy)) : shade(tc(sx, sy), topLight(sx, sy))) : tc,   // Hausdaecher im roten Licht   // Backrooms: dunkelgelb statt grau; mit Lampen weich je nach Licht
    left: (sx, sy) => {
      const p = onFaceY(sx + 0.5, sy + 0.5, y + d);
      const zone = colEnd ? zoneAt(cx + 1, cy) : zoneAt(Math.floor(p.x), Math.floor(y + d));
      return face(zone, p.x, p.x - Math.floor(p.x), p.z, sx, sy, wallLight(zone, p.x, y + d + 0.3), deco.left, { x: p.x, y: y + d });
    },
    right: (sx, sy) => {
      const p = onFaceX(sx + 0.5, sy + 0.5, x + w);
      const zone = rowEnd ? zoneAt(cx, cy + 1) : zoneAt(Math.floor(x + w), Math.floor(p.y));
      return face(zone, p.y, p.y - Math.floor(p.y), p.z, sx, sy, 0.84 * wallLight(zone, x + w + 0.3, p.y), deco.right, { x: x + w, y: p.y });
    },
  };
}

const frame = { top: noisy('#4a4440', '#3f3a36'), left: noisy('#4a4440', '#3f3a36'), right: noisy('#3a3532', '#332f2c') };
const glass = (f) => (sx, sy) => (hash(sx, sy) < 0.04 ? `rgba(230,240,240,${0.5 * f})` : `rgba(150,180,190,${0.3 * f})`);

// Zeichnet eine Wandzelle in voller Hoehe (h = WALL_H) oder abgesenkt (h = CUT_H). Gibt Kollisionsboxen zurueck.
// Teile einer Wandzelle, je ein eigenes, einzeln sortiertes Objekt: im Durchgang steht die Figur zwischen
// den Zargen, als ein Objekt wuerde die hintere Zarge sonst ueber sie gemalt. draw(ctx, h) mit h = WALL_H oder CUT_H.
function wallParts(cx, cy, ch) {
  if (ch === '+' && biomeAt(cx, cy) === 'bkelowna') {        // Kelowna (Nutzer-Fotos): offener Rundbogen-Durchgang, Wand bis unten, Loch per '!' (= durchsichtig)
    // Bogen ueber 2 Kacheln (Nutzer): first = erste Kachel des Paars, Mitte des Bogens an der Grenze; einzelnes '+' wie bisher mittig
    const alongX = isWall(cx - 1, cy) || isWall(cx + 1, cy), J = 0.15, SPRING = 26;
    const pair = alongX ? (at(cx + 1, cy) === '+' ? 0 : at(cx - 1, cy) === '+' ? 1 : -1) : (at(cx, cy + 1) === '+' ? 0 : at(cx, cy - 1) === '+' ? 1 : -1);
    const C = pair < 0 ? 0.5 : 1, R = C - J, off = pair < 0 ? 0 : pair;   // Mitte und Radius im Paar-Mass
    const top = p => { const v = (p - C) / R; return Math.abs(v) < 1 ? SPRING + 20 * Math.sqrt(1 - v * v) : -1; };   // Oberkante der Oeffnung an Stelle p (Paar-Mass)
    // Im Loch: Blickstrahl schrittweise durch die Wanddicke; trifft er die Laibung (Seite/Bogen), dort Wand (abgedunkelt), sonst durchsichtig ('!')
    const arch = (u, z, sx, sy) => {
      if (z >= top(off + u)) return z < top(off + u) + 1.5 ? 0.75 : undefined;   // 0.75: Bogenkante
      for (let t = 0.05; t <= 1; t += 0.05) {
        const q = alongX ? onFaceY(sx + 0.5, sy + 0.5, cy + 1 - t) : onFaceX(sx + 0.5, sy + 0.5, cx + 1 - t);
        const p = off + (alongX ? q.x - cx : q.y - cy);
        if (q.z >= top(p)) return q.z > SPRING ? 0.62 : 0.8;   // Bogen-Unterseite dunkler, Seite heller
      }
      return '!';
    };
    const lo = pair !== 1, hi = pair !== 0;   // Zarge am Anfang (nicht bei 2. Kachel) und am Ende (nicht bei 1. Kachel)
    const jambs = (alongX
      ? [lo && { x: cx, y: cy, w: J, d: 1 }, hi && { x: cx + 1 - J, y: cy, w: J, d: 1 }]
      : [lo && { x: cx, y: cy, w: 1, d: J }, hi && { x: cx, y: cy + 1 - J, w: 1, d: J }]).filter(Boolean);
    return [
      ...jambs.map(j => ({ ...j, solid: true, draw: (ctx, h) => isoBox(ctx, j.x, j.y, j.w, j.d, 0, Math.min(h, SPRING), wallFaces(j.x, j.y, j.w, j.d)) })),
      { x: cx, y: cy, w: 1, d: 1, draw: (ctx, h) => { if (h === WALL_H) isoBox(ctx, cx, cy, 1, 1, SPRING, WALL_H - SPRING, wallFaces(cx, cy, 1, 1, alongX ? { left: arch } : { right: arch })); } },
    ];
  }
  if (ch === '+' || ch === 'D') {                            // Durchgang: Zargen + Sturz (Tuerblatt von D ist ein eigenes Moebel)
    const alongX = isWall(cx - 1, cy) || isWall(cx + 1, cy);
    const jambs = alongX
      ? [{ x: cx, y: cy, w: 0.1, d: 1 }, { x: cx + 0.9, y: cy, w: 0.1, d: 1 }]
      : [{ x: cx, y: cy, w: 1, d: 0.1 }, { x: cx, y: cy + 0.9, w: 1, d: 0.1 }];
    return [
      ...jambs.map(j => ({ ...j, solid: true, draw: (ctx, h) => isoBox(ctx, j.x, j.y, j.w, j.d, 0, Math.min(h, DOOR_H), frame) })),
      { x: cx, y: cy, w: 1, d: 1, draw: (ctx, h) => { if (h === WALL_H) isoBox(ctx, cx, cy, 1, 1, DOOR_H, WALL_H - DOOR_H, wallFaces(cx, cy, 1, 1)); } },
    ];
  }
  return [{ x: cx, y: cy, w: 1, d: 1, solid: true, draw: (ctx, h) => drawWallCell(ctx, cx, cy, ch, h) }];
}

// Rotes Draussen (Fotos): Strassentunnel = Betonwand, darin ein schwarzer Rundbogen ueber alle Tunnelkacheln nebeneinander
function drawTunnel(ctx, cx, cy, h) {
  const alongX = cy === 0 || cy === H - 1, key = (a, b) => `${a},${b}`, run = d => { let n = 0; while (EXITK[alongX ? key(cx + d * (n + 1), cy) : key(cx, cy + d * (n + 1))] === 'tunnel') n++; return n; };
  const s = (alongX ? cx : cy) - run(-1), e = (alongX ? cx : cy) + run(1) + 1, c = (s + e) / 2, R = (e - s) / 2 - 0.15;
  const paint = (pos, z) => {
    const v = (pos - c) / R, arch = Math.abs(v) < 1 ? 4 + 40 * Math.sqrt(1 - v * v) : -1;
    if (z < arch) return '#050404';
    if (z < arch + 3) return '#3a2624';                                       // Bogenkante
    return Math.floor(z) % 10 === 0 ? '#4a2c28' : hash(Math.floor(pos * 16), Math.floor(z)) < 0.12 ? '#5a3430' : '#623a34';   // Beton im roten Licht
  };
  isoBox(ctx, cx, cy, 1, 1, 0, h, {
    top: '#4a2c28',
    left: (sx, sy) => { const p = onFaceY(sx + 0.5, sy + 0.5, cy + 1); return paint(p.x, p.z); },
    right: (sx, sy) => { const p = onFaceX(sx + 0.5, sy + 0.5, cx + 1); return paint(p.y, p.z); },
  });
}

function drawWallCell(ctx, cx, cy, ch, h) {
  const full = h === WALL_H;
  if (ch === 'A') {                                          // Ausgang: ganze Saeule schwarz (auch abgesenkt), mehrere nebeneinander = ein schwarzer Block
    const kind = EXITK[`${cx},${cy}`];
    if (kind === 'tunnel') { drawTunnel(ctx, cx, cy, h); return [{ x: cx, y: cy, w: 1, d: 1 }]; }
    if (!kind) { isoBox(ctx, cx, cy, 1, 1, 0, h, { top: '#000000', left: '#000000', right: '#000000' }); return [{ x: cx, y: cy, w: 1, d: 1 }]; }
    // Tuer / EXIT-Tuer (brmap.js exitKinds): nur unten dunkel, darueber Wand; EXIT-Schild leuchtet gruen ueber der Oeffnung
    isoBox(ctx, cx, cy, 1, 1, 0, Math.min(h, DOOR_H), { top: '#000000', left: '#0a0a0a', right: '#000000' });
    if (h > DOOR_H) isoBox(ctx, cx, cy, 1, 1, DOOR_H, h - DOOR_H, wallFaces(cx, cy, 1, 1));
    // EXIT-Schild: eines je Tuer, flach vorn an der Wandseite zum Raum (obere Wand -> +y, linke -> +x), mittig ueber der Oeffnung
    const top = cy === 0, along = top ? [1, 0] : [0, 1], prev = EXITK[`${cx - along[0]},${cy - along[1]}`] === 'exit', wide = EXITK[`${cx + along[0]},${cy + along[1]}`] === 'exit';
    if (kind === 'exit' && h >= WALL_H && !prev && (top || cx === 0)) {
      const m = wide ? 1 : 0.5, sx = top ? cx + m - 0.3 : cx + 1, sy = top ? cy + 1 : cy + m - 0.3;
      isoBox(ctx, sx, sy, top ? 0.6 : 0.06, top ? 0.06 : 0.6, DOOR_H + 2, 6, { top: '#1c6a30', left: '#3fd060', right: '#2fa84a' });
    }
    return [{ x: cx, y: cy, w: 1, d: 1 }];
  }
  if (ch === 'W' && full) {                                  // Glaswand: Bruestung, Glas, Sturz
    isoBox(ctx, cx, cy, 1, 1, 0, 14, wallFaces(cx, cy, 1, 1));
    // Duenne Scheibe in der Zellmitte; dunkle Sprosse am Zellrand
    const alongX = isWall(cx - 1, cy) || isWall(cx + 1, cy);
    const g = alongX ? { x: cx, y: cy + 0.45, w: 1, d: 0.1 } : { x: cx + 0.45, y: cy, w: 0.1, d: 1 };
    const pane = (f, alongFace) => (sx, sy) => {
      const u = alongFace ? onFaceY(sx + 0.5, sy + 0.5, g.y + g.d).x : onFaceX(sx + 0.5, sy + 0.5, g.x + g.w).y;
      return frac(u) < 0.05 ? '#5a5c5e' : glass(f)(sx, sy);
    };
    isoBox(ctx, g.x, g.y, g.w, g.d, 14, 32, { top: () => null, left: pane(1, true), right: pane(0.8, false) });
    isoBox(ctx, cx, cy, 1, 1, 46, WALL_H - 46, wallFaces(cx, cy, 1, 1));
    return [{ x: cx, y: cy, w: 1, d: 1 }];
  }
  // Deko auf die Seite, die zum Raum zeigt: +y-Seite, ausser dort steht weitere Wand (Spalte -> +x-Seite).
  // Gleiche Deko-Zellen in einer Reihe ergeben ein grosses Bild.
  let deco = {};
  if (full && DECO[ch]) {
    const kRow = ch === 'K' && (at(cx - 1, cy) === 'K' || at(cx + 1, cy) === 'K'), kCol = ch === 'K' && (at(cx, cy - 1) === 'K' || at(cx, cy + 1) === 'K');   // Bogen-Paar (K): Richtung vom Nachbar-K, nicht von der Wand davor
    const col = kCol || (!kRow && isWall(cx, cy + 1)), [dx, dy] = col ? [0, 1] : [1, 0];
    let s = 0, e = 0;
    while (at(cx - (s + 1) * dx, cy - (s + 1) * dy) === ch) s++;
    while (at(cx + (e + 1) * dx, cy + (e + 1) * dy) === ch) e++;
    const n = s + e + 1, seed = hash(cx - s * dx, cy - s * dy);
    // auf der +x-Seite laeuft y nach links: umdrehen, damit Bilder nicht gespiegelt sind
    deco = { [col ? 'right' : 'left']: (u, z, sx, sy) => DECO[ch](col ? 1 - (s + u) / n : (s + u) / n, z, sx, sy, n, seed, biomeAt(cx, cy), cx - s * dx) };
  }
  isoBox(ctx, cx, cy, 1, 1, 0, h, wallFaces(cx, cy, 1, 1, deco));
  return [{ x: cx, y: cy, w: 1, d: 1 }];
}

// ---------- Moebel (Grundflaeche x/y/w/d = Kollision und Sortierung, h = Hoehe fuer das Sprite) ----------
const box3 = (t, l, r, n = 0.12) => ({ top: noisy(t, shade(t, 0.93), n), left: noisy(l, shade(l, 0.93), n), right: noisy(r, shade(r, 0.93), n) });
const grey = box3('#8e8b84', '#6f6c66', '#5c5a55');
const beige = box3('#cfc6ae', '#b9b09a', '#9f9783');
const laminate = box3('#c9bfa6', '#8a8170', '#766e60');
const fabric = box3('#8a909a', '#6c727c', '#5a6068', 0.3);
const seat = box3('#35353b', '#2a2a30', '#222227');
const tone = c => box3(c, shade(c, 0.82), shade(c, 0.68), 0.06);   // eine Farbe, Seiten abgedunkelt
const darkWood = box3('#3d3631', '#2f2925', '#26211e');
const white = box3('#e8e6de', '#cfccc2', '#b6b3a9');
const plyWood = tone('#d8b06a');   // helles Sperrholz (Klassenzimmer, Nutzer-Fotos)
const cardboard = box3('#b8955f', '#a08250', '#866c42');
const wood = box3('#93704a', '#7a5c3c', '#654b31');
const yellow = box3('#d6b52c', '#c4a426', '#a88a1e');
const metalCab = box3('#9a9d98', '#8e918c', '#767975');
const seatDark = seat;
// Ausbaustufe des Raums: 1 = alt und billig, 2 = normal, 3 = modern (ausserhalb von Raeumen, z. B. Backrooms: normal)
const lvAt = (x, y) => (ZONES.find(z => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1)?.level ?? 2);
const yellowed = box3('#d8cca0', '#c2b488', '#a89a70');   // vergilbter Altmonitor
const sleek = box3('#3a3c40', '#2e3034', '#232528');      // moderner dunkler Monitor
const rusty = box3('#8a7a66', '#7a6a56', '#62543f');      // rostiger Schaltschrank
const lamp = (ctx, x, y, z) => {                          // Schreibtischlampe mit warmem Schirm
  isoBox(ctx, x, y, 0.06, 0.06, z, 10, grey);
  isoBox(ctx, x - 0.04, y - 0.04, 0.14, 0.14, z + 10, 4, box3('#3a6a5a', '#2e5a4a', '#244a3c'));
};
const pot = (ctx, x, y, z) => {                           // kleine Topfpflanze
  isoBox(ctx, x, y, 0.12, 0.12, z, 4, box3('#b86a40', '#a05a34', '#884a2a'));
  isoBox(ctx, x - 0.02, y - 0.02, 0.16, 0.16, z + 4, 5, box3('#5e8a3e', '#4e7a32', '#3e6428', 0.3));
};

// Vorderseite (+y) mit Muster bemalen: fn(u, z) mit u = 0..1 ueber die Breite
const front = (base, x, w, Y, fn) => (sx, sy) => {
  const p = onFaceY(sx + 0.5, sy + 0.5, Y);
  return fn((p.x - x) / w, Math.floor(p.z), sx, sy) ?? base(sx, sy);
};

// Stuehle drehen: Blickrichtung zum Tisch daneben, sonst Ruecken zur Wand, sonst zufaellig (Nutzer: nicht immer nach oben)
const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const chairFace = (x, y) => {
  const t = D4.find(([a, b]) => 'dtr$R]bv'.includes(at(x + a, y + b)));   // Tische, Fernsehwagen
  if (t) return t;
  const w = D4.find(([a, b]) => isWall(x + a, y + b));
  return w ? [-w[0], -w[1]] : D4[Math.floor(hash(x * 7, y * 3) * 4)];
};
// Kiste im Zellen-Raster eines Stuhls, der nach -y blickt (px, py, w, d), auf Blickrichtung f gedreht -> [x, y, w, d]
const turn = (x, y, f) => (px, py, w, d) => f[1] < 0 ? [x + px, y + py, w, d] : f[1] > 0 ? [x + 1 - px - w, y + 1 - py - d, w, d]
  : f[0] > 0 ? [x + 1 - py - d, y + px, d, w] : [x + py, y + 1 - px - w, d, w];
// Rotes Draussen (Whiteboard Room 14D-22B): nur Palmen, statt Topfpflanze 'f'. Hohe Palme mit schiefem duennem Stamm oder niedrige buschige;
// Wedel strahlen von der Spitze aus und haengen nach unten. Kloetze von hinten nach vorn gezeichnet.
const TREE = (x, y) => {
  const hv = i => hash(x * 13 + i, y * 17 + i), bark = box3('#5a4c40', '#4a3e34', '#3c322a'), leaf = box3('#6e6a62', '#5a5650', '#4a4742', 0.35);
  const tall = hv(0) < 0.7, H = tall ? 90 + Math.floor(hv(1) * 60) : 24 + Math.floor(hv(1) * 24);
  const lx = (hv(2) - 0.5) * 0.8, ly = (hv(3) - 0.5) * 0.8, len = tall ? 7 : 8, n = 7 + Math.floor(hv(4) * 3);
  const boxes = [];
  for (let z = 0; z < H; z += 8) { const k = (z / H) ** 2; boxes.push([x + 0.45 + lx * k, y + 0.45 + ly * k, 0.1, z, 8, bark]); }   // Stamm, oben gebogen
  const tx = x + 0.5 + lx, ty = y + 0.5 + ly;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + hv(10 + i) * 0.6, droop = 0.5 + hv(20 + i) * 0.6, up = i % 3 === 0;   // jeder dritte Wedel steht steiler nach oben
    for (let s = 1; s <= len; s++) boxes.push([tx + Math.cos(ang) * s * (up ? 0.14 : 0.2) - 0.11, ty + Math.sin(ang) * s * (up ? 0.14 : 0.2) - 0.11, 0.22 - s * 0.015, H + (up ? 6 : 3) * s - droop * s * s * (up ? 0.5 : 0.9), 4, leaf]);   // ueberlappend, zur Spitze schmaler
  }
  boxes.sort((a, b) => a[0] + a[1] - b[0] - b[1] || a[3] - b[3]);
  const x0 = Math.min(...boxes.map(b => b[0])), y0 = Math.min(...boxes.map(b => b[1])), x1 = Math.max(...boxes.map(b => b[0] + b[2])), y1 = Math.max(...boxes.map(b => b[1] + b[2]));   // Malflaeche fuer die Wedel; Grundflaeche nur der Stamm (grosse Grundflaechen machten die Tiefensortierung ~6x langsamer)
  return { x: x + 0.35, y: y + 0.35, w: 0.3, d: 0.3, h: H + 24, solid: false, box: { x: x0, y: y0, w: x1 - x0, d: y1 - y0, h: H + 24 }, draw(ctx) { for (const [bx, by, s, z, h, c] of boxes) isoBox(ctx, bx, by, s, s, Math.max(0, z), h, c); } };
};
// ---- Commercial Office (Nutzer-Fotos) ----
const CUBBY = (x, y) => {   // raumhohes Faecherregal (Nutzer-Foto) an der Wand (-y): dunkle Faecher in verschiedenen Groessen, helle Sperrholzkanten, fast alle leer; statt '='
  const ply = box3('#d8caa4', '#c4b48c', '#ae9e78'), q = i => hash(x * 17 + i, y * 5 + i * 3), F = y + 0.41;   // F: Vorderkante
  const rows = [0, 7, 14, 21, 28, 35, 42, 49].map((z, i) => z + (i && i < 7 ? Math.floor(q(i) * 3) - 1 : 0));
  return { x, y, w: 1, d: 0.45, h: 54, draw(ctx) {
    isoBox(ctx, x, y, 1, 0.45, 0, 52, { top: ply.top, left: tone('#1c1814').left, right: ply.right });   // Korpus, vorn dunkel = leere Faecher
    for (const z of rows) isoBox(ctx, x, F, 1, 0.04, z, 1.2, ply);                                        // Boeden
    for (let i = 0; i < 7; i++) {                                                                         // je Reihe 1-2 Trennwaende an anderer Stelle
      isoBox(ctx, x + 0.25 + q(i + 20) * 0.5, F, 0.04, 0.04, rows[i], rows[i + 1] - rows[i], ply);
      if (q(i + 30) < 0.3) isoBox(ctx, x + 0.12 + q(i + 40) * 0.2, F, 0.04, 0.04, rows[i], rows[i + 1] - rows[i], ply);
    }
    for (const px of [0, 0.95]) isoBox(ctx, x + px, F, 0.05, 0.04, 0, 52.5, box3('#e0d2ac', '#5a4e40', '#5a4e40'));   // Doppelpfosten zwischen den Elementen
    if (q(9) < 0.3) { const z = rows[1 + Math.floor(q(11) * 5)] + 1.2; isoBox(ctx, x + 0.1 + q(10) * 0.5, y + 0.15, 0.25, 0.25, z, 3, tone(q(12) < 0.5 ? '#a8c070' : '#b8a8c8')); }   // ein Ordner
  } };
};
const COPIER = (x, y) => ({ x: x + 0.15, y: y + 0.1, w: 0.7, d: 0.6, h: 30, draw(ctx) {   // Kopierer: hellgrau, Scanner oben, Ausgabefach seitlich; statt 'M'
  isoBox(ctx, x + 0.15, y + 0.1, 0.7, 0.6, 0, 18, box3('#d8d6d0', '#c4c2bc', '#aeaca6'));
  for (const z of [5, 11]) isoBox(ctx, x + 0.2, y + 0.7, 0.6, 0.01, z, 0.6, tone('#8a8882'));           // Papierfaecher
  isoBox(ctx, x + 0.18, y + 0.12, 0.64, 0.56, 18, 6, box3('#c8c6c0', '#b4b2ac', '#9e9c96'));          // Scanner
  isoBox(ctx, x + 0.2, y + 0.14, 0.6, 0.5, 24, 1.5, tone('#7a7a76'));                                 // Deckel
  isoBox(ctx, x + 0.85, y + 0.2, 0.1, 0.4, 14, 1, tone('#f2f2ee'));                                   // Ausgabefach
  isoBox(ctx, x + 0.6, y + 0.66, 0.15, 0.04, 21, 2, tone('#3a5a6a'));                                 // Display
} });
const CONSOLE = (x, y) => ({ x: x + 0.05, y: y + 0.15, w: 0.9, d: 0.6, h: 30, draw(ctx) {   // weisser Konsolentisch mit Schublade, oft eine Pflanze drauf; statt 'R'
  const wht = box3('#f2f0ea', '#dcdad4', '#c6c4be');
  for (const [px, py] of [[0.07, 0.17], [0.88, 0.17], [0.07, 0.7], [0.88, 0.7]]) isoBox(ctx, x + px, y + py, 0.05, 0.05, 0, 18, wht);
  isoBox(ctx, x + 0.12, y + 0.2, 0.76, 0.5, 4, 0.8, wht);                                             // Ablage unten
  isoBox(ctx, x + 0.05, y + 0.15, 0.9, 0.6, 18, 4, wht);                                              // Platte mit Schubladen
  for (const px of [0.2, 0.6]) isoBox(ctx, x + px, y + 0.75, 0.2, 0.01, 19.5, 0.8, tone('#6a6a66'));  // Griffe
  if (hash(x * 5, y * 11) < 0.6) {                                                                     // Pflanze im weissen Topf
    isoBox(ctx, x + 0.4, y + 0.35, 0.2, 0.2, 22, 4, wht);
    for (let i = 0; i < 5; i++) isoBox(ctx, x + 0.3 + hash(x + i, y) * 0.3, y + 0.25 + hash(y + i, x) * 0.3, 0.14, 0.14, 25 + i, 2, box3('#5a8a3a', '#4a7a30', '#3e6a28'));
  }
} });
const JUGS = (x, y) => {   // Wasserflaschen (Nutzer-Fotos): grosse, fast durchsichtige Gallonen mit blauem Deckel, 1-3 stehend oder eine umgekippt; statt '@'
  const jug = { top: 'rgba(200,212,222,0.8)', left: 'rgba(160,175,190,0.75)', right: 'rgba(125,140,158,0.75)' }, cap = box3('#2a64c8', '#2252a8', '#1c448c'), k = hash(x * 13, y * 7);
  if (k < 0.3) return { x: x + 0.2, y: y + 0.35, w: 0.6, d: 0.3, h: 8, draw(ctx) {
    isoBox(ctx, x + 0.2, y + 0.38, 0.48, 0.26, 0, 7, jug); isoBox(ctx, x + 0.68, y + 0.45, 0.08, 0.12, 2, 3, cap);
  } };
  const at = [[0.37, 0.37], [0.18, 0.2], [0.55, 0.5]].slice(0, k < 0.65 ? 1 : k < 0.88 ? 2 : 3).sort((a, b) => a[0] + a[1] - b[0] - b[1]);   // hintere zuerst
  return { x: x + 0.15, y: y + 0.15, w: 0.7, d: 0.7, h: 18, draw(ctx) {
    for (const [px, py] of at) {
      isoBox(ctx, x + px, y + py, 0.26, 0.26, 0, 12, jug);
      isoBox(ctx, x + px + 0.08, y + py + 0.08, 0.1, 0.1, 12, 2, jug);
      isoBox(ctx, x + px + 0.07, y + py + 0.07, 0.12, 0.12, 14, 2, cap);
    }
  } };
};
// Fenster zur Roten Stadt (Nutzer-Bilder): dunkles Panorama ueber die ganze Fensterreihe, Hochhaeuser mit warm leuchtenden Fenstern im roten Dunst.
// '!' vorn = leuchtet selbst (wallFaces dunkelt es nicht ab); statt Wandfenster 'K' im Commercial Office
const CITY = (u, z, sx, sy, n, seed) => {
  const X = u * n * 16;
  if (z < 15) return hash(sx, sy) < 0.25 ? '#2c2828' : '#262222';                         // Bruestung aus dunklem Beton
  if (z >= 47) return z < 50 ? '#0e0c0c' : '!' + (z === 50 || hash(sx, sy) < 0.15 ? '#8a1a14' : '#a8221a');   // Rahmen, darueber roter Leuchtbalken
  if (z < 17 || z > 44 || frac(X / 16) < 0.08) return '#0e0c0c';                          // schwarzer Fensterrahmen, Sprosse je Zelle
  if (z > 30 && z < 32 && frac(X / 5) < 0.85) return '!#1a0808';                          // Gelaender drueben an den Gebaeuden
  if (frac((X + seed * 40) / 37) < 0.09) return '!' + (hash(sx, sy) < 0.2 ? '#7a1410' : '#901a14');   // rote Pfeiler draussen
  const s = X / 9 + seed * 50, b = Math.floor(s), top = 30 + hash(b, 3) * 14;            // Gebaeude je 9 Einheiten, Hoehe zufaellig
  if (z < 24 && hash(Math.floor(X / 3), 77 + b) < 0.5 && hash(sx, sy) < 0.8) return '!' + (hash(sx >> 1, sy >> 1) < 0.3 ? '#c02018' : '#8a140e');   // rot angestrahlte Baeume
  if (z < top && frac(s) > 0.08) {
    const wx = Math.floor(X / 2.2), wz = Math.floor(z / 4);
    if (frac(X / 2.2) > 0.3 && z % 4 && hash(wx, wz + b * 9) < 0.5) return '!' + (frac(X / 0.7) < 0.3 ? '#5a1c14' : hash(wx + 7, wz) < 0.5 ? '#e07858' : '#f0a888');   // warm-rote Fenster mit Lamellen
    return '!' + (hash(sx, sy) < 0.2 ? '#3a0c0a' : '#2a0806');
  }
  return '!' + (hash(sx, sy) < 0.025 ? '#a8e0d8' : '#0c0404');                             // schwarzer Himmel mit Sternen
};
// Glasfront der Bueros zur Roten Stadt (Nutzer-Bilder): raumhoch, dunkle Pfosten je Kachel; draussen schwarze Hochhaeuser
// mit weissen Fensterbaendern ueber rot angestrahlten Baeumen. Bewusst anders als CITY (keine Bruestung, kein roter Balken)
const GLASS = (u, z, sx, sy, n, seed) => {
  const X = u * n * 16, f = frac(X / 16);
  if (z < 4 || z > 52) return '#1a0808';                                                   // Rahmen unten und oben
  if (f < 0.1 || f > 0.94) return f < 0.03 ? '#2e1212' : '#160808';                     // dunkle Pfosten je Kachel (Nutzer)
  const b = Math.floor(X / 11 + seed * 30), top = 30 + hash(b, 5) * 20;                    // Hochhaus je 11 Einheiten
  if (z < 20 + hash(Math.floor(X / 4), b) * 6) {                                           // Baeume, rot angestrahlt
    if (hash(Math.floor(X), 3) < 0.06) return '!#d8c0b8';                                  // heller Stamm
    return '!' + (hash(sx, sy) < 0.3 ? '#c42018' : hash(sx, sy) < 0.6 ? '#8a120c' : '#5a0a06');
  }
  if (z < top && frac(X / 11 + seed * 30) > 0.06) {
    if (Math.floor(z / 3) % 2 && hash(Math.floor(X / 3), Math.floor(z / 3) + b * 7) < 0.55) return '!' + (hash(sx, sy) < 0.3 ? '#d8ccb0' : '#f2ead4');   // weisse Fensterbaender
    return '!#120606';
  }
  return '!' + (hash(sx, sy) < 0.015 ? '#e8e0d8' : '#070202');                              // schwarzer Himmel, wenige Sterne
};
// Rotes Draussen (Nutzer-Fotos): hohe graue Strassenlaterne, Ausleger zur Strasse, weisse Leuchte, statt Laterne '/'
const STREETLAMP = (x, y) => {
  const dir = [[0, 1], [0, -1], [1, 0], [-1, 0]].find(([a, b]) => zoneAt(x + 2 * a, y + 2 * b).floor === 'bstrasse') ?? [0, 1], pole = box3('#6a6a6c', '#58585a', '#48484a');
  return { x: x + 0.4, y: y + 0.4, w: 0.2, d: 0.2, h: 100, draw(ctx) {
    isoBox(ctx, x + 0.44, y + 0.44, 0.12, 0.12, 0, 90, pole);
    for (let i = 1; i <= 6; i++) isoBox(ctx, x + 0.46 + dir[0] * i * 0.15, y + 0.46 + dir[1] * i * 0.15, 0.08, 0.08, 88, 2, pole);   // Ausleger
    isoBox(ctx, x + 0.4 + dir[0] * 0.95, y + 0.4 + dir[1] * 0.95, 0.2, 0.2, 85, 3, box3('#fffaf0', '#f0ece0', '#e4e0d4'));   // Leuchte
  } };
};
// Rotes Draussen (Nutzer-Foto): schwarzer Briefkasten mit gewoelbtem Deckel auf vier Beinen, statt Wasserspender 'w'
const MAILBOX = (x, y) => ({ x: x + 0.3, y: y + 0.3, w: 0.4, d: 0.4, h: 22, draw(ctx) {
  const blk = box3('#2a2a2e', '#202024', '#18181c');
  for (const [px, py] of [[0.32, 0.32], [0.62, 0.32], [0.32, 0.62], [0.62, 0.62]]) isoBox(ctx, x + px, y + py, 0.05, 0.05, 0, 4, blk);
  isoBox(ctx, x + 0.3, y + 0.3, 0.4, 0.4, 4, 14, blk);
  isoBox(ctx, x + 0.33, y + 0.33, 0.34, 0.34, 18, 3, blk);   // Rundung oben
} });
// Rotes Draussen: roter Hydrant am Bordstein, statt Muelleimer 'u'
// Kelowna Branch (Nutzer-Liste): Zonen-Varianten bestehender Zeichen ('@' Puppe, 'm' Steuerrad, 's' Garderobe, 'h' Kiste, 'b' Palette, '!' Tuer)
const WOOD = box3('#a8784a', '#8a5f38', '#704c2c'), PALE = box3('#c8a874', '#ae905e', '#94784c');
const KEL = {
  '@': (x, y) => ({ x: x + 0.3, y: y + 0.3, w: 0.4, d: 0.4, h: 47, draw(ctx) {   // Schaufensterpuppe: weisser Gips, Staender
    const skin = tone('#ece4d4');
    isoBox(ctx, x + 0.35, y + 0.35, 0.3, 0.3, 0, 1, tone('#3a3836'));
    isoBox(ctx, x + 0.48, y + 0.48, 0.04, 0.04, 1, 6, tone('#7a7a78'));
    isoBox(ctx, x + 0.4, y + 0.45, 0.08, 0.1, 6, 17, skin); isoBox(ctx, x + 0.52, y + 0.45, 0.08, 0.1, 6, 17, skin);   // Beine
    isoBox(ctx, x + 0.38, y + 0.42, 0.24, 0.16, 23, 14, skin);                                                       // Rumpf
    isoBox(ctx, x + 0.33, y + 0.46, 0.05, 0.08, 24, 12, skin); isoBox(ctx, x + 0.62, y + 0.46, 0.05, 0.08, 24, 12, skin);   // Arme
    isoBox(ctx, x + 0.47, y + 0.47, 0.06, 0.06, 37, 2, skin); isoBox(ctx, x + 0.43, y + 0.43, 0.14, 0.14, 39, 8, skin);     // Hals, Kopf
  } }),
  m: (x, y) => {   // Schiffs-Steuerrad an der Wand (Nutzer-Foto): dunkles Holz, Kranz, 8 Speichen mit Griffen; an der -y-Wand, sonst an der -x-Wand; blockiert nichts
    const up = isWall(x, y - 1), wd = tone('#6e3c1c'), dk = tone('#4a2812');
    return { ...(up ? { x: x + 0.15, y, w: 0.7, d: 0.06 } : { x, y: y + 0.15, w: 0.06, d: 0.7 }), h: 50, solid: false, draw(ctx) {
      const Z = 34;   // Mitte des Rads; ein Holzstueck je Punkt auf Kranz/Speiche (Winkel a, Abstand rr in Kacheln; 1 Kachel sieht so breit aus wie 16 z)
      const dot = (a, rr, s, c) => up ? isoBox(ctx, x + 0.5 + Math.cos(a) * rr - s / 2, y, s, 0.05, Z + Math.sin(a) * rr * 16 - s * 8, s * 16, c) : isoBox(ctx, x, y + 0.5 - Math.cos(a) * rr - s / 2, 0.05, s, Z + Math.sin(a) * rr * 16 - s * 8, s * 16, c);
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; for (let r = 0.06; r < 0.36; r += 0.04) dot(a, r, 0.05, wd); dot(a, 0.44, 0.08, dk); }   // Speichen bis ueber den Kranz = Griffe
      for (let i = 0; i < 40; i++) dot(i * Math.PI / 20, 0.33, 0.07, wd);   // Kranz
      dot(0, 0, 0.14, dk);   // Nabe
    } };
  },
  s: (x, y) => ({ x: x + 0.3, y: y + 0.3, w: 0.4, d: 0.4, h: 52, draw(ctx) {   // Garderobe: Holzstaender mit Haken, ein, zwei Maentel
    isoBox(ctx, x + 0.3, y + 0.46, 0.4, 0.08, 0, 2, WOOD); isoBox(ctx, x + 0.46, y + 0.3, 0.08, 0.4, 0, 2, WOOD);
    isoBox(ctx, x + 0.47, y + 0.47, 0.06, 0.06, 2, 48, WOOD);
    isoBox(ctx, x + 0.36, y + 0.48, 0.28, 0.04, 46, 2, WOOD);
    const k = hash(x * 5, y * 9);
    if (k < 0.7) isoBox(ctx, x + 0.32, y + 0.52, 0.18, 0.12, 24, 21, tone(k < 0.35 ? '#4a3a2c' : '#2e3442'));
    if (k > 0.4) isoBox(ctx, x + 0.52, y + 0.52, 0.16, 0.1, 30, 15, tone('#7a6a52'));
  } }),
  h: (x, y) => { const k = hash(x * 3, y * 7), t = k < 0.3 ? 2 : 1; return { x: x + 0.12, y: y + 0.12, w: 0.76, d: 0.76, h: 18 * t, draw(ctx) {   // Holzkiste, manchmal zwei uebereinander
    for (let i = 0; i < t; i++) {
      const s = i * 0.08, z = i * 18;
      isoBox(ctx, x + 0.12 + s, y + 0.12 + s, 0.76 - s * 2, 0.76 - s * 2, z, 17, PALE);
      for (const zz of [z + 2, z + 14]) isoBox(ctx, x + 0.11 + s, y + 0.87 - s, 0.78 - s * 2, 0.01, zz, 2, WOOD);   // Latten vorn
    }
  } }; },
  b: (x, y) => ({ x: x + 0.05, y: y + 0.1, w: 0.9, d: 0.8, h: 6, draw(ctx) {   // Lagerpalette: drei Kufen, Deckbretter
    for (const a of [0.1, 0.46, 0.82]) isoBox(ctx, x + 0.05, y + a, 0.9, 0.08, 0, 3, WOOD);
    for (let i = 0; i < 5; i++) isoBox(ctx, x + 0.05 + i * 0.19, y + 0.1, 0.14, 0.8, 3, 1, PALE);
  } }),
  '!': (x, y) => ({ x: x + 0.2, y, w: 0.6, d: 0.03, h: 46, draw(ctx) {   // helle geschlossene Tuer, selten mit vielen Griffen
    isoBox(ctx, x + 0.17, y, 0.66, 0.02, 0, 46, tone('#bdb284'));
    isoBox(ctx, x + 0.2, y, 0.6, 0.03, 0, 44, tone('#e4dcc0'));
    const many = hash(x * 11, y * 13) < 0.3;
    for (const [u, z] of many ? [[0.66, 20], [0.28, 30], [0.66, 34], [0.45, 12], [0.3, 22], [0.6, 8]] : [[0.66, 20]]) isoBox(ctx, x + u, y + 0.03, 0.06, 0.02, z, 1, tone('#a8a8a2'));
  } }),
};
const HYDRANT = (x, y) => ({ x: x + 0.35, y: y + 0.35, w: 0.3, d: 0.3, h: 16, draw(ctx) {
  const red = box3('#c03028', '#a0261f', '#861e19');
  isoBox(ctx, x + 0.37, y + 0.37, 0.26, 0.26, 0, 2, red);
  isoBox(ctx, x + 0.4, y + 0.4, 0.2, 0.2, 2, 10, red);
  isoBox(ctx, x + 0.3, y + 0.45, 0.4, 0.1, 7, 3, red);   // Anschluesse seitlich
  isoBox(ctx, x + 0.42, y + 0.42, 0.16, 0.16, 12, 3, box3('#d8c050', '#b8a440', '#9a8834'));
} });
const FURNITURE = {
  D: (x, y) => {                                             // Tuerblatt: zu in der Wandmitte, schwenkt beim Naehern weg von der Figur auf
    const alongX = isWall(x - 1, y) || isWall(x + 1, y);
    const H = alongX ? { x: x + 0.1, y: y + 0.85 } : { x: x + 0.85, y: y + 0.1 };   // Angel, Blatt fast buendig mit der Vorderseite
    const L = 0.8, T = 0.05, z0 = 1, z1 = DOOR_H - 2;
    const tip = a => (alongX ? { x: H.x + L * Math.cos(a), y: H.y + L * Math.sin(a) } : { x: H.x + L * Math.sin(a), y: H.y + L * Math.cos(a) });
    // Blattflaeche: Rahmen, Sichtfenster oben, Klinke am freien Ende; u = 0 an der Angel
    const haus = biomeAt(x, y) === 'bhaus', schule = biomeAt(x, y) === 'bschule';   // Haushalt-Backrooms: dunkle Holztuer mit diagonaler Maserung, ohne Fenster
    const leaf = (u, z, sx, sy) => {
      if (haus) {
        if (z < 2 || z >= z1 - 1 || u < 0.05 || u > 0.95) return '#4e3420';
        if (z >= 19 && z <= 20 && u > 0.76 && u < 0.9) return '#b8b8b4';
        return frac(u * 0.9 + z / 26) < 0.5 ? '#6a472a' : '#5c3d24';
      }
      if (schule) {   // Klassenzimmer (Nutzer-Foto): rotbraune Tuer, schmales Fenster, silberne Klinke
        if (z < 2 || z >= z1 - 1 || u < 0.05 || u > 0.95) return '#4a1c16';
        if (z > 26 && z < 40 && u > 0.38 && u < 0.5) return z === 27 || z === 39 || u < 0.4 || u > 0.48 ? '#4a1c16' : '#2a3234';
        if (z >= 20 && z <= 21 && u > 0.78 && u < 0.92) return '#c8c8c4';
        return hash(sx, sy) < 0.1 ? '#5e241d' : '#6a2a22';
      }
      if (biomeAt(x, y) === 'bwartung') {   // Wartungs-Zone (GMod-Karte): dunkelgraue Stahltuer, Klinke, Beschlag
        if (z < 2 || z >= z1 - 1 || u < 0.05 || u > 0.95) return '#3c3e3c';
        if (z >= 20 && z <= 22 && u > 0.78 && u < 0.9) return '#b8b8b0';
        return hash(sx, sy) < 0.15 ? '#4c4e4c' : '#555755';
      }
      if (z < 2 || z >= z1 - 1 || u < 0.05 || u > 0.95) return '#7a5c3c';
      if (z > 30 && z < 39 && u > 0.35 && u < 0.65) return z === 31 || z === 38 || u < 0.38 || u > 0.62 ? '#7a5c3c' : '#6f8a92';
      if (z >= 20 && z <= 21 && u > 0.8 && u < 0.9) return '#c8c4b8';
      return hash(sx, sy) < 0.1 ? '#94724e' : '#a07c56';
    };
    // Senkrechte Platte A->B; u laeuft linear mit der Bildschirm-x (gilt fuer jede senkrechte Ebene)
    const panel = (ctx, A, B, f) => {
      const a = toScreen(A.x, A.y), b = toScreen(B.x, B.y);
      fillConvex(ctx, [toScreen(A.x, A.y, z0), toScreen(B.x, B.y, z0), toScreen(B.x, B.y, z1), toScreen(A.x, A.y, z1)], (sx, sy) => {
        const u = Math.abs(b.x - a.x) < 1 ? 0.5 : Math.min(1, Math.max(0, (sx + 0.5 - a.x) / (b.x - a.x)));
        return shade(leaf(u, Math.floor((a.y + (b.y - a.y) * u - sy - 0.5) / S), sx, sy), f);
      });
    };
    const edge = '#5e4630', area = alongX ? { x, y: y - 0.4, w: 1, d: 1.8, h: DOOR_H } : { x: x - 0.4, y, w: 1.8, d: 1, h: DOOR_H };   // Sprite deckt alle Winkel ab
    const frames = new Map(), dark = zoneAt(x, y).lamps ? Math.round(Math.max(0, Math.min(0.92, 1 - lightAt(x + 0.5, y + 0.5))) * 25) / 25 : 0;   // wie litObj, aber jetzt berechnen: Bilder entstehen spaeter beim Schwenk
    const o = { h: DOOR_H, open: 0, dir: 1 };
    o.step = (people, dt) => {
      const p = people.find(p => Math.hypot(p.x - x - 0.5, p.y - y - 0.5) < 1.5), near = !!p;
      if (near && o.open === 0) o.dir = (alongX ? p.y > y + 0.5 : p.x > x + 0.5) ? -1 : 1;
      o.open = Math.min(1, Math.max(0, o.open + (near ? 3 : -2) * dt));
      const key = Math.round(o.dir * o.open * o.open * (3 - 2 * o.open) * 40);   // smoothstep, 40 Stufen je Richtung
      const a = key / 40 * Math.PI / 2, E = tip(a);
      const n = alongX ? { x: -Math.sin(a) * T, y: Math.cos(a) * T } : { x: Math.cos(a) * T, y: -Math.sin(a) * T };
      const H2 = { x: H.x + n.x, y: H.y + n.y }, E2 = { x: E.x + n.x, y: E.y + n.y };
      if (!frames.has(key)) frames.set(key, sprite(area, ctx => {
        const f = 0.84 + 0.16 * Math.abs(E.x - H.x) / L;     // +y-Seiten heller als +x-Seiten, wie bei isoBox
        const [back, fore] = [[H, E], [H2, E2]].sort((p, q) => p[0].x + p[0].y + p[1].x + p[1].y - q[0].x - q[0].y - q[1].x - q[1].y);
        panel(ctx, ...back, f * 0.9);
        fillConvex(ctx, [toScreen(H.x, H.y, z1), toScreen(E.x, E.y, z1), toScreen(E2.x, E2.y, z1), toScreen(H2.x, H2.y, z1)], edge);
        fillConvex(ctx, [toScreen(E.x, E.y, z0), toScreen(E2.x, E2.y, z0), toScreen(E2.x, E2.y, z1), toScreen(E.x, E.y, z1)], edge);
        panel(ctx, ...fore, f);
      }));
      if (dark && !frames.get(key).dimmed) { const s = frames.get(key); frames.set(key, { ...s, canvas: tinted(s.canvas, `rgba(8,8,14,${dark})`), dimmed: true }); }   // im Dunkeln wie die Moebel
      const xs = [H.x, E.x, H2.x, E2.x], ys = [H.y, E.y, H2.y, E2.y];
      Object.assign(o, frames.get(key), { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys) });
      o.solid = key === 0 || Math.abs(key) === 40;           // waehrend des Schwenks nicht fest, sonst klemmt die Figur
    };
    o.step([], 0);
    return o;
  },
  d: (x, y) => ({                                            // Schreibtisch mit Roehrenmonitor und Schubladen-Container
    x: x + 0.05, y: y + 0.15, w: 0.9, d: 0.6, h: 36, draw(ctx) {
      const lv = lvAt(x, y), mon = lv === 1 ? yellowed : lv === 3 ? sleek : beige;
      isoBox(ctx, x + 0.08, y + 0.18, 0.06, 0.54, 0, 15, grey);
      if (lv === 1) isoBox(ctx, x + 0.62, y + 0.22, 0.28, 0.46, 0, 15, cardboard);   // Karton statt Schubladen
      else isoBox(ctx, x + 0.6, y + 0.18, 0.32, 0.54, 0, 15, {
        ...beige, left: front(beige.left, x + 0.6, 0.32, y + 0.72, (u, z) => (z === 5 || z === 10 ? '#8a8270' : (z === 3 || z === 8 || z === 13) && Math.abs(u - 0.5) < 0.15 ? '#6a6355' : undefined)),
      });
      isoBox(ctx, x + 0.05, y + 0.15, 0.9, 0.6, 15, 2, lv === 1 ? wood : laminate);
      if (lv > 1) isoBox(ctx, x + 0.12, y + 0.24, 0.08, 0.08, 17, 4, box3('#c8584a', '#a84638', '#8e3a2e'));   // Kaffeebecher
      isoBox(ctx, x + 0.25, y + 0.2, 0.5, 0.36, 17, 9, {
        ...mon, left: front(mon.left, x + 0.25, 0.5, y + 0.56, (u, z) => (u > 0.14 && u < 0.86 && z > 18 && z < 24 ? '#1f2824' : undefined)),
      });
      isoBox(ctx, x + 0.32, y + 0.58, 0.36, 0.12, 17, 1, mon);
      if (lv > 1) isoBox(ctx, x + 0.78, y + 0.25, 0.13, 0.2, 17, 2, { top: '#ece8dc', left: '#d6d1c4', right: '#c4bfb2' });
      if (lv === 3) { lamp(ctx, x + 0.84, y + 0.3, 17); pot(ctx, x + 0.1, y + 0.55, 17); }
    },
    animate(ctx, t) {                                        // PC an, solange jemand am Platz arbeitet: blau mit weissen Textzeilen
      const u = this.spot?.usedBy, k = u?.task;
      if (!k || k.spot !== this.spot || k.i < k.path.length) return;
      const Yf = y + 0.56, x0 = x + 0.32, x1 = x + 0.68, scroll = Math.floor(t * 1.5);
      fillConvex(ctx, [toScreen(x0, Yf, 19), toScreen(x1, Yf, 19), toScreen(x1, Yf, 24), toScreen(x0, Yf, 24)], (sx, sy) => {
        const f = onFaceY(sx + 0.5, sy + 0.5, Yf), row = Math.floor((24 - f.z) / 1.4), q = (f.x - x0) / (x1 - x0);
        const text = q > 0.08 && row % 2 === 0 && q < 0.15 + 0.75 * hash(row + scroll, x * 31 + y);   // Zeilen unterschiedlicher Laenge, laufen nach oben
        return text ? '#e8eef8' : '#2a52b8';
      });
    },
  }),
  c: (x, y) => {                                             // Buerostuhl mit Sternfuss und Armlehnen, blickt zum Tisch (chairFace)
    const T = turn(x, y, chairFace(x, y)), box = (ctx, px, py, w, d, z, h, c) => isoBox(ctx, ...T(px, py, w, d), z, h, c);
    return {
      x: x + 0.25, y: y + 0.25, w: 0.5, d: 0.5, h: 22, draw(ctx) {
        const lv = lvAt(x, y);
        if (lv === 1) {                                      // alt: Holzhocker ohne Lehne
          for (const [px, py] of [[0.32, 0.2], [0.64, 0.2], [0.32, 0.5], [0.64, 0.5]]) isoBox(ctx, x + px, y + py, 0.05, 0.05, 0, 9, wood);
          isoBox(ctx, x + 0.3, y + 0.18, 0.4, 0.4, 9, 2, wood);
          return;
        }
        const seat = lv === 3 ? box3('#6a3a2a', '#5a2e22', '#4a261c') : seatDark;   // modern: Lederbezug
        box(ctx, 0.27, 0.42, 0.46, 0.06, 0, 1, seat);
        box(ctx, 0.47, 0.22, 0.06, 0.46, 0, 1, seat);
        box(ctx, 0.47, 0.42, 0.06, 0.06, 1, 7, grey);
        box(ctx, 0.3, 0.25, 0.4, 0.4, 8, 2, seat);
        for (const ax of [0.28, 0.68]) box(ctx, ax, 0.32, 0.04, 0.26, 10, 5, seat);
        box(ctx, 0.3, 0.6, 0.4, 0.06, 10, 11, seat);         // Lehne hinten (+y im Grundbild)
      },
    };
  },
  k: (x, y) => ({                                            // Aktenschrank: Fugen, Griffe, Etikettenhalter
    x: x + 0.15, y: y + 0.2, w: 0.7, d: 0.55, h: 30, draw(ctx) {
      const gal = biomeAt(x, y) === 'bgalerie', body = gal ? box3('#c4c6c8', '#a8aaac', '#929496') : beige;   // Galerie: grau wie auf den Nutzer-Bildern
      isoBox(ctx, x + 0.15, y + 0.2, 0.7, 0.55, 0, 30, {
        ...body, left: front(body.left, x + 0.15, 0.7, y + 0.75, (u, z) => {
          const r = z % 10, m = Math.abs(u - 0.5);
          return r === 0 ? '#8a8270' : r === 5 && m < 0.12 ? '#6a6355' : r >= 7 && r <= 8 && m < 0.08 ? '#ece8dc' : undefined;
        }),
      });
    },
  }),
  p: (x, y) => {                                             // Kabinen-Trennwand, Richtung nach Nachbarn; im Roten Draussen ein weisser Lattenzaun
    const alongX = at(x - 1, y) === 'p' || at(x + 1, y) === 'p';
    const b = alongX ? { x, y: y + 0.44, w: 1, d: 0.12 } : { x: x + 0.44, y, w: 0.12, d: 1 };
    if (biomeAt(x, y) === 'bkelowna') return { ...b, h: 22, draw: ctx => { isoBox(ctx, b.x, b.y, b.w, b.d, 0, 20, box3(KEL_COLOR.wall, shade(KEL_COLOR.wall, 0.95), shade(KEL_COLOR.wall, 0.87))); isoBox(ctx, b.x - (alongX ? 0 : 0.02), b.y - (alongX ? 0.02 : 0), b.w + (alongX ? 0 : 0.04), b.d + (alongX ? 0.04 : 0), 20, 2, WOOD); } };   // Kelowna: halbhohe Bruestung mit Holzleiste
    if (zoneAt(x, y).red) return { ...b, h: 16, draw: ctx => { const wt = box3('#ece6da', '#d4cec2', '#bcb6aa'); for (let i = 0; i < 4; i++) isoBox(ctx, b.x + (alongX ? i * 0.25 + 0.08 : 0), b.y + (alongX ? 0 : i * 0.25 + 0.08), alongX ? 0.1 : b.w, alongX ? b.d : 0.1, 0, 14, wt); isoBox(ctx, b.x, b.y, b.w, b.d, 8, 2, wt); } };
    return { ...b, h: 30, draw: ctx => { isoBox(ctx, b.x, b.y, b.w, b.d, 0, 28, fabric); isoBox(ctx, b.x, b.y, b.w, b.d, 28, 2, grey); } };
  },
  b: (x, y) => biomeAt(x, y) === 'bkelowna' ? KEL.b(x, y) : ({                                          // Laborbank mit Geraet
    x: x + 0.05, y: y + 0.1, w: 0.9, d: 0.75, h: 34, draw(ctx) {
      isoBox(ctx, x + 0.05, y + 0.1, 0.9, 0.75, 0, 15, {
        ...white, left: front(white.left, x + 0.05, 0.9, y + 0.85, (u, z) => (Math.abs(u - 0.5) < 0.01 || z === 14 ? '#9a978e' : z === 10 && Math.abs(u - 0.5) < 0.06 ? '#6a675f' : undefined)),
      });
      const lv = lvAt(x, y);
      isoBox(ctx, x + 0.03, y + 0.08, 0.94, 0.79, 15, 2, lv === 1 ? wood : box3('#2f3a36', '#26302c', '#1f2724'));   // dunkle Laborplatte (alt: Holz)
      const r = lv === 1 ? 1 : lv === 3 ? 0 : hash(x * 3, y * 5);   // alt: nur Glaswaren, modern: immer Mikroskop + Analysegeraet
      if (lv === 3) {
        isoBox(ctx, x + 0.08, y + 0.5, 0.3, 0.3, 17, 10, box3('#e8e6de', '#cfccc2', '#b6b3a9'));
        isoBox(ctx, x + 0.12, y + 0.78, 0.22, 0.02, 21, 4, box3('#40d060', '#38b854', '#30a048'));   // gruene Anzeige
      }
      if (r < 0.4) {                                         // Mikroskop
        isoBox(ctx, x + 0.3, y + 0.3, 0.25, 0.25, 17, 2, grey);
        isoBox(ctx, x + 0.38, y + 0.33, 0.08, 0.08, 19, 12, grey);
        isoBox(ctx, x + 0.33, y + 0.36, 0.2, 0.12, 27, 4, white);
      } else if (r < 0.75) {
        isoBox(ctx, x + 0.25, y + 0.3, 0.4, 0.35, 17, 8, box3('#c0442f', '#a83a28', '#8e3122'));  // rotes Geraet
      }
      for (const [bx, by] of [[0.72, 0.25], [0.78, 0.55]]) isoBox(ctx, x + bx, y + by, 0.1, 0.1, 17, 6, { top: 'rgba(200,230,240,0.6)', left: 'rgba(170,210,225,0.55)', right: 'rgba(140,180,195,0.55)' });
    },
  }),
  t: (x, y) => {                                             // Konferenztisch, setzt sich aus Zellen zusammen
    const L = at(x - 1, y) === 't', R = at(x + 1, y) === 't', U = at(x, y - 1) === 't', D = at(x, y + 1) === 't', sch = biomeAt(x, y) === 'bschule';
    const b = { x: x + (L ? 0 : 0.1), y: y + (U ? 0 : 0.1) };
    b.w = x + (R ? 1 : 0.9) - b.x; b.d = y + (D ? 1 : 0.9) - b.y;
    return {
      ...b, h: 16, draw(ctx) {
        for (const [lx, ly, ok] of [[b.x, b.y, !L && !U], [b.x + b.w - 0.08, b.y, !R && !U], [b.x, b.y + b.d - 0.08, !L && !D], [b.x + b.w - 0.08, b.y + b.d - 0.08, !R && !D]]) {
          if (ok) isoBox(ctx, lx, ly, 0.08, 0.08, 0, 14, sch ? plyWood : grey);
        }
        isoBox(ctx, b.x, b.y, b.w, b.d, 14, 2, sch ? white : darkWood);   // Klassenzimmer (Nutzer-Foto): weisse Platte auf Sperrholz
      },
    };
  },
  r: (x, y) => ({                                            // kleiner Besprechungstisch
    x: x + 0.15, y: y + 0.15, w: 0.7, d: 0.7, h: 16, draw(ctx) {
      const lv = lvAt(x, y);
      if (lv === 1) { isoBox(ctx, x + 0.18, y + 0.18, 0.64, 0.64, 0, 14, cardboard); return; }   // alt: Kiste als Tisch
      isoBox(ctx, x + 0.45, y + 0.45, 0.1, 0.1, 0, 14, grey);
      isoBox(ctx, x + 0.15, y + 0.15, 0.7, 0.7, 14, 2, lv === 3 ? darkWood : white);
      if (lv === 3) { isoBox(ctx, x + 0.3, y + 0.3, 0.08, 0.08, 16, 4, white); isoBox(ctx, x + 0.6, y + 0.55, 0.08, 0.08, 16, 4, white); }   // Tassen
    },
  }),
  m: (x, y) => biomeAt(x, y) === 'bkelowna' ? KEL.m(x, y) : ({                                          // Ueberwachungskonsole
    x: x + 0.05, y: y + 0.05, w: 0.9, d: 0.65, h: 32, draw(ctx) {
      isoBox(ctx, x + 0.05, y + 0.05, 0.9, 0.65, 0, 15, {
        ...box3('#a9a598', '#949083', '#7e7a6f'),
        top: (sx, sy) => { const r = hash(sx, sy); return r < 0.03 ? '#d04030' : r < 0.06 ? '#40b050' : r < 0.08 ? '#e0c040' : '#8d8a80'; },
        left: front(box3('#a9a598', '#949083', '#7e7a6f').left, x + 0.05, 0.9, y + 0.7, (u, z) => {   // Tasterreihen vorn
          if (z === 12 || z === 9) return Math.floor(u * 24) % 3 === 0 ? (z === 12 ? '#d04030' : '#40b050') : '#6e6a60';
          return Math.abs(u - 0.5) < 0.01 ? '#6e6a60' : undefined;
        }),
      });
      isoBox(ctx, x + 0.25, y + 0.56, 0.5, 0.1, 15, 1, box3('#d8d2c0', '#b8b2a0', '#a09a88'));   // Tastatur
      isoBox(ctx, x + 0.2, y + 0.1, 0.6, 0.4, 15, 11, {
        ...beige, left: front(beige.left, x + 0.2, 0.6, y + 0.5, (u, z, sx, sy) => (u > 0.12 && u < 0.88 && z > 16 && z < 24 ? (sy % 2 ? '#2e5a3c' : '#3a6e4a') : undefined)),
      });
    },
  }),
  s: (x, y) => biomeAt(x, y) === 'bkelowna' ? KEL.s(x, y) : ({                                          // Staender mit gelben Schutzanzuegen
    x: x + 0.05, y: y + 0.3, w: 0.9, d: 0.3, h: 46, draw(ctx) {
      const lv = lvAt(x, y);
      for (const px of [0.05, 0.89]) isoBox(ctx, x + px, y + 0.42, 0.06, 0.06, 0, 44, lv === 1 ? wood : grey);
      isoBox(ctx, x + 0.05, y + 0.42, 0.9, 0.06, 42, 2, lv === 1 ? wood : grey);
      if (lv === 3) for (const hx of [0.2, 0.58]) isoBox(ctx, x + hx, y + 0.36, 0.2, 0.18, 44, 6, box3('#e8e6de', '#cfccc2', '#b6b3a9'));   // Helme oben
      for (const sxo of lv === 1 ? [0.33] : [0.14, 0.52]) {   // alt: nur ein Anzug
        const sx0 = x + sxo;
        isoBox(ctx, sx0, y + 0.32, 0.34, 0.26, 10, 31, {
          ...yellow, left: front(yellow.left, sx0, 0.34, y + 0.58, (u, z) => (z > 32 && z < 38 && u > 0.25 && u < 0.75 ? '#3a3e40' : undefined)),  // Visier
        });
      }
    },
  }),
  h: (x, y) => biomeAt(x, y) === 'bkelowna' ? KEL.h(x, y) : ({                                          // Metallregal mit Masken und Kisten
    x: x + 0.05, y: y + 0.1, w: 0.9, d: 0.45, h: 42, draw(ctx) {
      const lv = lvAt(x, y), mat = lv === 1 ? wood : lv === 3 ? box3('#d07a2a', '#b86a22', '#9a581c') : grey;   // alt: Holz, modern: orange Schwerlast
      for (const [px, py] of [[0.05, 0.1], [0.89, 0.1], [0.05, 0.49], [0.89, 0.49]]) isoBox(ctx, x + px, y + py, 0.06, 0.06, 0, lv === 1 ? 28 : 40, mat);
      for (let i = 0; i < (lv === 1 ? 3 : 4); i++) {
        const z = 2 + i * 12;
        isoBox(ctx, x + 0.05, y + 0.1, 0.9, 0.45, z, 1, i ? grey : mat);
        for (let j = 0; j < 3; j++) {
          const r = hash(x * 7 + j, y * 11 + i);
          if (r < 0.25 || i > 0) continue;                    // Kisten nur unten
          isoBox(ctx, x + 0.1 + j * 0.28, y + 0.18, 0.22, 0.28, z + 1, r < 0.6 ? 5 : 8, r < 0.6 ? box3('#4a4e50', '#3a3e40', '#303436') : cardboard);
        }
      }
    },
  }),
  // ---- Haushalt-Backrooms (Nutzer-Fotos) ----
  S: (x, y) => {                                             // graues Ecksofa, Zelle fuer Zelle: Lehne an der Wand (-y), Liege (Sofa darueber) ohne Lehne
    const chaise = at(x, y - 1) === 'S', l = !chaise && at(x - 1, y) !== 'S', rt = !chaise && at(x + 1, y) !== 'S';
    return {
      x, y: y + (chaise ? 0 : 0.1), w: 1, d: chaise ? 0.9 : 0.8, h: 16, draw(ctx) {
        const cloth = box3('#8e8e88', '#7a7a74', '#66665f', 0.12);
        isoBox(ctx, x + 0.02, y + 0.05, 0.96, chaise ? 0.85 : 0.85, 0, 2, box3('#5e5e58', '#4e4e48', '#40403b'));   // Sockel
        isoBox(ctx, x + 0.02, y + (chaise ? 0 : 0.1), 0.96, chaise ? 0.88 : 0.78, 2, 6, cloth);                         // Polster
        if (!chaise) isoBox(ctx, x + 0.02, y + 0.1, 0.96, 0.24, 8, 8, cloth);                                       // Rueckenkissen
        if (l) isoBox(ctx, x + 0.02, y + 0.1, 0.16, 0.78, 8, 5, cloth);
        if (rt) isoBox(ctx, x + 0.82, y + 0.1, 0.16, 0.78, 8, 5, cloth);
      },
    };
  },
  Q: (x, y) => {                                             // Kuechenzeile: weisser Unterschrank, dunkle Platte, Oberschrank oder Abzugshaube an der Wand
    const back = isWall(x, y - 1) ? 'y' : 'x', hood = hash(x, y) < 0.25;
    const cab = box3('#e6e4dc', '#d0cec6', '#bcbab2', 0.06), counter = box3('#3a332c', '#2e2823', '#25201c', 0.05);
    const [bx, by, bw, bd] = back === 'y' ? [0.02, 0.05, 0.96, 0.62] : [0.05, 0.02, 0.62, 0.96];
    const [ux, uy, uw, ud] = back === 'y' ? [0.02, 0.02, 0.96, 0.34] : [0.02, 0.02, 0.34, 0.96];
    return {
      x: x + bx, y: y + by, w: bw, d: bd, h: 40, draw(ctx) {
        isoBox(ctx, x + bx, y + by, bw, bd, 0, 15, cab);
        isoBox(ctx, x + bx - 0.01, y + by - 0.01, bw + 0.02, bd + 0.03, 15, 1.5, counter);
        if (hood) isoBox(ctx, x + ux + (back === 'y' ? 0.25 : 0), y + uy + (back === 'x' ? 0.25 : 0), back === 'y' ? 0.46 : uw, back === 'x' ? 0.46 : ud, 27, 6, box3('#b4b6b8', '#9a9c9e', '#828486'));
        else isoBox(ctx, x + ux, y + uy, uw, ud, 27, 11, cab);
      },
    };
  },
  R: (x, y) => biomeAt(x, y) === 'bcomm' ? CONSOLE(x, y) : ({   // kleiner dunkler Holztisch
    x: x + 0.2, y: y + 0.2, w: 0.6, d: 0.6, h: 15, draw(ctx) {
      const wd = box3('#4a3424', '#3c2a1d', '#302218');
      for (const [px, py] of [[0.22, 0.22], [0.72, 0.22], [0.22, 0.72], [0.72, 0.72]]) isoBox(ctx, x + px, y + py, 0.05, 0.05, 0, 14, wd);
      isoBox(ctx, x + 0.2, y + 0.2, 0.6, 0.6, 14, 1.5, wd);
    },
  }),
  Y: (x, y) => {                                             // hoher dunkler Lehnstuhl, Lehne vom Tisch weg (chairFace)
    const t = chairFace(x, y);   // Blickrichtung zum Tisch (oder Fernseher), sonst Ruecken zur Wand
    const wd = box3('#4a3424', '#3c2a1d', '#302218'), bx = x + 0.5 - t[0] * 0.3, by = y + 0.5 - t[1] * 0.3;   // Lehne gegenueber dem Tisch
    return {
      x: x + 0.2, y: y + 0.2, w: 0.6, d: 0.6, h: 38, draw(ctx) {
        for (const [px, py] of [[0.22, 0.22], [0.72, 0.22], [0.22, 0.72], [0.72, 0.72]]) isoBox(ctx, x + px, y + py, 0.05, 0.05, 0, 11, wd);
        isoBox(ctx, x + 0.2, y + 0.2, 0.6, 0.6, 11, 2, box3('#5a4434', '#4a3628', '#3c2c20'));
        isoBox(ctx, bx - (t[0] ? 0.04 : 0.3), by - (t[1] ? 0.04 : 0.3), t[0] ? 0.08 : 0.6, t[1] ? 0.08 : 0.6, 13, 24, wd);   // hohe Lehne
      },
    };
  },
  C: (x, y) => { const T = turn(x, y, chairFace(x, y)); return {   // heller Holzstuhl mit Sprossenlehne und cremefarbenem Polster, blickt zum Tisch
    x: x + 0.22, y: y + 0.22, w: 0.56, d: 0.56, h: 30, draw(ctx) {
      const kel = biomeAt(x, y) === 'bkelowna', wd = tone(kel ? '#a8602a' : '#b07a3e');   // Kelowna (Nutzer-Foto): orangebraunes Holz, blaugraues Polster, waagerechte Sprossen
      for (const [px, py] of [[0.24, 0.24], [0.7, 0.24], [0.24, 0.7], [0.7, 0.7]]) isoBox(ctx, x + px, y + py, 0.05, 0.05, 0, 10, wd);
      isoBox(ctx, x + 0.22, y + 0.22, 0.56, 0.56, 10, 2, tone(kel ? '#5e7680' : '#e8dcb8'));
      if (kel) {
        for (const px of [0.23, 0.72]) isoBox(ctx, ...T(px, 0.73, 0.05, 0.05), 12, 18, wd);   // Pfosten
        for (const z of [16, 21, 26]) isoBox(ctx, ...T(0.22, 0.74, 0.56, 0.04), z, 2.5, wd);   // Sprossen quer
      } else for (const px of [0.24, 0.36, 0.48, 0.6, 0.72]) isoBox(ctx, ...T(px, 0.73, 0.04, 0.05), 12, 15, wd);   // Sprossen hinten
      isoBox(ctx, ...T(0.22, 0.73, 0.56, 0.07), kel ? 29 : 27, 3, wd);
    },
  }; },
  7: (x, y) => ({                                            // Thron: roter Samt, Goldrahmen, sehr hohe Lehne
    x: x + 0.1, y: y + 0.1, w: 0.8, d: 0.8, h: 52, draw(ctx) {
      const gold = tone('#c9a23a'), red = tone('#8e1f24');
      isoBox(ctx, x + 0.1, y + 0.1, 0.8, 0.8, 0, 5, gold);
      isoBox(ctx, x + 0.15, y + 0.15, 0.7, 0.7, 5, 6, red);
      isoBox(ctx, x + 0.12, y + 0.1, 0.76, 0.16, 5, 40, gold);                                        // Lehne
      isoBox(ctx, x + 0.2, y + 0.22, 0.6, 0.04, 12, 30, red);
      for (const px of [0.1, 0.78]) isoBox(ctx, x + px, y + 0.25, 0.12, 0.62, 11, 7, gold);          // Armlehnen
    },
  }),
  J: (x, y) => ({                                            // Kleiderschrank aus Holz an der Wand (-y), zwei Tueren
    x: x + 0.05, y: y + 0.05, w: 0.9, d: 0.6, h: 46, draw(ctx) {
      isoBox(ctx, x + 0.05, y + 0.05, 0.9, 0.6, 0, 44, biomeAt(x, y) === 'bschule' ? plyWood : tone('#8a5a32'));   // Klassenzimmer: helles Sperrholz
      isoBox(ctx, x + 0.49, y + 0.65, 0.02, 0.01, 3, 38, tone('#5a3a20'));                            // Tuerfuge
      for (const px of [0.42, 0.55]) isoBox(ctx, x + px, y + 0.65, 0.03, 0.02, 20, 5, tone('#c8c4b8'));
    },
  }),
  9: (x, y) => ({                                            // niedrige Kommode mit drei Schubladen
    x: x + 0.08, y: y + 0.05, w: 0.84, d: 0.5, h: 18, draw(ctx) {
      isoBox(ctx, x + 0.08, y + 0.05, 0.84, 0.5, 0, 16, tone('#9a6a3a'));
      for (const z of [5, 10]) isoBox(ctx, x + 0.1, y + 0.55, 0.8, 0.01, z, 0.6, tone('#5e3e22'));
      for (const z of [3, 8, 13]) isoBox(ctx, x + 0.46, y + 0.55, 0.08, 0.02, z, 1, tone('#d0ccc0'));
    },
  }),
  M: (x, y) => biomeAt(x, y) === 'bcomm' ? COPIER(x, y) : ({   // Waschmaschine: weiss, Bullauge vorn, Bedienleiste oben
    x: x + 0.1, y: y + 0.08, w: 0.8, d: 0.7, h: 18, draw(ctx) {
      isoBox(ctx, x + 0.1, y + 0.08, 0.8, 0.7, 0, 16, tone('#eceae4'));
      isoBox(ctx, x + 0.12, y + 0.08, 0.76, 0.14, 16, 2, tone('#d6d4cc'));
      isoBox(ctx, x + 0.3, y + 0.78, 0.4, 0.01, 4, 8, tone('#4a5560'));                               // Bullauge
      isoBox(ctx, x + 0.36, y + 0.79, 0.28, 0.01, 6, 4, tone('#7a8a96'));
    },
  }),
  8: (x, y) => {                                             // Bett ueber 2 Kacheln: Kopfteil an der Wand (-y), darunter Fussende
    const head = at(x, y - 1) !== '8', foot = at(x, y + 1) === '8' || !head;
    return {
      x: x + 0.08, y: y + (head ? 0.05 : 0), w: 0.84, d: head && !foot ? 0.9 : 0.95, h: head ? 22 : 10, draw(ctx) {
        const y0 = head ? y + 0.05 : y, d = foot ? 1 - (y0 - y) : 0.9;
        isoBox(ctx, x + 0.08, y0, 0.84, d, 0, 4, tone('#6e4a2c'));
        isoBox(ctx, x + 0.1, y0, 0.8, d - 0.02, 4, 4, head ? tone('#f0ece2') : tone('#8a9ab0'));   // Laken bzw. Decke
        if (head) { isoBox(ctx, x + 0.08, y0, 0.84, 0.08, 0, 20, tone('#6e4a2c')); isoBox(ctx, x + 0.2, y0 + 0.12, 0.6, 0.28, 8, 3, tone('#ffffff')); }
        if (head && foot) isoBox(ctx, x + 0.1, y0 + 0.5, 0.8, 0.45, 8, 1, tone('#8a9ab0'));
      },
    };
  },
  Z: (x, y) => {                                             // Gemaelde an der Wand (-y), Motiv je Kachel anders; blockiert nichts
    const pal = [['#6a8a5a', '#a8c0d0'], ['#c08040', '#40506a'], ['#d0c8a0', '#8a3a30'], ['#2a3a5a', '#d8c070']][Math.floor(hash(x, y) * 4)];
    return {
      x: x + 0.2, y, w: 0.6, d: 0.04, h: 34, draw(ctx) {
        isoBox(ctx, x + 0.2, y, 0.6, 0.04, 16, 16, tone('#7a5a2a'));
        isoBox(ctx, x + 0.24, y + 0.04, 0.52, 0.005, 18, 6, tone(pal[0]));
        isoBox(ctx, x + 0.24, y + 0.04, 0.52, 0.005, 24, 6, tone(pal[1]));
      },
    };
  },
  // ---- Leere Galerie (Nutzer-Bilder) ----
  H: (x, y) => ({                                            // duenne weisse Saeule bis fast unter die Decke
    x: x + 0.32, y: y + 0.32, w: 0.36, d: 0.36, h: 50, draw(ctx) { isoBox(ctx, x + 0.32, y + 0.32, 0.36, 0.36, 0, 50, tone('#ebebe8')); },
  }),
  0: (x, y) => ({                                            // leerer Fensterrahmen in der Wand (-y), dahinter dunkel; blockiert nichts
    x: x + 0.1, y, w: 0.8, d: 0.05, h: 36, draw(ctx) {
      isoBox(ctx, x + 0.1, y, 0.8, 0.05, 12, 22, tone('#6a4a2e'));
      isoBox(ctx, x + 0.17, y + 0.05, 0.66, 0.005, 15, 16, tone('#241e1a'));
    },
  }),
  4: (x, y) => ({                                            // Golfwagen mit Kartons hinten, Dach auf duennen Stangen
    x: x + 0.05, y: y + 0.15, w: 0.9, d: 0.7, h: 30, draw(ctx) {
      for (const [px, py] of [[0.12, 0.15], [0.72, 0.15], [0.12, 0.75], [0.72, 0.75]]) isoBox(ctx, x + px, y + py, 0.16, 0.1, 0, 4, tone('#1e1e20'));
      isoBox(ctx, x + 0.05, y + 0.2, 0.9, 0.6, 3, 5, tone('#e8e8e4'));
      isoBox(ctx, x + 0.35, y + 0.22, 0.08, 0.56, 8, 7, tone('#d8d8d4'));                          // Sitzlehne
      for (const [px, py] of [[0.08, 0.22], [0.08, 0.74], [0.4, 0.22], [0.4, 0.74]]) isoBox(ctx, x + px, y + py, 0.03, 0.03, 8, 16, tone('#cfcfcb'));
      isoBox(ctx, x + 0.05, y + 0.2, 0.42, 0.6, 24, 1.5, tone('#ececea'));                          // Dach
      isoBox(ctx, x + 0.55, y + 0.25, 0.36, 0.5, 8, 6, cardboard);
      isoBox(ctx, x + 0.6, y + 0.3, 0.28, 0.4, 14, 5, cardboard);
    },
  }),
  6: (x, y) => {                                             // Fenster mitten in einer Wand: Bruestung, Sturz bis zur Decke, Holzrahmen, Loch zum Durchsehen
    const alongX = at(x - 1, y) === '#' || at(x + 1, y) === '#', wl = tone('#ebebe8'), fr = tone('#6a4a2e');
    return {
      x, y, w: 1, d: 1, h: WALL_H, draw(ctx) {
        const part = (a, l, z, h, c) => (alongX ? isoBox(ctx, x + a, y, l, 1, z, h, c) : isoBox(ctx, x, y + a, 1, l, z, h, c));
        part(0, 1, 0, 18, wl);                 // Bruestung
        part(0, 0.12, 18, 18, wl); part(0.88, 0.12, 18, 18, wl);   // Laibung links/rechts
        part(0, 1, 36, WALL_H - 36, wl);       // Sturz
        part(0.12, 0.76, 18, 0.5, fr);   // schmale Holzbank
        if (biomeAt(x, y) !== 'bweihnacht') return;   // Weihnachts-Zone (Foto): helles Sprossenfenster statt Loch
        part(0.12, 0.76, 18.5, 17.5, tone('#ffe2a0'));
        for (const a of [0.36, 0.62]) part(a, 0.02, 18.5, 17.5, fr);
        part(0.12, 0.76, 27, 0.8, fr);
      },
    };
  },
  // ---- Konferenz-Bueros ----
  '>': (x, y) => {                                           // Rutsche (Spielzimmer, Nutzer-Fotos): erste Zelle Leiterturm, zweite blaue Bahn nach +x
    const tower = at(x - 1, y) !== '>', metal = tone('#c8c070'), blue = tone('#3a7fb0');
    return { x: x + 0.1, y: y + 0.25, w: 0.8, d: 0.5, h: tower ? 34 : 22, draw(ctx) {
      if (tower) {
        for (const [px, py] of [[0.25, 0.3], [0.7, 0.3], [0.25, 0.65], [0.7, 0.65]]) isoBox(ctx, x + px, y + py, 0.05, 0.05, 0, 32, metal);
        isoBox(ctx, x + 0.25, y + 0.3, 0.5, 0.4, 20, 1, tone('#8a6a40'));                     // Plattform
        for (let z = 3; z < 20; z += 4) isoBox(ctx, x + 0.12, y + 0.35, 0.03, 0.3, z, 1, tone('#b04030'));   // Sprossen
        for (const py of [0.33, 0.65]) isoBox(ctx, x + 0.1, y + py, 0.04, 0.04, 0, 22, tone('#7a5030'));     // Leiterholme
      } else for (let i = 0; i < 5; i++) {                                                   // Bahn: Stufen von oben (Turm) nach unten
        isoBox(ctx, x + i * 0.18, y + 0.32, 0.2, 0.36, 18 - i * 4, 2, blue);
        isoBox(ctx, x + i * 0.18, y + 0.3, 0.2, 0.03, 18 - i * 4, 4, blue);
        isoBox(ctx, x + i * 0.18, y + 0.67, 0.2, 0.03, 18 - i * 4, 4, blue);
      }
    } };
  },
  '/': (x, y) => zoneAt(x, y).red ? STREETLAMP(x, y) : ({   // Strassenlaterne (Spielzimmer): schwarzer Mast, Glaslaterne oben; leuchtet selbst
    x: x + 0.4, y: y + 0.4, w: 0.2, d: 0.2, h: 56, draw(ctx) {
      const blk = tone('#1e2022');
      isoBox(ctx, x + 0.4, y + 0.4, 0.2, 0.2, 0, 6, blk);
      isoBox(ctx, x + 0.47, y + 0.47, 0.06, 0.06, 6, 38, blk);
      isoBox(ctx, x + 0.42, y + 0.42, 0.16, 0.16, 44, 7, box3('#f4ecc8', '#e8dcb0', '#d8cc9c'));
      isoBox(ctx, x + 0.4, y + 0.4, 0.2, 0.2, 51, 2, blk);
    },
  }),
  '?': (x, y) => ({                                          // Grube im Boden (Spielzimmer): Teppich-Innenwaende, unten dunkel; blockiert
    x, y, w: 1, d: 1, h: 1, draw(ctx) {
      isoBox(ctx, x, y, 1, 1, 0, 0.4, tone(hash(x, y * 3) < 0.3 ? '#0e1410' : '#121a14'));
      const edge = c => c !== '?', side = tone('#3d5a34');
      if (edge(at(x, y - 1))) isoBox(ctx, x, y, 1, 0.35, 0, 0.6, side);   // hintere Innenwand: sichtbar, schraeg nach unten
      if (edge(at(x - 1, y))) isoBox(ctx, x, y, 0.3, 1, 0, 0.6, side);
    },
  }),
  '*': (x, y) => ({                                          // Schlagzeug (Spielzimmer-Nebenraum): gruen glaenzende Trommeln, weisses Bassfell, Becken
    x: x + 0.1, y: y + 0.15, w: 0.8, d: 0.7, h: 28, draw(ctx) {
      const green = box3('#5ad040', '#46ae30', '#389626'), chrome = tone('#b8bcc0');
      isoBox(ctx, x + 0.3, y + 0.5, 0.4, 0.3, 0, 14, { ...green, left: tone('#eeeeea').left });   // Basstrommel, Fell vorn
      for (const [px, py] of [[0.22, 0.3], [0.58, 0.3]]) isoBox(ctx, x + px, y + py, 0.2, 0.2, 14, 6, green);   // Toms
      for (const px of [0.12, 0.82]) { isoBox(ctx, x + px, y + 0.3, 0.03, 0.03, 0, 24, chrome); isoBox(ctx, x + px - 0.1, y + 0.2, 0.24, 0.24, 24, 0.6, tone('#c8a83c')); }   // Becken
    },
  }),
  ';': (x, y) => {                                           // Lautsprecher (Musik-Zone, Nutzer-Fotos): hohe schwarze Saeule, oft mit Box auf Stange obendrauf
    const T = turn(x, y, chairFace(x, y)), blk = tone('#1c1c1e'), grill = tone('#2a2a2c'), stack = hash(x * 5, y * 11) < 0.6;
    return { x: x + 0.25, y: y + 0.25, w: 0.5, d: 0.5, h: stack ? 52 : 30, draw(ctx) {
      isoBox(ctx, ...T(0.3, 0.3, 0.4, 0.4), 0, 28, blk);                                   // Saeule
      isoBox(ctx, ...T(0.33, 0.29, 0.34, 0.01), 3, 22, grill);                             // Bespannung vorn
      isoBox(ctx, ...T(0.46, 0.29, 0.08, 0.01), 4, 1, tone('#d8d8d4'));                    // Schildchen
      if (!stack) return;
      isoBox(ctx, ...T(0.48, 0.48, 0.04, 0.04), 28, 8, tone('#3a3a3c'));                   // Stange
      isoBox(ctx, ...T(0.26, 0.3, 0.48, 0.4), 36, 16, blk);                                // Box oben
      isoBox(ctx, ...T(0.29, 0.29, 0.42, 0.01), 38, 12, grill);
    } };
  },
  '{': (x, y) => ({                                          // Grammophon-Schrank (Musik-Zone, in einer Wandnische): dunkles Holz, Gitter vorn, Kasten obendrauf
    x: x + 0.15, y: y + 0.05, w: 0.7, d: 0.55, h: 34, draw(ctx) {
      const wd = tone('#3e2a1c');
      for (const px of [0.18, 0.78]) isoBox(ctx, x + px, y + 0.5, 0.04, 0.04, 0, 6, wd);
      isoBox(ctx, x + 0.15, y + 0.05, 0.7, 0.55, 6, 14, wd);
      isoBox(ctx, x + 0.3, y + 0.6, 0.4, 0.01, 8, 8, tone('#9a8050'));                     // Stoffgitter
      isoBox(ctx, x + 0.35, y + 0.1, 0.3, 0.3, 20, 12, tone('#5a3a24'));                  // Kasten
    },
  }),
  '`': (x, y) => ({                                          // Geruestturm (Musik-Zone, selbstgebauter Funkturm): Alu-Gestaenge, Holzkisten-Etagen, Kabel
    x: x + 0.05, y: y + 0.05, w: 0.9, d: 0.9, h: 92, draw(ctx) {
      const alu = tone('#b8bcc0'), wd = tone('#8a5a32');
      for (const [px, py] of [[0.05, 0.05], [0.88, 0.05], [0.05, 0.88], [0.88, 0.88]]) isoBox(ctx, x + px, y + py, 0.07, 0.07, 0, 90, alu);
      for (const z of [0, 22, 44, 66]) {
        isoBox(ctx, x + 0.12, y + 0.12, 0.76, 0.76, z + 2, 12, wd);                         // Kiste je Etage
        isoBox(ctx, x + 0.05, y + 0.05, 0.9, 0.9, z + 20, 1, alu);                          // Querrohre
      }
      isoBox(ctx, x + 0.4, y + 0.4, 0.2, 0.2, 88, 4, tone('#c8ccd0'));                     // Topf oben
    },
  }),
  '1': (x, y) => ({                                          // Muellsaecke (Wartungs-Zone): zwei, drei schwarze Saecke, zugeknotet
    x: x + 0.1, y: y + 0.1, w: 0.8, d: 0.8, h: 22, draw(ctx) {
      const bag = box3('#34363a', '#222428', '#18191c');
      const sack = (px, py, s, h) => {   // hoch wie in den GMod-Bildern: bauchig, oben eingeschnuert, Zipfel
        isoBox(ctx, x + px, y + py, s, s, 0, h * 0.6, bag);
        isoBox(ctx, x + px + 0.04, y + py + 0.04, s - 0.08, s - 0.08, h * 0.6, h * 0.3, bag);
        isoBox(ctx, x + px + s / 2 - 0.04, y + py + s / 2 - 0.04, 0.08, 0.08, h * 0.9, h * 0.25, bag);
      };
      sack(0.12, 0.12, 0.36, 18);
      sack(0.5, 0.45, 0.34, 14);
      if (hash(x, y * 3) < 0.4) sack(0.12, 0.55, 0.3, 11);
    },
  }),
  '2': (x, y) => {                                           // angelehnte Platten (Wartungs-Zone, GMod-Karte): Sperrholz und weisse Gipsplatte an der Wand (chairFace)
    const T = turn(x, y, chairFace(x, y)), ply = box3('#c89a62', '#b0844e', '#966e40'), gips = box3('#e2e0da', '#cccac4', '#b4b2ac'), two = hash(x * 5, y) < 0.6;
    return { x: x + 0.05, y: y + 0.05, w: 0.9, d: 0.9, h: 44, draw(ctx) {
      isoBox(ctx, ...T(0.08, 0.84, 0.5, 0.08), 0, 44, ply);                               // Sperrholz
      if (hash(x, y * 7) < 0.5) for (const z of [12, 27]) isoBox(ctx, ...T(0.15, 0.83, 0.06, 0.01), z, 3, tone('#8a6236'));   // Astloecher
      if (two) isoBox(ctx, ...T(0.42, 0.74, 0.5, 0.06), 0, 38, gips);                     // Gipsplatte davor
    } };
  },
  '3': (x, y) => {                                           // Absperrkram (Wartungs-Zone, GMod-Karte), je Feld eins: Stoppschild, Vorsicht-nass, Pylon, NOTICE, Bahnuebergang
    const k = hash(x * 7, y * 3), white = tone('#f0f0ea'), yel = box3('#e8c828', '#d0b020', '#b89818');
    const kind = k < 0.2 ? 'stop' : k < 0.45 ? 'nass' : k < 0.7 ? 'pylon' : k < 0.88 ? 'notice' : 'bahn';
    const h = { stop: 50, nass: 16, pylon: 12, notice: 22, bahn: 62 }[kind];
    return { x: x + 0.25, y: y + 0.25, w: 0.5, d: 0.5, h, draw(ctx) {
      if (kind === 'stop') {
        isoBox(ctx, x + 0.47, y + 0.47, 0.06, 0.06, 0, 36, tone('#9a9c9e'));
        isoBox(ctx, x + 0.28, y + 0.5, 0.44, 0.03, 34, 16, white);
        isoBox(ctx, x + 0.31, y + 0.53, 0.38, 0.01, 36, 12, tone('#c02a22'));
        isoBox(ctx, x + 0.38, y + 0.54, 0.24, 0.01, 41, 2, white);                       // STOP
      } else if (kind === 'nass') {                          // gelber Aufsteller, schwarzes Warnzeichen
        isoBox(ctx, x + 0.3, y + 0.35, 0.4, 0.3, 0, 15, yel);
        isoBox(ctx, x + 0.42, y + 0.65, 0.16, 0.01, 6, 5, tone('#2a2a2a'));
      } else if (kind === 'pylon') {                         // Pylon: orange, weisser Ring, schwarzer Fuss
        isoBox(ctx, x + 0.3, y + 0.3, 0.4, 0.4, 0, 1.5, tone('#2a2a2a'));
        isoBox(ctx, x + 0.38, y + 0.38, 0.24, 0.24, 1.5, 5, tone('#e0602a'));
        isoBox(ctx, x + 0.41, y + 0.41, 0.18, 0.18, 6.5, 2, white);
        isoBox(ctx, x + 0.44, y + 0.44, 0.12, 0.12, 8.5, 3.5, tone('#e0602a'));
      } else if (kind === 'notice') {                        // gelbes Gestell, weisses Schild, blauer Balken
        for (const px of [0.26, 0.7]) isoBox(ctx, x + px, y + 0.4, 0.04, 0.3, 0, 22, yel);
        isoBox(ctx, x + 0.28, y + 0.54, 0.44, 0.02, 4, 16, white);
        isoBox(ctx, x + 0.3, y + 0.56, 0.4, 0.01, 15, 3.5, tone('#1e4aa0'));               // NOTICE
        for (const z of [6, 8.5, 11]) isoBox(ctx, x + 0.33, y + 0.56, 0.34, 0.01, z, 0.8, tone('#4a4a4a'));   // Zeilen
      } else {                                               // Bahnuebergang: gelb-schwarzer Mast, Andreaskreuz, zwei rote Lampen
        for (let z = 0; z < 56; z += 8) isoBox(ctx, x + 0.46, y + 0.46, 0.08, 0.08, z, 8, (z / 8) % 2 ? yel : tone('#1e1e1e'));
        isoBox(ctx, x + 0.2, y + 0.5, 0.6, 0.02, 52, 3, yel); isoBox(ctx, x + 0.47, y + 0.5, 0.06, 0.02, 44, 18, yel);   // Kreuz (flach)
        for (const px of [0.22, 0.64]) isoBox(ctx, x + px, y + 0.52, 0.14, 0.02, 32, 7, tone('#1e1e1e'));
        for (const px of [0.25, 0.67]) isoBox(ctx, x + px, y + 0.54, 0.08, 0.01, 34, 3, tone('#8a1a18'));
      }
    } };
  },
  ',': (x, y) => ({                                          // Laterne am Boden (Wartungs-Zone, Nutzer-Foto): Glas mit Kerzenlicht, leuchtet selbst
    x: x + 0.38, y: y + 0.38, w: 0.24, d: 0.24, h: 12, bright: true, draw(ctx) {
      const frame = tone('#2e2a24');
      isoBox(ctx, x + 0.38, y + 0.38, 0.24, 0.24, 0, 1.5, frame);
      isoBox(ctx, x + 0.4, y + 0.4, 0.2, 0.2, 1.5, 8, box3('#ffe8a8', '#f4c868', '#e0ae50'));
      isoBox(ctx, x + 0.38, y + 0.38, 0.24, 0.24, 9.5, 1.5, frame);
    },
  }),
  '"': (x, y) => ({                                          // Weihnachtsbaum (Weihnachts-Zone, Nutzer-Fotos): rotes Tuch, dunkle Tanne voller warmer Lichter, Stern; leuchtet selbst
    x: x + 0.05, y: y + 0.05, w: 0.9, d: 0.9, h: 70, bright: true, draw(ctx) {
      const nadel = box3('#24481f', '#1b3818', '#142c12'), C = ['#ffe8a0', '#fff4d0', '#ffd070', '#ff6a50', '#70c0ff'];
      isoBox(ctx, x + 0.05, y + 0.05, 0.9, 0.9, 0, 1.5, tone('#b02420'));                 // Baumtuch
      isoBox(ctx, x + 0.45, y + 0.45, 0.1, 0.1, 0, 8, tone('#5a3a22'));                    // Stamm
      [[0.8, 6, 20], [0.62, 24, 18], [0.42, 40, 16], [0.22, 54, 10]].forEach(([s, z, h], k) => {
        const a = 0.5 - s / 2;
        isoBox(ctx, x + a, y + a, s, s, z, h, nadel);
        for (let i = 0; i < 8 - k * 2; i++) {   // Lichter auf den sichtbaren Seiten (+y, +x)
          const u = a + hash(x * 13 + k * 9 + i, y * 7) * (s - 0.05), kz = z + 2 + hash(x + i, y * 3 + k) * (h - 4), c = tone(C[(k * 5 + i) % 5]);
          if (i % 2) isoBox(ctx, x + u, y + a + s, 0.05, 0.02, kz, 2, c); else isoBox(ctx, x + a + s, y + u, 0.02, 0.05, kz, 2, c);
        }
      });
      isoBox(ctx, x + 0.45, y + 0.45, 0.1, 0.1, 64, 6, tone('#fffbe8'));                   // Stern
    },
  }),
  '°': (x, y) => {                                           // Lampenmann (Weihnachts-Zone, Nutzer-Bilder): kleine Puppe im Holz-Rollstuhl neben einer Fransen-Stehlampe; blickt nach +y
    const wood = box3('#4a2e1e', '#3a2416', '#2c1a10');
    const wheel = (ctx, wx) => { for (let z = 0; z < 13; z += 1.5) { const r = Math.sqrt(Math.max(0, 1 - ((z + 0.75 - 6.5) / 6.5) ** 2)) * 0.26; isoBox(ctx, x + wx, y + 0.55 - r, 0.04, 2 * r, z, 1.5, wood); } };   // grosses Holzrad, rund aus Scheiben
    const hood = (ctx, on) => {                              // Schirm: unten Fransen, darueber Stoff in Stufen nach oben schmaler
      const L = x + 0.86, M = y + 0.6, c = on ? box3('#ff8a6a', '#f06a50', '#d85a44') : box3('#8a2a30', '#74222a', '#601c22'), fr = on ? box3('#ffd8c0', '#ffc0a8', '#f0a890') : box3('#7a3a40', '#683036', '#58282e');
      isoBox(ctx, L - 0.15, M - 0.15, 0.3, 0.3, 33, 5, fr);
      [[0.26, 38, 3], [0.2, 41, 2], [0.14, 43, 2], [0.07, 45, 1]].forEach(([s, z, h]) => isoBox(ctx, L - s / 2, M - s / 2, s, s, z, h, c));
    };
    // Stuhl ohne Figur und ohne das vordere Rad: beides malt animate darueber (Figur wie eine Spielfigur, lampman.js)
    return { x: x + 0.1, y: y + 0.2, w: 0.85, d: 0.75, h: 46, lampMan: true, bright: true, draw(ctx) {   // bright: eigene, gedimmte Farben – vom Raum abgedunkelt war er unsichtbar
      wheel(ctx, 0.2);
      isoBox(ctx, x + 0.26, y + 0.28, 0.48, 0.08, 8, 20, wood);             // hohe geschnitzte Lehne
      isoBox(ctx, x + 0.33, y + 0.3, 0.34, 0.06, 28, 3, wood);              // Lehnenkrone
      isoBox(ctx, x + 0.26, y + 0.34, 0.48, 0.42, 7, 3, tone('#6a1418'));   // rotes Samtpolster
      isoBox(ctx, x + 0.24, y + 0.38, 0.05, 0.34, 13, 1.5, wood);           // hintere Armlehne
      isoBox(ctx, x + 0.32, y + 0.86, 0.36, 0.08, 1, 1.5, wood);            // Fussbrett
    },
    animate(ctx, t) {   // kommt jemand nah (main.js hooks.near) oder geht weg: Hand hoch zur Kette, ziehen, Licht an bzw. aus
      const man = this.man ??= new LampMan(x + 0.5, y + 0.55), near = hooks.near(x + 0.5, y + 0.5, 4), dt = Math.min(0.1, t - (this.lt ?? t));
      this.lt = t;
      if (this.want === undefined) Object.assign(this, { want: near, lit: near, anim: 9 });
      if (near !== this.want && this.anim > 1.6) Object.assign(this, { want: near, anim: 0 });
      this.anim += dt;
      const a = this.anim;
      if (a > 0.6 && this.lit !== this.want) { this.lit = this.want; this.since = t; }   // Zug an der Kette
      man.reach = a < 0.5 ? a / 0.5 : a < 0.6 ? 1 - (a - 0.5) * 1.5 : a < 0.8 ? 0.85 : Math.max(0, 0.85 - (a - 0.8) * 1.4);
      this.glow = Math.max(0, Math.min(1, (this.glow ?? 0) + (this.lit ? 0.1 : -0.06)));
      const k = this.glow * (this.lit && t - this.since < 0.3 ? (Math.sin(t * 60) > 0 ? 1 : 0.3) : 1);
      Object.assign(man, { time: t, dim: 0.5 + 0.5 * k });
      man.draw(ctx);
      isoBox(ctx, x + 0.71, y + 0.38, 0.05, 0.34, 13, 1.5, wood);           // vordere Armlehne
      wheel(ctx, 0.76);
      isoBox(ctx, x + 0.845, y + 0.585, 0.03, 0.03, 0, 33, tone('#a08040'));   // Messing-Stange der Lampe
      hood(ctx, k > 0.5);
      if (k < 0.02) return;
      const p = toScreen(x + 0.86, y + 0.6, 36), f = toScreen(x + 0.7, y + 0.7, 0);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const [c, r, al] of [[p, 30 * S, 0.5], [f, 60 * S, 0.22]]) {   // Schein am Schirm, Lichtfleck auf dem Boden
        const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
        g.addColorStop(0, `rgba(255,170,110,${(al * k).toFixed(3)})`); g.addColorStop(1, 'rgba(255,170,110,0)');
        ctx.fillStyle = g; ctx.fillRect(c.x - r, c.y - r, 2 * r, 2 * r);
      }
      ctx.restore();
    } };
  },
  "'": (x, y) => {                                           // Standuhr (Weihnachts-Zone, Nutzer-Fotos), mit dem Ruecken zur Wand (chairFace), oft schief gekippt
    const T = turn(x, y, chairFace(x, y)), wd = box3('#5a3a24', '#46301e', '#352416'), k = hash(x * 5, y * 9);
    const lean = k < 0.6 ? (hash(x, y * 7) < 0.5 ? -1 : 1) * 0.0055 : 0;
    const S = (px, py, w, d, z) => { const b = T(px, py, w, d); b[0] += lean * z; return b; };   // je Hoehe seitlich versetzt = schief
    return { x: x, y: y + 0.1, w: 1, d: 0.8, h: 62, draw(ctx) {
      for (let z = 0; z < 60; z += 4) {
        const wide = z < 8 || z >= 44, w = wide ? 0.6 : 0.48;
        isoBox(ctx, ...S(0.5 - w / 2, wide ? 0.42 : 0.47, w, wide ? 0.5 : 0.4, z), z, 4, wd);
      }
      isoBox(ctx, ...S(0.3, 0.41, 0.4, 0.01, 50), 47, 10, tone('#e8dcc0'));               // Zifferblatt
      isoBox(ctx, ...S(0.48, 0.405, 0.04, 0.005, 51), 49, 6, tone('#1a1a1a'));            // Zeiger
      isoBox(ctx, ...S(0.36, 0.46, 0.28, 0.01, 26), 14, 24, tone('#1a1410'));             // Pendelfenster
      isoBox(ctx, ...S(0.45, 0.455, 0.1, 0.01, 18), 16, 6, tone('#c8a040'));              // Pendel
    } };
  },
  '\\': (x, y) => {                                          // Weihnachtskram (Weihnachts-Zone, Nutzer-Fotos): allein = Leucht-Zuckerstange, im Haufen Saecke, Kisten, Geschenke
    if (["bwaesche", "bgedreht"].includes(zoneAt(x, y).baseFloor ?? zoneAt(x, y).floor)) {   // Waescheberge: flacher Kleiderhaufen, mit Haufen-Nachbarn etwas hoeher
      const n = [-1, 0, 1].reduce((s, a) => s + [-1, 0, 1].filter(b => (a || b) && at(x + a, y + b) === '\\').length, 0), h = Math.min(12, 3 + n * 1.5);
      const q = i => hash(x * 29 + i, y * 13 + i * 7), C = ['#3a4a6a', '#8a2a2a', '#d8d4c8', '#6a6a6a', '#4a6a3a', '#c8b48a', '#2a2a2a', '#a85a7a', '#6a4a8a', '#2a5a8a'];
      const parts = [0, 1, 2, 3, 4, 5].map(i => { const s = 0.3 + q(i) * 0.4; return { s, d: 0.2 + q(i + 20) * 0.3, px: q(i + 6) * (1 - s), py: q(i + 12) * 0.7, z: h * (0.45 + q(i + 18) * 0.5), c: C[Math.floor(q(i + 24) * C.length)] }; }).sort((a, b) => a.py + a.px - b.py - b.px);
      return { x, y, w: 1, d: 1, h: h + 4, draw(ctx) {
        isoBox(ctx, x, y, 1, 1, 0, h * 0.55, tone(C[Math.floor(q(40) * C.length)]));            // Kern des Haufens
        isoBox(ctx, x + 0.08, y + 0.08, 0.84, 0.84, h * 0.55, h * 0.35, tone(C[Math.floor(q(41) * C.length)]));
        for (const p of parts) isoBox(ctx, x + p.px, y + p.py, p.s, p.d, p.z, 1.5 + q(p.z) * 2, tone(p.c));   // einzelne Kleidungsstuecke obenauf
      } };
    }
    if (biomeAt(x, y) === 'bkopie') {                    // Kopie-Zone: Holzstuehle gestapelt, jeder etwas versetzt
      const n = 3 + Math.floor(hash(x * 5, y * 9) * 3), wd = box3('#8a6a44', '#735834', '#5e4a2c'), leg = tone('#4a3a26');
      return { x: x + 0.15, y: y + 0.15, w: 0.7, d: 0.7, h: n * 9 + 16, draw(ctx) {
        for (let i = 0; i < n; i++) {
          const z = i * 9, o = (hash(x + i, y * 3 + i) - 0.5) * 0.12;
          for (const [px, py] of [[0.2, 0.2], [0.72, 0.2], [0.2, 0.72], [0.72, 0.72]]) isoBox(ctx, x + px + o, y + py + o, 0.06, 0.06, z, 8, leg);
          isoBox(ctx, x + 0.18 + o, y + 0.18 + o, 0.62, 0.62, z + 7, 1.5, wd);   // Sitz
          isoBox(ctx, x + 0.18 + o, y + 0.18 + o, 0.62, 0.06, z + 8.5, 8, wd);   // Lehne
        }
      } };
    }
    if (biomeAt(x, y) === 'bwald') {                     // Huetten-Wald (Nutzer-Fotos): alte Holz-Schubkarre laengs x, Rad vorn; etwa jede dritte riesig verzerrt
      const big = hash(x * 3, y * 11) < 0.34, L = big ? 1.7 : 1, H = big ? 2.4 : 1, X = v => x + 0.05 + v * L * 0.9;
      const wd = box3('#a8875c', '#8a6a44', '#735834'), dark = tone('#5a4028');
      return { x: x + 0.05, y: y + 0.2, w: 0.9 * L, d: 0.6, h: 14 * H, draw(ctx) {
        for (const py of [0.28, 0.66]) isoBox(ctx, X(0.62), y + py, 0.05, 0.05, 0, 6 * H, dark);   // Beine
        isoBox(ctx, X(0.12), y + 0.22, 0.5 * L * 0.9, 0.56, 5 * H, 6 * H, wd);                   // Holzkasten
        isoBox(ctx, X(0.14), y + 0.24, 0.46 * L * 0.9, 0.52, 10.5 * H, 0.5, tone('#4a3420'));    // dunkles Innere
        for (const py of [0.27, 0.68]) isoBox(ctx, X(0.55), y + py, 0.45 * L * 0.9, 0.05, 8 * H, 1.5, dark);   // Holme
        isoBox(ctx, X(0), y + 0.47, 0.26 * L, 0.06, 0, 10 * H, tone('#6a4a2e'));                  // Holzrad
        isoBox(ctx, X(0.1), y + 0.46, 0.06, 0.08, 4.5 * H, 1, tone('#3a2a1a'));                    // Achse
      } };
    }
    const pile = D4.some(([a, b]) => at(x + a, y + b) === '\\'), k = hash(x * 7, y * 13);
    const kind = !pile || k > 0.88 ? 'stange' : k < 0.55 ? 'haufen' : 'geschenke';
    if (kind === 'stange') return { x: x + 0.3, y: y + 0.4, w: 0.45, d: 0.2, h: 44, bright: true, draw(ctx) {
      const c = i => tone(i % 2 ? '#fff0e0' : '#ff4a3a');   // rot-weiss gestreift, leuchtet
      for (let z = 0; z < 34; z += 4) isoBox(ctx, x + 0.32, y + 0.45, 0.08, 0.08, z, 4, c(z / 4));
      [[0.36, 34], [0.43, 38], [0.51, 39], [0.59, 38], [0.65, 34], [0.67, 30]].forEach(([px, z], i) => isoBox(ctx, x + px, y + 0.45, 0.08, 0.08, z, 4, c(i)));   // Haken
    } };
    const q = i => hash(x * 31 + i, y * 17 + i * 3), cols = kind === 'geschenke' ? ['#a82a24', '#2a5aa0', '#2a7a3a', '#c8a030', '#e8e0d0'] : ['#3a3634', '#5a4a3a', '#6a5e50', '#2e2a28', '#8a7a60'];
    const parts = [0, 1, 2, 3, 4].map(i => { const s = 0.22 + q(i) * 0.22; return { s, px: 0.04 + q(i + 5) * (0.92 - s), py: 0.04 + q(i + 9) * (0.92 - s), z: 6 + q(i + 13) * 10, h: 5 + q(i + 17) * 9, c: cols[i] }; }).sort((a, b) => a.px + a.py - b.px - b.py);
    return { x, y, w: 1, d: 1, h: 30, draw(ctx) {
      isoBox(ctx, x + 0.04, y + 0.04, 0.92, 0.92, 0, 7 + q(30) * 5, tone(kind === 'haufen' ? '#3e3836' : '#4a3a30'));   // Unterbau
      for (const p of parts) isoBox(ctx, x + p.px, y + p.py, p.s, p.s, p.z, p.h, tone(p.c));
    } };
  },
  '§': (x, y) => {                                           // einzelnes Geschenk am Boden (Weihnachts-Raum): Karton mit Band und Schleife, Groesse/Farbe je Kachel
    if (biomeAt(x, y) === 'bkopie') {                    // Kopie-Zone: Buch flach am Boden, alle gleich ausgerichtet
      const c = ['#7a2a24', '#2a3a6a', '#3a5a3a', '#6a5a3a'][Math.floor(hash(x * 7, y * 3) * 4)];
      return { x: x + 0.25, y: y + 0.3, w: 0.5, d: 0.4, h: 3, draw(ctx) {
        isoBox(ctx, x + 0.25, y + 0.3, 0.5, 0.4, 0, 1.5, tone(c));
        isoBox(ctx, x + 0.28, y + 0.33, 0.44, 0.34, 1.5, 0.6, tone('#e8e2d0'));   // Seiten
      } };
    }
    const q = i => hash(x * 23 + i, y * 11 + i * 5), s = 0.3 + q(1) * 0.25, h = 6 + q(2) * 8, px = x + 0.15 + q(3) * (0.7 - s), py = y + 0.15 + q(4) * (0.7 - s);
    const c = ['#a82a24', '#2a5aa0', '#2a7a3a', '#c8a030', '#e8e0d0'][Math.floor(q(5) * 5)], band = tone(c === '#c8a030' ? '#a82a24' : '#e8d070');
    return { x: px, y: py, w: s, d: s, h: h + 2, draw(ctx) {
      isoBox(ctx, px, py, s, s, 0, h, tone(c));
      isoBox(ctx, px + s * 0.45, py, s * 0.1, s, 0, h + 0.4, band);              // Band laengs
      isoBox(ctx, px, py + s * 0.45, s, s * 0.1, 0, h + 0.4, band);              // Band quer
      isoBox(ctx, px + s * 0.38, py + s * 0.38, s * 0.24, s * 0.24, h, 2, band);  // Schleife
    } };
  },
  '@': (x, y) => { if (biomeAt(x, y) === 'bkelowna') return KEL['@'](x, y);                                        // Steinstatue im Boden (Weihnachts-Raum); im Wald die Axt
    const T = turn(x, y, D4[Math.floor(hash(x * 3, y * 5) * 4)]);
    if (biomeAt(x, y) === 'bcomm') return JUGS(x, y);
    if (biomeAt(x, y) === 'bkopie') {                    // Kopie-Zone: verlassener Rucksack oder Ball
      if (hash(x * 13, y * 7) < 0.5) {
        const bag = box3('#3a4a7a', '#2e3c64', '#24304e');
        return { x: x + 0.3, y: y + 0.35, w: 0.4, d: 0.3, h: 13, draw(ctx) {
          isoBox(ctx, ...T(0.3, 0.38, 0.4, 0.24), 0, 11, bag);
          isoBox(ctx, ...T(0.32, 0.36, 0.36, 0.14), 7, 5, box3('#4a5a8a', '#3a4a74', '#2e3c60'));   // Klappe
          isoBox(ctx, ...T(0.36, 0.62, 0.28, 0.04), 2, 6, tone('#1e2436'));                         // Vortasche
        } };
      }
      const c = tone(hash(x, y * 3) < 0.5 ? '#c43a2a' : '#2a6ac4');
      return { x: x + 0.35, y: y + 0.35, w: 0.3, d: 0.3, h: 10, draw(ctx) {
        for (const [s, z] of [[0.14, 0], [0.24, 2], [0.28, 4], [0.24, 6], [0.14, 8]]) isoBox(ctx, x + 0.5 - s / 2, y + 0.5 - s / 2, s, s, z, 2, c);
      } };
    }
    if (biomeAt(x, y) === 'bwald') {                     // Huetten-Wald (Nutzer-Fotos): Axt lehnt an der Wand (chairFace), Kopf am Boden, langer heller Stiel
      const T = turn(x, y, chairFace(x, y));
      return { x: x + 0.3, y: y + 0.3, w: 0.4, d: 0.4, h: 46, draw(ctx) {
        isoBox(ctx, ...T(0.38, 0.36, 0.24, 0.12), 0, 4, box3('#3a3a3c', '#2a2a2c', '#202022'));   // Axtkopf
        for (let z = 3; z < 46; z += 2) isoBox(ctx, ...T(0.47, 0.4 + z * 0.011, 0.06, 0.06), z, 2, tone('#c8b48a'));   // Stiel, oben an die Wand gelehnt
      } };
    }
    // halb im Boden versunkene Steinstatue (Weihnachts-Raum, Nutzer): Oberkoerper ragt aus dem aufgebrochenen Teppich, ein Arm hebt sich;
    // tiefer = nur Kopf, Schultern und die Hand daneben. Steinfarbe mit Flecken, Brocken ringsum
    const stone = box3('#b4b0a6', '#97938a', '#7d7a72', 0.18), crack = box3('#4a4440', '#3e3935', '#332f2b'), deep = hash(x * 11, y * 7) < 0.5, d = deep ? 9 : 0;
    return { x: x + 0.05, y: y + 0.05, w: 0.9, d: 0.9, h: 36 - d, draw(ctx) {
      isoBox(ctx, ...T(0.1, 0.14, 0.8, 0.7), 0, 1, crack);                                  // aufgebrochener Boden
      for (const [px, py, k] of [[0.12, 0.18, 2], [0.74, 0.16, 3], [0.7, 0.7, 2]]) isoBox(ctx, ...T(px, py, 0.1, 0.1), 0, k, stone);   // Brocken
      if (!deep) isoBox(ctx, ...T(0.28, 0.32, 0.44, 0.3), 0, 12, stone);                    // Rumpf, unten im Boden
      isoBox(ctx, ...T(0.24, 0.32, 0.52, 0.3), 12 - d, 5, stone);                           // Schultern
      isoBox(ctx, ...T(0.39, 0.36, 0.22, 0.22), 17 - d, 3, stone);                          // Hals
      isoBox(ctx, ...T(0.36, 0.33, 0.28, 0.28), 20 - d, 9, stone);                          // Kopf
      isoBox(ctx, ...T(0.38, 0.6, 0.24, 0.02), 25 - d, 1, crack);                           // Augenpartie, dunkel ausgewaschen
      if (deep) isoBox(ctx, ...T(0.72, 0.5, 0.12, 0.12), 0, 14, stone);                     // Hand ragt neben dem Kopf aus dem Boden
      else {
        isoBox(ctx, ...T(0.14, 0.36, 0.12, 0.14), 14, 16, stone);                           // Arm nach oben gereckt
        isoBox(ctx, ...T(0.12, 0.34, 0.16, 0.16), 30, 4, stone);                            // Hand
        isoBox(ctx, ...T(0.74, 0.38, 0.12, 0.14), 4, 10, stone);                            // anderer Arm haengt in den Boden
      }
    } };
  },
  '-': (x, y) => ({                                          // Waschbecken an der Wand (-y), Spielzimmer-Nebenraum
    x: x + 0.25, y: y + 0.05, w: 0.5, d: 0.35, h: 24, draw(ctx) {
      isoBox(ctx, x + 0.25, y + 0.05, 0.5, 0.35, 16, 5, tone('#f0f0ec'));
      isoBox(ctx, x + 0.48, y + 0.06, 0.04, 0.08, 21, 3, tone('#a8acb0'));
    },
  }),
  '<': (x, y) => {                                           // Podest (Spielzimmer): niedrige Holzbuehne, Zellen wachsen zusammen
    const L = at(x - 1, y) === '<', R = at(x + 1, y) === '<', U = at(x, y - 1) === '<', D = at(x, y + 1) === '<';
    const b = { x: x + (L ? 0 : 0.05), y: y + (U ? 0 : 0.05) };
    b.w = x + (R ? 1 : 0.95) - b.x; b.d = y + (D ? 1 : 0.95) - b.y;
    return { ...b, h: 8, draw: ctx => { isoBox(ctx, b.x, b.y, b.w, b.d, 0, 6, tone('#6e5a44')); isoBox(ctx, b.x, b.y, b.w, b.d, 6, 2, tone('#a8814f')); } };
  },
  '%': (x, y) => ({                                          // Whiteboard an der Wand (-y) mit Stiftablage und Gekritzel; blockiert nichts
    x: x + 0.05, y, w: 0.9, d: 0.05, h: 34, draw(ctx) {
      isoBox(ctx, x + 0.05, y, 0.9, 0.04, 14, 18, tone('#9a9c9e'));
      isoBox(ctx, x + 0.08, y + 0.04, 0.84, 0.005, 15, 16, tone('#f4f4f2'));
      for (const [u, z, l, c] of [[0.15, 26, 0.3, '#3a4a8a'], [0.2, 23, 0.45, '#3a4a8a'], [0.55, 20, 0.25, '#a83a3a']]) isoBox(ctx, x + u, y + 0.045, l, 0.003, z, 0.6, tone(c));
      isoBox(ctx, x + 0.2, y + 0.04, 0.6, 0.06, 13, 1, tone('#8a8c8e'));
    },
  }),
  $: (x, y) => {                                             // kahler Buerotisch: helle Holzplatte, duenne Metallbeine; manchmal Stuehle kopfueber drauf
    const stacked = hash(x * 3, y * 5) < 0.3;
    return {
      x: x + 0.05, y: y + 0.1, w: 0.9, d: 0.8, h: stacked ? 34 : 16, draw(ctx) {
        for (const [px, py] of [[0.07, 0.12], [0.89, 0.12], [0.07, 0.84], [0.89, 0.84]]) isoBox(ctx, x + px, y + py, 0.04, 0.04, 0, 14, tone('#55575a'));
        isoBox(ctx, x + 0.05, y + 0.1, 0.9, 0.8, 14, 1.5, tone('#c8a878'));
        if (stacked) for (const px of [0.15, 0.55]) {   // Buerostuhl kopfueber: Sitz unten, Lehne nach unten, Fuss oben
          isoBox(ctx, x + px, y + 0.3, 0.3, 0.32, 15.5, 2, tone('#2a2a2e'));
          isoBox(ctx, x + px, y + 0.3, 0.3, 0.05, 15.5, 6, tone('#2a2a2e'));
          isoBox(ctx, x + px + 0.13, y + 0.43, 0.04, 0.04, 17.5, 8, tone('#4a4a4e'));
          isoBox(ctx, x + px + 0.03, y + 0.33, 0.24, 0.24, 25.5, 1, tone('#3a3a3e'));
        }
      },
    };
  },
  '=': (x, y) => biomeAt(x, y) === 'bcomm' ? CUBBY(x, y) : ({   // leeres Metall-Wandregal (-y): vier duenne Boeden; blockiert nichts
    x: x + 0.05, y, w: 0.9, d: 0.25, h: 40, draw(ctx) {
      for (const px of [0.08, 0.88]) isoBox(ctx, x + px, y, 0.03, 0.03, 0, 38, tone('#8a8c8e'));
      for (const z of [6, 15, 24, 33]) isoBox(ctx, x + 0.05, y, 0.9, 0.22, z, 0.8, tone('#6e7072'));
    },
  }),
  '!': (x, y) => biomeAt(x, y) === 'bkelowna' ? KEL['!'](x, y) : ({                                        // dunkle, geschlossene Tuer in der Wand (-y), fuehrt nirgendwohin
    x: x + 0.2, y, w: 0.6, d: 0.03, h: 46, draw(ctx) {
      isoBox(ctx, x + 0.2, y, 0.6, 0.03, 0, 44, tone('#3a3836'));
      isoBox(ctx, x + 0.66, y + 0.03, 0.06, 0.02, 20, 1, tone('#b8b8b4'));
    },
  }),
  '~': (x, y) => ({                                          // Fenster zur Roten Stadt (-y): rot leuchtend, senkrechte Streifen; blockiert nichts
    x, y, w: 1, d: 0.04, h: 36, bright: true, draw(ctx) {   // bright: leuchtet selbst, litObj dunkelt es nicht ab
      isoBox(ctx, x, y, 1, 0.03, 12, 22, tone('#2a1a1a'));
      for (let i = 0; i < 6; i++) isoBox(ctx, x + 0.04 + i * 0.16, y + 0.03, 0.12, 0.004, 14 + (hash(x + i, y) * 4 | 0), 14 + (hash(y, x + i) * 4 | 0), tone(hash(x * 7 + i, y) < 0.5 ? '#e0402a' : '#c83020'));
    },
  }),
  // ---- Fliesenbad ----
  '(': (x, y) => ({                                          // Beckenwasser: hellblau, weisser Fliesenrand wo das Becken endet; blockiert
    x, y, w: 1, d: 1, h: 1, draw(ctx) {
      isoBox(ctx, x, y, 1, 1, 0, 0.6, tone(hash(x, y * 3) < 0.3 ? '#22363a' : '#1c3034'));
      const edge = c => !'()'.includes(c);
      if (edge(at(x, y - 1))) isoBox(ctx, x, y, 1, 0.1, 0, 1, tone('#e8e2cc'));
      if (edge(at(x - 1, y))) isoBox(ctx, x, y, 0.1, 1, 0, 1, tone('#e8e2cc'));
      if (edge(at(x + 1, y))) isoBox(ctx, x + 0.9, y, 0.1, 1, 0, 1, tone('#e8e2cc'));
      if (edge(at(x, y + 1))) isoBox(ctx, x, y + 0.9, 1, 0.1, 0, 1, tone('#e8e2cc'));
    },
  }),
  ')': (x, y) => ({                                          // Beckenleiter: Wasser wie '(', zwei Chromholme ueber den Rand (-y)
    x, y, w: 1, d: 1, h: 14, draw(ctx) {
      FURNITURE['('](x, y).draw(ctx);
      for (const px of [0.3, 0.66]) { isoBox(ctx, x + px, y + 0.25, 0.04, 0.04, 0, 12, tone('#c8ccd0')); isoBox(ctx, x + px, y + 0.02, 0.04, 0.25, 12, 1, tone('#c8ccd0')); }
      for (const z of [3, 7]) isoBox(ctx, x + 0.3, y + 0.25, 0.4, 0.03, z, 0.6, tone('#b0b4b8'));
    },
  }),
  '[': (x, y) => ({                                          // Loch im Boden, unten gruenes Leuchten (Fliesenbad); blockiert, leuchtet selbst
    x, y, w: 1, d: 1, h: 1, bright: true, draw(ctx) {
      isoBox(ctx, x + 0.1, y + 0.1, 0.8, 0.8, 0, 0.4, tone('#0c1a10'));
      isoBox(ctx, x + 0.25, y + 0.25, 0.5, 0.5, 0, 0.5, tone('#2ed15a'));
      isoBox(ctx, x + 0.4, y + 0.4, 0.2, 0.2, 0, 0.6, tone('#121a14'));
    },
  }),
  ']': (x, y) => ({                                          // runder weisser Gartentisch mit weissem Gitterstuhl
    x: x + 0.1, y: y + 0.1, w: 0.8, d: 0.8, h: 20, draw(ctx) {
      isoBox(ctx, x + 0.47, y + 0.47, 0.06, 0.06, 0, 13, tone('#d8d8d4'));
      isoBox(ctx, x + 0.2, y + 0.2, 0.6, 0.6, 13, 1, tone('#eeeeea'));
      isoBox(ctx, x + 0.62, y + 0.62, 0.3, 0.3, 7, 1, tone('#e8e8e4'));
      isoBox(ctx, x + 0.62, y + 0.88, 0.3, 0.04, 8, 10, tone('#e2e2de'));
    },
  }),
  '^': (x, y) => ({                                          // Stapel gruener Strassenschilder an der Wand (-y), schief; blockiert nichts
    x: x + 0.1, y, w: 0.8, d: 0.05, h: 40, solid: false, draw(ctx) {
      for (let i = 0; i < 4; i++) {
        const z = 18 + i * 5, o = (hash(x + i, y) - 0.5) * 0.15;
        isoBox(ctx, x + 0.12 + o, y + 0.01 * i, 0.7, 0.02, z, 4, tone('#2f8a4a'));
        isoBox(ctx, x + 0.2 + o, y + 0.01 * i + 0.02, 0.45, 0.003, z + 1.5, 0.8, tone('#e8f0e8'));
      }
    },
  }),
  '&': (x, y) => ({                                          // verstreute Blaetter Papier; begehbar
    x: x + 0.15, y: y + 0.15, w: 0.7, d: 0.7, h: 1, solid: false, draw(ctx) {
      for (const [px, py] of [[0.15, 0.2], [0.45, 0.4], [0.3, 0.6]].filter((_, i) => hash(x + i, y) < 0.8)) isoBox(ctx, x + px, y + py, 0.26, 0.2, 0, 0.3, tone('#f2f0ea'));
    },
  }),
  5: (x, y) => ({                                            // Seil, lose auf dem Boden; begehbar
    x: x + 0.2, y: y + 0.25, w: 0.6, d: 0.5, h: 2, solid: false, draw(ctx) {
      const rope = tone('#b8a070');
      for (const [px, py, w, d] of [[0.2, 0.3, 0.5, 0.06], [0.25, 0.42, 0.4, 0.06], [0.3, 0.54, 0.5, 0.06], [0.62, 0.3, 0.06, 0.3], [0.7, 0.6, 0.1, 0.05]]) isoBox(ctx, x + px, y + py, w, d, 0, 1, rope);
    },
  }),
  n: (x, y) => ({                                            // Umkleidebank
    x: x + 0.1, y: y + 0.3, w: 0.8, d: 0.35, h: 10, draw(ctx) {
      for (const px of [0.15, 0.78]) isoBox(ctx, x + px, y + 0.35, 0.07, 0.25, 0, 8, grey);
      isoBox(ctx, x + 0.1, y + 0.3, 0.8, 0.35, 8, 2, wood);
    },
  }),
  e: (x, y) => ({                                            // Schaltschrank mit Lueftung und Warnschild
    x: x + 0.05, y: y + 0.1, w: 0.9, d: 0.6, h: 46, draw(ctx) {
      const lv = lvAt(x, y), cab = lv === 1 ? rusty : metalCab;
      isoBox(ctx, x + 0.05, y + 0.1, 0.9, 0.6, 0, 46, {
        ...cab, left: front(cab.left, x + 0.05, 0.9, y + 0.7, (u, z) => {
          if (lv === 3 && z > 16 && z < 19 && u > 0.15 && u < 0.85) return Math.floor(u * 12) % 2 ? '#40d060' : '#2a3a2c';   // LED-Leiste
          if (lv === 1 && hash(Math.floor(u * 9), z) < 0.12) return '#5a4a36';                  // Roststellen
          if (z > 25 && z < 31 && u > 0.4 && u < 0.6) return Math.abs(u - 0.5) * 20 < (30 - z) * 0.5 ? '#1a1a1a' : '#e0c020';
          if (Math.abs(u - 0.5) < 0.012) return '#5a5c5a';                                  // Tuerspalt
          return undefined;
        }),
      });
    },
  }),
  x: (x, y) => ({                                            // Kartonstapel
    x: x + 0.1, y: y + 0.15, w: 0.8, d: 0.75, h: 22, draw(ctx) {
      isoBox(ctx, x + 0.1, y + 0.15, 0.45, 0.45, 0, 12, cardboard);
      isoBox(ctx, x + 0.45, y + 0.45, 0.45, 0.45, 0, 10, cardboard);
      isoBox(ctx, x + 0.15, y + 0.2, 0.35, 0.35, 12, 9, cardboard);
      const tape = { top: '#d8c49a' };                        // Klebeband ueber die Deckel
      isoBox(ctx, x + 0.45, y + 0.65, 0.45, 0.05, 10, 0, tape);
      isoBox(ctx, x + 0.15, y + 0.35, 0.35, 0.05, 21, 0, tape);
    },
  }),
  z: (x, y) => ({                                            // Eindaemmungsbox: Warnstreifen, Sichtfenster
    x: x + 0.1, y: y + 0.1, w: 0.8, d: 0.8, h: 30, draw(ctx) {
      const steel = box3('#5a5e62', '#4a4e52', '#3c4044');
      const stripes = (u, z) => (z < 6 ? (Math.floor(u * 10 + z * 0.4) % 2 ? '#d8b828' : '#1e1e1e') : undefined);
      isoBox(ctx, x + 0.1, y + 0.1, 0.8, 0.8, 0, 30, {
        ...steel,
        left: front(steel.left, x + 0.1, 0.8, y + 0.9, (u, z) => stripes(u, z)
          ?? (z > 14 && z < 24 && u > 0.3 && u < 0.7 ? (z === 23 || u < 0.33 ? '#2a2e30' : '#6a8a7a') : undefined)),
        right: (sx, sy) => (stripes(onFaceX(sx + 0.5, sy + 0.5, x + 0.9).y % 1, Math.floor(onFaceX(sx + 0.5, sy + 0.5, x + 0.9).z)) ?? steel.right(sx, sy)),
      });
      isoBox(ctx, x + 0.42, y + 0.42, 0.16, 0.16, 30, 3, box3('#c83a2a', '#a82e22', '#8a261c'));   // Warnlampe
    },
  }),
  l: (x, y) => ({                                            // zwei Metallspinde
    x: x + 0.1, y: y + 0.3, w: 0.8, d: 0.45, h: 44, draw(ctx) {
      const metal = box3('#8a968a', '#7a867a', '#626d62');
      isoBox(ctx, x + 0.1, y + 0.3, 0.8, 0.45, 0, 44, {
        ...metal, left: front(metal.left, x + 0.1, 0.8, y + 0.75, (u, z) => {
          const v = (u * 2) % 1;                              // Position innerhalb einer Spindtuer
          if (v < 0.04 || v > 0.96 || z < 2) return '#4e584e';
          if (z >= 34 && z <= 39 && v > 0.3 && v < 0.7) return z % 2 ? '#4e584e' : undefined;   // Lueftung
          if (z === 41 && v > 0.42 && v < 0.58) return '#e8e4d6';                               // Nummernschild
          if (z >= 20 && z <= 23 && v > 0.78 && v < 0.86) return '#c8c4b8';                     // Griff
          return undefined;
        }),
      });
    },
  }),
  w: (x, y) => zoneAt(x, y).red ? MAILBOX(x, y) : ({          // Wasserspender mit Kanister; im Roten Draussen ein Briefkasten
    x: x + 0.3, y: y + 0.3, w: 0.4, d: 0.4, h: 38, draw(ctx) {
      const lv = lvAt(x, y);
      if (lv === 1) {                                        // alt: Kanister auf einer Holzkiste
        isoBox(ctx, x + 0.28, y + 0.28, 0.44, 0.44, 0, 14, wood);
        isoBox(ctx, x + 0.33, y + 0.33, 0.34, 0.34, 14, 14, { top: 'rgba(120,170,220,0.85)', left: noisy('rgba(100,150,210,0.8)', 'rgba(200,225,245,0.9)', 0.06), right: 'rgba(80,125,185,0.8)' });
        return;
      }
      if (lv === 3) for (let i = 0; i < 3; i++) isoBox(ctx, x + 0.72, y + 0.4, 0.08, 0.08, i * 3, 3, white);   // Becherstapel daneben
      isoBox(ctx, x + 0.3, y + 0.3, 0.4, 0.4, 0, 22, {
        ...white, left: front(white.left, x + 0.3, 0.4, y + 0.7, (u, z) => {
          if (z >= 15 && z <= 16) return u > 0.25 && u < 0.4 ? '#3060b0' : u > 0.6 && u < 0.75 ? '#c03a30' : undefined;   // Zapfhaehne
          if (z >= 9 && z <= 12 && u > 0.15 && u < 0.85) return z === 9 ? '#6a6860' : '#3a3a38';                           // Nische
          return undefined;
        }),
      });
      isoBox(ctx, x + 0.35, y + 0.35, 0.3, 0.3, 22, 13, { top: 'rgba(120,170,220,0.85)', left: noisy('rgba(100,150,210,0.8)', 'rgba(200,225,245,0.9)', 0.06), right: 'rgba(80,125,185,0.8)' });
      isoBox(ctx, x + 0.45, y + 0.45, 0.1, 0.1, 35, 2, box3('#3060b0', '#28509a', '#204480'));
    },
  }),
  u: (x, y) => zoneAt(x, y).red ? HYDRANT(x, y) : ({          // Muelleimer mit Papier; im Roten Draussen ein Hydrant
    x: x + 0.35, y: y + 0.35, w: 0.3, d: 0.3, h: 11, draw(ctx) {
      const lv = lvAt(x, y);
      isoBox(ctx, x + 0.35, y + 0.35, 0.3, 0.3, 0, 11, { ...(lv === 1 ? rusty : lv === 3 ? box3('#3a7a9a', '#2e6a86', '#245a72') : box3('#5e6a5c', '#4e584c', '#424a40')), top: '#2a2e28' });
      isoBox(ctx, x + 0.42, y + 0.4, 0.12, 0.12, 9, 3, white);
      if (lv === 3) isoBox(ctx, x + 0.33, y + 0.33, 0.34, 0.34, 11, 1, grey);   // Deckelrand
      if (lv === 1) isoBox(ctx, x + 0.62, y + 0.6, 0.12, 0.1, 0, 2, white);      // daneben gefallenes Papier
    },
  }),
  g: (x, y) => ({                                            // gruener Muellcontainer mit Deckel und Rollen
    x: x + 0.05, y: y + 0.15, w: 0.9, d: 0.7, h: 26, draw(ctx) {
      const gal = biomeAt(x, y) === 'bgalerie', green = gal ? box3('#6a2a2a', '#5a2222', '#4a1c1c') : box3('#4a7a3a', '#3e6a30', '#325a26');   // Galerie: dunkelrot
      for (const [px, py] of [[0.1, 0.2], [0.82, 0.2], [0.1, 0.75], [0.82, 0.75]]) isoBox(ctx, x + px, y + py, 0.08, 0.08, 0, 2, seat);
      isoBox(ctx, x + 0.05, y + 0.15, 0.9, 0.7, 2, 20, {
        ...green, left: front(green.left, x + 0.05, 0.9, y + 0.85, (u, z) => (z === 17 ? '#2a4a20' : z > 6 && z < 12 && u > 0.3 && u < 0.7 ? '#e8e6de' : undefined)),   // Rand und Schild
      });
      isoBox(ctx, x + 0.03, y + 0.13, 0.94, 0.74, 22, 2, gal ? box3('#5a5a5c', '#4a4a4c', '#3c3c3e') : box3('#2e4a26', '#26401f', '#1f3619'));   // Deckel
      isoBox(ctx, x + 0.2, y + 0.18, 0.3, 0.2, 24, 3, box3('#2a2a2c', '#222224', '#1c1c1e'));     // Muellsack quillt raus
    },
    animate(ctx) {                                           // mit Leiche: Deckel hochgeklappt, innen und vorn Blut, ein Arm haengt heraus
      if (!stock.full(x, y)) return;
      const blood = box3('#7a1a16', '#6a1612', '#58120e');
      isoBox(ctx, x + 0.07, y + 0.17, 0.86, 0.66, 22, 2, blood);
      isoBox(ctx, x + 0.03, y + 0.1, 0.94, 0.05, 24, 18, box3('#2e4a26', '#26401f', '#1f3619'));   // Deckel steht hinten hoch
      isoBox(ctx, x + 0.45, y + 0.6, 0.1, 0.28, 22, 2, box3('#d8b8a0', '#c4a48c', '#a88a74'));     // Arm ueber dem Rand
      for (const u of [0.25, 0.6, 0.78]) isoBox(ctx, x + u, y + 0.84, 0.05, 0.01, 10 + 8 * hash(u * 10, x), 12 - 8 * hash(u * 10, x), blood);   // Blutspuren vorn
    },
  }),
  j: (x, y) => ({                                            // Haufen schwarzer Muellsaecke
    x: x + 0.15, y: y + 0.2, w: 0.7, d: 0.65, h: 14, draw(ctx) {
      const bag = box3('#2e2e32', '#242428', '#1c1c20', 0.25);
      isoBox(ctx, x + 0.15, y + 0.4, 0.4, 0.4, 0, 9, bag);
      isoBox(ctx, x + 0.45, y + 0.2, 0.38, 0.38, 0, 10, bag);
      isoBox(ctx, x + 0.3, y + 0.3, 0.32, 0.32, 9, 7, bag);
      isoBox(ctx, x + 0.42, y + 0.42, 0.06, 0.06, 16, 2, box3('#d6b52c', '#c4a426', '#a88a1e'));   // gelbes Zugband
    },
  }),
  v: (x, y) => ({                                            // Rollwagen mit Roehrenfernseher und Videorekorder
    x: x + 0.2, y: y + 0.25, w: 0.6, d: 0.5, h: 34, draw(ctx) {
      const lv = lvAt(x, y);
      if (lv === 3) {                                        // modern: grosser Flachbildschirm auf Standfuss
        isoBox(ctx, x + 0.45, y + 0.4, 0.1, 0.1, 0, 14, sleek);
        isoBox(ctx, x + 0.3, y + 0.3, 0.4, 0.3, 0, 1, sleek);
        isoBox(ctx, x + 0.1, y + 0.45, 0.8, 0.08, 14, 18, { ...sleek, left: front(sleek.left, x + 0.1, 0.8, y + 0.53, (u, z, sx, sy) => (u > 0.05 && u < 0.95 && z > 15 && z < 31 ? (sy % 2 ? '#3a6a8a' : '#4a7a9a') : undefined)) });
        return;
      }
      if (lv === 1) { isoBox(ctx, x + 0.2, y + 0.25, 0.6, 0.5, 0, 16, cardboard); isoBox(ctx, x + 0.3, y + 0.35, 0.4, 0.3, 16, 8, box3('#4a4844', '#3e3c38', '#34322e')); return; }   // alt: kleiner Fernseher auf einer Kiste
      for (const [px, py] of [[0.2, 0.25], [0.74, 0.25], [0.2, 0.69], [0.74, 0.69]]) isoBox(ctx, x + px, y + py, 0.06, 0.06, 0, 16, grey);
      isoBox(ctx, x + 0.2, y + 0.25, 0.6, 0.5, 3, 1, grey);
      isoBox(ctx, x + 0.25, y + 0.3, 0.5, 0.4, 4, 4, {
        ...box3('#2a2a2c', '#222224', '#1c1c1e'), left: front(noisy('#2a2a2c', '#222224'), x + 0.25, 0.5, y + 0.7, (u, z) => (z === 6 && u > 0.15 && u < 0.6 ? '#0e0e10' : z === 6 && u > 0.75 && u < 0.8 ? '#40d060' : undefined)),
      });
      isoBox(ctx, x + 0.2, y + 0.25, 0.6, 0.5, 15, 1, grey);
      isoBox(ctx, x + 0.22, y + 0.3, 0.56, 0.42, 16, 11, {
        ...box3('#4a4844', '#3e3c38', '#34322e'), left: front(noisy('#4a4844', '#3e3c38'), x + 0.22, 0.56, y + 0.72, (u, z, sx, sy) => {
          if (u > 0.1 && u < 0.76 && z > 17 && z < 25) {                                        // Bildschirm mit Zeilen und Glanz
            if (z === 23 && u > 0.18 && u < 0.4) return '#8aa8a4';
            return sy % 2 ? '#3a5450' : '#44605c';
          }
          if (u > 0.84 && u < 0.92 && (z === 19 || z === 22)) return '#8a8880';                  // Drehknoepfe
          return undefined;
        }),
      });
    },
  }),
  q: (x, y) => ({                                            // Bandlaufwerk-Schrank mit zwei Spulen
    x: x + 0.1, y: y + 0.2, w: 0.8, d: 0.55, h: 46, draw(ctx) {
      isoBox(ctx, x + 0.1, y + 0.2, 0.8, 0.55, 0, 46, {
        ...beige, left: front(beige.left, x + 0.1, 0.8, y + 0.75, (u, z, sx, sy) => {
          for (const c of [0.3, 0.7]) {                       // Spulen: u-Schritt ~ z-Schritt (0.8 Zellen ~ 13 z)
            const r = Math.hypot((u - c) * 13, z - 31);
            if (r < 1.5) return '#2a2a2a';
            if (r < 4.5) return r > 3.6 ? '#5a5a58' : '#3e3e3c';
          }
          if (z >= 24 && z <= 38 && u > 0.08 && u < 0.92) return z === 24 || z === 38 || u < 0.11 || u > 0.89 ? '#6a6355' : '#2c302e';   // Sichtfenster
          if (z >= 12 && z <= 17 && u > 0.15 && u < 0.85) {   // Bedienfeld mit Lampen
            if (z === 15 && Math.floor(u * 20) % 3 === 0) return hash(sx, 3) < 0.5 ? '#e0a030' : '#40b050';
            return '#7a7466';
          }
          return undefined;
        }),
      });
    },
  }),
  a: (x, y) => ({                                            // Snackautomat: Glasfront mit Faechern, Muenzfeld rechts
    x: x + 0.1, y: y + 0.25, w: 0.8, d: 0.55, h: 46, draw(ctx) {
      const lv = lvAt(x, y), body = lv === 1 ? box3('#8a6a62', '#7a5a52', '#624842') : lv === 3 ? box3('#3a6aa8', '#2e5a94', '#244a7a') : box3('#a8403a', '#943630', '#7a2c28');   // alt: verblichen, modern: blau
      if (lv === 3) isoBox(ctx, x + 0.1, y + 0.25, 0.8, 0.55, 46, 2, box3('#e8e6de', '#cfccc2', '#b6b3a9'));   // Leuchtschild oben
      isoBox(ctx, x + 0.1, y + 0.25, 0.8, 0.55, 0, 46, {
        ...body, left: front(body.left, x + 0.1, 0.8, y + 0.8, (u, z, sx, sy) => {
          if (u > 0.08 && u < 0.7 && z > 14 && z < 42) {                       // Glasfenster mit 4 Faechern
            if ((z - 15) % 7 === 0) return '#5a5c5e';
            const slot = Math.floor(u * 9);
            if (lv === 1 && hash(slot, Math.floor(z / 7)) < 0.6) return '#2a3236';   // alt: halb leer
            return (z - 15) % 7 < 4 && slot % 2 ? ['#e0c040', '#40a0d0', '#e06040', '#60b050'][(slot + Math.floor(z / 7)) % 4] : '#2a3236';
          }
          if (u > 0.76 && u < 0.9 && z > 28 && z < 38) return z % 3 ? '#cfccc2' : '#3a3a38';   // Tastenfeld
          if (u > 0.15 && u < 0.6 && z > 4 && z < 10) return '#1c1c1e';                        // Ausgabeschacht
          return undefined;
        }),
      });
    },
  }),
  f: (x, y) => zoneAt(x, y).red ? TREE(x, y) : ({            // Topfpflanze; im Roten Draussen ein Baum
    x: x + 0.32, y: y + 0.32, w: 0.36, d: 0.36, h: 30, draw(ctx) {
      isoBox(ctx, x + 0.36, y + 0.36, 0.28, 0.28, 0, 9, zoneAt(x, y).tunnel ? box3('#e6e4de', '#cfccc4', '#b4b1aa') : box3('#a8603c', '#8e4e30', '#784026'));   // Red-City-Tunnel: weisse Toepfe
      isoBox(ctx, x + 0.38, y + 0.38, 0.24, 0.24, 9, 0, { top: '#3a2a1e' });
      isoBox(ctx, x + 0.48, y + 0.48, 0.04, 0.04, 9, 10, box3('#5a4a2e', '#4a3c24', '#3e321e'));
      const leaf = box3('#5e8a3e', '#4a7030', '#3c5c26', 0.25);
      // Blattbuesche, fest gestreut, von hinten nach vorn gezeichnet
      Array.from({ length: 10 }, (_, i) => ({ a: i * 2.4, r: 0.06 + 0.06 * (i % 3), z: 12 + (i * 5) % 15 }))
        .map(b => ({ ...b, x: x + 0.42 + Math.cos(b.a) * b.r, y: y + 0.42 + Math.sin(b.a) * b.r }))
        .sort((p, q) => p.x + p.y - q.x - q.y || p.z - q.z)
        .forEach(b => isoBox(ctx, b.x, b.y, 0.16, 0.16, b.z, 4, leaf));
    },
  }),
  y: (x, y) => {                                             // Feldbett ueber 2 Kacheln (bzw. 1, wenn allein): Metallgestell, olivgruene Plane, Kissen
    const L = bedOf(x, y).len;
    return {
      x: x + 0.1, y: y + 0.1, w: L - 0.2, d: 0.8, h: 12, draw(ctx) {
        const lv = lvAt(x, y), z0 = lv === 1 ? 0 : 8;   // alt: Matte auf dem Boden
        if (lv > 1) for (const [px, py] of [[0.12, 0.12], [L - 0.18, 0.12], [0.12, 0.82], [L - 0.18, 0.82]]) isoBox(ctx, x + px, y + py, 0.05, 0.05, 0, 8, lv === 3 ? darkWood : grey);
        isoBox(ctx, x + 0.1, y + 0.1, L - 0.2, 0.8, z0, lv === 3 ? 4 : 2, lv === 3 ? box3('#4a6a9a', '#3e5a86', '#324a70', 0.2) : box3('#6a7a4a', '#5a6a3e', '#4a5832', 0.2));
        isoBox(ctx, x + 0.15, y + 0.18, 0.28, 0.64, z0 + (lv === 3 ? 4 : 2), 2, white);
        if (lv === 3) isoBox(ctx, x + 0.55, y + 0.1, 0.06, 0.8, 12, 0, { top: '#e8e6de' });   // Streifen auf der Decke
      },
    };
  },
  // Portal (9 x 3 Kacheln, Anker links hinten) im Institutsstil: zweistufiges Gehaeuse aus cremefarbenen Modulplatten
  // (wie die Geraete im Labor), Warnstreifen am Sockel und an der Kante, Statuslampen, Lueftungsgitter, Typenschild.
  // Unten eine schwere Stahl-Schiebetuer, dahinter gelbes Backrooms-Licht. Sie gleitet auf, solange portal.want.
  // Backrooms: Portal-Eingang in der Wand – Stahlplatte mit derselben Oeffnung, Zarge und Schiebetuer wie das Portal im Buero
  // (gleicher Zustand portal.open); dahinter die Portalhalle des Instituts. Schwelle (P) liegt vor der Mitte (x + 1.5).
  T: (x, y) => {
    const Y = y + 0.35, Z0 = 4, DL = x + 0.3, DR = x + 2.7, DH = 46;
    const hazard = (q, z) => (Math.floor(q * 4 + z / 2) % 2 ? '#d6b52c' : '#2a2826');
    const steel = box3('#5a5e62', '#4a4e52', '#3e4246', 0.06);
    const face = (q, z) => {                                 // q = Position ab x
      const zz = z - Z0;
      if (q < DL - x || q > DR - x || zz < 0 || zz >= DH) return zz >= DH + 2 && zz < DH + 5 ? hazard(q, zz) : zz < 0 ? hazard(q, z) : undefined;
      if (q < DL - x + 0.18 || q > DR - x - 0.18 || zz >= DH - 4) return zz >= DH - 4 && zz < DH - 1 ? hazard(q, zz) : '#3a3e44';   // Zarge
      return '#1a1c20';
    };
    return {
      x, y, w: 3, d: 0.35, h: 58, overWalls: true,   // breit: Wand dahinter (Ecke zur Nische) sonst faelschlich davor sortiert
      draw(ctx) { isoBox(ctx, x, y, 3, 0.35, 0, 58, { ...steel, left: front(steel.left, x, 3, Y, (u, z) => face(u * 3, z)) }); },
      animate(ctx, t) { portalDoor(ctx, t, portal.open, DL + 0.18, DR - 0.18, Y, Z0, Z0 + DH - 4, (fx, fz) => behindOffice(fx, fz, Y, Z0), '200,215,235'); },
    };
  },
  O: (x, y) => {
    const Y1 = y + 2.3, Y2 = y + 1.8, Z0 = 4;                 // Vorderseiten unten / oben (oben zurueckgesetzt), Sockelhoehe
    const DL = x + 3.3, DR = x + 5.7, DH = 46;                // Tueroeffnung (Hoehe ab Sockel)
    const hazard = (q, z) => (Math.floor(q * 4 + z / 2) % 2 ? '#d6b52c' : '#2a2826');
    // Modulplatten: q = Position in Kacheln, n Module auf w Kacheln, Reihen zwischen z0..z1 mit Fuge in der Mitte
    const panel = (q, z, w, n, z0, z1) => {
      const f = frac(q / w * n), mid = Math.round((z0 + z1) / 2);
      if (f < 0.025 || f > 0.975 || z <= z0 + 1 || z >= z1 - 1 || z === mid) return '#8f8877';
      if ((f > 0.05 && f < 0.07) || z === z0 + 3 || z === mid + 2) return '#f2ecdc';          // Kante der Platte, Licht von oben
      if ((f < 0.1 || f > 0.9) && [z0 + 4, mid - 3, mid + 4, z1 - 4].some(b => Math.abs(z - b) < 1)) return '#6a6456';   // Schrauben
      if (Math.abs(f - 0.5) < 0.07 && Math.abs(z - mid) < 3) return z === mid - 2 ? '#9a9482' : '#5e5a50';          // Riegel
      return undefined;
    };
    const backrooms = (q, z) => {                            // Blick durch die Tuer: gelber Gang, Deckenlicht, Teppich
      const zz = z - Z0;
      if (q < DL - x || q > DR - x || zz < 0 || zz >= DH) return undefined;
      if (q < DL - x + 0.18 || q > DR - x - 0.18 || zz >= DH - 4) return zz >= DH - 4 && zz < DH - 1 ? hazard(q, zz) : '#3a3e44';   // Zarge
      const inner = q > 4.1 && q < 4.9 && zz > 10 && zz < 30;
      if (zz >= 32) return frac(q * 3) < 0.45 ? '#fff6c8' : '#e0d090';
      if (zz < 6) return inner ? '#a8964e' : hash(Math.floor(q * 20), zz) < 0.2 ? '#7c6c34' : '#8c7c3c';
      return inner ? (frac(q * 8) < 0.5 ? '#ecd982' : '#e2ce76') : (frac(q * 5) < 0.5 ? '#c8b254' : '#bca84e');
    };
    const upper = (q, z) => {                                // obere Stufe: Typenschild, Lueftungsgitter, Platten
      if (q > 3.2 && q < 4.6 && z >= 90 && z <= 97) return z === 90 || z === 97 || q < 3.25 || q > 4.55 ? '#2a2826'   // Schild "PORTAL A-1"
        : (z === 93 || z === 94) && frac(q * 6) < 0.6 ? '#f0ece0' : '#2f5f8a';
      if ((q < 1.6 || q > 6.2) && z >= 72 && z <= 84) return z % 2 ? '#3a3830' : '#a9a290';       // Lueftung
      return panel(q, z, 7.8, 7, 62, 104);
    };
    const shell = box3('#ddd6c4', '#cbc4b0', '#aca591', 0.06), dark = box3('#3a3834', '#302e2a', '#262420');
    const stripes = { ...dark, left: front(dark.left, x, 9, y + 2.5, (u, z) => hazard(u * 9, z)) };
    return {
      x, y: y + 0.1, w: 9, d: 2.8, h: 110, overWalls: true, seeThrough: true,   // main.js: wird durchsichtig, wenn dahinter jemand oder etwas steht
      draw(ctx) {
        isoBox(ctx, x, y + 0.1, 9, 2.8, 0, Z0, { ...dark, left: front(dark.left, x, 9, y + 2.9, (u, z) => hazard(u * 9, z)) });   // Sockel mit Warnstreifen
        isoBox(ctx, x + 0.1, y + 0.3, 8.8, 2.0, Z0, 54, { ...shell,   // untere Stufe mit Tuer
          left: front(shell.left, x + 0.1, 8.8, Y1, (u, z) => backrooms(0.1 + u * 8.8, z) ?? panel(u * 8.8, z, 8.8, 8, Z0, 58)) });
        isoBox(ctx, x, y + 0.2, 9, 2.3, 58, 4, stripes);      // Kante mit Warnstreifen, steht vorn ueber
        isoBox(ctx, x + 0.6, y + 0.4, 7.8, 1.4, 62, 42, { ...shell, left: front(shell.left, x + 0.6, 7.8, Y2, (u, z) => upper(u * 7.8, z)) });
        isoBox(ctx, x + 8.1, y + 0.9, 0.3, 0.3, 104, 3, dark); // Sockel der Warnleuchte
      },
      animate(ctx, t) {
        const a = portal.open;                                // gleitet in main.js (auch wenn man gerade in den Backrooms ist)
        for (let i = 0; i < 8; i++) {                         // Statuslampen auf der oberen Stufe: gruen = zu, gelb laufend = offen
          const on = a > 0 ? (Math.floor(t * 8) - i) % 8 === 0 || a >= 1 : hash(i, Math.floor(t * 1.5)) < 0.8;
          const p = toScreen(x + 1.2 + i * 0.9, Y2, 66);
          ctx.fillStyle = '#1a1816'; ctx.fillRect(Math.round(p.x) - 2, Math.round(p.y) - 2, 4, 3);
          ctx.fillStyle = a > 0 ? (on ? '#ffcc30' : '#5a4a1a') : (on ? '#5ae070' : '#1e4a26');
          ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 1);
        }
        if (a > 0) for (const [g, al] of [[1.6, 0.28], [0.6, 0.35]]) fillConvex(ctx, [toScreen(DL, Y1, 0), toScreen(DR, Y1, 0), toScreen(DR + g, Y1 + 2.4 + g * 2, 0), toScreen(DL - g, Y1 + 2.4 + g * 2, 0)],
          `rgba(255,225,120,${(al * a).toFixed(2)})`);        // Lichtkegel auf dem Boden, innen heller
        portalDoor(ctx, t, a, DL + 0.18, DR - 0.18, Y1, Z0, Z0 + DH - 4, (fx, fz) => behindDoor(fx, fz, Y1, Z0), '255,220,120');
        if (Math.floor(t * 1.5) % 2) return;                 // rote Warnleuchte oben rechts
        const p = toScreen(x + 8.25, y + 1.05, 108), bx = Math.round(p.x), by = Math.round(p.y);
        ctx.fillStyle = 'rgba(255,60,40,0.25)'; ctx.fillRect(bx - 7, by - 6, 14, 11);
        ctx.fillStyle = '#ff4a32'; ctx.fillRect(bx - 2, by - 3, 4, 4);
      },
    };
  },
  // Backrooms: verrottete Leiche, sitzt zusammengesackt mit dem Ruecken an der Wand (Wand bei -x), Beine nach +x, Kopf zur Seite gekippt
  L: (x, y) => ({
    x: x + 0.05, y: y + 0.06, w: 1.05, d: 0.88, h: 26, draw(ctx) {
      // fleckig verrottet: dunkle Flecken in 3x3-Pixel-Klumpen statt Pixelrauschen
      const blot = (base, dark, n) => (sx, sy) => (hash(Math.floor(sx / 3), Math.floor(sy / 3)) < n ? dark : hash(sx, sy) < 0.1 ? shade(base, 0.9) : base);
      const rot = (base, dark, n = 0.3) => ({ top: blot(base, dark, n), left: blot(shade(base, 0.85), dark, n), right: blot(shade(base, 0.72), dark, n) });
      fillConvex(ctx, [toScreen(x + 0.05, y - 0.05), toScreen(x + 1.25, y + 0.05), toScreen(x + 1.35, y + 0.95), toScreen(x + 0.05, y + 1.1)],
        noisy('#4a4026', '#3a321c', 0.35));                    // dunkler Fleck unter ihm
      // helle, fleckige Kleidung voller dunkler Faeulnis, fahle Haut (wie im Vorbild)
      const coat = rot('#aca270', '#4a4228', 0.32), pants = rot('#7a6e48', '#3a3422', 0.25), skin = rot('#c2b282', '#3a3220', 0.4), boot = box3('#2c2620', '#231e1a', '#1c1814');
      for (const by of [0.2, 0.56]) {                          // ausgestreckte Beine, Stiefel
        isoBox(ctx, x + 0.34, y + by, 0.62, 0.22, 0, 5, pants);
        isoBox(ctx, x + 0.96, y + by - 0.02, 0.1, 0.26, 0, 8, boot);
      }
      isoBox(ctx, x + 0.2, y + 0.06, 0.32, 0.12, 0, 6, coat);   // Arme liegen schlaff neben ihm
      isoBox(ctx, x + 0.2, y + 0.82, 0.32, 0.12, 0, 6, coat);
      isoBox(ctx, x + 0.05, y + 0.16, 0.36, 0.68, 0, 9, coat);  // Becken und Bauch
      isoBox(ctx, x + 0.07, y + 0.22, 0.26, 0.56, 9, 9, coat);  // Brust, zusammengesackt an der Wand
      isoBox(ctx, x + 0.09, y + 0.54, 0.22, 0.26, 16, 8, skin); // Kopf auf die Schulter gekippt
      isoBox(ctx, x + 0.09, y + 0.54, 0.16, 0.26, 24, 1, box3('#3a2e1e', '#30261a', '#281f15'));   // Haarreste
    },
  }),
  I: (x, y) => ({                                            // Betonstuetze, gestrichen, mit Warnband und Rammschutz unten
    x: x + 0.3, y: y + 0.3, w: 0.4, d: 0.4, h: 70, draw(ctx) {
      const paint = box3('#cfcabb', '#bdb8a8', '#a29d8e', 0.08);
      const band = (u, z) => (z >= 6 && z < 16 ? (Math.floor(u * 4 + z / 3) % 2 ? '#d6b52c' : '#2a2826') : undefined);
      isoBox(ctx, x + 0.3, y + 0.3, 0.4, 0.4, 0, 70, { ...paint, left: front(paint.left, x + 0.3, 0.4, y + 0.7, band) });
    },
  }),
  i: (x, y) => ({                                            // niedrige Absperrung am Weg zum Portal (Weg laeuft entlang y)
    x: x + 0.4, y: y + 0.05, w: 0.2, d: 0.9, h: 10, draw(ctx) {
      for (const py of [0.05, 0.85]) isoBox(ctx, x + 0.45, y + py, 0.1, 0.1, 0, 10, grey);
      isoBox(ctx, x + 0.47, y + 0.05, 0.06, 0.9, 7, 2, yellow);
    },
  }),
};

// Zeichnet nur die Bounding-Box eines Objekts in ein kleines Canvas (statt einer ganzen Welt-Ebene)
function spriteBox(o) {   // Lage und Groesse des Sprites, ohne zu zeichnen; o.box: groessere Malflaeche als die Grundflaeche (Palmenwedel)
  const pts = [];
  o = o.box ?? o;
  for (const a of [o.x, o.x + o.w]) for (const b of [o.y, o.y + o.d]) for (const c of [0, o.h]) pts.push(toScreen(a, b, c));
  const ox = Math.floor(Math.min(...pts.map(p => p.x))) - 1, oy = Math.floor(Math.min(...pts.map(p => p.y))) - 1;
  return { ox, oy, cw: Math.ceil(Math.max(...pts.map(p => p.x))) - ox + 2, ch: Math.ceil(Math.max(...pts.map(p => p.y))) - oy + 2 };
}
function paint(b, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = b.cw; canvas.height = b.ch;
  const ctx = canvas.getContext('2d');
  ctx.translate(-b.ox, -b.oy);
  draw(ctx);
  return canvas;
}
function sprite(o, draw) {
  const b = spriteBox(o);
  return { canvas: paint(b, draw), ox: b.ox, oy: b.oy };
}

// Zufalls-Backrooms veraendern Moebel (Nutzer-Bild "how the complex changes an object"): die meisten normal, sonst eine Variante.
// Arbeitet auf dem fertigen Sprite, gilt also fuer jedes Moebel. Mehrfeld-Moebel (Sofa, Kueche) nehmen eine Variante fuers Ganze.
const WARPS = ['stretch', 'small', 'double', 'fuse', 'evolve'];   // ohne 'Teile fehlen'/'versunken': halbe Sprites sahen schlecht aus (Nutzer)
function warpAt(x, y, ch) {
  if (!['bhaus', 'bclassic', 'bgalerie', 'bbuero', 'bfliesen', 'bschule', 'bziegel', 'bspiel', 'bspielhaus', 'bspielgrau', 'bmusik', 'bwartung', 'bkopie', 'bcomm', 'bgemaelde'].includes(biomeAt(x, y)) || 'H60Z5D%&=!~()[]^<>/?*-;{`3,"\\'.includes(ch)) return null;   // Bau-Teile (Saeule, Fenster, Bild, Seil) nie
  if (LIGHTS.some(l => l.spot && l.x === x + 0.5 && l.y === y + 0.5)) return null;   // Ausstellungsstueck im Strahler bleibt unveraendert
  let kx = x, ky = y;
  while (at(kx - 1, ky) === ch) kx--;
  while (at(kx, ky - 1) === ch) ky--;
  const v = hash(kx * 7 + 3, ky * 13 + 5) / 0.15;   // ~15 % veraendert, nicht uebertreiben
  if (v >= 1) return null;
  const multi = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => at(x + a, y + b) === ch);
  const list = multi ? ['stretch', 'double', 'fuse'] : WARPS;   // Verkleinern/Nachwuchs zerreissen Mehrfeld-Moebel
  return list[Math.floor(v * list.length)];
}
// Karten mit Lampen (zone.lamps): Moebel so dunkel wie das Licht an ihrer Mitte, sonst leuchten sie hell aus dem Dunkel
function litObj(o) {
  if (o.bright || !zoneAt(Math.floor(o.x + o.w / 2), Math.floor(o.y + o.d / 2)).lamps) return o;
  const a = Math.round(Math.max(0, Math.min(0.92, 1 - lightAt(o.x + o.w / 2, o.y + o.d / 2))) * 25) / 25;   // bis 0.92: im Dunkeln so dunkel wie der Boden (Nutzer: Moebel waren zu hell)
  let canvas = a ? tinted(o.canvas, `rgba(8,8,14,${a})`) : o.canvas;
  const t = tintAt(o.x + o.w / 2, o.y + o.d / 2);   // farbige Lampe in der Naehe: Moebel leicht in ihrer Farbe (Rotes Draussen: kraeftig, wie auf den Fotos)
  if (t) { const m = Math.max(...t), red = zoneAt(Math.floor(o.x + o.w / 2), Math.floor(o.y + o.d / 2)).red || tintAt(o.x + o.w / 2, o.y + o.d / 2)?.[0] > 1.3, al = Math.round(Math.min(red ? 0.9 : 0.35, (m - Math.min(...t)) * (red ? 0.8 : 0.4)) * 20) / 20; if (al) canvas = tinted(canvas, `rgba(${t.map(c => Math.round(255 * c / m)).join(',')},${al})`, 'multiply'); }   // multiply: Licht faerbt, statt flach zu uebermalen (Nutzer: komische Schattierung)
  return canvas === o.canvas ? o : { ...o, canvas };
}
function warp({ canvas: c, ox, oy }, kind) {
  const w = c.width, h = c.height, out = document.createElement('canvas');
  out.width = w * 2; out.height = h * 3;
  const g = out.getContext('2d'), base = h * 3;   // Unterkante = Boden
  g.imageSmoothingEnabled = false;
  const put = (sc, dx, sy = sc) => g.drawImage(c, dx, base - h * sy, w * sc, h * sy);
  if (kind === 'stretch') put(1, 0, 1.8);                                   // in die Hoehe gezogen
  if (kind === 'small') put(0.6, w * 0.2);                                  // geschrumpft
  if (kind === 'double') { g.drawImage(c, 4, base - h - 3); put(1, 0); }    // zweites Teil leicht versetzt dahinter
  if (kind === 'fuse') { put(1, 0); g.save(); g.translate(0, base - h * 0.75); g.scale(1, -1); g.drawImage(c, 0, 0); g.restore(); }   // kopfueber oben drauf
  if (kind === 'evolve') { put(1, 0); g.drawImage(c, w * 0.6, base - h * 0.6 + 2, w * 0.6, h * 0.6); g.drawImage(c, w * 1.05, base - h * 0.36 + 4, w * 0.36, h * 0.36); }   // immer kleinere Kopien
  return { canvas: out, ox, oy: oy - h * 2 };
}

// Zeichnen liest die globalen Level-Werte; wer spaeter zeichnet, holt sich die seines Levels zurueck
const level = () => ({ MAP, W, H, ZONES, OUTSIDE, LIGHTS, TALL, EXTRA_LIGHTS, LBUCKET, LGRID, EXITK });
function inLevel(l, fn) {
  const prev = level();
  ({ MAP, W, H, ZONES, OUTSIDE, LIGHTS, TALL, EXTRA_LIGHTS, LBUCKET, LGRID, EXITK } = l);
  try { return fn(); } finally { ({ MAP, W, H, ZONES, OUTSIDE, LIGHTS, TALL, EXTRA_LIGHTS, LBUCKET, LGRID, EXITK } = prev); }
}

// Erst beim ersten Zugriff auf canvas zeichnen: Waende erst, wenn sie ins Bild kommen (Backrooms laden sonst sekundenlang)
function lazySprite(o, draw) {
  const b = spriteBox(o), l = level();
  let canvas;
  return { ...b, get canvas() { return (canvas ??= inLevel(l, () => paint(b, draw))); } };
}

const depthKey = o => o.x + o.w / 2 + o.y + o.d / 2;

// Steht die Figur (px, py) hinter der Wandlinie, zu der diese Zelle gehoert?
// Reihe (entlang x): hinter = py kleiner als die Vorderseite; Spalte (entlang y): px kleiner als die Vorderseite.
// Jeweils nur, solange die Figur nicht schon am vorderen Ende der Linie vorbei ist.
function wallHides(x, y) {
  const row = isWall(x - 1, y) || isWall(x + 1, y), col = isWall(x, y - 1) || isWall(x, y + 1);
  let xEnd = x, yEnd = y;
  while (xEnd + 1 < W && isWall(xEnd + 1, y)) xEnd++;   // ausserhalb der Map gilt alles als Wand
  while (yEnd + 1 < H && isWall(x, yEnd + 1)) yEnd++;
  return (px, py) => (row && py < y + 1 && px < xEnd + 1)
    || (col && px < x + 1 && py < yEnd + 1)
    || (!row && !col && px < x + 1 && py < y + 1);
}

// Sprites pro Level merken: eine Zelle sieht nur anders aus, wenn sich sie oder ihre Nachbarn aendern.
// Wand-Deko (Whiteboard ueber mehrere Zellen) haengt an der ganzen Reihe/Spalte. So zeichnet Bauen nur Betroffenes neu.
const spriteCaches = new WeakMap();
function cellKey(x, y, ch) {
  let k = ch;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) k += at(x + dx, y + dy);
  return DECO[ch] ? k + MAP[y] + MAP.map(r => r[x]).join('') : k;
}

// ---------- Portalhalle: kein Deckenlicht, nur das offene Portal leuchtet sie aus ----------
// Zwei Abdunkel-Stufen: zu = gleichmaessig dunkel, offen = warmes Licht nah am Portal, hinten noch duester.
// Boden als eine Ebene, Moebel/Waende als gefaerbte Kopien ihres Sprites (je Farbe einmal erzeugt).
const DARK = 'rgba(6,8,16,0.72)';
const q8 = v => Math.round(v * 8) / 8;
const litColor = g => (g < 0.35 ? `rgba(6,8,16,${q8(0.5 * (1 - g / 0.35)).toFixed(3)})` : `rgba(255,214,120,${q8(0.3 * (g - 0.35) / 0.65).toFixed(3)})`);
const tints = new WeakMap();
function tinted(c, color, op = 'source-atop') {   // op 'multiply': faerbt ein und behaelt die Schattierung (farbiges Licht)
  let m = tints.get(c);
  if (!m) tints.set(c, m = {});
  const key = op + color;
  if (!m[key]) {
    const t = m[key] = document.createElement('canvas');
    t.width = c.width; t.height = c.height;
    const g = t.getContext('2d');
    g.drawImage(c, 0, 0);
    g.globalCompositeOperation = op;
    g.fillStyle = color; g.fillRect(0, 0, t.width, t.height);
    if (op !== 'source-atop') { g.globalCompositeOperation = 'destination-in'; g.drawImage(c, 0, 0); }   // Umriss behalten
  }
  return m[key];
}
function portalDark(objects) {
  const z = ZONES.find(z => z.type === 'portal');
  let src = null;
  for (let y = z?.y0; z && y <= z.y1 && !src; y++) for (let x = z.x0; x <= z.x1; x++) if (at(x, y) === 'O') { src = { x: x + 4.5, y: y + 2.4 }; break; }
  if (!src) return null;
  const glow = (x, y) => q8(Math.max(0, 1 - Math.hypot((x - src.x) * 0.7, y - src.y) / 10) * (y > src.y - 0.5 ? 1 : 0.6));
  const inside = (x, y) => x >= z.x0 && x < z.x1 + 1 && y >= z.y0 && y < z.y1 + 1;
  const P = toScreen, quad = [P(z.x0, z.y0), P(z.x1 + 1, z.y0), P(z.x1 + 1, z.y1 + 1), P(z.x0, z.y1 + 1)];
  const box = { x: z.x0, y: z.y0, w: z.x1 + 1 - z.x0, d: z.y1 + 1 - z.y0, h: 0 };
  const shut = sprite(box, ctx => fillConvex(ctx, quad, DARK));
  const lit = sprite(box, ctx => fillConvex(ctx, quad, (sx, sy) => { const w = toWorld(sx + 0.5, sy + 0.5); return litColor(glow(w.x, w.y)); }));
  // Wand gehoert zur Halle, wenn ihre sichtbare Seite hineinzeigt (Westwand und Rueckwand); Moebel nach Mittelpunkt
  for (const o of objects) {
    if (o.step) continue;                                    // Tueren zeichnen ihr Sprite staendig neu: nicht faerben
    const cx = o.x + o.w / 2, cy = o.y + o.d / 2;
    if (o.wall ? cx >= z.x0 - 1 && cx < z.x1 + 1 && cy >= z.y0 - 1 && cy < z.y1 + 1 : inside(cx, cy)) o.glow = glow(cx, Math.max(cy, src.y));
  }
  const layer = (ctx, img, alpha) => { if (alpha > 0.01) { const a0 = ctx.globalAlpha; ctx.globalAlpha = a0 * alpha; ctx.drawImage(img.canvas ?? img, img.ox ?? 0, img.oy ?? 0); ctx.globalAlpha = a0; } };   // a0: durchsichtiges Portal (main.js seeThrough)
  return {
    darken(ctx, o) {
      const a = portal.open;
      if (!o) { layer(ctx, shut, 1 - a); layer(ctx, lit, a); return; }
      if (o.glow === undefined) return;
      const s = { ox: o.ox, oy: o.oy };
      layer(ctx, { ...s, canvas: tinted(o.canvas, DARK) }, 1 - a);
      layer(ctx, { ...s, canvas: tinted(o.canvas, litColor(o.glow)) }, a);
    },
    light: (x, y) => (inside(x, y) ? (1 - portal.open) * 0.35 + portal.open * (0.65 + 0.45 * glow(x, y)) : 1),
  };
}

export function createOffice(def) {
  MAP = def.map; EXITK = def.exitKinds ?? {}; W = MAP[0].length; H = MAP.length; ZONES = def.zones; OUTSIDE = def.outside ?? '#'; EXTRA_LIGHTS = def.lights ?? []; OFF = new Set(def.off); TALL = !!def.tall;
  if (!spriteCaches.has(def)) spriteCaches.set(def, new Map());
  const cache = spriteCaches.get(def);
  const cached = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  console.assert(MAP.every(r => r.length === W), 'Map-Zeilen ungleich lang');
  LIGHTS = makeLights(); bucketLights();
  LGRID = new Float32Array((W * LG + 1) * (H * LG + 1)).fill(NaN);
  const background = document.createElement('canvas');
  // nur so gross wie die Karte (Buero klein, Backrooms gross): spart Speicher; rechts/unten etwas Rand fuer Schatten
  background.width = Math.min(VIEW_W, Math.ceil(toScreen(W, 0).x) + 32); background.height = Math.min(VIEW_H, Math.ceil(toScreen(W, H).y) + 32);
  const bg = background.getContext('2d');
  const P = toScreen;
  // Boden erst stueckweise zeichnen, wenn er ins Bild kommt (paintBg); was darauf liegt, merkt sich ops
  const ops = [], lvl = level(), painted = new Set(), CH = 128;   // kleine Stuecke: einzeln schnell genug zum Vorzeichnen (main.js prewarm)
  const inMap = (sx, sy) => { const w = toWorld(sx + 0.5, sy + 0.5); return w.x >= 0 && w.y >= 0 && w.x < W && w.y < H ? floor(sx, sy) : null; };
  const paintBg = (V, ms = Infinity) => {   // ms: Zeitbudget (Bildschirm: Rest folgt in den naechsten Frames, Mitte zuerst – sonst friert Rauszoomen ein)
    const todo = [], mx = V.x + V.w / 2, my = V.y + V.h / 2, end = performance.now() + ms;
    for (let cy = Math.floor(V.y / CH) * CH; cy < Math.min(V.y + V.h, background.height); cy += CH)
      for (let cx = Math.floor(V.x / CH) * CH; cx < Math.min(V.x + V.w, background.width); cx += CH)
        if (!painted.has(cy * 65536 + cx)) todo.push([cx, cy]);
    todo.sort((a, b) => Math.hypot(a[0] - mx, a[1] - my) - Math.hypot(b[0] - mx, b[1] - my));
    for (const [cx, cy] of todo) {
      if (performance.now() > end) break;
      painted.add(cy * 65536 + cx);
      inLevel(lvl, () => {
        bg.save(); bg.beginPath(); bg.rect(cx, cy, CH, CH); bg.clip();
        fillConvex(bg, [{ x: cx, y: cy }, { x: cx + CH, y: cy }, { x: cx + CH, y: cy + CH }, { x: cx, y: cy + CH }], inMap);
        ops.forEach(f => (!f.r || (f.r[0] < cx + CH && f.r[2] > cx && f.r[1] < cy + CH && f.r[3] > cy)) && f());   // sonst jedes Stueck mit allen Moebelschatten der Karte
        bg.restore();
      });
    }
  };
  for (const l of def.labels ?? []) ops.push(() => { const p = P(l.x, l.y); bg.font = '8px monospace'; bg.textAlign = 'center'; bg.fillStyle = '#2e2b27'; bg.fillText(l.text, Math.round(p.x), Math.round(p.y)); });

  const objects = [], solids = [];
  const doors = [], spots = [];   // spots: nutzbare Moebel/Treppe/Portalschwelle fuer Aufgaben der Angestellten
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = at(x, y);
    const bed = ch === 'y' && bedOf(x, y);
    if (bed && bed.x0 !== x) continue;   // zweite Kachel eines Betts: gehoert zum Bett links daneben
    const spot = ((FURNITURE[ch] && ch !== 'D') || ch === 'E' || ch === 'P') && { ch, x, y, usedBy: null };
    if (bed) spot.bed = { x: x + bed.len / 2, y: y + 0.5 };   // hier liegt, wer schlaeft
    if (spot) spots.push(spot);
    if (isWall(x, y)) {
      const hides = wallHides(x, y), rim = isRim(x, y);
      const keep = !rim && [zoneAt(x, y + 1), zoneAt(x + 1, y), zoneAt(x + 1, y + 1)].some(z => z.type === 'portal');   // Ziegelwand hinter der Portalhalle bleibt hoch
      const parts = cached(`w${x},${y}${cellKey(x, y, ch)}`, () => wallParts(x, y, ch).map(p => {
        const box = { x: p.x, y: p.y, w: p.w, d: p.d, h: WALL_H };
        return { box, solid: p.solid, full: lazySprite(box, ctx => p.draw(ctx, WALL_H)), cut: lazySprite(box, ctx => p.draw(ctx, CUT_H)) };
      }));
      for (const { box, solid, full, cut } of parts) {
        // spr = gerade gezeigte Fassung (hoch/niedrig); canvas als Getter, damit nichts vorzeitig zeichnet
        objects.push({ ...box, spr: full, ox: full.ox, oy: full.oy, cw: full.cw, ch: full.ch, get canvas() { return this.spr.canvas; }, full, cut, wall: true, rim, keep, hides });
        if (solid) solids.push(box);
      }
    }
    if (FURNITURE[ch]) {
      if (ch === 'D') { const f = FURNITURE.D(x, y); doors.push(f); objects.push(f); solids.push(f); continue; }   // bewegt sich: eigenes Sprite, kein Schatten
      // Bild erst beim ersten Zugriff malen wie die Waende (lazySprite): sonst kostet das Erzeugen eines Backrooms-Teils Hunderte ms (Nutzer: Welt schneller bauen)
      const f = cached(`f${x},${y}${cellKey(x, y, ch)}L${lvAt(x, y)}`, () => {
        const f = FURNITURE[ch](x, y), b = spriteBox(f), v = warpAt(x, y, ch), l = level();
        let canvas;
        const make = () => inLevel(l, () => { const s = { canvas: paint(b, f.draw), ox: b.ox, oy: b.oy }; return litObj({ ...f, ...(v ? warp(s, v) : s) }).canvas; });
        return { ...f, ox: b.ox, oy: v ? b.oy - b.ch * 2 : b.oy, cw: v ? b.cw * 2 : b.cw, ch: v ? b.ch * 3 : b.ch, paintNow: () => (canvas ??= make()) };   // Masse wie warp()
      });
      for (const [g, c] of [[0.12, 'rgba(30,25,15,0.12)'], [0.04, 'rgba(30,25,15,0.22)']]) {
        const pts = [P(f.x - g, f.y - g), P(f.x + f.w + g, f.y - g), P(f.x + f.w + g, f.y + f.d + g), P(f.x - g, f.y + f.d + g)], xs = pts.map(p => p.x), ys = pts.map(p => p.y);
        ops.push(Object.assign(() => fillConvex(bg, pts, c), { r: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }));   // r: nur in Bodenstuecken zeichnen, die es beruehrt
      }
      objects.push(Object.defineProperty({ ...f, spot }, 'canvas', { get: f.paintNow, enumerable: true }));   // spot: animate sieht, wer das Moebel gerade benutzt
      solids.push(f);
    }
  }
  objects.sort((a, b) => depthKey(a) - depthKey(b));
  // Waende, die nicht vor dem hohen Portal stehen, aber in sein Bild ragen, vor ihm zeichnen; Moebel und Leute bleiben, wo sie sind
  const overlaps = (a, b) => a.ox < b.ox + b.canvas.width && b.ox < a.ox + a.canvas.width && a.oy < b.oy + b.canvas.height && b.oy < a.oy + a.canvas.height;
  for (const o of objects.filter(o => o.overWalls)) {
    const i = objects.indexOf(o);
    const back = objects.slice(i + 1).filter(w => w.wall && w.y < o.y + o.d && w.x < o.x + o.w && overlaps(w, o));   // nur Waende wirklich hinter dem Portal (rechts daneben ist davor)
    for (const w of back) w.underPortal = true;   // main.js reiht davor keine Figuren ein, sonst verdeckt sie das Portal
    const rest = objects.filter(w => !back.includes(w));
    objects.length = 0;
    objects.push(...rest.slice(0, i), ...back, ...rest.slice(i));
  }

  // Abdunkel-Maske pro flackernder Roehre (wird ueber den Boden gelegt, wenn sie aus ist)
  const flicker = LIGHTS.filter(l => l.flicker).map(l => sprite({ x: l.x - 3, y: l.y - 3, w: 6, d: 6, h: 0 }, ctx => {
    fillConvex(ctx, [P(l.x - 3, l.y - 3), P(l.x + 3, l.y - 3), P(l.x + 3, l.y + 3), P(l.x - 3, l.y + 3)], (sx, sy) => {
      const w = toWorld(sx + 0.5, sy + 0.5);
      if (isSolid(Math.floor(w.x), Math.floor(w.y))) return null;
      const a = Math.round(pool(l, w.x, w.y) * 0.3 * 12) / 12;
      return a > 0 ? `rgba(12,10,0,${a.toFixed(3)})` : null;
    });
  }));

  const hit = (o, x, y, r) => x + r > o.x && x - r < o.x + o.w && y + r > o.y && y - r < o.y + o.d;
  const dark = portalDark(objects);

  const map = MAP, w = W, h = H, zones = ZONES;   // MAP/W/H/ZONES sind global und wechseln beim naechsten createOffice
  // Helligkeit je Kachel fuer Karten mit Lampen (main.js: Gegenstaende abdunkeln, Taschenlampe hellt auf); jetzt berechnen, LIGHTS/ZONES wechseln spaeter
  const litGrid = ZONES.some(z => z.lamps) ? Float32Array.from({ length: W * H }, (_, i) => (zoneAt(i % W, Math.floor(i / W)).lamps ? Math.min(1, lightSum(i % W + 0.5, Math.floor(i / W) + 0.5)) : 1)) : null;
  const extra = [];   // bewegliche Hindernisse: aufgestellte Klappmoebel (main.js syncRoom)
  return {
    extra,
    background,
    paintBg,
    bgChunk: CH,
    objects,
    spots,
    W, H,
    at: (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? '#' : map[y][x]),
    spawn: def.spawn,
    lamps: LIGHTS,            // Deckenlampen (Forschungsauftrag Leuchte: eine davon ausbauen)
    zone: (x, y) => zones.find(z => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1),
    isBlocked: (x, y, r) => x < r || y < r || x > w - r || y > h - r || map[Math.floor(y)][Math.floor(x)] === VOID || solids.some(o => o.solid !== false && hit(o, x, y, r)) || extra.some(o => hit(o, x, y, r)),
    // Sicht der Wesen (path.js seeable): nur Leerraum, Waende, Tueren und hohe Moebel verdecken, ueber Stuehle, Tische usw. sieht man hinweg (Nutzer)
    tallSolids: () => solids.filter(o => o.solid !== false && (o.h ?? 0) >= SIGHT_H),
    // Vordere Aussenwaende (oder alle, wenn low) niedrig; Tueren schwenken fuer jede Person in der Naehe
    update(people, dt, low = false) {
      for (const d of doors) d.step(people, dt);
      for (const o of objects) {
        if (!o.wall) continue;
        const s = o.rim || (low && !o.keep) ? o.cut : o.full;
        if (o.spr !== s) Object.assign(o, { spr: s, ox: s.ox, oy: s.oy, cw: s.cw, ch: s.ch });
      }
    },
    darken: dark?.darken,     // (ctx, o) Objekt bzw. ohne o den Boden der Portalhalle abdunkeln
    light: dark?.light,       // (x, y) Helligkeit fuer Figuren, 1 = normal
    tint: ZONES.some(z => z.red || z.redview) ? (lv => (x, y) => inLevel(lv, () => tintAt(x, y)))(level()) : null,   // (x, y) Farbe farbiger Lampen fuer Figuren (Rotes Draussen)
    lit: (x, y) => (litGrid ? litGrid[Math.max(0, Math.min(h - 1, Math.floor(y))) * w + Math.max(0, Math.min(w - 1, Math.floor(x)))] : 1),   // (x, y) Lampenlicht 0..1, 1 = Karte ohne Lampen
    animate(ctx, t) {
      flicker.forEach((s, i) => {
        const burst = hash(Math.floor(t * 0.7), i * 13) < 0.45;
        if (burst && hash(Math.floor(t * 14), i * 7 + 1) < 0.35) ctx.drawImage(s.canvas, s.ox, s.oy);
      });
    },
  };
}

// Vorschaubild eines Raums mit dem echten Renderer (Baukarten); die globalen Level-Werte bleiben unberuehrt
export function snapshot(def, tight = false) {   // tight: nur die Moebel zeigen (Guide), Rand 6 px
  return inLevel(level(), () => {
    const r = createOffice(def);
    r.update([], 0);   // vordere Waende niedrig wie im Spiel
    const pad = tight ? 6 : 0, objs = tight ? r.objects.filter(o => !o.wall && FURNITURE[r.at(Math.floor(o.x), Math.floor(o.y))]) : r.objects;
    const x0 = Math.min(...objs.map(o => o.ox)) - pad, y0 = Math.min(...objs.map(o => o.oy)) - pad;
    const x1 = Math.max(...objs.map(o => o.ox + o.canvas.width)) + pad, y1 = Math.max(...objs.map(o => o.oy + o.canvas.height)) + pad;
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = x1 - x0; c.height = y1 - y0;
    r.paintBg({ x: x0, y: y0, w: c.width, h: c.height });
    g.drawImage(r.background, -x0, -y0);
    for (const o of r.objects) g.drawImage(o.canvas, o.ox - x0, o.oy - y0);
    return c.toDataURL();
  });
}
