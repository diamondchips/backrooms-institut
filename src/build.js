// Bauen: vorgefertigte Raeume auf einem Raster von Bauplaetzen. Ein Platz = M x M Kacheln, Nachbarn teilen sich die Wand.
// compose() setzt aus der Liste der Raeume das Zeichenraster einer Etage zusammen; office.js zeichnet es.
export const M = 7, GW = 5, GH = 4;   // Kacheln pro Platz, Plaetze pro Etage (36 x 29 Kacheln)

// map: Innenraum ((w*M-1) x (h*M-1)). Die Mitte jeder Seite (Index 2 bzw. 9) bleibt frei: dort kommen Tueren hin.
// open: Flurartig (verbindet, Tueren fuehren hinein). zone: Boden/Wand des Raums.
const EMPTY = Array(6).fill('......');
export const ROOMS = {
  treppe:   { name: 'Treppenhaus', open: true, fixed: true, desc: 'Hier kommen neue Leute an; Weg zur zweiten Etage.', map: ['f....f', ...EMPTY.slice(1)], zone: { floor: 'tile', wall: 'wainscot' } },
  flur:     { name: 'Flur', cost: 40, open: true, icon: 'walk', desc: 'Verbindet Räume. Jeder Raum braucht einen Flur daneben.',
              map: EMPTY, zone: { floor: 'tile', wall: 'wainscot' } },
  buero:    { name: 'Büro', cost: 250, icon: 'verwaltung', desc: 'Schreibtische: Verwaltung verdient hier Geld.',
              map: ['dk.d..', 'c..c..', '......', 'd....f', 'c.....', 'f....u'], zone: { floor: 'carpet', wall: 'block', color: '#cfc7aa' } },
  labor:    { name: 'Labor', cost: 350, icon: 'forscher', desc: 'Laborbänke: Forscher forschen hier (Institut-XP) und nehmen Messreihen für Forschungsprojekte auf.',
              map: ['b..m..', '......', '......', 'b....k', '......', 'kb...f'], zone: { floor: 'lino', wall: 'block', color: '#d8cfb2' } },
  technik:  { name: 'Technikraum', cost: 300, icon: 'techniker', desc: 'Schaltschränke: Techniker halten die Etage in Schuss.',
              map: ['e..q..', '......', '......', 'e.....', '......', 'e....f'], zone: { floor: 'concrete', wall: 'block', color: '#b5b3ab' } },
  umkleide: { name: 'Ausrüstung', cost: 250, icon: 'erkunder', desc: 'Schutzanzüge: je 2 Anzugständer eine Expedition pro Tag. Mehr Ausrüstungsräume = mehr Expeditionen.',
              map: ['ss.ll.', '......', '......', 'n...n.', '......', 'h....h'], zone: { floor: 'tile', wall: 'block', color: '#c3c8b8' } },
  pause:    { name: 'Pausenraum', cost: 200, icon: 'hunger', desc: 'Essen, Trinken, Fernsehen. Hier erholt: „Erholt“ (+15 % Arbeit).',
              map: ['a..w..', '......', '......', '.rr.v.', '.cc.c.', 'f....u'], zone: { floor: 'diag', wall: 'panel', color: '#e2e1da' } },
  ruhe:     { name: 'Ruheraum', cost: 200, icon: 'energie', desc: 'Feldbetten: Energie füllt sich schneller, danach „Erholt“.',
              map: ['yy....', '......', '......', 'yy....', '......', 'fu...f'], zone: { floor: 'carpet', wall: 'panel', color: '#dedcd2' } },
  lager:    { name: 'Lager', cost: 220, icon: 'lager', desc: 'Regale: Hier kommt gekaufte Ausrüstung an (Planken, Kanister, Geräte).',
              map: ['hh....', '......', '......', 'h.....', '......', 'f.....'], zone: { floor: 'concrete', wall: 'block', color: '#b5b3ab' } },
  muell:    { name: 'Müllraum', cost: 150, icon: 'hausmeister', desc: 'Mülltonnen: der Hausmeister sortiert hier Müll und zieht Tote hierher. Ohne Müllraum bleiben Leichen liegen.',
              map: ['gu.jjx', '......', '......', 'j....g', '.....j', 'u....x'], zone: { floor: 'concrete', wall: 'block', color: '#a8aa9c' } },
  // Halle: Portal (O, 9 x 3) an der Rueckwand (back = dort nie eine Tuer), P = Schwelle davor. Institutsstil:
  // markierter Weg mit Absperrungen (i), Stuetzen (I), Schaltschraenke, Ueberwachungskonsolen, Platz fuer die Portalaufsicht
  portal:   { name: 'Portalraum', w: 2, h: 2, fixed: true, back: true, icon: 'portal', desc: 'Der Eingang in die Backrooms. Portal anklicken zum Öffnen und Schließen.',
              map: ['I.O.........I', 'e...........e', '.............', '......P......', '.............', '.m..i...i..m.', '.............',
                    'I...i...i...I', '.............', '....i...i....', '.k.......dd..', '.f.......cc.u', 'I...........I'],
              zone: { floor: 'hangar', wall: 'lab', color: '#c9cdc4' } },
};

