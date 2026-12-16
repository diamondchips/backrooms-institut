// Minigames fuer echte Aktionen in der Welt (Fenster: minigame.js, ueber dem Personal-Fenster). Das Spiel laeuft weiter.
// playAction(kind, opts, alive, done, anchor): done(Ergebnis) oder done(null) = abgebrochen, dann passiert nichts.
// cart: Golfcart-Heck von der Seite. Ein Teil anklicken = es ist sofort herausgenommen. Lag etwas drauf,
// rumpelt es (laut). Ergebnis { loud, take: Index in load }.
import { openGame } from './minigame.js';
import { PROPS } from './props.js';
import { sfx } from './sound.js';

export const playAction = (kind, opts, alive, done, anchor) => openGame(io => GAMES[kind](io, opts), { alive, done, anchor });


// ---------- Pixel-Helfer: flache Farben, dunkler 1-Pixel-Rand wie die Figuren im Spiel ----------
export const INK = '#17121d';
export const r = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
export const box = (g, c, x, y, w, h) => { r(g, INK, x - 1, y - 1, w + 2, h + 2); r(g, c, x, y, w, h); };
export function disc(g, c, cx, cy, rad) {   // gepixelter Kreis mit Rand
  for (const [col, k] of [[INK, rad + 1], [c, rad]]) {
    g.fillStyle = col;
    for (let dy = -k; dy <= k; dy++) { const dx = Math.round(Math.sqrt(k * k - dy * dy)); g.fillRect(Math.round(cx - dx), Math.round(cy + dy), dx * 2 + 1, 1); }
  }
}

// Breite und Hoehe (px, ~1 px = 1 cm) so, wie das Teil auf der Ladeflaeche liegt oder steht – alles in Seitenansicht
const SIZE = { boden: [90, 6], radio: [48, 30], stuhl: [80, 12], tisch: [150, 8], pc: [40, 38], kamera: [96, 14], planke: [150, 12], generator: [64, 46], strahler: [100, 16],
  lader: [42, 18], kabel: [40, 24], kiste: [62, 30], kanister: [36, 44], leiter: [172, 10], paket: [52, 36], leuchte: [120, 10], funkturm: [110, 14] };
