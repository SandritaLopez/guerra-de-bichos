// Capítulo 4: La ciudad de noche. Los pasos del guion (los recorre guion.js),
// los números del capítulo, el camino del ciempiés gigante y la regla de cuándo
// un bicho ve a la abeja. Los mensajes y los números son los de
// docs/historia-y-capitulos.md. No usa Three.js ni el DOM, así se prueba en Node
// (tests/capitulo4.test.js).
//
// state: lo que pasa en el juego en este cuadro (lo arma juego4.js):
// - moved: la abeja ya se movió (desde que empezó el capítulo)
// - swarmReady: los bichos terminaron de aparecer
// - scenesDone: { reina }: escenas que ya terminaron
// - nearTower: la abeja está al pie de la torre (o subiendo)
// - onTerrace: la abeja está en la terraza de la Reina
// - queenStuck: la Reina tiene las alas pegadas al piso
// - sleeperAwake: el bicho dormido frente a la cúpula ya se despertó (con el canto)
// - flowerReached: la abeja entró chiquita a la cúpula y llegó a la flor
//
// (30 de noviembre: la abeja ya no monta al ciempiés gigante. Va sola hasta la
// torre, esquivando bichos, con las hojas y achicándose. El ciempiés gigante
// pasa una vez por la calle, como escena, fuera de los pasos: ver GIANT_SCENE.)

export const STEPS = [
  {
    id: 'calma',
    message: null,
    summary: 'Llega a la torre',
    target: 'torre',
    done: (state) => state.moved,
  },
  {
    id: 'aparecen',
    message: null,
    summary: 'Llega a la torre',
    target: 'torre',
    unlock: 'swarm', // los grillos se callan, suena la alarma y los bichos llenan la ciudad
    done: (state) => state.swarmReady,
  },
  {
    id: 'avisa',
    message: '¡Todos los bichos saben lo que buscas! La luz de la torre más alta es la Recielo. Si te ven, te persiguen. Chiquita, les cuesta más verte.',
    summary: 'Llega a la torre',
    target: 'torre',
    done: (state) => state.nearTower || state.onTerrace,
  },
  {
    id: 'subir',
    message: '¡Sube rápido a la terraza!',
    summary: 'Sube rápido a la terraza',
    target: 'terraza',
    unlock: 'tower', // las avispas de la torre se lanzan
    done: (state) => state.onTerrace,
  },
  {
    id: 'reina',
    message: null,
    summary: null,
    target: null,
    scene: 'reina', // zumbido grave: la cámara mira a la Reina, junto a la cúpula que brilla
    done: (state) => Boolean(state.scenesDone.reina),
  },
  {
    id: 'batalla',
    message: 'Es la Reina. Hazla chocar contra la antena o el tanque de agua, y cuando esté mareada, pégale las alas con polen.',
    summary: 'Marea a la Reina y pégale las alas',
    target: null,
    unlock: 'queen', // empieza la batalla
    done: (state) => state.queenStuck,
  },
  {
    id: 'dormilon',
    message: 'Hay un bicho dormido frente a la cúpula. Despiértalo con el canto de aves.',
    summary: 'Despierta al bicho dormido (E: canto)',
    target: 'dormilon',
    unlock: 'song', // si no le queda ningún canto, se le recarga uno: nunca queda trabada
    done: (state) => state.sleeperAwake,
  },
  {
    id: 'cupula',
    message: '¡Ahora! Hazte chiquita, entra a la cúpula y libera la Recielo.',
    summary: 'Entra a la cúpula (chiquita)',
    target: 'cupula',
    unlock: 'energy', // si no le alcanza la energía para achicarse, se le recarga: nunca queda trabada
    done: (state) => state.flowerReached,
  },
];

// Dónde arranca la abeja (30 de noviembre, tercera prueba): en la terraza del edificio de la
// esquina noreste del parque, la otra punta de la torre de la Reina (al
// suroeste, cerca de la playa). Desde ahí se ven los edificios, el parque entero
// a cruzar, la luna y el rayo de la Recielo. Ese edificio tiene 2 pisos: en el
// capítulo 4 sube a floors pisos, así se ve por encima de los árboles. En su
// terraza los bichos no la perciben (un rato para mirar) y «Te atraparon» la
// devuelve ahí. (Antes arrancaba en el piso, adentro del parque, en x = z = 64.)
export const START_BUILDING = { id: 'B-4-4-0', floors: 5 };
export const START_ROOF = {
  inset: 3, // m: desde la esquina de la terraza que da al parque
  above: 2.2, // m sobre el piso de la terraza
  safeAbove: 10, // hasta esta altura sobre la terraza los bichos no la perciben
  margin: 1.5, // m alrededor del borde que también cuentan
};

/**
 * El arranque, sobre la terraza de building (el de START_BUILDING, ya subido):
 * { x, y, z, top, rect, on(p) } (on: si p está en esa terraza o justo encima).
 */
