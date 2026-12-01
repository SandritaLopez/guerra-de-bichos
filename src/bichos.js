import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { m } from './scale.js';

// Bichos del capítulo 1, low poly y generados por código. Ninguno pelea:
// - Lomo del bicho gigante del mar: asoma en el agua y se hunde (una vez).
// - Avispa: se lleva la Primaverina volando.
// - Bicho dormido: tapa la alcantarilla; con el canto de aves despierta y se va.

const paint = (geometry, hex) => {
  const c = new THREE.Color(hex);
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
  g.deleteAttribute('uv');
  return g;
};
const lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const ease = (t) => t * t * (3 - 2 * t);

// --- Lomo del mar -------------------------------------------------------------------
// Un monstruo enorme, que se nota que no es normal: un lomo de 180 m, a 135 m de
// la orilla, que asoma hasta 20 m sobre el agua y ocupa casi todo el horizonte
// visto desde la playa. Segmentos low poly azul grisáceo oscuro con tonos
// rojizos y 9 aletas curvas hacia atrás, más altas en el medio. Mientras sube le
// caen chorros de agua blanca y hace espuma donde toca el mar. Sube despacio, se
// queda unos segundos y se hunde, una sola vez. Su largo va a lo largo de x
// (paralelo a la costa), con la cola hacia −x.
const LOMO = {
  length: m(180),
  humps: 9, // segmentos del lomo
  body: { height: m(10), across: m(30) }, // en el medio (más bajo y angosto hacia las puntas)
  fins: { height: m(13), min: m(5), thick: m(1.4) }, // aleta del medio y de las puntas
  colors: { dark: 0x34404f, mid: 0x46505e, red: 0x7a4a42, fin: 0x6e3d36, finBase: 0x3a4250 },
  water: -0.1, // altura del mar (beach.js)
  hidden: m(26), // cuánto está hundido antes de asomar (más que su alto con las aletas)
  rise: 4.5, hold: 3, sink: 4.5, // segundos
  drift: m(10), // lo que avanza mientras asoma
  spray: { count: 700, size: m(1.6), gravity: m(9), from: 0.15 }, // chorros: desde que asomó un 15 %
};
const LOMO_TOTAL = LOMO.rise + LOMO.hold + LOMO.sink;

// Perfil del lomo: 1 en el medio, más bajo hacia las puntas (t de −1 a 1)
const profile = (t) => 1 - 0.55 * Math.abs(t) ** 1.6;

// Colorea cada triángulo según su centro (cuerpo low poly de un solo tono por cara)
function colorFaces(geometry, colorAt) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = g.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const center = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    center.set(0, 0, 0);
    for (let k = 0; k < 3; k++) center.x += pos.getX(i + k) / 3, center.y += pos.getY(i + k) / 3, center.z += pos.getZ(i + k) / 3;
    colorAt(center, c);
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

// Aleta curva hacia atrás (hacia −x), de alto h, en el plano x-y, con espesor
function finGeometry(h) {
  const w = h * 0.55; // ancho de la base
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h * 0.1);
  s.lineTo(w / 2, -h * 0.1);
  s.quadraticCurveTo(w * 0.35, h * 0.75, -h * 0.5, h); // borde de adelante, curvo hasta la punta
  s.quadraticCurveTo(-h * 0.22, h * 0.4, -w / 2, -h * 0.1); // borde de atrás, cóncavo
  return new THREE.ExtrudeGeometry(s, { depth: LOMO.fins.thick, bevelEnabled: false, curveSegments: 4 })
    .translate(0, 0, -LOMO.fins.thick / 2);
}

