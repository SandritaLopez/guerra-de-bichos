import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createGlows } from './halos.js';

// Lirios Lazo (capítulo 2, y el de la terraza de la Reina en el 4): flores de
// 1,3 m con el centro amarillo ámbar, que crecen bajo los haces de luz del
// templo (o al sol, en los patios). Los 8 tienen la misma forma y cada uno su
// color de pétalos (templo-plano.js). Sus seis pétalos son cintas que se
// enrulan hacia afuera, como un lazo. Brillan apenas, para que se distingan en
// la penumbra. Mientras tienen polen, puntitos ámbar flotan alrededor de la
// flor y titilan destellos dorados con un halo suave (los mismos en todos los
// capítulos: se nota el polen pegajoso).

const LILY = {
  stem: 1.0, stemR: 0.025, headY: 1.02,
  petals: 6, petal: { length: 0.55, width: 0.12 }, center: 0.07,
  stamens: 6, stamen: 0.28,
  leaves: 3, leaf: 0.6,
  violet: 0x7b3fc4, violetTip: 0xc59af0, amber: 0xf2a31b, stemColor: 0x3f7d33,
  glow: 0.35,
};
const POLLEN = { count: 30, radius: 0.55, size: 0.04, color: 0xffb627, rise: 0.4 };
// Destellos dorados (el color de las cargas de polen, #polen-cargas): 12
// alrededor de la flor, desde 0,4 m sobre el piso, y un halo en el centro
// (alturas desde el piso del lirio). Antes solo los tenía el lirio de la terraza.
const SPARKS = { count: 12, y: 0.4, size: 0.42, strength: 1.4, blink: 1.3, halo: { y: 0.7, size: 2.6, strength: 0.45 }, fogKeep: 0.7 };

// Dónde va cada destello alrededor de un lirio en (x, floorY, z)
function sparkSpots(x, floorY, z) {
  return Array.from({ length: SPARKS.count }, (_, k) => {
    const a = (k / SPARKS.count) * Math.PI * 2 + (k % 3) * 0.4;
    const r = 0.35 + (k % 4) * 0.12;
    return { x: x + Math.cos(a) * r, y: floorY + SPARKS.y + ((k * 7) % 5) * 0.18, z: z + Math.sin(a) * r };
  });
}

const colored = (geometry, colorAt) => {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    colorAt(c, pos.getX(i), pos.getY(i), pos.getZ(i), i);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
};
const solid = (geometry, hex) => colored(geometry, (c) => c.set(hex));

// Un pétalo: cinta que sale del centro, sube, se curva hacia afuera y se enrula
// en la punta, con un giro a lo largo (un lazo). Ámbar en la base, violeta y más
// claro en la punta.
function petalGeometry(base = LILY.violet, tipColor = LILY.violetTip) {
  const P = LILY.petal;
  const g = new THREE.PlaneGeometry(1, 1, 1, 10);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const side = pos.getX(i) * P.width * 0.5;
    const t = pos.getY(i) + 0.5; // 0 en el centro, 1 en la punta
    const width = side * Math.sin(Math.min(1, t * 1.4 + 0.15) * Math.PI * 0.95);
    const twist = t * 1.4;
    const out = t * P.length;
    const up = Math.sin(t * Math.PI * 0.75) * 0.22 - t * t * t * 0.25; // sube y se enrula hacia abajo
    pos.setXYZ(i, out, up + width * Math.sin(twist), width * Math.cos(twist));
  }
  g.computeVertexNormals();
  const amber = new THREE.Color(LILY.amber);
  const violet = new THREE.Color(base);
  const tip = new THREE.Color(tipColor);
  return colored(g, (c, x) => {
    const t = x / P.length;
    if (t < 0.18) c.copy(amber).lerp(violet, t / 0.18);
    else c.copy(violet).lerp(tip, (t - 0.18) / 0.82);
  });
}

// color, tip: el color de los pétalos (base y punta); la forma es la misma
function lilyGeometry(color, tip) {
  const L = LILY;
  const parts = [solid(new THREE.CylinderGeometry(L.stemR, L.stemR * 1.4, L.stem, 5).translate(0, L.stem / 2, 0), L.stemColor)];
  for (let k = 0; k < L.leaves; k++) {
    const leaf = new THREE.SphereGeometry(1, 6, 3).scale(L.leaf, 0.015, L.leaf * 0.16)
      .translate(L.leaf * 0.85, 0, 0).rotateZ(0.9).rotateY((k / L.leaves) * Math.PI * 2 + 0.4);
    parts.push(solid(leaf, L.stemColor));
  }
  const petal = petalGeometry(color, tip);
  for (let k = 0; k < L.petals; k++) {
    parts.push(petal.clone().rotateZ(k % 2 ? 0.15 : 0).rotateY((k / L.petals) * Math.PI * 2).translate(0, L.headY, 0));
  }
  parts.push(solid(new THREE.SphereGeometry(L.center, 8, 5).translate(0, L.headY + 0.02, 0), L.amber));
  for (let k = 0; k < L.stamens; k++) {
    const a = (k / L.stamens) * Math.PI * 2 + 0.5;
    const stem = new THREE.CylinderGeometry(0.006, 0.006, L.stamen, 3).translate(0, L.stamen / 2, 0).rotateZ(0.45).rotateY(a);
    parts.push(solid(stem.translate(0, L.headY, 0), 0xe8d9a0));
    const tip = new THREE.Vector3(0, L.stamen, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.45).applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
    parts.push(solid(new THREE.SphereGeometry(0.022, 5, 3).scale(1, 1.6, 1).translate(tip.x, tip.y + L.headY, tip.z), L.amber));
  }
  return mergeGeometries(parts);
}

