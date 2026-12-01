// Lógica pura de la abeja: tamaño, transición entre tamaños y energía.
// No usa Three.js ni el DOM, así se prueba en Node (tests/bee.test.js).
// cameraModes.js le pregunta los valores del cuadro (radio, piso mínimo,
// velocidades, near y campo de visión) y le avisa cuándo se aprieta Shift.

// Valores iniciales, para ajustar probando (ver docs/plan-y-reglas.md, 2.3)
// radius: medio lado de la caja de colisión, centrada en la cámara
// eyeMin: altura mínima de los ojos sobre el piso
// speed: velocidad horizontal; climb: velocidad para subir y bajar (m/s)
// near: camera.near (m); fov: campo de visión vertical (grados)
export const SIZES = {
  small: { radius: 0.06, eyeMin: 0.1, speed: 1.5, climb: 1, near: 0.02, fov: 70 },
  giant: { radius: 1.0, eyeMin: 1.2, speed: 7, climb: 4, near: 0.3, fov: 55 },
};

export const TRANSITION = 0.5; // segundos

// Gigante es el tamaño natural de la abeja; achicarse es el poder de la
// Primaverina, y gasta energía. (Hasta el 29 de noviembre era al revés.)
export const ENERGY = {
  max: 100,
  drain: 5, // por segundo, en tamaño chiquito (dura 20 s)
  recover: 10, // por segundo, en tamaño gigante
  minToShrink: 15, // así no se puede achicarse y crecer sin parar
};

// Resultados de shift() (y de update(), cuando la abeja cambia sola), para que
// sound.js elija el zumbido
export const SHIFT = {
  GROW: 'grow', // empieza a crecer (zumbido grave)
  SHRINK: 'shrink', // empieza a achicarse (zumbido agudo)
  NO_ROOM: 'no-room', // la caja gigante no entra (zumbido corto de «no puedo»)
  TIRED: 'tired', // menos energía que ENERGY.minToShrink (también «no puedo»)
  BUSY: 'busy', // ya está cambiando de tamaño: no hace nada
  LOCKED: 'locked', // todavía no tiene el poder (canShrink en false): no hace nada
};

export const smoothstep = (t) => {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
};

// Mezcla en escala logarítmica: entre 0,06 y 1 m, la mitad del camino es
// ~0,24 m y no ~0,53, así el cambio se siente parejo.
export const mixLog = (a, b, t) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * t);