function createSeaBackGeometry() {
  const L = LOMO;
  const parts = [];
  const step = L.length / L.humps;
  for (let k = 0; k < L.humps; k++) {
    const t = (k - (L.humps - 1) / 2) / ((L.humps - 1) / 2);
    const x = t * (L.length / 2 - step / 2);
    const p = profile(t);
    // Segmento: una gota de lomo, apenas inclinada hacia atrás
    parts.push(new THREE.IcosahedronGeometry(1, 1)
      .scale(step * 0.75, L.body.height * p, L.body.across * 0.5 * p).rotateZ(0.12).translate(x, 0, 0));
    // Aleta, sobre el segmento
    const h = L.fins.min + (L.fins.height - L.fins.min) * (1 - Math.abs(t) ** 1.2);
    parts.push(finGeometry(h).translate(x, L.body.height * p * 0.82, 0));
  }
  // Base que une los segmentos, bajo el agua y apenas asomada
  parts.push(new THREE.IcosahedronGeometry(1, 2).scale(L.length * 0.55, L.body.height * 0.45, L.body.across * 0.5));
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => {
    g.deleteAttribute('uv');
    return g;
  }));
  // Colores: azul grisáceo oscuro abajo, tonos rojizos hacia arriba, y las aletas
  // rojizas con la base oscura. Cada cara con su tono, apenas distinto.
  const dark = new THREE.Color(L.colors.dark);
  const mid = new THREE.Color(L.colors.mid);
  const red = new THREE.Color(L.colors.red);
  const fin = new THREE.Color(L.colors.fin);
  const finBase = new THREE.Color(L.colors.finBase);
  return colorFaces(merged, (p, out) => {
    const noise = (Math.sin(p.x * 0.37 + p.z * 1.7) * Math.sin(p.y * 0.9 + p.x * 0.11) + 1) / 2;
    const top = THREE.MathUtils.clamp(p.y / L.body.height, 0, 1);
    if (Math.abs(p.z) <= L.fins.thick / 2 + 0.01 && p.y > L.body.height * 0.4) {
      out.copy(finBase).lerp(fin, THREE.MathUtils.clamp((p.y - L.body.height * 0.5) / L.fins.height, 0, 1)); // aleta
    } else {
      out.copy(dark).lerp(mid, noise).lerp(red, top * top * (0.4 + 0.6 * noise));
    }
  });
}

// place: { x, z } (el centro, en el mar). La x se elige al asomar (frente a la abeja).
export function createSeaBack(place) {
  const L = LOMO;
  const group = new THREE.Group();
  group.name = 'lomo del bicho del mar';
  group.visible = false;

  const body = new THREE.Mesh(createSeaBackGeometry(), lambert());
  body.name = 'lomo';
  group.add(body);

  // Espuma: un anillo blanco y achatado alrededor del lomo, sobre el agua
  const foamMaterial = new THREE.MeshBasicMaterial({ color: 0xf4f7f8, transparent: true, opacity: 0, depthWrite: false });
  const foam = new THREE.Mesh(new THREE.RingGeometry(0.82, 1.05, 40).rotateX(-Math.PI / 2)
    .scale(L.length * 0.55, 1, L.body.across * 0.62), foamMaterial);
  foam.position.y = L.water + m(0.08);
  group.add(foam);

  // Chorros: gotas blancas que caen del lomo al agua mientras sube y se queda
  const S = L.spray;
  const drops = new Float32Array(S.count * 3);
  const speed = new Float32Array(S.count);
  const sprayGeometry = new THREE.BufferGeometry();
  sprayGeometry.setAttribute('position', new THREE.BufferAttribute(drops, 3));
  const sprayMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: S.size, transparent: true, opacity: 0.85, depthWrite: false });
  const spray = new THREE.Points(sprayGeometry, sprayMaterial);
  spray.frustumCulled = false;
  group.add(spray);
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Una gota nueva, arriba del lomo (en coordenadas del lomo)
  const respawn = (i, bodyY) => {
    const t = random() * 2 - 1;
    const p = profile(t);
    const side = random() < 0.5 ? -1 : 1;
    drops[i * 3] = t * L.length * 0.48;
    drops[i * 3 + 1] = bodyY + L.body.height * p * (0.55 + 0.4 * random());
    drops[i * 3 + 2] = side * L.body.across * 0.5 * p * (0.35 + 0.4 * random());
    speed[i] = random() * m(2);
  };

  let t = -1; // −1: todavía no asomó
  let baseX = place.x;
  const center = new THREE.Vector3();
  return {
    mesh: group,
    duration: LOMO_TOTAL,
    /** Asoma una vez, frente a x (y vuelve a hundirse). Devuelve el punto que
     * conviene mirar para verlo entero. */
    play(x = place.x) {
      if (t >= 0) return center;
      t = 0;
      baseX = x;
      group.visible = true;
      group.position.set(baseX, 0, place.z);
      body.position.y = -L.hidden;
      for (let i = 0; i < S.count; i++) respawn(i, -L.hidden);
      return center.set(baseX, m(8), place.z);
    },
    update(dt) {
      if (t < 0 || !group.visible) return;
      t += dt;
      let up;
      if (t < L.rise) up = ease(t / L.rise);
      else if (t < L.rise + L.hold) up = 1;
      else up = 1 - ease(Math.min(1, (t - L.rise - L.hold) / L.sink));
      body.position.y = -L.hidden + L.hidden * up; // arriba: la mitad del lomo sobre el agua
      group.position.x = baseX + L.drift * (t / LOMO_TOTAL);
      center.x = group.position.x;
      foamMaterial.opacity = 0.75 * Math.min(1, up * 1.5);
      // Chorros: caen y, al llegar al agua, vuelven a salir de arriba mientras el
      // lomo está afuera; después se apagan
      const pouring = up > S.from && t < L.rise + L.hold + L.sink * 0.4;
      sprayMaterial.opacity = 0.85 * Math.min(1, up * 2);
      for (let i = 0; i < S.count; i++) {
        speed[i] += S.gravity * dt;
        drops[i * 3 + 1] -= speed[i] * dt;
        if (drops[i * 3 + 1] < L.water) {
          if (pouring) respawn(i, body.position.y);
          else drops[i * 3 + 1] = L.water - m(50); // bajo el agua: no se ve
        }
      }
      sprayGeometry.attributes.position.needsUpdate = true;
      if (t >= LOMO_TOTAL) group.visible = false;
    },
  };
}

