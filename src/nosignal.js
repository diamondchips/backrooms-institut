// "NO SIGNAL" wie ein alter Fernseher: blaues Bild in schwarzem Rahmen, erst 1 s nur Blau, dann der Text.
// Leichtes Bildrauschen, Zeilen, rollender Streifen, Flackern. Verschwindet nach ms von selbst.
import { sfx } from './sound.js';

// Pixelschrift wie die Bildschirmanzeige eines alten Videorekorders: 5x7 Punkte je Buchstabe
const GLYPHS = {
  N: ['10001', '11001', '11001', '10101', '10011', '10011', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};
function pixelText(cv, text) {
  cv.width = text.length * 6 - 1; cv.height = 7;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#f4f6ff';
  [...text].forEach((ch, i) => GLYPHS[ch].forEach((row, y) => [...row].forEach((b, x) => { if (b === '1') cx.fillRect(i * 6 + x, y, 1, 1); })));
}

let el = null;
export const signalLost = () => !!el;   // laeuft gerade (main.js: Musik solange aus)
export function noSignal(ms = 3000) {
  el?.remove();
  const root = el = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000;pointer-events:all';
  root.innerHTML = `
    <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(94vw,125vh);aspect-ratio:4/3;
      background:#0629ec;overflow:hidden;container-type:size;box-shadow:inset 0 0 8cqh rgba(0,0,40,.35)">
      <canvas width="320" height="240" style="position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated;opacity:.06"></canvas>
      <div style="position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(0,0,40,.12) 0 1px,transparent 1px 3px)"></div>
      <div class="roll" style="position:absolute;left:0;right:0;height:.5cqh;background:rgba(0,0,50,.4)"></div>
      <canvas class="txt" style="position:absolute;left:50%;top:46%;height:7.5cqh;width:68cqh;visibility:hidden;image-rendering:pixelated;
        filter:drop-shadow(.35cqh 0 rgba(255,90,90,.5)) drop-shadow(-.35cqh 0 rgba(90,200,255,.5)) blur(.5px)"></canvas>
    </div>`;
  document.body.appendChild(root);
  const box = root.firstElementChild, cv = box.querySelector('canvas'), cx = cv.getContext('2d');
  const roll = box.querySelector('.roll'), txt = box.querySelector('.txt'), t0 = performance.now();
  const img = cx.createImageData(320, 240);
  pixelText(txt, 'NO SIGNAL');
  sfx.hiss(ms / 1000, 0.025);
  (function frame(now) {
    if (el !== root) return;
    const t = now - t0;
    if (t >= ms) { root.remove(); el = null; return; }
    for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    cx.putImageData(img, 0, 0);
    roll.style.top = `${(t / 40) % 110 - 5}%`;                              // Streifen rollt langsam nach unten
    box.style.filter = `brightness(${0.94 + Math.random() * 0.1})`;         // Flackern
    txt.style.visibility = t > 1000 ? 'visible' : 'hidden';                 // erst nur Blau
    txt.style.transform = `translateX(calc(-50% + ${Math.random() < 0.08 ? (Math.random() - 0.5) * 1.2 : 0}cqh))`;   // zuckt manchmal seitlich
    requestAnimationFrame(frame);
  })(t0);
}
