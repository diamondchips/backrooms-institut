// Klapptisch-PC: alter Desktop im 90er-Stil (graue Fenster, Taskleiste, Wiese als Hintergrund), solange jemand davor sitzt (main.js sitDown).
// Apps: Rover (ersetzt die alte Handkonsole: verbindet mit einem abgesetzten Rover, main.js roverLink) und Terminal.
// Schliessen (Ausschalten, Esc) = er steht wieder auf.
import { company, clock } from './company.js';
import { NEEDS } from './staff.js';
import { icon, iconURL } from './icons.js';
import { drawProp } from './props.js';
import { toScreen } from './iso.js';

let el = null, user = null, timer = 0;
export const pcUser = () => user;

// Hintergrundbild in grobem Pixel-Look: gestufter Himmel mit Raster-Uebergaengen, Pixelwolken, zwei Wiesenhuegel (einmal gemalt, hochskaliert)
let wall = null;
function wallpaper() {
  if (wall) return wall;
  const W = 128, H = 80, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d');
  const px = (x, y, col) => { g.fillStyle = col; g.fillRect(x, y, 1, 1); };
  const SKY = ['#2f62b8', '#3d74cc', '#4f88dc', '#66a0e8', '#82b6f0', '#a2ccf6'];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {   // Baender je 9 Zeilen, an der Kante im Schachbrett gemischt
    const b = Math.min(SKY.length - 1, Math.floor(y / 9)), edge = y % 9 === 8 && (x + y) % 2 === 0;
    px(x, y, SKY[Math.min(SKY.length - 1, b + (edge ? 1 : 0))]);
  }
  for (const [cx, cy, w] of [[86, 14, 14], [98, 11, 9], [30, 22, 10], [38, 20, 6]]) for (let y = -2; y <= 2; y++) for (let x = -w; x <= w; x++)   // Wolken
    if ((x / w) ** 2 + (y / 2.6) ** 2 < 1) px(cx + x, cy + y, y > 0 ? '#dfe8f4' : '#ffffff');
  const hill = (top, light, dark, rim) => { for (let x = 0; x < W; x++) { const t = Math.round(top(x)); for (let y = t; y < H; y++) px(x, y, y === t ? rim : y < t + 3 ? light : (x + y) % 7 === 0 ? light : dark); } };
  hill(x => 52 - 12 * Math.exp(-(((x - 96) / 34) ** 2)), '#64b043', '#4f9a35', '#7cc455');   // hinterer Huegel rechts
  hill(x => 62 - 16 * Math.exp(-(((x - 28) / 40) ** 2)), '#4f9a35', '#3c8228', '#6ab846');   // vorderer Huegel links
  return wall = c.toDataURL();
}

export function closePC() {
  if (user) company.roverLink?.(user, false);
  if (el) company.camOff?.();
  clearInterval(timer);
  el?.remove(); el = null; user = null;
  document.body.classList.remove('pc-mini');
}

// Produktfoto fuer den Shop: das Moebel selbst, isometrisch auf kleinem Canvas (Welt (0,0) = Bildmitte unten)
const photos = {};
function photo(kind) {
  if (photos[kind]) return photos[kind];
  const c = Object.assign(document.createElement('canvas'), { width: 72, height: 60 }), g = c.getContext('2d');
  const o = toScreen(0, 0);
  g.translate(36 - o.x, 50 - o.y);
  drawProp(g, { kind, x: 0, y: 0, angle: 0.5, up: kind === 'stuhl' || kind === 'tisch' }, false);
  return photos[kind] = c.toDataURL();
}

