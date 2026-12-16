// Kleine Hilfsfunktionen
export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export const randomBetween = (min, max) => min + Math.random() * (max - min);

export const circlesOverlap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r;
