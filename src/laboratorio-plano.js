// Plano del laboratorio abandonado (capítulo 3), en metros. Solo datos y
// cuentas: no usa Three.js ni el DOM, así se prueba en Node
// (tests/capitulo3.test.js). Lo dibuja laboratorio.js.
//
// El laboratorio es un escenario propio, como el templo del capítulo 2: está
// fuera de la ciudad (al este, pasando el borde) y, mientras se juega, la ciudad
// no se dibuja. En el mapa se marca al este del parque (main.js).
//
// Cinco partes, en fila (coordenadas locales: x hacia el este, z hacia el norte):
// - sala de llegada (al sur): la boca del caño por donde llega y el tubo de
//   ventilación; por los dos se escapa
// - pasillo largo: une la sala de llegada con el jardín
// - jardín experimental: un invernadero grande, de techo de vidrio roto, con
//   caminos de piedra, canteros y, en el medio, el cantero vacío de la Recielo
//   con su placa iluminada
// - oficina (al este del jardín): la computadora del último humano, debajo de
//   una pantalla enorme; mesas, sillas y computadoras tiradas
// - patio de las plantas (al norte de la oficina, a cielo abierto): la Planta
//   acorazada y sus hojas caídas
// Los ciempiés andan por todo, salvo el patio de las plantas.

export const ORIGIN = { x: 300, z: 0 }; // dónde está el laboratorio en el mundo
export const FLOOR_Y = 0;
const WALL = 0.4; // espesor de las paredes

// Lo local al mundo
const w = (x, z) => ({ x: ORIGIN.x + x, z: ORIGIN.z + z });

// Salas: rectángulos (por dentro de las paredes) y altura del techo
const room = (x0, x1, z0, z1, ceiling) => ({
  x0: ORIGIN.x + x0, x1: ORIGIN.x + x1, z0: ORIGIN.z + z0, z1: ORIGIN.z + z1, ceiling,
});
export const ROOMS = {
  arrival: room(-10, 10, -50, -34, 6),
  hall: room(-3, 3, -34, 0, 5),
  garden: room(-20, 20, 0, 36, 12), // (el techo de vidrio)
  office: room(20, 34, 10, 26, 5),
  patio: room(20, 34, 26, 40, 9), // (a cielo abierto: una tapa invisible)
};
// Las salas en fila, de la llegada al patio: para ir de una a otra se pasa por las del medio
export const ORDER = ['arrival', 'hall', 'garden', 'office', 'patio'];
export const GARDEN_WALL = 2.5; // m: hasta acá, pared de hormigón; arriba, vidrio
export const OPEN_ROOMS = ['garden', 'patio']; // sin techo que se vea

const inRect = (r, x, z, margin = 0) => x > r.x0 + margin && x < r.x1 - margin && z > r.z0 + margin && z < r.z1 - margin;
/** La sala en la que está (x, z), o null (en una pared o una puerta). */
export function roomAt(x, z) {
  for (const [name, r] of Object.entries(ROOMS)) if (inRect(r, x, z)) return name;
  return null;
}
// (de afuera de las salas, con un margen: todo el laboratorio)
export const BOUNDS = room(-22, 36, -52, 42, 12);
export const inLab = (x, z) => inRect(BOUNDS, x, z);

// Puertas entre salas vecinas (en ORDER): centro y ancho
const door = (x, z, width, alongX) => ({ ...w(x, z), width, alongX });
export const DOORS = {
  'arrival-hall': door(0, -34, 6, true),
  'hall-garden': door(0, 0, 6, true),
  'garden-office': door(20, 18, 6, false),
  'office-patio': door(27, 26, 6, true),
};

