// Tastatureingabe: merkt sich, welche Tasten gerade gedrueckt sind.
const pressed = new Set();
const justPressed = new Set();

const BLOCKED = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '];

export function initInput() {
  addEventListener('keydown', e => {
    if (e.target.type === 'text') return;   // Tippen im Textfeld (z. B. Spitzname) bewegt nicht die Kamera
    const key = e.key.toLowerCase();
    if (!pressed.has(key)) justPressed.add(key);
    pressed.add(key);
    if (BLOCKED.includes(key)) e.preventDefault(); // Seite soll nicht scrollen
  });
  addEventListener('keyup', e => pressed.delete(e.key.toLowerCase()));
  addEventListener('blur', () => pressed.clear());
}

export const isDown = key => pressed.has(key);

// true nur im ersten Frame nach dem Druecken
export const wasPressed = key => justPressed.has(key);

// am Ende jedes Frames aufrufen
export function endFrame() {
  justPressed.clear();
}

// Bewegungsrichtung aus Pfeiltasten / WASD, normalisiert
export function getDirection() {
  let x = 0, y = 0;
  if (isDown('a')) x -= 1;   // Pfeiltasten wechseln das Personal (main.js), nicht die Kamera
  if (isDown('d')) x += 1;
  if (isDown('w')) y -= 1;
  if (isDown('s')) y += 1;
  const len = Math.hypot(x, y) || 1;
  return { x: x / len, y: y / len };
}
