// Klappmoebel: Klappstuehle und Klapptische. Lehnen anfangs zusammengeklappt an der Lagerwand, man traegt sie seitlich hochkant
// (e.prop = Art), legt sie aufs Golfcart (cart.load) und stellt sie irgendwo auf – auch in den Backrooms, dort bleiben sie stehen.
// company.props = [{ kind, at, x, y, angle, up }]: at = 'f0' (Etage) oder 'br:Teil'; up = aufgestellt, sonst zusammengeklappt hochkant.
// Hoehen wie die Bueromoebel (office.js): Sitz ~8, Tischplatte ~14.
import { box } from './rover.js';
import { toScreen } from './iso.js';

export const PROPS = { stuhl: 'Klappstuhl', tisch: 'Klapptisch', pc: 'PC', kamera: 'Tripod-Kamera', planke: 'Planken', wand: 'Bretterwand',
  generator: 'Generator', strahler: 'Baustrahler', lader: 'Ladestation', kabel: 'Kabelrolle', kiste: 'Vorratskiste', kanister: 'Benzinkanister', leiter: 'Leiter', paket: 'Paket', plan: 'Bauplan', leuchte: 'Deckenleuchte', radio: 'Radio', boden: 'Bodenplatte', funkturm: 'Funkturm' };
export const WALL_NEED = 2;   // Plankenbuendel je Bretterwand (Bauplan)
export const TABLE_Z = 15;   // Oberkante der Tischplatte: dort steht ein aufgestellter PC
const BEIGE = { top: '#cfc6ae', light: '#b9b09a', dark: '#9f9783' };   // wie der Buero-PC (office.js beige)
const DARK = { top: '#1f2824', light: '#1f2824', dark: '#1f2824' }, BLUE = { top: '#2a52b8', light: '#2a52b8', dark: '#2a52b8' }, TEXT = { top: '#e8eef8', light: '#e8eef8', dark: '#e8eef8' };
const FRAME = { top: '#7a7d82', light: '#64676c', dark: '#4a4c50' };   // graues Stahlrohr
const SEAT = { top: '#a9acb0', light: '#96999e', dark: '#7c7f84' };    // graue Sitz- und Lehnenplatte
const TOP = { top: '#eeece4', light: '#d9d6cc', dark: '#b9b5aa' };     // weisse Kunststoffplatte
const LEG = { top: '#d2d2cc', light: '#b8b8b2', dark: '#8e8e88' };     // silbernes Stativ
const CAM = { top: '#2c2c2e', light: '#222224', dark: '#141416' };     // schwarzer Camcorder
const WOOD = { top: '#b08a58', light: '#9a7648', dark: '#7d5d36' }, POST = { top: '#7d5d36', light: '#6a4e2c', dark: '#563f23' };
const PLAN = { top: '#7fb4ff', light: '#5a94f0', dark: '#3f78d8' };   // Bauplan: blau, halb durchsichtig
const flat = c => ({ top: c, light: c, dark: c });
const ORANGE = { top: '#e0782c', light: '#c8641e', dark: '#a44e14' };   // Generator-Gehaeuse, Kabel
const GREEN = flat('#5cff7a'), RED = flat('#ff4a3a'), LAMP_ON = flat('#fff2b0'), GLASS = flat('#8a8a80');
const WOOD2 = { top: '#c49a64', light: '#ae8656', dark: '#8e6b41' }, WOOD3 = { top: '#9c7848', light: '#866438', dark: '#6c4f2b' };   // hellere/dunklere Bretter
const NAIL = flat('#d8d8d0'), RUST = { top: '#b8582c', light: '#a04a22', dark: '#82391a' };   // Naegel, Motorblock
const YEL = { top: '#f0c43a', light: '#d8a828', dark: '#b0861c' };   // gelbes Strahlergehaeuse
const COPPER = flat('#d08a4a'), SCREEN = flat('#163222');
const ORANGE_D = flat('#8c3e10');   // Wicklungen auf der Kabeltrommel
const OLIVE = { top: '#6f7a4a', light: '#5d673d', dark: '#4a5230' }, OLIVE_D = { top: '#5a643a', light: '#4c5531', dark: '#3c4327' };   // Militaerkiste
const CAN = { top: '#d23a2a', light: '#b82e20', dark: '#922418' };   // roter Benzinkanister
const RADIO = { top: '#45463f', light: '#383932', dark: '#2a2b26' }, GRILL = flat('#6a6b62');   // Funkradio
const RUSTY = { top: '#d68a2a', light: '#b8701e', dark: '#8a5214' };   // orangefarbenes Stativrohr mit Rost (Baustrahler)
const MAST = { top: '#c9ccd0', light: '#a9acb0', dark: '#86898e' };   // verzinkter Gittermast (Funkturm)
const REC = { top: '#ff6a50', light: '#ff3b2a', dark: '#d02818' };     // rotes Aufnahmelicht vorn an der Linse

