import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CITY_SIZE, SAND_EDGE, SHORE } from './city.js';
import { createRandom } from './random.js';
import { SAND_HEIGHT, m } from './scale.js';

// La playa ocupa el lado -Z de la ciudad. Todas las medidas en metros.
export const BEACH_EDGE = -CITY_SIZE / 2; // donde termina la ciudad (la costanera va de acá a SAND_EDGE)
// Línea media de la orilla (z = −295): está en city.js junto a la costanera,
// porque surfaceAt la usa para saber dónde empieza el agua
export { SHORE };
const SAND_Y = SAND_HEIGHT;
// Palmeras y sombrillas: metros desde el borde de la arena hacia el agua. Las
// sombrillas quedan donde estaban; las palmeras, a la misma distancia de la
// costanera que antes de la calle.
const PALM_BAND = [m(4), m(12)];
const UMBRELLA_BAND = [m(14), m(36)];
const RAMP_CLEARANCE = m(1); // ni troncos ni sombrillas a menos de 1 m de una bajada
const SEA_Y = m(-0.1);
const UNDERWATER = m(20); // arena que sigue debajo del agua poco profunda
const SWASH = m(5); // cuánto se mete el plano del agua en la arena
const SEA_DEPTH = m(2500); // pasa de largo el final de la niebla

const PALMS = 60; // a lo largo de todo el frente de la ciudad
const UMBRELLAS = 70;
const PALM = { height: m(9), baseR: m(0.3), topR: m(0.18), lean: m(1.2), leaf: m(4.2) };
const UMBRELLA = { pole: m(2.3), poleR: m(0.03), radius: m(1.6), cone: m(0.6) };
const TOWEL = { w: m(0.9), d: m(1.8), h: m(0.03), offset: m(1.9) };
const DECOR_SPACING = m(7); // distancia mínima entre palmeras y sombrillas
// Corredor frente al eje del bulevar (x = 0), sin palmeras ni sombrillas: así
// desde la fuente del parque se ve el mar. Se mide hasta la punta de las hojas
// o de la toalla, no solo hasta el tronco o el palo.
const VIEW_CORRIDOR = m(10); // medio ancho: 20 m en total
const PALM_REACH = m(6.5); // hojas (4,2 m) más la inclinación del tronco, con la escala más grande
const UMBRELLA_REACH = m(2.8); // toalla al costado de la sombrilla
const UMBRELLA_COLORS = [0xe2483d, 0xf4f1e6, 0x2f86c9, 0xf2a93b, 0x35a58a, 0xe86f9a];

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });

// La arena arranca en el borde de la ciudad, por debajo de la costanera: así, a
// los costados de la ciudad, empalma con el pasto sin dejar hueco
function createSand(width) {
  const depth = BEACH_EDGE - SHORE + UNDERWATER;
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
    lambert(0xf5dc82),
  );
  sand.position.set(0, SAND_Y, BEACH_EDGE - depth / 2);
  sand.receiveShadow = true;
  return sand;
}

