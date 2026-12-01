import * as THREE from 'three';
import { floorAt } from './city.js';
import { pickEmitterCar } from './cars.js';
import { SIZES } from './bee.js';
import { createScript } from './guion.js';
import { STEPS, PLACES, REACH } from './capitulo1.js';
import { createSeaBack, createWasp, createSleepingBug } from './bichos.js';
import { underBench } from './benches.js';
import { createChapterObjects } from './objects.js';
import { m, SAND_HEIGHT } from './scale.js';

// Capítulo 1: La ciudad perdida (el guion está en capitulo1.js; lo recorre
// guion.js). Lo que es de todos los capítulos (la ciudad, la abeja, la cámara,
// el sonido, la Colmena, la baliza, la planilla y el final) lo arma main.js.
//
// createChapter1 arma la escena del capítulo (antes del ambiente, que tiñe los
// materiales) y devuelve dónde arranca la abeja; attach() recibe lo de main.js
// y update(dt) corre en cada cuadro sin pausa.

const CHAPTER_DELAY = 0.8; // s: así el sonido ya arrancó y el chasquido se oye

export function createChapter1({ scene, city, cars, params, debug }) {
  // El emisor de canto de aves va sobre el techo de un auto del embotellamiento
  // (cars.js elige cuál)
  if (cars.parked) Object.assign(PLACES.emisor, pickEmitterCar(cars.parked) ?? {});

  // Objetos del capítulo 1 (objects.js): Primaverina, emisor y alcantarilla
  const objects = createChapterObjects({ places: PLACES, floorAt });
  scene.add(objects.group);
  city.colliders.push(...objects.colliders);
  // Bichos del capítulo 1 (bichos.js): el lomo del mar, la avispa y el bicho
  // dormido, echado a lo largo del muro frente a la alcantarilla (con colisión
  // hasta que se va)
  const seaBack = createSeaBack(PLACES.lomo);
  const wasp = createWasp();
  const bug = createSleepingBug(PLACES.bicho, SAND_HEIGHT, Math.PI / 2);
  scene.add(seaBack.mesh, wasp.group, bug.group);
  city.colliders.push(bug.collider);

  // Con ?debug&paso=N se empieza por el paso N (1 a 9): se aplica lo que
  // desbloquean los anteriores y la abeja arranca cerca de donde pasa ese paso.
  const firstStep = debug ? THREE.MathUtils.clamp((Number(params.get('paso')) || 1) - 1, 0, STEPS.length - 1) : 0;
  // Dónde arranca, según el paso: { x, z, y (altura sobre el piso), look }
  const STEP_STARTS = {
    primaverina: { ...PLACES.bench, dx: 5, dz: 5 },
    bancos: { ...PLACES.bench, dx: 3, dz: 3 },
    avispa: { ...PLACES.bench, dx: 3, dz: 3 },
    emisor: { ...PLACES.emisor, dx: 0, dz: -10, above: m(6) }, // por encima de la fila de autos
    costa: { ...PLACES.alcantarilla, dx: 0, dz: 25 },
    canto: { ...PLACES.alcantarilla, dx: 0, dz: 10 },
    alcantarilla: { ...PLACES.alcantarilla, dx: 0, dz: -6 },
  };
  const start = (() => {
    const near = STEP_STARTS[STEPS[firstStep].id];
    if (!near) {
      const s = PLACES.start;
      return { position: new THREE.Vector3(s.x, s.y, s.z), target: new THREE.Vector3(s.look.x, s.look.y, s.look.z) };
    }
    const x = near.x + near.dx;
    const z = near.z + near.dz;
    return {
      position: new THREE.Vector3(x, near.above ?? floorAt(x, z) + SIZES.giant.eyeMin + m(1), z),
      target: new THREE.Vector3(near.x, (near.y ?? floorAt(near.x, near.z)) + m(0.5), near.z),
    };
  })();

  const script = createScript(STEPS, { from: firstStep });
  const chapter = {
    started: false, // el guion arranca un momento después de capturar el mouse por primera vez
    startIn: null, // segundos que faltan para arrancar
    scenesDone: {}, // escenas que ya terminaron ({ lomo: true, ... })
    pendingScene: null, // escena que tiene que empezar apenas se pueda
    song: false, // ya tiene el emisor de canto de aves (E)
    songUsed: false, // se apretó E desde el último cuadro
    finished: false,
  };
  // Objetivos que marca la baliza
  const TARGETS = { primaverina: PLACES.primaverina, emisor: PLACES.emisor, alcantarilla: PLACES.alcantarilla };
  // Dónde aparece la avispa: a WASP_AWAY de la flor, hacia atrás de donde mira la
  // abeja y girado WASP_SIDE (rad) hacia un costado, y WASP_HIGH sobre la flor
  const WASP_AWAY = m(6);
  const WASP_SIDE = 0.6;
  const WASP_HIGH = m(6);
  // Por dónde se va la avispa, desde donde agarra la flor (m): hacia el noreste,
  // por encima de los árboles del parque, hasta perderse
  const WASP_ROUTE = [[m(8), m(6), m(12)], [m(30), m(18), m(45)], [m(70), m(35), m(110)]];

  let rt = null; // lo de main.js (attach)

  // Escenas: start() las pone en marcha y devuelve hacia dónde gira la cámara (un
  // punto, que puede moverse); seconds: cuánto duran
  const SCENES = {
    // El lomo del bicho gigante asoma en el mar, frente a la abeja, y se hunde. La
    // cámara mira su centro: así lo encuadra entero (180 m a unos 165 m). Suena
    // un oleaje grave que crece mientras asoma y se apaga mientras se hunde.
    lomo: {
      seconds: 11,
      start: () => {
        rt.sound.seaSwell();
        return seaBack.play(THREE.MathUtils.clamp(rt.camera.position.x, -m(150), m(150)));
      },
    },
    // Un golpe fuerte a las espaldas: la avispa aparece en el aire, a un costado y
    // detrás de la abeja (la cámara gira para verla), a unos 8 m: se ve entera sin
    // tapar la pantalla. Arranca la Primaverina, que sube hasta sus patas, y se va
    // volando por un camino fijo. La cámara la sigue.
    avispa: {
      seconds: 4.6,
      start: () => {
        rt.sound.boom();
        const flower = objects.flower.getWorldPosition(new THREE.Vector3());
        const look = new THREE.Vector3();
        rt.camera.getWorldDirection(look);
        const side = new THREE.Vector3(-look.x, 0, -look.z).normalize().applyAxisAngle(THREE.Object3D.DEFAULT_UP, WASP_SIDE);
        const above = flower.clone().addScaledVector(side, WASP_AWAY).setY(flower.y + WASP_HIGH);
        const route = WASP_ROUTE.map(([x, y, z]) => above.clone().add(new THREE.Vector3(x, y, z)));
        wasp.play(above, route, objects.flower);
        return wasp.group.position;
      },
    },
  };

  // Shift se desbloquea al tomar el polen (el polen deja de flotar) y E al tomar el
  // emisor (desaparece del techo del auto). Cada uno es un logro de la colección.
  // quiet: sin logro (pasos salteados con ?debug&paso=N)
  function unlock(what, { quiet = false } = {}) {
    if (what === 'shrink') {
      rt.bee.canShrink = true;
      objects.takePollen();
      rt.planilla.achieve('primaverina', { quiet });
    }
    if (what === 'song') {
      chapter.song = true;
      objects.hideEmitter();
      rt.planilla.achieve('emisor', { quiet });
    }
    rt.refreshMenu();
  }

  // Primero lo que desbloquea el paso (con su logro y la planilla, que pausan el
  // juego) y después el mensaje de la Colmena. Una escena espera a que se cierre
  // la planilla: mientras tanto update no corre.
  function startStep(step) {
    if (step.unlock) unlock(step.unlock);
    const target = step.target && TARGETS[step.target];
    // (sobre el piso, o sobre el techo del auto en el caso del emisor)
    rt.beacon.set(target ? { x: target.x, y: target.y ?? floorAt(target.x, target.z), z: target.z } : null);
    if (step.scene) chapter.pendingScene = step.scene; // empieza en update
    rt.planilla.after(() => {
      if (step.message) {
        rt.colmena.notify(step.message);
        rt.sound.click();
      }
      rt.colmena.setOrder(step.summary);
    });
  }
  // Una escena empieza cuando la abeja no está debajo de un banco (el asiento le
  // taparía la vista: la avispa llega justo después de pasar por debajo)
  function startPendingScene(p) {
    const name = chapter.pendingScene;
    if (!name || underBench(city.benches, p)) return;
    chapter.pendingScene = null;
    const s = SCENES[name];
    rt.cameraModes.playScene(s.start(), s.seconds, () => { chapter.scenesDone[name] = true; });
  }
  function endChapter() {
    chapter.finished = true;
    rt.colmena.setOrder(null);
    rt.beacon.set(null);
    rt.chapterEnd.start();
  }

  // ¿Entró chiquita a la alcantarilla? (pasó la boca del caño)
  const inPipe = (p) => rt.bee.size === 'small' && objects.inPipe(p);

  function update(dt) {
    seaBack.update(dt);
    wasp.update(dt);
    bug.update(dt);
    // El vuelo de la avispa suena desde donde está, hasta que se pierde
    rt.sound.setWaspFlight(wasp.flying ? wasp.group.position : null);
    const { camera, cameraModes, bee, beacon } = rt;
    if (!chapter.started) {
      if (chapter.startIn === null && cameraModes.locked) chapter.startIn = CHAPTER_DELAY;
      if (chapter.startIn === null) return;
      chapter.startIn -= dt;
      if (chapter.startIn > 0) return;
      chapter.started = true;
    }
    beacon.update(dt);
    objects.update(dt);
    if (chapter.finished) return;
    const p = camera.position;
    const state = {
      position: p,
      size: bee.size,
      scenesDone: chapter.scenesDone,
      underBench: bee.size === 'small' && underBench(city.benches, p),
      songUsed: chapter.songUsed,
      inPipe: inPipe(p),
    };
    chapter.songUsed = false;
    for (const e of script.update(state, dt)) {
      if (e.type === 'step') startStep(e.step);
      else endChapter();
    }
    startPendingScene(p);
  }

  // E: canto de aves, desde que se tomó el emisor. Cerca del bicho dormido, lo
  // despierta y se va. (Los silbidos generados de sound.song)
  addEventListener('keydown', (e) => {
    if (!rt || e.code !== 'KeyE' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!chapter.song || rt.cameraModes.mode !== 'fly' || rt.cameraModes.inScene || rt.paused()) return;
    chapter.songUsed = true;
    rt.sound.song();
    const p = rt.camera.position;
    // (al despertarse, chilla asustado)
    if (Math.hypot(p.x - PLACES.bicho.x, p.z - PLACES.bicho.z) < REACH.song && bug.wakeUp()) rt.sound.squeak();
  });

  return {
    floorAt,
    bee: { size: 'giant', canShrink: false }, // gigante, sin el poder: se lo da la Primaverina
    start,
    sheltered: (p) => objects.inPipe(p), // dentro del caño la energía no se gasta
    // rt: { camera, cameraModes, bee, sound, colmena, beacon, planilla, chapterEnd, refreshMenu, paused }
    attach(runtime) {
      rt = runtime;
      // Lo que desbloquean (y lo que ya pasó en) los pasos salteados con ?debug&paso=N
      for (const step of STEPS.slice(0, firstStep)) {
        if (step.unlock) unlock(step.unlock, { quiet: true });
        if (step.scene) chapter.scenesDone[step.scene] = true;
        if (step.scene === 'avispa') objects.flower.visible = false; // ya se la llevó
        if (step.id === 'canto') bug.group.visible = false; // ya se fue
        if (step.id === 'canto') bug.wakeUp();
      }
    },
    update,
    hasSong: () => chapter.song,
    get finished() { return chapter.finished; },
    busy: false,
    lookingBack: false,
    debugInfo: { script, chapter },
  };
}
