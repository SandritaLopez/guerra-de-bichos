// Plano del templo de los Lirios Lazo (capítulo 2), en metros (x, z del mundo).
// Solo datos y cuentas: no usa Three.js ni el DOM, así se prueba en Node
// (tests/capitulo2.test.js). Lo dibuja templo.js.
//
// El templo ocupa la mitad oeste del parque central (el parque mide 150 m y la
// Plaza Central está en el centro), sin tocar la plaza ni sus bancos. De sur a
// norte, cuatro sectores:
// - sala sur: columnas, con techo (salvo los agujeros por donde entra la luz)
// - patio grande: abierto, sin columnas ni techo. En el centro, un lirio
//   rodeado de escarabajos
// - sala norte: columnas, con techo
// - patio chico: abierto
// En los patios la abeja queda expuesta y la mariposa la persigue más rápido.
// Cada sala tiene una nave ancha en el medio, a lo largo (de sur a norte).

export const TEMPLE = {
  x0: -71, x1: -17, z0: -71, z1: 71, // borde de afuera de los muros
  wall: 1.5, // espesor de los muros
  floorY: 0.6, // el piso de piedra, sobre una plataforma
  height: 18, // del piso a la cara de abajo del techo
  roof: 1.2, // espesor del techo
};
export const INNER = {
  x0: TEMPLE.x0 + TEMPLE.wall, x1: TEMPLE.x1 - TEMPLE.wall,
  z0: TEMPLE.z0 + TEMPLE.wall, z1: TEMPLE.z1 - TEMPLE.wall,
};
export const ROOF_Y = TEMPLE.floorY + TEMPLE.height; // cara de abajo del techo
export const WALL_TOP = ROOF_Y + TEMPLE.roof;
export const CENTER = { x: (TEMPLE.x0 + TEMPLE.x1) / 2, z: (TEMPLE.z0 + TEMPLE.z1) / 2 };
// Pórtico hacia la Plaza Central (al este): cuánto sale del muro
export const PORTAL = { depth: 4, halfGap: 9 };
// Lo que se despeja del parque (árboles, faroles y pasto alto), con un margen
export const CLEAR = { x0: TEMPLE.x0 - 3, x1: TEMPLE.x1 + 3, z0: TEMPLE.z0 - 3, z1: TEMPLE.z1 + 3 };

export const inTemple = (x, z) => x > TEMPLE.x0 && x < TEMPLE.x1 && z > TEMPLE.z0 && z < TEMPLE.z1;

// Sectores (franjas de sur a norte, de muro a muro): salas con techo y patios abiertos
export const HALLS = [{ z0: INNER.z0, z1: -30 }, { z0: 10, z1: 50 }];
export const COURTS = [{ z0: -30, z1: 10 }, { z0: 50, z1: INNER.z1 }];
const inBand = (bands, z) => bands.some((b) => z >= b.z0 && z <= b.z1);
/** ¿(x, z) está en un patio abierto? */
export const inOpen = (x, z) => inTemple(x, z) && inBand(COURTS, z);

// Columnas: fuste de 2,5 m de diámetro, base más ancha y capitel de lirio
// abierto. Cada 7 m, con la nave del medio (x = −43,5) de 14 m.
export const COLUMN = { radius: 1.25, base: 1.5, baseH: 1.2, shaftTop: 14.2, capital: 2.2, capitalTop: 16.6 };
const COLUMN_X = [-64.5, -57.5, -50.5, -36.5, -29.5, -22.5];
export const COLUMN_ROWS = [-64, -57, -50, -43, -36, 16, 23, 30, 37, 44];
export const COLUMNS = COLUMN_X.flatMap((x) => COLUMN_ROWS.map((z) => ({ x, z })));

