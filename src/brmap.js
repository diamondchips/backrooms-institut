// Feste Backrooms-Karten aus dem Kachel-Editor: '#' Wand, '.' Boden, '_' nichts, 'o' Lampe, 'B' Bacteria, 'T' Portal-Eingang, 'A' Ausgang.
// Unter der Karte je Ausgang eine Zeile "@x,y Kartenname": dorthin fuehrt er.
// Neue Version: im Editor "Als Text kopieren" und hier einfuegen (Hauptkarte "main chambre" = MAIN, weitere in PARTS).
export const MAPS_KEY = 'tileEditorMaps';   // im Editor gespeicherte Karten { Name: Raster }
export const MAIN_NAME = 'main chamber';    // Ausgang mit diesem Ziel fuehrt zurueck in die Hauptkarte (MAIN)

// Lampen ('o' = Boden mit Deckenlampe): hat eine Karte welche, leuchten nur sie (office.js), sonst ueberall Licht wie bisher.
// Helligkeit einer Stelle = ambient + glow * Summe pool; dieselbe Rechnung zeigt der Kachel-Editor im Licht-Modus.
export const LAMP = { r: 4.5, glow: 0.8, ambient: 0.3, max: 1.1 };
export const lampPool = (dx, dy, r = LAMP.r) => Math.max(0, 1 - Math.hypot(dx, dy) / r) ** 1.4;
export const lampLight = (lamps, x, y) => Math.min(LAMP.max, LAMP.ambient + LAMP.glow * lamps.reduce((s, l) => s + lampPool(x - l.x, y - l.y), 0));

// Text -> { rows, links: { "x,y": Kartenname } }
export function parseMap(text) {
  const lines = text.trim().split('\n').map(l => l.trimEnd()), links = {};
  for (const l of lines.filter(l => l[0] === '@')) { const m = l.match(/^@(\d+),(\d+) (.+)$/); if (m) links[`${m[1]},${m[2]}`] = m[3].trim(); }
  return { rows: lines.filter(l => l && l[0] !== '@'), links };
}
// Editor-Raster (Zellen '#', '.', 'T' oder 'A:Kartenname') <-> Karte
export function gridToMap(g) {
  const links = {};
  g.forEach((r, y) => r.forEach((c, x) => { if (c[0] === 'A') links[`${x},${y}`] = c.slice(2); }));
  return { rows: g.map(r => r.map(c => c[0]).join('')), links };
}
export const mapToGrid = m => m.rows.map((r, y) => [...r].map((c, x) => (c === 'A' ? `A:${m.links[`${x},${y}`] ?? ''}` : c)));
export const mapToText = m => [...m.rows, ...Object.entries(m.links).map(([k, n]) => `@${k} ${n}`)].join('\n');

