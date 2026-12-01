import * as THREE from 'three';
import { TEMPLE, closestOnSegment } from './templo-plano.js';
import { EYES } from './enjambre.js'; // (ojos verdes, como los escarabajos de todos los capítulos)

// Escarabajos gigantes del capítulo 2. Los de pasillo cruzan una sala de un
// muro al otro, entre dos filas de columnas: la primera vez que la abeja se
// acerca, aparecen de golpe y después van y vienen, cortando el camino. Los
// guardianes dan vueltas alrededor del lirio del centro del patio grande. Si choca con la
// abeja, la empuja hacia atrás y le quita energía (no la mata). El polen lo
// frena un rato (pesa demasiado para quedar pegado) y el canto de aves lo
// congela 2 s.
//
// createBeetleBrain: lo que hace (sin Three.js: se prueba en Node).
// createBeetles: cómo se ven.

export const BEETLE = {
  speed: 2.5, // m/s
  slow: 3, slowFactor: 0.25, // frenado con polen
  length: 3.2, width: 2, height: 1.7,
  trigger: 9, // aparece si la abeja pasa a menos de 9 m de su pasillo
  appearAway: 6, // aparece a 6 m de la abeja, sobre el pasillo
  push: 9, lift: 2.5, // empujón (m/s)
  damage: 20, // energía que quita cada choque
  cooldown: 1.2, // s entre choques
};

// path (BEETLE_PATHS de templo-plano.js):
// - pasillo: { x0, z0, x1, z1 }. Escondido hasta que la abeja se acerca; después
//   va y viene
// - ronda: { cx, cz, r, phase }. Un guardián que da vueltas alrededor de un
//   punto (el lirio del patio), visible desde el principio
export function createBeetleBrain(path, { floorY = TEMPLE.floorY, params = BEETLE } = {}) {
  const B = params;
  const round = path.r !== undefined;
  const a = { x: path.x0 ?? 0, z: path.z0 ?? 0 };
  const b = { x: path.x1 ?? 0, z: path.z1 ?? 0 };
  const len = round ? Math.PI * 2 * path.r : Math.hypot(b.x - a.x, b.z - a.z);
  let state = round ? 'walk' : 'hidden';
  let t = round ? path.phase / (Math.PI * 2) : 0; // pasillo: 0 en a, 1 en b; ronda: vueltas
  let prevT = t; // dónde estaba antes de moverse en este cuadro (para rebotar)
  let pace = 1; // ronda: más rápido o más lento para quedar repartidos (paceGuards)
  let heading = 1; // hacia b (+1) o hacia a (−1)
  let slowFor = 0;
  let frozenFor = 0;
  let cooldown = 0;
  const pos = { x: a.x, z: a.z };
  const dir = () => {
    if (round) {
      const angle = t * Math.PI * 2;
      return { x: -Math.sin(angle), z: Math.cos(angle) }; // tangente: gira en sentido antihorario
    }
    return { x: ((b.x - a.x) / len) * heading, z: ((b.z - a.z) / len) * heading };
  };

  function place() {
    if (round) {
      const angle = t * Math.PI * 2;
      pos.x = path.cx + Math.cos(angle) * path.r;
      pos.z = path.cz + Math.sin(angle) * path.r;
      return;
    }
    pos.x = a.x + (b.x - a.x) * t;
    pos.z = a.z + (b.z - a.z) * t;
  }
  place();

  // bee: { x, y, z, r }. Devuelve los eventos del cuadro: { type: 'appear' } y
  // { type: 'hit', push: { x, y, z } }
  function update(dt, bee) {
    const events = [];
    if (state === 'hidden') {
      const near = closestOnSegment(bee, a, b);
      if (Math.hypot(bee.x - near.x, bee.z - near.z) > B.trigger) return events;
      // Aparece sobre el pasillo, a unos metros de la abeja, hacia el lado con
      // más lugar, y va hacia ella
      const away = B.appearAway / len;
      const forward = near.t + away <= 1;
      t = forward ? near.t + away : Math.max(0, near.t - away);
      heading = forward ? -1 : 1;
      state = 'walk';
      place();
      events.push({ type: 'appear' });
      return events;
    }
    slowFor = Math.max(0, slowFor - dt);
    frozenFor = Math.max(0, frozenFor - dt);
    cooldown = Math.max(0, cooldown - dt);
    prevT = t;
    if (frozenFor <= 0) {
      const speed = B.speed * (slowFor > 0 ? B.slowFactor : 1) * (round ? pace : 1);
      t += (heading * speed * dt) / len;
      if (round) {
        t %= 1;
      } else if (t >= 1 || t <= 0) {
        t = Math.min(1, Math.max(0, t));
        heading = -heading;
      }
      place();
    }
    // Choque: el cuerpo es un segmento a lo largo del pasillo, de ancho width
    const d = dir();
    const half = (B.length - B.width) / 2;
    const near = closestOnSegment(bee, { x: pos.x - d.x * half, z: pos.z - d.z * half }, { x: pos.x + d.x * half, z: pos.z + d.z * half });
    const dx = bee.x - near.x;
    const dz = bee.z - near.z;
    const distance = Math.hypot(dx, dz);
    if (cooldown <= 0 && distance < B.width / 2 + bee.r && bee.y < floorY + B.height + bee.r) {
      cooldown = B.cooldown;
      const nx = distance > 1e-3 ? dx / distance : -d.x;
      const nz = distance > 1e-3 ? dz / distance : -d.z;
      events.push({ type: 'hit', push: { x: nx * B.push, y: B.lift, z: nz * B.push } });
    }
    return events;
  }

  return {
    update,
    hitByPollen() { if (state !== 'hidden') slowFor = B.slow; },
    /**
     * Chocó con otro bicho: vuelve a donde estaba antes de moverse en este
     * cuadro y, en un pasillo, da la vuelta (rebota). Un guardián espera.
     */
    bounce() {
      if (state === 'hidden') return;
      t = prevT;
      place();
      if (!round) heading = -heading;
    },
    /** Ronda: avance en vueltas (0 a 1) y ritmo (lo usa paceGuards). */
    get turn() { return t; },
    set pace(value) { pace = value; },
    freeze(seconds) { if (state !== 'hidden') frozenFor = seconds; },
    /** ¿Le pega algo que está en p (radio r)? */
    touches(p, r) {
      if (state === 'hidden') return false;
      return Math.hypot(p.x - pos.x, p.z - pos.z) < B.length / 2 + r && p.y < floorY + B.height + r;
    },
    pos,
    get heading() { return dir(); },
    get state() { return state; },
    /** Guardián (da vueltas) o de pasillo. */
    guard: round,
    get slowed() { return slowFor > 0; },
    get frozen() { return frozenFor > 0; },
  };
}