const ART = {
  stuhl(g, x, y, w, h) {   // Klappstuhl zusammengeklappt liegend: zwei Stahlrohre, dazwischen Sitz- und Lehnenplatte
    box(g, '#5a5c60', x, y, w, 3); box(g, '#5a5c60', x, y + h - 3, w, 3);              // Rohre oben/unten
    box(g, '#9a9da2', x + 6, y + 3, w * 0.4, h - 6); box(g, '#888b90', x + w * 0.52, y + 3, w * 0.4, h - 6);
    r(g, '#b4b7bc', x + 6, y + 3, w * 0.4, 1);
    r(g, INK, x + w * 0.48, y + 2, 2, h - 4);                                             // Gelenk
    for (const fx of [0, 1]) r(g, '#2a2a2e', x + fx * (w - 3), y, 3, h);                  // Gummifuesse
  },
  tisch(g, x, y, w, h) {   // Klapptisch liegend: Platte oben, eingeklappte Beine flach darunter
    box(g, '#e4e1d6', x, y, w, 4); r(g, '#f4f2ea', x, y, w, 1);
    box(g, '#7a7a76', x + 6, y + 5, w * 0.44, 2); box(g, '#7a7a76', x + w * 0.5, y + 5, w * 0.44, 2);
    for (const fx of [0.04, 0.5, 0.94]) r(g, '#3a3a38', x + w * fx, y + 4, 3, 4);        // Gelenke
  },
  pc(g, x, y, w, h) {   // Roehrenmonitor stehend von der Seite: Front links, Roehrenbauch nach hinten schmaler, Fuss
    box(g, '#c8bfa6', x, y, w * 0.42, h - 4); r(g, '#ddd5bf', x, y, w * 0.42, 2);
    box(g, '#b4ab92', x + w * 0.42, y + 5, w * 0.38, h - 14);
    box(g, '#a49b82', x + w * 0.8, y + 11, w * 0.2, h - 24);
    for (let i = 0; i < 3; i++) r(g, '#8a8270', x + w * 0.48 + i * 4, y + 9, 2, h - 22); // Lueftungsschlitze
    r(g, '#2a2c2a', x, y + 3, 2, h - 10);                                                 // Bildschirmrand
    box(g, '#b4ab92', x + 4, y + h - 4, w * 0.5, 4);                                      // Fuss
  },
  kamera(g, x, y, w, h) {   // Stativ zusammengeschoben liegend, Camcorder am Kopf
    for (const dy of [4, 8]) { r(g, INK, x - 1, y + dy - 1, w * 0.7 + 2, 3); r(g, '#c8c8c2', x, y + dy, w * 0.7, 1); }
    box(g, '#3a3a3c', x + w * 0.62, y + 5, 6, 6);                                         // Stativkopf
    box(g, '#2c2c2e', x + w * 0.7, y, w * 0.3, h); r(g, '#444448', x + w * 0.7, y, w * 0.3, 2);
    box(g, '#55555a', x + w - 4, y + 4, 4, h - 8);                                        // Objektiv
    r(g, '#ff3b2a', x + w * 0.74, y + 2, 2, 2);
  },
  planke(g, x, y, w, h) {   // Brettstapel mit Maserung und zwei Spanngurten
    const t = h / 3;
    ['#c49a64', '#b38c5a', '#a27e4e'].forEach((c, i) => {
      box(g, c, x, y + i * t, w, t - 1);
      r(g, '#8a6a40', x + 12 + i * 23, y + i * t + 1, 30, 1); r(g, '#8a6a40', x + w - 50 - i * 17, y + i * t + 2, 24, 1);
    });
    for (const fx of [0.2, 0.76]) r(g, '#d8a828', x + w * fx, y - 1, 3, h + 1);
  },
  generator(g, x, y, w, h) {   // Stromerzeuger stehend: Rohrrahmen, Motor, Tank oben, Auspufftopf
    box(g, '#2c2c30', x + 4, y + 12, w - 8, h - 16);
    box(g, '#5a5c5e', x + 8, y + 16, w * 0.42, h - 22); r(g, '#77797c', x + 8, y + 16, w * 0.42, 2);   // Motor
    for (let i = 0; i < 3; i++) r(g, '#3a3c3e', x + 10, y + 20 + i * 5, w * 0.38, 2);                 // Kuehlrippen
    box(g, '#8a8c8e', x + w * 0.6, y + 20, w * 0.26, 10);                                             // Auspuff
    box(g, '#d86a22', x + 6, y + 2, w - 12, 10); r(g, '#f08a3a', x + 6, y + 2, w - 12, 2);            // Tank
    box(g, '#2a2a2e', x + w * 0.66, y - 1, 7, 3);                                                     // Tankdeckel
    for (const fx of [0, 1]) box(g, '#c85a1c', x + fx * (w - 4), y + 4, 4, h - 4);                    // Rahmen
    box(g, '#c85a1c', x, y + h - 4, w, 4);
  },
  strahler(g, x, y, w, h) {   // Baustrahler liegend: orangefarbenes Stativrohr, vorn die zwei schwarzen Flutlicht-Koepfe mit Glas
    box(g, '#d68a2a', x, y + h / 2 - 2, w * 0.7, 4); r(g, '#8a5214', x + w * 0.2, y + h / 2 - 2, 3, 4); r(g, '#8a5214', x + w * 0.45, y + h / 2 - 2, 3, 4);   // Rohr mit Rostflecken
    box(g, '#2a2a2e', x + w * 0.7, y, w * 0.3 - 3, h / 2 - 1); box(g, '#2a2a2e', x + w * 0.7, y + h / 2 + 1, w * 0.3 - 3, h / 2 - 1);
    box(g, '#e8e6d8', x + w - 3, y + 1, 3, h / 2 - 3); box(g, '#e8e6d8', x + w - 3, y + h / 2 + 2, 3, h / 2 - 3);   // Glas
  },
  funkturm(g, x, y, w, h) {   // eingeklappter Funkmast liegend: dickes Rohr, angelegte Stativbeine, Funkkasten, vorn Antennenspitze mit rotem Licht
    box(g, '#86898e', x, y, w - 14, 3); box(g, '#86898e', x, y + h - 3, w - 14, 3);   // Beine
    box(g, '#a9acb0', x + 2, y + 3, w - 16, h - 6); r(g, '#2a2a2e', x + w - 20, y + 3, 3, h - 6);   // Rohr mit Klemme
    box(g, '#5a5d62', x + w * 0.3, y + 2, 14, h - 4); r(g, '#5cff7a', x + w * 0.3 + 10, y + 4, 2, 2);
    box(g, '#a9acb0', x + w - 14, y + h / 2 - 1, 10, 2); box(g, '#ff4a3a', x + w - 4, y + h / 2 - 2, 3, 4);
  },
  lader(g, x, y, w, h) {   // Akku-Ladegeraet: Gehaeuse mit schraeger Front, Akku steckt drin, Lampe
    box(g, '#b9b09a', x, y + 5, w, h - 5); r(g, '#cfc6ae', x, y + 5, w, 2);
    box(g, '#2c2c2e', x + 6, y, w * 0.45, 7);                                              // Akku
    r(g, '#5cff7a', x + w - 7, y + 9, 3, 2);
    box(g, '#2c2c2e', x + w - 3, y + h - 6, 6, 3);                                        // Kabelstecker
  },
  kabel(g, x, y, w, h) {   // Kabeltrommel liegend: Flansch unten, Kabelwicklung, Flansch oben, Kurbel
    box(g, '#c85a1c', x, y + h - 4, w, 4); box(g, '#c85a1c', x, y + 3, w, 4);
    box(g, '#1e1e20', x + 4, y + 7, w - 8, h - 11);
    for (let i = 0; i < 4; i++) r(g, '#3c3c40', x + 4, y + 9 + i * 3, w - 8, 1);          // Windungen
    box(g, '#2a2a2e', x + w / 2 - 2, y, 4, 3);                                            // Griff
    r(g, '#f0c43a', x + 6, y + h - 3, 6, 2);                                              // Steckdose am Flansch
  },
  kiste(g, x, y, w, h) {   // Munitionskiste von der Seite: Deckel mit Griff, Verschluss, Beschriftung
    box(g, '#5d673d', x, y + 6, w, h - 6); box(g, '#4c5531', x - 1, y + 5, w + 2, 5);
    box(g, '#2c2c2e', x + w / 2 - 8, y + 1, 16, 3);                                       // Griff
    box(g, '#3a3c2a', x + w - 8, y + 9, 5, 8);                                            // Verschluss
    r(g, '#e8dca0', x + 8, y + 16, w * 0.4, 2); r(g, '#e8dca0', x + 8, y + 20, w * 0.25, 2);
  },
  kanister(g, x, y, w, h) {   // 20-l-Kanister stehend: drei Griffe oben, Sicke, Ausgiesser links
    box(g, '#b82e20', x, y + 6, w, h - 6); r(g, '#d23a2a', x, y + 6, w, 2);
    box(g, '#922418', x + 6, y, w - 12, 7);
    for (let i = 0; i < 3; i++) r(g, '#2a1210', x + 9 + i * (w - 20) / 3, y + 2, (w - 24) / 3, 3);   // Griffloecher
    box(g, '#2a2a2e', x + 1, y + 2, 5, 5);                                                // Ausgiesser
    r(g, '#922418', x + 4, y + 14, w - 8, 1); r(g, '#922418', x + w / 2, y + 14, 1, h - 20); r(g, '#922418', x + 4, y + h - 6, w - 8, 1);
  },
  leiter(g, x, y, w, h) {   // Alu-Leiter zusammengeklappt liegend: zwei Holme, Sprossenenden, Fuesse
    box(g, '#b8b8b2', x, y, w, 4); box(g, '#a8a8a2', x, y + 6, w, 4);
    r(g, '#d6d6d0', x, y, w, 1);
    for (let i = 14; i < w - 10; i += 22) r(g, '#6e6e68', x + i, y + 1, 3, 2);           // Sprossenenden
    box(g, '#2a2a2e', x - 3, y, 3, h); box(g, '#2a2a2e', x + w, y + 6, 3, 4);              // Fuesse/Kappen
  },
  paket(g, x, y, w, h) {   // Pappkarton von der Seite: Laschen, Klebeband, Versandaufkleber
    box(g, '#b4864c', x, y, w, h); r(g, '#c89a5e', x, y, w, 2);
    r(g, '#9a7040', x, y + 5, w, 1);                                                      // Laschenkante
    r(g, '#d8c49a', x + w / 2 - 3, y, 6, 6);                                              // Klebeband
    box(g, '#f0ece0', x + 6, y + 14, 18, 11); r(g, '#3a3a3a', x + 8, y + 17, 12, 1); r(g, '#3a3a3a', x + 8, y + 20, 9, 1);
  },
  leuchte(g, x, y, w, h) {   // ausgebaute Rasterleuchte hochkant von der Seite: Blechwanne, Abdeckung, Roehrenenden
    box(g, '#d9d6cc', x, y, w, h - 3); r(g, '#eeece4', x, y, w, 1);
    box(g, '#f4f2e6', x + 3, y + h - 3, w - 6, 3);                                        // Kunststoffabdeckung
    for (const fx of [0.03, 0.95]) r(g, '#8a8a80', x + w * fx, y + 2, 3, h - 6);         // Fassungen
    box(g, '#2a2a2e', x + w * 0.4, y - 3, 6, 3);                                          // abgeklemmtes Kabel
  },
};
const LOAD = { generator: 0, kanister: 0, kiste: 0, pc: 0, planke: 1, tisch: 1, leiter: 1, leuchte: 1 };   // 0 schwer, 1 lang/flach, sonst leicht (2)
for (const k in SIZE) LOAD[k] ??= 2;
const fallback = (g, x, y, w, h) => box(g, '#a8784a', x, y, w, h);

