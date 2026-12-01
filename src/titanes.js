import * as THREE from 'three';
import { TITANS, PLAZA_TITANS } from './capitulo4.js';
import { beetleGeometry, BEETLE_NECK, createBugMaterial, createBugMesh, writePose } from './enjambre.js';

// Escarabajos gigantes de las terrazas (capítulo 4), como King Kong subido a un
// edificio: entre 4 y 6, de 15 a 20 m, en edificios altos que se ven desde el
// camino a la torre. Ocupan buena parte de la terraza y asoman la cabeza por el
// borde, hacia la calle. Giran la cabeza, se apoyan en el borde y se acomodan,
// pero no persiguen: son paisaje (pedido de la autora del 30 de noviembre). Y
// 2 o 3 más chicos (10 a 12 m) en el piso de la Plaza Central, caminando
// despacio alrededor de la fuente.
//
// planTitans: dónde va cada uno (sin Three.js: se prueba en Node).
// createTitans: cómo se ven (dos InstancedMesh: cuerpo y cabeza, que gira aparte).

const SIDES = { '+x': [1, 0], '-x': [-1, 0], '+z': [0, 1], '-z': [0, -1] };
const RISE = 3; // s: lo que tardan en aparecer

// Distancia de (x, z) a una línea quebrada (exportada: juego4.js la usa para el camino a la torre)
export { toLine };

// Distancia de (x, z) a una línea quebrada [[x, z], ...]
function toLine(x, z, line) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/**
 * buildings: los de la ciudad; route: el camino a la torre, [[x, z], ...] (se
 * miden las distancias contra él); skip(b): edificios que no sirven (la torre);
 * random: createRandom(...). Devuelve [{ id, x, y, z, yaw, size, phase }]: y, el
 * piso de la terraza; yaw, hacia dónde mira (hacia la calle).
 */
export function planTitans({ buildings, route, skip = () => false, random }) {
  const T = TITANS;
  const candidates = buildings
    .filter((b) => !skip(b))
    .map((b) => ({ b, roof: b.blocks[b.blocks.length - 1] }))
    .filter(({ roof }) => roof.y + roof.h >= T.minTop && Math.min(roof.w, roof.d) >= 8)
    .map((c) => ({ ...c, d: toLine(c.roof.x, c.roof.z, route) }))
    .filter((c) => c.d < T.near)
    .sort((a, b) => (b.roof.y + b.roof.h) - (a.roof.y + a.roof.h));
  const titans = [];
  for (const { b, roof } of candidates) {
    if (titans.length >= T.count) break;
    if (titans.some((t) => Math.hypot(t.x - roof.x, t.z - roof.z) < T.apart)) continue;
    // Mira hacia la calle que da al camino: el lado a la calle más cercano a él
    const sides = (b.streetSides?.length ? b.streetSides : Object.keys(SIDES)).map((s) => SIDES[s]);
    const edge = (n) => [roof.x + n[0] * roof.w / 2, roof.z + n[1] * roof.d / 2];
    const [nx, nz] = sides.sort((p, q) => toLine(...edge(p), route) - toLine(...edge(q), route))[0];
    const size = T.size[0] + (T.size[1] - T.size[0]) * random.next();
    // Asoma del borde: el centro, adentro de la terraza; la cabeza, afuera
    const inside = size * (0.5 - T.overhang);
    const [ex, ez] = edge([nx, nz]);
    titans.push({
      id: b.id, size, phase: random.range(0, Math.PI * 2),
      x: nx ? ex - nx * inside : roof.x,
      z: nz ? ez - nz * inside : roof.z,
      y: roof.y + roof.h,
      yaw: Math.atan2(nx, nz),
    });
  }
  return titans;
}

/**
 * Los escarabajos gigantes de la Plaza Central (en el piso): repartidos en el
 * círculo alrededor de la fuente (center), de PLAZA_TITANS.size de largo, todos
 * para el mismo lado. Devuelve entradas como las de planTitans, con walker.
 */
export function planPlazaTitans({ center = { x: 0, z: 0 }, random }) {
  const P = PLAZA_TITANS;
  const dir = random.pick([-1, 1]);
  return Array.from({ length: P.count }, (_, k) => ({
    id: `plaza-${k + 1}`,
    size: P.size[0] + (P.size[1] - P.size[0]) * random.next(),
    phase: random.range(0, Math.PI * 2),
    a0: (k / P.count) * Math.PI * 2 + random.range(-0.3, 0.3),
    dir,
    x: 0, y: 0, z: 0, yaw: 0,
    walker: { ...P, cx: center.x, cz: center.z },
  }));
}

/**
 * titans: los de planTitans y planPlazaTitans. floorAt(x, z): el piso (para
 * los que caminan). Devuelve { group, colliders, update(dt), leave() }. (Una
 * caja girada por escarabajo: la abeja choca con él; la de los que caminan se
 * mueve con ellos.)
 */