// --- Avispa ---------------------------------------------------------------------------
// Avispa de 5,6 m (el modelo mide 4,7 y se agranda): cabeza, tórax, abdomen a
// rayas amarillas y negras, alas que aletean y patas. Mira hacia +z.
const WASP = {
  scale: 1.2,
  yellow: 0xe8b324, black: 0x1d1b18, wing: 0xdde6ee,
  flap: 26, // aleteos por segundo (rápido: se ve borroso)
  hover: 1.1, // segundos quieta sobre la flor antes de agarrarla e irse
  grabAt: 0.7, // segundos: agarra la flor
  fly: 3.4, // segundos hasta perderse
  hidden: 9, // segundos: después ya no se ve
};

const HELD = new THREE.Vector3(0, -m(0.45), 0); // la flor, colgando entre las patas
const UPRIGHT = new THREE.Quaternion();

function createWaspBody() {
  const W = WASP;
  const parts = [];
  // Abdomen a rayas: anillos alternados
  for (let k = 0; k < 5; k++) {
    const r = m(0.75) * (1 - Math.abs(k - 1.6) / 4.2);
    parts.push(paint(new THREE.SphereGeometry(1, 8, 6).scale(r, r * 0.9, m(0.42)).translate(0, m(1.2), -m(0.9) - k * m(0.42)), k % 2 ? W.black : W.yellow));
  }
  parts.push(paint(new THREE.ConeGeometry(m(0.18), m(0.5), 6).rotateX(-Math.PI / 2).translate(0, m(1.15), -m(3.0)), W.black)); // aguijón
  parts.push(paint(new THREE.SphereGeometry(m(0.55), 8, 6).scale(1, 0.95, 1.2).translate(0, m(1.35), 0), W.black)); // tórax
  parts.push(paint(new THREE.SphereGeometry(m(0.48), 8, 6).scale(1.1, 1, 0.9).translate(0, m(1.45), m(0.95)), W.yellow)); // cabeza
  for (const s of [-1, 1]) {
    parts.push(paint(new THREE.SphereGeometry(m(0.2), 6, 4).translate(s * m(0.32), m(1.6), m(1.25)), W.black)); // ojos
    parts.push(paint(new THREE.CylinderGeometry(m(0.025), m(0.025), m(0.9), 4).rotateX(0.9).rotateZ(s * 0.35).translate(s * m(0.25), m(2.05), m(1.55)), W.black)); // antenas
    for (let k = 0; k < 3; k++) { // patas, colgando
      parts.push(paint(new THREE.CylinderGeometry(m(0.04), m(0.03), m(1.1), 4).rotateZ(s * 0.5).translate(s * m(0.45), m(0.65), m(0.35) - k * m(0.35)), W.black));
    }
  }
  return mergeGeometries(parts);
}