// Palmeras gigantes (el modelo de la playa, 3 veces más grande y con el tronco
// más recto): en las salas rompieron el piso y el techo; en los patios crecen
// sueltas
export const PALM_SCALE = 3;
export const PALMS = [
  { x: -33, z: -60.5 }, { x: -54, z: -39.5 }, // sala sur
  { x: -54, z: 19.5 }, { x: -33, z: 40.5 }, // sala norte
  { x: -62, z: -22 }, { x: -24, z: 2 }, // patio grande
  { x: -60, z: 62 }, // patio chico
].map((p) => ({ ...p, radius: 0.3 * PALM_SCALE, open: inBand(COURTS, p.z) })); // radio del pie del tronco

// Sol del capítulo 2: casi a pico, apenas desde el noreste. Los haces de luz que
// entran por los agujeros del techo caen corridos (hacia el suroeste) lo que
// marca esta dirección.
export const SUN = (() => {
  const v = { x: 8, y: 110, z: 5 };
  const l = Math.hypot(v.x, v.y, v.z);
  return { x: v.x / l, y: v.y / l, z: v.z / l };
})();
// Dónde está, en el techo, el agujero por el que entra la luz que cae en (x, z)
export const holeAbove = (p) => ({ x: p.x + (SUN.x / SUN.y) * TEMPLE.height, z: p.z + (SUN.z / SUN.y) * TEMPLE.height });

// Los 8 Lirios Lazo, bien repartidos: la misma forma, cada uno con su color de
// pétalos (color: la base; tip: la punta). El número es el de su figurita en la
// planilla. En las salas crecen bajo un haz de luz, en el centro de un espacio
// entre columnas; en los patios, al sol. El 4 está en el centro del patio
// grande, rodeado de escarabajos.
export const LILIES = [
  { x: -61, z: -60.5, colorName: 'violeta', color: 0x7b3fc4, tip: 0xc59af0 }, // 1: a la vista al llegar
  { x: -26, z: -46.5, colorName: 'fucsia', color: 0xc2307e, tip: 0xf59ccc },
  { x: -43.5, z: -39.5, colorName: 'azul', color: 0x3552c4, tip: 0x9fb2f5 },
  { x: -43.5, z: -10, colorName: 'turquesa', color: 0x1f9a9a, tip: 0x8fe3dd }, // rodeado de escarabajos
  { x: -61, z: 33.5, colorName: 'coral', color: 0xd0453a, tip: 0xf7a597 },
  { x: -26, z: 19.5, colorName: 'naranja', color: 0xe0761c, tip: 0xf8c07a },
  { x: -43.5, z: 40.5, colorName: 'perla', color: 0xc9c0dc, tip: 0xffffff },
  { x: -26, z: 60, colorName: 'limón', color: 0xd9c22e, tip: 0xfff3a0 },
].map((p, i) => ({ ...p, number: i + 1, open: inBand(COURTS, p.z) }));

// Agujeros del techo (solo en las salas): sobre cada lirio (corridos según el
// sol) y sobre cada palmera. El radio se achica si el agujero toca un muro.
const HOLE_RADIUS = 1.8;
const PALM_HOLE = 2.4;
const fitRadius = (p, r) => Math.max(0.8, Math.min(r, p.x - INNER.x0 - 0.1, INNER.x1 - p.x - 0.1, p.z - INNER.z0 - 0.1, INNER.z1 - p.z - 0.1));
export const HOLES = [
  ...LILIES.filter((l) => !l.open).map((l) => { const h = holeAbove(l); return { ...h, r: fitRadius(h, HOLE_RADIUS) }; }),
  ...PALMS.filter((p) => !p.open).map((p) => ({ x: p.x, z: p.z, r: fitRadius(p, PALM_HOLE), palm: true })),
];

// Tuberías: la boca de un caño que asoma del muro, a ras del piso (como la
// alcantarilla del capítulo 1). dir: hacia dónde mira la boca (hacia el salón).
// appearsAt: cuántos lirios hacen falta para que aparezca; opensAt: para que se
// pueda entrar (la de llegada está tapada por una reja hasta tener los 8).
export const PIPES = [
  { x: -61, z: INNER.z0, dir: { x: 0, z: 1 }, appearsAt: 0, opensAt: 8 }, // por donde llega
  { x: INNER.x0, z: -46.5, dir: { x: 1, z: 0 }, appearsAt: 2, opensAt: 2 },
  { x: INNER.x1, z: -15, dir: { x: -1, z: 0 }, appearsAt: 4, opensAt: 4 },
  { x: -43.5, z: INNER.z1, dir: { x: 0, z: -1 }, appearsAt: 6, opensAt: 6 },
];
export const PIPE = { inner: 0.16, outer: 0.22, out: 0.6, axisY: TEMPLE.floorY + 0.13 };

