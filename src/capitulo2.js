// Capítulo 2: El jardín liberado. Los pasos del guion (los recorre guion.js) y
// las cargas de polen de los Lirios Lazo. Los mensajes son los de
// docs/historia-y-capitulos.md. No usa Three.js ni el DOM, así se prueba en
// Node (tests/capitulo2.test.js).
//
// state: lo que pasa en el juego en este cuadro (lo arma juego2.js):
// - position: { x, y, z } de la abeja; size: 'giant' o 'small'
// - lilies: cuántos Lirios Lazo distintos tomó (0 a 8)
// - thrown: ya lanzó polen alguna vez
// - scenesDone: { mariposa }: escenas que ya terminaron
// - butterflyStuck: ya pegó a la mariposa al piso alguna vez
// - inPipe: chiquita, dentro de una tubería abierta

import { LILIES } from './templo-plano.js';

export const LILY_COUNT = LILIES.length; // 8

// Polen pegajoso: cada lirio da 3 cargas y se llevan hasta 6. Un lirio ya tomado
// vuelve a dar polen a los 20 s (así nunca faltan cargas).
export const POLLEN = { perLily: 3, max: 6, regrow: 20 };

// Hasta dónde llega cada cosa (m)
export const REACH = {
  lily: 2.2, // se toma acercándose (en el piso, desde el centro del lirio)
  lilyAbove: 3, // hasta 3 m por encima
  song: 15, // el canto de aves congela a los bichos hasta acá
};
// Canto de aves: hasta 2 cargas; se recarga solo, una cada 30 s (antes eran 2
// usos para todo el capítulo y se acababan enseguida)
export const SONG = { max: 2, recharge: 30 };
export const SONG_USES = SONG.max; // (cargas al empezar)

// Al volver a un lirio (atrapada por la mariposa, o en una tubería sin los 8),
// la abeja queda a esta distancia: más lejos que REACH.lily, así no toma el
// polen sola (antes, chiquita, quedaba a 1,2 m y se le contaba el lirio que
// faltaba sin tomarlo)
export const RETURN_AWAY = { giant: 3.5, small: REACH.lily + 1.3 };

// La orden del paso de la mariposa, según las cargas de polen: sin polen, que
// vaya a recargar a un Lirio Lazo
export const BUTTERFLY_ORDER = {
  withPollen: 'Pega a la mariposa cuando esté mareada',
  noPollen: 'Sin polen: recarga en un Lirio Lazo',
};
export const NO_POLLEN_MESSAGE = 'Te quedaste sin polen. Ve a un Lirio Lazo a recargar.';
/** La orden del paso de la mariposa con estas cargas. */
export const butterflyOrder = (charges) => (charges > 0 ? BUTTERFLY_ORDER.withPollen : BUTTERFLY_ORDER.noPollen);

/**
 * Cargas del canto de aves: use() gasta una (false si no quedan); update(dt)
 * recarga una cada `recharge` segundos hasta `max`. wait: segundos que faltan
 * para la próxima (0 si están todas).
 */
export function createSongCharges({ max = SONG.max, recharge = SONG.recharge } = {}) {
  let uses = max;
  let wait = 0;
  return {
    use() {
      if (uses <= 0) return false;
      if (uses === max) wait = recharge; // (si ya estaba recargando, sigue la cuenta)
      uses--;
      return true;
    },
    update(dt) {
      if (uses >= max) return;
      wait -= dt;
      while (wait <= 0 && uses < max) {
        uses++;
        wait += recharge;
      }
      if (uses >= max) wait = 0;
    },
    get uses() { return uses; },
    get wait() { return wait; },
    max,
  };
}

const lilies = (n) => (state) => state.lilies >= n;

