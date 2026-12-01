import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { m } from './scale.js';

// Banco de plaza con medidas reales (ver scale.js)
export const BENCH = {
  length: m(1.8),
  seatHeight: m(0.45),
  seatDepth: m(0.45),
  backHeight: m(0.85), // altura total, con el respaldo
  slat: m(0.05), // espesor de la madera
  leg: m(0.07), // espesor de los laterales de metal
};
// Losa de hormigón bajo cada banco: así no queda apoyado en el pasto. Va en la
// misma geometría que el banco (no suma llamadas de dibujo) y se puede pisar.
const PAD = { w: m(2.3), d: m(1.4), h: m(0.04), z: m(0.15) }; // z: corrida hacia adelante, para los pies
const WOOD = 0x9c6b3f;
const METAL = 0x3d4247;
const CONCRETE = 0xbdb8ac;
const COLLIDER_DEPTH = BENCH.seatDepth + m(0.1); // con el respaldo inclinado
const SEAT_BOTTOM = BENCH.seatHeight - BENCH.slat; // de la losa a la cara de abajo del asiento (40 cm)
const LEG_X = BENCH.length / 2 - m(0.2); // patas, desde el medio del banco

// ¿Está la posición p ({ x, y, z }) debajo del asiento de algún banco? (entre
// las patas y por debajo de la madera). benches: [{ x, y, z, angle }]
export function underBench(benches, p) {
  return benches.some((b) => {
    const dx = p.x - b.x;
    const dz = p.z - b.z;
    const along = dx * Math.cos(b.angle) - dz * Math.sin(b.angle); // X local
    const across = dx * Math.sin(b.angle) + dz * Math.cos(b.angle); // Z local
    return Math.abs(along) < LEG_X && Math.abs(across) < BENCH.seatDepth / 2
      && p.y > b.y && p.y < b.y + PAD.h + SEAT_BOTTOM;
  });
}

// Geometría de un banco sobre su losa: el que se sienta mira hacia +Z (el
// respaldo queda en -Z). La base de la losa está en y = 0.
function createBenchGeometry() {
  const { length: L, seatHeight: H, seatDepth: D, backHeight, slat, leg } = BENCH;
  const part = (geometry, hex) => {
    const c = new THREE.Color(hex);
    const g = geometry.toNonIndexed();
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    return g;
  };
  const parts = [];
  // Asiento: tres listones con una junta entre ellos
  const slatDepth = (D - 2 * m(0.02)) / 3;
  for (let k = 0; k < 3; k++) {
    const z = -D / 2 + slatDepth / 2 + k * (slatDepth + m(0.02));
    parts.push(part(new THREE.BoxGeometry(L, slat, slatDepth).translate(0, H - slat / 2, z), WOOD));
  }
  // Respaldo: dos listones, apenas inclinados hacia atrás
  const backTilt = 0.18;
  const backSize = backHeight - H - m(0.08);
  for (let k = 0; k < 2; k++) {
    const y = H + m(0.1) + k * (backSize / 2);
    parts.push(part(
      new THREE.BoxGeometry(L, backSize / 2 - m(0.03), slat)
        .rotateX(-backTilt)
        .translate(0, y + backSize / 4, -D / 2 + slat / 2 - Math.sin(backTilt) * (y - H)),
      WOOD,
    ));
  }
  // Laterales de metal: pata y soporte del respaldo
  for (const x of [-(L / 2 - m(0.2)), L / 2 - m(0.2)]) {
    parts.push(part(new THREE.BoxGeometry(leg, H - slat, D * 0.9).translate(x, (H - slat) / 2, 0), METAL));
    parts.push(part(
      new THREE.BoxGeometry(leg, backHeight - H, leg).rotateX(-backTilt)
        .translate(x, H + (backHeight - H) / 2, -D / 2 - m(0.02)),
      METAL,
    ));
  }
  const bench = mergeGeometries(parts).translate(0, PAD.h, 0); // el banco se apoya sobre la losa
  const pad = part(new THREE.BoxGeometry(PAD.w, PAD.h, PAD.d).translate(0, PAD.h / 2, PAD.z), CONCRETE);
  return mergeGeometries([pad, bench]);
}

// Hacia dónde gira un banco (rotation.y) para que mire en la dirección (fx, fz)
export const benchAngle = (fx, fz) => Math.atan2(fx, fz);

// Todos los bancos de la ciudad en una sola malla instanciada.
// benches: [{ x, y, z, angle }], con y = piso donde se apoya la losa y angle =
// giro (benchAngle). Devuelve la malla y las cajas de colisión.
export function createBenches(benches) {
  const mesh = new THREE.InstancedMesh(
    createBenchGeometry(),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
    benches.length,
  );
  const dummy = new THREE.Object3D();
  const colliders = [];
  benches.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.y = b.angle; // +Z del banco hacia donde mira
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    // Colisión: cajas giradas igual que el banco (angle, ver cameraModes.js), del
    // tamaño de lo que se ve. Antes eran cajas alineadas con los ejes: en los
    // bancos girados de la fuente chocaban más allá del banco y tapaban el hueco.
    // Asiento y respaldo arriba; abajo, solo las dos patas: la abeja chiquita pasa
    // por debajo del asiento (capítulo 1), la gigante no entra.
    const ax = Math.cos(b.angle); // eje largo del banco (X local) en el mundo
    const az = -Math.sin(b.angle);
    const fx = Math.sin(b.angle); // hacia donde mira (Z local)
    const fz = Math.cos(b.angle);
    const box = (along, length, y, h) => ({
      x: b.x + ax * along - fx * m(0.05), y, z: b.z + az * along - fz * m(0.05),
      w: length, h, d: COLLIDER_DEPTH, angle: b.angle,
    });
    const under = b.y + PAD.h + SEAT_BOTTOM; // debajo del asiento
    colliders.push(box(0, BENCH.length, under, BENCH.backHeight - SEAT_BOTTOM));
    for (const side of [-1, 1]) colliders.push(box(side * LEG_X, BENCH.leg, b.y, PAD.h + SEAT_BOTTOM));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'bancos';
  return { mesh, colliders };
}