// Ziel eines Ausgangs: Zufallsteil, feste Karte hier, sonst die im Editor gespeicherte Karte gleichen Namens
export function findPart(name, seed = 0) {
  if (name.startsWith(RANDOM + ' ')) return randomPart(name, seed);
  if (PARTS[name]) {
    const m = { ...parseMap(PARTS[name]), style: STYLED.includes(name) ? name : undefined }, P = name in PREBUILT && worldPlan(seed).get(name);
    if (P) {   // liegt verstreut in der Zufallswelt: der Eingang fuehrt in den Teil davor, die anderen Ausgaenge sind zugemauert
      const rows = m.rows.map(r => [...r]);
      for (const k in m.links) {
        if (m.links[k] === PREBUILT[name]) { m.links[k] = P.host; continue; }
        if (m.links[k] === MAIN_NAME) continue;   // Ausgang zurueck in die Haupthalle bleibt (Gemaelde-Saal)
        const [x, y] = k.split(',').map(Number);
        rows[y][x] = '#'; delete m.links[k];
      }
      m.rows = rows.map(r => r.join(''));
    }
    return m;
  }
  try { const g = JSON.parse(localStorage.getItem(MAPS_KEY))?.[name]; return g ? gridToMap(g) : null; } catch { return null; }
}
// Zufallsteile: Ausgang mit Ziel "zufall …" fuehrt in einen erzeugten Teil, pro Spielstand gleich (seed + Name).
// Der Name ist nur ein Schluessel: "zufall 2" hinter einem Ausgang der Haupthalle, "zufall 2.3" an dessen 3. Kind usw.
// Inhalt: 3x2 Bloecke, jeder ein Ort aus office.js FEATURES (dort gebaut); Lage, Tueren und Biom legt worldPlan fest.
export const RANDOM = 'zufall';
export const BIOME_LIST = () => Object.keys(BIOMES);   // cheats.js: je Biom ein Teil zum Testen
// Biome bilden Gebiete aus mehreren Teilen irgendwo in der Welt (Nutzer); nebeneinander nur verwandte Biome (NEAR), siehe worldPlan.
const BIOMES = {   // Biom -> Sonderorte (office.js FEATURES, Stil office.js STYLES); Bloecke sind sonst 'offen', hoechstens einer ist ein Sonderort
  generic: null,   // Level-0-Gelb wie die Main Chamber, unordentliche Raeume (office.js FEATURES.generic)
  classic: ['saeulen', 'flur', 'raeume', 'leer', 'pfeiler', 'schleife'],
  haus: null,      // ein Grundriss ueber den ganzen Teil (office.js FEATURES.haus)
  schule: null,    // office.js FEATURES.schule (Klassenzimmer)
  buero: null,     // office.js FEATURES.buero (Konferenz-Bueros)
  galerie: null,   // office.js FEATURES.galerie
  gemaelde: null,  // office.js FEATURES.gemaelde (Painting Gallery Area)
  fliesen: null,   // office.js FEATURES.fliesen (Fliesenbad)
  spielzimmer: null,   // office.js FEATURES.spielzimmer
  musik: null,         // office.js FEATURES.musik (Fremde-Musik-Zone, hängt am Spielzimmer)
  wartung: null,       // office.js FEATURES.wartung (Wartungs-Zone: Betonflure, Lager, Ventilator)
  draussen: null,      // office.js FEATURES.draussen (Rotes Draussen: Vorstadt-Kulisse in einer Halle, rotes Licht)
  kelowna: null,       // office.js FEATURES.kelowna (Kelowna Branch aus dem Film: schlichte Flure, rechteckige Raeume, wenige seltsame Dinge)
  commercial: null,    // office.js FEATURES.commercial (Commercial Office, Nutzer-Fotos: weisse Raeume, Faecherregale, Kopierer, Fensterflure zur Roten Stadt)
};   // Kopie-Zone (FEATURES.kopie) ist kein Biom mehr, soll spaeter ein Spezialort werden (Nutzer)   // Weihnacht, Wald, Waesche sind keine Biome, sondern feste Raeume (PARTS)
// welche Biome aneinandergrenzen duerfen (Nutzer: neben Generic Classic, neben Classic Haushalt …); verzweigt statt einer Kette, sonst laege das Rote Draussen immer am Rand
const NEAR = {};
for (const [a, b] of [['generic', 'classic'], ['generic', 'wartung'], ['classic', 'haus'], ['classic', 'galerie'], ['classic', 'fliesen'], ['classic', 'buero'],
  ['haus', 'schule'], ['haus', 'spielzimmer'], ['haus', 'draussen'], ['schule', 'buero'], ['schule', 'spielzimmer'], ['buero', 'wartung'],
  ['galerie', 'musik'], ['galerie', 'gemaelde'], ['classic', 'gemaelde'], ['fliesen', 'wartung'], ['spielzimmer', 'musik'], ['wartung', 'draussen'], ['classic', 'commercial'], ['buero', 'commercial'], ['draussen', 'commercial'], ['generic', 'kelowna'], ['classic', 'kelowna']]) { (NEAR[a] ??= new Set()).add(b); (NEAR[b] ??= new Set()).add(a); }
// Vorgebaute Raeume (PARTS) liegen je Spielstand verstreut in der Zufallswelt, jeder fuer sich (Nutzer), als Sackgasse an einem Zufallsteil.
// Wert = Ziel ihres Eingangs im Kartentext; dieser Eingang fuehrt dann in den Teil davor, ihre anderen Ausgaenge werden zugemauert.
const STYLED = ['weihnacht', 'wald', 'waesche', 'gemaeldesaal'];   // feste Raeume mit eigenem Stil, Licht und Musik (office.js STYLES/FIXED, sound.js TRACKS)
export const PREBUILT = { weihnacht: MAIN_NAME, wald: 'weihnacht', waesche: 'wald', gemaeldesaal: 'eingang' };   // 'missing persons' wird nicht mehr erzeugt (Nutzer)
const DOORS = { haus: 'tuer', galerie: 'tuer', musik: 'tuer', spielzimmer: 'tuer', schule: 'exit', buero: 'exit', wartung: 'exit', kopie: 'exit', commercial: 'tuer' };   // Biom -> typische Ausgangsart
const nameRng = (name, seed, salt = 0) => {   // pro Teil eigener Zufall; aehnliche Namen -> ganz anderer Zufall
  let s = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, seed + salt) >>> 0;
  s = Math.imul(s ^ (s >>> 15), 2246822507) >>> 0; s = Math.imul(s ^ (s >>> 13), 3266489909) >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
};