// Dónde arranca: chiquita, recién salida del caño de llegada, mirando al lirio 1
const ARRIVAL = PIPES[0];
export const START = {
  x: ARRIVAL.x, y: TEMPLE.floorY + 0.15, z: ARRIVAL.z + PIPE.out + 0.5,
  look: { x: LILIES[0].x, y: TEMPLE.floorY + 1, z: LILIES[0].z },
};

// Escarabajos:
// - de pasillo: cruzan cada sala de muro a muro, entre dos filas de columnas.
//   Aparecen de golpe la primera vez que la abeja se acerca y después van y vienen.
// - guardianes: tres dan vueltas alrededor del lirio 4, en el centro del patio
//   grande. Están desde el principio.
const lane = (z) => ({ x0: INNER.x0 + 2.5, z0: z, x1: INNER.x1 - 2.5, z1: z });
export const GUARD = { x: LILIES[3].x, z: LILIES[3].z, r: 6, count: 3 };
export const BEETLE_PATHS = [
  lane(-53.5), lane(26.5),
  ...Array.from({ length: GUARD.count }, (_, k) => ({ cx: GUARD.x, cz: GUARD.z, r: GUARD.r, phase: (k / GUARD.count) * Math.PI * 2 })),
];

// Desde dónde puede aparecer (o reaparecer) la mariposa: las naves y los
// patios, a 5 m del piso
export const BUTTERFLY_SPAWNS = [
  { x: -43.5, z: -55 }, { x: -43.5, z: 25 }, { x: -30, z: -15 },
  { x: -58, z: 0 }, { x: -50, z: 58 }, { x: -28, z: 60 },
].map((p) => ({ ...p, y: TEMPLE.floorY + 5 }));

// Lo que tapa la vista y choca a la mariposa (en el plano: círculos)
export const BLOCKERS = [
  ...COLUMNS.map((c) => ({ x: c.x, z: c.z, r: COLUMN.radius })),
  ...PALMS.map((p) => ({ x: p.x, z: p.z, r: p.radius })),
];

/** El primer círculo con el que se superpone un círculo de radio r en p, o null. */
export function hitBlocker(p, r, blockers = BLOCKERS) {
  return blockers.find((b) => Math.hypot(p.x - b.x, p.z - b.z) < b.r + r) ?? null;
}

/** ¿El segmento de a a b (en el plano) pasa por algún círculo? */
export function segmentBlocked(a, b, blockers = BLOCKERS) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  return blockers.some((c) => {
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / len2)) : 0;
    return Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z) < c.r;
  });
}

/**
 * Un lugar libre a `away` m de spot (adentro del salón, sin columnas ni
 * palmeras a menos de radius + 0,4 m), probando primero del lado del centro del
 * templo. Para dejar a la abeja cerca de un lirio (juego2.js). null si no hay.
 */
export function clearSpotNear(spot, away, radius) {
  const toCenter = Math.atan2(CENTER.z - spot.z, CENTER.x - spot.x);
  for (let k = 0; k < 16; k++) {
    const a = toCenter + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
    const q = { x: spot.x + Math.cos(a) * away, z: spot.z + Math.sin(a) * away };
    const inside = q.x > INNER.x0 + radius && q.x < INNER.x1 - radius && q.z > INNER.z0 + radius && q.z < INNER.z1 - radius;
    if (inside && !hitBlocker(q, radius + 0.4)) return q;
  }
  return null;
}

/** Punto más cercano a p sobre el segmento de a a b (en el plano). */
export function closestOnSegment(p, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2)) : 0;
  return { x: a.x + dx * t, z: a.z + dz * t, t };
}
