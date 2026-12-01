import * as THREE from 'three';
import { floorAt as cityFloorAt } from './city.js';
import { createScript } from './guion.js';
import {
  STEPS, REACH, LILY_COUNT, RETURN_AWAY, NO_POLLEN_MESSAGE,
  createLilyField, createSongCharges, missingMessage, butterflyOrder,
} from './capitulo2.js';
import {
  TEMPLE, START, LILIES, PIPES, PIPE, BEETLE_PATHS, BUTTERFLY_SPAWNS, inTemple, clearSpotNear,
} from './templo-plano.js';
import { createTemple, createTemplePipes, createJungle } from './templo.js';
import { createLilies } from './lirios.js';
import { createButterfly, createButterflyBrain } from './mariposa.js';
import { createBeetles, separateBeetles, paceGuards, BEETLE } from './escarabajos.js';
import { createPollenShots } from './polen.js';

// Capítulo 2: El jardín liberado. La abeja sale chiquita por un caño en un
// rincón del templo de los Lirios Lazo (templo.js), junta los 8 lirios
// (lirios.js) mientras la persigue una mariposa gigante (mariposa.js) y le
// cortan el paso escarabajos gigantes (escarabajos.js), y sale por una tubería.
// El polen pegajoso se lanza con el clic izquierdo (polen.js), Q mira hacia
// atrás y E es el canto de aves (2 cargas, que se recargan solas: una cada
// 30 s). El guion está en capitulo2.js.
//
// Como juego1.js: createChapter2 arma la escena, attach() recibe lo de main.js
// y update(dt) corre en cada cuadro sin pausa.