export function startSpot(building) {
  const roof = building.blocks[building.blocks.length - 1];
  const top = roof.y + roof.h;
  const rect = { x0: roof.x - roof.w / 2, x1: roof.x + roof.w / 2, z0: roof.z - roof.d / 2, z1: roof.z + roof.d / 2 };
  // La esquina más cercana al centro del parque
  const sx = Math.abs(rect.x0) < Math.abs(rect.x1) ? 1 : -1;
  const sz = Math.abs(rect.z0) < Math.abs(rect.z1) ? 1 : -1;
  const x = (sx > 0 ? rect.x0 : rect.x1) + sx * START_ROOF.inset;
  const z = (sz > 0 ? rect.z0 : rect.z1) + sz * START_ROOF.inset;
  const m = START_ROOF.margin;
  return {
    x, y: top + START_ROOF.above, z, top, rect,
    on: (p) => p.x > rect.x0 - m && p.x < rect.x1 + m && p.z > rect.z0 - m && p.z < rect.z1 + m
      && p.y > top - 0.5 && p.y < top + START_ROOF.safeAbove,
  };
}

// El ciempiés gigante pasa una vez, como escena: cuando la abeja llega a menos
// de trigger m de at (la punta suroeste del parque, en el camino a la torre),
// aparece con la cabeza en headAt (m de su camino: doblando por la calle de
// z = −80) y la cámara lo mira, con el temblor del piso. Después sigue su camino.
export const GIANT_SCENE = { at: { x: -80, z: -80 }, trigger: 70, headAt: 255, endX: -121.7 };

// Hasta dónde llega cada cosa (m)
export const REACH = {
  flower: 1.2, // adentro de la cúpula, la abeja llega a la flor a esta distancia (y la cúpula se rompe)
  lily: 2.2, // el Lirio Lazo de la terraza
  leaf: 2.5, // las hojas sueltas de las terrazas
  above: 3, // hasta 3 m por encima de lo que se toma
  song: 15, // el canto de aves llega hasta acá (también despierta al bicho dormido)
  tower: 30, // «al pie de la torre»
  moved: 0.6, // m que se tiene que mover para que aparezcan los bichos
};
// El Lirio Lazo de la terraza: destellos dorados (el color de las cargas de
// polen), así no se confunde con el brillo turquesa de la Recielo. La primera
// vez que la abeja se acerca (a reach m), la Colmena avisa qué es.
export const LILY_HINT = {
  message: 'Es un Lirio Lazo: recarga tu polen.',
  reach: 7,
  color: 0xffb627, // como #polen-cargas (index.html)
};
export const SONG_USES = 2;
// El canto congela 5 s a mariposas y ciempiés, 2 s a los escarabajos; a las avispas, nada
export const SONG_FREEZE = { beetle: 2, rhino: 2, butterfly: 5, centipede: 5, wasp: 0 };
export const POLLEN_START = 6; // cargas de polen al empezar
export const POLLEN_SLOW = 3; // s: el polen frena a un perseguidor
export const LEAVES_START = 3;
export const LEAVES_EXTRA = 2; // sueltas, en terrazas del camino
export const SWARM_APPEAR = 3.5; // s: los bichos tardan esto en llenar la ciudad
export const RHINO_HURT = 20; // energía que quita la embestida de un rinoceronte

