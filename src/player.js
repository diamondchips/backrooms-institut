// Spielfigur: 2D-Pixel-Sprite, jedes Frame neu gemalt.
// Ein kleines Skelett (Huefte, Knie, Schultern, ...) wird je nach Blickrichtung gedreht und ins
// Iso-Raster projiziert. Gemalt wird flach in Pixeln: Gliedmassen als Pixellinien,
// Rumpf mit Licht-/Schattenkante, Kapuze mit Visier, dunkler Umriss (gelber Schutzanzug).
import { toScreen, fillConvex, S } from './iso.js';
import { HOLD, CARRY_HAND, carrySide } from './props.js';

const SPEED = 1.7;          // Kacheln pro Sekunde
const SPRINT = 1.8;         // Tempo-Faktor mit gedrueckter Shift-Taste
const RADIUS = 0.2;         // Kollisionsgroesse in Kacheln
const TURN_RATE = 14;       // wie schnell sich die Figur in die neue Richtung dreht
const UNIT = 1 / 18;        // Koerpermass -> Kacheln
const SW = Math.ceil(48 * S), SH = Math.ceil(60 * S), AX = Math.round(24 * S), AY = Math.round(54 * S);

// Schrittfrequenz aus Beinlaenge und Tempo, damit die Fuesse nicht ueber den Boden rutschen
const LEG = 9, SWING = 0.42;   // kurze Schritte: der weite Anzug laesst keine grossen zu
const stride = swing => 4 * 2 * LEG * Math.sin(swing) * UNIT;   // Kacheln pro Doppelschritt

const px = n => Math.max(1, Math.round(n * S));          // Pixelbreite fuer die aktuelle Aufloesung

// Weiter, blassgelber Schutzanzug: grosse Kapuze mit dunkler Maskenoeffnung,
// dunkelgruene Handschuhe, orangebraune Stiefel, dunkle Schlitze auf dem Anzug
// Anzugfarben (Stoff-Toene + Kontur); setSuit tauscht sie zur Laufzeit aus
export const SUITS = {
  gelb: { suit: '#d8c662', suitLight: '#ebdc8e', suitDark: '#aa9a40', fold: '#bdac4c', edge: '#7c6e2c' },
  gruen: { suit: '#aebf5c', suitLight: '#cad88a', suitDark: '#83933f', fold: '#9aab4d', edge: '#5f6a2b' },   // gelbstichiges Gruen, nah am Gelb
  rot: { suit: '#c65a4b', suitLight: '#de8273', suitDark: '#913b32', fold: '#ad4b3f', edge: '#642820' },
  blau: { suit: '#7f9bb8', suitLight: '#a6bdd4', suitDark: '#5b7490', fold: '#6d88a4', edge: '#3c4e64' },
  grau: { suit: '#9a9890', suitLight: '#b8b6ae', suitDark: '#6e6c66', fold: '#86847c', edge: '#4a4844' },
  async: { suit: '#e2c63a', suitLight: '#f0dc6a', suitDark: '#b0961e', fold: '#c9ae2a', edge: '#6e5c10', glove: '#1a2230', gloveDark: '#0e131c', boot: '#141414', bootDark: '#080808' },   // A-Sync Still Life (stilllife.js): kraeftiges Gelb, schwarze Stiefel
  asyncgruen: { suit: '#8fb83a', suitLight: '#b0d462', suitDark: '#66891e', fold: '#7ba02c', edge: '#3e5610', glove: '#1a2230', gloveDark: '#0e131c', boot: '#141414', bootDark: '#080808' },   // A-Sync Still Life in Gruen
  schatten: { suit: '#1d1b22', suitLight: '#2a2731', suitDark: '#121016', fold: '#18161d', edge: '#060508', boot: '#121016', bootDark: '#060508' },   // Wesen aus den Backrooms
};
export const setSuit = name => Object.assign(C, SUITS[name]);
const HAZMAT = { glove: '#1c1c1c', gloveDark: '#101010', boot: '#b8734a', bootDark: '#87512f' };   // schwarze Handschuhe, Stiefel
// Ohne Schutzanzug: Kleidung je Rolle (outfit), kein Gesicht, Haende in Hautfarbe, schwarze Schuhe
const HUMAN = { skin: '#d9a27e', skinDark: '#b9805e', hair: '#5a3e2a', glove: '#d9a27e', gloveDark: '#b9805e', boot: '#2a2626', bootDark: '#161414' };
const DEAD = { ...HUMAN, skin: '#b3a68a', skinDark: '#8f8268', hair: '#6a5a46', glove: '#b3a68a', gloveDark: '#8f8268' };   // fahle Haut (dead)
const MOSS = ['#3c2614', '#4c3018', '#5a3a1c', '#2e1c0e'];   // Bewuchs auf der Leiche (mossify), roetlich-dunkel wie office.js bmoss
const PANTS = { suit: '#3c3e46', suitLight: '#4a4c55', suitDark: '#2a2b31', fold: '#33353c' };
const BLUE = { suit: '#5d7590', suitLight: '#7189a4', suitDark: '#41556b', fold: '#4f667f' };
export const OUTFITS = {   // lampman.js ergaenzt eine Tracht
  kittel: { long: true, shirt: '#8fb0d6', tie: '#3a2e4e', pants: PANTS,                    // Laborkittel ueber Hemd und Krawatte
    coat: { suit: '#e2e2dc', suitLight: '#f4f4ef', suitDark: '#a9aba6', fold: '#c9cac4', edge: '#6e7072' } },
  anzug: { shirt: '#ecebe4', tie: '#7a2a2a', pants: PANTS,                                 // dunkles Sakko, weisses Hemd
    coat: { suit: '#3a3c44', suitLight: '#4c4e58', suitDark: '#26272d', fold: '#31333a', edge: '#17181c' } },
  overall: { pants: BLUE, coat: { ...BLUE, edge: '#2c3a4a' } },                               // Arbeitsoverall
  stilllife: { shirt: '#d8d6cc', tie: '#bdbbb0', neck: '#8e8a7a', body: { glove: '#c9c6b6', gloveDark: '#9c9a8c', boot: '#3a2a1e', bootDark: '#241a12' },   // Still Life (stilllife.js): offene dunkle Jacke, helles Hemd, schwarze Hose
    pants: { suit: '#1c1c20', suitLight: '#2a2a30', suitDark: '#111114', fold: '#18181c' },
    coat: { suit: '#2e2e32', suitLight: '#4a4a50', suitDark: '#1c1c20', fold: '#26262a', edge: '#0c0c0e' } },
  kapitaen: { long: true, neck: false, shirt: '#5a8a74', tie: '#c8a848', body: { glove: '#6b4126', gloveDark: '#4e2e1a', boot: '#2a1f18', bootDark: '#18110c' },   // Piratenkostuem (captain.js)
    pants: { suit: '#4a3e2a', suitLight: '#5a4c34', suitDark: '#342b1d', fold: '#403522' },
    sleeve: { suit: '#6fa58c', suitLight: '#8cbfa6', suitDark: '#4e7c66', fold: '#5e9179' },
    coat: { suit: '#bfae52', suitLight: '#d6c776', suitDark: '#8f8138', fold: '#a89848', edge: '#4e4520' } },
  leiche: { pants: { suit: '#3e3a30', suitLight: '#4a4538', suitDark: '#2a2720', fold: '#353128' },   // ueberwachsene Leiche: verblichene Jacke
    coat: { suit: '#6b6650', suitLight: '#7d775e', suitDark: '#4a4636', fold: '#5a5544', edge: '#2a2820' } },
};