// Paredes: segmentos [x0, z0, x1, z1] (locales) con su alto. Los huecos son las puertas.
const SEGMENTS = [
  // Sala de llegada
  [-10, -50, 10, -50, 6], [-10, -50, -10, -34, 6], [10, -50, 10, -34, 6],
  [-10, -34, -3, -34, 6], [3, -34, 10, -34, 6],
  // Pasillo
  [-3, -34, -3, 0, 5], [3, -34, 3, 0, 5],
  // Jardín (la pared del este la comparte con la oficina y el patio)
  [-20, 0, -3, 0, 12], [3, 0, 20, 0, 12], [-20, 0, -20, 36, 12], [-20, 36, 20, 36, 12],
  [20, 0, 20, 15, 12], [20, 21, 20, 36, 12],
  // Oficina
  [20, 10, 34, 10, 5], [34, 10, 34, 26, 5], [20, 26, 24, 26, 5], [30, 26, 34, 26, 5],
  // Patio de las plantas
  [20, 36, 20, 40, 9], [20, 40, 34, 40, 9], [34, 26, 34, 40, 9],
];
// Cajas de colisión { x, y, z, w, h, d } (y = base), en el mundo
const box = (x, y, z, bw, h, d, extra = {}) => ({ x, y, z, w: bw, h, d, ...extra });
export const WALLS = SEGMENTS.map(([x0, z0, x1, z1, h]) => {
  const a = w(x0, z0);
  const b = w(x1, z1);
  const alongX = z0 === z1;
  return box((a.x + b.x) / 2, FLOOR_Y, (a.z + b.z) / 2,
    alongX ? Math.abs(b.x - a.x) + WALL : WALL, h, alongX ? WALL : Math.abs(b.z - a.z) + WALL, { height: h });
});
// Dinteles: encima de cada puerta, la pared sigue hasta el techo más alto de las
// dos salas (si no, la abeja podría salir volando por arriba de la puerta)
export const DOOR_HEIGHT = 4.2;
const ceilingOf = (name) => ROOMS[name].ceiling;
export const LINTELS = Object.entries(DOORS).map(([key, d]) => {
  const top = Math.max(...key.split('-').map(ceilingOf));
  return box(d.x, FLOOR_Y + DOOR_HEIGHT, d.z, d.alongX ? d.width + WALL : WALL, top - DOOR_HEIGHT, d.alongX ? WALL : d.width + WALL, { height: top });
});
// Techos: tapas encima de cada sala (las del jardín y el patio no se ven)
export const CEILINGS = Object.entries(ROOMS).map(([name, r]) => box(
  (r.x0 + r.x1) / 2, FLOOR_Y + r.ceiling, (r.z0 + r.z1) / 2, r.x1 - r.x0 + WALL * 2, 0.4, r.z1 - r.z0 + WALL * 2,
  { room: name, hidden: OPEN_ROOMS.includes(name) },
));

// --- Jardín experimental -------------------------------------------------------------
// Caminos de piedra en cruz: de la puerta del pasillo al cantero de la Recielo, y
// de ahí a la puerta de la oficina. Los canteros, en los cuatro cuartos.
export const PATHS = [
  { ...w(0, 9), w: 4, d: 18 }, // de la puerta del pasillo al cantero
  { ...w(10, 18), w: 20, d: 4 }, // del cantero a la oficina
  { ...w(0, 27), w: 4, d: 18 },
  { ...w(-10, 18), w: 20, d: 4 },
];
export const RECIELO_BED = { ...w(0, 18), w: 3.4, d: 3.4, h: 0.8 };
export const BEDS = [
  RECIELO_BED,
  { ...w(-11, 8), w: 6, d: 4, h: 0.6 }, { ...w(11, 8), w: 6, d: 4, h: 0.6 },
  { ...w(-11, 28), w: 6, d: 4, h: 0.6 }, { ...w(11, 28), w: 6, d: 4, h: 0.6 },
  { ...w(-16, 18), w: 3, d: 6, h: 0.6 },
];
// La placa iluminada, delante del cantero vacío (mirando al sur, hacia la entrada)
export const PLAQUE = { ...w(0, 18 - 2.8), y: FLOOR_Y + 1.1, text: ['Flor Recielo.', 'La esperanza de la humanidad'] };
// El tablero de la placa: su centro (sobre el atril) y cuánto se inclina hacia
// arriba (rad): la cara mira al sur y al cielo, para leerla desde arriba (antes
// se inclinaba hacia abajo)
export const PLAQUE_BOARD = { y: PLAQUE.y + 0.2, tilt: 0.6 };
// Escena del cantero vacío: la abeja vuela sola hasta acá, delante de la placa
// y un poco más arriba, y la lee (antes se quedaba en la puerta del jardín, a
// unos 15 m)
export const PLAQUE_VIEW = { x: PLAQUE.x, y: FLOOR_Y + 2.1, z: PLAQUE.z - 1.6 };
// Bancos a los costados del camino y faroles bajos
export const GARDEN_BENCHES = [{ ...w(-4.5, 10), angle: Math.PI / 2 }, { ...w(4.5, 26), angle: Math.PI / 2 }];
export const GARDEN_LAMPS = [w(-3, 4), w(3, 4), w(-3, 14), w(3, 14), w(8, 16), w(16, 16), w(-3, 22), w(3, 22), w(-8, 20), w(-16, 22)];