// --- Mar de bichos --------------------------------------------------------------------
// count: cuántos; see: hasta dónde ven (m); speed: al perseguir (m/s); walk: lejos,
// su movimiento simple (m/s); reach: atrapa a la abeja a esta distancia (más el
// medio cuerpo de la abeja); size: largo del bicho (m)
// (30 de noviembre: los escarabajos comunes van todos por las calles; en las
// terrazas, en lugar de 300 chicos, hay unos pocos gigantes, ver TITANS)
export const CLASSES = {
  beetle: { count: 450, see: 12, speed: 4, walk: 1.2, reach: 1.4, size: 2.4 },
  rhino: { count: 30, see: 20, speed: 11, walk: 0, reach: 2.4, size: 4.2 },
  butterfly: { count: 150, see: 18, speed: 6, walk: 3, reach: 1.6, size: 3.2 },
  // (los ciempiés van todos en las paredes, gigantes: ver WALL_CENTIPEDES; size: el modelo)
  centipede: { count: 60, see: 10, speed: 9, walk: 0.8, reach: 1.3, size: 3.4 },
  wasp: { count: 200, see: 25, speed: 9, walk: 6, reach: 1.5, size: 2.6 },
};
// Ciempiés de las paredes (30 de noviembre): gigantes, de 18 a 28 m (sin pasarse
// del alto de la fachada), menos que antes (eran 120 de 10 a 15 m), repartidos
// por toda la ciudad, en fachadas de minHeight m o más (y a más de clear m del
// arranque). Pegados a la fachada, cabeza abajo: bajan (speed, m/s), ondulando
// el cuerpo; still de ellos están quietos (solo ondulan), vigilando. No se tiran:
// tocarlos es que te atrapen. (30 de noviembre, tercera prueba: los que bajan ya no se quedan
// chocando contra el piso. Ver WALL_WALK.) Ojos bien encendidos (eyes: 0 apagados, 1 como
// alerta). Para que se vean: los primeros inView van en fachadas que se ven al
// arrancar (entre viewMin y viewMax m, a menos de viewCone° de hacia dónde mira
// la abeja); los demás, primero junto al parque y al camino a la torre (a menos
// de routeNear m). (Los edificios junto al parque, al norte y al este, son bajos:
// 12 m; ahí van más chicos.)
export const WALL_CENTIPEDES = {
  size: [18, 28], minHeight: 12, clear: 30, speed: [1.2, 2.2], still: 20, eyes: 0.85,
  inView: 4, viewMin: 20, viewMax: 170, viewCone: 60, routeNear: 15,
  body: 0.45, // medio ancho del cuerpo, en fracciones del modelo (para tocarlos)
};
// El camino de los que bajan (30 de noviembre, tercera prueba): salen de la terraza por el borde,
// bajan por la fachada y, abajo, doblan hacia la calle, se alejan out m de la
// pared, doblan otra vez (en una curva de turn m) y siguen along m por la calle.
// El cuerpo es una fila de segments segmentos que pasa por donde pasó la
// cabeza, como un tren: nunca gira sobre su centro. Ondula de costado (wave, en
// fracciones del modelo; waveK, entre segmentos; waveRate, rad/s). Al alejarse
// se achica y vuelve a aparecer arriba de otra de sus spots fachadas.
export const WALL_WALK = {
  belly: 0.25, // m del modelo: el centro del cuerpo, despegado de la pared o del piso
  bottom: 2.5, // m: la curva de abajo, de la pared a la calle
  out: 7, turn: 4, along: 45,
  segments: 12,
  wave: 0.1, waveK: 0.9, waveRate: 2.6,
  spots: 3,
  fadeIn: 3, fadeOut: 10, // m al aparecer y al irse
};
export const SWARM_TOTAL = Object.values(CLASSES).reduce((s, c) => s + c.count, 0);

// El bicho dormido de la terraza: el mismo del capítulo 1 (el tierno que
// dormía en la alcantarilla), más grande, echado de costado delante de la
// entrada de la cúpula de la Recielo, tapándola. Con el canto de aves se asusta y se
// corre away m (en x y en z), y deja la entrada libre.
export const SLEEPER = { scale: 1.4, away: { x: 6.5, z: 4 } };

// Escarabajos gigantes en las terrazas, como King Kong subido a un edificio:
// pocos, en edificios altos que se ven desde el camino, ocupando buena parte de
// la terraza y asomados al borde. Se mueven (giran la cabeza, se apoyan en el
// borde) pero no persiguen: son paisaje.
export const TITANS = {
  count: 5,
  size: [15, 20], // m de largo
  minTop: 24, // m: solo en edificios de esta altura o más
  near: 60, // m: a lo sumo a esto del camino (cartel → cruce → torre)
  apart: 55, // m entre uno y otro
  overhang: 0.3, // fracción del largo que asoma del borde de la terraza
};
// Y 3 en la Plaza Central, en el piso (pedido del 30 de noviembre): caminan
// despacio alrededor de la fuente, se detienen y giran; no persiguen. Con
// colisión. (Los bancos y los faroles de la plaza están a 11,5 m de la fuente y
// no hay árboles hasta los 20 m.)
export const PLAZA_TITANS = {
  count: 3,
  size: [10, 12], // m de largo
  radius: 16, // m: el círculo por el que caminan
  speed: 0.9, // m/s
  walk: 14, pause: 6, // s caminando y s detenidos (girando), por vuelta
};

export const SIGHT = {
  near: 30, // m: solo los bichos a menos de esto se fijan en la abeja
  nearMax: 40, // y como mucho estos (los más cercanos)
  chasers: 5, // perseguidores a la vez; si hay más, los otros se quedan mirando
  cone: Math.cos((70 * Math.PI) / 180), // ven en un cono de 70° hacia cada lado
  small: 0.5, // a la abeja chiquita la ven desde la mitad de la distancia
  lamp: 1.5, // bajo la luz de un farol, desde 1,5 veces más lejos
  alert: 1, // s: se frena y se le encienden los ojos antes de perseguir
  lose: 3, // s sin verla: vuelve a su movimiento simple
  call: 20, // m: una avispa que persigue llama a las que están a menos de esto
  lampRadius: 6, // m: «bajo la luz de un farol» (el círculo de luz en el piso)
  lampHeight: 9, // y a menos de esta altura
};

