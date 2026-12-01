import * as THREE from 'three';
import { m } from './scale.js';

// Balaustrada de rambla, del lado de la arena de la costanera: pilares
// cada tanto, balaustres torneados entre ellos, zócalo abajo y pasamanos arriba.
// Se corta en cada rampa, y las rampas llevan baranda a los dos costados.
// Todas las medidas en metros, desde el piso donde se apoya.
const DEPTH = m(0.3); // ancho de la baranda (zócalo); va pegada al borde de la costanera
const PLINTH = m(0.15); // alto del zócalo
const RAIL = { bottom: m(0.82), height: m(0.1), depth: m(0.24) }; // pasamanos: de 0,82 a 0,92 m
const PILLAR = { size: m(0.32), height: m(0.98), cap: m(0.42), capHeight: m(0.06) }; // pilar con su remate
const BAY = m(3.6); // distancia máxima entre pilares
const BALUSTER = { spacing: m(0.3), height: RAIL.bottom - PLINTH }; // balaustres cada 30 cm, de 0,67 m
const SINK = m(0.05); // los pilares arrancan 5 cm bajo el piso (no flotan en la rampa)
// Color de todas las piezas (también las barandas de las rampas): un tono entre
// el de las juntas de la vereda (#a39b8a, JOINT de pavement.js) y el de las baldosas
const COLOR = '#c4bba8';

// Balaustre torneado de pocos triángulos: perfil de 4 puntos girado en 5 lados
// (30 triángulos, sin tapas: las tapan el zócalo y el pasamanos)
function createBalusterGeometry() {
  const profile = [[0.045, 0], [0.068, 0.2], [0.032, 0.47], [0.048, 1]]
    .map(([r, y]) => new THREE.Vector2(m(r), y * BALUSTER.height));
  return new THREE.LatheGeometry(profile, 5);
}