const CHAPTER_DELAY = 0.8; // s después de capturar el mouse
const FAST_FADE = 350; // ms: fundido corto al atraparla o en una tubería sin los 8
const SCENE_SECONDS = 4.5; // escena de la mariposa
const SONG_FREEZE = { butterfly: 5, beetle: 2 }; // s congelados con el canto
const DANGER = { near: 4, far: 14 }; // m: el borde violeta aparece desde far y está lleno en near
const PIPE_BEACON = 10; // s que la baliza marca una tubería nueva
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const distance3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export function createChapter2({ scene, city, params, debug }) {
  // --- Escena ------------------------------------------------------------------------
  const temple = createTemple();
  scene.add(temple.group);
  // La selva de palmeras gigantes alrededor (en lugar de la ciudad, que no se
  // dibuja mientras se juega: ver main.js)
  const jungle = createJungle();
  scene.add(jungle);
  city.colliders.push(...temple.colliders);
  // Adentro del templo, el piso de piedra; afuera, el de la ciudad
  const floorAt = (x, z) => (inTemple(x, z) ? TEMPLE.floorY : cityFloorAt(x, z));

  const lilies = createLilies(LILIES, TEMPLE.floorY);
  const pipes = createTemplePipes();
  const butterfly = createButterfly();
  const brain = createButterflyBrain();
  const beetles = createBeetles(BEETLE_PATHS);
  const shotColliders = [...temple.colliders]; // (más las tuberías, cuando aparecen)
  const shots = createPollenShots({ colliders: shotColliders, floorAt });
  scene.add(lilies.group, pipes.group, butterfly.group, butterfly.shadow, beetles.group, shots.group);
  const field = createLilyField();
  const song = createSongCharges();

  // Tuberías: la de llegada está desde el principio, con la reja
  function showPipe(i, { instant = false } = {}) {
    const p = pipes.pipes[i];
    if (p.shown) return false;
    pipes.appear(i, { instant });
    city.colliders.push(...p.colliders);
    shotColliders.push(...p.colliders);
    if (p.grateCollider && !p.open) city.colliders.push(p.grateCollider);
    return true;
  }
  function openPipe(i) {
    const p = pipes.pipes[i];
    pipes.open(i);
    const k = city.colliders.indexOf(p.grateCollider);
    if (k >= 0) city.colliders.splice(k, 1);
  }
  showPipe(0, { instant: true });
  const mouthOf = (p) => ({ x: p.x + p.dir.x * PIPE.out, y: PIPE.axisY, z: p.z + p.dir.z * PIPE.out });

  // --- Guion ---------------------------------------------------------------------------
  // Con ?debug&paso=N se empieza por el paso N (1 a 6)
  const firstStep = debug ? THREE.MathUtils.clamp((Number(params.get('paso')) || 1) - 1, 0, STEPS.length - 1) : 0;
  const start = {
    position: new THREE.Vector3(START.x, START.y, START.z),
    target: new THREE.Vector3(START.look.x, START.look.y, START.look.z),
  };
  const script = createScript(STEPS, { from: firstStep });
  const chapter = {
    started: false,
    startIn: null,
    step: null, // id del paso actual
    scenesDone: {},
    pendingScene: null,
    pollen: false, // ya puede lanzar polen (clic izquierdo)
    beetles: false, // los escarabajos ya pueden aparecer (desde «Junta los 8»)
    thrown: false,
    butterflyStuck: false,
    lastLily: null, // índice del último lirio del que tomó polen
    noPollenTold: false, // la Colmena ya avisó que se quedó sin polen (en el paso de la mariposa)
    busy: false, // fundido corto en curso (el juego se pausa)
    lookBack: false, // Q apretada
    beaconUntil: 0, // la baliza marca una tubería nueva hasta este momento
    time: 0,
    finished: false,
  };

  let rt = null; // lo de main.js (attach)

  // --- Lugares -------------------------------------------------------------------------
  const forward = new THREE.Vector3();
  function beeInfo() {
    const p = rt.camera.position;
    rt.camera.getWorldDirection(forward);
    const h = Math.hypot(forward.x, forward.z) || 1;
    return { x: p.x, y: p.y, z: p.z, fx: forward.x / h, fz: forward.z / h, r: rt.bee.collisionRadius() };
  }
  // La abeja cerca de spot (un lirio), mirándolo, pero fuera de su alcance: el
  // lirio se cuenta solo cuando ella se acerca a tomarlo (RETURN_AWAY)
  function placeNear(spot) {
    const giant = rt.bee.size === 'giant';
    const away = giant ? RETURN_AWAY.giant : RETURN_AWAY.small;
    const q = clearSpotNear(spot, away, rt.bee.collisionRadius()) ?? { x: spot.x, z: spot.z - away };
    rt.cameraModes.teleport(
      new THREE.Vector3(q.x, TEMPLE.floorY + (giant ? 1.8 : 0.5), q.z),
      new THREE.Vector3(spot.x, TEMPLE.floorY + 0.9, spot.z),
    );
  }
  // Desde dónde aparece la mariposa: en la escena, a media distancia y hacia
  // donde mira la abeja; al reaparecer, lo más lejos posible
  function spawnInView() {
    const b = beeInfo();
    const score = (s) => {
      const dx = s.x - b.x;
      const dz = s.z - b.z;
      const d = Math.hypot(dx, dz);
      const ahead = (dx * b.fx + dz * b.fz) / (d || 1);
      return Math.abs(d - 18) + (ahead < 0.2 ? 30 : 0) - ahead * 5;
    };
    return [...BUTTERFLY_SPAWNS].sort((a, c) => score(a) - score(c))[0];
  }
  const farthestSpawn = (q) => [...BUTTERFLY_SPAWNS].sort((a, c) => Math.hypot(c.x - q.x, c.z - q.z) - Math.hypot(a.x - q.x, a.z - q.z))[0];
  function appearButterfly(spawn) {
    const b = beeInfo();
    brain.appear(spawn, { x: b.x - spawn.x, y: 0, z: b.z - spawn.z });
    butterfly.update(0, brain);
  }

  // --- Interfaz: cargas, canto, peligro y Q ------------------------------------------
  const hud = $('polen');
  const pips = $('polen-cargas');
  const songLabel = $('polen-canto');
  const danger = $('peligro');
  const backLabel = $('atras');
  let shownHud = '';
  function updateHud() {
    hud.hidden = !chapter.pollen || rt.cameraModes.mode !== 'fly' || chapter.finished;
    // (con el canto recargándose, los segundos que faltan para la próxima carga)
    const recharging = song.uses < song.max ? Math.ceil(song.wait) : 0;
    const key = `${field.charges}|${song.uses}|${recharging}`;
    if (key === shownHud) return;
    shownHud = key;
    pips.innerHTML = Array.from({ length: field.max }, (_, k) => `<i class="${k < field.charges ? 'llena' : ''}"></i>`).join('');
    pips.setAttribute('aria-label', `Cargas de polen: ${field.charges} de ${field.max}`);
    songLabel.textContent = `canto ×${song.uses}${recharging ? ` · +1 en ${recharging} s` : ''}`;
  }
  function shakeHud() {
    hud.classList.remove('sin-cargas');
    void hud.offsetWidth; // reinicia la animación
    hud.classList.add('sin-cargas');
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

  // Atrapada por la mariposa: vuelve al último lirio que tomó (o al caño de
  // llegada) y la mariposa reaparece lejos
  function caught() {
    fadeAndMove(() => {
      if (chapter.lastLily === null) rt.cameraModes.teleport(start.position, start.target);
      else placeNear(LILIES[chapter.lastLily]);
      brain.respawn(farthestSpawn(rt.camera.position));
    }, 'La mariposa te atrapó. Vuelve a intentarlo.');
  }
  // Una tubería sin los 8: sale cerca de un lirio que le falta
  function missing() {
    const left = field.missing();
    fadeAndMove(() => {
      placeNear(LILIES[left[0]]);
      if (brain.active && distance3(brain.pos, rt.camera.position) < 15) brain.respawn(farthestSpawn(rt.camera.position));
    }, missingMessage(left.length));
  }

  // --- Escenas -------------------------------------------------------------------------
  const SCENES = {
    // Un aleteo fuerte: la mariposa aparece entre las columnas, delante de la
    // abeja, y se acerca despacio. La cámara la sigue.
    mariposa: {
      seconds: SCENE_SECONDS,
      start: () => {
        appearButterfly(spawnInView());
        rt.sound.boom();
        return butterfly.group.position;
      },
    },
  };

  // --- Pasos ---------------------------------------------------------------------------
  // La orden en chico: «Lirios Lazo: N de 8» y, en el paso de la mariposa, sin
  // polen, que vaya a recargar a un lirio (pegarle sin polen no se puede)
  const orderOf = (step) => {
    if (step.id === 'lirios') return `Lirios Lazo: ${field.collected} de ${LILY_COUNT}`;
    if (step.id === 'mariposa') return butterflyOrder(field.charges);
    return step.summary;
  };
  let shownOrder = null;
  function updateOrder() {
    const step = STEPS.find((s) => s.id === chapter.step);
    if (!step || (step.id !== 'lirios' && step.id !== 'mariposa')) return;
    const order = orderOf(step);
    if (order === shownOrder) return;
    shownOrder = order;
    rt.colmena.setOrder(order);
    // La primera vez que se queda sin polen persiguiéndola, la Colmena lo dice
    if (step.id === 'mariposa' && field.charges === 0 && !chapter.noPollenTold) {
      chapter.noPollenTold = true;
      rt.colmena.notify(NO_POLLEN_MESSAGE);
      rt.sound.click();
    }
  }
  // La baliza: el objetivo del paso, o una tubería nueva por unos segundos
  function stepBeacon() {
    const step = STEPS.find((s) => s.id === chapter.step);
    if (step?.target === 'lirio') return { x: LILIES[0].x, y: TEMPLE.floorY, z: LILIES[0].z };
    if (step?.target === 'tuberia') {
      const p = rt.camera.position;
      const open = pipes.pipes.filter((q) => q.open).map(mouthOf);
      return open.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] ?? null;
    }
    return null;
  }
  let beaconPipe = null;
  function refreshBeacon() {
    const target = chapter.time < chapter.beaconUntil && beaconPipe ? beaconPipe : stepBeacon();
    rt.beacon.set(target ? { x: target.x, y: target.y ?? TEMPLE.floorY, z: target.z } : null);
  }

  // Cada 2 lirios nuevos aparece una tubería (sale del muro, con un ruido grave)
  function newPipes({ quiet = false } = {}) {
    PIPES.forEach((pipe, i) => {
      if (field.collected < pipe.appearsAt || !showPipe(i, { instant: quiet })) return;
      if (quiet) return;
      rt.sound.rumble();
      beaconPipe = mouthOf(pipes.pipes[i]);
      chapter.beaconUntil = chapter.time + PIPE_BEACON;
      refreshBeacon();
      rt.planilla.after(() => {
        rt.colmena.notify('Se abrió una tubería.');
        rt.sound.click();
      });
    });
  }

  function unlock(what) {
    if (what === 'pollen') chapter.pollen = true;
    if (what === 'chase') {
      if (!brain.active) appearButterfly(spawnInView());
      brain.startChase();
    }
    if (what === 'exit') {
      pipes.pipes.forEach((_, i) => {
        showPipe(i);
        openPipe(i);
      });
    }
  }

  function startStep(step) {
    chapter.step = step.id;
    if (step.unlock) unlock(step.unlock);
    if (step.id === 'lirios') chapter.beetles = true;
    if (step.scene) chapter.pendingScene = step.scene;
    refreshBeacon();
    rt.planilla.after(() => {
      if (step.message) {
        rt.colmena.notify(step.message);
        rt.sound.click();
      }
      shownOrder = orderOf(step);
      rt.colmena.setOrder(shownOrder);
    });
  }
  function startPendingScene() {
    const name = chapter.pendingScene;
    if (!name || chapter.busy) return;
    chapter.pendingScene = null;
    const s = SCENES[name];
    rt.cameraModes.playScene(s.start(), s.seconds, () => { chapter.scenesDone[name] = true; });
  }
  function endChapter() {
    chapter.finished = true;
    rt.colmena.setOrder(null);
    rt.beacon.set(null);
    rt.sound.setFlap(null);
    danger.style.opacity = 0;
    backLabel.hidden = true;
    updateHud();
    rt.chapterEnd.start();
  }

  // --- Polen ---------------------------------------------------------------------------
  const targets = [
    {
      touches: (q, r) => brain.active && brain.mode !== 'stuck' && distance3(q, brain.pos) < 2 + r,
      hit: () => {
        if (brain.hitByPollen() === 'stuck') chapter.butterflyStuck = true;
        rt.sound.plop();
      },
    },
    ...beetles.brains.map((b) => ({
      touches: (q, r) => b.touches(q, r),
      hit: () => {
        b.hitByPollen();
        rt.sound.plop();
      },
    })),
  ];
  const aim = new THREE.Vector3();
  function throwPollen() {
    if (!field.throw()) {
      rt.sound.empty();
      shakeHud();
      return;
    }
    const r = rt.bee.params().radius;
    rt.camera.getWorldDirection(aim);
    const origin = rt.camera.position.clone().addScaledVector(aim, r + 0.12).add(new THREE.Vector3(0, -r * 0.2, 0));
    shots.launch(origin, aim, 0.04 + r * 0.1);
    rt.sound.pollenThrow();
    chapter.thrown = true;
  }

  // --- Cada cuadro ---------------------------------------------------------------------
  const playing = () => rt && rt.cameraModes.mode === 'fly' && !rt.cameraModes.inScene && !rt.paused() && !chapter.finished;

  function update(dt) {
    temple.update(dt);
    lilies.update(dt);
    pipes.update(dt);
    const { camera, cameraModes, bee, beacon } = rt;
    if (!chapter.started) {
      if (chapter.startIn === null && cameraModes.locked) chapter.startIn = CHAPTER_DELAY;
      if (chapter.startIn === null) return;
      chapter.startIn -= dt;
      if (chapter.startIn > 0) return;
      chapter.started = true;
    }
    chapter.time += dt;
    beacon.update(dt);
    field.update(dt);
    song.update(dt);
    LILIES.forEach((_, i) => lilies.setReady(i, field.ready(i)));
    shots.update(dt, targets);
    beetles.update(dt);
    if (chapter.finished) return;
    const p = camera.position;

    // Lirios: se toma el polen acercándose
    LILIES.forEach((l, i) => {
      if (Math.hypot(p.x - l.x, p.z - l.z) > REACH.lily || p.y > TEMPLE.floorY + 1 + REACH.lilyAbove) return;
      const got = field.take(i);
      if (!got) return;
      chapter.lastLily = i;
      if (got.gained) rt.sound.chime();
      if (!got.first) return;
      rt.planilla.achieve(`lirio-${l.number}`);
      newPipes();
      updateOrder();
    });

    // Mariposa
    const b = beeInfo();
    // (los escarabajos visibles: la mariposa choca con ellos si vuela bajo)
    const beetleBodies = beetles.brains.filter((q) => q.state !== 'hidden')
      .map((q) => ({ x: q.pos.x, z: q.pos.z, r: BEETLE.width / 2 + 0.3, top: TEMPLE.floorY + BEETLE.height }));
    if (brain.active) {
      for (const e of brain.update(dt, b, beetleBodies)) {
        if (e === 'crash') rt.sound.bump(0.8);
        if (e === 'caught') caught();
      }
    }
    butterfly.update(dt, brain);
    const near = brain.active ? distance3(brain.pos, p) : Infinity;
    const chasing = ['chase', 'flyby', 'intro', 'wait'].includes(brain.mode);
    const level = chasing ? THREE.MathUtils.clamp((DANGER.far - near) / (DANGER.far - DANGER.near), 0, 1) : 0;
    danger.style.opacity = (level * (0.8 + 0.2 * Math.sin(chapter.time * butterfly.flapRate * Math.PI * 2))).toFixed(3);
    rt.sound.setFlap(brain.active && butterfly.flapRate > 0 ? brain.pos : null, butterfly.flapRate);

    // Escarabajos: los de pasillo aparecen de golpe (desde «Junta los 8»); los
    // guardianes del lirio del patio están siempre, repartidos en la vuelta. Al
    // chocar con la abeja, empujan y quitan energía. Entre ellos (y contra la
    // mariposa pegada al piso) rebotan, sin atravesarse.
    paceGuards(beetles.brains);
    for (const beetle of beetles.brains) {
      if (chapter.beetles || beetle.guard) {
        for (const e of beetle.update(dt, b)) {
          if (e.type === 'appear') rt.sound.boom();
          if (e.type === 'hit') {
            cameraModes.push(new THREE.Vector3(e.push.x, e.push.y, e.push.z));
            bee.hurt(BEETLE.damage);
            rt.sound.bump(1);
          }
        }
      }
    }
    const lyingButterfly = brain.mode === 'stuck' ? [{ x: brain.pos.x, z: brain.pos.z, r: 1.5 }] : [];
    separateBeetles(beetles.brains, lyingButterfly);

    // Tuberías abiertas: sin los 8 lirios, sale cerca de uno que falta
    let inPipe = false;
    if (bee.size === 'small') {
      for (const pipe of pipes.pipes) {
        if (!pipe.open || !pipes.inside(pipe.index, p)) continue;
        if (field.collected < LILY_COUNT) missing();
        else inPipe = true;
      }
    }

    // Guion
    const state = {
      position: p, size: bee.size, lilies: field.collected, thrown: chapter.thrown,
      scenesDone: chapter.scenesDone, butterflyStuck: chapter.butterflyStuck, inPipe,
    };
    for (const e of script.update(state, dt)) {
      if (e.type === 'step') startStep(e.step);
      else endChapter();
    }
    startPendingScene();
    if (beaconPipe && chapter.time >= chapter.beaconUntil) {
      beaconPipe = null;
      refreshBeacon();
    }
    updateOrder();
    updateHud();
    backLabel.hidden = !(chapter.lookBack && playing());
  }

  // --- Teclas y mouse ------------------------------------------------------------------
  // E: canto de aves (2 cargas, una nueva cada 30 s): congela a la mariposa 5 s
  // y a los escarabajos 2 s
  addEventListener('keydown', (e) => {
    if (!rt || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyQ') chapter.lookBack = true;
    if (e.code !== 'KeyE' || !playing()) return;
    if (!song.use()) {
      rt.sound.empty();
      shakeHud();
      return;
    }
    rt.sound.song();
    const p = rt.camera.position;
    if (brain.active && distance3(brain.pos, p) < REACH.song) brain.freeze(SONG_FREEZE.butterfly);
    for (const beetle of beetles.brains) {
      if (Math.hypot(beetle.pos.x - p.x, beetle.pos.z - p.z) < REACH.song) beetle.freeze(SONG_FREEZE.beetle);
    }
  });
  addEventListener('keyup', (e) => {
    if (e.code === 'KeyQ') chapter.lookBack = false;
  });
  addEventListener('blur', () => { chapter.lookBack = false; });

  return {
    floorAt,
    bee: { size: 'small', canShrink: true }, // sale chiquita del caño, con el poder de la Primaverina
    start,
    sheltered: (p) => pipes.pipes.some((q) => q.shown && pipes.inside(q.index, p)),
    attach(runtime) {
      rt = runtime;
      // Clic izquierdo, con el mouse capturado: lanzar polen
      rt.canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !chapter.pollen || !rt.cameraModes.locked || !playing()) return;
        throwPollen();
      });
      // Lo que desbloquean (y lo que ya pasó en) los pasos salteados con ?debug&paso=N
      for (const step of STEPS.slice(0, firstStep)) {
        chapter.step = step.id;
        if (step.id === 'lirio') {
          field.mark(0);
          rt.planilla.achieve('lirio-1', { quiet: true });
          chapter.lastLily = 0;
        }
        if (step.unlock === 'pollen') {
          chapter.pollen = true;
          field.give(field.max);
          chapter.thrown = true;
        }
        if (step.scene) chapter.scenesDone[step.scene] = true;
        if (step.unlock === 'chase') {
          unlock('chase');
          chapter.butterflyStuck = true;
        }
        if (step.id === 'lirios') {
          LILIES.forEach((l, i) => {
            field.mark(i);
            rt.planilla.achieve(`lirio-${l.number}`, { quiet: true });
          });
          chapter.beetles = true;
        }
      }
      newPipes({ quiet: true });
    },
    update,
    /** El juego se pausó o siguió (planilla, menú): el aleteo se calla. */
    onPause(paused) {
      if (paused) rt.sound.setFlap(null);
      if (paused) backLabel.hidden = true;
    },
    hasSong: () => true,
    /** Mientras se juega, la ciudad no se dibuja: solo el templo y la selva. */
    hidesCity: true,
    get finished() { return chapter.finished; },
    get busy() { return chapter.busy; },
    /** Q apretada, volando: main.js dibuja mirando hacia atrás. */
    get lookingBack() { return chapter.lookBack && playing(); },
    debugInfo: { script, chapter, brain, field, song, beetles: beetles.brains },
  };
}