/**
 * ¿El bicho ve a la abeja?
 * bug: { x, y, z, fx, fz } (fx, fz: hacia dónde mira, en el plano); see: su distancia;
 * bee: { x, y, z, small, invisible, riding, lit } (lit: bajo un farol)
 */
export function seesBee(bug, see, bee) {
  if (bee.invisible || bee.riding) return false;
  const reach = see * (bee.small ? SIGHT.small : 1) * (bee.lit ? SIGHT.lamp : 1);
  const dx = bee.x - bug.x;
  const dy = bee.y - bug.y;
  const dz = bee.z - bug.z;
  const d = Math.hypot(dx, dy, dz);
  if (d > reach) return false;
  if (d < 1.5) return true; // pegada: la nota aunque esté detrás
  const flat = Math.hypot(dx, dz);
  if (flat < 1e-6) return true; // justo encima o debajo
  return (dx * bug.fx + dz * bug.fz) / flat >= SIGHT.cone;
}

/** ¿La abeja está bajo la luz de un farol? lamps: [{ x, y, z }] */
export function underLamp(lamps, p) {
  return lamps.some((l) => Math.abs(l.x - p.x) < SIGHT.lampRadius && Math.abs(l.z - p.z) < SIGHT.lampRadius
    && Math.hypot(l.x - p.x, l.z - p.z) < SIGHT.lampRadius && p.y - l.y < SIGHT.lampHeight);
}

// --- Ciempiés gigante --------------------------------------------------------------------
// Sale del mar por la punta oeste de la costanera, sube por la calle de x = −160
// hasta la de z = −80, dobla al este hasta la de x = −80, sube hasta la de z = 0 y
// dobla al oeste hasta el frente de la torre. Se detiene ahí, vuelve al mar por
// el mismo camino (por el otro carril) y repite.
export const GIANT = {
  length: 40, // m
  segments: 20,
  speed: 4, // m/s
  stop: 10, // s detenido frente a la torre
  lane: 2.5, // m: va por un carril; vuelve por el otro
  width: 4.2, // ancho del lomo
  height: 2.8, // alto del lomo (arriba se posa la abeja)
  seaFrom: -320, // z donde arranca, bajo el agua
  dive: 0.55, // m que baja por cada m de mar (desde la orilla)
  shore: -292, // z donde empieza a salir del agua
};
// Línea del medio del camino de ida: [x, z] (towerX: el centro de la torre)
export const giantRoute = (towerX) => [[-160, GIANT.seaFrom], [-160, -80], [-80, -80], [-80, 0], [towerX, 0]];

const offsetLine = (pts, o) => pts.map((p, i) => {
  const a = pts[Math.max(0, i - 1)];
  const b = pts[Math.min(pts.length - 1, i + 1)];
  // Normales de los tramos de antes y de después (a la izquierda del sentido)
  const n = (p0, p1) => {
    const dx = p1[0] - p0[0];
    const dz = p1[1] - p0[1];
    const l = Math.hypot(dx, dz) || 1;
    return [dz / l, -dx / l];
  };
  const n1 = i > 0 ? n(a, p) : n(p, b);
  const n2 = i < pts.length - 1 ? n(p, b) : n1;
  // En las esquinas en ángulo recto, la esquina del carril: n1 + n2
  const sx = n1[0] + n2[0];
  const sz = n1[1] + n2[1];
  const k = i === 0 || i === pts.length - 1 ? 0.5 : 1;
  return [p[0] + sx * o * k, p[1] + sz * o * k];
});
const arc = (cx, cz, r, from, to, steps = 10) => Array.from({ length: steps - 1 }, (_, k) => {
  const a = from + ((to - from) * (k + 1)) / steps;
  return [cx + r * Math.cos(a), cz + r * Math.sin(a)];
});

/**
 * El camino del ciempiés gigante, cerrado: ida (por un carril), vuelta en U
 * frente a la torre, vuelta (por el otro carril) y vuelta en U bajo el agua.
 * Devuelve { length, stopAt (dónde se detiene la cabeza: frente a la torre),
 * pointAt(s, out) → { x, y, z, dx, dz } (y: cuánto está hundido, 0 en la calle) }.
 */