// --- Entre bichos -------------------------------------------------------------------

// Distancia mínima entre los centros de dos escarabajos (el largo del cuerpo,
// con un poco de margen): más cerca se estarían atravesando
export const BEETLE_GAP = BEETLE.length + 0.2;

/**
 * Después de mover a todos: si dos escarabajos se tocan, el que iba hacia el
 * otro rebota (bounce). Lo mismo contra obstáculos que se mueven, como la
 * mariposa pegada al piso: [{ x, z, r }]. Así no se superponen nunca.
 */
export function separateBeetles(brains, obstacles = []) {
  const active = brains.filter((b) => b.state !== 'hidden');
  const towards = (b, q) => {
    const h = b.heading;
    return h.x * (q.x - b.pos.x) + h.z * (q.z - b.pos.z) > 0;
  };
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      if (Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) >= BEETLE_GAP) continue;
      const bounceA = towards(a, b.pos);
      const bounceB = towards(b, a.pos);
      if (bounceA) a.bounce();
      if (bounceB) b.bounce();
    }
  }
  for (const o of obstacles) {
    for (const b of active) {
      if (Math.hypot(b.pos.x - o.x, b.pos.z - o.z) < o.r + BEETLE.length / 2 && towards(b, o)) b.bounce();
    }
  }
}

/**
 * Guardianes de la misma ronda: cada uno va un poco más rápido si el de adelante
 * se alejó, y más lento si lo alcanza, así vuelven a quedar repartidos (por
 * ejemplo, después de que el polen frenó a uno). Llamar antes de update.
 */
export function paceGuards(brains) {
  const guards = brains.filter((b) => b.guard);
  if (guards.length < 2) return;
  const ideal = 1 / guards.length;
  for (const g of guards) {
    // Lo que le falta (en vueltas) para alcanzar al de adelante
    const gap = Math.min(...guards.filter((o) => o !== g).map((o) => (((o.turn - g.turn) % 1) + 1) % 1 || 1));
    g.pace = Math.min(1.5, Math.max(0.5, 1 + (gap - ideal) * 3));
  }
}

// --- Cómo se ven ----------------------------------------------------------------------

