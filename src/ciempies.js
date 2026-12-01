import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EYES } from './enjambre.js'; // (ojos naranjas, como los ciempiés de todos los capítulos)

// Ciempiés del laboratorio (capítulo 3): bajan de los ductos del techo, rodean
// a la abeja y la persiguen. Ven hasta 10 m (no a través de las paredes ni a la
// abeja invisible por una hoja) y van a 3 m/s, el doble que la abeja chiquita.
// Andan por el piso, pero se paran sobre la cola para alcanzarla en el aire.
// El polen los frena y el canto de aves los congela.
//
// El cerebro (createCentipedeBrain) no usa Three.js: se prueba en Node
// (tests/capitulo3.test.js). Los cuerpos se dibujan todos juntos con
// InstancedMesh (createCentipedes).

export const CENTIPEDE = {
  speed: 3, // m/s persiguiendo
  wander: 1.2, // m/s dando vueltas, cuando la perdieron
  sight: 10, // m
  segments: 12,
  spacing: 0.4, // m entre segmentos (largo: 4,4 m)
  base: 0.3, // altura del cuerpo sobre el piso
  reach: 4.2, // hasta dónde levanta la cabeza (m sobre el piso)
  rearFrom: 4, // m: más cerca que esto, se para para alcanzarla
  catchR: 0.6, // la atrapa si la cabeza llega a esto más el radio de la abeja
  touchR: 0.45, // la toca (y se termina la hoja) con cualquier segmento
  surround: 3, // m: al principio la rodean a esta distancia, que se cierra
  close: 1.2, // m/s: qué tan rápido se cierra el círculo
  drop: 3, // m/s al bajar del ducto
  slow: 3, // s frenado por el polen
};
const STEP = 0.08; // m entre puntos del rastro
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// vent: { x, z, ceiling }; index: su número (para repartirse alrededor de la abeja)
// inZone(x, z): dónde puede andar; blocked(a, b): si una pared tapa la vista;
// route(from, to): hacia dónde ir para llegar a to (la puerta, si está en otra sala)
export function createCentipedeBrain(vent, {
  index = 0, count = 1, floorY = 0, inZone = () => true, blocked = () => false, route = (from, to) => to,
  random = Math.random, params = CENTIPEDE,
} = {}) {
  const P = params;
  const length = P.segments * P.spacing;
  const ground = floorY + P.base;
  const top = floorY + vent.ceiling;
  const head = { x: vent.x, y: top + length, z: vent.z };
  let trail = []; // puntos por donde pasó la cabeza, del más nuevo al más viejo
  const body = Array.from({ length: P.segments }, () => ({ x: 0, y: 0, z: 0 }));
  let mode = 'hidden'; // hidden → drop → wait → hunt / search / wander
  let active = false; // ya puede perseguir (después de la escena)
  let headY = ground; // altura de la cabeza (se para para alcanzarla)
  let frozen = 0;
  let slowed = 0;
  let huntTime = 0;
  let touchWait = 0;
  let lastSeen = null;
  let goal = null; // a dónde va (wait, search, wander)
  let keepOut = null; // { test(x, z), time }: un lugar al que no puede entrar por un rato
  let moving = 0; // m/s de este cuadro (para las patas)
  const angle = (index / count) * Math.PI * 2;

  // El cuerpo arranca adentro del ducto, colgando hacia arriba
  function resetTrail() {
    trail = [];
    for (let d = length + 0.5; d >= 0; d -= STEP) trail.push({ x: vent.x, y: top + d, z: vent.z });
    trail.reverse(); // el más nuevo primero (abajo)
    Object.assign(head, trail[0]);
  }
  resetTrail();

  function record() {
    const last = trail[0];
    if (Math.hypot(head.x - last.x, head.y - last.y, head.z - last.z) < STEP) return;
    trail.unshift({ x: head.x, y: mode === 'drop' ? head.y : ground, z: head.z });
    const keep = Math.ceil(length / STEP) + 8;
    if (trail.length > keep) trail.length = keep;
  }

  // Los segmentos, a lo largo del rastro; los primeros, levantados con la cabeza
  function layout() {
    let k = 0;
    let walked = 0;
    const rearCount = 5;
    for (let i = 0; i < P.segments; i++) {
      const want = i * P.spacing;
      while (k < trail.length - 1) {
        const a = trail[k];
        const b = trail[k + 1];
        const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        if (walked + d >= want) break;
        walked += d;
        k++;
      }
      const a = trail[k];
      const b = trail[Math.min(k + 1, trail.length - 1)];
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) || 1;
      const t = Math.min(1, Math.max(0, (want - walked) / d));
      const s = body[i];
      s.x = a.x + (b.x - a.x) * t;
      s.y = a.y + (b.y - a.y) * t;
      s.z = a.z + (b.z - a.z) * t;
      if (i === 0) {
        s.x = head.x;
        s.z = head.z;
        s.y = mode === 'drop' ? head.y : headY;
      } else if (mode !== 'drop' && i < rearCount) {
        s.y += (headY - ground) * (1 - i / rearCount) ** 1.5;
      }
    }
  }
  layout();

  // Un paso hacia (x, z), pasando por las puertas, sin salir de su zona (si no
  // entra, se resbala por el borde). Devuelve la distancia que falta hasta target.
  function stepTo(target, speed, dt) {
    const left = dist2(head, target);
    const via = route(head, target);
    const dx = via.x - head.x;
    const dz = via.z - head.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return left;
    const s = Math.min(d, speed * dt);
    const nx = head.x + (dx / d) * s;
    const nz = head.z + (dz / d) * s;
    const can = (x, z) => inZone(x, z) && !(keepOut && keepOut.test(x, z));
    if (can(nx, nz)) {
      head.x = nx;
      head.z = nz;
    } else if (can(nx, head.z)) {
      head.x = nx;
    } else if (can(head.x, nz)) {
      head.z = nz;
    }
    return left;
  }

  function randomSpot(around, radius) {
    for (let k = 0; k < 12; k++) {
      const a = random() * Math.PI * 2;
      const r = radius * (0.4 + 0.6 * random());
      const q = { x: around.x + Math.cos(a) * r, z: around.z + Math.sin(a) * r };
      if (inZone(q.x, q.z)) return q;
    }
    return { x: head.x, z: head.z };
  }

  const sees = (bee) => !bee.invisible && dist3(head, bee) <= P.sight && !blocked(head, bee);

  function update(dt, bee) {
    const events = [];
    touchWait = Math.max(0, touchWait - dt);
    if (keepOut && (keepOut.time -= dt) <= 0) keepOut = null;
    moving = 0;
    if (mode === 'hidden') return events;
    const before = { x: head.x, z: head.z };

    if (mode === 'drop') {
      head.y = Math.max(ground, head.y - P.drop * dt);
      record();
      if (head.y <= ground) {
        // (si ya pasó la escena, persigue apenas llega al piso)
        mode = active ? 'hunt' : 'wait';
        goal = randomSpot(head, 2);
      }
    } else if (frozen > 0) {
      frozen -= dt;
    } else if (slowed > 0) {
      slowed -= dt;
    } else if (mode === 'wait') {
      if (goal) stepTo(goal, P.wander, dt);
    } else {
      const seen = active && sees(bee);
      if (seen) {
        if (mode !== 'hunt') events.push({ type: 'spot' });
        mode = 'hunt';
        lastSeen = { x: bee.x, z: bee.z };
      } else if (mode === 'hunt') {
        mode = 'search';
        goal = lastSeen ?? { x: head.x, z: head.z };
      }
      if (mode === 'hunt') {
        huntTime += dt;
        // Al principio la rodean: cada uno va a su lado, y el círculo se cierra
        const r = Math.max(0, P.surround - huntTime * P.close);
        stepTo({ x: bee.x + Math.cos(angle) * r, z: bee.z + Math.sin(angle) * r }, P.speed, dt);
      } else if (mode === 'search') {
        if (stepTo(goal, P.speed, dt) < 0.5) {
          mode = 'wander';
          goal = randomSpot(head, 5);
        }
      } else if (mode === 'wander') {
        if (stepTo(goal, P.wander, dt) < 0.5) goal = randomSpot(head, 5);
      }
    }
    moving = dist2(before, head) / Math.max(dt, 1e-6);
    if (mode !== 'drop') record();

    // Se para sobre la cola para alcanzar a la abeja en el aire
    const near = mode === 'hunt' && dist2(head, bee) < P.rearFrom;
    const wantY = near ? Math.min(Math.max(bee.y, ground), floorY + P.reach) : ground;
    if (mode !== 'drop') headY += (wantY - headY) * (1 - Math.exp(-6 * dt));
    layout();

    if (mode === 'hunt' && frozen <= 0 && dist3(body[0], bee) < bee.r + P.catchR) events.push({ type: 'caught' });
    if (bee.invisible && touchWait <= 0 && touches(bee, bee.r)) {
      touchWait = 1;
      events.push({ type: 'touch' });
    }
    return events;
  }

  function touches(p, r) {
    if (mode === 'hidden') return false;
    return body.some((s) => dist3(s, p) < r + P.touchR);
  }

  return {
    update,
    touches,
    /** Baja del ducto. */
    drop() {
      resetTrail();
      headY = ground;
      mode = 'drop';
      huntTime = 0;
      frozen = 0;
      slowed = 0;
      lastSeen = null;
    },
    /** Empieza a perseguir (después de la escena). bee: dónde está la abeja. */
    hunt(bee) {
      active = true;
      huntTime = 0;
      if (mode === 'drop') return; // persigue apenas llegue al piso
      mode = 'hunt';
      lastSeen = { x: bee.x, z: bee.z };
    },
    /**
     * Durante seconds no entra a donde test(x, z) da true (la sala de llegada,
     * en el capítulo 3). Si ya está adentro (o escondido), no cambia nada.
     * Devuelve si quedó afuera.
     */
    keepOut(test, seconds) {
      if (mode === 'hidden' || test(head.x, head.z)) return false;
      keepOut = { test, time: seconds };
      return true;
    },
    get keptOut() { return Boolean(keepOut); },
    /** Vuelve al ducto (al volver a intentar). */
    hide() {
      mode = 'hidden';
      active = false;
      keepOut = null;
      resetTrail();
      layout();
    },
    freeze(seconds) { if (mode !== 'hidden') frozen = Math.max(frozen, seconds); },
    hitByPollen() { if (mode !== 'hidden') slowed = Math.max(slowed, P.slow); },
    get mode() { return mode; },
    get active() { return active; },
    get frozen() { return frozen > 0; },
    get slowed() { return slowed > 0; },
    get moving() { return moving; },
    head,
    body,
    vent,
  };
}

