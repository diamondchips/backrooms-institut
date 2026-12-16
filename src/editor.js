// Kachel-Editor: Backrooms-Karte von oben zeichnen (Wand/Boden/Portal), als Bild oder Text an Claude schicken.
// Zeichnung bleibt in localStorage. Text: '#' Wand, '.' Boden, '_' nichts (Radierer), 'o' Lampe, 'B' Bacteria, 'L' ueberwachsene Leiche, 'T' Portal, 'A' Ausgang (+ Zeilen "@x,y Ziel"). Zelle Ausgang = 'A:Zielkarte'.
import { MAIN, MAIN_NAME, MAPS_KEY, LAMP, lampLight, gridToMap, mapToGrid, mapToText } from './brmap.js';

const KEY = 'tileEditor', MAX_W = 300, MAX_H = 300;   // Editor darf groesser sein als das Spiel (Backrooms dort max. 60 x 48)
const COL = { '#': '#c9b94e', '.': '#5a5233', o: '#5a5233', B: '#5a5233', L: '#5a5233', _: '#07070a', T: '#4a4e52', A: '#0c0a04' };

function load() {
  try { const g = JSON.parse(localStorage.getItem(KEY)); if (g?.length) return g; } catch { /* kaputt: neu anfangen */ }
  // Start: aktuelle feste Backrooms-Karte
  return mapToGrid(MAIN);   // im Spiel ist T verschoben (office.js), hier die Editor-Fassung
}