// options.size: tamaño al arrancar ('giant', el natural, o 'small').
// options.energy: energía al arrancar (ENERGY.max si no se dice).
// options.canShrink: si ya tiene el poder de cambiar de tamaño (se gana con la
// Primaverina en el capítulo 1).
export function createBee({ size = 'giant', energy = ENERGY.max, canShrink = true } = {}) {
  if (!SIZES[size]) throw new Error(`Tamaño desconocido: ${size}`);
  const state = {
    from: size, // tamaño de partida de la transición
    size, // tamaño al que va (o en el que está, si no hay transición)
    progress: 1, // 0 a 1; 1 = sin transición
    energy: Math.min(Math.max(energy, 0), ENERGY.max),
    canShrink,
    stuck: false, // sin energía y chiquita, esperando lugar para crecer
  };

  const transitioning = () => state.progress < 1;

  function start(target) {
    state.from = state.size;
    state.size = target;
    state.progress = 0;
  }

  // Shift apretado (solo al apretar, sin repetición: eso lo filtra quien llama).
  // fits(radius): si una caja de medio lado radius entra donde está la abeja.
  // Solo se pregunta al crecer: achicarse siempre tiene lugar. Crecer no pide
  // energía (es volver al tamaño natural); achicarse pide ENERGY.minToShrink.
  function shift(fits = () => true) {
    if (!state.canShrink) return SHIFT.LOCKED;
    if (transitioning()) return SHIFT.BUSY;
    if (state.size === 'giant') {
      if (state.energy < ENERGY.minToShrink) return SHIFT.TIRED;
      start('small');
      return SHIFT.SHRINK;
    }
    if (!fits(SIZES.giant.radius)) return SHIFT.NO_ROOM;
    state.stuck = false;
    start('giant');
    return SHIFT.GROW;
  }

  // Avanza dt segundos.
  // fits(radius): como en shift(); solo se pregunta con la energía en 0.
  // sheltered: la abeja está dentro de una tubería o un ducto (ahí no se gasta).
  // Devuelve, cuando la abeja cambia sola en este cuadro:
  // - SHIFT.GROW: la energía llegó a 0 (o estaba trabada) y hay lugar: crece sola.
  // - SHIFT.NO_ROOM: la energía llegó a 0 y no hay lugar: queda chiquita, trabada
  //   (stuck), y crece sola apenas haya lugar.
  // o null.
  function update(dt, { fits = () => true, sheltered = false } = {}) {
    if (dt <= 0) return null;
    if (transitioning()) state.progress = Math.min(1, state.progress + dt / TRANSITION);
    // Gigante recupera; chiquita gasta, salvo a resguardo. Sin el poder no gasta
    // nada (todavía no podría haberse achicado).
    const rate = state.size === 'giant' ? ENERGY.recover : state.canShrink && !sheltered ? -ENERGY.drain : 0;
    state.energy = Math.min(Math.max(state.energy + rate * dt, 0), ENERGY.max);
    if (state.size === 'small' && state.energy <= 0 && !transitioning()) {
      if (fits(SIZES.giant.radius)) {
        state.stuck = false;
        start('giant');
        return SHIFT.GROW;
      }
      if (!state.stuck) {
        state.stuck = true;
        return SHIFT.NO_ROOM;
      }
    }
    return null;
  }

  // Valores de este cuadro, mezclados entre los dos tamaños
  function params() {
    const a = SIZES[state.from];
    const b = SIZES[state.size];
    const t = smoothstep(state.progress);
    const out = {};
    for (const key of Object.keys(a)) out[key] = mixLog(a[key], b[key], t);
    return out;
  }

  // Medio lado de la caja de colisión. Durante la transición se usa el radio
  // gigante: al crecer, así no se mete en una pared a mitad de camino; al
  // achicarse, venía de gigante, así que esa caja ya entra.
  function collisionRadius() {
    return transitioning() ? SIZES.giant.radius : SIZES[state.size].radius;
  }

  // Final del juego (capítulo 4): se achica sola, sin Shift y sin pedir energía,
  // hasta el tamaño de una abeja real. Devuelve SHIFT.SHRINK, o null si ya era
  // chiquita (o se estaba achicando).
  function shrinkNow() {
    if (state.size === 'small') return null;
    if (transitioning()) state.progress = 1;
    state.canShrink = true;
    // (con la energía llena: si no, en 0, volvería sola a gigante)
    state.energy = ENERGY.max;
    state.stuck = false;
    start('small');
    return SHIFT.SHRINK;
  }

  // Un golpe (capítulo 2: un escarabajo) quita energía; no mata
  function hurt(amount) {
    state.energy = Math.max(0, state.energy - amount);
  }

  // Si tiene menos de lo que pide achicarse, recarga hasta amount (capítulo 4:
  // al despertar al dormilón, para poder entrar chiquita a la cúpula). Devuelve si recargó.
  function refill(amount) {
    if (state.energy >= ENERGY.minToShrink) return false;
    state.energy = Math.min(ENERGY.max, Math.max(state.energy, amount));
    return true;
  }

  return {
    shift,
    update,
    hurt,
    refill,
    shrinkNow,
    params,
    collisionRadius,
    get size() { return state.size; },
    get transitioning() { return transitioning(); },
    get progress() { return state.progress; },
    get energy() { return state.energy; },
    get stuck() { return state.stuck; },
    get canShrink() { return state.canShrink; },
    set canShrink(value) { state.canShrink = Boolean(value); },
  };
}