// --- Dibujo --------------------------------------------------------------------------

const COLORS = { body: 0x4a2418, belly: 0x7a3a22, legs: 0xc9772f, eyes: EYES.centipede };

// Cabeza con mandíbulas y antenas, mirando hacia +z
function headGeometry() {
  const parts = [
    new THREE.SphereGeometry(0.36, 10, 8).scale(1, 0.7, 1.15),
    ...[-1, 1].flatMap((s) => [
      // mandíbulas
      new THREE.ConeGeometry(0.06, 0.4, 5).rotateX(Math.PI / 2).rotateY(-s * 0.5).translate(s * 0.16, -0.1, 0.42),
      // antenas
      new THREE.CylinderGeometry(0.02, 0.012, 0.9, 4).rotateX(Math.PI / 2 - 0.5).rotateY(s * 0.45).translate(s * 0.22, 0.28, 0.65),
    ]),
  ];
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
}
// Un par de patas (izquierda y derecha), dobladas hacia abajo
function legsGeometry() {
  const parts = [-1, 1].flatMap((s) => [
    new THREE.BoxGeometry(0.5, 0.05, 0.05).translate(s * 0.45, 0.02, 0).rotateZ(s * -0.25),
    new THREE.BoxGeometry(0.05, 0.4, 0.05).translate(s * 0.72, -0.2, 0),
  ]);
  return mergeGeometries(parts);
}

