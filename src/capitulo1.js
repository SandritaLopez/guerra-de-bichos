// Capítulo 1: La ciudad perdida. Los 9 pasos del guion, como datos (los recorre
// guion.js). Los mensajes son los de docs/historia-y-capitulos.md, sin cambios.
// No usa Three.js ni el DOM, así se prueba en Node (tests/capitulo1.test.js).
//
// state: lo que pasa en el juego en este cuadro (lo arma main.js):
// - position: { x, y, z } de la abeja
// - size: 'giant' o 'small' (el tamaño al que va o en el que está)
// - scenesDone: { lomo, avispa }: escenas que ya terminaron
// - underBench: chiquita, debajo del asiento de algún banco
// - songUsed: se usó el canto de aves (E) en este cuadro
// - inPipe: chiquita, dentro de la alcantarilla

import { CHAPTER1_PLACES as P } from './places.js';

export { P as PLACES };

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const near = (place, reach) => (state) => distance(state.position, place) < reach;

// Hasta dónde llega cada cosa (m, en el piso, desde el centro de la abeja)
export const REACH = {
  primaverina: 2, // «se toma acercándose a 1 o 2 m»
  emisor: 1.5,
  emisorAbove: 3, // hasta 3 m por encima del techo del auto (la abeja gigante mide 2)
  alcantarilla: 15, // ya se ve el bicho dormido
  song: 12, // el canto despierta al bicho desde acá
};

// Viñetas del inicio del juego (después de la portada, antes del capítulo 1),
// con el aspecto de las pantallas del capítulo 3. Se pueden saltear con Esc.
export const INTRO_TITLE = 'GUERRA DE BICHOS';
export const INTRO = [
  'Hace años, las catástrofes climáticas cambiaron el aire del mundo: cada vez había más oxígeno.',
  'Con tanto oxígeno, los insectos crecieron hasta volverse gigantes y se adueñaron de las ciudades.',
  'Los humanos se refugiaron en la Colmena, junto a las abejas gigantes aliadas.',
  'Más tarde, las avispas también se aliaron con los humanos y prometieron traer la Flor Recielo desde el laboratorio central: la única capaz de absorber el exceso de oxígeno y devolverles a las ciudades su entorno natural. Partieron a buscarla, pero jamás volvieron.',
  'Hoy, tú eres una abejita que sale de la Colmena hacia Era, la ciudad que antes se llamaba Primavera. Tu misión: descubrir qué pasó realmente con la Flor Recielo, recuperarla y devolvérsela a los humanos.',
];

export const STEPS = [
  {
    id: 'costanera',
    message: 'Sal a la costanera y acostúmbrate a volar.',
    summary: 'Acércate al mar',
    target: null,
    // Arranca gigante y sin el poder: eso lo pone main.js al empezar el capítulo
    done: (state) => state.position.z < P.sea.z,
  },
  {
    id: 'lomo',
    message: null,
    summary: null,
    target: null,
    scene: 'lomo', // la abeja queda inmóvil y la cámara mira el lomo, que asoma y se hunde
    done: (state) => Boolean(state.scenesDone.lomo),
  },
  {
    id: 'primaverina',
    message: 'Detectamos una Primaverina en la plaza. Toma su polen.',
    summary: 'Toma el polen de la Primaverina',
    target: 'primaverina',
    done: near(P.primaverina, REACH.primaverina),
  },
  {
    id: 'bancos',
    message: 'Prueba achicarte y pasa por debajo de los bancos.',
    summary: 'Pasa chiquita bajo un banco',
    target: null,
    unlock: 'shrink', // el polen ya está tomado: Shift funciona desde este paso
    done: (state) => state.size === 'small' && state.underBench,
  },
  {
    id: 'avispa',
    message: null, // un golpe fuerte a las espaldas
    summary: null,
    target: null,
    scene: 'avispa', // la cámara gira hacia la avispa, que se lleva la Primaverina y se va
    done: (state) => Boolean(state.scenesDone.avispa),
  },
  {
    id: 'emisor',
    message: '¡Una avispa se ha llevado la Primaverina! No la sigas, es peligroso. Busca un emisor de canto de aves sobre un auto del embotellamiento, al norte.',
    summary: 'Busca el emisor sobre un auto del embotellamiento',
    target: 'emisor',
    // Encima del techo del auto, sin pasar volando alto
    done: (state) => near(P.emisor, REACH.emisor)(state) && state.position.y < (P.emisor.y ?? 0) + REACH.emisorAbove,
  },
  {
    id: 'costa',
    message: 'Ve a la alcantarilla de la costa. Es el camino hacia el laboratorio.',
    summary: 'Ve a la alcantarilla de la costa',
    target: 'alcantarilla',
    unlock: 'song', // el emisor ya está tomado: E funciona desde este paso
    done: near(P.alcantarilla, REACH.alcantarilla),
  },
  {
    id: 'canto',
    message: 'Un bicho bloquea la alcantarilla. Usa el canto.',
    summary: 'Usa el canto (E) cerca del bicho',
    target: 'alcantarilla',
    done: (state) => state.songUsed && distance(state.position, P.bicho) < REACH.song,
  },
  {
    id: 'alcantarilla',
    message: 'El camino está libre. Entra chiquita por la alcantarilla.',
    summary: 'Entra chiquita por la alcantarilla',
    target: 'alcantarilla',
    done: (state) => state.size === 'small' && state.inPipe,
  },
];
