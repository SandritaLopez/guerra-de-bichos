import * as THREE from 'three';
import { floorAt as cityFloorAt } from './city.js';
import { createScript } from './guion.js';
import { STEPS, REACH, SONG_USES, SONG_FREEZE, POLLEN_START, LOGS } from './capitulo3.js';
import {
  FLOOR_Y, RECIELO_BED, PLAQUE, PLAQUE_BOARD, PLAQUE_VIEW, SCREEN, BIG_SCREEN, LEAVES_CENTER, VENTS, START, RETRY,
  inLab, roomAt, inCentipedeZone, wallBetween, route,
} from './laboratorio-plano.js';
import { createLab } from './laboratorio.js';
import { createCentipedes } from './ciempies.js';
import { createLeaves, LEAVES } from './hojas.js';
import { createLilyField } from './capitulo2.js';
import { createPollenShots } from './polen.js';
import { createVignettes } from './vinetas.js';

// Capítulo 3: El laboratorio. La abeja llega chiquita por un caño al
// laboratorio abandonado (laboratorio.js), con luz blanca. Encuentra el cantero
// vacío de la Recielo, lee en la computadora de la oficina los escritos del
// último humano (viñetas, por ahora solo texto; arriba, la pantalla enorme dice
// «No hay amenazas en el área») y toma en el patio de al lado las hojas caídas de
// la Planta acorazada (F: invisible para los bichos 6 s). Ahí la luz pasa a
// roja. Al volver por la oficina, la pantalla avisa que se acerca una
// infestación y los ciempiés bajan por el techo roto del jardín y los ductos del
// pasillo (ciempies.js): se escapa chiquita por los tubos de la entrada. El
// polen (clic izquierdo) frena a los ciempiés y el canto (E) los congela. El
// guion está en capitulo3.js.
//
// Como juego2.js: createChapter3 arma la escena, attach() recibe lo de main.js
// y update(dt) corre en cada cuadro sin pausa.