// ---- Weltplan (Nutzer): begrenzte Welt, beim Spielstart komplett erzeugt und vorgezeichnet (main.js loadWorld).
// Alle Teile liegen als Rechtecke ohne Ueberlappung in einer Ebene; jeder Durchgang liegt Wand an Wand, auf beiden Seiten gleich breit und gleich.
// Die Welt waechst verzweigt von den Ausgaengen der Haupthalle aus (mal am tiefsten Ast weiter, mal irgendwo daneben);
// beruehren sich zwei Teile, bekommen sie oft einen eigenen Durchgang – so laeuft man auch im Kreis. Seiten: 0 oben, 1 links, 2 unten, 3 rechts.
export const WORLD_SIZE = 60;   // Zufallsteile je Welt (jeder wird beim Start vorgezeichnet: mehr = laengeres Laden)
const LOOP_CHANCE = 0.8, MIN_LOOPS = 7;   // Anteil der sich beruehrenden Nachbarn mit eigenem Durchgang; so viele Rundwege mindestens
const DIR = [[0, -1], [-1, 0], [0, 1], [1, 0]];
const edge = (w, h, side, p) => (side === 0 ? [p, 0] : side === 1 ? [0, p] : side === 2 ? [p, h - 1] : [w - 1, p]);   // erste Kachel einer Tuer
function fixedInfo(name) {   // feste Karte: Groesse und Tueren je Ziel { side, p, n }
  const m = name === MAIN_NAME ? MAIN : parseMap(PARTS[name]), w = m.rows[0].length, h = m.rows.length, tiles = {}, doors = {};
  for (const [k, to] of Object.entries(m.links)) (tiles[to] ??= []).push(k.split(',').map(Number));
  for (const [to, t] of Object.entries(tiles)) {
    const [x, y] = t[0], d = [y, x, h - 1 - y, w - 1 - x], side = d.indexOf(Math.min(...d));   // naechster Rand
    doors[to] = { side, p: Math.min(...t.map(([x, y]) => (side % 2 ? y : x))), n: t.length };
  }
  return { w, h, doors };
}
const plans = new Map();
// Kartenname -> { x, y, w, h, style, doors: [{ side, p, n, to, kind }] } (Zufallsteile) bzw. { x, y, w, h, fixed, host } (feste Raeume)
export function worldPlan(seed) {
  if (!plans.has(seed)) {
    let best = null;   // passt etwas nicht (zu wenig Teile, Raum fehlt, Biome springen), mit anderem Zufall neu; sonst der beste Versuch
    for (let a = 0; a < 40 && !(best?.bad === 0); a++) { const p = tryPlan(seed, a); if (!best || p.bad < best.bad) best = p; }
    plans.set(seed, best.plan);
  }
  return plans.get(seed);
}
export const worldParts = seed => new Set([...worldPlan(seed).keys()].filter(n => n.startsWith(RANDOM + ' ')));   // cheats.js