// liegend (Golfcart-Ladung): Laenge x Breite in Kacheln
export const FOLD = { stuhl: { len: 0.7, wid: 0.42, col: SEAT }, tisch: { len: 1.1, wid: 0.6, col: TOP }, pc: { len: 0.45, wid: 0.5, col: BEIGE }, kamera: { len: 0.6, wid: 0.16, col: LEG }, planke: { len: 1, wid: 0.3, col: WOOD },
  generator: { len: 0.7, wid: 0.5, col: ORANGE }, strahler: { len: 0.9, wid: 0.2, col: RUSTY }, funkturm: { len: 0.7, wid: 0.16, col: MAST }, lader: { len: 0.45, wid: 0.35, col: BEIGE }, kabel: { len: 0.42, wid: 0.34, col: ORANGE }, kiste: { len: 0.6, wid: 0.4, col: OLIVE }, kanister: { len: 0.34, wid: 0.16, col: CAN }, leiter: { len: 1.2, wid: 0.36, col: LEG }, leuchte: { len: 0.9, wid: 0.45, col: flat('#e4e1d6') }, radio: { len: 0.36, wid: 0.2, col: { top: '#45463f', light: '#383932', dark: '#2a2b26' } }, boden: { len: 0.95, wid: 0.95, col: { top: '#aeaca2', light: '#9a988e', dark: '#7e7c74' } }, paket: { len: 0.56, wid: 0.46, col: { top: '#c89a5e', light: '#b4864c', dark: '#96703c' } } };