// El agua es un solo rectángulo: las olas, la espuma y la orilla que va y viene
// se dibujan con unos pocos senos por píxel, sin texturas ni reflejos.
function createSea(width) {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        time: { value: 0 },
        shore: { value: SHORE },
        sunDir: { value: new THREE.Vector3(80, 110, 50).normalize() },
        // Brillo sobre las olas: de día el sol (blanco y concentrado); de noche,
        // ambience.js lo cambia por un reflejo suave y ancho de la luna
        glint: { value: new THREE.Color(0.45, 0.45, 0.45) },
        glintPower: { value: 120 },
        // Mar de día nublado, gris verdoso (Ciudad Prompt: 0x8ee3ea, 0x56bfe6 y 0x9fe2f5)
        shallow: { value: new THREE.Color(0x8fb4b2) },
        deep: { value: new THREE.Color(0x5f8c9c) },
        crest: { value: new THREE.Color(0xa6c3c6) },
        foam: { value: new THREE.Color(0xffffff) },
        wetSand: { value: new THREE.Color(0x8f7038) },
      },
    ]),
    fog: true,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time, shore;
      uniform vec3 sunDir, shallow, deep, crest, foam, wetSand, glint;
      uniform float glintPower;
      varying vec3 vWorld;
      #include <fog_pars_fragment>

      void main() {
        vec2 p = vWorld.xz;
        // Orilla ondulada que avanza y retrocede. s > 0: agua, s < 0: arena
        float wobble = sin(p.x * 0.13 + time * 0.3) * 0.6 + sin(p.x * 0.37 - time * 0.25) * 0.3;
        float s = shore + wobble + sin(time * 0.7) * 0.9 - p.y;

        // Olas que viajan hacia la costa; se apagan a lo lejos para que no titilen
        float near = 1.0 - smoothstep(150.0, 500.0, vFogDepth); // metros
        float bend = sin(p.x * 0.045 + time * 0.15) * 1.2;
        float a = p.y * 0.42 + p.x * 0.06 + bend - time * 1.1;
        float b = p.y * 0.31 - p.x * 0.19 - time * 1.4;
        float c = p.y * 0.57 + p.x * 0.23 - bend - time * 1.9;
        float height = sin(a) * 0.5 + sin(b) * 0.3 + sin(c) * 0.2;

        vec3 color = mix(shallow, deep, smoothstep(0.0, 30.0, s));
        color = mix(color, crest, smoothstep(0.0, 1.0, height) * (0.35 + 0.25 * sin(p.x * 0.031 - p.y * 0.047 + time * 0.2)) * near);

        // Brillo del sol
        vec2 slope = vec2(cos(b) * -0.35 + cos(c) * 0.5, cos(a) * 0.4 + cos(b) * 0.3 + cos(c) * 0.3) * 0.12;
        vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 halfDir = normalize(sunDir + normalize(cameraPosition - vWorld));
        color += glint * pow(max(dot(normal, halfDir), 0.0), glintPower) * near;

        // Espuma: la línea de la orilla y unas rompientes que se acercan
        float edge = 1.0 - smoothstep(0.9, 2.0 + sin(p.x * 0.9 + time) * 0.25, s);
        float breaker = smoothstep(0.93, 1.0, sin(s * 0.7 + time * 0.8 + bend))
          * smoothstep(1.0, 3.0, s) * (1.0 - smoothstep(7.0, 15.0, s))
          * smoothstep(-0.3, 0.6, sin(p.x * 0.22 + time * 0.2));
        color = mix(color, foam, max(edge, breaker * 0.7));

        // Agua transparente cerca de la costa y arena mojada más allá de la espuma
        float water = smoothstep(0.0, 0.15, s);
        float waterAlpha = mix(0.65, 1.0, max(edge, smoothstep(0.0, 11.0, s)));
        float wetAlpha = smoothstep(-1.8, -0.2, s) * 0.45;
        gl_FragColor = vec4(mix(wetSand, color, water), mix(wetAlpha, waterAlpha, water));

        // La niebla va al final, ya en el espacio de color de salida (como en Three)
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(width, SEA_DEPTH).rotateX(-Math.PI / 2),
    material,
  );
  sea.position.set(0, SEA_Y, SHORE + SWASH - SEA_DEPTH / 2);
  return sea;
}

// Copas de palmera: hojas curvas que salen del tope del tronco. lean: cuánto se
// inclina el tronco (las palmeras del templo del capítulo 2 van más rectas)
function createCrownGeometry(lean = PALM.lean) {
  const leaves = [];
  const COUNT = 8;
  for (let i = 0; i < COUNT; i++) {
    const leaf = new THREE.PlaneGeometry(1, 2.6, 2, 4);
    const pos = leaf.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const t = (pos.getY(k) + 1.3) / 2.6; // 0 en el tronco, 1 en la punta
      const side = pos.getX(k) * (0.2 + Math.sin(t * Math.PI) * 0.8);
      pos.setXYZ(k, side, t * 0.9 - t * t * 1.9 - Math.abs(side) * 0.35, t * 2.5);
    }
    leaf.rotateY((i / COUNT) * Math.PI * 2);
    leaf.computeVertexNormals();
    leaves.push(leaf);
  }
  // La hoja dibujada llega a 2,5 de largo: se escala a PALM.leaf y se pone en la punta del tronco
  const k = PALM.leaf / 2.5;
  return mergeGeometries(leaves).scale(k, k, k).translate(lean, PALM.height - m(0.2), 0);
}

function createTrunkGeometry(lean = PALM.lean) {
  const trunk = new THREE.CylinderGeometry(PALM.topR, PALM.baseR, PALM.height, 6, 5).translate(0, PALM.height / 2, 0);
  const pos = trunk.attributes.position;
  for (let k = 0; k < pos.count; k++) {
    pos.setX(k, pos.getX(k) + lean * (pos.getY(k) / PALM.height) ** 2); // tronco inclinado
  }
  trunk.computeVertexNormals();
  return trunk;
}

// La palmera de la playa (tronco y copa, 9 m de alto), para usarla en otro lado
export function createPalmGeometries({ lean = PALM.lean } = {}) {
  return { trunk: createTrunkGeometry(lean), crown: createCrownGeometry(lean), height: PALM.height, colors: { trunk: 0x8a6642, crown: 0x4c9a3f } };
}