// Ladung so hinlegen, wie sie von selbst liegen wuerde: jedes Teil an die tiefste freie Stelle, vorn zuerst
// (kleine Teile und Kaesten nebeneinander, Breites obendrauf). Gibt [{ x, y }] passend zu sizes.
export function pack(sizes, left, right, floor) {
  const out = [];
  sizes.forEach(([w, h]) => {
    let best = null;
    for (const x of [left, ...out.map(p => p.x + p.w + 2)]) {
      if (x + w > right) continue;
      const y = Math.min(floor, ...out.filter(p => p.x < x + w && p.x + p.w > x).map(p => p.y - 2)) - h;
      if (!best || y > best.y) best = { x, y };
    }
    best ??= { x: left, y: Math.min(floor, ...out.map(p => p.y - 2)) - h };   // zu lang: obendrauf
    out.push({ ...best, w, h });
  });
  return out;
}
const t = pack([[40, 20], [40, 30], [100, 10]], 0, 120, 100);
console.assert(t[0].y === 80 && t[1].x === 42 && t[1].y === 70 && t[2].y === 58, 'pack');


const GAMES = {
  cart({ help, end }, { load, can = () => true }) {
    const BED = 186, BL = 82, BR = 286;   // Ladeflaeche: Hoehe, vorn (Lehne), hinten (offene Kante)
    // so geladen, wie man es macht: Schweres unten nach vorn an die Lehne, Langes flach darueber, Leichtes obendrauf/in die Luecken
    const items = load.map((k, i) => ({ k, i, w: (SIZE[k] ?? [60, 20])[0], h: (SIZE[k] ?? [60, 20])[1] })).sort((a, b) => (LOAD[a.k] ?? 2) - (LOAD[b.k] ?? 2));
    const settle = list => pack(list.map(it => [it.w, it.h]), BL + 2, BR - 2, BED).forEach((p, j) => Object.assign(list[j], { x: p.x, y: p.y, hx: p.x, hy: p.y }));
    settle(items);
    const vy = Math.max(0, Math.min(...items.map(it => it.y)) - 34);   // Ausschnitt: knapp ueber der Ladung bis unter die Raeder
    let hover = null;
    help.textContent = 'Klick auf das Teil, das du brauchst.';
    const name = it => PROPS[it.k] ?? it.k;
    const hit = m => [...items].reverse().find(it => m.x >= it.x - 2 && m.x <= it.x + it.w + 2 && m.y >= it.y - 2 && m.y <= it.y + it.h + 2);
    const xo = (a, b) => a.hx < b.hx + b.w && a.hx + a.w > b.hx;
    return {
      view: [0, vy, 300, 240 - vy],
      down(m) {   // Klick = Teil ist sofort raus; lag etwas drauf, rumpelt der Rest nach (laut)
        const it = hit(m);
        if (!it) return;
        if (!can(it.k)) { help.textContent = `${name(it)}: damit kann nur ein Techniker umgehen.`; return; }
        const loud = items.some(o => o !== it && xo(o, it) && o.hy < it.hy);
        items.splice(items.indexOf(it), 1);
        settle(items);
        loud ? sfx.knock() : sfx.click();
        help.textContent = `${name(it)} genommen.`;
        end({ loud, take: it.i });
      },
      update(dt, m) { hover = hit(m); },
      draw(g) {
        r(g, '#9fb4c4', 0, 0, 300, 240);   // heller, einfarbiger Hintergrund (blaugrau, hebt sich vom weissen Cart ab)
        // Golfcart von der Seite (Bug links ausserhalb): Sitz mit Lehne, Regal, weisser Heckkasten, Ladeflaeche, Raeder
        r(g, 'rgba(0,0,0,0.35)', 4, 234, 300, 4);
        box(g, '#2a2a2e', -2, BED + 24, 296, 8);                                                                     // Rahmen
        box(g, '#e0ddd0', -2, BED + 8, 64, 16); box(g, '#e2d8b8', -2, BED, 66, 8); r(g, '#f4ecd2', -2, BED, 66, 2); // Sitzbank, Polster
        box(g, '#e0ddd0', 50, BED - 56, 14, 56); r(g, '#f2f0e6', 50, BED - 56, 14, 3);                               // Lehne
        box(g, '#2a2a2e', 66, BED - 38, 14, 62);                                                                     // Regal hinter dem Sitz
        for (const yy of [BED - 28, BED - 16]) r(g, '#8a8a86', 66, yy, 14, 2);
        box(g, '#e0ddd0', BL - 2, BED + 6, BR - BL + 4, 18); r(g, '#f2f0e6', BL - 2, BED + 6, BR - BL + 4, 3);       // Heckkasten
        r(g, '#c4c0b2', BL + 30, BED + 12, BR - BL - 60, 1);
        box(g, '#2a2a2e', BL - 4, BED, BR - BL + 8, 6);                                                             // Gummimatte
        box(g, '#d23a2a', BR + 2, BED + 10, 4, 6);                                                                   // Rueckleuchte
        for (const wx of [26, 232]) { disc(g, '#1c1c1f', wx, 222, 13); disc(g, '#9a9a96', wx, 222, 7); disc(g, '#5a5a5e', wx, 222, 2); }
        for (const it of items) {
          (ART[it.k] ?? fallback)(g, it.x, it.y, it.w, it.h);
          if (it === hover) { g.strokeStyle = can(it.k) ? '#ffe680' : '#e0503a'; g.strokeRect(Math.round(it.x) - 2.5, Math.round(it.y) - 2.5, it.w + 5, it.h + 5); }
        }
        if (hover) {                                                                                                  // Name des Teils unter der Maus
          const t = name(hover);
          g.font = '9px monospace'; g.textBaseline = 'top';
          r(g, 'rgba(10,8,14,0.85)', hover.x, hover.y - 13, t.length * 5.5 + 6, 11);
          g.fillStyle = '#f0f0e0'; g.fillText(t, Math.round(hover.x) + 3, Math.round(hover.y) - 12);
        }
      },
    };
  },
};