const C = {
  ...SUITS.gelb,
  slit: '#1c1b14', glove: '#2b322a', gloveDark: '#1f251f', boot: '#b8734a', bootDark: '#87512f',
  hole: '#141210', goggle: '#25251f', filter: '#1e1d19',   // Maske hinter dem Visier kaum sichtbar
};

// Konvexe Huelle (fuer den Rumpf aus 8 Eckpunkten)
export function hull(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = list => {
    const h = [];
    for (const q of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half([...p].reverse())];
}
console.assert(hull([{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }, { x: 0, y: 2 }]).length === 4, 'hull');

export class Player {
  constructor(x, y, room) {
    this.x = x; this.y = y;
    this.room = room;
    this.collide = true;
    this.angle = Math.PI / 4;     // Blickrichtung in der Welt (pi/4 = zur Kamera)
    this.target = this.angle;
    this.walk = 0;                // 0 = steht, 1 = laeuft (weich ueberblendet)
    this.run = 0;                 // 0 = gehen, 1 = sprinten (weich ueberblendet)
    this.swing = SWING;
    this.phase = 0;
    this.time = 0;
    this.sprite = document.createElement('canvas');
    this.sprite.width = SW; this.sprite.height = SH;
    this.sctx = this.sprite.getContext('2d', { willReadFrequently: true });
  }

  // dir: Laufrichtung in Weltkoordinaten (Laenge egal) oder null = stehen; hurry = sprinten
  update(dt, dir = null, hurry = false) {
    this.time += dt;
    const moving = !!dir;
    this.run += ((moving && hurry ? 1 : 0) - this.run) * Math.min(1, dt * 6);
    const speed = SPEED * (1 + (SPRINT - 1) * this.run) * (this.speedMul ?? 1);   // speedMul: erschoepft/verletzt langsamer
    this.swing = SWING * (1 + 0.5 * this.run);                       // beim Sprinten laengere Schritte
    if (moving) {
      this.target = Math.atan2(dir.y, dir.x);
      const len = Math.hypot(dir.x, dir.y) || 1, step = speed * dt / len * Math.max(0.3, this.walk);   // anlaufen
      const nx = this.x + dir.x * step, ny = this.y + dir.y * step;
      // ohne Kollision (collide = false) folgt die Figur nur ihrem Weg; Wege meiden Waende schon selbst
      if (!this.collide || !this.room.isBlocked(nx, this.y, RADIUS)) this.x = nx;   // Achsen getrennt = an Kanten entlanggleiten
      if (!this.collide || !this.room.isBlocked(this.x, ny, RADIUS)) this.y = ny;
    }
    this.walk += ((moving ? 1 : 0) - this.walk) * Math.min(1, dt * 8);
    this.phase += dt * (2 * Math.PI * speed) / stride(this.swing) * this.walk;
    const diff = Math.atan2(Math.sin(this.target - this.angle), Math.cos(this.target - this.angle));
    this.angle += diff * Math.min(1, dt * TURN_RATE);
  }

  // Tiefe fuer die Zeichenreihenfolge: steht die Figur vor dem Objekt?
  inFrontOf(o) {
    return this.x >= o.x + o.w || this.y >= o.y + o.d;
  }

  draw(ctx) {
    if (this.bed) return this.drawLying(ctx, this.bed);
    const feet = toScreen(this.x, this.y);
    const fx = Math.round(feet.x), fy = Math.round(feet.y);
    // Bodenschatten als Pixel-Ellipse
    ctx.fillStyle = 'rgba(20, 10, 30, 0.3)';
    const rx = 7 * S, ry = Math.round(2.5 * S);
    for (let dy = -ry; dy <= ry; dy++) {
      const w = Math.round(2 * rx * Math.sqrt(1 - (dy / (ry + 0.5)) ** 2));
      ctx.fillRect(fx - (w >> 1), fy + dy, w, 1);
    }
    // Weisser Markierungsring um den Schatten (zeigt die ausgewaehlte Figur)
    if (this.selected) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      const RX = 10 * S, RY = 5 * S, inside = (x, y, a, b) => (x / a) ** 2 + (y / b) ** 2 <= 1;
      for (let dy = -Math.ceil(RY); dy <= RY; dy++) for (let dx = -Math.ceil(RX); dx <= RX; dx++) {
        if (inside(dx, dy, RX, RY) && !inside(dx, dy, RX - 1.5, RY - 1)) ctx.fillRect(fx + dx, fy + dy, 1, 1);
      }
    }
    // Neu malen kostet ~0,4 ms je Figur: hoechstens 15x/s, im Stehen 6x/s (Lag bei vielen Leuten); Position bleibt fluessig; Wesen mit eigener Stop-Motion (painted) nicht zusaetzlich drosseln
    if (this.painted !== undefined || this._pt === undefined || this.time - this._pt >= (this.walk > 0.05 || this.pose ? 1 / 15 : 1 / 6) || this.time < this._pt || this._lay) { this._pt = this.time; this._lay = false; this.paintLook(); }
    ctx.drawImage(this.dimmed(), fx - AX + (this.pose === 'shake' ? Math.round(Math.sin(this.time * 45)) : 0), fy - (this.ay ?? AY));   // Zusammenbruch: zittert
  }
  // Sprite abgedunkelt auf this.dim (main.js: Licht an der Stelle, 1 = hell). Statt ctx.filter (teuer, ~0,3 ms je Bild) eine Kopie,
  // die nur neu entsteht, wenn sich Bild oder Helligkeit aendern; schwarz mit source-atop = gleiche Wirkung wie brightness()
  dimmed() {
    const v = Math.round((this.dim ?? 1) * 20) / 20, t = this.tint && Math.max(...this.tint) - Math.min(...this.tint) > 0.1 ? this.tint : null;
    if (v >= 1 && !t) return this.sprite;
    const c = this._dc ??= document.createElement('canvas'), key = `${this._pt}|${this._lay}|${v}|${this.sprite.height}|${t?.key}`;
    if (c.key !== key) {
      Object.assign(c, { width: this.sprite.width, height: this.sprite.height, key });
      const g = c.getContext('2d');
      g.drawImage(this.sprite, 0, 0);
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(0,0,0,${1 - v})`; g.fillRect(0, 0, c.width, c.height);
      if (t) {   // farbiges Licht (Rotes Draussen): Figur in der Lampenfarbe, wie Moebel (office.js litObj)
        const m = Math.max(...t);
        g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgba(${t.map(x => Math.round(255 * x / m)).join(',')},0.85)`; g.fillRect(0, 0, c.width, c.height);
        g.globalCompositeOperation = 'destination-in'; g.drawImage(this.sprite, 0, 0);
      }
    }
    return c;
  }

  paintLook() {
    const look = OUTFITS[this.outfit] ?? OUTFITS.kittel;
    Object.assign(C, this.suited ? { ...HAZMAT, ...SUITS[this.hazmat?.() ?? this.suit ?? 'gelb'] } : { ...look.coat, ...(this.dead ? DEAD : HUMAN), ...look.body });   // Schutzanzug nur auf Expedition
    this.paintSprite();
  }

  // Liegt auf einem Bett (bed = Mitte, Kissen am Ende mit kleinerem x): stehende Figur von vorn, gedreht entlang der Bettachse
  // z: Hoehe der Liegeflaeche (Bett 12, Boden 2); flip: Kopf entlang -y statt -x (Leichen liegen mal so, mal so)
  drawLying(ctx, bed, z = 12, flip = false, rot = null) {   // rot: eigener Drehwinkel (geschleppte Leiche, main.js)
    const keep = { pose: this.pose, angle: this.angle };
    Object.assign(this, { pose: null, angle: Math.PI / 4 });
    if (!this._lay || this.time - this._pt >= 1 / 6 || this.time < this._pt) { this._pt = this.time; this._lay = true; this.paintLook(); }   // liegend: selten neu malen (Leichen nie), _lay: Bild ist das liegende
    Object.assign(this, keep);
    const c = toScreen(bed.x, bed.y, z);
    ctx.save();
    ctx.translate(Math.round(c.x), Math.round(c.y));
    ctx.rotate(rot ?? (flip ? Math.atan2(2, 1) : -Math.atan2(2, 1)));   // Kopf zeigt entlang -x (links oben) bzw. -y (rechts oben)
    ctx.drawImage(this.dimmed(), -AX, -AY + Math.round(22 * S));   // Koerpermitte auf die Bettmitte
    ctx.restore();
  }

  paintSprite() {
    const s = this.sctx;
    s.clearRect(0, 0, SW, this.sprite.height);
    const ay = this.ay ?? AY, tall = this.tall ?? 1;   // tall: Figur nur in der Hoehe gestreckt (Kapitaen, captain.js)
    const f = { x: Math.cos(this.angle), y: Math.sin(this.angle) };   // vorwaerts
    const r = { x: -f.y, y: f.x };                                     // rechts

    // Koerperpunkt (seitlich a, vorwaerts b, hoch c) -> Sprite-Pixel + Tiefe
    const P = (a, b, c) => {
      const wx = (a * r.x + b * f.x) * UNIT, wy = (a * r.y + b * f.y) * UNIT;
      return { x: AX + (wx - wy) * 16 * S, y: ay + (wx + wy) * 8 * S - c * S * tall, d: wx + wy };
    };
    const dot = (x, y, w, c) => { s.fillStyle = c; s.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w); };
    const line = (p, q, w, color) => {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(q.x - p.x), Math.abs(q.y - p.y))));
      for (let i = 0; i <= n; i++) dot(p.x + (q.x - p.x) * i / n, p.y + (q.y - p.y) * i / n, w, color(i / n));
    };
    const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    // Stoff nur ueber Licht: 4 Toene von links (Licht) nach rechts (Schatten); eine weiche Welle
    // im Ton deutet den Faltenwurf an, ohne gezeichnete Linien
    const TONES = [C.suitLight, C.suit, C.fold, C.suitDark];
    const cloth = (min, max) => (sx, sy) => {
      const u = (sx - min) / (max - min) + 0.09 * Math.sin(sx * 0.7 + sy * 0.22);
      return TONES[u < 0.16 ? 0 : u < 0.6 ? 1 : u < 0.82 ? 2 : 3];
    };
    // Arm/Bein als beleuchteter Stoffschlauch: Schatten rechts, Lichtkante links
    const shift = (p, dx) => ({ x: p.x + dx, y: p.y });
    const civil = !this.suited;
    const limb = (p, q, w, near, k = C) => {
      line(p, q, w, () => (near ? k.fold : k.suitDark));
      line(shift(p, -1), shift(q, -1), w - 2, () => (near ? k.suit : k.fold));
      if (near) line(shift(p, 1 - w / 2), shift(q, 1 - w / 2), 1, () => k.suitLight);
    };
    const look = OUTFITS[this.outfit] ?? OUTFITS.kittel, long = civil && look.long;
    const legCloth = civil ? look.pants : C;
    const coatHem = [];   // langer Kittel: Saum folgt den Oberschenkeln, damit die Beine beim Laufen nicht herausragen
    // Schlitz/Loch im Anzug: dunkler Kern mit Stoffrand, damit er als Oeffnung lesbar ist
    const slit = (p, q, w) => {
      line(p, q, w + 2, () => C.suitDark);
      line(p, q, w, () => C.slit);
    };

    const walk = this.walk, ph = this.phase, run = this.run, T = this.time;   // run: Sprint-Anteil 0..1
    // pose (staff.js): sit/sleep = sitzen, kneel = hocken, work = Haende arbeiten, eat/drink = Hand zum Mund, shake = Haende am Kopf
    // dead = tot am Boden gegen die Wand gesackt: Huefte am Boden, ein Bein lang, ein Knie hoch, Arme haengen, kein Atmen
    const pose = this.pose, dead = pose === 'dead', seated = dead || pose === 'sit' || pose === 'sleep' || pose === 'type' || pose === 'drive', crouch = pose === 'kneel', sleep = pose === 'sleep';
    const hipZ = dead ? 2 : seated ? 12 : crouch ? 11 : 19 + walk * (0.8 + 1.2 * run) * Math.abs(Math.cos(ph))   // beim Sprint staerker federn
      - (this.limp ? walk * (this.limp === true ? 2.2 : this.limp) * Math.max(0, Math.sin(ph)) : 0);   // verletzt: hinkt (Zahl = wie stark)
    const shoulderZ = dead ? hipZ + 11 : hipZ + 12 + (1 - walk) * Math.sin(T * (sleep ? 1.1 : 2.2)) * (sleep ? 1.2 : 0.6) - (sleep ? 1.5 : 0);   // Atmen (im Schlaf tief, zusammengesunken)
    const lean = dead ? -1.5 : walk * (1.2 + 2.4 * run) + (this.hunch ?? 0);                // beim Sprint nach vorn gebeugt; tot: Ruecken an der Wand
    const center = P(0, 0, hipZ).d;
    const parts = [];

    for (const side of [-1, 1]) {
      const p = ph + (side > 0 ? Math.PI : 0);
      // Bein: Oberschenkel schwingt, Knie knickt beim Nach-vorn-Schwingen ein
      let a = Math.sin(p) * this.swing * walk;
      let k = Math.max(0, Math.cos(p)) * (0.75 + 0.6 * run) * walk + 0.05;
      if (this.peg && side > 0) { k = 0.05; a *= 0.6; }   // Holzbein (captain.js): steif, schwingt kurz, nur der andere Fuss laeuft normal
      if (dead) { a = side > 0 ? 1.55 : 2.3; k = side > 0 ? 0.05 : 1.6; } else if (seated) { a = 1.3; k = 1.4; } else if (crouch) { a = 1.1; k = 2; }
      const hip = [side * 2.2, 0, hipZ], sp = side * (this.splay ?? 0);   // splay: Beine breitbeinig nach aussen (stilllife.js A-Sync)
      const knee = [hip[0] + sp * 0.5, Math.sin(a) * LEG, hipZ - Math.cos(a) * LEG];
      const ankle = [hip[0] + sp, knee[1] + Math.sin(a - k) * LEG, Math.max(1, knee[2] - Math.cos(a - k) * LEG)];
      const toe = [hip[0] + sp, ankle[1] + 2.5, ankle[2] - 0.5];
      const leg = [P(...hip), P(...knee), P(...ankle), P(...toe)];
      const legNear = (leg[1].d + leg[2].d) / 2 > center - 0.03;   // im Stand beide hell
      if (long) for (const b of [-1.8, 1.8]) coatHem.push(P(side * 3.6, Math.sin(a) * 7 + b, hipZ - Math.cos(a) * 7));
      const thigh = long ? lerp(leg[0], leg[1], 0.75) : leg[0];   // Oberschenkel unter dem Kittel nicht malen
      parts.push({
        depth: (leg[1].d + leg[2].d) / 2 - 0.01, draw: () => {
          const boot = legNear ? C.boot : C.bootDark;
          const hem = lerp(leg[1], leg[2], 0.78);
          if (this.peg && side > 0) { limb(thigh, leg[1], px(4), legNear, legCloth); return line(leg[1], leg[2], px(2.5), () => legNear ? '#6a4626' : '#4a301a'); }   // Holzbein ab dem Knie
          line(leg[2], leg[3], px(2.5), () => boot);                      // schmaler Stiefel
          line(hem, leg[2], px(3), () => boot);
          limb(thigh, leg[1], px(4), legNear, legCloth);                  // Hosenbein
          limb(leg[1], hem, px(3.5), legNear, legCloth);
          if (legNear && !civil) slit(P(hip[0] - 0.8, knee[1] + 1.5, knee[2] + 3), P(hip[0] + 0.8, knee[1] + 1.5, knee[2] + 3), 1);
        },
      });

      // Arm: schwingt gegen das Bein derselben Seite, Ellbogen leicht gebeugt
      let g = -Math.sin(p) * (0.4 + 0.45 * run) * walk + (1 - walk) * Math.sin(T * 1.3 + side) * 0.04;
      if (pose === 'work' || pose === 'type' || crouch) g = 0.9 + 0.25 * Math.sin(T * 12 + side * 2);
      else if (pose === 'eat' || pose === 'drink') g = side > 0 ? 1.6 + 0.6 * Math.max(0, Math.sin(T * 3)) : 0.15;
      else if (dead) g = 0.1;
      else if (seated) g = 0.45;
      else if (pose === 'shake') g = 2.5 + 0.15 * Math.sin(T * 30 + side);
      let out = 0;   // Arm seitlich vom Koerper weg (0 = haengt)
      if (this.flail) [g, out] = this.flail(side, T, g);   // eigene Armbewegung (captain.js)
      const torch = this.lamp && side > 0 && pose !== 'shake';   // Taschenlampe in der rechten Hand: Arm zeigt nach vorn
      if (torch) g = 1.15;
      const camcorder = this.handcam && side > 0 && pose !== 'shake' && !torch;   // Handkamera in der rechten Hand, nach vorn gehalten
      if (camcorder) g = 1.35;
      const hold = HOLD[this.prop], heavy = !!hold && !seated && !crouch;           // schwere Teile (props.js HOLD): beide Arme halten sie vor der Brust
      const grip = this.prop && this.prop !== 'moosleiche' && !hold && !seated && !crouch && side === carrySide(this);   // Klappmoebel, Kanister usw.: diese Hand haelt es an der Seite
      const free = side < 0 && !seated && !crouch && pose !== 'shake' && !heavy && !grip;
      const tapeEnd = free && !!this.tapeEnd;                     // haelt das Bandende: Band laeuft von der Hand zum Boden
      const reel = free && !tapeEnd && this.tape === 'hand';      // Klebeband-Abroller statt Koffer in der linken Hand
      const busy = tapeEnd || reel;
      const bot = free && !busy && this.rover === 'hand';                    // Rover wird getragen
      const kase = free && !busy && !bot && this.hasCase;           // Ausruestungskoffer in der linken Hand
      if (kase || busy || bot) g = 0.08 * Math.sin(p) * walk;   // haengt herunter, pendelt kaum
      const pad = this.pad ?? 0, sh = [side * (5.2 + pad), lean, shoulderZ - 1];   // pad: Schulterpolster (captain.js)
      let el = [side * (5.8 + pad + out * 6), lean + Math.sin(g) * 7, shoulderZ - 1 - Math.cos(g) * 7 * (1 - out * 0.4)];
      let ha = [side * (5.9 + pad + out * 11), el[1] + Math.sin(g + 0.35 + 0.9 * run) * 6, el[2] - Math.cos(g + 0.35 + 0.9 * run) * 6 * (1 - out * 0.5)];
      if (heavy) {   // Haende seitlich unter dem Teil (props.js drawCarried: Unterkante HOLD.z, gut 0.3 Kacheln vor ihm)
        ha = [side * 4.4, 6, hold.z];
        el = [side * 5.8, 2.5, hold.z - 1];
      } else if (grip) {   // Arm haengt gerade, die Hand umfasst das Teil (props.js drawCarried: 0.3 Kacheln zur Seite)
        ha = [side * 5.6, 0.5, CARRY_HAND];
        el = [side * 6, 0.3, CARRY_HAND + 7];
      }
      if (pose === 'drive') {   // Golfcart-Fahrer: beide Haende links/rechts am Lenkrad (cart.js: Mitte 7.8 vor ihm, Hoehe 19.5), drehen mit dem Einschlag
        const rot = (this.steer ?? 0) * 1.3;
        ha = [side * 2.6 * Math.cos(rot), 7.6, 19.5 - side * 2.6 * Math.sin(rot)];
        el = [side * 5.4, (sh[1] + ha[1]) / 2, (sh[2] + ha[2]) / 2 - 3];
      }
      const arm = [P(...sh), P(...el), P(...ha)];
      const armNear = (arm[1].d + arm[2].d) / 2 > center - 0.03;
      if (torch) {
        // leicht nach unten geneigt: Griff in der Faust, breiter Kopf vorn, Glas zeigt auf den Boden vor ihm
        const tip = [ha[0], ha[1] + 4.5, ha[2] - 0.6], head = [ha[0], ha[1] + 2.3, ha[2] - 0.2], end = [ha[0], ha[1] - 1.2, ha[2] + 0.3];
        const lens = P(...tip), neck = P(...head);
        const wx = (tip[0] * r.x + tip[1] * f.x) * UNIT, wy = (tip[0] * r.y + tip[1] * f.y) * UNIT;
        this.lampAt = { x: wx, y: wy, z: tip[2] };   // Glas relativ zur Figur, fuer den Lichtkegel (main.js)
        parts.push({ depth: P(...tip).d + 0.002, draw: () => {
          line(P(...end), neck, px(2), () => '#24242a');                    // Griff
          line(neck, lens, px(3.2), () => '#4a4a54');                       // Kopf
          line(shift(neck, -1), shift(lens, -1), 1, () => '#7a7a86');       // Lichtkante am Metall
          dot(lens.x, lens.y, px(3.2), '#8a8a94');                          // Rand
          dot(lens.x, lens.y, px(2.2), '#fffbe0');                          // leuchtendes Glas
        } });
      }
      if (camcorder) {
        // Camcorder auf der Faust: dunkler Koerper, Objektiv nach vorn; rotes Licht beim Filmen (camRec), weisser Blitz beim Foto (camFlash)
        const box = (a0, a1, b0, b1, z0, z1) => { const o = []; for (const a of [a0, a1]) for (const b of [b0, b1]) for (const z of [z0, z1]) o.push(P(ha[0] + a, ha[1] + b, ha[2] + z)); return hull(o); };
        const lens = P(ha[0], ha[1] + 4.2, ha[2] + 1.4), led = P(ha[0], ha[1] + 2.6, ha[2] + 3.4);
        const flash = performance.now() - (this.camFlash ?? -1e9) < 140, rec = this.camRec && performance.now() % 900 < 600;
        parts.push({ depth: P(ha[0], ha[1] + 4.2, ha[2]).d + 0.002, draw: () => {
          fillConvex(s, box(-1.6, 1.6, -2.2, 3.4, -0.4, 3), () => '#2c2c32');   // Gehaeuse
          fillConvex(s, box(-1, 1, 3.4, 4.4, 0.4, 2.4), () => '#18181c');       // Objektivring
          dot(lens.x, lens.y, px(1.6), flash ? '#ffffff' : '#5a7aa0');           // Glas
          if (flash) dot(lens.x, lens.y, px(6), 'rgba(255,255,240,0.55)');
          dot(led.x, led.y, px(1.3), rec ? '#ff2a2a' : '#4a1a1a');               // REC-Licht
        } });
      }
      if (kase) {
        // flacher Koffer unter der Faust, Schmalseite zum Bein
        const box = [];
        for (const a of [-1.7, 0]) for (const b of [-4.5, 4.5]) for (const z of [-1.5, -10]) box.push(P(ha[0] + a, ha[1] + b, ha[2] + z));
        const lid = [P(ha[0] - 0.9, ha[1] - 4.5, ha[2] - 1.5), P(ha[0] - 0.9, ha[1] + 4.5, ha[2] - 1.5)];
        parts.push({ depth: (arm[1].d + arm[2].d) / 2 + 0.0005, draw: () => {
          fillConvex(s, hull(box), () => '#17171b');                         // schwarzer Koffer
          line(...lid, 1, () => '#3c3c46');                                  // Kante oben
          line(P(ha[0] - 0.9, ha[1], ha[2] - 1.5), P(...ha), px(1), () => '#08080a');   // Griff
        } });
      }
      if (bot) {
        // Rover: beige Wanne auf dunklen Ketten, Kamerakopf oben
        const pts = (a0, a1, b0, b1, z0, z1) => { const o = []; for (const a of [a0, a1]) for (const b of [b0, b1]) for (const z of [z0, z1]) o.push(P(ha[0] + a, ha[1] + b, ha[2] + z)); return hull(o); };
        parts.push({ depth: (arm[1].d + arm[2].d) / 2 + 0.0005, draw: () => {
          fillConvex(s, pts(-3, 1, -3.5, 3.5, -9, -6), () => '#24241f');   // Ketten
          fillConvex(s, pts(-2.6, 0.6, -2.8, 2.8, -7, -3), () => '#bdb184');  // Wanne
          fillConvex(s, pts(-2.2, 0.2, -1.4, 1.4, -2.5, 0), () => '#d6cb9c'); // Kopf
        } });
      }
      if (tapeEnd) {
        const foot = P(ha[0] * 0.4, ha[1] - 1.5, 0.3);   // Band haengt aus der Faust schraeg zum Boden hinter ihm
        parts.push({ depth: (arm[1].d + arm[2].d) / 2 + 0.0005, draw: () => {
          line(P(...ha), foot, px(2.5), () => '#9c7a14');
          line(shift(P(...ha), -1), shift(foot, -1), px(1.5), () => '#ecc22a');
        } });
      }
      if (reel) {
        // rote Bandrolle hochkant neben dem Bein, schwarzer Halter mit Griff oben
        const disc = (a, rad) => Array.from({ length: 16 }, (_, i) => P(ha[0] + a, ha[1] + Math.cos(i / 8 * Math.PI) * rad, ha[2] - 5.5 + Math.sin(i / 8 * Math.PI) * rad));
        const holder = [];
        for (const a of [-1.8, -0.4]) for (const b of [-1.6, 1.6]) for (const z of [-1, -9.5]) holder.push(P(ha[0] + a, ha[1] + b, ha[2] + z));
        parts.push({ depth: (arm[1].d + arm[2].d) / 2 + 0.0005, draw: () => {
          fillConvex(s, hull([...disc(-0.6, 4.5), ...disc(0.4, 4.5)]), () => '#a8841a');   // gelbe Rolle (Mantel)
          fillConvex(s, hull(disc(-0.6, 4.5)), () => '#e2b628');                              // Seite im Licht
          fillConvex(s, hull(disc(-0.65, 1.6)), () => '#7a5e12');                             // Kern
          fillConvex(s, hull(holder), () => '#141418');                                         // Halter
        } });
      }
      parts.push({
        depth: (arm[1].d + arm[2].d) / 2 + 0.001, draw: () => {
          const glove = armNear ? C.glove : C.gloveDark;
          const cuff = lerp(arm[1], arm[2], 0.72);
          line(cuff, arm[2], px(2), () => glove);                       // schlanker Handschuh
          dot(arm[2].x, arm[2].y + px(1), px(2), glove);
          if (armNear) {                                                   // Kontur trennt Aermel vom Rumpf
            line(lerp(arm[0], arm[1], 0.3), arm[1], px(3) + 2, () => C.edge);
            line(arm[1], cuff, px(3) + 2, () => C.edge);
          }
          limb(arm[0], arm[1], px(3), armNear, civil && look.sleeve || C);   // Aermel
          limb(arm[1], cuff, px(3), armNear, civil && look.sleeve || C);
        },
      });
    }

    // Rumpf: Huelle aus Huefte und Schultern (mit Tiefe), Licht links, Schatten rechts, Guertel
    const torsoPts = [], fitted = civil && !long;   // Sakko/Overall: schmaler, zur Huefte hin schlanker statt kastenfoermig
    for (const a of [-1, 1]) for (const b of fitted ? [-1.7, 1.7] : [-2.4, 2.4]) {
      if (fitted) torsoPts.push(P(a * 2.8, b, hipZ - 1), P(a * 4.5, lean + b * 1.2, shoulderZ));
      else torsoPts.push(P(a * 3.6, b, hipZ - 3), P(a * 4.8, lean + b, shoulderZ + 1));   // locker sitzend
    }
    const shape = hull([...torsoPts, ...coatHem]);
    const span = pts => [Math.min(...pts.map(p => p.x)), Math.max(...pts.map(p => p.x))];
    parts.push({ depth: center, draw: () => fillConvex(s, shape, cloth(...span(shape))) });

    // Schlitze/Taschen nur vorne
    const front = P(0, 3, hipZ).d > center;
    const toward = (f.x + f.y) / Math.SQRT2;   // Blick zur Kamera (+1) / weg (-1)
    const fz = (a, z) => P(a, lean * (z - hipZ) / 12 + 2.5, z);
    if (civil && look.shirt && toward > 0.3) parts.push({   // offener Kittel / Sakko: Hemd mit Krawatte
      depth: center + 0.0005, draw: () => {
        line(fz(0, shoulderZ), fz(0, hipZ + 2), px(3), () => look.shirt);
        line(fz(0, shoulderZ - 0.5), fz(0, hipZ + 3), px(1), () => look.tie);
      },
    });
    if (!civil && toward > 0.3) parts.push({        // seitlich waeren sie nur ein gestauchter Strich
      depth: center + 0.0005, draw: () => {
        slit(fz(-3.2, shoulderZ - 1.5), fz(-1.8, shoulderZ - 3), 1);       // schraeger Schlitz oben
        slit(fz(-2, hipZ + 7), fz(-2, hipZ + 5.8), 2);                       // zwei Loecher links
        slit(fz(-2, hipZ + 3.8), fz(-2, hipZ + 2.8), 2);
        slit(fz(2.6, hipZ + 6.5), fz(2.6, hipZ + 5.8), 2);                   // zwei kleine rechts
        slit(fz(2.9, hipZ + 4), fz(2.9, hipZ + 3.4), 2);
        slit(fz(3.5, shoulderZ - 3), fz(2.9, shoulderZ - 4), 1);
      },
    });

    // Buckel auf dem Ruecken (Atemgeraet unter dem Anzug) mit Warndreieck, Naht und Luftloechern.
    // Zeigt der Ruecken zur Kamera, wird er nach Armen und Kapuze gemalt, sonst ganz hinten.
    const L = (a, b, z) => P(a, b + lean * (z - hipZ) / 12, z);   // neigt sich wie der Rumpf (Sprint)
    const hump = hull([-1, 1].flatMap(a => [
      L(a * 2.6, -0.8, hipZ + 1), L(a * 3.8, -4.8, hipZ + 4), L(a * 3.8, -5.4, shoulderZ - 3),
      L(a * 3, -4.8, shoulderZ + 0.5), L(a * 2, -0.8, shoulderZ + 3)]));
    const bk = (a, z) => L(a * 0.85, -4.4, z);   // knapp in der Buckelflaeche, damit nichts ueber den Rand ragt
    // Warndreieck in Bildschirm-Massen um seinen Mittelpunkt, nur leicht gestaucht – so bleibt es
    // auch schraeg von hinten lesbar statt zu Pixelbrei zu werden
    const tc = L(0, -3.2, shoulderZ - 4.4), hw = 2.6 * S * Math.max(0.75, -toward);
    const apex = { x: tc.x, y: tc.y - 2.6 * S };   // hier endet die Rueckennaht
    const drawHump = () => {
      fillConvex(s, hump, cloth(...span(hump)));
      if (toward > -0.5) return;
      const t = [apex, { x: tc.x - hw, y: tc.y + 2.2 * S }, { x: tc.x + hw, y: tc.y + 2.2 * S }];
      t.forEach((p, i) => line(p, t[(i + 1) % 3], 1, () => C.slit));
      const m = lerp(t[0], lerp(t[1], t[2], 0.5), 0.6);
      dot(m.x, m.y, 2, C.slit);                                                         // Ausrufezeichen
      if (toward > -0.85) return;                                                       // schraeg nur das Dreieck
      for (const a of [-2.4, 2.4]) {                                                   // Luftloecher
        slit(bk(a, hipZ + 7), bk(a, hipZ + 6.4), 1);
        slit(bk(a * 1.1, hipZ + 4.6), bk(a * 1.1, hipZ + 4), 1);
      }
    };
    // direkt vor dem Rumpf einsortiert: der hintere Arm liegt dahinter, der vordere davor
    if (front && !civil) parts.push({ depth: center - 0.0001, draw: drawHump });

    this.dress?.({ parts, P, line, center, hipZ, shoulderZ, lean, f });   // Zusatzkleidung (captain.js)
    parts.sort((a, b) => a.depth - b.depth).forEach(p => p.draw());

    if (civil) {                                     // Hals + kahler Kopf ohne Gesicht, kurze Haare
      const H = this.dead ? DEAD : HUMAN, head = dead ? P(1, lean + 2.2, shoulderZ + 4) : P(0, lean + 0.3, shoulderZ + 6);   // tot: Kopf nach vorn und zur Seite gesackt
      if (look.neck !== false) line(P(0, lean, shoulderZ), dead ? P(0.6, lean + 1.4, shoulderZ + 2) : P(0, lean + 0.3, shoulderZ + 3), px(2.5), () => look.neck ?? H.skinDark);   // look.neck: z.B. Still Life ohne Hautfarbe
      this.paintBare(s, head, f, H);
      if (this.headlamp) this.paintHeadlamp(s, head, f);
      this.outline();
      if (this.moss) this.mossify();
      return;
    }
    // Hals + Kopf (immer oben auf)
    const head = this.headAt?.(P, lean, shoulderZ) ?? P(0, lean + 0.4, shoulderZ + 7);   // headAt: verrutschte Kapuze (stilllife.js A-Sync)
    // Kapuze faellt wie ein Umhang schraeg auf die Schultern
    const cape = hull([-1, 1].flatMap(a => [-2.2, 2.2].flatMap(b => [
      P(a * 2.6, lean + b * 0.8, shoulderZ + 4.5), P(a * 5.2, lean + b, shoulderZ - 1.5)])));
    fillConvex(s, cape, cloth(...span(cape)));
    if (!front) drawHump();
    this.paintHead(s, head, f, cloth);
    // Rueckennaht als ein durchgehender Strich: Kapuzenspitze -> Spitze des Warndreiecks
    if (toward < -0.35) line({ x: Math.round(head.x), y: Math.round(head.y - 5 * S) }, apex, 1, () => C.slit);
    this.outline();
  }

  // Grosse, oben spitz zulaufende Kapuze; die dunkle Maskenoeffnung (Schutzbrille + Filter
  // darin) wandert mit der Blickrichtung
  paintHead(s, head, f, cloth) {
    const side = (f.x - f.y) / Math.SQRT2;      // Blick nach rechts (+1) / links (-1) auf dem Bildschirm
    const toward = (f.x + f.y) / Math.SQRT2;    // Blick zur Kamera (+1) / weg (-1)
    const cx = Math.round(head.x), cy = Math.round(head.y);
    const RX = 5.4 * S - 1, RY = 6.6 * S, faceX = side * (3 * S + 1);                         // seitlich bis an den Rand
    const tone = cloth(cx - RX, cx + RX);
    const hx = (2.2 + 2 * Math.max(0, toward)) * S, hy = 4.6 * S, hcy = (this.droop ? 2.2 : 0.9) * S;     // Visier fast ueber die ganze Front; droop: A-Sync, Kopf haengt, Visier tiefer und leer
    const g = 1.1 * S * Math.max(0.2, toward);                                         // Brillenabstand
    const inHood = (ox, oy) => {
      const w = RX * (oy < 0 ? 1 - 0.28 * (oy / RY) ** 2 : 1);                       // oben spitz (Kapuze), Platz fuers Visier
      const k = oy < 0 ? 2.6 : 4;                                                       // unten kastenfoermig
      return Math.abs(ox / w) ** k + Math.abs(oy / RY) ** k <= 1 && oy >= 2 - RY;      // obere Spitzenreihen weg
    };
    for (let oy = Math.floor(-RY); oy <= RY; oy++) for (let ox = Math.floor(-RX); ox <= RX; ox++) {
      if (!inHood(ox, oy)) continue;
      const e = ((ox - faceX) / hx) ** 6 + ((oy - hcy) / hy) ** 6;                    // fast rechteckig
      let c;
      if (toward > -0.35 && e <= 1) {
        const ring = r => r > 0.55 * S && r < 1.25 * S;
        if (this.droop) c = C.hole;
        else if (toward > 0 && (ring(Math.hypot(ox - faceX + g, oy)) || ring(Math.hypot(ox - faceX - g, oy)))) c = C.goggle;
        else if (toward > -0.1 && Math.abs(ox - faceX) < 0.9 * S && oy > 2 * S && oy < 3.6 * S) c = C.filter;
        else c = C.hole;
      }
      else c = tone(cx + ox, cy + oy);
      s.fillStyle = c;
      s.fillRect(cx + ox + Math.round(oy * (this.tilt ?? 0)), cy + oy, 1, 1);   // tilt: Kapuze schraeg (A-Sync)
    }
  }

  // Kopf ohne Gesicht: Hautoval, Haare oben und auf der abgewandten Seite (von hinten fast nur Haare)
  paintBare(s, head, f, H = HUMAN) {
    const side = (f.x - f.y) / Math.SQRT2, toward = (f.x + f.y) / Math.SQRT2;
    const cx = Math.round(head.x), cy = Math.round(head.y), RX = 3.4 * S, RY = 4.2 * S;
    for (let oy = Math.floor(-RY); oy <= RY; oy++) for (let ox = Math.floor(-RX); ox <= RX; ox++) {
      if ((ox / RX) ** 2 + (oy / RY) ** 2 > 1) continue;
      const hair = oy < -0.3 * RY || (toward < -0.35 && oy < 0.5 * RY) || (ox * side < -0.35 * RX * Math.abs(side) && oy < 0.2 * RY);
      s.fillStyle = hair ? H.hair : ox > 0.4 * RX ? H.skinDark : H.skin;
      s.fillRect(cx + ox, cy + oy, 1, 1);
    }
  }
  // Stirnlampe: gelbes Band um den Kopf, vorn die Lampe (nur wenn das Gesicht nicht ganz abgewandt ist)
  paintHeadlamp(s, head, f) {
    const side = (f.x - f.y) / Math.SQRT2, toward = (f.x + f.y) / Math.SQRT2;
    const cx = Math.round(head.x), y = Math.round(head.y - 1.6 * S), RX = Math.round(3.4 * S);
    s.fillStyle = '#c9a63a'; s.fillRect(cx - RX, y, 2 * RX + 1, Math.round(1.2 * S));
    if (toward < -0.3) return;
    s.fillStyle = '#3a3426'; s.fillRect(Math.round(cx + side * 2 * S - 1.5 * S), y - 1, Math.round(3 * S), Math.round(2.2 * S));
    s.fillStyle = '#f2ecc8'; s.fillRect(Math.round(cx + side * 2 * S - 0.8 * S), y, Math.round(1.6 * S), Math.round(1.2 * S));
  }
  // Bewuchs ueber die fertige Figur: klumpige, roetlich-dunkle Flecken, unten dichter (fester Zufall je Sprite-Pixel)
  mossify() {
    const SH = this.sprite.height, img = this.sctx.getImageData(0, 0, SW, SH), d = img.data;   // SH je Figur (Kapitaen hoeher)
    const h = (x, y) => { let n = (x * 374761393 + y * 668265263) | 0; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
    for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
      const i = (y * SW + x) * 4;
      if (!d[i + 3] || (d[i] === 0x17 && d[i + 1] === 0x12)) continue;   // leer oder Umriss
      const v = 0.55 * h(x >> 1, y >> 1) + 0.45 * h(x >> 3, y >> 3) - 0.35 * y / SH;
      if (v > 0.26) continue;
      const c = MOSS[Math.floor(h(x, y) * MOSS.length)];
      d.set([parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)], i);
    }
    this.sctx.putImageData(img, 0, 0);
  }

  // Dunkler 1-Pixel-Umriss um alles, was gemalt wurde
  outline() {
    const SH = this.sprite.height, img = this.sctx.getImageData(0, 0, SW, SH);   // SH je Figur (Kapitaen hoeher)
    const a = i => img.data[i * 4 + 3];
    const edge = [];
    for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
      const i = y * SW + x;
      if (a(i)) continue;
      if ((x > 0 && a(i - 1)) || (x < SW - 1 && a(i + 1)) ||
          (y > 0 && a(i - SW)) || (y < SH - 1 && a(i + SW))) edge.push(i);
    }
    for (const i of edge) img.data.set([0x17, 0x12, 0x1d, 255], i * 4); // #17121d
    this.sctx.putImageData(img, 0, 0);
  }
}
