import * as THREE from 'three';
import { createCity, CITY_SIZE } from './city.js';
import { createGiantPath, GIANT, GIANT_SCENE, START_BUILDING } from './capitulo4.js';
import { createCars } from './cars.js';
import { createBeach, BEACH_EDGE, SHORE } from './beach.js';
import { createCameraModes } from './cameraModes.js';
import { createBee, SIZES, ENERGY, SHIFT } from './bee.js';
import { createSound } from './sound.js';
import { createAmbience } from './ambience.js';
import { createMenu } from './menu.js';
import { createSign } from './sign.js';
import { createColmena } from './colmena.js';
import { createBeacon } from './baliza.js';
import { createChapterEnd } from './final.js';
import { createCollection } from './coleccion.js';
import { createPlanilla } from './planilla.js';
import { createVignettes } from './vinetas.js';
import { INTRO, INTRO_TITLE } from './capitulo1.js';
import { createChapter1 } from './juego1.js';
import { createChapter2 } from './juego2.js';
import { createChapter3 } from './juego3.js';
import { createChapter4, planChapter4 } from './juego4.js';
import { CLEAR as TEMPLE_CLEAR, SUN as TEMPLE_SUN } from './templo-plano.js';
import { SEED } from './random.js';
import { m } from './scale.js';

// Antes de armar la ciudad (unos segundos en los que la página no responde): que
// se vea la pantalla de carga, con su imagen (hasta 1,5 s esperándola)
{
  const coverImage = new Image();
  coverImage.src = `${import.meta.env.BASE_URL}imagenes/portada.webp`;
  await Promise.race([coverImage.decode().catch(() => {}), new Promise((done) => { setTimeout(done, 1500); })]);
  await new Promise((done) => { requestAnimationFrame(() => setTimeout(done, 0)); });
}

// Lo que es de todos los capítulos: la ciudad, la abeja, la cámara, el ambiente,
// el sonido, la Colmena, la baliza, la planilla de colección, el menú, la pausa,
// el tablero (tamaño y energía) y el final. Y, al empezar el juego (capítulo 1),
// la portada y las viñetas del inicio.
// Lo propio de cada capítulo está en juego1.js, juego2.js, juego3.js y juego4.js.
// ?capitulo=2, 3 o 4 abre ese capítulo (lo abre también «Seguir» en el mapa del
// final del capítulo anterior).

const params = new URLSearchParams(location.search);
const debug = params.has('debug');
const CHAPTER = [2, 3, 4].includes(Number(params.get('capitulo'))) ? Number(params.get('capitulo')) : 1;

// Cielo, luces y niebla de cada capítulo (sun.dir: de dónde viene el sol).
// 1: día apenas nublado. Cielo celeste nublado, sol débil y frío, más luz
// ambiente (la del cielo cubierto). Ciudad Prompt usaba cielo 0xbcd9ea, sol 2,6
// y ambiente 1,3. Niebla de 120 a 380 m, apenas dentro del alcance de la cámara.
// (El 29 de noviembre se probó 35–230 m: demasiado cerrada.)
// 2: niebla muy cerrada, gris verdosa, y el templo en penumbra: poca luz
// ambiente y un sol fuerte, casi a pico, que solo entra por el techo roto.
const LOOKS = {
  1: {
    sky: 0xadc4d3, sun: { color: 0xf4efe6, intensity: 1.9, dir: { x: 80, y: 110, z: 50 } },
    ambient: { color: 0xdfe4ea, intensity: 1.45 }, fog: [m(120), m(380)],
  },
  2: {
    sky: 0x7b8783, sun: { color: 0xfbe6bd, intensity: 2.4, dir: TEMPLE_SUN },
    ambient: { color: 0xaab6ba, intensity: 0.5 }, fog: [m(8), m(75)],
  },
  // 3: noche (arranca con la noche del ambiente: estos son los
  // valores «de día», que no se ven). Adentro del laboratorio, las luces de
  // emergencia rojas y la luna por el techo de vidrio roto.
  3: {
    sky: 0x7d8a96, sun: { color: 0xf4efe6, intensity: 1.9, dir: { x: 80, y: 110, z: 50 } },
    ambient: { color: 0xdfe4ea, intensity: 1.45 }, fog: [m(120), m(380)],
  },
  // 4: noche despejada, con luna llena (arranca con la noche del ambiente). Estos
  // son los valores del amanecer del final, cuando la Recielo arregla el aire:
  // un día limpio, sin la niebla de los otros capítulos.
  4: {
    sky: 0xb4d3e6, sun: { color: 0xfff0dc, intensity: 2.1, dir: { x: 80, y: 110, z: 50 } },
    ambient: { color: 0xe4ebf2, intensity: 1.4 }, fog: [m(220), m(500)],
  },
};
const LOOK = LOOKS[CHAPTER];

