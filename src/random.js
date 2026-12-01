// Números al azar con semilla: la misma semilla arma siempre la misma ciudad.
// Para probar otra ciudad: agregar ?seed=123 (o cualquier texto) a la URL.

export const CITY_SEED = 20261125;

// Convierte un texto en un entero de 32 bits (hash FNV-1a)
function hashString(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function readSeed() {
  if (typeof location === 'undefined') return CITY_SEED;
  const value = new URLSearchParams(location.search).get('seed');
  if (value === null || value.trim() === '') return CITY_SEED;
  const number = Number(value);
  return Number.isInteger(number) ? number >>> 0 : hashString(value);
}

// Semilla en uso (la de la URL o CITY_SEED)
export const SEED = readSeed();

// Generador mulberry32: rápido, 32 bits, suficiente para decorar una ciudad
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Un generador independiente por nombre ('city', 'park', ...), derivado de la semilla.
// Así, sumar árboles no cambia los edificios ni las sombrillas.
export function createRandom(name, seed = SEED) {
  const next = mulberry32(hashString(`${seed}:${name}`));
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (count) => Math.floor(next() * count), // 0 .. count-1
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (probability) => next() < probability,
  };
}