function tryPlan(seed, attempt) {
  const r = nameRng('plan', seed, attempt * 7919), ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const m = fixedInfo(MAIN_NAME), plan = new Map([[MAIN_NAME, { x: 0, y: 0, w: m.w, h: m.h, fixed: m }]]), conns = [], open = [];
  let bad = 0;
  const hit = c => [...plan.values()].some(o => c.x < o.x + o.w && o.x < c.x + c.w && c.y < o.y + o.h && o.y < c.y + c.h);
  const doorsOf = name => conns.flatMap(c => (c.a === name ? [[c.sa, c.pa, c.n]] : c.b === name ? [[c.sb, c.pb, c.n]] : []));
  const spaced = (name, s, p, n) => doorsOf(name).every(([ds, dp, dn]) => ds !== s || p >= dp + dn + 6 || dp >= p + n + 6);   // Abstand zu Tueren derselben Seite
  const at = (P, s, p, w, h, q) => { const [ex, ey] = edge(P.w, P.h, s, p), [cx, cy] = edge(w, h, (s + 2) % 4, q); return { x: P.x + ex + DIR[s][0] - cx, y: P.y + ey + DIR[s][1] - cy, w, h }; };
  const touch = (c, skip) => {   // Laenge, auf der c andere Teile beruehrt: solche Plaetze geben spaeter Rundwege
    let t = 0;
    for (const o of plan.values()) if (o !== skip) {
      const ox = Math.min(c.x + c.w, o.x + o.w) - Math.max(c.x, o.x), oy = Math.min(c.y + c.h, o.y + o.h) - Math.max(c.y, o.y);
      if ((c.x + c.w === o.x || o.x + o.w === c.x) && oy > 0) t += oy;
      if ((c.y + c.h === o.y || o.y + o.h === c.y) && ox > 0) t += ox;
    }
    return t;
  };
  // ---- 1. Wachsen: Kind an einer Tuer von pn anlegen (Haupthalle: an ihren festen Ausgaengen)
  const grow = (pn, name, fix) => {
    const P = plan.get(pn), w = ri(52, 76), h = ri(32, 44), n = fix?.n ?? ri(2, 4);   // Welt-Leinwand reicht bis ca. 169 x 50 (office.js)
    let best = null;
    for (let t = 0; t < 30; t++) {
      const s = fix?.side ?? ri(0, 3), p = fix?.p ?? ri(4, (s % 2 ? P.h : P.w) - 10), q = ri(4, (s % 2 ? h : w) - 10);
      if (!fix && !spaced(pn, s, p, n)) continue;
      const c = at(P, s, p, w, h, q);
      if (hit(c)) continue;
      const score = touch(c, P) * 2 + r() * 20;
      if (!best || score > best.score) best = { c, s, p, q, score };
    }
    if (!best) return false;
    plan.set(name, { ...best.c, doors: [] });
    conns.push({ a: pn, b: name, sa: best.s, pa: best.p, sb: (best.s + 2) % 4, pb: best.q, n });
    open.push({ name, kids: 0, fail: 0, depth: pn === MAIN_NAME ? 1 : open.find(o => o.name === pn).depth + 1 });
    return true;
  };
  // ---- 2. Feste Raeume schon waehrend des Wachsens einsetzen (Nutzer: nicht immer ganz am Rand): danach waechst die Welt um sie herum.
  // Wirt zufaellig, aber nicht zu nah an der Haupthalle oder einem anderen festen Raum
  const mid = n => { const o = plan.get(n); return [o.x + o.w / 2, o.y + o.h / 2]; }, dist = (a, b) => Math.hypot(mid(a)[0] - mid(b)[0], mid(a)[1] - mid(b)[1]);
  const specials = [MAIN_NAME], fixedLeft = Object.keys(PREBUILT);
  const placeFixed = key => {
    const F = fixedInfo(key), cd = F.doors[PREBUILT[key]], s = (cd.side + 2) % 4;
    const hosts = all.map(o => [o.name, r() * Math.min(1, Math.min(...specials.map(x => dist(o.name, x))) / 150)]).sort((a, b) => b[1] - a[1]);
    let got = null;
    for (const [hn] of hosts) {
      const H = plan.get(hn);
      for (let p = 4; p <= (s % 2 ? H.h : H.w) - 10 && !got; p += 2) {
        const c = at(H, s, p, F.w, F.h, cd.p);
        if (spaced(hn, s, p, cd.n) && !hit(c)) got = { hn, c, p };
      }
      if (got) break;
    }
    if (!got) return;
    plan.set(key, { ...got.c, fixed: F, host: got.hn });
    conns.push({ a: got.hn, b: key, sa: s, pa: got.p, sb: cd.side, pb: cd.p, n: cd.n });
    specials.push(key);
  };
  for (const [to, d] of Object.entries(m.doors)) if (to.startsWith(RANDOM + ' ')) grow(MAIN_NAME, to, d);
  const all = [...open];   // open verliert volle Teile, all behaelt alle
  const rootOf = n => n.split('.')[0], size = root => all.filter(o => rootOf(o.name) === root).length;
  for (let count = open.length, tries = 0; count < WORLD_SIZE && open.length && tries < 1500; tries++) {
    if (fixedLeft.length && count >= specials.length * WORLD_SIZE / (Object.keys(PREBUILT).length + 1)) placeFixed(fixedLeft.shift());   // gleichmaessig verteilt (bei 4 Raeumen: 12, 24, 36, 48 Teile)
    // meist am Ausgang der Haupthalle mit den wenigsten Teilen weiter (Nutzer: sonst fuehrt einer kaum weg, ein anderer super weit),
    // darin mal am tiefsten Ast (sonst reicht die Welt nicht bis ins Rote Draussen), mal irgendwo: verzweigt statt einer Reihe
    const roots = [...new Set(open.map(o => rootOf(o.name)))], root = r() < 0.7 ? roots.sort((a, b) => size(a) - size(b))[0] : roots[Math.floor(r() * roots.length)];
    const mine = open.filter(o => rootOf(o.name) === root), deep = Math.max(...mine.map(o => o.depth));
    const pool = r() < 0.35 ? mine.filter(o => o.depth === deep) : mine, o = pool[Math.floor(r() * pool.length)];
    if (grow(o.name, `${o.name}.${o.kids + 1}`)) { o.kids++; count++; all.push(open.at(-1)); }
    else o.fail++;
    if (o.kids >= 3 || o.fail > 4) open.splice(open.indexOf(o), 1);
  }
  const randoms = all.map(o => o.name);
  bad += WORLD_SIZE - randoms.length;
  while (fixedLeft.length) placeFixed(fixedLeft.shift());   // Welt blieb kleiner: Rest jetzt
  bad += 10 * (Object.keys(PREBUILT).length + 1 - specials.length);
  // ---- 3. Rundwege: Zufallsteile, die sich auf langer Strecke beruehren und noch nicht verbunden sind, bekommen oft einen eigenen Durchgang
  const linked = (a, b) => conns.some(c => (c.a === a && c.b === b) || (c.a === b && c.b === a));
  for (let i = 0; i < randoms.length; i++) for (let j = i + 1; j < randoms.length; j++) {
    const an = randoms[i], bn = randoms[j], A = plan.get(an), B = plan.get(bn);
    if (linked(an, bn) || r() > LOOP_CHANCE) continue;
    const side = A.x + A.w === B.x ? 3 : B.x + B.w === A.x ? 1 : A.y + A.h === B.y ? 2 : B.y + B.h === A.y ? 0 : -1;
    if (side < 0) continue;
    const along = side % 2 ? 'y' : 'x', len = side % 2 ? 'h' : 'w', lo = Math.max(A[along], B[along]), hi = Math.min(A[along] + A[len], B[along] + B[len]);
    const n = ri(2, 4);
    for (let t = 0; t < 8; t++) {
      const u = ri(lo + 4, hi - n - 6), pa = u - A[along], pb = u - B[along];
      if (u < lo + 4 || u + n > hi - 4 || pa < 4 || pb < 4 || pa > A[len] - 10 || pb > B[len] - 10) continue;
      if (!spaced(an, side, pa, n) || !spaced(bn, (side + 2) % 4, pb, n)) continue;
      conns.push({ a: an, b: bn, sa: side, pa, sb: (side + 2) % 4, pb, n });
      break;
    }
  }
  bad += Math.max(0, MIN_LOOPS - (conns.length - randoms.length - specials.length + 1));   // zu wenig Rundwege: neu wuerfeln
  // ---- 4. Biome als Gebiete (Nutzer): zusammenhaengende Gruppen aus meist 3–5 Teilen, irgendwo in der Welt statt nach Entfernung sortiert.
  // Nebeneinander nur verwandte Biome (NEAR); an der Haupthalle nur, was zu Generic passt
  const gd = new Map([[MAIN_NAME, 0]]), q = [MAIN_NAME];   // Wegstrecke ab der Haupthalle (Tuerart unten)
  for (const n of q) for (const c of conns) { const o = c.a === n ? c.b : c.b === n ? c.a : null; if (o && !gd.has(o) && !PARTS[o]) { gd.set(o, gd.get(n) + 1); q.push(o); } }
  const nb = n => conns.flatMap(c => [c.a === n ? c.b : c.b === n ? c.a : null]).filter(o => o && !plan.get(o).fixed);
  const region = new Map(), regions = [], shuffled = [...randoms];
  for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
  for (const s of shuffled) if (!region.has(s)) {
    const g = [s], want = ri(3, 5);
    region.set(s, regions.length);
    for (let i = 0; i < g.length; i++) for (const o of nb(g[i])) if (!region.has(o) && g.length < want) { region.set(o, regions.length); g.push(o); }
    const join = g.length < 2 && nb(s).find(o => region.get(o) !== regions.length);   // Einzelteil: zum Nachbargebiet
    if (join) { region.set(s, region.get(join)); regions[region.get(join)].push(s); regions.push([]); } else regions.push(g);
  }
  const keys = Object.keys(BIOMES), bio = [], used = keys.map(() => 0);
  const touching = i => [...new Set(regions[i].flatMap(nb).map(o => region.get(o)))].filter(j => j !== i);
  const fits = (a, b) => a === b || NEAR[keys[a]].has(keys[b]);
  const rq = regions.map((g, i) => i).filter(i => regions[i].some(n => !n.includes('.')));   // zuerst die Gebiete an der Haupthalle, dann nach aussen
  for (const i of rq) for (const j of touching(i)) if (!rq.includes(j)) rq.push(j);
  for (const i of rq) {
    const atMain = regions[i].some(n => !n.includes('.'));
    const ok = keys.map((k, b) => b).filter(b => touching(i).every(j => bio[j] === undefined || fits(b, bio[j])) && (!atMain || fits(b, 0)));
    const low = Math.min(...ok.map(b => used[b])), pick = ok.filter(b => used[b] === low);   // seltene Biome zuerst: jedes soll vorkommen
    if (!pick.length) { bad++; bio[i] = bio[touching(i).find(j => bio[j] !== undefined)] ?? 0; continue; }
    bio[i] = pick[Math.floor(r() * pick.length)];
    used[bio[i]]++;
  }
  const style = new Map(randoms.map(n => [n, bio[region.get(n)] ?? 0]));
  bad += 5 * keys.filter((k, i) => !used[i]).length;   // jedes Biom soll vorkommen
  // ---- 5. Tueren eintragen; Art je Durchgang (Rotes Draussen: Strassentunnel, sonst typisch fuers Biom), Breite passend zur Art
  for (const n of randoms) Object.assign(plan.get(n), { style: keys[style.get(n) ?? 0] });
  for (const c of conns) {
    const A = plan.get(c.a), B = plan.get(c.b);
    let kind = 'offen', n = c.n;
    if (!A.fixed && !B.fixed) {
      const st = gd.get(c.a) <= gd.get(c.b) ? A.style : B.style, k = r();
      kind = A.style === 'draussen' || B.style === 'draussen' ? 'tunnel' : DOORS[st] && k < 0.55 ? DOORS[st] : k < 0.7 ? 'offen' : k < 0.92 ? 'tuer' : 'exit';
      n = kind === 'tunnel' ? Math.max(4, n) : kind === 'offen' ? n : Math.min(2, n);
    }
    if (!A.fixed) A.doors.push({ side: c.sa, p: c.pa, n, to: c.b, kind });
    if (!B.fixed) B.doors.push({ side: c.sb, p: c.pb, n, to: c.a, kind });
  }
  return { plan, bad };
}