// Stromgeraete (Phase 6), on = hat Strom: Kontrolllampe gruen statt rot, Strahler leuchtet
export const DEVICE = {
  // offener Rohrrahmen, darin Motorblock und Zylinder, oben der orange Tank mit Deckel, vorn das Schaltfeld mit Steckdosen, hinten der Auspuff
  generator: on => [
    ...[-1, 1].flatMap(s => [[0, s * 0.22, 0.7, 0.05, 0, 1.5, FRAME], [0, s * 0.22, 0.7, 0.05, 13, 1.5, FRAME], [-0.32, s * 0.22, 0.05, 0.05, 0, 14, FRAME], [0.32, s * 0.22, 0.05, 0.05, 0, 14, FRAME]]),
    [-0.06, 0, 0.36, 0.3, 1.5, 6.5, RUST], [0.13, -0.06, 0.14, 0.16, 1.5, 5.5, FRAME], [-0.27, 0.1, 0.08, 0.12, 3.5, 3.5, CAM],
    [-0.03, 0, 0.46, 0.36, 8, 4.5, ORANGE], [-0.12, 0.1, 0.07, 0.07, 12.5, 1.2, CAM],
    [0.27, 0, 0.03, 0.3, 2, 6, CAM], [0.287, -0.07, 0.005, 0.06, 3.5, 2, BEIGE], [0.287, 0.07, 0.005, 0.06, 3.5, 2, BEIGE], [0.287, 0, 0.005, 0.04, 6.3, 1.2, on ? GREEN : RED]],
  // Baustrahler wie auf der Baustelle, etwa mannshoch: orangefarbenes Dreibein, Rohr mit Klemmen und Schaltkasten, oben Querstange mit zwei Flutlicht-Koepfen in +angle
  strahler: on => [
    ...[Math.PI, Math.PI / 3, -Math.PI / 3].flatMap(a => Array.from({ length: 5 }, (_, i) => { const r = 0.3 - i * 0.06; return [Math.cos(a) * r, Math.sin(a) * r, 0.03, 0.03, i * 2.2, 2.4, RUSTY]; })),
    [0, 0, 0.04, 0.04, 0, 30, RUSTY], [0, 0, 0.055, 0.055, 11, 1.5, CAM], [0, 0, 0.055, 0.055, 21, 1.5, CAM], [0.04, 0.03, 0.03, 0.07, 13, 4, flat('#c8c49a')],
    [0, 0, 0.04, 0.5, 30, 1.2, RUSTY],
    ...[-0.2, 0.2].flatMap(s => [[0, s, 0.05, 0.05, 31, 1.5, CAM], [0, s, 0.1, 0.2, 32.5, 6, CAM], [0.052, s, 0.004, 0.17, 33, 5, on ? LAMP_ON : GLASS]])],
  // Ladeplatte mit Kupferkontakten (der Rover faehrt drauf), hinten die Saeule mit Akku-Anzeige, die mit Strom durchlaeuft
  lader: on => {
    const bars = on ? 1 + Math.floor(performance.now() / 450) % 3 : 0;
    return [[0, 0, 0.5, 0.5, 0, 1, FRAME], ...[-0.1, 0.1].map(s => [0.08, s, 0.06, 0.03, 1, 0.8, COPPER]),
      [-0.18, 0, 0.12, 0.4, 1, 12, SEAT], [-0.115, 0, 0.005, 0.26, 5.5, 5.5, on ? SCREEN : CAM],
      ...Array.from({ length: bars }, (_, i) => [-0.11, -0.08 + i * 0.08, 0.005, 0.06, 6.5, 3.5, GREEN]),
      [-0.18, 0, 0.05, 0.05, 13, 1.2, on ? GREEN : RED]];
  },
  pc: on => pcParts(on),
  // Funkradio (steht auf dem Klapptisch): dunkles Gehaeuse, Lautsprechergitter und Skala vorn, Teleskopantenne, Tragegriff, Kontrolllampe
  radio: on => [[0, 0, 0.2, 0.36, 0, 8, RADIO], [0.101, -0.07, 0.004, 0.16, 1.5, 5, GRILL], [0.101, 0.1, 0.004, 0.09, 4.5, 2, on ? LAMP_ON : GLASS],
    [0.102, 0.1, 0.004, 0.02, 1.5, 2, YEL], [0.102, -0.07, 0.004, 0.02, 7.6, 0.4, on ? GREEN : RED], [-0.05, 0.13, 0.015, 0.015, 8, 16, LEG],
    ...[-1, 1].map(s => [0, s * 0.12, 0.03, 0.03, 8, 2.5, FRAME]), [0, 0, 0.03, 0.27, 10.5, 0.8, FRAME]],
};

// Roehrenmonitor mit Tastatur, Bildschirm in +angle; an = blau mit weissen Zeilen, die nach oben laufen (wie office.js d)
function pcParts(on) {
  const out = [[-0.05, 0, 0.36, 0.5, 0, 9, BEIGE], [0.24, 0, 0.12, 0.36, 0, 1, BEIGE], [0.135, 0, 0.01, 0.36, 2, 5, on ? BLUE : DARK]];
  if (!on) return out;
  const scroll = Math.floor(performance.now() / 650);
  for (let i = 0; i < 3; i++) {
    const w = 0.08 + 0.22 * (((i + scroll) * 7919 % 13) / 13);   // Zeilen unterschiedlicher Laenge
    out.push([0.141, -0.15 + w / 2, 0.005, w, 5.8 - i * 1.6, 0.6, TEXT]);
  }
  return out;
}

