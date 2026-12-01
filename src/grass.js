import * as THREE from 'three';
import { createRandom } from './random.js';
import { m } from './scale.js';

// Pasto alto de Era: nadie corta el césped. Matas low poly en el césped del
// parque, de los jardines del bulevar y de los pulmones de manzana, todas en una
// sola InstancedMesh (una llamada de dibujo). Sin colisión: la abeja pasa entre
// las hojas. Chiquita, una mata le queda varias veces más alta que ella.

// Cantidad de matas en cada lugar (fijas: así se sabe cuántos triángulos suman)
export const GRASS_COUNT = { park: 5000, boulevard: 3000, perYard: 150 };
const BLADES = 5; // hojas por mata: un triángulo cada una
export const GRASS_TRIANGLES_PER_TUFT = BLADES;

const HEIGHT = [m(0.35), m(0.85)]; // alto de cada mata
const SPREAD = [m(0.8), m(1.3)]; // cuánto se abre (escala en horizontal)
const BLADE = { width: m(0.07), base: m(0.04), lean: m(0.22) }; // a 1 m de alto
const BASE_SHADE = 0.55; // el pie de cada hoja, más oscuro
const COLORS = [0x7a9a48, 0x8fa552, 0x6b8a3e, 0x83a04a, 0xa8a060]; // el último, pasto seco

// Una mata de 1 m de alto: hojas finas que salen del centro y se abren hacia
// afuera. Las normales miran hacia arriba (se ilumina parejo, como el césped).
function createTuftGeometry() {
  const positions = [];
  const colors = [];
  for (let k = 0; k < BLADES; k++) {
    const a = (k / BLADES) * Math.PI * 2 + (k % 2) * 0.4;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const bx = ca * BLADE.base;
    const bz = sa * BLADE.base;
    // Base: dos puntos de lado a lado (perpendicular a la dirección de la hoja)
    const px = -sa * BLADE.width / 2;
    const pz = ca * BLADE.width / 2;
    const tip = 0.75 + 0.25 * ((k * 37) % 5) / 4; // alturas distintas
    positions.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, ca * BLADE.lean * tip, tip, sa * BLADE.lean * tip);
    colors.push(BASE_SHADE, BASE_SHADE, BASE_SHADE, BASE_SHADE, BASE_SHADE, BASE_SHADE, 1, 1, 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(positions.length / 3).fill([0, 1, 0]).flat(), 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}

// Rectángulo { x0, x1, z0, z1, y } al azar, según su superficie
function pickByArea(rects, random) {
  const total = rects.reduce((s, r) => s + (r.x1 - r.x0) * (r.z1 - r.z0), 0);
  let left = random.range(0, total);
  for (const r of rects) {
    left -= (r.x1 - r.x0) * (r.z1 - r.z0);
    if (left <= 0) return r;
  }
  return rects[rects.length - 1];
}

// Lugares de las matas: { x, y, z }. Funciona sin Three.js ni navegador.
// park: { half (medio lado), isGrass(x, z), floorAt(x, z) }
// boulevard: rectángulos de césped { x0, x1, z0, z1, y } (y = altura del césped)
// yards: un arreglo de rectángulos por cada pulmón de manzana
export function planGrass({ park, boulevard, yards }, random = createRandom('pasto')) {
  const spots = [];
  // Parque: puntos al azar que caigan en césped (no en caminos ni en la plaza)
  for (let placed = 0, tries = 0; placed < GRASS_COUNT.park && tries < GRASS_COUNT.park * 20; tries++) {
    const x = random.range(-park.half, park.half);
    const z = random.range(-park.half, park.half);
    if (!park.isGrass(x, z)) continue;
    spots.push({ x, y: park.floorAt(x, z), z });
    placed++;
  }
  const inRects = (rects, count) => {
    if (!rects.length) return;
    for (let k = 0; k < count; k++) {
      const r = pickByArea(rects, random);
      spots.push({ x: random.range(r.x0, r.x1), y: r.y, z: random.range(r.z0, r.z1) });
    }
  };
  inRects(boulevard, GRASS_COUNT.boulevard);
  for (const rects of yards) inRects(rects, GRASS_COUNT.perYard);
  return spots;
}

// Devuelve { mesh, count, triangles }
export function createGrass(places) {
  const random = createRandom('pasto');
  const spots = planGrass(places, random);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // Las dos caras de cada hoja se iluminan igual: Three.js da vuelta la normal en
  // la cara de atrás, y con la normal hacia abajo esa cara quedaría oscura
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n  normal *= faceDirection;\n#endif',
    );
  };
  material.customProgramCacheKey = () => 'pasto';
  const mesh = new THREE.InstancedMesh(createTuftGeometry(), material, spots.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  spots.forEach((s, i) => {
    const spread = random.range(...SPREAD);
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, random.range(0, Math.PI * 2), 0);
    dummy.scale.set(spread, random.range(...HEIGHT), spread);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, color.set(random.pick(COLORS)).offsetHSL(0, 0, random.range(-0.04, 0.04)));
  });
  mesh.receiveShadow = true;
  mesh.name = 'pasto alto';
  return { mesh, count: spots.length, triangles: spots.length * BLADES };
}