function randomPart(name, seed) {
  const r = nameRng(name, seed), ri = (a, b) => a + Math.floor(r() * (b - a + 1));
  const parent = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : MAIN_NAME;
  // Groesse, Biom und Tueren aus dem Weltplan; Teile ausserhalb der Welt (z. B. Editor-Links) bekommen nur einen Eingang oben
  const P = worldPlan(seed).get(name) ?? { w: 60, h: 36, style: 'generic', doors: [{ side: 0, p: 4, n: 3, to: parent, kind: 'offen' }] };
  const GW = P.w, GH = P.h, style = P.style, kinds = BIOMES[style], blocks = [];
  const rows = Array.from({ length: GH }, () => Array(GW).fill('#')), links = {}, exitKinds = {};
  // Ausgaenge sind verschieden (Nutzer): offener dunkler Durchgang 2-6 breit, Tuer 1-2 breit, EXIT-Tuer, im Roten Draussen Strassentunnel (office.js drawTunnel)
  for (const d of P.doors) {
    const [x, y] = edge(GW, GH, d.side, d.p), dx = d.side % 2 ? 0 : 1, dy = 1 - dx;
    for (let i = 0; i < d.n; i++) { const k = `${x + i * dx},${y + i * dy}`; rows[y + i * dy][x + i * dx] = 'A'; links[k] = d.to; if (d.kind !== 'offen') exitKinds[k] = d.kind; }
  }
  const bw = Math.floor(GW / 3), bh = Math.floor(GH / 2) - 1;
  if (!kinds) blocks.push({ x0: 1, y0: 1, x1: GW - 2, y1: GH - 2, kind: style });
  else {
    const special = r() < 0.6 ? ri(0, 5) : -1;   // zu viele ordentliche Muster nebeneinander sahen schlecht aus (Nutzer)
    for (let by = 0; by < 2; by++) for (let bx = 0; bx < 3; bx++)
      blocks.push({ x0: 1 + bx * bw, x1: bx < 2 ? bx * bw + bw : GW - 2, y0: 1 + by * bh, y1: by ? GH - 2 : bh, kind: by * 3 + bx === special ? kinds[ri(0, kinds.length - 1)] : 'offen' });
  }
  return { rows: rows.map(row => row.join('')), links, blocks, style, exitKinds };
}