const CHAPTER_DELAY = 0.8; // s después de capturar el mouse
const FAST_FADE = 350; // ms: fundido corto al atraparla
// (cantero: vuela sola hasta la placa, ~11 m desde la puerta del jardín, y la lee)
const SCENE_SECONDS = { cantero: 6, pantalla: 3.5, ciempies: 4.5 };
const DANGER = { near: 3, far: 10 }; // m: el borde se tiñe con un ciempiés persiguiendo cerca
// Al entrar a la sala de llegada (la de los tubos), los ciempiés que vienen de
// afuera no entran durante estos segundos; después entran todos detrás de ella
const GATE_SECONDS = 15;
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export function createChapter3({ scene, city, params, debug }) {
  // --- Escena ------------------------------------------------------------------------
  const lab = createLab();
  scene.add(lab.group);
  city.colliders.push(...lab.colliders);
  const floorAt = (x, z) => (inLab(x, z) ? FLOOR_Y : cityFloorAt(x, z));

  const centipedes = createCentipedes(VENTS, { floorY: FLOOR_Y, inZone: inCentipedeZone, blocked: wallBetween, route });
  const shots = createPollenShots({ colliders: lab.colliders, floorAt });
  scene.add(centipedes.group, shots.group);
  const pollen = createLilyField(0); // (sin lirios: solo las cargas que trae)
  pollen.give(POLLEN_START);
  const leaves = createLeaves({ count: 0 }); // hasta tomarlas
  const vignettes = createVignettes();

  // --- Guion ---------------------------------------------------------------------------
  // Con ?debug&paso=N se empieza por el paso N (1 a 8); desde el 3, en la oficina
  const firstStep = debug ? THREE.MathUtils.clamp((Number(params.get('paso')) || 1) - 1, 0, STEPS.length - 1) : 0;
  const v3 = (p, y = p.y) => new THREE.Vector3(p.x, y, p.z);
  const start = { position: v3(START), target: v3(START.look) };
  const retry = { position: v3(RETRY, FLOOR_Y + 1.8), target: v3(RETRY.look) };
  if (firstStep >= 2) Object.assign(start, retry);
  const script = createScript(STEPS, { from: firstStep });
  const chapter = {
    started: false,
    startIn: null,
    step: null,
    scenesDone: {},
    pendingScene: null,
    logsRead: false,
    reading: false, // las viñetas están por abrirse o abiertas
    leavesTaken: false,
    rearm: false, // después de atraparla: los ciempiés vuelven a bajar al salir de la oficina
    gateUsed: false, // ya entró a la sala de llegada perseguida (una vez por intento)
    gateTime: 0, // s que faltan para que los ciempiés entren a la sala de llegada
    songUses: SONG_USES,
    busy: false, // fundido corto en curso (el juego se pausa)
    lookBack: false,
    time: 0,
    finished: false,
  };
  const stepIndex = (id) => STEPS.findIndex((s) => s.id === id);
  const reached = (id) => STEPS.findIndex((s) => s.id === chapter.step) >= stepIndex(id);

  let rt = null; // lo de main.js (attach)

  // --- La abeja --------------------------------------------------------------------------
  const beeState = { x: 0, y: 0, z: 0, r: 0, invisible: false };
  function beeInfo() {
    const p = rt.camera.position;
    return Object.assign(beeState, { x: p.x, y: p.y, z: p.z, r: rt.bee.collisionRadius(), invisible: leaves.invisible });
  }

  // --- Interfaz: polen, canto, hojas, invisible y peligro --------------------------------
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
    const show = rt.cameraModes.mode === 'fly' && !chapter.finished;
    hud.hidden = !show;
    leavesHud.hidden = !show || !chapter.leavesTaken;
    const key = `${pollen.charges}|${chapter.songUses}|${leaves.left}|${leaves.invisible ? Math.ceil(leaves.time * 10) : 0}`;
    if (key !== shownHud) {
      shownHud = key;
      pips.innerHTML = Array.from({ length: pollen.max }, (_, k) => `<i class="${k < pollen.charges ? 'llena' : ''}"></i>`).join('');
      pips.setAttribute('aria-label', `Cargas de polen: ${pollen.charges} de ${pollen.max}`);
      songLabel.textContent = `canto ×${chapter.songUses}`;
      leavesCount.innerHTML = Array.from({ length: LEAVES.max }, (_, k) => `<i class="${k < leaves.left ? 'llena' : ''}"></i>`).join('');
      leavesCount.setAttribute('aria-label', `Hojas: ${leaves.left} de ${LEAVES.max}`);
      leavesTime.textContent = leaves.invisible ? `invisible ${leaves.time.toFixed(1)} s` : '';
    }
    // Invisible: los bordes de la pantalla, verdes; el último segundo parpadean
    const last = leaves.invisible && leaves.time < 1.2;
    veil.style.opacity = !show || !leaves.invisible ? 0 : last ? (0.35 + 0.35 * Math.sin(chapter.time * 25)).toFixed(3) : 0.75;
  }
  function shake(el) {
    el.classList.remove('sin-cargas');
    void el.offsetWidth; // reinicia la animación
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

  // Atrapada por los ciempiés: vuelve a la oficina, con las 3 hojas; los
  // ciempiés vuelven arriba y bajan otra vez cuando sale de la oficina
  function caught() {
    fadeAndMove(() => {
      const giant = rt.bee.size === 'giant';
      rt.cameraModes.teleport(new THREE.Vector3(RETRY.x, FLOOR_Y + (giant ? 1.8 : 0.5), RETRY.z), retry.target);
      leaves.reset(LEAVES.max);
      centipedes.hideAll();
      chapter.rearm = true;
      chapter.gateUsed = false;
      chapter.gateTime = 0;
    }, 'Los ciempiés te atraparon. Vuelve a intentarlo: usa una hoja antes de que te rodeen.');
  }

  // --- Escenas -------------------------------------------------------------------------
  const sceneTarget = new THREE.Vector3();
  const nearestCentipede = () => {
    const p = rt.camera.position;
    return centipedes.brains.reduce((a, b) => (Math.hypot(b.head.x - p.x, b.head.z - p.z) < Math.hypot(a.head.x - p.x, a.head.z - p.z) ? b : a));
  };
  const SCENES = {
    // El cantero vacío de la Recielo: la abeja vuela sola hasta delante de la
    // placa, un poco más arriba, y la mira (con el cantero vacío detrás)
    cantero: {
      start: () => sceneTarget.set(PLAQUE.x, PLAQUE_BOARD.y, PLAQUE.z),
      approach: () => v3(PLAQUE_VIEW),
    },
    // Al volver a la oficina: la cámara mira la pantalla enorme, que titila
    // («Se aproxima una infestación de bichos. ¡Abandonar el lugar urgente!»)
    pantalla: {
      start: () => {
        lab.setScreen('alarm');
        return sceneTarget.set(BIG_SCREEN.x, BIG_SCREEN.y, BIG_SCREEN.z);
      },
    },
    // Los ciempiés bajan por el techo roto del jardín y los ductos: la cámara sigue al más cercano
    ciempies: {
      start: () => {
        centipedes.dropAll();
        rt.sound.boom();
        const h = nearestCentipede().head;
        return sceneTarget.set(h.x, h.y, h.z);
      },
      follow: () => {
        const h = nearestCentipede().body[0];
        sceneTarget.set(h.x, h.y, h.z);
      },
    },
  };
  let following = null;

  // --- Pasos ---------------------------------------------------------------------------
  function stepBeacon() {
    const step = STEPS.find((s) => s.id === chapter.step);
    if (step?.target === 'jardin') return { x: RECIELO_BED.x, y: FLOOR_Y, z: RECIELO_BED.z };
    if (step?.target === 'computadora') return { x: SCREEN.x - 0.6, y: FLOOR_Y, z: SCREEN.z };
    if (step?.target === 'hojas') return { x: LEAVES_CENTER.x, y: FLOOR_Y, z: LEAVES_CENTER.z };
    if (step?.target === 'salida') {
      const p = rt.camera.position;
      return lab.pipes.map(lab.mouthOf).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    }
    return null;
  }
  function refreshBeacon() {
    const target = stepBeacon();
    rt.beacon.set(target ? { x: target.x, y: FLOOR_Y, z: target.z } : null);
  }

  function unlock(what) {
    if (what === 'hunt') centipedes.huntAll(beeInfo());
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
    if (!name || chapter.busy) return;
    chapter.pendingScene = null;
    const s = SCENES[name];
    following = s.follow ?? null;
    rt.cameraModes.playScene(s.start(), SCENE_SECONDS[name], () => {
      following = null;
      chapter.scenesDone[name] = true;
    }, { approach: s.approach?.() ?? null });
  }
  function endChapter() {
    chapter.finished = true;
    rt.colmena.setOrder(null);
    rt.beacon.set(null);
    rt.sound.alarm(false);
    rt.sound.setHum(false);
    leaves.cancel();
    danger.style.opacity = 0;
    backLabel.hidden = true;
    updateHud();
    rt.chapterEnd.start();
  }

  // La computadora: viñetas con los escritos del último humano (el juego se pausa)
  function readLogs() {
    chapter.reading = true;
    rt.planilla.after(() => {
      vignettes.show({
        title: 'REGISTRO DEL ÚLTIMO HUMANO',
        panels: LOGS,
        look: 'pantalla',
        onClose: () => {
          chapter.logsRead = true;
          rt.planilla.achieve('escritos');
        },
      });
    });
  }
  // Al tomar las hojas, la alarma: la luz pasa a roja, suena la sirena y la
  // pantalla enorme avisa la infestación (se ve desde el patio)
  function takeLeaves() {
    chapter.leavesTaken = true;
    lab.takeLeaves();
    lab.setAlarm(true);
    lab.setScreen('alarm');
    leaves.reset(LEAVES.max);
    rt.sound.chime();
    rt.sound.alarm(true);
    rt.planilla.achieve('hojas');
  }

  // --- Polen y hojas ---------------------------------------------------------------------
  const targets = centipedes.brains.map((b) => ({
    touches: (q, r) => b.touches(q, r),
    hit: () => {
      b.hitByPollen();
      rt.sound.plop();
    },
  }));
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
  const playing = () => rt && rt.cameraModes.mode === 'fly' && !rt.cameraModes.inScene && !rt.paused() && !chapter.finished;

  function update(dt) {
    lab.update(dt);
    const { camera, cameraModes, bee, beacon } = rt;
    if (!chapter.started) {
      centipedes.draw();
      if (chapter.startIn === null && cameraModes.locked) chapter.startIn = CHAPTER_DELAY;
      if (chapter.startIn === null) return;
      chapter.startIn -= dt;
      if (chapter.startIn > 0) return;
      chapter.started = true;
      // (con ?debug&paso=N, si ya tomó las hojas, la alarma suena desde el principio)
      if (chapter.leavesTaken) rt.sound.alarm(true);
    }
    chapter.time += dt;
    // Zumbido eléctrico bajo de fondo, mientras se juega en el laboratorio
    rt.sound.setHum(!chapter.finished);
    beacon.update(dt);
    shots.update(dt, targets);
    if (leaves.update(dt) === 'ended') rt.sound.empty();
    const b = beeInfo();
    let wasCaught = false;
    for (const e of centipedes.update(dt, b)) {
      if (e.type === 'caught' && !chapter.busy && !chapter.finished) wasCaught = true;
      if (e.type === 'touch' && leaves.cancel()) rt.sound.bump(0.6);
      if (e.type === 'spot') rt.sound.rumble();
    }
    if (following) following();
    if (chapter.finished) return;
    if (wasCaught) caught();
    const p = camera.position;
    const low = (y) => y < FLOOR_Y + 1 + REACH.above;

    // La computadora: al acercarse, los escritos
    if (chapter.step === 'computadora' && !chapter.reading && Math.hypot(p.x - SCREEN.x, p.z - SCREEN.z) < REACH.screen && low(p.y)) readLogs();
    // Las hojas: se toman acercándose (desde que la Colmena las nombra)
    if (!chapter.leavesTaken && reached('hojas') && Math.hypot(p.x - LEAVES_CENTER.x, p.z - LEAVES_CENTER.z) < REACH.leaves && low(p.y)) takeLeaves();

    // Después de atraparla: al salir de la oficina, los ciempiés bajan otra vez (sin escena)
    const where = roomAt(p.x, p.z);
    // Sala de llegada: los ciempiés que la perseguían se quedan afuera 15 s;
    // después entran todos detrás de ella (van a donde está, la vean o no)
    if (chapter.step === 'escape' && !chapter.gateUsed && where === 'arrival') {
      chapter.gateUsed = true;
      chapter.gateTime = GATE_SECONDS;
      const inArrival = (x, z) => roomAt(x, z) === 'arrival';
      for (const c of centipedes.brains) c.keepOut(inArrival, GATE_SECONDS);
    }
    if (chapter.gateTime > 0 && (chapter.gateTime -= dt) <= 0) {
      for (const c of centipedes.brains) if (c.mode !== 'hidden') c.hunt(b);
      rt.sound.rumble();
    }
    if (chapter.rearm && where === 'garden') {
      chapter.rearm = false;
      centipedes.dropAll();
      centipedes.huntAll(b);
      rt.sound.boom();
    }

    // El borde de la pantalla se tiñe con un ciempiés persiguiendo cerca
    const near = Math.min(Infinity, ...centipedes.brains.filter((c) => c.mode === 'hunt')
      .map((c) => Math.hypot(c.head.x - p.x, c.head.y - p.y, c.head.z - p.z)));
    const level = THREE.MathUtils.clamp((DANGER.far - near) / (DANGER.far - DANGER.near), 0, 1);
    danger.style.opacity = (level * (0.8 + 0.2 * Math.sin(chapter.time * 9))).toFixed(3);

    // Guion
    const inPipe = bee.size === 'small' && lab.pipes.some((q) => lab.inPipe(q.index, p));
    const state = {
      position: p, size: bee.size, inGarden: where === 'garden', scenesDone: chapter.scenesDone,
      logsRead: chapter.logsRead, leavesTaken: chapter.leavesTaken, alarm: chapter.leavesTaken && where === 'office', inPipe,
    };
    for (const e of script.update(state, dt)) {
      if (e.type === 'step') startStep(e.step);
      else endChapter();
    }
    startPendingScene();
    if (chapter.step === 'salida' || chapter.step === 'escape') refreshBeacon(); // (el tubo más cercano)
    updateHud();
    backLabel.hidden = !(chapter.lookBack && playing());
  }

  // --- Teclas y mouse ------------------------------------------------------------------
  // E: canto de aves (2 usos): congela a los ciempiés 5 s. F: una hoja.
  addEventListener('keydown', (e) => {
    if (!rt || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyQ') chapter.lookBack = true;
    if (!playing()) return;
    if (e.code === 'KeyF' && chapter.leavesTaken) useLeaf();
    if (e.code !== 'KeyE') return;
    if (chapter.songUses <= 0) {
      rt.sound.empty();
      shake(hud);
      return;
    }
    chapter.songUses--;
    rt.sound.song();
    const p = rt.camera.position;
    for (const c of centipedes.brains) {
      if (Math.hypot(c.head.x - p.x, c.head.y - p.y, c.head.z - p.z) < REACH.song) c.freeze(SONG_FREEZE);
    }
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'KeyQ') chapter.lookBack = false;
  });
  addEventListener('blur', () => { chapter.lookBack = false; });

  return {
    floorAt,
    bee: { size: 'small', canShrink: true }, // sale chiquita del caño
    start,
    sheltered: (p) => lab.pipes.some((q) => lab.inPipe(q.index, p)),
    attach(runtime) {
      rt = runtime;
      // Clic izquierdo, con el mouse capturado: lanzar polen
      rt.canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !rt.cameraModes.locked || !playing()) return;
        throwPollen();
      });
      // Lo que ya pasó en los pasos salteados con ?debug&paso=N
      for (const step of STEPS.slice(0, firstStep)) {
        chapter.step = step.id;
        if (step.scene) chapter.scenesDone[step.scene] = true;
        if (step.id === 'computadora') {
          chapter.logsRead = true;
          chapter.reading = true;
          rt.planilla.achieve('escritos', { quiet: true });
        }
        if (step.id === 'hojas') {
          chapter.leavesTaken = true;
          lab.takeLeaves();
          lab.setAlarm(true);
          lab.setScreen('alarm');
          leaves.reset(LEAVES.max);
          rt.planilla.achieve('hojas', { quiet: true });
        }
        if (step.id === 'ciempies-llegan') centipedes.dropAll();
      }
    },
    update,
    onPause(paused) {
      if (paused) backLabel.hidden = true;
    },
    /** Esc con el mouse capturado: si hay viñetas abiertas, las saltea (y no abre el menú). */
    onEscape() {
      if (!vignettes.open) return false;
      vignettes.skip();
      return true;
    },
    hasSong: () => true,
    /** Mientras se juega, la ciudad no se dibuja: solo el laboratorio. */
    hidesCity: true,
    get finished() { return chapter.finished; },
    get busy() { return chapter.busy || vignettes.open; },
    get lookingBack() { return chapter.lookBack && playing(); },
    debugInfo: { script, chapter, centipedes: centipedes.brains, leaves, pollen },
  };
}