// Teile [laengs, quer, Laenge, Breite, z, Hoehe, Farbe] relativ zu Mitte/Blickrichtung; von hinten nach vorn gemalt
const SHAPES = {
  stuhl: [   // Blick in +angle, Lehne hinten
    ...[-1, 1].flatMap(s => [[0.15, s * 0.17, 0.035, 0.035, 0, 7.4, FRAME], [-0.16, s * 0.17, 0.035, 0.035, 0, 17.5, FRAME], [0, s * 0.17, 0.3, 0.03, 1.5, 0.8, FRAME]]),
    [0, 0, 0.36, 0.38, 7.4, 1.2, SEAT], [-0.165, 0, 0.05, 0.38, 12.5, 4.5, SEAT],
  ],
  tisch: [
    ...[-1, 1].flatMap(a => [[a * 0.88, -0.24, 0.04, 0.04, 0, 13.5, FRAME], [a * 0.88, 0.24, 0.04, 0.04, 0, 13.5, FRAME], [a * 0.88, 0, 0.03, 0.48, 3, 0.8, FRAME]]),   // 2 Kacheln lang: traegt PC und Radio
    [0, 0, 1.7, 0.03, 11.5, 0.8, FRAME], [0, 0, 1.9, 0.6, 13.5, 1.5, TOP],
  ],
  kamera: [   // Stativ: drei schraege Beine (in Stufen), Mittelsaeule mit Akku, oben der Camcorder mit Objektiv in +angle, Sucher hinten
    ...[Math.PI, Math.PI / 3, -Math.PI / 3].flatMap(a => Array.from({ length: 5 }, (_, i) => { const r = 0.26 - i * 0.045; return [Math.cos(a) * r, Math.sin(a) * r, 0.03, 0.03, i * 2.6, 2.7, LEG]; })),
    [0, 0, 0.13, 0.13, 12.5, 1.5, CAM], [0, 0, 0.035, 0.035, 5, 15, LEG], [-0.03, 0.04, 0.05, 0.06, 6, 4, CAM],
    [0, 0, 0.08, 0.08, 19, 1.5, CAM], [0.02, 0, 0.22, 0.1, 20.5, 5.5, CAM], [0.15, 0, 0.07, 0.07, 22, 2.5, CAM], [0.195, 0, 0.02, 0.035, 22.7, 1.2, REC], [-0.11, 0, 0.05, 0.05, 25, 1.5, CAM],
  ],
};
// Bretterwand quer zur Blickrichtung: zwei Pfosten, hinten eine schraege Strebe, vorn 6 Bretter von unten nach oben (n = schon eingebaute),
// leicht versetzt und in drei Holztoenen, an den Pfosten genagelt. plan = blaue Geisterfarbe fuer alles
export const WALL_TALL = 56;   // so hoch wie die Waende (office.js WALL_H)
const BOARD_Z = Array.from({ length: 11 }, (_, i) => 2 + i * 5);
const wall = (n, plan) => [
  ...[-1, 1].map(s => [0, s * 0.45, 0.1, 0.1, 0, WALL_TALL, plan ?? POST]),
  ...Array.from({ length: 15 }, (_, i) => [-0.07, -0.4 + i * 0.057, 0.03, 0.1, 3 + i * 3.5, 3.5, plan ?? WOOD3]),
  ...BOARD_Z.slice(0, n).flatMap((z, i) => [[0.075, [0, 0.025, -0.02][i % 3], 0.05, 1, z, 4.2, plan ?? [WOOD, WOOD2, WOOD3][(i * 2) % 3]],
    ...plan ? [] : [-1, 1].map(s => [0.101, s * 0.44, 0.005, 0.03, z + 1.6, 1, NAIL])])];