// Sombras más baratas: una sola muestra filtrada por hardware (2×2) en lugar de
// las 5 muestras con seno y coseno que trae Three.js 0.187. Medido en una Intel
// HD 610: ahorra ~4 ms por cuadro en el parque y la calle, y el borde se ve casi
// igual. Tiene que correr antes de que se compile cualquier material.
function useCheapShadows() {
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const patched = chunk.replace(
    /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0[\s\S]*?\) \* 0\.2;/,
    'shadow = texture( shadowMap, shadowCoord.xyz );',
  );
  if (patched === chunk) console.warn('Guerra de Bichos: no se pudo simplificar el filtrado de sombras (¿cambió Three.js?)');
  THREE.ShaderChunk.shadowmap_pars_fragment = patched;
  return patched !== chunk;
}

// ?debug&noopt desactiva las optimizaciones de GPU (sombra barata y orden de
// dibujo), para comparar en la misma PC
const optimize = !(debug && params.has('noopt'));
const cheapShadows = optimize && useCheapShadows();

// Medidas en metros (1 unidad = 1 m). La ciudad mide CITY_SIZE = 490 m de lado.
// Al subir, la niebla se aleja (ambience.js). El alcance corto cuida la
// precisión de profundidad con la abeja chiquita (near de 2 cm).
// Alcance de la cámara, apenas más que la niebla del capítulo 1. En el 4 (noche
// despejada) se ve más lejos: desde el cartel se ve la torre de la Reina.
const VIEW_FAR = CHAPTER === 4 ? m(540) : m(400);
const GROUND = m(5000); // piso de pasto (y plano del mar) que llega más allá de la niebla

const scene = new THREE.Scene();
scene.background = new THREE.Color(LOOK.sky);
scene.fog = new THREE.Fog(LOOK.sky, ...LOOK.fog);

// El near y el campo de visión los pone cameraModes.js según el tamaño de la abeja
const camera = new THREE.PerspectiveCamera(SIZES.small.fov, innerWidth / innerHeight, SIZES.small.near, VIEW_FAR);

const renderer = new THREE.WebGLRenderer({ antialias: true });
// Limitar la resolución interna es lo que más ayuda a una GPU integrada.
let pixelRatio = Math.min(devicePixelRatio, 1.25);
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

// Luces (ambience.js las lleva a otros valores de noche; no hay luces nuevas)
const ambient = new THREE.AmbientLight(LOOK.ambient.color, LOOK.ambient.intensity);
scene.add(ambient);