// Grundriss der Flure je Spiel zufaellig; erste Zelle = Treppenhaus (immer links, Tuer an der Rueckwand)
const SHAPES = {
  gang:    [[0, 2], [1, 2], [2, 2], [3, 2]],
  l:       [[0, 3], [1, 3], [2, 3], [2, 2], [2, 1]],
  t:       [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [2, 2], [2, 3]],
  viereck: [[0, 1], [1, 1], [2, 1], [1, 2], [2, 2]],
  z:       [[0, 1], [1, 1], [2, 1], [2, 2], [3, 2], [4, 2]],
};
const START_ROOMS = ['labor', 'buero', 'umkleide', 'technik', 'pause'];
const pick = a => a[Math.floor(Math.random() * a.length)];
// Flure nach Form (zufaellig gespiegelt), dann Portalraum und Startraeume auf zufaellige gueltige Plaetze
export function randomStart(shape = pick(Object.keys(SHAPES))) {
  for (let tries = 0; tries < 50; tries++) {
    const flip = Math.random() < 0.5;
    const mods = SHAPES[shape].map(([gx, gy], i) => ({ type: i ? 'flur' : 'treppe', gx, gy: flip ? GH - 1 - gy : gy }));
    for (const type of ['portal', ...START_ROOMS]) {
      const free = [];
      for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) if (!plotError(mods, type, gx, gy, Infinity)) free.push({ type, gx, gy });
      if (!free.length) break;
      mods.push(pick(free));
    }
    if (mods.length === SHAPES[shape].length + 1 + START_ROOMS.length) return mods;
  }
  return randomStart('gang');
}
// Neue Etage: nur ein Treppenhaus, an derselben Stelle wie unten
export const newFloor = mods => [{ ...mods.find(m => m.type === 'treppe'), type: 'treppe' }];

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const size = m => ({ w: ROOMS[m.type].w ?? 1, h: ROOMS[m.type].h ?? 1 });
const cells = m => { const { w, h } = size(m), c = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) c.push([m.gx + x, m.gy + y]); return c; };
export const ownerAt = (mods, gx, gy) => mods.find(m => cells(m).some(([x, y]) => x === gx && y === gy));
const isOpen = m => !!m && ROOMS[m.type].open;
const sealed = (m, dy) => !!m && ROOMS[m.type].back && dy < 0;   // Rueckwand ohne Tuer (Portal steht davor)