// olivgruene Metallkiste: Korpus, Deckel mit Rand, Griffe an den Seiten, zwei Schnallen vorn, gelber Schablonenstreifen
SHAPES.kiste = [[0, 0, 0.56, 0.38, 0, 7, OLIVE], [0, 0, 0.6, 0.42, 7, 2, OLIVE_D], ...[-1, 1].map(s => [0, s * 0.205, 0.14, 0.02, 4.5, 1.2, CAM]),
  ...[-0.14, 0.14].map(a => [0.285, a, 0.006, 0.05, 5, 2.5, LEG]), [0.283, 0, 0.004, 0.12, 2, 1.2, YEL]];
// Versandpaket (Bestellung, main.js openBox): brauner Karton, helles Klebeband laengs ueber den Deckel und die Stirnseite, weisser Lieferschein
const BOARD = { top: '#c89a5e', light: '#b4864c', dark: '#96703c' }, TAPE = flat('#e6d8a8'), SLIP = flat('#f4f2ea');
SHAPES.paket = [[0, 0, 0.56, 0.46, 0, 9, BOARD], [0, 0, 0.57, 0.1, 9, 0.3, TAPE], [0.282, 0, 0.006, 0.1, 5, 4, TAPE], [0.282, 0.14, 0.006, 0.12, 3, 3, SLIP]];
// Stehleiter aus Alu: vorn zwei Holme mit Stufen, hinten zwei Stuetzen, je in Stufen zur Spitze hin schraeg; oben die Plattform
const RAIL = h => Array.from({ length: 6 }, (_, i) => i * h / 6);
SHAPES.leiter = [
  ...[-1, 1].flatMap(s => RAIL(22).flatMap(z => [[0.26 - z * 0.008, s * 0.16, 0.04, 0.035, z, 22 / 6, LEG], [-0.24 + z * 0.007, s * 0.15, 0.035, 0.03, z, 22 / 6, LEG]])),
  ...[5, 10, 15].map(z => [0.25 - z * 0.008, 0, 0.09, 0.3, z, 1.2, LEG]), [0.04, 0, 0.26, 0.36, 22, 1.6, YEL]];