const sun = new THREE.DirectionalLight(LOOK.sun.color, LOOK.sun.intensity);
// Capítulo 1: dirección fija (80, 110, 50), la misma que usa el brillo del mar
// en beach.js. Capítulo 2: casi a pico (templo-plano.js)
sun.position.set(LOOK.sun.dir.x, LOOK.sun.dir.y, LOOK.sun.dir.z).normalize().multiplyScalar(CITY_SIZE * 1.1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const reach = CITY_SIZE * 0.8; // llega hasta las palmeras de la playa
Object.assign(sun.shadow.camera, {
  left: -reach, right: reach, top: reach, bottom: -reach, near: m(10), far: CITY_SIZE * 2.4,
});
sun.shadow.normalBias = m(0.25); // cada píxel de sombra cubre ~0,4 m
// La ciudad no se mueve: las sombras se calculan una sola vez.
// (los autos llevan una sombra falsa, así que no hace falta actualizarlas)
sun.shadow.autoUpdate = false;
sun.shadow.needsUpdate = true;
scene.add(sun);

// Piso: pasto de un lado, playa y mar del otro
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(GROUND, GROUND),
  new THREE.MeshLambertMaterial({ color: 0x8fa878 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, m(-0.2), BEACH_EDGE + GROUND / 2);
ground.receiveShadow = true;
scene.add(ground);

// Capítulo 2: sin árboles, faroles ni pasto alto donde está el templo.
// Capítulo 4: sin árboles alrededor de la fuente (ahí caminan los escarabajos
// gigantes) y sin balcones en los edificios con ciempiés en las fachadas (los
// taparían): el mar de bichos se planifica antes de armar la ciudad. Y el
// edificio del arranque, en la punta noreste del parque, sube a 5 pisos (desde
// su terraza se ve el parque por encima de los árboles).
let plan4 = null;
const city = createCity({
  clear: CHAPTER === 2 ? TEMPLE_CLEAR : null,
  plazaClearing: CHAPTER === 4 ? m(27) : 0,
  raise: CHAPTER === 4 ? START_BUILDING : null,
  stripBalconies: CHAPTER === 4 ? (buildings) => {
    plan4 = planChapter4(buildings);
    return plan4.wallIds;
  } : null,
});
scene.add(city.group);

// (con los faroles: de noche, el auto que está cerca de uno toma algo de su luz)
// Capítulo 4: ningún auto en el camino del ciempiés gigante (no los atraviesa)
const giantPath = CHAPTER === 4 ? createGiantPath(GIANT_SCENE.endX) : null; // (el camino por el que pasa, después de su escena)
const cars = createCars({
  lamps: city.allLamps, entrances: city.buildings.map((b) => b.entrance),
  keepClear: giantPath && ((x, z) => giantPath.distanceTo(x, z) < GIANT.width / 2 + 3),
});
scene.add(cars.group);
// Los autos abandonados chocan, también los estacionados (con ?cars, en marcha, no)
city.colliders.push(...cars.colliders);

// Con las palmeras del bulevar y sin nada encima de las bajadas de la costanera
const beach = createBeach(GROUND, { extraPalms: city.palms, ramps: city.ramps });
scene.add(beach.group);

// Cartel de bienvenida oxidado en la explanada, frente al mar: de PRIMAVERA solo
// quedó ERA (sign.js). Con colisión. Tiene que estar antes que el ambiente, que
// tiñe todos los materiales.
const sign = createSign({ lamps: city.allLamps });
scene.add(sign.group);
city.colliders.push(...sign.colliders);

// El capítulo: arma su escena (antes del ambiente) y dice dónde arranca la abeja,
// de qué tamaño y cuál es el piso
const game = ({ 1: createChapter1, 2: createChapter2, 3: createChapter3, 4: createChapter4 })[CHAPTER]({ scene, city, cars, sign, params, debug, plan: plan4 });
const { floorAt } = game;

// Capítulo 2: mientras se juega, la ciudad no se dibuja (ni la playa, los autos
// ni el cartel): por encima de los muros del templo solo hay cielo con niebla y
// la selva (lo mismo en el laboratorio del capítulo 3). Las colisiones siguen
// (la abeja no sale del templo). Con ?debug&ciudad se dibuja igual, para
// comparar los FPS.
const cityParts = [city.group, cars.group, beach.group, sign.group, ground];
if (game.hidesCity && !(debug && params.has('ciudad'))) for (const part of cityParts) part.visible = false;

// Límites de la cámara: el punto que mira la vista aérea queda sobre la ciudad,
// la playa o un poco de agua.
const world = {
  minX: -CITY_SIZE / 2 - m(15),
  maxX: CITY_SIZE / 2 + m(15),
  minZ: SHORE - m(20),
  maxZ: CITY_SIZE / 2 + m(15),
  flyLimit: m(1000), // distancia máxima al centro volando
  maxDistance: m(900), // zoom máximo de la vista aérea
  floorAt, // altura del piso (calle, vereda, césped, templo) para la abeja
  // Techo de vuelo: en el capítulo 4, por encima de la terraza de la Reina (a 60 m)
  maxY: CHAPTER === 4 ? m(80) : m(60),
};
// Ambiente: cielo, niebla, luces, tono de los materiales y noche. Con ?debug, N
// prende y apaga la noche (?noche en la URL: arranca así). Tiene que crearse con
// toda la escena armada: tiñe todos los materiales.
// (el menú de Esc muestra el estado de la noche y el sonido)
let menu = null;
const ambience = createAmbience({
  scene, sun, ambient, seaUniforms: beach.seaUniforms,
  nightMeshes: [city.lampLights.halos, city.lampLights.pools], floorAt,
  // (los capítulos 3 y 4 son de noche)
  startNight: params.has('noche') || CHAPTER >= 3, keys: debug, chapter: CHAPTER,
  // Capítulo 4: luna llena, más clara que la noche de siempre (luna 0,32 y ambiente 0,5)
  nightLight: CHAPTER === 4 ? { sun: 0.62, ambient: 0.95 } : null,
  onChange: () => menu?.refresh(),
});

// Sonido: zumbidos de la abeja y ambiente (mar y grillos). El audio se habilita
// con el primer clic o la primera tecla, pero los sonidos del capítulo arrancan
// recién al empezar a jugar: en la portada, el mapa del inicio y las viñetas del
// inicio no suena nada del juego (ver el bucle). M silencia.
const sound = createSound({
  floorAt, zones: city.soundZones,
  onChange: () => menu?.refresh(),
});
// La abeja (bee.js), con la energía llena. Capítulo 1: gigante (su tamaño
// natural) y sin el poder de achicarse (se lo da la Primaverina). Capítulo 2:
// chiquita, recién salida del caño, con el poder.
const bee = createBee(game.bee);

// Barra de energía (index.html): el nivel; amarilla mientras se gasta (chiquita),
// roja en gigante por debajo de lo mínimo para achicarse, y roja parpadeando si
// quedó chiquita sin energía y sin lugar para crecer. Tiembla si se aprieta Shift
// sin energía suficiente.
const energyBar = document.getElementById('energia');
const energyLevel = document.getElementById('energia-nivel');
let shownEnergy = -1;
function updateEnergyBar() {
  energyBar.hidden = cameraModes.mode !== 'fly' || !bee.canShrink;
  const level = Math.round(bee.energy);
  if (level !== shownEnergy) {
    shownEnergy = level;
    energyLevel.style.width = `${(100 * level) / ENERGY.max}%`;
    energyBar.setAttribute('aria-valuenow', level);
  }
  energyBar.classList.toggle('gastando', bee.size === 'small' && !bee.stuck);
  energyBar.classList.toggle('baja', bee.size === 'giant' && bee.energy < ENERGY.minToShrink);
  energyBar.classList.toggle('trabada', bee.stuck);
  updateSizeBadge();
}

// Tamaño (index.html): una abeja grande y una chiquita; se ilumina la del tamaño
// al que va (o en el que está) y la otra queda apagada. Sin el poder de la
// Primaverina, la chiquita aparece bloqueada.
const sizeBadge = document.getElementById('tamano');
const bigBee = sizeBadge.querySelector('.grande');
const smallBee = sizeBadge.querySelector('.chica');
let shownSize = '';
function updateSizeBadge() {
  sizeBadge.hidden = cameraModes.mode !== 'fly';
  const key = `${bee.size}|${bee.canShrink}`;
  if (key === shownSize) return;
  shownSize = key;
  bigBee.classList.toggle('actual', bee.size === 'giant');
  smallBee.classList.toggle('actual', bee.size === 'small');
  smallBee.classList.toggle('bloqueada', !bee.canShrink);
  smallBee.title = bee.canShrink ? 'Chiquita' : 'Chiquita (bloqueada: falta la Primaverina)';
  sizeBadge.setAttribute('aria-label', `Tamaño: ${bee.size === 'giant' ? 'gigante' : 'chiquita'}${bee.canShrink ? '' : ' (todavía no puede achicarse)'}`);
}
function onShift(result) {
  sound.buzz(result);
  if (result !== SHIFT.TIRED) return;
  energyBar.classList.remove('sin-energia');
  void energyBar.offsetWidth; // reinicia la animación si ya estaba
  energyBar.classList.add('sin-energia');
}

const cameraModes = createCameraModes(camera, renderer.domElement, city.colliders, world, {
  bee, start: game.start, aerial: debug, onShift,
  sheltered: game.sheltered, // dentro de un caño la energía no se gasta
  // Choques contra paredes: no quitan energía, solo suena un golpe suave (y la
  // cámara se sacude, en cameraModes.js)
  onBump: (strength) => sound.bump(strength),
  onChange: () => {
    menu?.refresh();
    if (cameraModes?.locked) menu?.hide(); // capturar el mouse cierra el menú
  },
  onEscape: () => {
    // (en el mapa del final, soltar el mouse no abre el menú)
    if (chapterEnd.stage !== 'playing') return;
    // (con viñetas abiertas, Esc las saltea y no abre el menú)
    if (vignettes.open) {
      vignettes.skip();
      return;
    }
    if (game.onEscape?.()) return;
    planilla.hide({ resume: false });
    menu?.show();
  },
});

// Colección (coleccion.js) y su planilla, con los logros (planilla.js). Tab la
// abre; el juego se pausa mientras está abierta (ver el bucle, al final). Lo
// conseguido se guarda en la pestaña (sessionStorage) para el capítulo
// siguiente; el capítulo 1 empieza de cero. Al abrir un capítulo se olvida lo
// que se había conseguido en él y en los siguientes (si se lo vuelve a jugar,
// cada lirio se cuenta de nuevo recién al tomarlo).
const SAVE_KEY = 'guerra-de-bichos:coleccion';
const storage = {
  read() { try { return JSON.parse(sessionStorage.getItem(SAVE_KEY) ?? '{}'); } catch { return {}; } },
  write(data) { try { sessionStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* sin guardar */ } },
  clear() { try { sessionStorage.removeItem(SAVE_KEY); } catch { /* nada */ } },
};
const collection = createCollection(undefined, { onChange: () => storage.write(collection.save()) });
if (CHAPTER === 1) storage.clear();
else {
  collection.load(storage.read());
  collection.forgetFrom(CHAPTER);
}
// Viñetas (vinetas.js): las del inicio y las de los capítulos (una sola en la página)
const vignettes = createVignettes();
// Portada y viñetas del inicio: solo al empezar el juego (capítulo 1). Con
// ?debug&paso=N no hay portada (se prueba un paso directo).
let opening = CHAPTER === 1 && !(debug && params.has('paso'));
const planilla = createPlanilla({
  collection,
  onOpen: () => menu?.hide(),
  onClose: (resume) => { if (resume) cameraModes.lock(); },
  enabled: () => !game.finished && !opening && !vignettes.open,
  onToast: () => sound.achievement(), // un acorde corto con cada logro
});
vignettes.setOnPanel(() => sound.typing()); // tecleo suave al aparecer cada texto
// Cada capítulo ya tiene lo de los anteriores (aunque se abra directo con ?capitulo=N)
if (CHAPTER >= 2) for (const id of ['primaverina', 'emisor']) planilla.achieve(id, { quiet: true });
if (CHAPTER >= 3) for (let n = 1; n <= 8; n++) planilla.achieve(`lirio-${n}`, { quiet: true });
if (CHAPTER >= 4) for (const id of ['escritos', 'hojas']) planilla.achieve(id, { quiet: true });

// Lo que hace la abeja mientras el juego está en pausa: nada (el sonido apaga las alas)
const STILL = { flying: false, moved: 0, speed: 0, pace: 0, height: 0, grown: 0 };

// Mensajes de la Colmena y baliza
const colmena = createColmena();
const beacon = createBeacon();
scene.add(beacon.mesh);

// Final (final.js): fundido a negro, mapa de Era (las 4 imágenes de los
// capítulos en fila, unidas por una línea de puntos, con los jugados
// iluminados; una abejita vuela hasta el capítulo siguiente) y «Seguir», que
// abre el capítulo siguiente. Después del 4, la pantalla «FIN».
const chapterUrl = (n) => {
  const url = new URL(location.href);
  if (n === 1) url.searchParams.delete('capitulo');
  else url.searchParams.set('capitulo', n);
  url.searchParams.delete('paso');
  return url.href;
};
const chapterEnd = createChapterEnd({
  done: CHAPTER,
  // (el mapa tapa la escena: se deja de dibujar, ver el bucle; menú y Tab no se abren)
  onMap: () => menu?.hide(),
  // (después del capítulo 4, el último, sale «FIN»)
  nextChapter: CHAPTER < 4 ? () => { location.href = chapterUrl(CHAPTER + 1); } : null,
  endTitle: CHAPTER === 4 ? 'FIN' : null,
  restart: () => {
    storage.clear();
    location.href = chapterUrl(1);
  },
});

// Pausa: con la planilla abierta (o un logro en camino), durante un fundido
// corto, con el menú de Esc abierto (los controles), con la pestaña oculta, con
// viñetas y en la portada. Todo queda quieto: la abeja, los bichos, la energía,
// los tiempos de cada capítulo y la cuenta de los mensajes de la Colmena. Con
// el menú o la pestaña oculta, también el sonido (sound.hold y el navegador).
// Al volver, sigue donde estaba.
const paused = () => planilla.busy || game.busy || Boolean(menu?.open) || document.hidden || vignettes.open || opening;
// (los mensajes de la Colmena se cuentan con setTimeout, que sigue con la
// pestaña oculta: se pausan también al ocultarla, sin esperar al cuadro siguiente)
document.addEventListener('visibilitychange', () => colmena.pause(paused()));

game.attach({
  camera, cameraModes, bee, sound, colmena, beacon, planilla, chapterEnd, paused, ambience,
  canvas: renderer.domElement,
  refreshMenu: () => menu?.refresh(),
});

// Menú de Esc (☰ en pantallas táctiles): Continuar, colección, noche,
// sonido y controles
menu = createMenu({
  cameraModes, ambience, sound, debug, hasSong: game.hasSong, chapter: CHAPTER,
  onCollection: () => planilla.show(),
  canOpen: () => !opening && !vignettes.open && chapterEnd.stage === 'playing',
  onToggle: (open) => sound.hold(open),
});

// Portada y pantalla de carga (index.html): se ve desde que abre la página, con
// la imagen de fondo y «Cargando…». Cuando la escena está lista (después del
// primer cuadro, que es el que compila los shaders):
// - capítulo 1: aparece «Empezar» (o Enter). Después, el mapa de Era con el
//   capítulo 1 como «Siguiente» y, con «Seguir», las viñetas del inicio, con el
//   aspecto de las pantallas del capítulo 3 (se pueden saltear con Esc). Al
//   cerrarlas se captura el mouse y empieza el capítulo.
// - capítulos 2 a 4 (y ?debug&paso=N): se desvanece, y un clic empieza.
const cover = document.getElementById('portada');
function hideCover() {
  cover.classList.add('yendose');
  setTimeout(() => {
    cover.hidden = true;
    document.documentElement.classList.remove('portada-abierta');
  }, 600);
}
function startGame() {
  if (!opening || !cover.classList.contains('lista')) return;
  cover.classList.remove('lista');
  hideCover();
  // El mapa (debajo de la portada, que se desvanece) y, con «Seguir», las viñetas
  chapterEnd.showIntro(() => vignettes.show({
    title: INTRO_TITLE,
    panels: INTRO,
    look: 'pantalla',
    onClose: () => {
      opening = false;
      cameraModes.lock(); // (lo llama un clic o una tecla: el navegador lo permite)
    },
  }));
}
function coverReady() {
  if (!opening) {
    hideCover();
    return;
  }
  cover.classList.add('lista');
  document.getElementById('portada-empezar').focus({ preventScroll: true });
}
document.getElementById('portada-empezar').addEventListener('click', startGame);
addEventListener('keydown', (e) => {
  if (!opening || vignettes.open || e.repeat) return;
  if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
    e.preventDefault(); // (si no, el botón con foco también lo tomaría como clic)
    startGame();
  }
});

// ?debug en la URL: muestra FPS, llamadas de dibujo y triángulos, y deja la
// lista de edificios en la consola como `ciudad.buildings`.
// Con ?debug&cam=x,y,z,tx,ty,tz la cámara arranca en la vista aérea, en (x,y,z)
// mirando a (tx,ty,tz). Con ?debug, V pasa del vuelo a la vista aérea y N
// prende y apaga la noche. ?debug&mapa abre el mapa del final directo.
let stats = null;
if (debug) {
  const cam = (params.get('cam') ?? '').split(',').map(Number);
  if (cam.length === 6 && cam.every(Number.isFinite)) {
    cameraModes.lookFrom(new THREE.Vector3(...cam.slice(0, 3)), new THREE.Vector3(...cam.slice(3)));
  }
  // ?debug&mapa: el final del capítulo, directo (para ver el mapa de Era)
  if (params.has('mapa')) setTimeout(() => chapterEnd.start(), 500);
  // También la escena y el renderer, para diagnosticar rendimiento desde la consola
  window.ciudad = {
    seed: SEED, buildings: city.buildings, colliders: city.colliders,
    // (sin el espacio de nombres THREE: exponerlo mete Three.js entero en el build)
    renderer, scene, camera, sun, cameraModes, bee, city, sound, ambience, sign, game, collection, optimize, cheapShadows,
  };
  // (arriba a la izquierda: arriba a la derecha van los mensajes de la Colmena)
  stats = document.createElement('div');
  stats.style.cssText = 'position:fixed;left:12px;top:12px;padding:6px 10px;border-radius:8px;'
    + 'background:rgb(20 28 36 / 0.7);color:#fff;font:12px/1.5 ui-monospace,monospace;pointer-events:none;white-space:pre';
  document.body.appendChild(stats);
}
let statFrames = 0;
let statTime = performance.now();
let cpuLogic = 0; // ms acumulados: autos, mar y cámara (incluye colisiones)
let cpuRender = 0; // ms acumulados: preparar y mandar el cuadro a la GPU

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Render continuo. El navegador lo pausa solo si la pestaña no está visible
// (el sonido y los mensajes de la Colmena se pausan aparte: ver paused).
const MIN_FRAME = 1000 / 60 - 4; // en monitores de 120/144 Hz se saltean cuadros
const SLOW_FRAME = 28; // ms por cuadro a partir de los cuales se baja la resolución
let last = 0;
let frames = 0;
let elapsed = 0;
let wasPaused = false;

renderer.setAnimationLoop((now) => {
  const delta = now - last;
  if (delta < MIN_FRAME) return;
  last = now;

  const dt = Math.min(delta / 1000, 0.05);
  const t0 = performance.now();
  // Pausa: todo queda quieto; se sigue dibujando y suena el ambiente, sin las alas
  const stopped = paused();
  cameraModes.setPaused(stopped);
  if (stopped !== wasPaused) {
    game.onPause?.(stopped);
    colmena.pause(stopped);
  }
  wasPaused = stopped;
  if (!stopped) {
    cars.update(dt);
    beach.update(dt);
    cameraModes.update(dt);
    ambience.update(dt, camera);
    game.update(dt);
  }
  camera.updateMatrixWorld();
  sound.listen(camera);
  const mix = ambience.soundMix();
  if (CHAPTER === 3) mix.crickets *= 0.35; // en el laboratorio, los grillos de afuera se oyen poco
  game.soundMix?.(mix); // (capítulo 4: los grillos se callan cuando aparecen los bichos)
  // Portada (y pantalla de carga), mapa del inicio y viñetas del inicio: el
  // ambiente y las alas, callados
  if (opening || !cover.hidden) {
    mix.sea = 0;
    mix.crickets = 0;
  }
  sound.update(dt, camera.position, stopped ? STILL : cameraModes.flyState, mix);
  updateEnergyBar();
  // El mapa del final tapa toda la escena: no hace falta dibujarla
  if (['intro', 'map', 'continue', 'leaving'].includes(chapterEnd.stage)) return;
  if (optimize && city.group.visible) city.update(camera.position);
  const t1 = performance.now();
  // Q (capítulo 2): se dibuja mirando hacia atrás, sin cambiar hacia dónde vuela
  const back = game.lookingBack;
  if (back) camera.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, Math.PI);
  renderer.render(scene, camera);
  if (back) {
    camera.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, -Math.PI);
    camera.updateMatrixWorld();
  }
  cpuLogic += t1 - t0;
  cpuRender += performance.now() - t1;

  statFrames++;
  if (stats && now - statTime > 1000) {
    const { calls, triangles } = renderer.info.render;
    const fps = (statFrames * 1000) / (now - statTime);
    const ms = (value) => (value / statFrames).toFixed(1);
    stats.textContent = `semilla ${SEED}${optimize ? '' : ' · SIN OPTIMIZAR'} · capítulo ${CHAPTER}\n${fps.toFixed(0)} FPS (${(1000 / fps).toFixed(1)} ms)\n`
      + `CPU ${ms(cpuLogic + cpuRender)} ms (lógica ${ms(cpuLogic)} · render ${ms(cpuRender)})\n`
      + `${calls} llamadas · ${(triangles / 1000).toFixed(1)}k triángulos\nresolución ×${pixelRatio.toFixed(2)}`;
    statFrames = 0;
    statTime = now;
    cpuLogic = 0;
    cpuRender = 0;
  }

  // Si la GPU no llega, bajar la resolución de a poco (los cortes largos no cuentan)
  if (delta > 250) return;
  elapsed += delta;
  if (++frames < 90) return;
  if (elapsed / frames > SLOW_FRAME && pixelRatio > 0.75) {
    pixelRatio = Math.max(0.75, pixelRatio * 0.85);
    renderer.setPixelRatio(pixelRatio);
  }
  frames = 0;
  elapsed = 0;
});

// La escena ya se dibujó una vez (y se compilaron los shaders): la portada deja
// de decir «Cargando…»
requestAnimationFrame(() => requestAnimationFrame(coverReady));