function pollenGeometry() {
  const positions = new Float32Array(POLLEN.count * 3);
  for (let i = 0; i < POLLEN.count; i++) {
    const a = (i / POLLEN.count) * Math.PI * 2 * 3.7;
    const r = POLLEN.radius * (0.35 + 0.65 * (((i * 7) % 10) / 10));
    positions.set([Math.cos(a) * r, LILY.headY + (((i * 13) % 10) / 10) * POLLEN.rise, Math.sin(a) * r], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  return g;
}

// spots: [{ x, z, color, tip }] (LILIES de templo-plano.js); floorY: altura del piso
// Devuelve { group, setReady(i, ready), isReady(i), update(dt) }
export function createLilies(spots, floorY) {
  const group = new THREE.Group();
  group.name = 'Lirios Lazo';
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: LILY.glow });
  // (el brillo toma el color de cada vértice, como la Primaverina)
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;',
    );
  };
  material.customProgramCacheKey = () => 'lirio-lazo';
  const pollenMaterial = new THREE.PointsMaterial({ color: POLLEN.color, size: POLLEN.size, transparent: true, opacity: 0.95, depthWrite: false });
  const pollenGeo = pollenGeometry();
  const lilies = spots.map((s, i) => {
    const mesh = new THREE.Mesh(lilyGeometry(s.color, s.tip), material);
    mesh.castShadow = true;
    mesh.position.set(s.x, floorY, s.z);
    mesh.rotation.y = i * 1.7;
    mesh.name = `Lirio Lazo ${s.number ?? i + 1}`;
    const pollen = new THREE.Points(pollenGeo, pollenMaterial);
    mesh.add(pollen);
    group.add(mesh);
    return { mesh, pollen, phase: i * 0.9 };
  });

  // Destellos y halos de todos los lirios en dos mallas (dos llamadas de dibujo
  // en total): el de un lirio sin polen se esconde con escala 0
  const sparkPoints = spots.flatMap((s) => sparkSpots(s.x, floorY, s.z));
  const haloPoints = spots.map((s) => ({ x: s.x, y: floorY + SPARKS.halo.y, z: s.z }));
  const sparks = createGlows(sparkPoints, { color: POLLEN.color, size: SPARKS.size, strength: SPARKS.strength, blink: SPARKS.blink, fogKeep: SPARKS.fogKeep });
  const halos = createGlows(haloPoints, { color: POLLEN.color, size: SPARKS.halo.size, strength: SPARKS.halo.strength, fogKeep: SPARKS.fogKeep });
  sparks.mesh.name = 'destellos de los Lirios Lazo';
  halos.mesh.name = 'halos de los Lirios Lazo';
  group.add(sparks.mesh, halos.mesh);
  const matrix = new THREE.Matrix4();
  const showGlow = (glows, index, p, size) => {
    glows.mesh.setMatrixAt(index, matrix.makeScale(size, size, size).setPosition(p.x, p.y, p.z));
    glows.mesh.instanceMatrix.needsUpdate = true;
  };
  const ready = spots.map(() => true);

  let time = 0;
  return {
    group,
    /** Con polen (puntitos que flotan y destellos dorados) o recién tomado (sin). */
    setReady(i, on) {
      if (ready[i] === on) return;
      ready[i] = on;
      lilies[i].pollen.visible = on;
      for (let k = 0; k < SPARKS.count; k++) {
        const index = i * SPARKS.count + k;
        showGlow(sparks, index, sparkPoints[index], on ? SPARKS.size : 0);
      }
      showGlow(halos, i, haloPoints[i], on ? SPARKS.halo.size : 0);
    },
    /** ¿El lirio i muestra sus destellos? (para probar desde ?debug) */
    isReady: (i) => ready[i],
    update(dt) {
      time += dt;
      sparks.update(dt);
      halos.update(dt);
      for (const l of lilies) {
        // Se mecen apenas; el polen gira y sube y baja
        l.mesh.rotation.z = Math.sin(time * 0.8 + l.phase) * 0.03;
        l.pollen.rotation.y = time * 0.4 + l.phase;
        l.pollen.position.y = Math.sin(time * 1.3 + l.phase) * 0.04;
      }
    },
  };
}