// --- Oficina -------------------------------------------------------------------------
// La computadora del último humano: escritorio contra la pared del este, con la
// pantalla mirando al oeste. Arriba, en la pared, la pantalla enorme.
export const DESK = { ...w(33, 18), w: 1.6, d: 3.4, h: 0.9 };
export const SCREEN = { ...w(32.7, 18), y: FLOOR_Y + 1.35 };
export const BIG_SCREEN = { ...w(33.75, 18), y: FLOOR_Y + 3.3, width: 8, height: 2.6 };
// Mesas (una volcada), sillas y computadoras tiradas en el piso
export const TABLES = [
  { ...w(24.5, 13), w: 3.2, d: 1.4, h: 0.8 }, { ...w(29.5, 13), w: 3.2, d: 1.4, h: 0.8 },
  { ...w(23, 23.4), w: 2.6, d: 1.3, h: 0.8 },
  { ...w(32, 23.6), w: 2.6, d: 1.3, h: 0.8, fallen: true },
];
export const CHAIRS = [
  { ...w(24, 14.6), angle: 0.3 }, { ...w(28.6, 11.6), angle: 2.8, fallen: true }, { ...w(30.6, 14.8), angle: -0.4 },
  { ...w(22.4, 21.6), angle: 1.2, fallen: true }, { ...w(30.5, 21.4), angle: 2.2 },
];
export const FLOOR_COMPUTERS = [
  { ...w(26.8, 15.6), angle: 0.6 }, { ...w(31.2, 16.2), angle: -1.1, cracked: true },
  { ...w(22.2, 16.8), angle: 2.4 }, { ...w(26, 20.4), angle: -2.6, cracked: true }, { ...w(33, 12), angle: 1.9 },
];

// --- Patio de las plantas ------------------------------------------------------------
// La Planta acorazada en el medio, rodeada de canteros con plantas; sus hojas
// caídas, en el piso delante de ella
export const ARMORED_PLANT = { ...w(27, 35), r: 0.9 };
export const PATIO_BEDS = [
  { ...w(21.6, 33), w: 2.4, d: 12, h: 0.5 }, { ...w(32.4, 33), w: 2.4, d: 12, h: 0.5 },
  { ...w(27, 38.6), w: 8, d: 2.2, h: 0.5 },
];
export const LEAVES = [w(25.6, 31.4), w(28.2, 31), w(27, 30.2)];
export const LEAVES_CENTER = {
  x: LEAVES.reduce((s, l) => s + l.x, 0) / LEAVES.length,
  z: LEAVES.reduce((s, l) => s + l.z, 0) / LEAVES.length,
};

// --- Caños ---------------------------------------------------------------------------
// Como los del templo: la boca de un caño que asoma de la pared, a ras del piso.
// dir: hacia dónde mira la boca. El primero es por donde llega; el segundo, el
// tubo de ventilación. Por los dos se sale al capítulo 4.
export const PIPE_AXIS_Y = FLOOR_Y + 0.13;
export const PIPES = [
  { ...w(-5, -50 + WALL / 2), dir: { x: 0, z: 1 } }, // por donde llega
  { ...w(-10 + WALL / 2, -40), dir: { x: 1, z: 0 } }, // tubo de ventilación
];