export const STEPS = [
  {
    id: 'lirio',
    message: 'Llegaste a un templo antiguo, escondido en el parque. Es el único lugar donde crecen los Lirios Lazo. Toma el polen de uno.',
    summary: 'Toma el polen de un Lirio Lazo',
    target: 'lirio',
    done: lilies(1),
  },
  {
    id: 'lanzar',
    message: 'Su polen es pegajoso. Lánzalo con el clic izquierdo.',
    summary: 'Lanza el polen (clic izquierdo)',
    target: null,
    unlock: 'pollen', // el clic izquierdo lanza polen desde este paso
    done: (state) => state.thrown,
  },
  {
    id: 'mariposa-llega',
    message: null, // un aleteo fuerte
    summary: null,
    target: null,
    scene: 'mariposa', // la cámara gira hacia la mariposa gigante, que aparece entre las columnas
    done: (state) => Boolean(state.scenesDone.mariposa),
  },
  {
    id: 'mariposa',
    message: '¡Una mariposa gigante! Te va a perseguir. Hazla chocar contra las columnas y, cuando esté mareada, pégala con polen. Mantén Q para mirar atrás.',
    summary: BUTTERFLY_ORDER.withPollen, // (sin polen, juego2.js muestra BUTTERFLY_ORDER.noPollen)
    target: null,
    unlock: 'chase', // empieza la persecución
    // (si ya juntó los 8 lirios, no hace falta)
    done: (state) => state.butterflyStuck || state.lilies >= LILY_COUNT,
  },
  {
    id: 'lirios',
    message: 'Junta los 8 Lirios Lazo. Las tuberías del templo llevan al laboratorio, pero sin los 8 no te dejarán pasar.',
    summary: 'Lirios Lazo', // juego2.js le suma «N de 8»
    target: null,
    done: lilies(LILY_COUNT),
  },
  {
    id: 'salida',
    message: '¡Tienes los 8 Lirios Lazo! Entra chiquita por cualquier tubería.',
    summary: 'Entra chiquita por una tubería',
    target: 'tuberia',
    unlock: 'exit', // se abren todas las tuberías, también la de llegada
    done: (state) => state.size === 'small' && state.inPipe,
  },
];

/** «Te faltan N Lirios Lazo.» */
export const missingMessage = (n) => (n === 1 ? 'Te falta 1 Lirio Lazo.' : `Te faltan ${n} Lirios Lazo.`);

// Los lirios y las cargas de polen
export function createLilyField(count = LILY_COUNT, { perLily = POLLEN.perLily, max = POLLEN.max, regrow = POLLEN.regrow } = {}) {
  const lilies = Array.from({ length: count }, () => ({ taken: false, wait: 0 }));
  let charges = 0;

  return {
    /**
     * Tomar el polen del lirio i. Devuelve null si no tiene polen todavía (o si
     * ya se tomó antes y las cargas están llenas: así queda para después), o
     * { first, gained }: first, la primera vez (va a la colección); gained,
     * cuántas cargas sumó.
     */
    take(i) {
      const lily = lilies[i];
      if (lily.wait > 0) return null;
      const first = !lily.taken;
      if (!first && charges >= max) return null;
      lily.taken = true;
      lily.wait = regrow;
      const gained = Math.min(perLily, max - charges);
      charges += gained;
      return { first, gained };
    },
    /** Marca el lirio i como tomado sin sumar cargas (para probar con ?debug&paso=N). */
    mark(i) { lilies[i].taken = true; },
    /** Lanzar una carga. false si no quedan. */
    throw() {
      if (charges <= 0) return false;
      charges--;
      return true;
    },
    /** Suma cargas (para probar). */
    give(n) { charges = Math.min(max, charges + n); },
    update(dt) {
      for (const lily of lilies) lily.wait = Math.max(0, lily.wait - dt);
    },
    ready: (i) => lilies[i].wait <= 0,
    taken: (i) => lilies[i].taken,
    /** Índices de los lirios que todavía no tomó. */
    missing: () => lilies.flatMap((l, i) => (l.taken ? [] : [i])),
    get collected() { return lilies.filter((l) => l.taken).length; },
    get charges() { return charges; },
    max,
  };
}
