import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SAND_HEIGHT, m } from './scale.js';

// Objetos del capítulo 1: la Primaverina (con su polen), el emisor de canto de
// aves (sobre el techo de un auto del embotellamiento) y la alcantarilla (un caño
// que sale del muro de la costanera hacia la arena). Low poly, generados por
// código. Lugares: places.js.

// Primaverina: una flor silvestre de 45 cm, que asoma por el costado del banco.
// Pétalos lila claro, centro amarillo; brilla apenas, para que se distinga.
const FLOWER = {
  stem: m(0.38), stemR: m(0.012), headY: m(0.42),
  petals: 6, petal: { length: m(0.11), width: m(0.06) }, center: m(0.035),
  leaves: 2, leaf: m(0.09),
  petalColor: 0xd9b3f0, centerColor: 0xffd23f, stemColor: 0x4c8a35,
  glow: 0.25,
};
const POLLEN = { count: 24, radius: m(0.35), size: m(0.025), color: 0xffe066, rise: m(0.25) };

// Emisor: una caja de parlante gris, con la rejilla redonda, una antena y una luz
// que titila (para encontrarlo de cerca). 45 × 30 × 25 cm.
const EMITTER = { w: m(0.45), h: m(0.3), d: m(0.25), grille: m(0.1), antenna: m(0.35), blink: 1.2 };

// Alcantarilla: caño de hormigón que asoma 60 cm del muro de la costanera, con la
// boca oscura. Por dentro mide 32 cm: la abeja chiquita entra, la gigante no.
export const PIPE = {
  inner: m(0.16), outer: m(0.22), out: m(0.6), // radios y cuánto asoma del muro
  wallZ: m(-249), // muro de la costanera, del lado de la arena (SAND_EDGE)
};
// El caño está medio enterrado en la arena: el agujero empieza bajo la arena y
// llega a 29 cm sobre ella. Así la abeja chiquita entra volando a su altura de
// siempre (10 cm sobre la arena) sin chocar el borde de abajo
const PIPE_AXIS_Y = SAND_HEIGHT + m(0.13);

const paint = (geometry, hex) => {
  const c = new THREE.Color(hex);
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  g.deleteAttribute('uv');
  return g;
};

function createFlower() {
  const F = FLOWER;
  const parts = [paint(new THREE.CylinderGeometry(F.stemR, F.stemR * 1.3, F.stem, 5).translate(0, F.stem / 2, 0), F.stemColor)];
  for (let k = 0; k < F.leaves; k++) {
    const leaf = new THREE.SphereGeometry(1, 5, 3).scale(F.leaf, m(0.01), F.leaf * 0.4)
      .translate(F.leaf * 0.8, 0, 0).rotateZ(0.5).rotateY(k * Math.PI + 0.6).translate(0, F.stem * (0.3 + 0.25 * k), 0);
    parts.push(paint(leaf, F.stemColor));
  }
  for (let k = 0; k < F.petals; k++) {
    const petal = new THREE.SphereGeometry(1, 6, 3).scale(F.petal.length, m(0.012), F.petal.width)
      .translate(F.petal.length * 0.9, 0, 0).rotateZ(0.25).rotateY((k / F.petals) * Math.PI * 2).translate(0, F.headY, 0);
    parts.push(paint(petal, F.petalColor));
  }
  parts.push(paint(new THREE.SphereGeometry(F.center, 6, 4).scale(1, 0.6, 1).translate(0, F.headY + m(0.01), 0), F.centerColor));
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: F.glow });
  // (el brillo toma el color de cada vértice: los pétalos brillan lila y el centro amarillo)
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;',
    );
  };
  material.customProgramCacheKey = () => 'primaverina';
  const mesh = new THREE.Mesh(mergeGeometries(parts), material);
  mesh.castShadow = true;
  mesh.name = 'Primaverina';
  return mesh;
}