export function createWasp() {
  const group = new THREE.Group();
  group.name = 'avispa';
  const body = new THREE.Mesh(createWaspBody(), lambert());
  body.castShadow = true;
  group.add(body);
  // Alas: dos planos claros y medio transparentes que aletean desde el tórax
  const wingMaterial = new THREE.MeshLambertMaterial({ color: WASP.wing, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const wings = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * m(0.35), m(1.75), m(0.1));
    const wing = new THREE.Mesh(new THREE.CircleGeometry(1, 10).scale(m(1.7), m(0.55), 1).rotateX(-Math.PI / 2).translate(s * m(1.6), 0, -m(0.5)), wingMaterial);
    pivot.add(wing);
    pivot.userData.side = s;
    group.add(pivot);
    return pivot;
  });
  // Donde lleva la flor (entre las patas)
  const hold = new THREE.Group();
  hold.position.set(0, m(0.15), m(0.2));
  group.add(hold);
  group.scale.setScalar(WASP.scale);
  group.visible = false;

  let t = -1;
  let flower = null;
  const start = new THREE.Vector3();
  const path = [];
  const point = new THREE.Vector3();
  const next = new THREE.Vector3();
  const curve = new THREE.CatmullRomCurve3();

  return {
    group,
    duration: WASP.hover + WASP.fly,
    /** Está en el aire (desde que aparece hasta que se pierde): suena su vuelo. */
    get flying() { return t >= 0; },
    /** Aparece sobre la flor (above: dónde se queda quieta), la agarra y se va por
     * un camino fijo (away: puntos hacia donde se va). */
    play(above, away, flowerObject) {
      start.copy(above);
      path.length = 0;
      path.push(start.clone(), ...away.map((p) => p.clone()));
      curve.points = path;
      flower = flowerObject;
      group.position.copy(start);
      group.visible = true;
      t = 0;
    },
    update(dt) {
      if (t < 0) return;
      t += dt;
      for (const w of wings) w.rotation.z = w.userData.side * Math.sin(t * WASP.flap * Math.PI * 2) * 0.6;
      if (flower && t >= WASP.grabAt && flower.parent !== hold) {
        hold.attach(flower); // la flor pasa a la avispa, sin moverse de donde estaba…
      }
      if (flower && flower.parent === hold) {
        // …y sube rápido hasta sus patas
        const k = 1 - Math.exp(-6 * dt);
        flower.position.lerp(HELD, k);
        flower.quaternion.slerp(UPRIGHT, k);
      }
      if (t < WASP.hover) {
        group.position.copy(start).setY(start.y + Math.sin(t * 5) * m(0.15)); // quieta, apenas sube y baja
      } else {
        const u = Math.min(1, (t - WASP.hover) / WASP.fly);
        curve.getPointAt(ease(u) * 0.999, point);
        curve.getPointAt(Math.min(1, ease(u) * 0.999 + 0.01), next);
        group.position.copy(point);
        group.lookAt(next.x, point.y, next.z); // mira hacia donde va
      }
      if (t >= WASP.hidden) {
        group.visible = false;
        t = -1;
      }
    },
  };
}

