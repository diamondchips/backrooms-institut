// Aufnahmen der Handkamera (main.js, e.shots) auf dem Schreibtisch: Fotos einstufen, Videos durchsehen und markieren.
// Wichtig ist bisher nur eins: eine Lebensform im Bild. Richtig eingestuft = XP, falsch = nichts.
// shortcut: Bilder liegen nur im Speicher – nach dem Neuladen sind diese Mappen weg; in den Spielstand, falls das stoert.
import { company, earn } from './company.js';
import { SIGN, stampWith, choose } from './papers.js';
import { sfx } from './sound.js';

const XP_OK = 10, FPS = 4, NEAR = 1;   // Video: 4 Bilder/s (main.js VID_STEP); Markierung darf 1 Bild daneben liegen
let no = 1;
const rate = (ok, what) => ok ? (earn(0, XP_OK), company.notify(`${what} richtig eingestuft (+${XP_OK} XP).`, 'good'))
  : company.notify(`${what} falsch eingestuft – kein Befund für die Akte.`, 'warn');

// Foto: Abzug + Befund ankreuzen (wichtig / unwichtig), unterschreiben, stempeln
function photoDoc(e, s) {
  const n = no++;
  let pick = null;
  return {
    title: `Foto ${n}`, cls: 'form shot', cb: ok => rate(ok, `Foto ${n}`),
    render(el) {
      el.innerHTML = `<h3>Foto ${n} <span class="small">${e.name} · ${s.at} Uhr</span></h3>
        <div class="print"><img src="${s.img.toDataURL()}" alt=""></div>
        <p>Befund:</p><div><span class="pick" data-f="1">Lebensform oder Fund – wichtig</span><span class="pick" data-f="0">nichts – unwichtig</span></div>${SIGN}`;
      choose(el, 'f', v => { pick = v === '1'; });
    },
    tool: (...a) => stampWith(pick ? 'WICHTIG' : 'UNWICHTIG', () => (pick === null ? 'Befund ankreuzen.' : ''), () => pick === s.life, pick ? 'bad' : 'ok')(...a),
  };
}

// Video: Rekorder mit Spulen und Abspielleiste; Lebensform gesehen = dort markieren (einmal), sonst nichts markieren
function videoDoc(e, v) {
  const n = no++, F = v.frames, N = F.length, hits = F.flatMap((f, i) => (f.life ? [i] : []));
  let pos = 0, speed = 0, mark = null;
  return {
    title: `Video ${n}`, cls: 'form shot video', cb: ok => rate(ok, `Video ${n}`),
    render(el) {
      el.innerHTML = `<h3>Video ${n} <span class="small">${e.name} · ${v.at} Uhr · ${(N / FPS).toFixed(1)} s</span></h3>
        <div class="vhs"><canvas width="${F[0].img.width}" height="${F[0].img.height}"></canvas><span class="osd play"></span><span class="osd ts"></span></div>
        <div class="deck"><button data-s="-3" data-tip="Zurückspulen">◀◀</button><button data-s="1" data-tip="Abspielen / Pause">▶ ❚❚</button><button data-s="3" data-tip="Vorspulen">▶▶</button>
          <button class="mark" data-tip="Hier ist etwas – Stelle markieren">✎ Markieren</button></div>
        <div class="scrub"><input type="range" min="0" max="${N - 1}" step="1" value="0"><i class="mk" hidden></i></div>
        <p class="small">Lebensform gesehen? Genau dort markieren. Nichts zu sehen = nichts markieren. Dann unterschreiben, stempeln.</p>${SIGN}`;
      const g = el.querySelector('canvas').getContext('2d'), bar = el.querySelector('input'), mk = el.querySelector('.mk');
      const osd = el.querySelector('.play'), ts = el.querySelector('.ts');
      el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { const s = +b.dataset.s; speed = speed === s ? 0 : s; sfx.click(); });
      bar.oninput = () => { pos = +bar.value; speed = 0; };
      el.querySelector('.mark').onclick = () => {
        mark = Math.floor(pos); sfx.pen();
        mk.hidden = false; mk.style.left = `${N > 1 ? mark / (N - 1) * 100 : 0}%`;
      };
      let last = performance.now();
      const frame = now => {
        if (!el.isConnected) return;
        pos = Math.max(0, Math.min(N - 1, pos + speed * FPS * Math.min(0.1, (now - last) / 1000))); last = now;
        if ((pos === N - 1 && speed > 0) || (pos === 0 && speed < 0)) speed = 0;
        const i = Math.floor(pos);
        g.drawImage(F[i].img, 0, 0);
        bar.value = i;
        osd.textContent = { 0: '❚❚ PAUSE', 1: '▶ PLAY', 3: '▶▶ FF', '-3': '◀◀ REW' }[speed];
        ts.textContent = `${(i / FPS).toFixed(1)} s`;
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    tool: (...a) => stampWith(mark === null ? 'OHNE BEFUND' : 'BEFUND', null,
      () => (hits.length ? mark !== null && hits.some(i => Math.abs(i - mark) <= NEAR) : mark === null), mark === null ? 'ok' : 'bad')(...a),
  };
}

// Praemie fuer Belegmaterial: einmal pro Expedition, je mehr von der Lebensform zu sehen ist, desto mehr (gedeckelt).
// Farmen geht nicht: Akku/Speicher der Kamera sind pro Expedition begrenzt (main.js) und gezahlt wird nur hier.
const PAY_PHOTO = 20, PAY_SEC = 8, PAY_MAX = 200;   // $ pro Foto mit Lebensform / pro Videosekunde mit Lebensform
export function lifeBonus(shots) {
  const photos = shots.filter(s => s.kind === 'foto' && s.life).length;
  const secs = shots.reduce((n, s) => n + (s.kind === 'video' ? s.frames.filter(f => f.life).length / FPS : 0), 0);
  const money = Math.min(PAY_MAX, Math.round(photos * PAY_PHOTO + secs * PAY_SEC));
  return { photos, secs, money, xp: Math.round(money / 4) };
}

// nach der Expedition: jede Aufnahme als eigene Mappe in den Posteingang (ohne Rezept zum Speichern, siehe oben)
export function fileShots(e) {
  const shots = e.shots ?? [];
  for (const s of shots) company.inbox.push(s.kind === 'foto' ? photoDoc(e, s) : videoDoc(e, s));
  const b = lifeBonus(shots);
  if (b.money) {
    earn(b.money, b.xp);
    company.notify(`Belegmaterial Lebensform (${b.photos} Foto${b.photos === 1 ? '' : 's'}, ${b.secs.toFixed(1)} s Video): Prämie ${b.money} $ und ${b.xp} XP.`, 'good');
  }
  e.shots = [];
  return shots.length;
}