// Gleiche Raeume nebeneinander werden ein grosser Raum (nicht Flure, Treppenhaus, Portalraum)
const merges = (a, b) => a.type === b.type && !isOpen(a) && !ROOMS[a.type].fixed;
// alle Plaetze, die mit m zusammen einen Raum bilden
export function groupOf(mods, m) {
  const seen = new Set([m]);
  for (const o of seen) for (const [x, y] of cells(o)) for (const [dx, dy] of DIRS) {
    const n = ownerAt(mods, x + dx, y + dy);
    if (n && merges(o, n)) seen.add(n);
  }
  return [...seen];
}
// Bonus auf Arbeit/Erholung im Raum: +25 % je Ausbaustufe (grosse Raeume geben nur mehr Platz, keinen Bonus)
export const roomMul = z => (z ? 1 + 0.25 * ((z.level ?? 1) - 1) : 1);
export const MAX_ROOM_LEVEL = 3;
// Aufwerten gilt fuer den ganzen (zusammengelegten) Raum: Kosten = Baupreis x Stufe x Plaetze
export const roomLevel = (mods, m) => Math.max(...groupOf(mods, m).map(o => o.level ?? 1));
export const upgradeCost = (mods, m) => ROOMS[m.type].cost * roomLevel(mods, m) * groupOf(mods, m).length;
export function upgradeError(mods, m, money) {
  if (!m) return 'Hier steht nichts';
  if (isOpen(m) || ROOMS[m.type].fixed) return `${ROOMS[m.type].name} lässt sich nicht aufwerten`;
  if (roomLevel(mods, m) >= MAX_ROOM_LEVEL) return 'Schon voll ausgebaut';
  if (money < upgradeCost(mods, m)) return `Zu wenig Geld (${upgradeCost(mods, m)} $)`;
  return '';
}
export function upgradeRoom(mods, m) {
  const level = roomLevel(mods, m) + 1;
  for (const o of groupOf(mods, m)) o.level = level;
  return level;
}

// Raumliste -> Level-Definition { map, zones, outside, spawn } (Leerraum = ' ')
export function compose(mods) {
  const W = GW * M + 1, H = GH * M + 1;
  const g = Array.from({ length: H }, () => Array(W).fill(' '));
  const zones = [], zoneOf = new Map(), labels = [];
  for (const m of mods) {
    const r = ROOMS[m.type], { w, h } = size(m), x0 = m.gx * M, y0 = m.gy * M;
    for (let y = 0; y <= h * M; y++) for (let x = 0; x <= w * M; x++) {
      const border = x === 0 || y === 0 || x === w * M || y === h * M;
      g[y0 + y][x0 + x] = border ? '#' : r.map[y - 1][x - 1];
    }
    const z = { x0: x0 + 1, y0: y0 + 1, x1: x0 + w * M - 1, y1: y0 + h * M - 1, type: m.type, level: m.level ?? 1, group: groupOf(mods, m).length, ...r.zone };
    zones.push(z); zoneOf.set(m, z);
    if (z.level > 1) labels.push({ x: x0 + w * M / 2, y: y0 + h * M - 0.4, text: `Stufe ${z.level}` });
    if (m.type === 'treppe') g[y0 + 3][x0] = g[y0 + 4][x0] = 'E';   // Treppenhaustuer in der linken Wand
  }
  // Verbindungen: Flur an Flur = Wand weg, Raum an Flur = Tuer in der Mitte, gleiche Raeume = zusammengelegt (Wand weg), sonst bleibt die Wand
  for (const a of mods) for (const [cx, cy] of cells(a)) for (const [dx, dy] of DIRS) {
    const b = ownerAt(mods, cx + dx, cy + dy);
    if (!b || b === a || sealed(a, dy) || sealed(b, -dy)) continue;
    const seg = Array.from({ length: M - 1 }, (_, i) => (dx ? [(dx > 0 ? cx + 1 : cx) * M, cy * M + 1 + i] : [cx * M + 1 + i, (dy > 0 ? cy + 1 : cy) * M]));
    if (merges(a, b)) {
      seg.forEach(([x, y]) => { g[y][x] = '.'; });
      const z = zoneOf.get(a);                                   // die Wandlinie gehoert jetzt zum Raum
      if (dx > 0) z.x1++; if (dx < 0) z.x0--; if (dy > 0) z.y1++; if (dy < 0) z.y0--;
    } else if (isOpen(a) && isOpen(b)) seg.forEach(([x, y]) => { g[y][x] = '.'; });
    else if (isOpen(a) !== isOpen(b)) { const [x, y] = seg[2]; g[y][x] = 'D'; }
  }
  const hall = mods.find(m => m.type === 'portal') ?? mods[0], s = size(hall);   // Kamera startet vor dem Portal
  return { map: g.map(r => r.join('')), zones, labels, outside: ' ', spawn: { x: hall.gx * M + s.w * M / 2, y: hall.gy * M + s.h * M / 2 } };
}