export const PARTS = {   // weitere Teile: { 'Kartenname': `...Text...` }
  'missing persons': `
________AAAAAAA_________________________________________________________________
__#######.....###############___________________________________________________
__#..................#......#___________________________________________________
__##..........#..o...#......#___________________________________________________
__##....#..o.........#......#___________________________________________________
__##.o..#.....#......#......#___________________________________________________
__##....#.....####...######.#___________________________________________________
__##....#..........o........#___________________________________________________
__#.....#..o............o..o#___________________________________________________
__#....##...................#___________________________________________________
__#.####......#..o.......##.#___________________________________________________
__#........#o..........o.#..#___________________________________________________
__#....o.................#..#___________________________________________________
__#.o.....#............###..#___________________________________________________
__#.....###......o....##....#___________________________________________________
__#...###.#.o.........#.o.#.#___________________________________________________
__#.###...#....########...#.#___________________________________________________
__#.#.....#...##........###.#___________________________________________________
__#.#..o..#...#...#.........#___________________________________________________
__#.#.....#.o.#.....o.......#___________________________________________________
__#.#.........#....#.#...o..#___________________________________________________
__#.#..o.....##.............#___________________________________________________
######...####################___________________________________________________
#...................##__________________________________________________________
#.#.........###.....##__________________________________________________________
#.##.#.o......#..#..##__________________________________________________________
#.#...........#..o...#__________________________________________________________
#..........o..#.#.#..#__________________________________________________________
#.#...........#......#__________________________________________________________
#.##.........#######.#__________________________________________________________
#.#..o........#......#__________________________________________________________
#.........#.o......#.#__________________________________________________________
#................o.#.#__________________________________________________________
#..........##......#.#__________________________________________________________
##......o......#####.#__________________________________________________________
##..............#..#.#__________________________________________________________
#########..........#.#__________________________________________________________
##########.........#.#__________________________________________________________
###########.o......#.#__________________________________________________________
###########......o...#__________________________________________________________
############.........#__________________________________________________________
#################..###__________________________________________________________
____________#........#################__________________________________________
____________#........#...............#__________________________________________
____________#........................#__________________________________________
____________#..................o...o.#__________________________________________
____________#........#...............#__________________________________________
____________#........#######.........#__________________________________________
____________##########_____#.........#__________________________________________
___________________________###.......#__________________________________________
_____________________________#.......#__________________________________________
_____________________________#.o...o.#__________________________________________
_____________________________#.......#__________________________________________
_____________________________#.......#____________________################______
_____________________________#.......#__________#########_#.....L........#______
_____________________________#.......#________###.......#_#.o....o.....o.#______
_____________________________#.......#________#.........###..............#______
_____________________________#.o...o.#______###..o..o..o.................#______
_____________________________#.......#______#............................#______
_____________________________#.......########............................#______
_____________________________#...........................................#______
_____________________________#..........o...o...o..o...o....o....o....o..#______
_____________________________#...........................................#______
_____________________________################............................#______
____________________________________________#............................#______
____________________________________________###.o..o..o..................#______
______________________________________________#.........###..............#______
______________________________________________###.......#_#.o....o.....o.#______
________________________________________________#########_#..............#______
__________________________________________________________################______
________________________________________________________________________________
________________________________________________________________________________
________________________________________________________________________________
________________________________________________________________________________
________________________________________________________________________________
________________________________________________________________________________
________________________________________________________________________________
________________________________________________________________________________
________________________________________________________________________________
________________________________________________________________________________
@8,0 main chamber
@9,0 main chamber
@10,0 main chamber
@11,0 main chamber
@12,0 main chamber
@13,0 main chamber
@14,0 main chamber
`,
  weihnacht: String.raw`
#####AAAA#############################
#####....#############################
#####....#############################
#####....#############################
#####....#############################
##.'.............#...................#
##...............#................§..#
##...............#....§..............#
##...\.......\...#.............§.....#
##...............#........###........#
##..................§.....###........A
##......."....................§......A
##........°..............§...........A
##..........@....#......§............#
##.....@.........#...............§...#
##...\.......\...#...§.......§.......#
##...............#...................#
##...............#...................#
######################################
######################################
@5,0 main chamber
@6,0 main chamber
@7,0 main chamber
@8,0 main chamber
@37,10 wald
@37,11 wald
@37,12 wald
`,
  wald: String.raw`
############################################
############################################
###############..............#...........@.#
A............................#.............#
A............................#.............#
A............................#.............#
###############..............#.........\...#
###############..............#.............#
###############..................\.........#
###############............................#
###############............................#
###############..............#.......\.....A
###############..............#.............A
##############################.............A
##############################.............#
############################################
############################################
@0,3 weihnacht
@0,4 weihnacht
@0,5 weihnacht
@43,11 waesche
@43,12 waesche
@43,13 waesche
`,
  waesche: String.raw`
################################################
################################################
##########\\\\\...\\\1\#########################
##########\\\\\....C..\#########################
##########.\\\\.o.\\\\\#########################
##########\\\\\....\\\\#########################
##########\........\\\\#########################
##########.1\\\...\\\\\#########################
###############...##############################
A\\\.........\.............\...............\.###
A..o........................................\###
A............................................###
#\\\\\................\...............\.....\###
#################################...############
############################.\\\\...\..\\1\#####
############################\x.......\\\\\\#####
############################\\\\\.o...\\\.\#####
############################\\\\\.....\\\\\#####
############################\\\\.....c\...\#####
############################\.\\\.o.\.\\\\\#####
############################\.\\\...\..\\\.#####
############################1\\\\...\.\\\\\#####
################################################
################################################
@0,9 wald
@0,10 wald
@0,11 wald
`,
  // Gemaelde-Saal (Nutzer): ein grosser Saal der Painting Gallery, seitlich ein schmaler Gang hinein, die drei Original-Gemaelde je zweimal (Varianten)
  // an der Rueckwand (Portraet, Landschaft, schmale Figur: office.js DECO '}'), rechts ein Ausgang zurueck in die Haupthalle
  gemaeldesaal: String.raw`
################################################
#####}######}######}######}######}######}#######
##.............................................#
##.............................................#
##.............................................#
##.............................................A
##....o......o......o......o......o......o.....A
##..............n............n.................A
##.............................................#
##.............................................#
##.............................................#
#####...########################################
#####...########################################
#####...########################################
#####...########################################
#####AAA########################################
@5,15 eingang
@6,15 eingang
@7,15 eingang
@47,5 main chamber
@47,6 main chamber
@47,7 main chamber
`,
};