// --- Ciempiés ------------------------------------------------------------------------
// Por dónde bajan: dos por el techo de vidrio roto del jardín, dos por los
// ductos del pasillo y uno en la sala de llegada. Todos lejos de la oficina,
// donde está la abeja cuando suena la alarma: hay tiempo para reaccionar.
export const VENTS = [
  { ...w(12, 18), ceiling: ROOMS.garden.ceiling, glass: true },
  { ...w(-12, 23), ceiling: ROOMS.garden.ceiling, glass: true },
  { ...w(0, -10), ceiling: ROOMS.hall.ceiling },
  { ...w(0, -25), ceiling: ROOMS.hall.ceiling },
  { ...w(5, -42), ceiling: ROOMS.arrival.ceiling },
];
const ZONE_ROOMS = ['arrival', 'hall', 'garden', 'office'];
// (las puertas entre esas salas, para que puedan pasar de una a otra)
const doorRect = (d) => (d.alongX
  ? { x0: d.x - d.width / 2, x1: d.x + d.width / 2, z0: d.z - 1, z1: d.z + 1 }
  : { x0: d.x - 1, x1: d.x + 1, z0: d.z - d.width / 2, z1: d.z + d.width / 2 });
const ZONE_DOORS = ['arrival-hall', 'hall-garden', 'garden-office'].map((k) => doorRect(DOORS[k]));
/** ¿(x, z) está donde pueden andar los ciempiés (con un margen a las paredes)? */
export const inCentipedeZone = (x, z, margin = 0.5) => ZONE_ROOMS.some((n) => inRect(ROOMS[n], x, z, margin))
  || ZONE_DOORS.some((d) => x > d.x0 + margin && x < d.x1 - margin && z > d.z0 && z < d.z1);

/**
 * Hacia dónde ir desde from para llegar a to: si están en salas distintas, la
 * puerta que lleva hacia la sala de to (las salas están en fila); si no, to.
 */
export function route(from, to) {
  const a = ORDER.indexOf(roomAt(from.x, from.z));
  const b = ORDER.indexOf(roomAt(to.x, to.z));
  if (a < 0 || b < 0 || a === b) return to;
  const next = a < b ? a + 1 : a - 1;
  const key = [ORDER[Math.min(a, next)], ORDER[Math.max(a, next)]].join('-');
  const d = DOORS[key];
  // Un poco más allá de la puerta, del lado de la sala siguiente
  const r = ROOMS[ORDER[next]];
  if (d.alongX) return { x: d.x, z: d.z + 1.2 * Math.sign((r.z0 + r.z1) / 2 - d.z) };
  return { x: d.x + 1.2 * Math.sign((r.x0 + r.x1) / 2 - d.x), z: d.z };
}

// --- Luces ---------------------------------------------------------------------------
// Al principio, blancas; al tomar las hojas, rojas (la alarma)
export const LIGHTS = [
  { ...w(0, -42), y: FLOOR_Y + 5.5 }, { ...w(0, -24), y: FLOOR_Y + 4.6 }, { ...w(0, -8), y: FLOOR_Y + 4.6 },
  { ...w(-19.6, 30), y: FLOOR_Y + 5, wall: true, dx: 1 }, { ...w(27, 18), y: FLOOR_Y + 4.6 },
  { ...w(33.6, 33), y: FLOOR_Y + 4, wall: true, dx: -1 },
];

// Dónde arranca: chiquita, recién salida del caño de llegada, mirando hacia el pasillo
const ARRIVAL_PIPE = PIPES[0];
export const START = {
  x: ARRIVAL_PIPE.x, y: FLOOR_Y + 0.15, z: ARRIVAL_PIPE.z + 1.1,
  look: { ...w(0, -34), y: FLOOR_Y + 1.5 },
};
// Si la atrapan los ciempiés: vuelve a la oficina, mirando al jardín
export const RETRY = { ...w(24, 16), look: { ...w(12, 18), y: FLOOR_Y + 1 } };

// --- Línea de vista -----------------------------------------------------------------

/** ¿El segmento de a a b (en el plano) cruza el rectángulo de la caja c? */
function segmentHitsBox(a, b, c) {
  // Liang–Barsky contra el rectángulo de la caja
  const x0 = c.x - c.w / 2;
  const x1 = c.x + c.w / 2;
  const z0 = c.z - c.d / 2;
  const z1 = c.z + c.d / 2;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dz, a.z - z0], [dz, z1 - a.z]]) {
    if (p === 0) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return false;
    }
  }
  return true;
}
/** ¿Una pared tapa la vista de a a b? */
export const wallBetween = (a, b, walls = WALLS) => walls.some((c) => segmentHitsBox(a, b, c));