// vents: los ductos (laboratorio-plano.js); options: para el cerebro
export function createCentipedes(vents, options = {}) {
  const brains = vents.map((vent, index) => createCentipedeBrain(vent, { ...options, index, count: vents.length }));
  const n = brains.length * CENTIPEDE.segments;
  const group = new THREE.Group();
  group.name = 'ciempiés';
  const segment = new THREE.Mesh(); // (solo para armar las matrices)
  const segments = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.3, 9, 6).scale(1, 0.65, 1.25),
    new THREE.MeshLambertMaterial({ color: COLORS.body }), n,
  );
  const legs = new THREE.InstancedMesh(legsGeometry(), new THREE.MeshLambertMaterial({ color: COLORS.legs }), n);
  const heads = new THREE.InstancedMesh(headGeometry(), new THREE.MeshLambertMaterial({ color: COLORS.belly }), brains.length);
  // Ojitos que brillan apenas en la oscuridad
  const eyes = new THREE.InstancedMesh(
    mergeGeometries([-1, 1].map((s) => new THREE.SphereGeometry(0.06, 6, 4).translate(s * 0.17, 0.12, 0.33))),
    new THREE.MeshBasicMaterial({ color: COLORS.eyes }), brains.length,
  );
  for (const mesh of [segments, legs, heads, eyes]) {
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
  }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const look = new THREE.Vector3();
  let time = 0;

  function draw(dt) {
    time += dt;
    brains.forEach((brain, b) => {
      const hidden = brain.mode === 'hidden';
      const { body } = brain;
      const stepping = brain.frozen || brain.slowed ? 0 : Math.min(1, brain.moving / 2 + (brain.mode === 'drop' ? 0.6 : 0));
      for (let i = 0; i < body.length; i++) {
        const k = b * body.length + i;
        if (hidden) {
          segments.setMatrixAt(k, zero);
          legs.setMatrixAt(k, zero);
          continue;
        }
        const s = body[i];
        const ahead = i === 0 ? body[0] : body[i - 1];
        const behind = i === 0 ? body[1] : body[i];
        look.set(ahead.x - behind.x, ahead.y - behind.y, ahead.z - behind.z);
        if (look.lengthSq() < 1e-8) look.set(0, 0, 1);
        segment.position.set(s.x, s.y, s.z);
        segment.lookAt(look.add(segment.position));
        segment.scale.setScalar(i === body.length - 1 ? 0.7 : 1 - i * 0.015);
        segment.updateMatrix();
        segments.setMatrixAt(k, segment.matrix);
        // Patas: se mueven en ola mientras camina
        segment.rotateY(Math.sin(time * 14 - i * 0.9) * 0.35 * stepping);
        segment.updateMatrix();
        legs.setMatrixAt(k, segment.matrix);
      }
      if (hidden) {
        heads.setMatrixAt(b, zero);
        eyes.setMatrixAt(b, zero);
        return;
      }
      const h = body[0];
      look.set(h.x - body[1].x, h.y - body[1].y, h.z - body[1].z);
      if (look.lengthSq() < 1e-8) look.set(0, 0, 1);
      segment.position.set(h.x, h.y, h.z);
      segment.lookAt(look.normalize().add(segment.position));
      segment.scale.setScalar(1);
      segment.translateZ(0.2);
      segment.updateMatrix();
      heads.setMatrixAt(b, segment.matrix);
      eyes.setMatrixAt(b, segment.matrix);
    });
    for (const mesh of [segments, legs, heads, eyes]) mesh.instanceMatrix.needsUpdate = true;
  }
  draw(0);

  return {
    group,
    brains,
    /** Avanza los cerebros (bee: { x, y, z, r, invisible }) y dibuja. Devuelve los eventos, con su cerebro. */
    update(dt, bee) {
      const events = [];
      for (const brain of brains) for (const e of brain.update(dt, bee)) events.push({ ...e, brain });
      draw(dt);
      return events;
    },
    /** Solo dibuja (en pausa o durante una escena). */
    draw: () => draw(0),
    dropAll: () => brains.forEach((b) => b.drop()),
    huntAll: (bee) => brains.forEach((b) => b.hunt(bee)),
    hideAll: () => {
      brains.forEach((b) => b.hide());
      draw(0);
    },
  };
}