export function openEditor() {
  let g = load(), mat = '#', mode = 'pen', down = 0, lightView = false;   // mat = Material, mode = Werkzeug, lightView = Helligkeit zeigen
  const el = document.createElement('div');
  el.id = 'editor';
  el.innerHTML = `<div class="menu-box ed-box">
    <h4>Kachel-Editor <small>Links = Material · Rechts = Boden · Mausrad = Zoom · Mitte oder Shift + Ziehen = Kamera · Strg/Alt + Z/Y = zurück/vor</small></h4>
    <div class="ed-bar">
      <button data-a="undo" title="Rückgängig (Strg/Alt + Z)">←</button><button data-a="redo" title="Wiederholen (Strg/Alt + Y)">→</button>
      <span class="small">Werkzeug</span><button data-w="pen" class="on">Pinsel</button><button data-w="line">Linie</button><button data-w="rect">Viereck</button><button data-w="fill">Eimer</button><button data-w="sel" title="Viereck aufziehen, dann darin ziehen = verschieben">Auswahl</button><button data-a="ccopy" title="Auswahl kopieren (Strg + C)">Kopieren</button><button data-a="paste" title="An der Maus einfügen (Strg + V)">Einfügen</button>
      <span class="small">Material</span><button data-t="#" class="on">Wand</button><button data-t=".">Boden</button><button data-t="_" title="Radiert Kacheln weg: dort ist im Spiel nichts (schwarz, niemand kann hin).">Radierer</button><button data-t="o" title="Deckenlampe über einem Boden. Hat eine Karte Lampen, leuchten im Spiel nur sie (Wände und Boden).">Lampe</button><button data-a="light" title="Zeigt, wie hell es im Spiel wird und wie weit jede Lampe reicht.">Licht</button><button data-t="B" title="Nest einer Lebensform (zufällige Art): sie steht eingeklappt darin und wacht auf, wenn jemand näher als 7 Felder kommt. Ringsum wächst Bewuchs. Großes Wesen, das jeden tötet, den es sieht.">Bacteria</button><button data-t="L" title="Überwachsene Leiche: direkt an eine Wand setzen (oben oder links davon). Boden und Wände drumherum sind überwachsen; man kann sie fotografieren und wegschleppen.">Leiche</button><button data-t="T">Portal</button><button data-t="A" title="Dunkler Durchgang in einer Wand zu einer anderen gespeicherten Karte (Ziel im Feld daneben).">Ausgang</button><input type="text" name="eto" list="ed-maps" placeholder="Ziel-Karte des Ausgangs" maxlength="30" title="Wohin der Ausgang führt: Name einer gespeicherten Karte (zurück zur Hauptkarte: main chambre)"><datalist id="ed-maps"></datalist>
      <label class="small">Breite <input type="number" name="ew" min="5" max="${MAX_W}"></label>
      <label class="small">Höhe <input type="number" name="eh" min="5" max="${MAX_H}"></label>
      <button data-a="fill">Alles Boden</button><button data-a="copy">Als Text kopieren</button><button data-a="close">Schließen</button>
    </div>
    <div class="ed-bar">
      <input type="text" name="ename" placeholder="Name der Map" maxlength="30"><button data-a="save">Speichern</button>
      <select name="elist"></select><button data-a="load">Laden</button><button data-a="over" title="Gewählte Map über die aktuelle Karte legen, Größe bleibt">Drüber laden</button>
    </div>
    <canvas></canvas><p class="small ed-msg"></p></div>`;
  document.body.append(el);
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d'), msg = el.querySelector('.ed-msg');
  const [iw, ih] = ['ew', 'eh'].map(n => el.querySelector(`[name=${n}]`));

  const save = () => localStorage.setItem(KEY, JSON.stringify(g));
  // Verlauf: Kopie der Karte vor jeder Aenderung
  const past = [], future = [], snap = () => g.map(r => [...r]);
  const remember = () => { past.push(snap()); if (past.length > 100) past.shift(); future.length = 0; };
  const step = (from, to) => { if (!from.length) return; to.push(snap()); g = from.pop(); sel = null; save(); draw(); };
  const undo = () => step(past, future), redo = () => step(future, past);
  // Auswahl {x0,y0,x1,y1, under?}; under = Karte vor dem Einfuegen (eingefuegtes Stueck schwebt, darunter bleibt alles)
  let sel = null, selStart = null, mv = null, clip = null, hover = null;
  // Benannte Maps: { name: Raster } in localStorage
  const iname = el.querySelector('[name=ename]'), list = el.querySelector('[name=elist]'), ito = el.querySelector('[name=eto]');
  const maps = () => { try { return JSON.parse(localStorage.getItem(MAPS_KEY)) ?? {}; } catch { return {}; } };
  const fillList = () => {
    const names = Object.keys(maps()).sort();
    list.innerHTML = names.length ? names.map(n => `<option>${n.replace(/</g, '&lt;')}</option>`).join('') : '<option value="">– keine gespeichert –</option>';
    el.querySelector('#ed-maps').innerHTML = [...new Set([MAIN_NAME, ...names])].map(n => `<option value="${n.replace(/"/g, '&quot;').replace(/</g, '&lt;')}">`).join('');   // Vorschlaege fuers Ziel-Feld
  };
  fillList();
  // Kamera: z = Pixel pro Kachel, (ox, oy) = wo Kachel 0,0 auf der Leinwand liegt
  let z = 16, ox = 0, oy = 0;
  const fit = () => {
    cv.width = Math.floor(innerWidth * 0.9); cv.height = Math.floor(innerHeight * 0.7);
    z = Math.max(2, Math.min(32, Math.min(cv.width / (g[0].length + 2), cv.height / (g.length + 2))));
    ox = (cv.width - g[0].length * z) / 2; oy = (cv.height - g.length * z) / 2;
  };
  function draw() {
    const w = g[0].length, h = g.length, W = cv.width, H = cv.height;
    iw.value = w; ih.value = h;
    ctx.fillStyle = '#16151f'; ctx.fillRect(0, 0, W, H);
    const x0 = Math.max(0, Math.floor(-ox / z)), x1 = Math.min(w, Math.ceil((W - ox) / z));   // nur Sichtbares zeichnen
    const y0 = Math.max(0, Math.floor(-oy / z)), y1 = Math.min(h, Math.ceil((H - oy) / z));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      ctx.fillStyle = COL[g[y][x][0]]; ctx.fillRect(ox + x * z, oy + y * z, Math.ceil(z), Math.ceil(z));
      if (g[y][x][0] === 'A') { ctx.strokeStyle = '#e8863a'; ctx.lineWidth = 2; ctx.strokeRect(ox + x * z + 1, oy + y * z + 1, z - 2, z - 2); }   // Ausgang: orange umrandet
    }
    const lamps = [];
    g.forEach((r, y) => r.forEach((c, x) => { if (c === 'o') lamps.push({ x: x + 0.5, y: y + 0.5 }); }));
    if (lightView && lamps.length) {   // Abdunkeln wie im Spiel (brmap.js lampLight), dazu die Reichweite jeder Lampe
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (g[y][x] === '_') continue;
        ctx.fillStyle = `rgba(0,0,0,${Math.max(0, 1 - lampLight(lamps, x + 0.5, y + 0.5) / LAMP.max).toFixed(2)})`;
        ctx.fillRect(ox + x * z, oy + y * z, Math.ceil(z), Math.ceil(z));
      }
      ctx.strokeStyle = 'rgba(255,230,120,.45)'; ctx.lineWidth = 1;
      for (const l of lamps) { ctx.beginPath(); ctx.arc(ox + l.x * z, oy + l.y * z, LAMP.r * z, 0, Math.PI * 2); ctx.stroke(); }
    }
    g.forEach((r, y) => r.forEach((c, x) => {   // Leiche: brauner Fleck, Ring = so weit reicht der Bewuchs (office.js growth)
      if (c !== 'L') return;
      ctx.fillStyle = '#3a2b10'; ctx.fillRect(ox + (x + 0.15) * z, oy + (y + 0.15) * z, 0.7 * z, 0.7 * z);
      ctx.fillStyle = '#d9b84a'; ctx.fillRect(ox + (x + 0.4) * z, oy + (y + 0.25) * z, Math.max(1, 0.2 * z), Math.max(1, 0.15 * z));
      ctx.strokeStyle = 'rgba(110,80,30,.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(ox + (x + 0.5) * z, oy + (y + 0.5) * z, 2.6 * z, 0, Math.PI * 2); ctx.stroke();
    }));
    ctx.fillStyle = '#d23b2a';   // Bacteria: rotes Kreuz
    g.forEach((r, y) => r.forEach((c, x) => { if (c !== 'B') return; const px = ox + x * z, py = oy + y * z, t = Math.max(1, z / 6); for (let i = 0; i < z; i += t) { ctx.fillRect(px + i, py + i, t, t); ctx.fillRect(px + z - i - t, py + i, t, t); } }));
    ctx.fillStyle = '#ffe680';   // Lampen: heller Punkt
    for (const l of lamps) ctx.fillRect(ox + (l.x - 0.2) * z, oy + (l.y - 0.2) * z, Math.max(2, 0.4 * z), Math.max(2, 0.4 * z));
    const gs = z >= 10 ? 5 : z >= 4 ? 10 : 25;   // Rasterlinien und Koordinaten je nach Zoom
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    for (let x = x0; x <= x1; x++) {
      if (z < 6 && x % gs) continue;
      ctx.lineWidth = x % gs ? 1 : 2; ctx.beginPath(); ctx.moveTo(ox + x * z, oy + y0 * z); ctx.lineTo(ox + x * z, oy + y1 * z); ctx.stroke();
    }
    for (let y = y0; y <= y1; y++) {
      if (z < 6 && y % gs) continue;
      ctx.lineWidth = y % gs ? 1 : 2; ctx.beginPath(); ctx.moveTo(ox + x0 * z, oy + y * z); ctx.lineTo(ox + x1 * z, oy + y * z); ctx.stroke();
    }
    if (sel) {   // Auswahlrahmen, gestrichelt
      ctx.setLineDash([4, 3]); ctx.lineWidth = 2; ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(ox + sel.x0 * z, oy + sel.y0 * z, (sel.x1 - sel.x0 + 1) * z, (sel.y1 - sel.y0 + 1) * z);
      ctx.setLineDash([]);
    }
    ctx.fillStyle = '#16151fcc'; ctx.fillRect(0, 0, W, 12); ctx.fillRect(0, 0, 22, H);   // Koordinaten bleiben am Rand stehen
    ctx.font = '9px monospace'; ctx.fillStyle = '#d8d0b8'; ctx.textAlign = 'center';
    for (let x = Math.ceil(x0 / gs) * gs; x < x1; x += gs) ctx.fillText(x, ox + (x + 0.5) * z, 9);
    for (let y = Math.ceil(y0 / gs) * gs; y < y1; y += gs) ctx.fillText(y, 11, oy + (y + 0.5) * z + 3);
  }
  const at = ev => {   // Leinwand-Pixel unter der Maus
    const r = cv.getBoundingClientRect(), s = cv.width / r.width;
    return [(ev.clientX - r.left) * s, (ev.clientY - r.top) * s];
  };
  let last = null;   // letzte Kachel beim Ziehen: Luecken bei schneller Maus werden als Linie gefuellt
  const tileAt = ev => { const [cx, cy] = at(ev); return [Math.floor((cx - ox) / z), Math.floor((cy - oy) / z)]; };
  const put = (x, y, t) => { if (g[y]?.[x] !== undefined) g[y][x] = t; };
  const line = (x0, y0, x1, y1, t) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) put(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), t);
  };
  const flood = (x, y, t) => {   // Eimer: zusammenhaengende gleiche Kacheln (4 Richtungen) umfaerben
    const from = g[y]?.[x];
    if (from === undefined || from === t) return;
    const stack = [[x, y]];
    while (stack.length) {
      const [px, py] = stack.pop();
      if (g[py]?.[px] !== from) continue;
      g[py][px] = t;
      stack.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
  };
  let start = null, base = null;   // Linie/Viereck: Startkachel und Karte vor dem Ziehen (fuer die Vorschau)
  function paint(ev, first) {
    const [x, y] = tileAt(ev), t = down === 2 ? '.' : mat;
    if (t === 'T') {   // Portal: immer genau eine Kachel, nur ein Portal
      if (!first) return;
      for (const row of g) row.forEach((c, i) => { if (c === 'T') row[i] = '.'; });
      put(x, y, 'T');
    } else if (t === 'A') {   // Ausgang: eine Kachel, Ziel aus dem Feld daneben (prompt() geht im eingebauten Browser nicht)
      if (!first || g[y]?.[x] === undefined) return;
      const to = ito.value.trim();
      if (!to) { msg.textContent = 'Erst im Feld neben „Ausgang“ die Ziel-Karte eintragen.'; ito.focus(); return; }
      put(x, y, `A:${to}`);
      msg.textContent = to in maps() || to === MAIN_NAME ? `Ausgang → „${to}“ gesetzt.` : `Ausgang → „${to}“ gesetzt. Hinweis: Karte „${to}“ ist noch nicht gespeichert.`;
    } else if (mode === 'fill') { if (first) flood(x, y, t); }
    else if (mode === 'pen') { const [x0, y0] = last ?? [x, y]; line(x0, y0, x, y, t); last = [x, y]; }
    else {
      if (first) { start = [x, y]; base = g.map(r => [...r]); }
      g = base.map(r => [...r]);
      const [x0, y0] = start;
      if (mode === 'line') line(x0, y0, x, y, t);
      else for (let py = Math.min(y0, y); py <= Math.max(y0, y); py++) for (let px = Math.min(x0, x); px <= Math.max(x0, x); px++) put(px, py, t);
    }
    draw();
  }
  // Auswahl: neues Viereck aufziehen, oder in der Auswahl ziehen = Inhalt verschieben (alter Platz wird Boden)
  const inSel = (x, y) => sel && x >= sel.x0 && x <= sel.x1 && y >= sel.y0 && y <= sel.y1;
  function select(ev, first) {
    const [x, y] = tileAt(ev);
    if (first) {
      if (inSel(x, y)) {
        remember();
        const buf = cut();
        const base = sel.under ? sel.under.map(r => [...r]) : snap();
        if (!sel.under) for (let py = sel.y0; py <= sel.y1; py++) for (let px = sel.x0; px <= sel.x1; px++) if (base[py]?.[px] !== undefined) base[py][px] = '.';
        mv = { buf, base, sx: x, sy: y, s0: { ...sel } };
      } else { mv = null; selStart = [x, y]; }
    }
    if (mv) {
      const dx = x - mv.sx, dy = y - mv.sy, s = mv.s0;
      g = mv.base.map(r => [...r]);
      mv.buf.forEach((r, j) => r.forEach((c, i) => { if (c !== undefined) put(s.x0 + dx + i, s.y0 + dy + j, c); }));
      sel = { x0: s.x0 + dx, y0: s.y0 + dy, x1: s.x1 + dx, y1: s.y1 + dy, under: s.under };
    } else {
      const [ax, ay] = selStart;
      sel = { x0: Math.min(ax, x), y0: Math.min(ay, y), x1: Math.max(ax, x), y1: Math.max(ay, y) };
    }
    draw();
  }
  const cut = () => g.slice(sel.y0, sel.y1 + 1).map(r => r.slice(sel.x0, sel.x1 + 1));
  const copySel = () => { if (!sel) return; clip = cut().map(r => r.map(c => (c === 'T' ? '.' : c))); msg.textContent = 'Auswahl kopiert.'; };   // Portal nicht mitkopieren: nur eins erlaubt
  function paste() {
    if (!clip) return;
    const [x, y] = hover ?? (sel ? [sel.x0, sel.y0] : [0, 0]);
    remember();
    const under = snap();
    clip.forEach((r, j) => r.forEach((c, i) => put(x + i, y + j, c)));
    sel = { x0: x, y0: y, x1: x + clip[0].length - 1, y1: y + clip.length - 1, under };
    if (mode !== 'sel') { mode = 'sel'; el.querySelectorAll('[data-w]').forEach(b => b.classList.toggle('on', b.dataset.w === 'sel')); }
    save(); draw();
  }
  function resize() {
    const w = Math.max(5, Math.min(MAX_W, +iw.value || 5)), h = Math.max(5, Math.min(MAX_H, +ih.value || 5));
    remember();
    g = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => g[y]?.[x] ?? '.'));   // neue Flaeche = Boden
    save(); draw();
  }

  cv.oncontextmenu = ev => ev.preventDefault();
  // down: 1 = malen, 2 = Boden (rechts), 3 = Kamera schieben (Mitte oder Shift)
  let grab = null;
  cv.onpointerdown = ev => {
    ev.preventDefault();
    cv.setPointerCapture(ev.pointerId);
    if (ev.button === 1 || ev.shiftKey) { down = 3; grab = at(ev); return; }
    if (mode === 'sel') { if (ev.button === 0) { down = 4; select(ev, true); } return; }
    sel = null;
    remember();
    down = ev.button === 2 ? 2 : 1; last = null; paint(ev, true);
  };
  cv.onpointerleave = () => { hover = null; };
  cv.onpointermove = ev => {
    hover = tileAt(ev);
    const c = g[hover[1]]?.[hover[0]];
    if (c?.[0] === 'A') msg.textContent = `Ausgang → „${c.slice(2)}“ (mit Material Ausgang anklicken = Ziel ändern)`;
    if (down === 3) { const [cx, cy] = at(ev); ox += cx - grab[0]; oy += cy - grab[1]; grab = [cx, cy]; draw(); }
    else if (down === 4) select(ev);
    else if (down) paint(ev);
  };
  cv.onpointerup = () => { if (down && down !== 3) save(); down = 0; mv = null; };
  // Tasten nur fuer den Editor abfangen (nicht ans Spiel weitergeben), ausser beim Tippen in Feldern
  const onKey = ev => {
    if (ev.target.closest?.('input, select') || !(ev.ctrlKey || ev.altKey)) return;
    const k = ev.key.toLowerCase();
    if (k === 'c') copySel();
    else if (k === 'v') paste();
    else if (k === 'z' && !ev.shiftKey) undo();
    else if (k === 'y' || (k === 'z' && ev.shiftKey)) redo();
    else return;
    ev.preventDefault(); ev.stopImmediatePropagation();
  };
  addEventListener('keydown', onKey, true);
  cv.onmousedown = ev => ev.preventDefault();   // mittlere Taste: kein Auto-Scroll des Browsers
  cv.onwheel = ev => {   // zur Maus hin zoomen (nicht die Spielkamera)
    ev.preventDefault(); ev.stopPropagation();
    const [cx, cy] = at(ev), nz = Math.max(2, Math.min(64, z * (ev.deltaY < 0 ? 1.2 : 1 / 1.2)));
    ox = cx - (cx - ox) * nz / z; oy = cy - (cy - oy) * nz / z; z = nz;
    draw();
  };
  const onResize = () => { fit(); draw(); };
  addEventListener('resize', onResize);
  iw.onchange = ih.onchange = resize;
  el.onclick = async ev => {
    const t = ev.target.closest('[data-t]'), a = ev.target.closest('[data-a]')?.dataset.a;
    const w = ev.target.closest('[data-w]');
    if (t) { mat = t.dataset.t; el.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b === t)); }
    if (w) { mode = w.dataset.w; el.querySelectorAll('[data-w]').forEach(b => b.classList.toggle('on', b === w)); }
    if (w && mode !== 'sel') { sel = null; draw(); }
    if (a === 'light') {
      lightView = !lightView;
      el.querySelector('[data-a=light]').classList.toggle('on', lightView);
      const any = g.some(r => r.includes('o'));
      msg.textContent = !lightView ? '' : any ? 'Licht: so hell wird es im Spiel, Kreise = Reichweite der Lampen.' : 'Noch keine Lampen: im Spiel ist überall Licht (wie in main chamber).';
      draw();
    }
    if (a === 'ccopy') copySel();
    if (a === 'paste') paste();
    if (a === 'undo') undo();
    if (a === 'redo') redo();
    if (a === 'fill') { remember(); g = g.map(r => r.map(() => '.')); save(); draw(); }
    if (a === 'copy') {
      const text = mapToText(gridToMap(g));
      try { await navigator.clipboard.writeText(text); msg.textContent = 'Kopiert – einfach in den Chat einfügen.'; }
      catch { msg.textContent = 'Kopieren ging nicht – mach einen Screenshot.'; }
    }
    if (a === 'save') {
      const n = iname.value.trim();
      if (!n) { msg.textContent = 'Erst einen Namen eingeben.'; return; }
      const all = maps(), had = n in all;
      all[n] = g;
      localStorage.setItem(MAPS_KEY, JSON.stringify(all));
      fillList(); list.value = n;
      msg.textContent = had ? `„${n}“ überschrieben.` : `„${n}“ gespeichert.`;
    }
    if (a === 'load' && list.value) {
      remember(); sel = null;
      g =maps()[list.value].map(r => [...r]); iname.value = list.value;
      save(); fit(); draw();
      msg.textContent = `„${list.value}“ geladen.`;
    }
    if (a === 'over' && list.value) {   // ab 0,0 drueberlegen; was ueber den Rand ragt, faellt weg
      const src = maps()[list.value];
      remember();
      g = g.map((r, y) => r.map((c, x) => src[y]?.[x] ?? c));
      if (src.flat().includes('T')) {   // nur ein Portal: das der geladenen Map gewinnt
        const ty = src.findIndex(r => r.includes('T')), tx = src[ty].indexOf('T');
        g = g.map((r, y) => r.map((c, x) => (c === 'T' && (x !== tx || y !== ty) ? '.' : c)));
      }
      save(); draw();
      msg.textContent = `„${list.value}“ drübergeladen.`;
    }
    if (a === 'close') { el.remove(); removeEventListener('resize', onResize); removeEventListener('keydown', onKey, true); }
  };
  fit(); draw();
}
