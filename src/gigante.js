import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GIANT, createGiantPath, createGiantBrain } from './capitulo4.js';
import { piece, createBugMaterial, createBugMesh, writePose, EYES } from './enjambre.js';

// Ciempiés gigante del capítulo 4: el mismo bicho cuyo lomo asoma en el mar en
// el capítulo 1 (los mismos colores: azul grisáceo oscuro, con tonos rojizos
// arriba y aletas en el lomo). Recorre la ciudad por un camino fijo
// (capitulo4.js). Las placas del lomo brillan apenas, para encontrarlo entre
// las calles. La abeja se puede posar en su lomo: tiene colisión (un cilindro
// por segmento, que se mueve con él) y la lleva.

const COLORS = { dark: 0x34404f, mid: 0x46505e, red: 0x7a4a42, fin: 0xb0563f, legs: 0x2a3038, eyes: EYES.centipede };

// Un segmento: lomo achatado, con una aleta curva arriba (que brilla apenas).
// Mira hacia +z; la panza en y = 0.
function segmentGeometry() {
  const W = GIANT.width;
  const H = GIANT.height;
  const L = (GIANT.length / GIANT.segments) * 1.35;
  const fin = new THREE.Shape();
  fin.moveTo(-0.5, 0);
  fin.lineTo(0.5, 0);
  fin.quadraticCurveTo(0.3, 0.9, -0.7, 1.3);
  fin.quadraticCurveTo(-0.35, 0.5, -0.5, 0);
  return mergeGeometries([
    piece(new THREE.IcosahedronGeometry(1, 1).scale(W / 2, H / 2, L / 2).translate(0, H / 2, 0), COLORS.dark),
    piece(new THREE.IcosahedronGeometry(1, 1).scale(W * 0.38, H * 0.2, L * 0.42).translate(0, H * 0.9, 0), COLORS.red),
    piece(new THREE.ExtrudeGeometry(fin, { depth: 0.2, bevelEnabled: false, curveSegments: 3 })
      .translate(0, 0, -0.1).rotateY(-Math.PI / 2).translate(0, H * 0.95, 0), COLORS.fin, { glow: 0.55 }),
  ]);
}

// Un par de patas largas, dobladas, que caminan
function legsGeometry() {
  const H = GIANT.height;
  return mergeGeometries([-1, 1].flatMap((s) => [
    piece(new THREE.BoxGeometry(2.2, 0.22, 0.22).translate(s * (GIANT.width / 2 + 0.8), H * 0.55, 0).rotateZ(s * 0.25), COLORS.legs, { part: 3, pivot: [s * GIANT.width * 0.4, H * 0.5, 0] }),
    piece(new THREE.BoxGeometry(0.2, 1.7, 0.2).translate(s * (GIANT.width / 2 + 1.75), 0.75, 0), COLORS.legs, { part: 3, pivot: [s * GIANT.width * 0.4, H * 0.5, 0] }),
  ]));
}

// Cabeza: grande, con mandíbulas, antenas y ojos que brillan
function headGeometry() {
  const H = GIANT.height;
  const parts = [
    piece(new THREE.IcosahedronGeometry(1, 1).scale(GIANT.width * 0.55, H * 0.5, 1.8).translate(0, H * 0.55, 0.6), COLORS.mid),
  ];
  for (const s of [-1, 1]) {
    parts.push(piece(new THREE.ConeGeometry(0.35, 1.8, 5).rotateX(Math.PI / 2).rotateY(-s * 0.45).translate(s * 0.9, H * 0.35, 2.6), COLORS.red));
    parts.push(piece(new THREE.SphereGeometry(0.32, 8, 6).translate(s * 0.85, H * 0.8, 1.95), COLORS.eyes, { glow: 1.2 }));
    parts.push(piece(new THREE.CylinderGeometry(0.08, 0.05, 4, 5).rotateX(Math.PI / 2 - 0.55).rotateY(s * 0.4).translate(s * 1, H * 1.25, 3.3), COLORS.legs));
  }
  return mergeGeometries(parts);
}

/**
 * towerX: el centro de la torre (ahí termina el camino de ida).
 * Devuelve { group, colliders, brain, path, segments: [{ x, y, z, top }],
 * update(dt), standingOn(p, r) → índice del segmento donde está posada la
 * abeja (o -1), delta(i) → cuánto se movió ese segmento en este cuadro }.
 */