// Bodenplatte (grauer Estrich mit dunkler Fuge): eingesetzt (up) liegt sie buendig im Boden (main.js drawFloorPlates), lose liegt sie flach obendrauf
const SLAB = { top: '#aeaca2', light: '#9a988e', dark: '#7e7c74' }, SEAM = flat('#5e5c55'), SPECK = flat('#c4c2b8');
SHAPES.boden = [[0, 0, 1, 1, 0, 0.3, SEAM], [0, 0, 0.92, 0.92, 0.3, 0.2, SLAB], ...[[-0.2, 0.15], [0.25, -0.1], [0.05, 0.3]].map(([a, s]) => [a, s, 0.06, 0.06, 0.5, 0.05, SPECK])];
const FOLDED = {   // zusammengeklappt hochkant: duenn in Blickrichtung
  kiste: SHAPES.kiste, paket: SHAPES.paket, boden: [[0, 0, 0.92, 0.92, 0, 1.5, SLAB], [0, 0, 0.84, 0.84, 1.5, 0.1, SPECK]],
  leiter: [...[-1, 1].map(s => [0, s * 0.16, 0.07, 0.035, 0, 26, LEG]), ...[5, 10, 15, 20].map(z => [0.02, 0, 0.04, 0.3, z, 1.2, LEG]), [0, 0, 0.1, 0.36, 26, 1.5, YEL]],
  // Kanister hochkant: roter Koerper mit X-Praegung, drei Griffe oben, schraeger Ausguss vorn
  kanister: [[0, 0, 0.3, 0.14, 0, 11, CAN], ...[[0.1, 2], [-0.1, 2]].map(([a]) => [a, 0.071, 0.06, 0.004, 3, 6, flat('#a82a1c')]), [-0.06, 0, 0.16, 0.05, 11, 2.2, CAN], [0.11, 0, 0.05, 0.06, 11, 3, flat('#3a3a3a')]],
  stuhl: [...[-1, 1].map(s => [0, s * 0.18, 0.04, 0.035, 0, 20, FRAME]), [0, 0, 0.03, 0.38, 1, 0.8, FRAME], [0.03, 0, 0.03, 0.34, 5, 8, SEAT], [0, 0, 0.05, 0.38, 15, 4.5, SEAT]],
  tisch: [...[-1, 1].map(s => [-0.03, s * 0.86, 0.03, 0.04, 2, 14, FRAME]), [0.02, 0, 0.04, 1.9, 0.5, 17, TOP]],
  kamera: [[0, 0, 0.07, 0.07, 0, 17, LEG], [0, 0, 0.09, 0.09, 6, 2, CAM], [0, 0, 0.1, 0.2, 17, 5, CAM]],   // Beine zusammengeschoben, Kamera obendrauf
  // Kabeltrommel hochkant: runde schwarze Seitenscheiben (in Stufen), orange Wicklung mit dunklen Lagen, Buegelgriff oben
  kabel: [...[-1, 1].flatMap(s => [[0, s * 0.15, 0.24, 0.03, 0, 11, CAM], [0, s * 0.15, 0.4, 0.03, 2.5, 6, CAM], [0, s * 0.15, 0.03, 0.03, 11, 3, FRAME]]),
    [0, 0, 0.3, 0.27, 1.5, 8, ORANGE], [0, 0, 0.305, 0.27, 4, 0.6, ORANGE_D], [0, 0, 0.305, 0.27, 6.5, 0.6, ORANGE_D], [0, 0, 0.03, 0.33, 13.6, 0.9, FRAME]],
  // Buendel: zwei Lagen Bretter quer, obenauf zwei weitere, zwei schwarze Spannbaender
  planke: [...[0, 1, 2].flatMap(i => [[-0.12 + i * 0.12, 0, 0.11, 0.9, 0, 1.6, [WOOD, WOOD2, WOOD3][i]], [-0.12 + i * 0.12, 0, 0.11, 0.9, 1.6, 1.6, [WOOD3, WOOD, WOOD2][i]]]),
    [-0.06, 0.02, 0.11, 0.86, 3.2, 1.6, WOOD2], [0.06, -0.02, 0.11, 0.86, 3.2, 1.6, WOOD],
    ...[-1, 1].flatMap(s => [[0, s * 0.3, 0.37, 0.04, 4.8, 0.4, CAM], [0.185, s * 0.3, 0.01, 0.04, 0, 3.2, CAM]])],
};

function paint(ctx, r, list, lift = 0) {
  const f = { x: Math.cos(r.angle), y: Math.sin(r.angle) }, q = { x: -f.y, y: f.x };
  list.map(b => ({ b, d: (f.x + f.y) * b[0] + (q.x + q.y) * b[1] }))
    .sort((a, b) => a.d - b.d || a.b[4] - b.b[4])
    .forEach(({ b: [a, s, len, wid, z, h, col] }) => box(ctx, r, a, s, len, wid, z + lift, h, col));
}

// PC: aufgestellt = auf der Tischplatte, sonst am Boden; on = jemand sitzt davor und arbeitet
export const drawProp = (ctx, p, on) => p.kind === 'wand' ? drawWall(ctx, p) : p.kind === 'plan' ? drawPlan(ctx, p) : p.kind === 'pc' ? paint(ctx, p, pcParts(on), p.up ? TABLE_Z : 0)
  : DEVICE[p.kind] ? paint(ctx, p, DEVICE[p.kind](on && p.up), p.kind === 'radio' && p.up ? TABLE_Z : 0) : paint(ctx, p, (p.up ? SHAPES : FOLDED)[p.kind]);

