import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lightUniforms } from './ambience.js';
import { m } from './scale.js';

// Faroles: los del bulevar y la costanera, y los de las veredas de todas las
// calles. Todos en una sola malla. De noche la lámpara brilla (emisiva), con un
// halo suave alrededor y un círculo de luz cálida en el piso: luces falsas, sin
// luces reales (como en el Nivel 11). De día están apagados y halos y círculos no
// se dibujan.

// Farol de plaza: base, poste de 4,5 m, farol y sombrerito
export const LAMP = { base: m(0.5), baseR: m(0.14), height: m(4.5), poleR: m(0.07), box: m(0.36), boxH: m(0.5) };
const LAMP_METAL = 0x2f3437;
const LAMP_GLASS = 0xfff0c2;
const LAMP_GLOW = 1.4; // brillo propio de la lámpara encendida

// --- Faroles de las calles ---------------------------------------------------------
// Cerca del cordón, uno cada 25 m alternando de lado, a 10 m o más de cada esquina.
const STREET_LAMP = {
  curb: m(0.5), // del cordón al centro del poste, sobre la vereda
  spacing: m(25),
  fromCorner: m(10), // desde la esquina de la manzana (así nunca cerca de una senda)
  search: m(6), // si el lugar ideal no sirve, se corre hasta 6 m
  doorClear: m(1.5), // a cada lado de una puerta
  objectClear: m(0.8), // a otras cosas con colisión
  lampClear: m(8), // a otro farol (los del bulevar)
};

// --- Luces falsas --------------------------------------------------------------------
const HALO_SIZE = m(2.6); // diámetro del halo alrededor de la lámpara
const HALO_COLOR = 0xffd9a0;
const HALO_STRENGTH = 0.55;
const POOL_RADIUS = m(6); // círculo de luz en el piso
export const POOL_COLOR = 0xffc674; // (también la luz que toman los autos cercanos)
const POOL_STRENGTH = 0.3;
const POOL_LIFT = m(0.05); // sobre el piso (y sobre el césped, que está 3 cm más alto)

// Lugares de los faroles de las calles: [{ x, y, z }].
// opts: { buildings, passages, colliders, lamps (los que ya hay), keepClear
// (rectángulos donde no va un farol: el paso a las rampas), floorAt, isClosed,
// blocks, step, street, curbHeight }
export function planStreetLamps({ buildings, passages, colliders, lamps, keepClear = [], floorAt, isClosed, blocks, step, street, curbHeight }) {
  const placed = [];
  const length = step - street; // largo de la cuadra, de cordón a cordón (70 m)
  const targets = [];
  for (let t = STREET_LAMP.fromCorner; t <= length - STREET_LAMP.fromCorner + 1e-6; t += STREET_LAMP.spacing) targets.push(t);

  // Frentes de los edificios con local o puerta, y pasajes, que no se tapan
  const shopFaces = buildings.filter((b) => b.shop).map((b) => face(b.blocks[0], b.shop.side));
  const doors = buildings.map((b) => b.entrance);
  // Pasajes: desde la vereda hasta la entrada (4,5 m alrededor del pasaje)
  const passageZones = [...passages.map((p) => ({ x0: p.x0 - 4.5, x1: p.x1 + 4.5, z0: p.z0 - 4.5, z1: p.z1 + 4.5 })), ...keepClear];
  const others = [...lamps];

  const free = (x, z) => {
    if (floorAt(x, z) !== curbHeight) return false; // tiene que haber vereda
    for (const f of shopFaces) if (inFront(f, x, z, 5, 0.5)) return false;
    for (const d of doors) {
      const ahead = (x - d.x) * d.facing.x + (z - d.z) * d.facing.z;
      const side = Math.abs((x - d.x) * d.facing.z - (z - d.z) * d.facing.x);
      if (ahead > 0 && ahead < 5 && side < STREET_LAMP.doorClear) return false;
    }
    for (const r of passageZones) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return false;
    const c = STREET_LAMP.objectClear + LAMP.baseR;
    for (const b of colliders) {
      if (Math.abs(x - b.x) < b.w / 2 + c && Math.abs(z - b.z) < b.d / 2 + c) return false;
    }
    for (const l of others) if (Math.hypot(l.x - x, l.z - z) < STREET_LAMP.lampClear) return false;
    return true;
  };

  for (const alongZ of [true, false]) { // calles a lo largo de Z (x fija) y a lo largo de X
    for (let k = 0; k <= blocks; k++) {
      const c = (k - blocks / 2) * step;
      for (let j = 0; j < blocks; j++) {
        const a0 = (j - blocks / 2) * step + street / 2; // comienzo de la cuadra
        const mid = a0 + length / 2;
        if (alongZ ? isClosed(c, mid) : isClosed(mid, c)) continue; // calle cortada (parque, bulevar)
        targets.forEach((t, i) => {
          const preferred = (j * targets.length + i + k) % 2 ? 1 : -1; // alternando de lado
          for (const side of [preferred, -preferred]) {
            const across = c + side * (street / 2 + STREET_LAMP.curb);
            // El lugar ideal y, si no sirve, de a medio metro hacia los costados
            for (let s = 0; s <= STREET_LAMP.search * 2; s++) {
              const shift = (s % 2 ? 1 : -1) * Math.ceil(s / 2) * m(0.5);
              const along = a0 + t + shift;
              if (along < a0 + STREET_LAMP.fromCorner - 1e-6 || along > a0 + length - STREET_LAMP.fromCorner + 1e-6) continue;
              const x = alongZ ? across : along;
              const z = alongZ ? along : across;
              if (!free(x, z)) continue;
              const lamp = { x, y: floorAt(x, z), z };
              placed.push(lamp);
              others.push(lamp);
              return;
            }
          }
        });
      }
    }
  }
  return placed;
}