export function createGiantCentipede(towerX) {
  const path = createGiantPath(towerX);
  const brain = createGiantBrain(path);
  const N = GIANT.segments;
  const step = GIANT.length / N;
  const group = new THREE.Group();
  group.name = 'ciempiés gigante';
  const { material, uniforms } = createBugMaterial({ legs: 0.45 });
  const body = createBugMesh(segmentGeometry(), material, N, { rate: 1.6 });
  const legs = createBugMesh(legsGeometry(), material, N, { rate: 1.6 });
  const head = createBugMesh(headGeometry(), material, 1, { rate: 1.6 });
  for (let i = 0; i < N; i++) {
    body.anim[i * 4] = i * 0.7;
    legs.anim[i * 4] = i * 0.7;
    body.anim[i * 4 + 2] = 0.3; // las placas, con un brillo suave
  }
  head.anim[2] = 0.35;
  group.add(body.mesh, legs.mesh, head.mesh);

  // Cada segmento: dónde está ahora y dónde estaba en el cuadro anterior
  const segments = Array.from({ length: N }, () => ({ x: 0, y: -100, z: 0, top: -100, dx: 0, dz: 1, px: 0, py: 0, pz: 0 }));
  // Colisión: un cilindro por segmento, del piso al lomo (se mueven con él)
  const colliders = segments.map(() => ({ x: 0, y: -100, z: 0, w: GIANT.width * 0.92, h: GIANT.height, d: GIANT.width * 0.92, round: true }));
  const point = {};
  let time = 0;
  // Hasta su escena no está: ni se ve ni choca. (Esperaba bajo el mar, pero el
  // camino es cerrado y la cola quedaba en el carril de vuelta, sobre la arena
  // de la orilla: se veían sus segmentos medio enterrados en la playa.)
  let shown = false;
  group.visible = false;

  function place(first) {
    for (let i = 0; i < N; i++) {
      const s = segments[i];
      s.px = s.x; s.py = s.y; s.pz = s.z;
      path.pointAt(brain.s - i * step, point);
      s.x = point.x;
      s.z = point.z;
      s.y = point.y;
      s.dx = point.dx;
      s.dz = point.dz;
      s.top = s.y + GIANT.height;
      if (first) { s.px = s.x; s.py = s.y; s.pz = s.z; }
      Object.assign(colliders[i], { x: s.x, y: shown ? s.y : -1000, z: s.z });
    }
  }
  place(true);

  function draw(dt) {
    time += dt;
    uniforms.uTime.value = time;
    const moving = brain.running && !brain.stopped ? 1 : 0.08;
    for (let i = 0; i < N; i++) {
      const s = segments[i];
      // Hacia adelante: hacia el segmento de adelante (la cabeza, hacia donde va)
      const a = i === 0 ? { x: s.x + s.dx, y: s.y, z: s.z + s.dz } : segments[i - 1];
      let fx = a.x - s.x; let fy = (a.y - s.y) * 0.5; let fz = a.z - s.z;
      const l = Math.hypot(fx, fy, fz) || 1;
      fx /= l; fy /= l; fz /= l;
      const k = i === N - 1 ? 0.65 : 1 - i * 0.012;
      writePose(body.mesh.instanceMatrix.array, i, s.x, s.y, s.z, fx, fy, fz, 0, 1, 0, k);
      writePose(legs.mesh.instanceMatrix.array, i, s.x, s.y, s.z, fx, fy, fz, 0, 1, 0, k);
      body.anim[i * 4 + 1] = moving;
      legs.anim[i * 4 + 1] = moving;
      if (i === 0) writePose(head.mesh.instanceMatrix.array, 0, s.x + fx * 1.2, s.y, s.z + fz * 1.2, fx, fy, fz, 0, 1, 0, 1);
    }
    for (const b of [body, legs, head]) {
      b.mesh.instanceMatrix.needsUpdate = true;
      b.attr.needsUpdate = true;
    }
  }
  draw(0);

  return {
    group,
    colliders,
    brain,
    path,
    segments,
    /** Avanza y dibuja. Devuelve 'stopped' cuando se detiene frente a la torre. */
    update(dt) {
      if (!shown) return null;
      const event = brain.update(dt);
      place(false);
      draw(dt);
      return event;
    },
    /** Lo pone con la cabeza en s (sin arrastrar a nadie): empieza su escena y desde ahí se ve. */
    set(s) {
      shown = true;
      group.visible = true;
      brain.set(s);
      place(true);
      draw(0);
    },
    /** ¿La abeja (en p, de medio cuerpo r) está posada en el lomo? Devuelve el segmento, o -1. */
    standingOn(p, r) {
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < N; i++) {
        const s = segments[i];
        const d = Math.hypot(p.x - s.x, p.z - s.z);
        if (d < bestD) { bestD = d; best = i; }
      }
      const s = segments[best];
      const above = p.y - s.top - r;
      return bestD < GIANT.width * 0.5 && above > -0.25 && above < 0.9 ? best : -1;
    },
    /** Cuánto se movió el segmento i en este cuadro. */
    delta(i) {
      const s = segments[i];
      return { x: s.x - s.px, y: s.y - s.py, z: s.z - s.pz };
    },
    /** Dónde está la cabeza. */
    get head() { return segments[0]; },
    /** ¿Ya empezó su escena? (antes no se ve ni choca) */
    get shown() { return shown; },
    /** Un punto del lomo, a media espalda (para la baliza y para posarla al volver a intentar). */
    get back() { return segments[Math.floor(N * 0.35)]; },
  };
}