// e = wer am Klapptisch-PC sitzt; ohne e = Schreibtisch-PC der Leitung (kein Rover, dafuer Einkaufen)
export function openPC(e, where) {
  closePC();
  user = e;
  el = document.createElement('div');
  el.id = 'pc';
  const apps = [e && ['rover', 'rover', 'Rover'], ['cams', 'kamera', 'Kameras'], ['term', 'verwaltung', 'Terminal'], !e && ['shop', 'shop', 'Einkaufen']].filter(Boolean);
  el.innerHTML = `<div class="desk">
      ${apps.map(([id, ic, name]) => `<button class="dico" data-app="${id}">${icon(ic)}<span>${name}</span></button>`).join('')}
      <div class="smenu" hidden><b>INSTITUT&nbsp;OS</b><div>${apps.map(([id, ic, name]) => `<button data-app="${id}">${icon(ic)} ${name}</button>`).join('')}<hr><button data-off>Ausschalten</button></div></div>
    </div>
    <div class="tbar"><button class="sbtn">▣ Start</button><span class="tasks"></span><span class="clock"></span></div>`;
  document.body.append(el);
  const desk = el.querySelector('.desk'), menu = el.querySelector('.smenu'), tasks = el.querySelector('.tasks');
  desk.style.backgroundImage = `url(${wallpaper()})`;
  const wins = {};

  // Fenster: grau, blaue Titelleiste, ✕; je App nur eins
  const win = (id, title, body) => {
    if (wins[id]) return wins[id];
    const w = document.createElement('div');
    w.className = 'w9';
    Object.assign(w.style, { left: `${80 + Object.keys(wins).length * 26}px`, top: `${10 + Object.keys(wins).length * 22}px` });   // versetzt, damit keins das andere ganz verdeckt
    w.innerHTML = `<div class="w9-bar"><span>${title}</span><button>✕</button></div><div class="w9-body">${body}</div>`;
    const tab = Object.assign(document.createElement('button'), { textContent: title });
    w.querySelector('.w9-bar button').onclick = () => { w.remove(); tab.remove(); delete wins[id]; w.onclose?.(); };
    tab.onclick = () => desk.append(w);   // nach vorn
    desk.append(w); tasks.append(tab);
    return wins[id] = w;
  };

  const APPS = {
    rover() {
      const w = win('rover', 'Rover-Fernsteuerung', `<div class="rv">${icon('rover', 'big')}<p class="rv-st"></p><button class="rv-go"></button><p class="rv-tip">Verbunden: Klick in die Welt = Rover fährt dorthin. Du siehst nur, was seine Kamera sieht.</p></div>`);
      const st = w.querySelector('.rv-st'), go = w.querySelector('.rv-go');
      const on = () => company.roverState(e).startsWith('Verbunden');
      const show = () => { st.textContent = company.roverState(e); go.textContent = on() ? 'Trennen' : 'Verbinden'; go.disabled = !on() && !company.roverState(e).startsWith('Rover bereit'); };
      go.onclick = () => { company.roverLink(e, !on()); show(); };
      w.onclose = () => company.roverLink(e, false);
      w.show = show;
      show();
    },
    cams() {   // alle aufgestellten Tripod-Kameras, egal in welchem Teil: Ansehen = Bild der Kamera (main.js camView)
      const w = win('cams', 'Tripod-Kameras', '<div class="cams"></div><p class="rv-tip">Ansehen: Bild der Kamera – sie sieht weit nach vorn, nichts dahinter.</p>');
      const list = w.querySelector('.cams');
      let last = '';
      w.show = () => {
        const cams = company.camList(), key = JSON.stringify(cams);
        if (key === last) return;   // nur neu bauen, wenn sich etwas geaendert hat (sonst gehen Klicks verloren)
        last = key;
        list.innerHTML = cams.length ? cams.map((c, i) => `<div class="cam${c.on ? ' on' : ''}">${icon('kamera')} <b>${c.name}</b> <span>${c.part}</span><button data-cam="${i}">${c.on ? 'Trennen' : 'Ansehen'}</button></div>`).join('')
          : '<p>Keine Kamera aufgestellt. Erkunder bringen sie per Antrag mit und stellen sie in den Backrooms auf.</p>';
      };
      list.onclick = ev => {
        const b = ev.target.closest('[data-cam]');
        if (!b) return;
        if (company.camList()[b.dataset.cam].on) company.camOff(); else company.camView(e, +b.dataset.cam);
        last = ''; w.show();
      };
      w.onclose = () => company.camOff();
      w.show();
    },
    term() {
      const w = win('term', 'Terminal', '<pre class="pc-out"></pre><label class="pc-in">&gt; <input type="text" spellcheck="false" autocomplete="off"></label>');
      const out = w.querySelector('.pc-out'), inp = w.querySelector('input');
      if (out.textContent) return inp.focus();
      const say = s => { out.textContent += s + '\n'; out.scrollTop = out.scrollHeight; };
      const CMDS = {
        hilfe: () => 'Befehle: HILFE, STATUS, TAG, CLS',
        status: () => !e ? `Kasse: ${Math.floor(company.money)} $` : `${e.name}\n` + Object.entries(NEEDS).map(([k, n]) => `  ${n.name.padEnd(8)} ${String(Math.round(e.needs[k] * 100)).padStart(3)} %`).join('\n'),
        tag: () => `Tag ${company.day}`,
        cls: () => { out.textContent = ''; return null; },
      };
      say(`INSTITUT-TERMINAL\nAngemeldet: ${e?.name ?? 'Leitung'}\nStandort:   ${where}\n\nTippe HILFE für Befehle.\n`);
      inp.onkeydown = ev => {
        if (ev.key !== 'Enter') return;
        const c = inp.value.trim().toLowerCase();
        inp.value = '';
        if (!c) return;
        say('> ' + c.toUpperCase());
        const r = CMDS[c] ? CMDS[c]() : `Unbekannter Befehl: ${c.toUpperCase()}`;
        if (r) say(r);
      };
      setTimeout(() => inp.focus());
    },
    shop() {   // Browserfenster mit zwei Shops (Lesezeichen): LagerKauf = Moebel/Geraete ins Lager, Expedix = Koffer-Ausruestung (company.gear)
      const SITES = {
        lager: { url: 'http://www.lagerkauf.net/institut', logo: 'Lager<i>Kauf</i>', claim: 'Alles für Institut &amp; Außeneinsatz · Lieferung frei Lager', foot: '© LagerKauf Versand · Bestellung wird sofort ins Lager geliefert' },
        gear: { url: 'http://www.expedix-ausruestung.de/shop', logo: 'EXPEDIX<i>·</i>', claim: 'Ausrüstung für Erkunder &amp; Techniker · geprüft bis Stufe III', foot: '© Expedix Ausrüstung · Lieferung in den Ausrüstungsraum' },
      };
      const w = win('shop', 'Netzfinder', `<div class="nav"><button disabled>◀</button><button disabled>▶</button><span class="url"></span></div>
        <div class="marks">Lesezeichen: <button data-site="lager">LagerKauf</button><button data-site="gear">Expedix Ausrüstung</button></div><div class="web"></div>`);
      w.classList.add('wide');
      const web = w.querySelector('.web');
      const pic = k => k === 'golfcart' ? iconURL('cart') : ['lampe', 'tape', 'rover', 'handkamera'].includes(k) ? iconURL(k) : photo(k);
      const open = site => {
        const s = SITES[site];
        w.site = site; web.className = `web ${site}`; web.scrollTop = 0;
        w.querySelector('.url').textContent = s.url;
        w.querySelectorAll('[data-site]').forEach(b => b.classList.toggle('on', b.dataset.site === site));
        web.innerHTML = `<header><b>${s.logo}</b><span>${s.claim}</span><em class="cash"></em></header>
          <div class="grid">${company.shopList(site).map(p => `<div class="prod"><img src="${pic(p.k)}" alt=""><b>${p.text}</b><small>${p.desc}</small><span class="have"></span><span class="price">${p.cost} $</span><button data-buy="${p.k}">In den Warenkorb</button></div>`).join('')}</div>
          <footer>${s.foot}</footer>`;
        w.show();
      };
      w.onclick = ev => {
        const b = ev.target.closest('[data-buy], [data-site]');
        if (b?.dataset.site) open(b.dataset.site);
        else if (b) { company.buy(b.dataset.buy); w.show(); }
      };
      w.show = () => {
        web.querySelector('.cash').textContent = `Konto: ${Math.floor(company.money)} $`;
        const list = company.shopList(w.site);
        web.querySelectorAll('.prod').forEach((el, i) => { el.querySelector('.have').textContent = `Vorhanden: ${list[i].have}`; el.querySelector('button').disabled = company.money < list[i].cost; });
      };
      open('lager');
    },
  };

  el.onclick = ev => {
    const app = ev.target.closest('[data-app]')?.dataset.app;
    if (ev.target.closest('[data-off]')) return closePC();
    if (ev.target.closest('.sbtn')) { menu.hidden = !menu.hidden; return; }
    menu.hidden = true;
    if (app) APPS[app]();
    setTimeout(tick);   // verbunden/getrennt: gleich gross/klein
  };
  el.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Escape') closePC(); };   // Tippen steuert nicht das Spiel
  el.onmousedown = ev => ev.stopPropagation();
  const tick = () => {
    el.querySelector('.clock').textContent = clock(); wins.rover?.show(); wins.cams?.show(); wins.shop?.show();
    const mini = (e && company.roverState(e).startsWith('Verbunden')) || company.camList().some(c => c.on);   // Bild ansehen: PC klein in die Ecke
    el.classList.toggle('mini', mini);
    document.body.classList.toggle('pc-mini', mini);   // Schreibtisch ausblenden, sonst verdeckt er das Kamerabild
  };
  tick();
  timer = setInterval(tick, 500);
}