// Bauplan (up = false): blaue Geisterwand, eingebaute Bretter schon in Holz; fertig (up) = ganze Bretterwand
function drawWall(ctx, p) {
  if (p.up) return paint(ctx, p, wall(Math.max(1, Math.ceil(BOARD_Z.length * (p.hp ?? 1)))));
  ctx.save(); ctx.globalAlpha = 0.18; paint(ctx, p, [[0.075, 0, 0.04, 1, 0, WALL_TALL, PLAN]]);   // durchsichtige Flaeche: so gross wird die Wand
  ctx.globalAlpha = 0.5; paint(ctx, p, wall(BOARD_Z.length, PLAN)); ctx.restore();
  const n = Math.round(BOARD_Z.length * (p.have ?? 0) / WALL_NEED);
  if (n) paint(ctx, p, wall(n).filter(b => b[0] > 0));   // schon eingebaute Bretter (ohne Pfosten und Strebe)
}

// Baustrahler zum Tragen: Stativbeine zusammengeschoben, Gehaeuse obenauf (aufgestellt zeichnet DEVICE.strahler)
FOLDED.strahler = [[0, 0, 0.07, 0.07, 0, 18, RUSTY], [0, 0, 0.04, 0.44, 18, 1.2, RUSTY], ...[-0.16, 0.16].flatMap(s => [[0, s, 0.1, 0.18, 19.2, 5, CAM], [0.052, s, 0.004, 0.15, 19.7, 4, GLASS]])];
// Funkturm (tragbarer Funkmast): ausgeklappt ein Dreibein, darauf ein Teleskopmast aus drei Rohren (nach oben duenner, schwarze Klemmen an
// den Uebergaengen), oben Antenne mit Querstaeben und rotem Warnlicht, unten am Mast der Funkkasten. Etwa so hoch wie eine Wand.
// Eingeklappt: Rohre ineinandergeschoben, Beine angelegt – ein Rohr in der Hand, nur die Antennenspitze schaut oben raus
const FUNK = flat('#5a5d62');
const MAST_PARTS = [[0, 18, 0.08], [18, 14, 0.06], [32, 12, 0.045]];   // [z, Hoehe, Dicke] je Rohr
SHAPES.funkturm = [
  ...[Math.PI, Math.PI / 3, -Math.PI / 3].flatMap(a => Array.from({ length: 5 }, (_, i) => { const r = 0.32 - i * 0.06; return [Math.cos(a) * r, Math.sin(a) * r, 0.03, 0.03, i * 2.2, 2.4, MAST]; })),
  ...MAST_PARTS.flatMap(([z, h, d]) => [[0, 0, d, d, z, h, MAST], [0, 0, d + 0.025, d + 0.025, z + h - 1.5, 1.5, CAM]]),
  [0.07, 0, 0.06, 0.12, 9, 7, FUNK], [0.101, 0.03, 0.004, 0.025, 13, 1.2, GREEN],
  [0, 0, 0.02, 0.02, 44, 12, MAST], ...[48, 52].map(z => [0, 0, 0.02, 0.22, z, 0.8, MAST]), [0, 0, 0.04, 0.04, 56, 2.5, RED]];
FOLDED.funkturm = [...[-1, 1].map(s => [0, s * 0.06, 0.03, 0.03, 0, 18, MAST]), [0, 0, 0.08, 0.08, 0, 19, MAST], [0, 0, 0.105, 0.105, 17.5, 1.5, CAM],
  [0.045, 0, 0.04, 0.1, 6, 6, FUNK], [0, 0, 0.02, 0.02, 19, 4, MAST], [0, 0, 0.035, 0.035, 23, 1.5, RED]];