// --- Bicho dormido ------------------------------------------------------------------
// Un escarabajo enorme, de 7 m de la cola a los cuernos, echado en la arena a lo
// largo del muro, tapando la boca de la alcantarilla: un solo caparazón oscuro y
// redondeado (con una línea fina en el medio), cabeza con cuernitos, ojitos
// entrecerrados y patas recogidas. Respira despacio. Con el
// canto se sacude, se despierta y se va hacia el mar: primero se aparta del
// muro mientras gira (así no atraviesa la balaustrada), después camina por la
// arena y se hunde en el agua. Desde que se despierta, deja de chocar.
const BEETLE = {
  shell: [0x2e2a24, 0x3a342c], belly: 0x1b1916, horn: 0x55493a,
  // Medidas del modelo (se agranda hasta total): caparazón, y la cabeza con los
  // cuernos, que sobresale adelante
  length: m(3.2), width: m(2.4), height: m(1.3), head: m(1), leg: m(0.5),
  total: m(7), // de la cola a los cuernos
  breathe: 0.35, // respiraciones por segundo
  shiver: 0.7, // segundos sacudiéndose al despertar
  walk: 7, // segundos hasta perderse en el mar
  scared: 2.2, // segundos que tarda en correrse (el dormilón de la terraza, capítulo 4)
  turnEvery: m(5), // gira hacia el mar a medida que se aparta: del todo a los 5 m
  sea: { from: m(-290), depth: m(4), to: m(-312) }, // se hunde desde esta z hasta to
};
const BEETLE_SCALE = BEETLE.total / (BEETLE.length + BEETLE.head);
// Lo que ocupa, ya agrandado: largo (con la cabeza) y ancho (con las patas)
export const BEETLE_SIZE = {
  length: BEETLE.total,
  across: (BEETLE.width + 2 * (m(0.15) + BEETLE.leg / 2)) * BEETLE_SCALE,
  height: (BEETLE.height + m(0.15)) * BEETLE_SCALE,
  front: (BEETLE.head / 2) * BEETLE_SCALE, // el centro de la caja, corrido hacia la cabeza
};

