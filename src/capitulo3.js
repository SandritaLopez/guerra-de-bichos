// Capítulo 3: El laboratorio. Los pasos del guion (los recorre guion.js) y los
// escritos del último humano. Los mensajes son los de
// docs/historia-y-capitulos.md. No usa Three.js ni el DOM, así se prueba en
// Node (tests/capitulo3.test.js).
//
// state: lo que pasa en el juego en este cuadro (lo arma juego3.js):
// - position: { x, y, z } de la abeja; size: 'giant' o 'small'
// - inGarden: está en el jardín experimental
// - scenesDone: { cantero, ciempies }: escenas que ya terminaron
// - logsRead: ya leyó (o salteó) los escritos de la computadora
// - leavesTaken: ya tomó las hojas (en el patio de las plantas)
// - alarm: con las hojas, volvió a pasar por la oficina (la pantalla enorme
//   avisa que se acerca una infestación)
// - inPipe: chiquita, dentro de un tubo de salida

// Hasta dónde llega cada cosa (m)
export const REACH = {
  screen: 2.6, // la computadora se lee acercándose (en el plano, desde la pantalla)
  leaves: 2.2, // las hojas se toman acercándose (desde el centro de las tres)
  above: 3, // hasta 3 m por encima del piso
  song: 15, // el canto de aves congela a los ciempiés hasta acá
};
export const SONG_USES = 2;
export const SONG_FREEZE = 5; // s (los ciempiés son «demás bichos»: 5 s)
export const POLLEN_START = 6; // cargas de polen al empezar (las que trae del templo)

export const STEPS = [
  {
    id: 'jardin',
    message: 'Llegaste al laboratorio. Busca la Flor Recielo en el jardín experimental.',
    summary: 'Busca la Flor Recielo en el jardín experimental',
    target: 'jardin',
    done: (state) => state.inGarden,
  },
  {
    id: 'cantero',
    message: null,
    summary: null,
    target: null,
    scene: 'cantero', // la cámara mira el cantero vacío de la Recielo
    done: (state) => Boolean(state.scenesDone.cantero),
  },
  {
    id: 'computadora',
    message: 'La Recielo no está. Hay una computadora prendida al lado: fíjate qué dice.',
    summary: 'Lee la computadora',
    target: 'computadora',
    done: (state) => state.logsRead,
  },
  {
    id: 'hojas',
    message: '¡Las avispas nos mintieron! La Reina tiene la Recielo. En el patio de al lado hay hojas caídas: te esconden de los bichos.',
    summary: 'Toma las hojas caídas del patio',
    target: 'hojas',
    done: (state) => state.leavesTaken,
  },
  {
    id: 'salir',
    message: 'Sal por los tubos de la entrada. Hay que ir a la torre.',
    summary: 'Sal por los tubos de la entrada',
    target: 'salida',
    done: (state) => state.alarm,
  },
  {
    id: 'alarma',
    message: null,
    summary: null,
    target: null,
    scene: 'pantalla', // la pantalla enorme: «Se aproxima una infestación de bichos»
    done: (state) => Boolean(state.scenesDone.pantalla),
  },
  {
    id: 'ciempies-llegan',
    message: null,
    summary: null,
    target: null,
    scene: 'ciempies', // los ciempiés bajan por el techo roto del jardín y los ductos
    done: (state) => Boolean(state.scenesDone.ciempies),
  },
  {
    id: 'escape',
    message: '¡Ciempiés! Usa una hoja con F y escápate chiquita por los tubos.',
    summary: 'Escápate chiquita por los tubos (F: hoja)',
    target: 'salida',
    unlock: 'hunt', // empiezan a perseguirla
    done: (state) => state.size === 'small' && state.inPipe,
  },
];

// La pantalla enorme de la oficina: al principio, y cuando suena la alarma
// (title: las líneas grandes; sensors: la línea chica de abajo)
export const BIG_SCREEN_TEXT = {
  calm: {
    title: ['No hay amenazas en el área'],
    sensors: 'Sensores: 1 abeja aliada detectada · Sistema en espera',
  },
  alarm: {
    title: ['Se aproxima una infestación de bichos.', '¡Abandonar el lugar urgente!'],
    sensors: 'Sensores: 37 detecciones hostiles',
  },
};

// Escritos del último humano: viñetas (por ahora, solo texto)
export const LOGS = [
  'Día 212. Soy el último humano que queda en el laboratorio central. La Recielo está lista: puede devolverle al aire su equilibrio.',
  'Hoy vinieron las avispas. Dijeron que la llevarían a la Colmena para devolvérsela a los humanos que sobreviven allí en condiciones precarias.',
  'Las vi irse desde la ventana, pero no tomaron rumbo a la Colmena: fueron hacia la torre más alta de la ciudad.',
  'La Reina Avispa la guarda dentro de una cúpula de su panal. No piensa devolverla: si el aire vuelve a ser normal, los bichos gigantes perderán el dominio del mundo.',
  'Si alguien lee esto: la Recielo está en la torre. Libérenla.',
];
