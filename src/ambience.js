import * as THREE from 'three';
import { m } from './scale.js';

// Ambiente: un solo lugar que maneja el cielo, la niebla, el sol, la luz
// ambiente, el tono de los materiales, el mar, la luna, las estrellas y la
// mezcla del sonido de ambiente, con transiciones suaves.
//
// Como en el Nivel 11, no hay luces nuevas: los materiales comparten unos pocos
// valores (uniforms) que los tiñen, y cambiar un valor cambia toda la escena.
//
// Un solo eje: la noche (0 a 1), entre el día (CLEAR) y la noche (NIGHT). (Hasta
// el 1 de diciembre había también lluvia, con nubes, gotas, piso mojado y
// truenos; ningún capítulo la usaba y se quitó.)

// --- Estados ---------------------------------------------------------------------
// Despejado: cielo, niebla, sol y luz ambiente se toman de la escena tal como la
// arma main.js (no se repiten acá), y el mar, de beach.js
// Era: colores gastados. Cuánto color pierden los materiales depende del
// capítulo (CHAPTER_DESATURATE): apenas en el 1 y cada vez más. El tinte es
// apenas polvoriento (en Ciudad Prompt: tint 0xffffff y desaturate 0)
export const CHAPTER_DESATURATE = { 1: 0.1, 2: 0.2, 3: 0.3, 4: 0.35 };
const CLEAR = { tint: 0xf7f4ee, desaturate: CHAPTER_DESATURATE[1] };
// Noche: cielo azul oscuro, luna fría y débil (la misma luz del sol, con otro
// color y mucha menos intensidad: las sombras quedan muy suaves)
const NIGHT = {
  sky: 0x0d1830, fogNear: m(250), fogFar: m(1300),
  sun: 0.32, sunColor: 0x9fb6ea, ambient: 0.5, ambientColor: 0x4a5d8c,
  tint: 0xd6def4, desaturate: 0.25,
  sea: { shallow: 0x1d3a4c, deep: 0x0d2233, crest: 0x2f4d60, foam: 0x8a9db4 },
};
// Atardecer: a mitad de la transición el cielo y el sol pasan por un tono cálido
const DUSK = { sky: 0xd2875e, sun: 0xffa86a, strength: 0.55 };

// --- Transición --------------------------------------------------------------------
const TRANSITION = 15; // s para pasar del día a la noche (o al revés)
// Los tramos son anchos y casi lineales (ease), y los colores y las luces se
// mezclan como los ve el ojo (en sRGB y en escala gamma): así el cambio se
// reparte en todo el tiempo y no casi todo en el medio. Primero atardece y
// oscurece, después se encienden las luces (de a poco, cada ventana en su
// momento) y al final aparecen las estrellas y los grillos. Al amanecer, al revés.
const NIGHT_SKY_PART = [0, 1];
const LIGHTS_PART = [0.2, 0.85];
const STARS_PART = [0.45, 1];
const CRICKETS_PART = [0.4, 1];
const EASE_CURVE = 0.25; // 0 = lineal; 1 = smoothstep (casi todo en el medio)

// --- Luna y estrellas ------------------------------------------------------------------
// Una cúpula que solo pinta los píxeles de cielo (se dibuja al final de lo opaco,
// a la profundidad máxima). La luna está sobre el mar, hacia el sur, a ~17°.
export const MOON_DIR = new THREE.Vector3(-0.35, 0.33, -1).normalize();
const MOON_RADIUS = 0.028; // radianes (≈ 1,6°: más grande que la real, para que se vea)
const MOON_COLOR = 0xe6ecfa;
const STAR_GRID = 70; // celdas por radián (cada una puede tener una estrella)
const STAR_DENSITY = 0.1; // fracción de celdas con estrella
// Reflejo en el mar: de día, el brillo del sol; de noche, un camino suave de la luna
const SUN_DIR = new THREE.Vector3(80, 110, 50).normalize(); // (el mismo de main.js y beach.js)
const SEA_GLINT = { day: 0.45, dayPower: 120, night: 0.35, nightPower: 22 };

// --- Niebla que se aleja al subir ---------------------------------------------------
// Era tiene la niebla cerca (main.js). Por encima de FOG_LIFT.from sobre el piso,
// cada metro de altura la aleja FOG_LIFT.rate metros: volando alto se ve un poco
// más, y la vista aérea sigue viendo la ciudad.
const FOG_LIFT = { from: m(20), rate: 1.2 };

