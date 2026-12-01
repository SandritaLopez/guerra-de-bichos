import * as THREE from 'three';
import { floorAt, isClosed, QUEEN_TOWER } from './city.js';
import { createRandom } from './random.js';
import { createScript } from './guion.js';
import {
  STEPS, REACH, SONG_USES, SONG_FREEZE, POLLEN_START, LEAVES_START, LEAVES_EXTRA, SWARM_APPEAR,
  RHINO_HURT, ENDING, START_BUILDING, GIANT_SCENE, DOME_ENERGY, LILY_HINT, underLamp, startSpot,
} from './capitulo4.js';
import { planSwarm, createSwarmBrain, createSwarmMeshes, createSolidGrid, EYES } from './enjambre.js';
import { createGiantCentipede } from './gigante.js';
import { createQueenTower, createGlows } from './torre.js';
import { planTitans, planPlazaTitans, createTitans, toLine } from './titanes.js';
import { createLeaves } from './hojas.js';
import { createLilyField } from './capitulo2.js';
import { createPollenShots } from './polen.js';
import { createVignettes } from './vinetas.js';
import { MOON_DIR } from './ambience.js';

// Capítulo 4: La ciudad de noche. La misma ciudad del capítulo 1, de noche
// despejada, con luna llena: solo los faroles y la luna. La abeja empieza en la
// terraza del edificio de la punta noreste del parque, mirando hacia el parque
// y la torre, con la luna y el rayo de la Recielo a la vista; arriba de algunos edificios
// parpadean luces rojas de alerta y a lo lejos brilla la Recielo, en la torre de
// la Reina, cerca de la playa. Mientras está quieta, solo se oyen los grillos y
// no hay ningún bicho. Al moverse, suena la alarma y el mar de bichos llena la
// ciudad (enjambre.js y titanes.js). La abeja cruza el parque en diagonal y
// vuela sola hasta la torre, esquivando bichos, con las hojas y achicándose; en
// el camino pasa una vez el ciempiés gigante (gigante.js), como escena. Al pie
// de la torre sube rápido a la terraza (torre.js), donde la Reina la persigue;
// mareada, el polen le pega las alas al piso. Con el canto despierta al bicho
// dormido que tapa la entrada de la cúpula de panal, se achica, entra y, al
// llegar a la flor, la cúpula se rompe. El guion está en capitulo4.js.
//
// Como juego3.js: createChapter4 arma la escena, attach() recibe lo de main.js
// y update(dt) corre en cada cuadro sin pausa.