// Polen: puntitos que flotan alrededor de la flor (desaparecen al tomarlo)
function createPollen() {
  const positions = new Float32Array(POLLEN.count * 3);
  const seeds = new Float32Array(POLLEN.count);
  for (let i = 0; i < POLLEN.count; i++) {
    const a = (i / POLLEN.count) * Math.PI * 2 * 3.7;
    const r = POLLEN.radius * (0.4 + 0.6 * ((i * 7) % 10) / 10);
    positions.set([Math.cos(a) * r, FLOWER.headY + ((i * 13) % 10) / 10 * POLLEN.rise, Math.sin(a) * r], i * 3);
    seeds[i] = i * 0.37;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  const material = new THREE.PointsMaterial({ color: POLLEN.color, size: POLLEN.size, transparent: true, opacity: 0.9, depthWrite: false });
  const points = new THREE.Points(geometry, material);
  points.name = 'polen';
  return points;
}

function createEmitter() {
  const E = EMITTER;
  const parts = [
    paint(new THREE.BoxGeometry(E.w, E.h, E.d).translate(0, E.h / 2, 0), 0x5d6670),
    paint(new THREE.CylinderGeometry(E.grille, E.grille, m(0.02), 12).rotateX(Math.PI / 2).translate(-m(0.08), E.h / 2, E.d / 2), 0x23282d),
    paint(new THREE.CylinderGeometry(m(0.006), m(0.006), E.antenna, 4).translate(E.w / 2 - m(0.05), E.h + E.antenna / 2, 0), 0x2a2e33),
    // Un pajarito pintado de amarillo en el frente: es el emisor de canto de aves
    paint(new THREE.SphereGeometry(m(0.04), 6, 4).scale(1.3, 1, 0.3).translate(m(0.12), E.h / 2 + m(0.03), E.d / 2 + m(0.005)), 0xffd23f),
  ];
  const body = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  body.castShadow = true;
  const led = new THREE.Mesh(new THREE.SphereGeometry(m(0.02), 6, 4), new THREE.MeshBasicMaterial({ color: 0x7dff8a }));
  led.position.set(E.w / 2 - m(0.05), E.h + E.antenna, 0);
  const group = new THREE.Group();
  group.add(body, led);
  group.name = 'emisor de canto de aves';
  return { group, led };
}

// Caño: un tubo de hormigón a lo largo de z, que sale del muro hacia la arena,
// con la boca oscura adentro
function createPipe() {
  const P = PIPE;
  const length = P.out + m(0.1); // se mete 10 cm en el muro
  const ring = new THREE.CylinderGeometry(P.outer, P.outer, length, 14, 1, true).rotateX(Math.PI / 2);
  const inner = new THREE.CylinderGeometry(P.inner, P.inner, length, 14, 1, true).rotateX(Math.PI / 2).scale(-1, 1, 1); // mirando hacia adentro
  const lip = new THREE.RingGeometry(P.inner, P.outer, 14).rotateY(Math.PI).translate(0, 0, -length / 2); // borde de la boca, mirando al mar
  const concrete = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const tube = new THREE.Mesh(mergeGeometries([paint(ring, 0x9a958a), paint(inner, 0x5a564f), paint(lip, 0xaaa59a)]), concrete);
  tube.castShadow = true;
  tube.receiveShadow = true;
  // Fondo oscuro, 40 cm adentro de la boca: no se ve el otro lado
  const dark = new THREE.Mesh(new THREE.CircleGeometry(P.inner, 14), new THREE.MeshBasicMaterial({ color: 0x050607 }));
  dark.position.z = -length / 2 + m(0.4);
  dark.rotation.y = Math.PI;
  const group = new THREE.Group();
  group.add(tube, dark);
  group.name = 'alcantarilla';
  return group;
}

// places: CHAPTER1_PLACES (places.js). floorAt(x, z): altura del piso.
// Devuelve { group, colliders, takePollen(), hideEmitter(), flower, inPipe(p),
// pipeMouth, update(dt) }
export function createChapterObjects({ places, floorAt }) {
  const group = new THREE.Group();
  group.name = 'objetos del capítulo 1';

  const flower = createFlower();
  const f = places.primaverina;
  flower.position.set(f.x, floorAt(f.x, f.z), f.z);
  flower.rotation.y = 0.7;
  const pollen = createPollen();
  flower.add(pollen);
  group.add(flower);

  const emitter = createEmitter();
  const e = places.emisor;
  emitter.group.position.set(e.x, e.y ?? floorAt(e.x, e.z), e.z);
  emitter.group.rotation.y = 0.4;
  group.add(emitter.group);

  const pipe = createPipe();
  const a = places.alcantarilla;
  pipe.position.set(a.x, PIPE_AXIS_Y, PIPE.wallZ - PIPE.out / 2 + m(0.05));
  group.add(pipe);
  const mouthZ = PIPE.wallZ - PIPE.out; // la boca, del lado del mar
  // Colisión del caño: cuatro cajas alrededor del agujero (arriba, abajo y a los
  // costados), así se puede entrar por el medio
  const t = PIPE.outer - PIPE.inner;
  const zc = PIPE.wallZ - PIPE.out / 2;
  const colliders = [
    { x: a.x, y: PIPE_AXIS_Y + PIPE.inner, z: zc, w: PIPE.outer * 2, h: t, d: PIPE.out },
    { x: a.x, y: PIPE_AXIS_Y - PIPE.outer, z: zc, w: PIPE.outer * 2, h: t, d: PIPE.out },
    { x: a.x - PIPE.inner - t / 2, y: PIPE_AXIS_Y - PIPE.inner, z: zc, w: t, h: PIPE.inner * 2, d: PIPE.out },
    { x: a.x + PIPE.inner + t / 2, y: PIPE_AXIS_Y - PIPE.inner, z: zc, w: t, h: PIPE.inner * 2, d: PIPE.out },
  ];

  let time = 0;
  return {
    group,
    colliders,
    flower,
    pipeMouth: { x: a.x, y: PIPE_AXIS_Y, z: mouthZ },
    /** El polen ya se tomó: deja de flotar. */
    takePollen() { pollen.visible = false; },
    /** El emisor ya se tomó: desaparece del techo del auto. */
    hideEmitter() { emitter.group.visible = false; },
    /** ¿Está p ({ x, y, z }) dentro del caño? (ya pasó la boca) */
    inPipe(p) {
      return Math.abs(p.x - a.x) < PIPE.inner && Math.abs(p.y - PIPE_AXIS_Y) < PIPE.inner
        && p.z > mouthZ + m(0.05) && p.z < PIPE.wallZ + m(0.3);
    },
    update(dt) {
      time += dt;
      // El polen gira despacio y sube y baja
      pollen.rotation.y = time * 0.4;
      pollen.position.y = Math.sin(time * 1.3) * m(0.03);
      // La luz del emisor titila
      emitter.led.visible = (time % EMITTER.blink) < EMITTER.blink * 0.6;
    },
  };
}