// opts: { halfWidth, edge (z donde empieza la arena), coast (z del cordón del
// lado de la calle), ramps: [{ x, width, z0, z1 }], floorAt(x, z) }.
// Devuelve { meshes, colliders, counts }.
export function createBalustrade({ halfWidth, edge, coast, ramps, floorAt }) {
  const boxes = []; // { x, y, z, w, h, d, tilt } con y = centro; tilt: giro alrededor de X
  const balusters = []; // { x, y, z } con y = base
  const colliders = [];
  const pillars = new Set(); // pilares ya puestos (las esquinas son compartidas)
  const lineZ = edge + DEPTH / 2; // eje de la baranda sobre la costanera

  const addPillar = (x, z) => {
    const key = `${x.toFixed(3)},${z.toFixed(3)}`;
    if (pillars.has(key)) return;
    pillars.add(key);
    const base = floorAt(x, z) - SINK;
    const h = PILLAR.height + SINK;
    // tilt: 0 explícito: los pilares van derechos (antes faltaba y el giro quedaba
    // en NaN, así que pilares y remates no se dibujaban)
    boxes.push({ x, y: base + h / 2, z, w: PILLAR.size, h, d: PILLAR.size, tilt: 0 });
    boxes.push({ x, y: base + h + PILLAR.capHeight / 2, z, w: PILLAR.cap, h: PILLAR.capHeight, d: PILLAR.cap, tilt: 0 });
  };

  // Una baranda recta de a hasta b (centros de los pilares de las puntas), en
  // X o en Z; si el piso sube o baja (rampas), zócalo y pasamanos se inclinan.
  const railing = (a, b) => {
    const alongX = Math.abs(b.x - a.x) > Math.abs(b.z - a.z);
    const length = alongX ? Math.abs(b.x - a.x) : Math.abs(b.z - a.z);
    const bays = Math.max(1, Math.ceil(length / BAY));
    const at = (t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    for (let k = 0; k <= bays; k++) {
      const p = at(k / bays);
      addPillar(p.x, p.z);
    }
    for (let k = 0; k < bays; k++) {
      // Tramo entre dos pilares, sin la parte que ocupan los pilares
      const inset = PILLAR.size / 2 / length;
      const t0 = k / bays + inset;
      const t1 = (k + 1) / bays - inset;
      const p0 = at(t0);
      const p1 = at(t1);
      const y0 = floorAt(p0.x, p0.z);
      const y1 = floorAt(p1.x, p1.z);
      const run = (t1 - t0) * length;
      const mid = at((t0 + t1) / 2);
      const yMid = (y0 + y1) / 2;
      // Pendiente a lo largo de Z (las rampas): giro alrededor de X
      const rise = alongX ? 0 : (p1.z > p0.z ? y1 - y0 : y0 - y1); // subida hacia +z
      const tilt = alongX ? 0 : Math.atan2(-rise, run);
      const slope = Math.hypot(run, alongX ? 0 : y1 - y0);
      const piece = (h, depth, lift) => (alongX
        ? { x: mid.x, y: yMid + lift + h / 2, z: mid.z, w: slope, h, d: depth, tilt: 0 }
        : { x: mid.x, y: yMid + lift + h / 2, z: mid.z, w: depth, h, d: slope, tilt });
      boxes.push(piece(PLINTH, DEPTH, 0));
      boxes.push(piece(RAIL.height, RAIL.depth, RAIL.bottom));
      const count = Math.max(1, Math.floor(run / BALUSTER.spacing));
      for (let i = 0; i < count; i++) {
        const p = at(t0 + ((t1 - t0) * (i + 0.5)) / count);
        balusters.push({ x: p.x, y: floorAt(p.x, p.z) + PLINTH, z: p.z });
      }
    }
    // Colisión: una caja por baranda, de punta a punta y del piso más bajo al pasamanos
    const lo = Math.min(floorAt(a.x, a.z), floorAt(b.x, b.z));
    const hi = Math.max(floorAt(a.x, a.z), floorAt(b.x, b.z)) + PILLAR.height + PILLAR.capHeight;
    colliders.push({
      x: (a.x + b.x) / 2, y: lo, z: (a.z + b.z) / 2,
      w: (alongX ? length : 0) + PILLAR.size, h: hi - lo, d: (alongX ? 0 : length) + PILLAR.size,
    });
  };

  // Tramos a lo largo de la costanera, cortados en cada rampa. Los pilares de
  // esquina de cada rampa quedan sobre la costanera, alineados con su baranda.
  const corners = ramps.map((r) => [r.x - r.width / 2 + DEPTH / 2, r.x + r.width / 2 - DEPTH / 2]);
  let from = -halfWidth + DEPTH / 2;
  for (const [left, right] of corners.sort((p, q) => p[0] - q[0])) {
    railing({ x: from, z: lineZ }, { x: left, z: lineZ });
    from = right;
  }
  railing({ x: from, z: lineZ }, { x: halfWidth - DEPTH / 2, z: lineZ });

  // Barandas a los dos costados de cada rampa, del borde de la costanera al pie
  for (const r of ramps) {
    for (const x of [r.x - r.width / 2 + DEPTH / 2, r.x + r.width / 2 - DEPTH / 2]) {
      railing({ x, z: lineZ }, { x, z: r.z1 + PILLAR.size / 2 });
    }
  }
  // En las dos puntas de la costanera, la baranda dobla hasta la calle
  for (const x of [-halfWidth + DEPTH / 2, halfWidth - DEPTH / 2]) {
    railing({ x, z: lineZ }, { x, z: coast - DEPTH / 2 });
  }

  const material = new THREE.MeshLambertMaterial({ color: COLOR });
  const boxMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, boxes.length);
  const dummy = new THREE.Object3D();
  boxes.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(b.tilt ?? 0, 0, 0);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    boxMesh.setMatrixAt(i, dummy.matrix);
  });
  boxMesh.castShadow = true;
  boxMesh.receiveShadow = true;
  boxMesh.name = 'balaustrada (pilares, zócalo y pasamanos)';

  // Balaustres: no proyectan sombra (miden 10 cm y cada píxel de sombra, 40)
  const balusterMesh = new THREE.InstancedMesh(
    createBalusterGeometry(),
    new THREE.MeshLambertMaterial({ color: COLOR, flatShading: true }),
    balusters.length,
  );
  const matrix = new THREE.Matrix4();
  balusters.forEach((p, i) => balusterMesh.setMatrixAt(i, matrix.makeTranslation(p.x, p.y, p.z)));
  balusterMesh.receiveShadow = true;
  balusterMesh.name = 'balaustres';

  return {
    meshes: [boxMesh, balusterMesh],
    colliders,
    counts: { pillars: pillars.size, balusters: balusters.length, railings: colliders.length },
  };
}