export function createGiantPath(towerX) {
  const center = giantRoute(towerX);
  const o = GIANT.lane;
  const there = offsetLine(center, o);
  const back = offsetLine([...center].reverse(), o);
  const [tx, tz] = center[center.length - 1];
  const [sx, sz] = center[0];
  // Vuelta en U frente a la torre (de la punta del carril de ida a la del de
  // vuelta, por el oeste) y otra bajo el agua (por el sur)
  const turnTower = arc(tx, tz, o, Math.PI / 2, (3 * Math.PI) / 2);
  const turnSea = arc(sx, sz, o, Math.PI, 2 * Math.PI);
  const pts = [...there, ...turnTower, ...back, ...turnSea];
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = cum[pts.length];
  const stopAt = cum[there.length - 1];

  function pointAt(s, out = {}) {
    let d = ((s % length) + length) % length;
    let lo = 0;
    let hi = pts.length - 1;
    while (lo < hi) { // el último tramo con cum <= d
      const mid = (lo + hi + 1) >> 1;
      if (cum[mid] <= d) lo = mid; else hi = mid - 1;
    }
    const a = pts[lo];
    const b = pts[(lo + 1) % pts.length];
    const seg = cum[lo + 1] - cum[lo] || 1;
    d = (d - cum[lo]) / seg;
    out.x = a[0] + (b[0] - a[0]) * d;
    out.z = a[1] + (b[1] - a[1]) * d;
    out.dx = (b[0] - a[0]) / seg;
    out.dz = (b[1] - a[1]) / seg;
    // En el mar va hundido: cuanto más lejos de la orilla, más
    out.y = -Math.max(0, GIANT.shore - out.z) * GIANT.dive;
    return out;
  }

  /** Distancia (en el plano) de (x, z) al camino, ida o vuelta. */
  function distanceTo(x, z) {
    let best = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[(i + 1) % pts.length];
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
  }

  return { length, stopAt, pointAt, distanceTo, points: pts };
}

/**
 * Lo que hace el ciempiés gigante: avanza por el camino, se detiene frente a la
 * torre y sigue. s: por dónde va la cabeza (m desde el comienzo del camino).
 * update(dt) devuelve 'stopped' en el cuadro en que se detiene frente a la torre.
 */
export function createGiantBrain(path, { speed = GIANT.speed, stop = GIANT.stop } = {}) {
  let s = 0;
  let wait = 0;
  let running = false;
  let lap = 0; // vueltas completas (la parada vale una vez por vuelta)
  let stoppedLap = -1;
  return {
    start(at = 0) { s = at; running = true; wait = 0; stoppedLap = -1; lap = 0; },
    update(dt) {
      if (!running) return null;
      if (wait > 0) {
        wait = Math.max(0, wait - dt);
        return null;
      }
      const before = s;
      s += speed * dt;
      if (s >= path.length) {
        s -= path.length;
        lap++;
      }
      const passed = before < path.stopAt && s >= path.stopAt;
      if (passed && stoppedLap !== lap) {
        stoppedLap = lap;
        s = path.stopAt;
        wait = stop;
        return 'stopped';
      }
      return null;
    },
    /** Lo pone con la cabeza en s (al atraparla: unos segundos antes de la torre). */
    set(at) { s = at; wait = 0; stoppedLap = -1; running = true; },
    get s() { return s; },
    get stopped() { return wait > 0; },
    get running() { return running; },
  };
}

// --- Reina Avispa --------------------------------------------------------------------------
// La mariposa del capítulo 2 (mariposa.js) con otros números: tres veces más
// grande que una avispa, más rápida que la abeja gigante (7) y más lenta que la
// gigante acelerando (14). Choca contra la antena, el tanque de agua, la
// cúpula y el dormilón; no se pierde ni hace pasadas.
export const QUEEN = {
  speed: 8,
  openFactor: 1,
  turn: 1.7,
  radius: 1.6,
  catch: 2,
  dizzy: 4,
  stuck: 8,
  slow: 3,
  slowFactor: 0.5,
  lost: Infinity,
  minHeight: 1.2,
  maxHeight: 9,
  flybyEvery: [1e9, 1e9], // (nunca)
  flybyRange: [0, 0],
  flybyAhead: 0,
  flybySide: 0,
  flybySpeed: 1,
  flybyTime: 0,
  wait: 2.5,
  introSpeed: 2,
  introStop: 7,
  // Con una hoja (F), la abeja es invisible y la Reina pierde el rastro: va hacia
  // donde la vio por última vez y da vueltas ahí (radius m), más despacio
  // (speed, de su velocidad), sin atacarla. Si roza la antena o el tanque
  // buscando, no se marea (así la hoja no hace la pelea demasiado fácil). Al
  // terminarse la hoja la vuelve a ver y la persigue.
  search: { speed: 0.6, radius: 4 },
};