// ausgebaute Rasterleuchte (Forschungsauftrag, fieldtasks.js): Blechwanne, darauf die milchige Abdeckung, durchscheinend zwei Roehren
const TROUGH = { top: '#e4e1d6', light: '#cfccc2', dark: '#aeaba2' }, DIFFUSER = flat('#f6f4ea'), TUBE = flat('#fffbd8');
FOLDED.leuchte = SHAPES.leuchte = [[0, 0, 0.9, 0.45, 0, 2.5, TROUGH], [0, 0, 0.84, 0.39, 2.5, 0.4, DIFFUSER], ...[-1, 1].map(s => [0, s * 0.1, 0.78, 0.04, 2.9, 0.2, TUBE])];
// Ueberwachsene Leiche (Editor-Kachel L): gezeichnet als Figur (main.js drawMossBody, player.js pose 'dead'); hier nur Name und Golfcart-Ladung
PROPS.moosleiche = 'Überwachsene Leiche';
FOLD.moosleiche = { len: 1.1, wid: 0.4, col: { top: '#6b6650', light: '#5a5544', dark: '#4a4636' } };
// Schwere/sperrige Teile mit beiden Armen vor der Brust: z = Unterkante (= Haende, player.js), rot = Drehung gegen die Blickrichtung.
// Alles andere haengt in der Hand an der Seite zur Kamera (Griff auf Hoehe CARRY_HAND).
export const HOLD = { pc: { z: 22, rot: 0, d: 0.3 }, generator: { z: 21, rot: Math.PI / 2, d: 0.32 }, lader: { z: 21, rot: Math.PI / 2, d: 0.32 },
  kiste: { z: 20, rot: Math.PI / 2, d: 0.32 }, planke: { z: 20, rot: 0, d: 0.3 }, kabel: { z: 19, rot: 0, d: 0.3 }, leuchte: { z: 19, rot: Math.PI / 2, d: 0.32 } };
export const CARRY_HAND = 15;
export const carrySide = e => (Math.cos(e.angle) - Math.sin(e.angle) >= 0 ? 1 : -1);   // Seite zur Kamera (rechts = +1), wie drawCarried
export function drawCarried(ctx, e, kind) {
  const h = HOLD[kind], f = { x: Math.cos(e.angle), y: Math.sin(e.angle) };
  if (kind === 'moosleiche') return;   // wird geschleppt, nicht getragen: liegt hinter ihm am Boden (main.js drawFloorMess)
  if (h) return paint(ctx, { x: e.x + f.x * h.d, y: e.y + f.y * h.d, angle: e.angle + h.rot }, kind === 'pc' ? pcParts(false).slice(0, 1) : FOLDED[kind] ?? DEVICE[kind](false), h.z);
  const s = carrySide(e) * 0.3;   // q = rechts von der Blickrichtung
  paint(ctx, { x: e.x - f.y * s, y: e.y + f.x * s, angle: e.angle + Math.PI / 2 }, FOLDED[kind] ?? DEVICE[kind](false), 2);
}

// Bauplan fuer ein beliebiges Objekt (p.of): blauer Geist in seiner aufgestellten Form; wird erfuellt, wenn jemand das Objekt dort abstellt
export function drawPlan(ctx, p) {
  const parts = p.of === 'pc' ? pcParts(false) : DEVICE[p.of] ? DEVICE[p.of](false) : SHAPES[p.of] ?? FOLDED[p.of];
  ctx.save(); ctx.globalAlpha = 0.5; paint(ctx, p, parts.map(b => [...b.slice(0, 6), PLAN]), p.of === 'pc' ? TABLE_Z : 0); ctx.restore();
}

// Bild eines aufgestellten Objekts fuer die Bauplan-Leiste (einmal gerendert, dann gecacht)
const pics = new Map();
export function propImage(kind) {
  if (pics.has(kind)) return pics.get(kind);
  const c = document.createElement('canvas'); c.width = 120; c.height = 110;
  const ctx = c.getContext('2d'), o = toScreen(0, 0);
  ctx.translate(60 - o.x, 85 - o.y);
  drawProp(ctx, { kind, x: 0, y: 0, angle: 0, up: true, hp: 1 }, true);
  const d = ctx.getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;   // auf das Objekt zuschneiden
  for (let i = 3; i < d.length; i += 4) if (d[i]) { const x = (i >> 2) % c.width, y = (i >> 2) / c.width | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const t = document.createElement('canvas'); t.width = x1 - x0 + 7; t.height = y1 - y0 + 7;
  t.getContext('2d').drawImage(c, x0 - 3, y0 - 3, t.width, t.height, 0, 0, t.width, t.height);
  pics.set(kind, t.toDataURL());
  return pics.get(kind);
}