// Cara de un cuerpo: { axis, at, normal, from, to } (plano y tramo que ocupa)
function face(box, side) {
  const alongX = side.endsWith('z'); // la cara mira hacia ±z: se extiende a lo largo de X
  const sign = side.startsWith('+') ? 1 : -1;
  return alongX
    ? { axis: 'z', at: box.z + (sign * box.d) / 2, normal: sign, from: box.x - box.w / 2, to: box.x + box.w / 2 }
    : { axis: 'x', at: box.x + (sign * box.w) / 2, normal: sign, from: box.z - box.d / 2, to: box.z + box.d / 2 };
}
// ¿(x, z) está delante de la cara, a menos de `reach` y dentro de su ancho (± margin)?
function inFront(f, x, z, reach, margin) {
  const ahead = ((f.axis === 'z' ? z : x) - f.at) * f.normal;
  const along = f.axis === 'z' ? x : z;
  return ahead > 0 && ahead < reach && along > f.from - margin && along < f.to + margin;
}

// Caja de colisión de un farol
// (redondo, como el poste: ver isInside en cameraModes.js)
export const lampCollider = (l) => ({ x: l.x, y: l.y, z: l.z, w: LAMP.baseR * 2, h: LAMP.height + LAMP.boxH, d: LAMP.baseR * 2, round: true });

// Todos los faroles en una sola malla instanciada (con colores por vértice). La
// lámpara tiene glow = 1: de noche suma brillo propio (lightUniforms.uLights).
export function createLamps(lamps) {
  const part = (geometry, hex, glow = 0) => {
    const c = new THREE.Color(hex);
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(new Array(n).fill(glow), 1));
    return g;
  };
  const { base, baseR, height, poleR, box, boxH } = LAMP;
  const geometry = mergeGeometries([
    part(new THREE.CylinderGeometry(baseR * 0.8, baseR, base, 8).translate(0, base / 2, 0), LAMP_METAL),
    part(new THREE.CylinderGeometry(poleR, poleR, height - base, 6).translate(0, base + (height - base) / 2, 0), LAMP_METAL),
    part(new THREE.BoxGeometry(box, boxH, box).translate(0, height + boxH / 2, 0), LAMP_GLASS, 1),
    part(new THREE.ConeGeometry(box * 0.85, m(0.25), 4).rotateY(Math.PI / 4).translate(0, height + boxH + m(0.125), 0), LAMP_METAL),
  ]);
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLights = lightUniforms.uLights;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vLampGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uLights;\nvarying float vLampGlow;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vLampGlow * uLights * ${LAMP_GLOW.toFixed(2)};`);
  };
  material.customProgramCacheKey = () => 'lamp-glow';
  const mesh = new THREE.InstancedMesh(geometry, material, lamps.length);
  const matrix = new THREE.Matrix4();
  lamps.forEach((l, i) => mesh.setMatrixAt(i, matrix.makeTranslation(l.x, l.y, l.z)));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'faroles';
  return mesh;
}

// Halos y círculos de luz: dos mallas instanciadas con mezcla aditiva (cada una,
// una llamada de dibujo). Se desvanecen con la niebla, porque al sumar luz no se
// las puede teñir del color de la niebla.
export function createLampLights(lamps, floorAt) {
  const fade = /* glsl */ `
    uniform float fogNear;
    uniform float fogFar;
    float fogFade(float depth) { return 1.0 - smoothstep(fogNear, fogFar, depth); }`;

  // Halo: un cuadrado que siempre mira a la cámara, centrado en la lámpara
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color(HALO_COLOR) } }]),
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        vec3 center = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 p = center + (right * position.x + up * position.y) * ${HALO_SIZE.toFixed(2)};
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uLights;
      varying vec2 vUv;
      varying float vDepth;
      ${fade}
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float a = pow(max(1.0 - d, 0.0), 2.2);
        gl_FragColor = vec4(uColor * a * ${HALO_STRENGTH.toFixed(2)} * uLights * fogFade(vDepth), 1.0);
        #include <colorspace_fragment>
      }`,
  }), lamps.length);
  halos.material.uniforms.uLights = lightUniforms.uLights;

  // Círculo de luz en el piso, debajo de cada farol
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color(POOL_COLOR) } }]),
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying float vDepth;
      void main() {
        vUv = uv;
        vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uLights;
      varying vec2 vUv;
      varying float vDepth;
      ${fade}
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        // Degradado suave, con el centro más fuerte
        float a = pow(max(1.0 - d, 0.0), 1.6);
        gl_FragColor = vec4(uColor * a * ${POOL_STRENGTH.toFixed(2)} * uLights * fogFade(vDepth), 1.0);
        #include <colorspace_fragment>
      }`,
  }), lamps.length);
  pools.material.uniforms.uLights = lightUniforms.uLights;

  const matrix = new THREE.Matrix4();
  lamps.forEach((l, i) => {
    halos.setMatrixAt(i, matrix.makeTranslation(l.x, l.y + LAMP.height + LAMP.boxH / 2, l.z));
    // (l.poolY: los del parque, por encima del césped, los caminos y la plaza)
    pools.setMatrixAt(i, matrix.makeScale(POOL_RADIUS * 2, 1, POOL_RADIUS * 2).setPosition(l.x, l.poolY ?? floorAt(l.x, l.z) + POOL_LIFT, l.z));
  });
  for (const mesh of [halos, pools]) {
    mesh.frustumCulled = true;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.visible = false; // de día no se dibujan
  }
  halos.renderOrder = 3;
  pools.renderOrder = 1;
  halos.name = 'halos de los faroles';
  pools.name = 'luz de los faroles en el piso';
  return { halos, pools };
}