// --- Terraza de la Reina ---------------------------------------------------------------------
// Dónde va cada cosa en la terraza (torre.js arma lo que se ve). Sin Three.js:
// se prueba en Node.
//
// La Flor Recielo está dentro de una cúpula de panal de avispa (celdas
// hexagonales, semitransparente), en la esquina suroeste de la terraza: desde
// afuera se ve la flor y su brillo, y el rayo sale a través de la cúpula. Tiene
// una sola entrada, al ras del piso y del lado norte (donde llega la abeja), por
// la que solo pasa la abeja chiquita, y la tapa el bicho dormido, echado de
// costado delante. Al entrar chiquita y llegar a la flor, la cúpula se rompe.
// (Antes, la tercera prueba del 30 de noviembre: un frasco sobre un pedestal,
// en un nicho con muros y techito.)
//
// Choque de la cúpula: la parte de abajo es un anillo de cajas giradas (DOME.sides
// por banda, en dos bandas que siguen la curva), y la de arriba, discos macizos
// apilados (la abeja chiquita adentro solo necesita lugar abajo, junto a la
// flor). Las piezas se pisan entre sí: no quedan rendijas.
export const TERRACE = {
  rail: { h: 1.05, t: 0.25 }, // baranda baja alrededor
  // m alrededor de la torre que también son «la terraza»: la abeja gigante (1 m
  // de medio cuerpo) choca con la baranda de 1,05 m si vuela a menos de 2,2 m
  // del piso, y se queda del lado de afuera viendo la terraza. Antes eso no
  // contaba: la Reina no aparecía y las avispas la atrapaban ahí.
  margin: 2.5,
  above: 14, // hasta esta altura sobre el piso
};
export const DOME = {
  radius: 3.5, // m: media esfera
  inset: 0.6, // m entre la cúpula y el borde de la torre
  sides: 16, // cajas por banda del anillo de abajo
  wall: 0.45, // m de espesor del anillo
  bands: [0, 0.75, 1.65], // m: las dos bandas del anillo (de 0 a 0,85 y de 0,75 a 1,65; se pisan 10 cm)
  caps: [1.6, 2.25, 2.85, 3.5], // m: los discos macizos de arriba
  entrance: { w: 0.7, h: 0.6 }, // la entrada: solo pasa la chiquita (la gigante mide 2 m)
  overlap: 0.3, // m que el dormilón se mete en el anillo, delante de la entrada
  sleeperShift: 1.5, // m que el dormilón está corrido hacia el este (así no se sale de la terraza)
  flowerScale: 2.5, // la Recielo, agrandada (1,25 m), para que se vea desde afuera
};

/**
 * building: la torre de la Reina; sleeper: { length, across, height } (lo que
 * ocupa el bicho dormido, ya agrandado). Devuelve las medidas y lugares de la
 * terraza, las cajas de choque (colliders: [{ x, y, z, w, h, d, round?, angle? }]),
 * los obstáculos de la Reina (blockers) y las reglas onTerrace(p), inDome(p)
 * y atFlower(p, r) (adentro de la cúpula, junto a la flor).
 */