// Valores compartidos por todos los materiales
const uniforms = {
  uWeatherTint: { value: new THREE.Color(1, 1, 1) },
  uWeatherDesaturate: { value: 0 },
};
// Luces de noche, compartidas con fachadas, carteles, entradas y faroles:
// uLights = cuánto están encendidas (0 de día, 1 de noche); uClock = segundos,
// para que las ventanas se prendan y apaguen.
export const lightUniforms = {
  uLights: { value: 0 },
  uClock: { value: 0 },
};

// Avance dentro de un tramo [a, b]: casi lineal, con un toque de suavidad en las
// puntas (EASE_CURVE), así no se concentra el cambio en el medio
const ease = ([a, b], v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return (1 - EASE_CURVE) * t + EASE_CURVE * t * t * (3 - 2 * t);
};

const WEATHER_PARS = /* glsl */ `
  uniform vec3 uWeatherTint;
  uniform float uWeatherDesaturate;`;
// El tinte se aplica a la luz que reciben las cosas, no a la que emiten: así las
// ventanas, carteles y faroles encendidos conservan su color cálido
const WEATHER_TINT = /* glsl */ `
  {
    #ifdef LAMBERT
      vec3 weatherLit = outgoingLight - totalEmissiveRadiance;
    #else
      vec3 weatherLit = outgoingLight;
    #endif
    float weatherLuma = dot(weatherLit, vec3(0.299, 0.587, 0.114));
    weatherLit = mix(weatherLit, vec3(weatherLuma), uWeatherDesaturate) * uWeatherTint;
    #ifdef LAMBERT
      outgoingLight = weatherLit + totalEmissiveRadiance;
    #else
      outgoingLight = weatherLit;
    #endif
  }`;
// Agrega el tinte del ambiente a un material Lambert o Basic, sin perder lo
// que ya tuviera en onBeforeCompile.
function weatherize(material) {
  if (material.userData.weather) return;
  material.userData.weather = 'tint';
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, { uWeatherTint: uniforms.uWeatherTint, uWeatherDesaturate: uniforms.uWeatherDesaturate });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
${WEATHER_PARS}`)
      .replace('#include <opaque_fragment>', `${WEATHER_TINT}
#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `${previousKey}|weather-tint`;
  material.needsUpdate = true;
}

// Cúpula del cielo de noche: el mismo color del fondo, más la luna y las
// estrellas. Se dibuja al final de lo opaco y a la profundidad máxima (xyww), así
// solo pinta los píxeles donde no hay nada: casi no cuesta.
function createSky() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uSky: { value: new THREE.Color() },
      uStars: { value: 0 },
      uMoon: { value: 0 },
      uMoonDir: { value: MOON_DIR },
      uMoonColor: { value: new THREE.Color(MOON_COLOR) },
      uTime: { value: 0 },
    },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww; // siempre al fondo
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSky;
      uniform float uStars;
      uniform float uMoon;
      uniform vec3 uMoonDir;
      uniform vec3 uMoonColor;
      uniform float uTime;
      varying vec3 vDir;
      float starHash(vec2 p) {
        uvec2 q = uvec2(ivec2(p) + 4096) * uvec2(1597334673u, 3812015801u);
        uint n = (q.x ^ q.y) * 1597334673u;
        n = (n ^ (n >> 15u)) * 2246822519u;
        return float((n ^ (n >> 13u)) >> 16u) / 65535.0;
      }
      void main() {
        vec3 d = normalize(vDir);
        vec3 color = uSky;
        // Estrellas: una celda por cada ~0,8°; algunas tienen una estrella que titila
        if (uStars > 0.001 && d.y > 0.0) {
          vec2 g = vec2(atan(d.z, d.x), asin(d.y)) * ${STAR_GRID.toFixed(1)};
          vec2 cell = floor(g);
          vec2 f = fract(g);
          float h = starHash(cell);
          if (h > ${(1 - STAR_DENSITY).toFixed(3)}) {
            vec2 pos = vec2(starHash(cell + 17.0), starHash(cell + 41.0)) * 0.6 + 0.2;
            float size = 0.07 + 0.08 * starHash(cell + 5.0);
            float star = 1.0 - smoothstep(size * 0.3, size, length(f - pos));
            float twinkle = 0.75 + 0.25 * sin(uTime * (1.0 + 3.0 * h) + h * 50.0);
            float bright = 0.35 + 0.65 * starHash(cell + 9.0);
            color += vec3(0.85, 0.9, 1.0) * star * twinkle * bright * uStars * smoothstep(0.02, 0.2, d.y);
          }
        }
        // Luna: disco con un borde suave y un resplandor alrededor
        if (uMoon > 0.001) {
          float c = dot(d, uMoonDir);
          float disc = smoothstep(cos(${MOON_RADIUS.toFixed(4)}) - 0.00004, cos(${MOON_RADIUS.toFixed(4)}) + 0.00004, c);
          float glow = pow(max(c, 0.0), 900.0) * 0.4 + pow(max(c, 0.0), 60.0) * 0.07;
          color += uMoonColor * (disc + glow) * uMoon;
        }
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(m(1000), 32, 16), material);
  mesh.frustumCulled = false; // sigue a la cámara
  mesh.renderOrder = 10; // al final de lo opaco: solo pinta el cielo libre
  mesh.name = 'cielo de noche';
  mesh.visible = false;
  return mesh;
}