function createBeetleBody() {
  const B = BEETLE;
  const parts = [];
  // Un solo caparazón: una cúpula redondeada y continua, como la de una vaquita
  // de San Antonio, con una línea fina en el medio (donde se juntan las alas)
  parts.push(paint(new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    .scale(B.width / 2, B.height, B.length / 2).translate(0, m(0.15), 0), B.shell[1]));
  parts.push(paint(new THREE.SphereGeometry(1, 4, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    .scale(m(0.035), B.height * 1.008, B.length / 2 * 1.008).translate(0, m(0.15), 0), B.shell[0]));
  parts.push(paint(new THREE.SphereGeometry(1, 8, 5).scale(B.width / 2.2, m(0.35), B.length / 2.1).translate(0, m(0.25), 0), B.belly));
  parts.push(paint(new THREE.SphereGeometry(m(0.55), 8, 6).scale(1.2, 0.8, 1).translate(0, m(0.45), B.length / 2 + m(0.2)), B.belly)); // cabeza
  for (const s of [-1, 1]) {
    // Ojitos redondos, con un brillo: así se ve tierno (y dormido, con los ojos
    // entrecerrados: la parte de arriba la tapa el párpado)
    parts.push(paint(new THREE.SphereGeometry(m(0.13), 8, 6).translate(s * m(0.3), m(0.52), B.length / 2 + m(0.68)), 0xf2efe6));
    parts.push(paint(new THREE.SphereGeometry(m(0.135), 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)
      .translate(s * m(0.3), m(0.55), B.length / 2 + m(0.685)), B.belly)); // párpado
    parts.push(paint(new THREE.ConeGeometry(m(0.1), m(0.6), 5).rotateX(0.9).translate(s * m(0.3), m(0.75), B.length / 2 + m(0.55)), B.horn));
    for (let k = 0; k < 3; k++) { // patas recogidas
      parts.push(paint(new THREE.BoxGeometry(B.leg, m(0.12), m(0.12)).rotateZ(s * -0.4).translate(s * (B.width / 2 + m(0.15)), m(0.25), m(0.8) - k * m(0.8)), B.belly));
    }
  }
  return mergeGeometries(parts);
}

// place: { x, z }: el centro de lo que ocupa (en la arena); y: altura de la
// arena; facing: hacia dónde mira (rad; π/2 = hacia +x, a lo largo del muro).
// options (capítulo 4, el dormilón de la terraza de la Reina): scale (más
// grande), scaredTo ({ x, z }: al despertarse se asusta y se corre hasta ahí, y se
// queda, en lugar de irse al mar). Con scale o away, la caja de choque va girada
// como el bicho.
export function createSleepingBug(place, y, facing = Math.PI / 2, { scale = 1, scaredTo = null } = {}) {
  const B = BEETLE;
  const S = Object.fromEntries(Object.entries(BEETLE_SIZE).map(([k, v]) => [k, v * scale]));
  const group = new THREE.Group();
  group.name = 'bicho dormido';
  const body = new THREE.Mesh(createBeetleBody(), lambert());
  body.castShadow = true;
  body.receiveShadow = true;
  body.scale.setScalar(BEETLE_SCALE);
  group.add(body);
  group.scale.setScalar(scale);
  // El modelo tiene la cabeza adelante: se corre hacia atrás para que lo que
  // ocupa quede centrado en place
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  group.position.set(place.x - fx * S.front, y, place.z - fz * S.front);
  group.rotation.y = facing;

  // Colisión: una caja (está a lo largo de x o de z); se saca cuando se va
  const along = Math.abs(fx) > 0.5; // mira hacia ±x
  const turned = scale !== 1 || scaredTo;
  const collider = turned
    ? { x: place.x, y, z: place.z, w: S.across, h: S.height, d: S.length, angle: facing }
    : {
      x: place.x, y, z: place.z,
      w: along ? S.length : S.across, h: S.height, d: along ? S.across : S.length,
    };

  let t = 0;
  let wake = -1; // −1: dormido
  const from = new THREE.Vector3();
  return {
    group,
    collider,
    get awake() { return wake >= 0; },
    /** Se despierta (una vez): se sacude, se da vuelta y se va caminando. Devuelve si se despertó ahora. */
    wakeUp() {
      if (wake >= 0) return false;
      wake = 0;
      from.copy(group.position);
      collider.h = 0; // ya no tapa la alcantarilla
      collider.y = -1000;
      return true;
    },
    update(dt) {
      t += dt;
      if (wake < 0) {
        body.scale.y = BEETLE_SCALE * (1 + 0.04 * Math.sin(t * B.breathe * Math.PI * 2)); // respira
        return;
      }
      wake += dt;
      if (wake < B.shiver) {
        body.position.x = Math.sin(wake * 60) * m(0.12); // se sacude
        body.scale.y = BEETLE_SCALE * 1.08;
        return;
      }
      body.position.x = 0;
      body.scale.y = BEETLE_SCALE;
      if (scaredTo) {
        // Asustado, se corre de costado hasta scaredTo y se queda ahí, respirando rápido
        const u = Math.min(1, (wake - B.shiver) / B.scared);
        group.position.set(
          from.x + (scaredTo.x - place.x) * ease(u),
          from.y + (u < 1 ? Math.abs(Math.sin(wake * 9)) * m(0.12) * scale : 0),
          from.z + (scaredTo.z - place.z) * ease(u),
        );
        if (u >= 1) body.scale.y = BEETLE_SCALE * (1 + 0.06 * Math.sin(t * 2.5 * Math.PI * 2));
        return;
      }
      const u = Math.min(1, (wake - B.shiver) / B.walk);
      // Se aparta del muro hacia el mar (−z) y, a medida que se aleja, gira para
      // mirar al mar (rotation.y = π): girar pegado al muro le metería la cola
      // en la balaustrada. Camina con un balanceo y se hunde al llegar al agua.
      const z = from.z + (B.sea.to - from.z) * ease(u);
      const away = from.z - z;
      group.rotation.y = facing + (Math.PI - facing) * Math.min(1, away / B.turnEvery);
      const sink = THREE.MathUtils.clamp((B.sea.from - z) / (B.sea.from - B.sea.to), 0, 1);
      group.position.set(from.x, from.y + Math.abs(Math.sin(wake * 7)) * m(0.1) - B.sea.depth * sink, z);
      if (u >= 1) group.visible = false;
    },
  };
}