export function planTerrace(building, sleeper) {
  const top = building.y + building.h; // el piso de la terraza
  const x0 = building.x - building.w / 2;
  const x1 = building.x + building.w / 2;
  const z0 = building.z - building.d / 2;
  const z1 = building.z + building.d / 2;
  const cx = building.x;
  const cz = building.z;
  const colliders = [];
  const box = (part, b) => {
    const c = { part, ...b };
    colliders.push(c);
    return c;
  };

  // Baranda baja alrededor (la abeja pasa por arriba)
  const R = TERRACE.rail;
  for (const [w, d, x, z] of [
    [x1 - x0, R.t, cx, z0 + R.t / 2], [x1 - x0, R.t, cx, z1 - R.t / 2],
    [R.t, z1 - z0, x0 + R.t / 2, cz], [R.t, z1 - z0, x1 - R.t / 2, cz],
  ]) box('baranda', { x, y: top, z, w, h: R.h, d });

  // La cúpula de panal, en la esquina suroeste, con la Recielo adentro, en el piso
  const D = DOME;
  const Rd = D.radius;
  const dome = { x: x0 + D.inset + Rd, z: z0 + D.inset + Rd, radius: Rd, height: Rd };
  const flower = { x: dome.x, y: top, z: dome.z };
  const hemi = (y) => Math.sqrt(Math.max(0, Rd * Rd - y * y)); // radio de la cúpula a la altura y
  // Una caja del anillo: tangencial (de largo len, corrida off a lo largo), entre
  // los radios rIn y rOut, mirando hacia (ux, uz)
  const ring = (ux, uz, rIn, rOut, y0, y1, len, off = 0) => box('cupula', {
    x: dome.x + ux * (rIn + rOut) / 2 + uz * off, y: top + y0, z: dome.z + uz * (rIn + rOut) / 2 - ux * off,
    w: len, h: y1 - y0, d: rOut - rIn, angle: Math.atan2(ux, uz),
  });
  const [b0, b1, b2] = D.bands;
  const bandsOf = [
    { y0: b0, y1: b1 + 0.1, rOut: Rd }, // abajo, con la entrada
    { y0: b1, y1: b2, rOut: hemi(b1) },
  ];
  const E = D.entrance;
  for (const [k, band] of bandsOf.entries()) {
    const rIn = band.rOut - D.wall;
    const len = 2 * band.rOut * Math.tan(Math.PI / D.sides) + 0.08; // (se pisan con las vecinas)
    for (let i = 0; i < D.sides; i++) {
      const a = (i / D.sides) * Math.PI * 2; // i = 0: hacia el norte (+z)
      const ux = Math.sin(a);
      const uz = Math.cos(a);
      if (k === 0 && i === 0) {
        // La entrada: un hueco de E.w × E.h al ras del piso, entre dos costados y un dintel
        const side = (len - E.w) / 2;
        ring(ux, uz, rIn, band.rOut, band.y0, band.y1, side, -(E.w + side) / 2);
        ring(ux, uz, rIn, band.rOut, band.y0, band.y1, side, (E.w + side) / 2);
        ring(ux, uz, rIn, band.rOut, E.h, band.y1, E.w + 0.04);
        continue;
      }
      ring(ux, uz, rIn, band.rOut, band.y0, band.y1, len);
    }
  }
  // Arriba, discos macizos apilados que siguen la curva (cada uno, con el radio de su base)
  for (let k = 0; k < D.caps.length - 1; k++) {
    const r = hemi(D.caps[k]);
    box('cupula', { x: dome.x, y: top + D.caps[k], z: dome.z, w: r * 2, h: D.caps[k + 1] - D.caps[k] + 0.05, d: r * 2, round: true });
  }
  const inner = hemi(b1) - D.wall; // radio libre de adentro (abajo, junto a la flor)
  const entrance = { x: dome.x, z: dome.z + Rd, w: E.w, h: E.h };

  // Antena alta, tanque de agua y la maceta del Lirio Lazo
  const antenna = { x: x0 + 3.2, z: z1 - 3.2, h: 14 };
  box('antena', { x: antenna.x, y: top, z: antenna.z, w: 1.6, h: antenna.h + 1.2, d: 1.6, round: true });
  const tank = { x: x1 - 4, z: z0 + 4.4, r: 1.8 };
  box('tanque', { x: tank.x, y: top, z: tank.z, w: tank.r * 2, h: 4.6, d: tank.r * 2, round: true });
  const pot = { x: x1 - 3, z: cz };
  box('maceta', { x: pot.x, y: top, z: pot.z, w: 1.1, h: 0.55, d: 1.1 });

  // El bicho dormido: de costado (mira hacia +x), delante de la entrada, metido
  // overlap m en el anillo. Su caja de choque tapa toda la entrada: es más larga
  // que ancha la entrada y más alta que ella.
  const sleeperAt = { x: entrance.x + D.sleeperShift, z: entrance.z + sleeper.across / 2 - D.overlap };
  const sleeperFacing = Math.PI / 2;
  const away = {
    x: Math.min(sleeperAt.x + SLEEPER.away.x, x1 - R.t - sleeper.length / 2 - 0.3),
    z: Math.min(sleeperAt.z + SLEEPER.away.z, z1 - R.t - sleeper.across / 2 - 0.3),
  };

  // Lugares: la Reina al empezar la escena; la abeja al volver a la terraza
  // (atrapada por la Reina), del lado norte, lejos de la cúpula y del dormilón; y
  // dónde reaparece la Reina, del otro lado
  const spots = {
    queen: { x: cx + 4.5, y: top + 4, z: cz + 3.5 },
    edge: { x: x1 - 4, z: z1 - 2.5 },
    far: { x: x0 + 3, y: top + 4, z: z1 - 7 },
  };

  // La Reina: no sale de la terraza y choca con la antena, el tanque, la cúpula y el dormilón
  const sleeperBlocker = { x: sleeperAt.x, z: sleeperAt.z, r: 3.5 };
  const blockers = [
    { x: antenna.x, z: antenna.z, r: 0.9 },
    { x: tank.x, z: tank.z, r: tank.r + 0.1 },
    { x: dome.x, z: dome.z, r: Rd + 0.2 },
    sleeperBlocker,
  ];
  const bounds = { x0: x0 + R.t, x1: x1 - R.t, z0: z0 + R.t, z1: z1 - R.t };
  const M = TERRACE.margin;
  const inDome = (p) => Math.hypot(p.x - dome.x, p.z - dome.z) < inner && p.y > top && p.y < top + b2;

  return {
    top, rect: { x0, x1, z0, z1 }, center: { x: cx, z: cz },
    dome: { ...dome, inner, entrance },
    flower, antenna, tank, pot,
    sleeper: { at: sleeperAt, facing: sleeperFacing, away, blocker: sleeperBlocker },
    spots, blockers, bounds, colliders,
    margin: M,
    /** ¿p está en la terraza? (sobre la torre o junto a la baranda, por fuera, hasta above m de altura) */
    onTerrace: (p) => p.x > x0 - M && p.x < x1 + M && p.z > z0 - M && p.z < z1 + M
      && p.y > top - 1 && p.y < top + TERRACE.above,
    /** ¿p está adentro de la cúpula? */
    inDome,
    /** ¿La abeja (medio cuerpo r) llegó a la flor, adentro de la cúpula? */
    atFlower: (p, r = 0) => inDome(p) && Math.hypot(p.x - flower.x, p.z - flower.z) < REACH.flower + r,
  };
}