function beetleMesh() {
  const group = new THREE.Group();
  const shell = new THREE.MeshLambertMaterial({ color: 0x2c3a24, emissive: 0x0b1206 });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x15140f });
  const eyeMat = new THREE.MeshBasicMaterial({ color: EYES.beetle });
  const L = BEETLE.length;
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(BEETLE.width / 2, BEETLE.height - 0.5, L * 0.34), shell);
  body.position.set(0, 0.5, -0.2);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6).scale(BEETLE.width / 2 * 0.9, 0.3, L * 0.32), darkMat);
  belly.position.set(0, 0.5, -0.2);
  // Línea del medio del caparazón (donde se juntan las dos alas duras): sigue la
  // curva del caparazón, pegada a él. (Antes era una barra recta apoyada arriba,
  // y sus puntas quedaban flotando como un palo.)
  const shellR = { y: BEETLE.height - 0.5, z: L * 0.34 };
  const seamPoints = Array.from({ length: 13 }, (_, k) => {
    const z = -shellR.z * 0.92 + (k / 12) * shellR.z * 1.84;
    const y = 0.5 + shellR.y * Math.sqrt(Math.max(0, 1 - (z / shellR.z) ** 2)) + 0.012;
    return new THREE.Vector3(0, y, z - 0.2);
  });
  const seam = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(seamPoints), 24, 0.03, 5), darkMat);
  const thorax = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8).scale(0.7, 0.5, 0.45), shell);
  thorax.position.set(0, 0.75, L * 0.32);
  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8).scale(0.4, 0.32, 0.35), darkMat);
  head.position.set(0, 0.62, L * 0.47);
  const parts = [body, belly, seam, thorax, head];
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), eyeMat);
    eye.position.set(side * 0.24, 0.72, L * 0.55);
    const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.5, 5).rotateX(Math.PI / 2).rotateY(-side * 0.5), darkMat);
    jaw.position.set(side * 0.16, 0.5, L * 0.62);
    // Antena: sale de la cabeza, por encima de cada ojo, hacia adelante y
    // afuera, con una mazita en la punta (como los escarabajos de verdad)
    const antenna = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.14, 0.82, L * 0.52),
      new THREE.Vector3(side * 0.3, 1.0, L * 0.6),
      new THREE.Vector3(side * 0.5, 1.08, L * 0.7),
    ]);
    const stalk = new THREE.Mesh(new THREE.TubeGeometry(antenna, 8, 0.02, 4), darkMat);
    const club = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4).scale(1, 1, 1.6), darkMat);
    club.position.copy(antenna.getPoint(1));
    parts.push(eye, jaw, stalk, club);
  }
  for (const p of parts) { p.castShadow = true; group.add(p); }
  // Patas: tres de cada lado, con un pivote para moverlas al caminar
  const legs = [];
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.55, 0.55, L * 0.2 - k * 0.6);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.035, 1.1, 5).translate(0, -0.55, 0).rotateZ(-side * 0.9), darkMat);
      pivot.add(leg);
      group.add(pivot);
      legs.push({ pivot, phase: k * 2.1 + (side > 0 ? Math.PI : 0) });
    }
  }
  // Polen pegado
  const blobMat = new THREE.MeshLambertMaterial({ color: 0xffb627, emissive: 0x7a4a00 });
  const blobs = [[-0.4, 1.4, 0], [0.5, 1.3, -0.6], [0.1, 1.55, 0.5]].map(([x, y, z]) => {
    const blob = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4).scale(1, 0.4, 1), blobMat);
    blob.position.set(x, y, z);
    blob.visible = false;
    group.add(blob);
    return blob;
  });
  return { group, legs, blobs };
}

// paths: BEETLE_PATHS. Devuelve { group, brains, update(dt) }
export function createBeetles(paths, { floorY = TEMPLE.floorY } = {}) {
  const group = new THREE.Group();
  group.name = 'escarabajos gigantes';
  const brains = paths.map((p) => createBeetleBrain(p, { floorY }));
  const meshes = brains.map((brain) => {
    const m = beetleMesh();
    m.group.visible = false;
    group.add(m.group);
    // (los guardianes ya están: sin la aparición de golpe ni el polvo)
    return { ...m, age: brain.guard ? 10 : 0, walk: 0 };
  });
  // Polvo al aparecer: un anillo que se agranda y se apaga
  const dustMat = new THREE.MeshBasicMaterial({ color: 0xcbbd9c, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const dusts = paths.map(() => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.6, 24).rotateX(-Math.PI / 2), dustMat.clone());
    ring.visible = false;
    group.add(ring);
    return ring;
  });

  const APPEAR = 0.3; // s: aparece creciendo de golpe
  function update(dt) {
    brains.forEach((brain, i) => {
      const m = meshes[i];
      const visible = brain.state !== 'hidden';
      m.group.visible = visible;
      if (!visible) return;
      m.age += dt;
      const grow = Math.min(1, m.age / APPEAR);
      m.group.scale.setScalar(0.3 + 0.7 * grow);
      m.group.position.set(brain.pos.x, floorY, brain.pos.z);
      const d = brain.heading;
      m.group.rotation.y = Math.atan2(d.x, d.z);
      const moving = !brain.frozen;
      if (moving) m.walk += dt * (brain.slowed ? 2 : 7);
      for (const leg of m.legs) leg.pivot.rotation.x = Math.sin(m.walk + leg.phase) * 0.45;
      for (const blob of m.blobs) blob.visible = brain.slowed;
      const ring = dusts[i];
      ring.visible = m.age < 1;
      if (ring.visible) {
        ring.position.set(brain.pos.x, floorY + 0.05, brain.pos.z);
        ring.scale.setScalar(1 + m.age * 3);
        ring.material.opacity = 0.5 * (1 - m.age);
      }
    });
  }
  return { group, brains, update };
}