const CHAPTER_DELAY = 0.8; // s después de capturar el mouse
const FAST_FADE = 350; // ms: fundido corto al atraparla
const SCENE_SECONDS = { gigante: 4.5, reina: 4 };
const DANGER = { near: 4, far: 16 }; // m: el borde se tiñe con un perseguidor cerca
const EYE_GLOW = 1.6; // m: el halo de los ojos de los ciempiés de las paredes (más grande en los gigantes)
const START_LOOK = 0.45; // al arrancar mira entre la luna (0) y la torre (1)
const ALERT_LIGHTS = { count: 14, minTop: 27, apart: 45 }; // luces rojas de alerta sobre los edificios
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Desde el arranque, la abeja mira hacia adelante, entre la luna (al sur, sobre
// el mar) y la torre de la Reina: se ven la luna, la torre y el rayo de la Recielo
export function startView(towerX, towerZ, start) {
  const moon = Math.atan2(MOON_DIR.x, MOON_DIR.z);
  const tower = Math.atan2(towerX - start.x, towerZ - start.z);
  let d = tower - moon;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const a = moon + d * START_LOOK;
  return { x: Math.sin(a), z: Math.cos(a) };
}

/**
 * El plan del mar de bichos del capítulo 4 (bichos y edificios con ciempiés en
 * las fachadas). Se calcula con los edificios ya planificados, antes de que
 * city.js arme las mallas: así esos edificios van sin balcones (main.js).
 */
// El camino que tiene que hacer la abeja: del arranque, cruzando el parque en
// diagonal, a la torre (para repartir ciempiés y escarabajos gigantes a la vista)
const route = (start, towerBuilding) => [[start.x, start.z], [GIANT_SCENE.at.x, GIANT_SCENE.at.z], [towerBuilding.x, towerBuilding.z]];
// La terraza del arranque (el edificio de la punta noreste del parque, ya subido: ver main.js)
const findStart = (buildings) => startSpot(buildings.find((b) => b.id === START_BUILDING.id));

export function planChapter4(buildings) {
  const towerBuilding = buildings.find((b) => b.id === QUEEN_TOWER.ids[0]);
  const start = findStart(buildings);
  const rect = {
    x0: towerBuilding.x - towerBuilding.w / 2, x1: towerBuilding.x + towerBuilding.w / 2,
    z0: towerBuilding.z - towerBuilding.d / 2, z1: towerBuilding.z + towerBuilding.d / 2,
  };
  const bugs = planSwarm({
    buildings, isClosed, start, tower: rect, random: createRandom('enjambre'),
    routeDistance: (x, z) => toLine(x, z, route(start, towerBuilding)), view: startView(towerBuilding.x, towerBuilding.z, start),
  });
  return { bugs, wallIds: new Set(bugs.filter((b) => b.bid).map((b) => b.bid)) };
}

export function createChapter4({ scene, city, sign, params, debug, plan = null }) {
  // --- Escena ------------------------------------------------------------------------
  const towerBuilding = city.buildings.find((b) => b.id === QUEEN_TOWER.ids[0]);
  const startRoof = findStart(city.buildings);
  const tower = createQueenTower(towerBuilding);
  scene.add(tower.group);
  city.colliders.push(...tower.colliders);

  // El ciempiés gigante: pasa una vez, como escena (no se monta). Hasta entonces
  // espera bajo el mar.
  const giant = createGiantCentipede(GIANT_SCENE.endX);
  scene.add(giant.group);
  city.colliders.push(...giant.colliders); // (la abeja choca con él)

  const solid = createSolidGrid(city.buildings.flatMap((b) => b.blocks));
  // (el plan lo hace main.js antes de armar la ciudad: ver planChapter4)
  const { bugs } = plan ?? planChapter4(city.buildings);
  const swarm = createSwarmBrain(bugs, { solid, groundAt: floorAt, keepOut: tower.keepOut });
  const swarmMeshes = createSwarmMeshes(bugs);
  scene.add(swarmMeshes.group);
  // Los ciempiés de las paredes, con los ojos bien encendidos: un halo naranja en la
  // cabeza, que se ve de lejos (los ojos solos miden 10 cm)
  const calmBugs = bugs.filter((b) => b.calm);
  const calmEyes = createGlows(calmBugs.map(() => ({ x: 0, y: -1000, z: 0 })), { color: EYES.centipede, size: EYE_GLOW, strength: 1.1, fogKeep: 0.6 });
  scene.add(calmEyes.mesh);
  const eyeMatrix = new THREE.Matrix4();
  function drawCalmEyes() {
    calmBugs.forEach((b, i) => {
      const s = b.visible ? EYE_GLOW * b.scale * Math.max(1, b.big * 0.6) : 0;
      // Los ojos, en la cabeza (enjambre.js: ex, ey, ez), donde sea que vaya
      eyeMatrix.makeScale(s, s, s).setPosition(b.ex, b.ey, b.ez);
      calmEyes.mesh.setMatrixAt(i, eyeMatrix);
    });
    calmEyes.mesh.instanceMatrix.needsUpdate = true;
  }

  // Escarabajos gigantes en terrazas altas que se ven desde el camino (paisaje: no persiguen)
  const titanPlan = planTitans({
    buildings: city.buildings,
    route: route(startRoof, towerBuilding),
    skip: (b) => b === towerBuilding || b.id === START_BUILDING.id, // (la terraza del arranque, libre)
    random: createRandom('titanes'),
  });
  // (y 3 en el piso de la Plaza Central, caminando alrededor de la fuente)
  const plazaPlan = planPlazaTitans({ random: createRandom('titanes:plaza') });
  const titans = createTitans([...titanPlan, ...plazaPlan], { floorAt });
  scene.add(titans.group);
  city.colliders.push(...titans.colliders);
  const titanRoofs = new Set(titanPlan.map((t) => t.id));

  // Luces rojas de alerta, arriba de algunos edificios altos (titilan; no donde hay un escarabajo gigante)
  const tops = city.buildings.filter((b) => b !== towerBuilding && b.id !== START_BUILDING.id && !titanRoofs.has(b.id) && b.y + b.h >= ALERT_LIGHTS.minTop)
    .sort((a, b) => (b.y + b.h) - (a.y + a.h));
  const alertSpots = [];
  for (const b of tops) {
    if (alertSpots.length >= ALERT_LIGHTS.count) break;
    const roof = b.blocks[b.blocks.length - 1];
    const p = { x: roof.x, y: roof.y + roof.h, z: roof.z };
    if (alertSpots.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < ALERT_LIGHTS.apart)) continue;
    alertSpots.push(p);
  }
  // (y la de la antena de la torre)
  const antennaTop = { x: tower.rect.x0 + 3.2, y: tower.top + 15.6, z: tower.rect.z1 - 3.2 };
  const lampBox = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(0, 0.25, 0), new THREE.MeshBasicMaterial({ color: 0xff2a1a }), alertSpots.length + 1);
  const matrix = new THREE.Matrix4();
  [...alertSpots, { ...antennaTop, y: antennaTop.y - 0.3 }].forEach((p, i) => lampBox.setMatrixAt(i, matrix.makeTranslation(p.x, p.y, p.z)));
  const alertGlows = createGlows([...alertSpots.map((p) => ({ x: p.x, y: p.y + 0.4, z: p.z })), antennaTop], { color: 0xff3020, size: 7, strength: 1.1, blink: 0.7, fogKeep: 0.75 });
  scene.add(lampBox, alertGlows.mesh);

  // El reflector del cartel de ERA, encendido: una luz de verdad que lo ilumina desde abajo
  const lamp = sign.lamp;
  lamp.glass.color.set(0xfff1c8);
  const signLight = new THREE.SpotLight(0xffe6b8, 28, 16, 0.6, 0.5, 1.6);
  signLight.position.set(lamp.position.x, lamp.position.y + 0.1, lamp.position.z);
  signLight.target.position.set(lamp.target.x, lamp.target.y, lamp.target.z);
  // (la abeja arranca lejos, del otro lado del parque: el reflector y la chapa
  // iluminada llevan halos que se ven de lejos)
  const signGlow = createGlows([
    { x: lamp.position.x, y: lamp.position.y + 0.15, z: lamp.position.z - 0.1 },
    { x: lamp.target.x, y: lamp.target.y, z: lamp.target.z + 0.3 },
  ], { color: 0xffe0a0, size: 7, strength: 0.55, fogKeep: 0.95 });
  scene.add(signLight, signLight.target, signGlow.mesh);

  // Dos hojas sueltas en terrazas del camino (entre el parque y la torre)
  const leafRoofs = [{ x: -105, z: -105 }, { x: -118, z: -170 }].map((want) => city.buildings
    .filter((b) => b !== towerBuilding && !titanRoofs.has(b.id) && b.y + b.h >= 6)
    .map((b) => b.blocks[b.blocks.length - 1])
    .sort((a, b) => Math.hypot(a.x - want.x, a.z - want.z) - Math.hypot(b.x - want.x, b.z - want.z))[0]);
  const looseLeaves = leafRoofs.slice(0, LEAVES_EXTRA).map((r) => ({ x: r.x, y: r.y + r.h, z: r.z, taken: false }));
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x2f5d3a, emissive: 0x1f6a2c, emissiveIntensity: 0.8, side: THREE.DoubleSide });
  const leafMeshes = looseLeaves.map((l) => {
    const g = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(1, 8).scale(0.35, 0.8, 1).rotateX(-Math.PI / 2), leafMat);
      leaf.position.set((k - 1) * 0.4, 0.03 + k * 0.01, (k % 2) * 0.3);
      leaf.rotation.y = k * 1.1;
      g.add(leaf);
    }
    g.position.set(l.x, l.y, l.z);
    scene.add(g);
    return g;
  });
  const leafGlows = createGlows(looseLeaves.map((l) => ({ x: l.x, y: l.y + 0.6, z: l.z })), { color: 0x7dff8a, size: 3, strength: 0.5, blink: 0.4 });
  scene.add(leafGlows.mesh);

  const shots = createPollenShots({ colliders: city.colliders, floorAt });
  scene.add(shots.group);
  const pollen = createLilyField(1); // el Lirio Lazo de la terraza
  pollen.give(POLLEN_START);
  const leaves = createLeaves({ count: LEAVES_START, max: LEAVES_START + LEAVES_EXTRA });
  const vignettes = createVignettes();

  // --- Arranque ---------------------------------------------------------------------
  // En la terraza del edificio de la punta noreste del parque, en la esquina que
  // da al parque, mirando hacia el parque y la torre, con la luna de frente. Con
  // ?debug&paso=N se empieza por el paso N (1 a 8), cerca de donde pasa.
  const firstStep = debug ? THREE.MathUtils.clamp((Number(params.get('paso')) || 1) - 1, 0, STEPS.length - 1) : 0;
  const stepIndex = (id) => STEPS.findIndex((s) => s.id === id);
  const look = startView(towerBuilding.x, towerBuilding.z, startRoof);
  const firstStart = {
    position: new THREE.Vector3(startRoof.x, startRoof.y, startRoof.z),
    // (un poco hacia abajo: el parque entero, y arriba la luna y el rayo)
    target: new THREE.Vector3(startRoof.x + look.x * 100, startRoof.y - 4, startRoof.z + look.z * 100),
  };
  const towerView = new THREE.Vector3(tower.flower.x, tower.flower.y, tower.flower.z);
  // Al pie de la torre: delante de su lado norte (hacia el parque)
  const towerFoot = new THREE.Vector3(towerBuilding.x + 6, 6, tower.rect.z1 + 8);
  // En la terraza (si la atrapa la Reina): del lado norte, mirando la cúpula
  const terraceStart = () => ({
    position: new THREE.Vector3(tower.spots.edge.x, tower.top + 2.2, tower.spots.edge.z),
    target: new THREE.Vector3(tower.dome.x, tower.top + 1.5, tower.dome.z),
  });
  let start = firstStart;
  if (firstStep >= stepIndex('subir')) start = { position: towerFoot.clone(), target: towerView };
  if (firstStep >= stepIndex('reina')) start = terraceStart();

  const script = createScript(STEPS, { from: firstStep });
  const chapter = {
    started: false,
    startIn: null,
    step: null,
    scenesDone: {},
    pendingScene: null,
    from: start.position.clone(), // para saber si ya se movió
    moved: false,
    swarmOn: false,
    crickets: 1, // los grillos (1: solo se oyen ellos; 0: callados)
    giantScene: false, // el ciempiés gigante ya pasó (su escena es una sola vez)
    wasOnTerrace: false,
    songUses: SONG_USES,
    busy: false,
    lookBack: false,
    time: 0,
    finale: false, // la cúpula se rompió: escena final
    flight: null, // la cámara sale de la cúpula y sube sobre la terraza (el final)
    lilyHinted: false, // la Colmena ya dijo qué es el Lirio Lazo
    finished: false, // el capítulo terminó (las viñetas o el mapa)
    callWait: 0, // pausa entre zumbidos de avispas que llaman
  };
  const reached = (id) => stepIndex(chapter.step) >= stepIndex(id);

  let rt = null; // lo de main.js (attach)

  // --- La abeja --------------------------------------------------------------------------
  const beeState = { x: 0, y: 0, z: 0, r: 0, small: false, invisible: false, riding: false, lit: false };
  function beeInfo() {
    const p = rt.camera.position;
    return Object.assign(beeState, {
      x: p.x, y: p.y, z: p.z, r: rt.bee.collisionRadius(), small: rt.bee.size === 'small',
      invisible: leaves.invisible,
      // En la terraza de la Reina y en la del arranque los demás bichos no la perciben
      riding: tower.onTerrace(p) || startRoof.on(p),
      lit: underLamp(city.allLamps, p),
    });
  }

  // --- Interfaz: polen, canto, hojas, invisible y peligro (como en el capítulo 3) ---------
  const hud = $('polen');
  const pips = $('polen-cargas');
  const songLabel = $('polen-canto');
  const leavesHud = $('hojas');
  const leavesCount = $('hojas-cuenta');
  const leavesTime = $('hojas-tiempo');
  const veil = $('invisible');
  const danger = $('peligro');
  const backLabel = $('atras');
  let shownHud = '';
  function updateHud() {
    const show = rt.cameraModes.mode === 'fly' && !chapter.finale;
    hud.hidden = !show;
    leavesHud.hidden = !show;
    const key = `${pollen.charges}|${chapter.songUses}|${leaves.left}|${leaves.invisible ? Math.ceil(leaves.time * 10) : 0}`;
    if (key !== shownHud) {
      shownHud = key;
      pips.innerHTML = Array.from({ length: pollen.max }, (_, k) => `<i class="${k < pollen.charges ? 'llena' : ''}"></i>`).join('');
      pips.setAttribute('aria-label', `Cargas de polen: ${pollen.charges} de ${pollen.max}`);
      songLabel.textContent = `canto ×${chapter.songUses}`;
      leavesCount.innerHTML = Array.from({ length: leaves.max }, (_, k) => `<i class="${k < leaves.left ? 'llena' : ''}"></i>`).join('');
      leavesCount.setAttribute('aria-label', `Hojas: ${leaves.left} de ${leaves.max}`);
      leavesTime.textContent = leaves.invisible ? `invisible ${leaves.time.toFixed(1)} s` : '';
    }
    const last = leaves.invisible && leaves.time < 1.2;
    veil.style.opacity = !show || !leaves.invisible ? 0 : last ? (0.35 + 0.35 * Math.sin(chapter.time * 25)).toFixed(3) : 0.75;
  }
  function shake(el) {
    el.classList.remove('sin-cargas');
    void el.offsetWidth;
    el.classList.add('sin-cargas');
  }

  // --- Fundido corto -------------------------------------------------------------------
  const fade = $('fundido');
  async function fadeAndMove(apply, message) {
    if (chapter.busy) return;
    chapter.busy = true;
    fade.classList.add('rapido', 'negro');
    await wait(FAST_FADE);
    apply();
    await wait(150);
    fade.classList.remove('negro');
    await wait(FAST_FADE);
    fade.classList.remove('rapido');
    chapter.busy = false;
    if (message) {
      rt.colmena.notify(message);
      rt.sound.click();
    }
  }

  // Atrapada: vuelve al arranque, o al pie de la torre si ya llegó; en la
  // terraza, al borde, con la Reina del otro lado
  function caught() {
    fadeAndMove(() => {
      swarm.calm();
      swarm.reset();
      leaves.cancel();
      if (leaves.left < LEAVES_START) leaves.give(LEAVES_START - leaves.left);
      if (reached('reina')) {
        const s = terraceStart();
        rt.cameraModes.teleport(s.position, s.target);
        if (tower.queen.active) tower.queen.respawn(tower.spots.far);
      } else if (reached('subir')) {
        rt.cameraModes.teleport(towerFoot, towerView);
      } else {
        rt.cameraModes.teleport(firstStart.position, firstStart.target);
      }
    }, reached('reina') ? 'La Reina te atrapó. Hazla chocar contra la antena o el tanque.' : 'Te atraparon. Vuelve a intentarlo: chiquita les cuesta más verte, y una hoja te esconde.');
  }

  // --- Escenas -------------------------------------------------------------------------
  const sceneTarget = new THREE.Vector3();
  const SCENES = {
    // Temblor del piso: el ciempiés gigante dobla la esquina y los bichos se apartan
    gigante: {
      start: () => {
        giant.set(GIANT_SCENE.headAt); // (sale de abajo del mar justo para la escena)
        rt.sound.rumble();
        rt.sound.boom();
        const h = giant.head;
        return sceneTarget.set(h.x, h.top, h.z);
      },
      follow: () => {
        const h = giant.head;
        sceneTarget.set(h.x, h.top, h.z);
      },
    },
    // Zumbido grave: la Reina Avispa, junto a la cúpula que brilla
    reina: {
      start: () => {
        const p = rt.camera.position;
        const q = tower.spots.queen;
        tower.queen.appear(q, { x: p.x - q.x, y: 0, z: p.z - q.z });
        rt.sound.boom();
        return sceneTarget.set(q.x, q.y, q.z);
      },
      follow: () => sceneTarget.set(tower.queen.pos.x, tower.queen.pos.y, tower.queen.pos.z),
    },
  };
  let following = null;
  let sceneRunning = false;
  function playScene(name, onEnd) {
    const s = SCENES[name];
    following = s.follow ?? null;
    sceneRunning = true;
    rt.cameraModes.playScene(s.start(), SCENE_SECONDS[name], () => {
      following = null;
      sceneRunning = false;
      chapter.scenesDone[name] = true;
      onEnd?.();
    });
  }

  // --- Pasos ---------------------------------------------------------------------------
  function stepBeacon() {
    const step = STEPS.find((s) => s.id === chapter.step);
    if (step?.target === 'terraza') return { x: towerFoot.x, y: floorAt(towerFoot.x, towerFoot.z), z: towerFoot.z };
    if (step?.target === 'dormilon') return { x: tower.sleeper.position.x, y: tower.top, z: tower.sleeper.position.z };
    if (step?.target === 'cupula') return { x: tower.dome.entrance.x, y: tower.top, z: tower.dome.entrance.z }; // (la entrada)
    return null; // (la torre: la marca la luz de la Recielo)
  }
  const refreshBeacon = () => rt.beacon.set(stepBeacon());

  // Al pie de la torre, las avispas que le dan vueltas se lanzan hacia la abeja
  function towerAttack() {
    if (swarm.attack(beeInfo()) > 0) rt.sound.waspCall();
  }
  function unlock(what) {
    if (what === 'swarm') {
      // Los grillos se callan, suena la alarma y los bichos llenan la ciudad
      // (antes no hay ninguno: tampoco los gigantes de las terrazas y la plaza)
      chapter.swarmOn = true;
      swarm.appear(SWARM_APPEAR);
      titans.show();
      rt.sound.alarm(true);
      rt.sound.rumble();
    }
    // El dormilón: el canto siempre tiene que alcanzar (si no le queda, se recarga uno)
    if (what === 'song' && chapter.songUses <= 0) chapter.songUses = 1;
    // Despierto el dormilón: si no le alcanza la energía para achicarse en la
    // entrada de la cúpula, se recarga (adentro de la cúpula no se gasta)
    if (what === 'energy' && rt.bee.refill(DOME_ENERGY.reserve)) rt.sound.chime();
    if (what === 'tower') towerAttack();
    if (what === 'queen') tower.queen.startChase();
  }
  function startStep(step) {
    chapter.step = step.id;
    if (step.unlock) unlock(step.unlock);
    if (step.scene) chapter.pendingScene = step.scene;
    refreshBeacon();
    rt.planilla.after(() => {
      if (step.message) {
        rt.colmena.notify(step.message);
        rt.sound.click();
      }
      rt.colmena.setOrder(step.summary);
    });
  }
  function startPendingScene() {
    const name = chapter.pendingScene;
    if (!name || chapter.busy || sceneRunning) return;
    chapter.pendingScene = null;
    playScene(name);
  }

  // El final: la cúpula se rompe en pedazos y la Recielo brilla. La cámara sale
  // de la cúpula y sube sobre la terraza, mirando la ciudad: la onda de luz se
  // extiende y los bichos se retiran. Después amanece, la abeja se achica sola
  // hasta el tamaño de una abeja real (si no lo estaba), y las viñetas y el mapa.
  const FLIGHT = { seconds: 5.5, up: 8, rise: 16, back: 6 }; // (s; m sobre la terraza: la salida y el punto final)
  const cityView = new THREE.Vector3(0, 12, -60); // la ciudad, que vuelve a la calma
  function finale() {
    chapter.finale = true;
    rt.colmena.setOrder(null);
    rt.beacon.set(null);
    leaves.cancel();
    danger.style.opacity = 0;
    backLabel.hidden = true;
    rt.sound.setDrone(null);
    updateHud();
    rt.planilla.achieve('recielo');
    rt.planilla.after(() => {
      tower.breakDome();
      rt.sound.shatter();
      rt.sound.bloom();
      rt.sound.alarm(false);
      rt.sound.swarm(0);
      swarm.leave(tower.flower);
      titans.leave();
      tower.queenLeaves();
      tower.sleeperLeaves(); // (el dormilón también: baja por la fachada y se aleja)
      // La cámara sale de la cúpula (para arriba) y sube sobre la terraza, del
      // lado de la ciudad, mientras gira hacia ella (ver update)
      const from = rt.camera.position.clone();
      const out = new THREE.Vector3(tower.dome.x, tower.top + FLIGHT.up, tower.dome.z);
      const toCity = new THREE.Vector3(cityView.x - tower.center.x, 0, cityView.z - tower.center.z).normalize();
      const to = new THREE.Vector3(tower.center.x - toCity.x * FLIGHT.back, tower.top + FLIGHT.rise, tower.center.z - toCity.z * FLIGHT.back);
      chapter.flight = { t: 0, from, out, to };
      rt.cameraModes.playScene(cityView, FLIGHT.seconds + 2.5, () => {
        chapter.flight = null;
        if (rt.ambience.night) rt.ambience.toggleNight(); // amanece
        const result = rt.bee.shrinkNow();
        if (result) rt.sound.buzz(result);
        rt.cameraModes.playScene(cityView, 8, () => {
          chapter.finished = true;
          // (con el aspecto de las pantallas del capítulo 3, como el inicio)
          vignettes.show({ title: 'UN NUEVO CIELO', panels: ENDING, look: 'pantalla', onClose: () => rt.chapterEnd.start() });
        });
      });
    });
  }
  // El vuelo de la cámara en el final: una curva suave de donde estaba a la
  // salida de la cúpula y de ahí al punto sobre la terraza
  const flightPoint = new THREE.Vector3();
  function flyCamera(dt) {
    const f = chapter.flight;
    if (!f) return;
    f.t = Math.min(FLIGHT.seconds, f.t + dt);
    const k = THREE.MathUtils.smoothstep(f.t / FLIGHT.seconds, 0, 1);
    const a = 1 - k;
    flightPoint.set(0, 0, 0)
      .addScaledVector(f.from, a * a).addScaledVector(f.out, 2 * a * k).addScaledVector(f.to, k * k);
    rt.camera.position.copy(flightPoint);
  }

  // --- Polen, hojas y canto -------------------------------------------------------------
  const targets = [];
  const nearTarget = (b) => ({
    touches: (q, r) => Math.hypot(q.x - b.x, q.y - (b.y + 0.6 * b.big), q.z - b.z) < 1.1 * b.big + r, // (los ciempiés gigantes, más grandes)
    hit: () => { swarm.slow(b); rt.sound.plop(); },
  });
  const queenTarget = {
    touches: (q, r) => tower.queen.active && Math.hypot(q.x - tower.queen.pos.x, q.y - tower.queen.pos.y, q.z - tower.queen.pos.z) < 2.4 + r,
    hit: () => {
      const result = tower.queen.hitByPollen();
      rt.sound.plop();
      if (result === 'stuck') rt.sound.boom();
    },
  };
  const aim = new THREE.Vector3();
  function throwPollen() {
    if (!pollen.throw()) {
      rt.sound.empty();
      shake(hud);
      return;
    }
    const r = rt.bee.params().radius;
    rt.camera.getWorldDirection(aim);
    const origin = rt.camera.position.clone().addScaledVector(aim, r + 0.12).add(new THREE.Vector3(0, -r * 0.2, 0));
    shots.launch(origin, aim, 0.04 + r * 0.1);
    rt.sound.pollenThrow();
  }
  function useLeaf() {
    const result = leaves.use();
    if (result === 'used') rt.sound.chime();
    else {
      rt.sound.empty();
      shake(leavesHud);
    }
  }

  // --- Cada cuadro ---------------------------------------------------------------------
  const playing = () => rt && rt.cameraModes.mode === 'fly' && !rt.cameraModes.inScene && !rt.paused() && !chapter.finale;
  const giantPoints = [];

  function update(dt) {
    const { camera, cameraModes, bee, beacon } = rt;
    tower.update(dt);
    titans.update(dt);
    alertGlows.update(dt);
    signGlow.update(dt);
    leafGlows.update(dt);
    if (!chapter.started) {
      swarmMeshes.draw(0);
      if (chapter.startIn === null && cameraModes.locked) chapter.startIn = CHAPTER_DELAY;
      if (chapter.startIn === null) return;
      chapter.startIn -= dt;
      if (chapter.startIn > 0) return;
      chapter.started = true;
      // (con ?debug&paso=N, si los bichos ya aparecieron, la alarma suena desde el principio)
      if (chapter.swarmOn) rt.sound.alarm(true);
    }
    chapter.time += dt;
    beacon.update(dt);

    // El ciempiés gigante (después de su escena sigue su camino)
    const p = camera.position;
    giant.update(dt);
    giantPoints.length = 0;
    if (giant.shown) for (let i = 0; i < giant.segments.length; i += 2) giantPoints.push(giant.segments[i]); // (antes de su escena no está)

    // El mar de bichos
    const b = beeInfo();
    let wasCaught = false;
    chapter.callWait -= dt;
    for (const e of swarm.update(dt, b, giantPoints)) {
      if (chapter.finale || chapter.busy) break;
      if (e.type === 'caught') wasCaught = true;
      if (e.type === 'ram') {
        cameraModes.push(new THREE.Vector3(e.dx * 9, 2, e.dz * 9));
        bee.hurt(RHINO_HURT);
        rt.sound.bump(1);
      }
      if (e.type === 'call' && chapter.callWait <= 0) {
        rt.sound.waspCall();
        chapter.callWait = 1.2;
      }
    }
    swarmMeshes.draw(dt);
    drawCalmEyes();
    calmEyes.update(dt);
    if (following) following();
    pollen.update(dt);
    tower.setLilyReady(pollen.ready(0));

    flyCamera(dt);
    // Lo que sigue es del juego: en el final, solo se mira
    if (chapter.finale) {
      updateHud();
      return;
    }
    if (chapter.swarmOn) chapter.crickets = Math.max(0, chapter.crickets - dt / 1.5);
    targets.length = 0;
    for (const bug of swarm.near) targets.push(nearTarget(bug));
    targets.push(queenTarget);
    shots.update(dt, targets);
    if (leaves.update(dt) === 'ended') rt.sound.empty();
    // Invisible: si choca contra un bicho, se termina antes
    if (leaves.invisible && swarm.near.some((bug) => bug.visible && Math.hypot(bug.x - p.x, bug.y + 0.6 - p.y, bug.z - p.z) < bug.reach + b.r)) {
      leaves.cancel();
      rt.sound.bump(0.6);
    }
    // Murmullo del mar de bichos: según cuántos hay cerca
    if (chapter.swarmOn) {
      let around = 0;
      for (const bug of bugs) if (bug.visible && Math.abs(bug.x - p.x) < 40 && Math.abs(bug.z - p.z) < 40) around++;
      rt.sound.swarm(Math.min(1, around / 30));
    }

    // El ciempiés gigante pasa una vez, como escena: cuando la abeja llega a la
    // punta suroeste del parque, en el camino a la torre
    if (!chapter.giantScene && reached('avisa') && !reached('reina') && !sceneRunning && !chapter.busy
      && Math.hypot(p.x - GIANT_SCENE.at.x, p.z - GIANT_SCENE.at.z) < GIANT_SCENE.trigger) {
      chapter.giantScene = true;
      playScene('gigante');
    }

    // La terraza: los demás bichos la pierden; la Reina, el Lirio Lazo y la cúpula
    const onTerrace = tower.onTerrace(p);
    if (onTerrace && !chapter.wasOnTerrace) swarm.calm();
    chapter.wasOnTerrace = onTerrace;
    const queen = tower.queen;
    if (queen.active && !chapter.busy) {
      rt.camera.getWorldDirection(aim);
      const flat = Math.hypot(aim.x, aim.z) || 1;
      // (con una hoja, invisible: la Reina la busca sin atacarla)
      for (const e of queen.update(dt, { x: p.x, y: p.y, z: p.z, fx: aim.x / flat, fz: aim.z / flat, r: b.r, invisible: leaves.invisible })) {
        if (e === 'crash') rt.sound.bump(1);
        if (e === 'found') rt.sound.waspCall(); // (la vuelve a ver)
        if (e === 'caught' && !sceneRunning) wasCaught = true;
      }
      rt.sound.setDrone(queen.pos);
    }
    if (wasCaught && !chapter.busy) caught();
    const low = (y, floor) => y < floor + 1 + REACH.above;
    if (onTerrace && Math.hypot(p.x - tower.lily.x, p.z - tower.lily.z) < REACH.lily && low(p.y, tower.top) && pollen.take(0)) rt.sound.chime();
    // La primera vez que se acerca al Lirio Lazo, la Colmena dice qué es
    if (!chapter.lilyHinted && onTerrace && !sceneRunning && !chapter.busy
      && Math.hypot(p.x - tower.lily.x, p.z - tower.lily.z) < LILY_HINT.reach && p.y < tower.top + LILY_HINT.reach) {
      chapter.lilyHinted = true;
      rt.colmena.notify(LILY_HINT.message);
      rt.sound.click();
    }
    looseLeaves.forEach((l, k) => {
      if (l.taken || Math.hypot(p.x - l.x, p.z - l.z) > REACH.leaf || !low(p.y, l.y)) return;
      l.taken = true;
      leafMeshes[k].visible = false;
      leafGlows.mesh.setMatrixAt(k, new THREE.Matrix4().makeScale(0, 0, 0));
      leafGlows.mesh.instanceMatrix.needsUpdate = true;
      leaves.give(1);
      rt.sound.chime();
    });
    // Chiquita, adentro de la cúpula, junto a la flor: la cúpula se rompe
    const flowerReached = reached('cupula') && tower.dome.atFlower(p, b.r);

    // El borde de la pantalla se tiñe con un perseguidor cerca
    let nearest = Infinity;
    for (const bug of swarm.near) {
      if (bug.state === 'chase' || bug.state === 'charge') nearest = Math.min(nearest, Math.hypot(bug.x - p.x, bug.y - p.y, bug.z - p.z));
    }
    if (queen.active && queen.mode === 'chase') nearest = Math.min(nearest, Math.hypot(queen.pos.x - p.x, queen.pos.y - p.y, queen.pos.z - p.z));
    const level = THREE.MathUtils.clamp((DANGER.far - nearest) / (DANGER.far - DANGER.near), 0, 1);
    danger.style.opacity = (level * (0.8 + 0.2 * Math.sin(chapter.time * 9))).toFixed(3);

    // Guion
    if (!chapter.moved && chapter.started && !sceneRunning && p.distanceTo(chapter.from) > REACH.moved) chapter.moved = true;
    const state = {
      moved: chapter.moved,
      swarmReady: swarm.ready,
      scenesDone: chapter.scenesDone,
      nearTower: Math.hypot(towerBuilding.x - p.x, towerBuilding.z - p.z) < REACH.tower,
      onTerrace,
      queenStuck: queen.mode === 'stuck',
      sleeperAwake: tower.sleeper.awake,
      flowerReached,
    };
    for (const e of script.update(state, dt)) {
      if (e.type === 'step') startStep(e.step);
      else finale();
    }
    startPendingScene();
    updateHud();
    backLabel.hidden = !(chapter.lookBack && playing());
  }

  // --- Teclas y mouse ------------------------------------------------------------------
  // E: canto de aves (2 usos). F: una hoja.
  addEventListener('keydown', (e) => {
    if (!rt || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyQ') chapter.lookBack = true;
    if (!playing()) return;
    if (e.code === 'KeyF') useLeaf();
    if (e.code !== 'KeyE') return;
    if (chapter.songUses <= 0) {
      rt.sound.empty();
      shake(hud);
      return;
    }
    chapter.songUses--;
    rt.sound.song();
    const p = rt.camera.position;
    swarm.freeze(p, REACH.song, SONG_FREEZE); // (a la Reina, como a todas las avispas, nada)
    // El bicho dormido frente a la cúpula se despierta, se asusta y se corre
    const s = tower.sleeper.position;
    if (Math.hypot(p.x - s.x, p.z - s.z) < REACH.song && Math.abs(p.y - tower.top) < REACH.song && tower.sleeper.wakeUp()) rt.sound.squeak(); // (chilla asustado)
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'KeyQ') chapter.lookBack = false;
  });
  addEventListener('blur', () => { chapter.lookBack = false; });

  return {
    floorAt,
    bee: { size: 'giant', canShrink: true },
    start,
    // (en el final no gasta: ya respira el aire de afuera; adentro de la cúpula
    // tampoco, como en los caños: así nunca queda trabada chiquita ahí)
    sheltered: (p) => chapter.finale || tower.dome.inside(p),
    attach(runtime) {
      rt = runtime;
      rt.canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !rt.cameraModes.locked || !playing()) return;
        throwPollen();
      });
      // Lo que ya pasó en los pasos salteados con ?debug&paso=N
      for (const step of STEPS.slice(0, firstStep)) {
        chapter.step = step.id;
        if (step.scene) chapter.scenesDone[step.scene] = true;
        if (step.id === 'calma') chapter.moved = true;
      }
      if (firstStep >= stepIndex('aparecen')) {
        chapter.swarmOn = true;
        swarm.appear(0.1);
        titans.show();
      }
      if (firstStep >= stepIndex('subir')) chapter.giantScene = true;
      if (firstStep >= stepIndex('batalla')) tower.queen.appear(tower.spots.far);
      if (firstStep > stepIndex('batalla')) tower.queen.startChase();
      if (firstStep > stepIndex('dormilon')) tower.sleeper.wakeUp();
    },
    update,
    onPause(paused) {
      if (paused) backLabel.hidden = true;
    },
    onEscape() {
      if (!vignettes.open) return false;
      vignettes.skip();
      return true;
    },
    /** La mezcla del ambiente: mientras la abeja está quieta, solo los grillos. */
    soundMix(mix) {
      mix.crickets *= chapter.crickets;
      return mix;
    },
    hasSong: () => true,
    get finished() { return chapter.finished; },
    get busy() { return chapter.busy || vignettes.open; },
    get lookingBack() { return chapter.lookBack && playing(); },
    debugInfo: { script, chapter, swarm, giant, tower, leaves, pollen },
  };
}