// El dormilón también se va en el final: camina hasta el borde norte de la
// terraza (hacia la ciudad), baja por la fachada de la torre, cabeza abajo, y
// abajo sigue caminando, se aleja y se mete bajo tierra, como los demás bichos
// que caminan. speed: m/s; walk: m que camina abajo; sink: m que se hunde.
export const SLEEPER_LEAVE = { speed: 7, walk: 14, sink: 5, corner: 0.8 };

/**
 * El camino del dormilón al irse (desde from, sobre la terraza a la altura top,
 * hasta el borde de la fachada en z = edgeZ, y abajo hasta ground). Los pies
 * del bicho van sobre el camino; la espalda, hacia afuera (up). Devuelve
 * { length, sample(s, out) → { x, y, z, fx, fy, fz, ux, uy, uz } }.
 */
export function sleeperLeavePath(from, top, edgeZ, ground) {
  const L = SLEEPER_LEAVE;
  const r = L.corner;
  const x = from.x;
  const pts = [[from.x, top, from.z, 0, 1, 0], [x, top, edgeZ - r, 0, 1, 0]];
  const A = 6;
  // Sobre el borde: de la terraza a la fachada (la espalda gira de arriba hacia afuera)
  for (let k = 1; k <= A; k++) {
    const a = (k / A) * (Math.PI / 2);
    pts.push([x, top - r + r * Math.cos(a), edgeZ - r + r * Math.sin(a), 0, Math.cos(a), Math.sin(a)]);
  }
  // Por la fachada, cabeza abajo; abajo, de la fachada al piso
  pts.push([x, ground + r, edgeZ, 0, 0, 1]);
  for (let k = 1; k <= A; k++) {
    const a = (k / A) * (Math.PI / 2);
    pts.push([x, ground + r - r * Math.sin(a), edgeZ + r - r * Math.cos(a), 0, Math.sin(a), Math.cos(a)]);
  }
  // Se aleja y se mete bajo tierra
  pts.push([x, ground, edgeZ + r + L.walk, 0, 1, 0]);
  pts.push([x, ground - L.sink, edgeZ + r + L.walk + L.sink, 0, 1, 0]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay, az] = pts[i - 1];
    const [bx, by, bz] = pts[i];
    cum.push(cum[i - 1] + Math.hypot(bx - ax, by - ay, bz - az));
  }
  const length = cum[cum.length - 1];
  function sample(s, out = {}) {
    const d = Math.min(Math.max(s, 0), length);
    let i = 1;
    while (i < pts.length - 1 && cum[i] < d) i++;
    const a = pts[i - 1];
    const b = pts[i];
    const seg = cum[i] - cum[i - 1] || 1;
    const t = (d - cum[i - 1]) / seg;
    out.x = a[0] + (b[0] - a[0]) * t;
    out.y = a[1] + (b[1] - a[1]) * t;
    out.z = a[2] + (b[2] - a[2]) * t;
    out.fx = (b[0] - a[0]) / seg; out.fy = (b[1] - a[1]) / seg; out.fz = (b[2] - a[2]) / seg;
    const ux = a[3] + (b[3] - a[3]) * t;
    const uy = a[4] + (b[4] - a[4]) * t;
    const uz = a[5] + (b[5] - a[5]) * t;
    const l = Math.hypot(ux, uy, uz) || 1;
    out.ux = ux / l; out.uy = uy / l; out.uz = uz / l;
    return out;
  }
  return { length, sample };
}

// Energía al despertar al dormilón: si tiene menos de lo que pide achicarse
// (ENERGY.minToShrink, 15), se recarga hasta reserve, así puede achicarse en la
// entrada y llegar a la flor. Adentro de la cúpula no se gasta (como en los caños).
export const DOME_ENERGY = { reserve: 30 };

// Viñetas del final (por ahora, solo texto)
export const ENDING = [
  'Al romperse la cúpula, la Flor Recielo empezó a absorber el exceso de oxígeno y el aire volvió a ser como antes.',
  'Los bichos gigantes ya no podían resistir ese aire y se marcharon de la ciudad, junto con la Reina Avispa.',
  'Tú, abejita, gracias al poder de la Primaverina, te achicaste al tamaño de una abeja real para poder respirar el nuevo aire.',
  'Los humanos salieron de la Colmena y, por primera vez en años, respiraron el aire de afuera.',
  'Era vuelve a llenarse de flores. Quizás algún día su cartel vuelva a decir Primavera.',
  'Abejas y humanos conviven bajo un nuevo cielo.',
];