// Warum kann der Raum hier nicht hin? Leerer String = erlaubt
export function plotError(mods, type, gx, gy, money) {
  const r = ROOMS[type], m = { type, gx, gy }, { w, h } = size(m);
  if (gx < 0 || gy < 0 || gx + w > GW || gy + h > GH) return 'Außerhalb der Etage';
  if (cells(m).some(([x, y]) => ownerAt(mods, x, y))) return 'Platz ist belegt';
  if (r.unique && mods.some(o => o.type === type)) return 'Gibt es schon';
  if (!cells(m).some(([x, y]) => DIRS.some(([dx, dy]) => isOpen(ownerAt(mods, x + dx, y + dy)) && !sealed(m, dy)))) return 'Braucht einen Flur daneben';
  if (money < r.cost) return 'Zu wenig Geld';
  return '';
}

// Abreissen nur, wenn danach noch alles vom Treppenhaus aus erreichbar ist
export function removeError(mods, m) {
  if (!m) return 'Hier steht nichts';
  if (ROOMS[m.type].fixed) return `${ROOMS[m.type].name} bleibt`;
  const rest = mods.filter(o => o !== m), seen = new Set([rest.find(o => o.type === 'treppe')]);
  for (const o of seen) for (const [x, y] of cells(o)) for (const [dx, dy] of DIRS) {
    const n = ownerAt(rest, x + dx, y + dy);
    if (isOpen(n)) seen.add(n);
  }
  const reached = o => seen.has(o) || (!isOpen(o) && cells(o).some(([x, y]) => DIRS.some(([dx, dy]) => seen.has(ownerAt(rest, x + dx, y + dy)) && !sealed(o, dy))));
  return rest.every(reached) ? '' : 'Dann wäre ein Raum abgeschnitten';
}

// Selbsttest: jeder Grundriss hat Treppe, Portal, Tueren und alles ist verbunden
for (const s of Object.keys(SHAPES)) {
  const mods = randomStart(s), d = compose(mods), all = d.map.join('');
  console.assert(['D', 'E', 'O', 'P'].every(c => all.includes(c)) && d.map.every(r => r.length === GW * M + 1), 'compose', s);
  console.assert(mods.filter(m => !ROOMS[m.type].fixed && !isOpen(m)).every(m => !removeError(mods, m)) && removeError(mods, mods[0]), 'removeError', s);
}

// Moebelnamen (fuer Meldungen, wenn nachts etwas verrueckt wird)
export const FURN = { d: 'Schreibtisch', c: 'Stuhl', b: 'Laborbank', m: 'Konsole', e: 'Schaltschrank', q: 'Bandlaufwerk', s: 'Anzugständer',
  n: 'Bank', a: 'Snackautomat', w: 'Wasserspender', f: 'Pflanze', k: 'Aktenschrank', h: 'Lagerregal', z: 'Eindämmungsbox', y: 'Feldbett',
  r: 'Tisch', v: 'Fernseher', l: 'Spinde', x: 'Kartons', u: 'Mülleimer', g: 'Müllcontainer', j: 'Müllsäcke' };

export function place(def, x, y, ch) {
  const r = def.map[y];
  def.map[y] = r.slice(0, x) + ch + r.slice(x + 1);
}