export const MAIN = parseMap(`
###########################AAAAA#########################################################################################################################################
#####.....######.....######.....######.....######.....######.....######.....######..T..######.....######.....######.....######.....######.....######.....######.....#####
#####.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....#####
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
#.......................................................................................................................................................................#
#.......................................................................................................................................................................#
#.......................................................................................................................................................................#
#.......................................................................................................................................................................#
#.......................................................................................................................................................................#
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
#####.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....#####
#####.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....#####
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
#.......................................................................................................................................................................A
#.......................................................................................................................................................................A
#.......................................................................................................................................................................A
#.......................................................................................................................................................................A
#.......................................................................................................................................................................#
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
#####.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....#####
#####.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....#####
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
A.......................................................................................................................................................................#
A.......................................................................................................................................................................#
A.......................................................................................................................................................................#
A.......................................................................................................................................................................#
#.......................................................................................................................................................................#
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
#####.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....#####
#####.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....#####
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
#.......................................................................................................................................................................#
#.......................................................................................................................................................................#
#.......................................................................................................................................................................#
#.......................................................................................................................................................................#
#.......................................................................................................................................................................#
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
###.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........##.........###
#####.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....#####
#####.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....######.....#####
####################################################################################################################################################AAAAA################
@148,47 zufall 1
@149,47 zufall 1
@150,47 zufall 1
@151,47 zufall 1
@152,47 zufall 1
@0,27 zufall 2
@0,28 zufall 2
@0,29 zufall 2
@0,30 zufall 2
@168,16 zufall 3
@168,17 zufall 3
@168,18 zufall 3
@168,19 zufall 3
@27,0 zufall 4
@28,0 zufall 4
@29,0 zufall 4
@30,0 zufall 4
@31,0 zufall 4
`);
console.assert(mapToText(parseMap('#A\n@1,0 x')) === '#A\n@1,0 x' && gridToMap(mapToGrid(parseMap('#A\n@1,0 x'))).links['1,0'] === 'x', 'brmap: Kartenformat');