export function createTitans(titans, { floorAt = () => 0 } = {}) {
  const group = new THREE.Group();
  group.name = 'escarabajos gigantes de las terrazas';
  const { material, uniforms } = createBugMaterial({ legs: 0.25 });
  const body = createBugMesh(beetleGeometry(1, false, 'body'), material, titans.length, { rate: 1.2 });
  const head = createBugMesh(beetleGeometry(1, false, 'head'), material, titans.length, { rate: 1.2 });
  group.add(body.mesh, head.mesh);
  titans.forEach((t, i) => {
    body.anim[i * 4] = t.phase;
    head.anim[i * 4 + 2] = 0.35; // los ojos, con un brillo suave
  });
  const colliders = titans.map((t) => ({
    x: t.x + Math.sin(t.yaw) * t.size * 0.1, y: t.y, z: t.z + Math.cos(t.yaw) * t.size * 0.1,
    w: t.size * 0.7, h: t.size * 0.46, d: t.size * 0.95, angle: t.yaw,
  }));
  let time = 0;
  let away = -1; // s desde que se van (el final): se achican y desaparecen
  let shown = -1; // s desde que aparecieron (−1: todavía no: antes de moverse no hay ningún bicho)
  const heights = colliders.map((c) => c.h);
  for (const c of colliders) c.h = 0; // (sin choque hasta que aparecen)

  function update(dt) {
    time += dt;
    uniforms.uTime.value = time;
    if (away >= 0) away += dt;
    if (shown >= 0) shown += dt;
    const k = shown < 0 ? 0 : away < 0 ? 1 : Math.max(0, 1 - away / 7);
    // Al aparecer suben desde abajo: los de las terrazas, desde detrás del borde;
    // los de la plaza, saliendo de la tierra
    const rise = shown < 0 ? 0 : Math.min(1, shown / RISE);
    const sink = (1 - rise * rise * (3 - 2 * rise));
    titans.forEach((t, i) => {
      if (k <= 0) {
        writePose(body.mesh.instanceMatrix.array, i, 0, -1000, 0, 0, 0, 1, 0, 1, 0, 0);
        writePose(head.mesh.instanceMatrix.array, i, 0, -1000, 0, 0, 0, 1, 0, 1, 0, 0);
        return;
      }
      const size = t.size * k;
      const ph = t.phase;
      let yaw;
      let lean;
      let shift;
      if (t.walker) {
        // Los de la plaza: caminan por su círculo, se detienen y giran
        const P = t.walker;
        const cycle = P.walk + P.pause;
        const r = (time + ph * 3) % cycle;
        const walked = Math.floor((time + ph * 3) / cycle) * P.walk + Math.min(r, P.walk);
        const a = t.a0 + (t.dir * walked * P.speed) / P.radius;
        t.x = P.cx + P.radius * Math.cos(a);
        t.z = P.cz + P.radius * Math.sin(a);
        t.y = floorAt(t.x, t.z);
        const turning = r > P.walk ? Math.sin(((r - P.walk) / P.pause) * Math.PI) : 0;
        yaw = Math.atan2(-Math.sin(a) * t.dir, Math.cos(a) * t.dir) + 0.7 * turning * Math.sin(ph * 5 + 1);
        lean = 0;
        shift = r < P.walk ? 1 : 0.6 * turning;
        Object.assign(colliders[i], {
          x: t.x + Math.sin(yaw) * t.size * 0.1, y: t.y, z: t.z + Math.cos(yaw) * t.size * 0.1, angle: yaw,
        });
      } else {
        // Se acomoda (gira un poco el cuerpo) y cada tanto se apoya en el borde
        yaw = t.yaw + 0.14 * Math.sin(time * 0.13 + ph);
        lean = 0.13 * Math.max(0, Math.sin(time * 0.21 + ph * 1.3)) ** 2;
        shift = Math.abs(Math.cos(time * 0.13 + ph)); // mientras se acomoda, mueve las patas
      }
      const fx = Math.sin(yaw) * Math.cos(lean);
      const fy = -Math.sin(lean);
      const fz = Math.cos(yaw) * Math.cos(lean);
      const ux = Math.sin(yaw) * Math.sin(lean);
      const uy = Math.cos(lean);
      const uz = Math.cos(yaw) * Math.sin(lean);
      const y = t.y - sink * t.size * 0.6;
      writePose(body.mesh.instanceMatrix.array, i, t.x, y, t.z, fx, fy, fz, ux, uy, uz, size);
      body.anim[i * 4 + 1] = away >= 0 ? 1 : t.walker ? shift : 0.15 + 0.5 * shift * shift;
      // La cabeza gira a un lado y al otro, como si mirara la calle (y baja al apoyarse)
      const look = 0.65 * Math.sin(time * 0.37 + ph) + 0.2 * Math.sin(time * 1.1 + ph * 3);
      const nodX = Math.sin(time * 0.5 + ph) * 0.08 + lean * 1.5;
      const rx = uy * fz - uz * fy; // derecha = arriba × adelante
      const ry = uz * fx - ux * fz;
      const rz = ux * fy - uy * fx;
      let hx = fx * Math.cos(look) + rx * Math.sin(look);
      let hy = fy * Math.cos(look) + ry * Math.sin(look) - nodX;
      let hz = fz * Math.cos(look) + rz * Math.sin(look);
      const l = Math.hypot(hx, hy, hz);
      hx /= l; hy /= l; hz /= l;
      const nx = t.x + ux * BEETLE_NECK.y * size + fx * BEETLE_NECK.z * size;
      const ny = y + uy * BEETLE_NECK.y * size + fy * BEETLE_NECK.z * size;
      const nz = t.z + uz * BEETLE_NECK.y * size + fz * BEETLE_NECK.z * size;
      writePose(head.mesh.instanceMatrix.array, i, nx, ny, nz, hx, hy, hz, ux, uy, uz, size);
    });
    for (const b of [body, head]) {
      b.mesh.instanceMatrix.needsUpdate = true;
      b.attr.needsUpdate = true;
    }
  }
  update(0);
  return {
    group,
    colliders,
    update,
    /** Aparecen (con el primer movimiento de la abeja, junto con la alarma). */
    show() {
      if (shown >= 0) return;
      shown = 0;
      colliders.forEach((c, i) => { c.h = heights[i]; });
    },
    /** Se van (el final): se achican hasta desaparecer y dejan de chocar. */
    leave() {
      if (away >= 0) return;
      away = 0;
      for (const c of colliders) c.h = 0;
    },
  };
}