// options: { scene, sun, ambient, seaUniforms, floorAt, startNight, keys (N
// prende y apaga la noche, solo con ?debug), chapter (1 a 4: cuánto color
// pierden los materiales), onChange }
// nightMeshes: mallas que solo se dibujan con las luces encendidas (halos y
// círculos de luz de los faroles)
// nightLight: { sun, ambient }: la noche más clara (capítulo 4: la luna llena deja
// ver el piso y los bichos de la calle, sin perder los círculos de los faroles)
export function createAmbience({ scene, sun, ambient, seaUniforms, nightMeshes = [], floorAt, startNight = false, keys = true, chapter = 1, nightLight = null, onChange }) {
  if (nightLight) Object.assign(NIGHT, nightLight);
  // Desaturación del capítulo (setChapter la cambia al pasar al siguiente)
  const setChapter = (n) => { CLEAR.desaturate = CHAPTER_DESATURATE[n] ?? CLEAR.desaturate; };
  setChapter(chapter);
  CLEAR.sea = {};
  for (const key of Object.keys(NIGHT.sea)) CLEAR.sea[key] = seaUniforms[key].value.getHex();
  Object.assign(CLEAR, {
    sky: scene.background.getHex(), fogNear: scene.fog.near, fogFar: scene.fog.far,
    sun: sun.intensity, sunColor: sun.color.getHex(), ambient: ambient.intensity, ambientColor: ambient.color.getHex(),
  });
  const levels = { night: startNight ? 1 : 0 };
  const target = { ...levels };
  let time = 0;

  const sky = createSky();
  scene.add(sky);

  // Tinte en todos los materiales Lambert y Basic de la escena
  scene.traverse((o) => {
    if (!o.material) return;
    for (const mat of [].concat(o.material)) {
      if (mat.isMeshLambertMaterial || mat.isMeshBasicMaterial) weatherize(mat);
    }
  });

  const color = new THREE.Color();
  const c1 = new THREE.Color();
  const c2 = new THREE.Color();
  const lerp = (a, b, t) => a + (b - a) * t;
  // Mezcla del día y la noche (n = peso de la noche). Los colores se mezclan en
  // sRGB (como los ve el ojo) y las intensidades de luz en escala gamma: así
  // oscurecer se reparte parejo en toda la transición.
  const srgb = (out, hex) => out.set(hex).convertLinearToSRGB();
  const blendColor = (out, a, b, n) => out.copy(srgb(c1, a).lerp(srgb(c2, b), n)).convertSRGBToLinear();
  const GAMMA = 2.2;
  const LIGHT_KEYS = ['sun', 'ambient'];
  // (de día o de noche del todo, el valor exacto de la tabla)
  const value = (key, n) => {
    if (n === 0 || n === 1) return [CLEAR, NIGHT][n][key];
    return LIGHT_KEYS.includes(key) ? lerp(CLEAR[key] ** (1 / GAMMA), NIGHT[key] ** (1 / GAMMA), n) ** GAMMA : lerp(CLEAR[key], NIGHT[key], n);
  };
  const colorOf = (out, key, n) => blendColor(out, CLEAR[key], NIGHT[key], n);

  const toggleNight = () => {
    target.night = target.night > 0.5 ? 0 : 1;
    onChange?.();
  };
  // N solo con ?debug: cada capítulo tiene su hora
  addEventListener('keydown', (e) => {
    if (!keys || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyN') toggleNight();
  });

  const sunDir = new THREE.Vector3();

  function update(dt, camera) {
    time += dt;
    const step = dt / TRANSITION;
    const before = levels.night;
    levels.night += Math.max(-step, Math.min(step, target.night - levels.night));
    if (Math.abs(target.night - levels.night) < 1e-9) levels.night = target.night; // (sin restos de redondeo)
    if ((before < 1 && levels.night === 1) || (before > 0 && levels.night === 0)) onChange?.();

    const n = ease(NIGHT_SKY_PART, levels.night); // cuánto oscureció
    const lights = ease(LIGHTS_PART, levels.night);
    const stars = ease(STARS_PART, levels.night);
    const dusk = Math.sin(Math.PI * n) * DUSK.strength; // atardecer / amanecer

    // Cielo y niebla (comparten color)
    colorOf(color, 'sky', n);
    // (en sRGB: en luz lineal, sobre el cielo casi negro, un poco de naranja pesa
    // demasiado y el final del anochecer cae de golpe)
    color.convertLinearToSRGB().lerp(srgb(c1, DUSK.sky), dusk * 0.6).convertSRGBToLinear();
    scene.background.copy(color);
    scene.fog.color.copy(color);
    // La niebla se aleja al subir, y termina antes que el alcance de la cámara
    // (400 m): si no, de noche, la ciudad se cortaría de golpe en el borde
    const height = camera.position.y - floorAt(camera.position.x, camera.position.z);
    const lift = Math.max(0, height - FOG_LIFT.from) * FOG_LIFT.rate;
    scene.fog.far = Math.min(value('fogFar', n) + lift, camera.far * 0.95);
    scene.fog.near = Math.min(value('fogNear', n) + lift, scene.fog.far * 0.4);

    // Luces: las mismas de siempre (de noche, la del sol hace de luna)
    sun.intensity = value('sun', n);
    colorOf(sun.color, 'sunColor', n).lerp(c1.set(DUSK.sun), dusk);
    ambient.intensity = value('ambient', n);
    colorOf(ambient.color, 'ambientColor', n);

    // Tono de los materiales y luces de noche
    colorOf(uniforms.uWeatherTint.value, 'tint', n);
    uniforms.uWeatherDesaturate.value = value('desaturate', n);
    lightUniforms.uLights.value = lights;
    lightUniforms.uClock.value = time;
    for (const mesh of nightMeshes) mesh.visible = lights > 0.001;

    // Mar: oscuro de noche; el brillo del sol pasa a ser el reflejo suave de la luna
    for (const key of Object.keys(NIGHT.sea)) blendColor(seaUniforms[key].value, CLEAR.sea[key], NIGHT.sea[key], n);
    if (seaUniforms.sunDir) {
      seaUniforms.sunDir.value.copy(sunDir.copy(SUN_DIR).lerp(MOON_DIR, n).normalize());
      seaUniforms.glint.value.copy(c1.set(0xffffff).multiplyScalar(SEA_GLINT.day).lerp(c2.set(MOON_COLOR).multiplyScalar(SEA_GLINT.night), n));
      seaUniforms.glintPower.value = lerp(SEA_GLINT.dayPower, SEA_GLINT.nightPower, n);
    }

    // Luna y estrellas
    sky.visible = n > 0.001;
    if (sky.visible) {
      sky.position.copy(camera.position);
      const u = sky.material.uniforms;
      u.uSky.value.copy(color);
      u.uStars.value = stars;
      u.uMoon.value = n;
      u.uTime.value = time;
    }
  }

  // Mezcla del sonido de ambiente: de noche suenan los grillos
  const soundMix = () => {
    const n = ease(NIGHT_SKY_PART, levels.night);
    return { sea: 1, crickets: ease(CRICKETS_PART, levels.night) };
  };

  return {
    update, toggleNight, soundMix, setChapter,
    get night() { return target.night > 0.5; },
    levels, meshes: { sky }, uniforms,
  };
}