function addInstanced(group, geometry, material, spots, colors) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  spots.forEach((s, i) => {
    dummy.position.set(s.x, s.y ?? SAND_Y, s.z);
    // tilt: inclinación alrededor de X antes de girar (las sombrillas caídas)
    dummy.rotation.set(s.tilt ?? 0, s.angle, 0, 'YXZ');
    dummy.scale.setScalar(s.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    if (colors) mesh.setColorAt(i, color.set(colors[i]));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
}

// extraPalms: palmeras de otros lugares ({ x, y, z, angle, scale }), por
// ejemplo el bulevar; se dibujan con las de la playa, sin llamadas de más.
// ramps: bajadas de la costanera ({ x, width, z0, z1 }), que quedan libres.
function createDecorations(group, extraPalms, ramps) {
  const random = createRandom('beach');
  const rand = random.range;
  const limit = CITY_SIZE / 2 - m(6);
  const taken = [];
  // zMin, zMax: metros desde el borde de la arena hacia el agua
  const place = (count, zMin, zMax, scaleMin, scaleMax) => {
    const spots = [];
    for (let tries = 0; spots.length < count && tries < 4000; tries++) {
      const x = rand(-limit, limit);
      const z = SAND_EDGE - rand(zMin, zMax);
      if (taken.some((s) => Math.hypot(s.x - x, s.z - z) < DECOR_SPACING)) continue;
      const spot = { x, z, angle: rand(0, Math.PI * 2), scale: rand(scaleMin, scaleMax) };
      taken.push(spot);
      spots.push(spot);
    }
    return spots;
  };

  // Palmeras cerca de la ciudad, sombrillas hacia el agua. Se ubican como
  // siempre y después se sacan las del corredor, así las demás no cambian.
  // Fuera del corredor y lejos de las bajadas (reach: lo que ocupa desde su centro)
  const onRamp = (s, reach) => ramps.some((r) => Math.abs(s.x - r.x) < r.width / 2 + reach + RAMP_CLEARANCE
    && s.z > r.z1 - reach - RAMP_CLEARANCE);
  const outside = (corridorReach, footprint) => (s) => Math.abs(s.x) >= VIEW_CORRIDOR + corridorReach
    && !onRamp(s, footprint);
  const beachPalms = place(PALMS, ...PALM_BAND, 0.85, 1.15);
  const palms = beachPalms.filter(outside(PALM_REACH, PALM.baseR * 1.15)).concat(extraPalms);
  addInstanced(group, createTrunkGeometry(), lambert(0x8a6642), palms);
  addInstanced(group, createCrownGeometry(), lambert(0x4c9a3f, { side: THREE.DoubleSide }), palms);

  const placed = place(UMBRELLAS, ...UMBRELLA_BAND, 0.95, 1.05);
  const pick = () => random.pick(UMBRELLA_COLORS);
  // Colores en el mismo orden de siempre (primero las sombrillas, después las toallas)
  const tops = placed.map(pick);
  const towels = placed.map(pick);
  const keep = placed.map(outside(UMBRELLA_REACH, UMBRELLA_REACH));
  const towelSpots = placed.filter((_, i) => keep[i]);
  // Era: las sombrillas están caídas en la arena, apoyadas en la punta del palo y
  // en el borde de la tela. Ese borde (a 2,0 m del pie, de 1,6 m de radio) toca la
  // arena cuando el palo sube FALLEN_RISE sobre el piso: tan(ángulo) = 1,6 / 2,0.
  // Cada una cae para su lado, un poco más o menos inclinada.
  const FALLEN_RISE = Math.atan2(UMBRELLA.radius, UMBRELLA.pole - UMBRELLA.cone / 2);
  const umbrellas = towelSpots.map((s) => ({
    ...s, angle: random.range(0, Math.PI * 2), tilt: Math.PI / 2 - FALLEN_RISE + random.range(-0.06, 0.04),
  }));
  addInstanced(group, new THREE.CylinderGeometry(UMBRELLA.poleR, UMBRELLA.poleR, UMBRELLA.pole, 5)
    .translate(0, UMBRELLA.pole / 2, 0), lambert(0xf0ece0), umbrellas);
  addInstanced(
    group,
    new THREE.ConeGeometry(UMBRELLA.radius, UMBRELLA.cone, 8, 1, true).translate(0, UMBRELLA.pole, 0),
    lambert(0xffffff, { side: THREE.DoubleSide, flatShading: true }),
    umbrellas,
    tops.filter((_, i) => keep[i]),
  );
  // Una toalla al lado de cada sombrilla, en el lugar de siempre (plana en la arena)
  addInstanced(
    group,
    new THREE.BoxGeometry(TOWEL.w, TOWEL.h, TOWEL.d).translate(TOWEL.offset, TOWEL.h / 2, 0),
    lambert(0xffffff),
    towelSpots,
    towels.filter((_, i) => keep[i]),
  );
  return { palms: palms.length - extraPalms.length, umbrellas: umbrellas.length };
}

// width: ancho de la arena y del mar. extraPalms: palmeras de otros lugares (el
// bulevar). ramps: bajadas de la costanera, que quedan libres de palmeras y sombrillas.
export function createBeach(width, { extraPalms = [], ramps = [] } = {}) {
  const group = new THREE.Group();
  group.name = 'playa';
  const sea = createSea(width);
  sea.name = 'mar';
  group.add(createSand(width), sea);
  const counts = createDecorations(group, extraPalms, ramps);

  function update(dt) {
    sea.material.uniforms.time.value += dt;
  }
  // seaUniforms: los colores del mar, que ambience.js oscurece de noche
  return { group, update, seaUniforms: sea.material.uniforms, ...counts };
}
