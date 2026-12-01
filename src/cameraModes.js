import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { m } from './scale.js';
import { SIZES } from './bee.js';

// Todas las medidas en metros
const TOGGLE_KEY = 'KeyV'; // vista aérea, solo con ?debug (el lunes pasa a ser el mapa)
const SMOOTH = 10; // qué tan rápido se llega a la velocidad pedida
const BOOST = 2; // con el clic derecho apretado, el doble de velocidad (no gasta energía)
const MAX_Y = m(60); // techo de vuelo (world.maxY lo cambia: en el capítulo 4, por la torre de 60 m)
// La altura mínima de los ojos (piso + eyeMin de la abeja) acompaña el piso sin
// saltos: chiquita, un cordón de 15 cm es una pared de casi 2 cuerpos.
const FLOOR_SMOOTH = 0.15; // segundos
// El tamaño, las velocidades, el near y el campo de visión vienen de bee.js. El
// límite para alejarse volando y el zoom máximo dependen del tamaño de la
// ciudad: vienen en `world` (ver main.js).

const MIN_DISTANCE = m(25);
const MAX_POLAR = Math.PI / 2 - 0.1; // la cámara aérea nunca mira desde abajo del horizonte
const BLEND = 0.5; // segundos para bajar la mirada al volver a la vista aérea
const TARGET_MAX_Y = m(80); // altura máxima del punto que mira la vista aérea
const AERIAL_MARGIN = m(0.5); // distancia mínima de la cámara aérea a paredes y techos
const AERIAL_MIN_Y = m(1.5); // la cámara aérea no baja de esta altura
const AERIAL_LENS = { near: m(0.3), fov: 50 };
const APPROACH_SPEED = m(4); // m/s: en una escena con approach, la abeja vuela sola hasta el punto

// Vuelo «hacia donde mirás»: W avanza en la dirección de la cámara (también
// hacia arriba o abajo), S retrocede, A y D van de costado. Espacio y C suben y
// bajan recto. El clic izquierdo queda libre para el aguijón.
const KEYS = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'up',
  KeyC: 'down',
};
const BOOST_BUTTON = 2; // clic derecho
// Escalones: hasta la altura de un cordón (15 cm, con 2 cm de margen) la abeja
// sube sola, a STEP_UP_SPEED veces su velocidad de subir; más alto es una pared
const STEP_UP = m(0.17);
// Choques: cuenta si frena yendo a más de min de su velocidad máxima; full = golpe
// más fuerte; la cámara se sacude shake × su medio cuerpo durante seconds; wait:
// pausa entre golpes (así no suena en cada cuadro contra una pared)
const BUMP = { min: 0.45, full: 1.2, shake: 0.06, seconds: 0.25, wait: 0.5 };
const STEP_UP_SPEED = 1.5;
const SCENE_TURN = 2.5; // escenas del guion: qué tan rápido gira la cámara hacia el bicho (1/s)
// Shift: cambiar de tamaño, solo al apretar y sin repetición
const SIZE_KEYS = new Set(['ShiftLeft', 'ShiftRight']);

// Después de Esc, el navegador rechaza recapturar el mouse por ~1,3 s: se reintenta
const LOCK_PATIENCE = 1800; // ms
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// colliders: [{ x, y, z, w, h, d }], con y = base de la caja
// world: { minX, maxX, minZ, maxZ } (dónde puede estar el punto que mira la vista
// aérea), flyLimit (distancia máxima al centro volando), maxDistance (zoom) y
// floorAt(x, z) (altura del piso).
// options:
// - bee: la abeja de bee.js (tamaño, transición y energía)
// - start: { position, target }: dónde arranca el vuelo y hacia dónde mira
// - aerial: si V pasa a la vista aérea (solo con ?debug)
// - onShift(resultado): se apretó Shift, o la abeja sin energía volvió sola a
//   gigante (o quedó trabada chiquita por falta de lugar) (SHIFT de bee.js)
// - sheltered(posición): si la abeja está dentro de una tubería o un ducto, donde
//   la energía no se gasta (las tuberías llegan con el capítulo 1)
// - onChange(): cambió el modo o se capturó o soltó el mouse
// - onEscape(): volando, el mouse se soltó con Esc (abre el menú)
export function createCameraModes(camera, dom, colliders, world, options = {}) {
  const { bee } = options;
  const { flyLimit: LIMIT, maxDistance: MAX_DISTANCE } = world;
  const CEILING = world.maxY ?? MAX_Y;
  const floorAt = (p) => world.floorAt?.(p.x, p.z) ?? 0;
  const orbit = new OrbitControls(camera, dom);
  orbit.enableDamping = true;
  orbit.minDistance = MIN_DISTANCE;
  orbit.maxDistance = MAX_DISTANCE;
  orbit.maxPolarAngle = MAX_POLAR;
  orbit.enabled = false;

  const look = new PointerLockControls(camera, dom);
  look.minPolarAngle = 0.02;
  look.maxPolarAngle = Math.PI - 0.02;

  let mode = 'fly'; // arranca volando
  let lockRequest = 0; // cambia para abandonar los reintentos en curso
  let blend = null; // giro suave en curso al volver a la vista aérea
  let floorMin = null; // altura mínima de los ojos, suavizada (null: recalcular)
  let stepUp = -Infinity; // altura a la que sube sola para pasar un escalón chico (este cuadro)
  let impact = 0; // velocidad con la que chocó en este cuadro (m/s)
  let bumpWait = 0; // segundos hasta poder avisar otro choque
  let shake = null; // sacudida en curso: { t, strength, size }
  const shakeOffset = new THREE.Vector3();
  const pressed = new Set();
  const velocity = new THREE.Vector3();
  const wanted = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  const side = new THREE.Vector3();
  const probe = new THREE.Vector3();
  let boosting = false; // clic derecho apretado
  // Escena del guion: la abeja queda quieta y la cámara gira sola, suave, hacia un
  // punto. { target, seconds, t, onEnd }
  let scene = null;
  // Pausa (planilla de colección abierta): el mouse no mueve la cámara y Shift no
  // cambia el tamaño. update() no se llama mientras tanto (main.js).
  let paused = false;
  let pushHold = 0; // s: después de un empujón (capítulo 2, escarabajos)
  const sceneTurn = new THREE.Quaternion();
  const sceneLook = new THREE.Matrix4();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  // Lo que hizo la abeja en el último cuadro (lo usa el sonido): moved = metros
  // avanzados en horizontal; speed = velocidad (m/s); pace = velocidad sobre la
  // máxima del tamaño actual (0 a 1); height = altura de los ojos sobre el piso;
  // grown = cuánto creció (0 chiquita, 1 gigante, en escala logarítmica).
  const flyState = { flying: false, moved: 0, speed: 0, pace: 0, height: 0, grown: 0 };
  const grownOf = (radius) => Math.log(radius / SIZES.small.radius) / Math.log(SIZES.giant.radius / SIZES.small.radius);

  if (options.start) {
    camera.position.copy(options.start.position);
    camera.lookAt(options.start.target);
  }

  function setLens({ near, fov }) {
    if (camera.near === near && camera.fov === fov) return;
    camera.near = near;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  function enterFly() {
    // Descartar la inercia pendiente de la órbita sin mover la cámara
    const position = camera.position.clone();
    const quaternion = camera.quaternion.clone();
    orbit.enableDamping = false;
    orbit.update();
    orbit.enableDamping = true;
    orbit.enabled = false;
    camera.position.copy(position);
    camera.quaternion.copy(quaternion);

    blend = null;
    floorMin = null;
    velocity.set(0, 0, 0);
    look.enabled = true;
    mode = 'fly';
  }

  function enterAerial() {
    camera.position.sub(shakeOffset); // sin la sacudida pendiente
    shakeOffset.set(0, 0, 0);
    shake = null;
    lockRequest++;
    look.enabled = false;
    if (look.isLocked) look.unlock();
    pressed.clear();
    mode = 'aerial';
    setLens(AERIAL_LENS);

    // La órbita gira alrededor de un punto: se elige uno justo delante de la cámara.
    // No puede mirar hacia arriba, así que en ese caso la mirada baja de a poco.
    euler.setFromQuaternion(camera.quaternion);
    const pitch = THREE.MathUtils.clamp(euler.x, -Math.PI / 2 + 0.02, MAX_POLAR - Math.PI / 2 - 0.01);
    const from = camera.quaternion.clone();
    const to = new THREE.Quaternion().setFromEuler(euler.set(pitch, euler.y, 0));
    const toGround = camera.position.y / Math.sin(-pitch);
    const distance = THREE.MathUtils.clamp(toGround, 1, MAX_DISTANCE);
    orbit.minDistance = Math.min(MIN_DISTANCE, distance);
    orbit.target.set(0, 0, -distance).applyQuaternion(to).add(camera.position);
    blend = { from, to, t: from.angleTo(to) < 0.001 ? 1 : 0 };
  }

  // El cuerpo de la abeja, en el plano, es un círculo de radio r centrado en la
  // cámara (y de alto, ±r). Antes era un cuadrado: entre dos cosas en diagonal
  // hacía falta un hueco de 2,8 r en lugar de 2 r, y la abeja gigante no pasaba
  // entre columnas ni entre los bancos de la fuente. Las cajas con round
  // (columnas, palmeras) son cilindros de diámetro w. Las cajas que no arrancan
  // en el piso (balcones, retiros) se pueden pasar por debajo.
  // Las cajas con angle (los bancos) están giradas como rotation.y: w a lo largo
  // de su x local y d de su z local.
  function isInside(b, p, r) {
    if (p.y >= b.y + b.h + r || p.y <= b.y - r) return false;
    if (b.round) return Math.hypot(p.x - b.x, p.z - b.z) < b.w / 2 + r;
    let ox = p.x - b.x;
    let oz = p.z - b.z;
    if (b.angle) {
      const c = Math.cos(b.angle);
      const s = Math.sin(b.angle);
      [ox, oz] = [ox * c - oz * s, ox * s + oz * c];
    }
    const dx = Math.max(Math.abs(ox) - b.w / 2, 0);
    const dz = Math.max(Math.abs(oz) - b.d / 2, 0);
    return dx * dx + dz * dz < r * r;
  }

  // ¿Entra la caja de medio lado r donde está la abeja? Se prueba ya empujada por
  // el piso mínimo del tamaño gigante, que es donde va a quedar al crecer.
  function fits(r) {
    const p = camera.position;
    probe.set(p.x, Math.max(p.y, floorAt(p) + SIZES.giant.eyeMin), p.z);
    return probe.y <= CEILING && !colliders.some((b) => isInside(b, probe, r));
  }

  // Cada eje por separado: al chocar de costado se resbala por la pared.
  // r: medio lado de la caja de colisión; body: medio cuerpo que se ve (durante
  // la transición, r ya es el gigante y body va creciendo).
  function moveAxis(axis, step, obstacles, r, body) {
    if (step === 0) return;
    const p = camera.position;
    const before = p[axis];
    let next = before + step;
    // Los límites frenan al alejarse, pero nunca teletransportan
    if (axis === 'y') {
      if (step < 0) next = Math.max(next, Math.min(before, floorMin));
      else next = Math.min(next, Math.max(before, CEILING));
    } else if (Math.abs(next) > LIMIT && Math.abs(next) > Math.abs(before)) {
      next = before;
    }
    const floorBefore = axis === 'y' ? 0 : floorAt(p);
    p[axis] = next;
    // De costado: un escalón que sube por encima de la panza frena. Si es chico
    // (hasta un cordón), la abeja sube sola, suave, y después sigue (stepUp); si es
    // más alto, es una pared y hay que volar por encima.
    if (axis !== 'y') {
      const floor = floorAt(p);
      if (floor > floorBefore && floor > p.y - body) {
        p[axis] = before;
        if (floor - floorBefore <= STEP_UP) {
          stepUp = Math.max(stepUp, floor + body + m(0.01));
        } else {
          impact = Math.max(impact, Math.abs(velocity[axis])); // un muro (el de la costanera)
          velocity[axis] = 0;
        }
        return;
      }
    }
    const hit = obstacles.find((b) => isInside(b, p, r));
    if (!hit) {
      if (next === before) velocity[axis] = 0;
      return;
    }
    // Bajando: apoyarse en el techo (sin golpe). Subiendo o de costado: quedarse
    // donde estaba, y es un choque.
    p[axis] = axis === 'y' && step < 0 ? hit.y + hit.h + r : before;
    if (!(axis === 'y' && step < 0)) impact = Math.max(impact, Math.abs(velocity[axis]));
    velocity[axis] = 0;
  }

  function updateFly(dt) {
    // La sacudida del choque se suma a la posición solo para dibujar: se saca antes
    // de mover
    camera.position.sub(shakeOffset);
    shakeOffset.set(0, 0, 0);
    // fits: con la energía en 0, si la abeja chiquita puede volver a gigante.
    // sheltered: dentro de una tubería o un ducto la energía no se gasta.
    const event = bee.update(dt, { fits, sheltered: options.sheltered?.(camera.position) ?? false });
    if (event) options.onShift?.(event);
    const size = bee.params();
    setLens(size);

    // Escena: sin control; la cámara gira hacia el punto (cada vez más cerca, sin
    // saltos) y, al terminar, vuelve el control
    if (scene) {
      scene.t += dt;
      sceneLook.lookAt(camera.position, scene.target, THREE.Object3D.DEFAULT_UP);
      sceneTurn.setFromRotationMatrix(sceneLook);
      camera.quaternion.slerp(sceneTurn, 1 - Math.exp(-SCENE_TURN * dt));
      if (scene.t >= scene.seconds) {
        const { onEnd } = scene;
        scene = null;
        look.enabled = !paused;
        onEnd?.();
      }
    }
    const on = (action) => {
      if (scene) return 0;
      for (const code of pressed) if (KEYS[code] === action) return 1;
      return 0;
    };
    // Adelante: hacia donde mira la cámara, con su inclinación. De costado: siempre
    // horizontal. Espacio y C suman subir o bajar recto.
    const boost = boosting && !scene ? BOOST : 1;
    camera.getWorldDirection(ahead);
    side.crossVectors(ahead, THREE.Object3D.DEFAULT_UP).setY(0).normalize();
    wanted.set(0, 0, 0)
      .addScaledVector(ahead, on('forward') - on('back'))
      .addScaledVector(side, on('right') - on('left'));
    if (wanted.lengthSq() > 0) wanted.normalize().multiplyScalar(size.speed * boost);
    wanted.y += (on('up') - on('down')) * size.climb * boost;
    // Escena con approach: hacia ese punto, más despacio al llegar
    if (scene?.approach) {
      wanted.subVectors(scene.approach, camera.position);
      const left = wanted.length();
      const speed = Math.min(scene.approachSpeed ?? APPROACH_SPEED, left * 1.5);
      if (left > 0.02) wanted.multiplyScalar(speed / left);
      else wanted.set(0, 0, 0);
    }
    // (justo después de un empujón, el control no frena el envión)
    pushHold = Math.max(0, pushHold - dt);
    if (pushHold <= 0) velocity.lerp(wanted, 1 - Math.exp(-SMOOTH * dt));

    // Si se entra al modo ya dentro de un edificio, ese no bloquea hasta salir
    const p = camera.position;
    const r = bee.collisionRadius();
    const obstacles = colliders.filter((b) => !isInside(b, p, r));
    const floorTarget = () => floorAt(p) + size.eyeMin;
    if (floorMin === null) floorMin = floorTarget();
    const fromX = p.x;
    const fromZ = p.z;
    stepUp = -Infinity;
    impact = 0;
    moveAxis('x', velocity.x * dt, obstacles, r, size.radius);
    moveAxis('z', velocity.z * dt, obstacles, r, size.radius);
    moveAxis('y', velocity.y * dt, obstacles, r, size.radius);
    // Escalón chico adelante: sube sola hasta pasar por encima (sin atravesar techos)
    if (stepUp > p.y) moveAxis('y', Math.min(stepUp - p.y, size.climb * STEP_UP_SPEED * dt), obstacles, r, size.radius);

    // Piso mínimo: acompaña el piso de a poco (y empuja hacia arriba al crecer),
    // pero el cuerpo nunca queda dentro del piso
    floorMin += (floorTarget() - floorMin) * (1 - Math.exp(-dt / FLOOR_SMOOTH));
    floorMin = Math.max(floorMin, floorAt(p) + size.radius);
    if (p.y < floorMin) p.y = floorMin;

    Object.assign(flyState, {
      flying: true,
      moved: Math.hypot(p.x - fromX, p.z - fromZ),
      speed: velocity.length(),
      pace: velocity.length() / size.speed, // con el clic derecho llega a 2
      height: p.y - floorAt(p),
      grown: grownOf(size.radius),
    });

    // Choque: si frenó contra algo yendo rápido (y no acaba de chocar), avisa y
    // la cámara se sacude un poco. No quita energía (capítulo 1).
    bumpWait -= dt;
    if (impact > BUMP.min * size.speed && bumpWait <= 0) {
      const strength = Math.min(1, impact / (size.speed * BUMP.full));
      bumpWait = BUMP.wait;
      shake = { t: 0, strength, size: size.radius };
      options.onBump?.(strength);
    }
    if (shake) {
      shake.t += dt;
      const left = 1 - shake.t / BUMP.seconds;
      if (left <= 0) {
        shake = null;
      } else {
        const amount = BUMP.shake * shake.size * shake.strength * left;
        shakeOffset.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * amount);
        camera.position.add(shakeOffset);
      }
    }
  }

  // Vista aérea: el punto que mira no baja del piso ni sale de la ciudad y la playa.
  // Si hay que correrlo, la cámara se corre lo mismo, así no cambia el ángulo.
  const shift = new THREE.Vector3();
  function keepTargetInside() {
    const t = orbit.target;
    shift.set(
      THREE.MathUtils.clamp(t.x, world.minX, world.maxX) - t.x,
      THREE.MathUtils.clamp(t.y, 0, TARGET_MAX_Y) - t.y,
      THREE.MathUtils.clamp(t.z, world.minZ, world.maxZ) - t.z,
    );
    if (shift.lengthSq() === 0) return;
    t.add(shift);
    camera.position.add(shift);
  }

  // Vista aérea: la cámara no puede quedar dentro de un edificio. Se acerca al punto
  // que mira hasta salir de la caja; si el punto también está adentro (o detrás de
  // la caja), sube por encima del techo.
  const toTarget = new THREE.Vector3();
  const inBox = (b, p, margin) => Math.abs(p.x - b.x) < b.w / 2 + margin
    && Math.abs(p.z - b.z) < b.d / 2 + margin
    && p.y > b.y - margin && p.y < b.y + b.h + margin;

  function keepCameraOutside() {
    const p = camera.position;
    const margin = AERIAL_MARGIN;
    const nudge = m(0.05); // un poco más allá del borde, para quedar afuera
    for (let pass = 0; pass < 4; pass++) {
      const box = colliders.find((b) => inBox(b, p, margin));
      if (!box) break;
      toTarget.subVectors(orbit.target, p);
      const distance = toTarget.length();
      toTarget.divideScalar(distance || 1);
      // Dónde sale de la caja el rayo que va de la cámara al punto que mira
      const exit = Math.min(
        ...[['x', box.x, box.w], ['z', box.z, box.d]].map(([axis, center, size]) => {
          const dir = toTarget[axis];
          if (Math.abs(dir) < 1e-6) return Infinity;
          const wall = center + Math.sign(dir) * (size / 2 + margin);
          return (wall - p[axis]) / dir;
        }),
        toTarget.y > 1e-6 ? (box.y + box.h + margin - p.y) / toTarget.y
          : toTarget.y < -1e-6 ? (box.y - margin - p.y) / toTarget.y : Infinity,
      );
      if (exit < distance - m(0.5)) p.addScaledVector(toTarget, exit + nudge);
      else p.y = box.y + box.h + margin + nudge;
    }
    if (p.y < AERIAL_MIN_Y) p.y = AERIAL_MIN_Y;
  }

  function update(dt) {
    if (mode === 'fly') {
      updateFly(dt);
      return;
    }
    Object.assign(flyState, { flying: false, moved: 0, speed: 0, pace: 0 });
    if (blend && blend.t < 1) {
      blend.t = Math.min(1, blend.t + dt / BLEND);
      camera.quaternion.slerpQuaternions(blend.from, blend.to, THREE.MathUtils.smoothstep(blend.t, 0, 1));
    } else {
      blend = null;
      orbit.enabled = true;
      orbit.update();
      keepTargetInside();
      keepCameraOutside();
      camera.lookAt(orbit.target);
    }
  }

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (options.aerial && e.code === TOGGLE_KEY && !e.repeat) {
      if (mode === 'aerial') enterFly();
      else enterAerial();
      options.onChange?.();
    } else if (mode === 'fly' && SIZE_KEYS.has(e.code)) {
      if (!e.repeat && !scene && !paused) options.onShift?.(bee.shift(fits));
    } else if (mode === 'fly' && KEYS[e.code]) {
      e.preventDefault(); // que Espacio o las flechas no hagan cosas del navegador
      pressed.add(e.code);
    }
  });
  addEventListener('keyup', (e) => pressed.delete(e.code));
  addEventListener('blur', () => {
    pressed.clear();
    boosting = false;
  });

  // Clic derecho apretado: acelera. Sin el menú contextual del navegador.
  dom.addEventListener('mousedown', (e) => {
    if (e.button === BOOST_BUTTON && mode === 'fly') boosting = true;
  });
  addEventListener('mouseup', (e) => {
    if (e.button === BOOST_BUTTON) boosting = false;
  });
  dom.addEventListener('contextmenu', (e) => {
    if (mode === 'fly') e.preventDefault();
  });

  // Volando, pide el mouse. Si el navegador lo rechaza (se acaba de apretar Esc),
  // reintenta un rato; se puede seguir con el mouse suelto mientras tanto.
  async function lock() {
    if (mode !== 'fly' || look.isLocked || !dom.requestPointerLock) return;
    const request = ++lockRequest;
    const until = performance.now() + LOCK_PATIENCE;
    do {
      try {
        await dom.requestPointerLock();
      } catch { /* rechazado */ }
      if (document.pointerLockElement === dom) return;
      await wait(200);
    } while (request === lockRequest && mode === 'fly' && performance.now() < until && !document.hidden);
  }
  const cancelLock = () => lockRequest++;

  // (el clic izquierdo captura el mouse; después queda libre para el aguijón)
  dom.addEventListener('click', lock);
  look.addEventListener('lock', () => options.onChange?.());
  look.addEventListener('unlock', () => {
    options.onChange?.();
    // Soltado por Esc. No al pasar a la vista aérea con V, ni al cambiar de
    // ventana (entonces la página no tiene el foco).
    if (mode === 'fly' && document.hasFocus()) options.onEscape?.();
  });

  // Pasa a la vista aérea mirando desde un punto hacia otro (lo usa ?debug&cam=...)
  function lookFrom(position, target) {
    look.enabled = false;
    mode = 'aerial';
    blend = null;
    setLens(AERIAL_LENS);
    camera.position.copy(position);
    orbit.target.copy(target);
    orbit.minDistance = Math.min(MIN_DISTANCE, position.distanceTo(target));
    orbit.update();
  }

  // Escena del guion: la abeja queda quieta y la cámara gira sola hacia target
  // (Vector3) durante seconds; después vuelve el control y se llama a onEnd.
  // El mouse no mueve la cámara mientras tanto. target puede moverse (por
  // ejemplo, la posición de la avispa): la cámara lo sigue.
  // approach (Vector3, opcional): la abeja vuela sola hasta ahí mientras gira
  // (con sus choques de siempre), y se frena al llegar (capítulo 3: hasta la
  // placa de la Recielo)
  function playScene(target, seconds, onEnd, { approach = null } = {}) {
    scene = { target, seconds, t: 0, onEnd, approach };
    look.enabled = false;
    pressed.clear();
    boosting = false;
  }

  // Lleva a la abeja a otro lugar, mirando hacia target, sin envión (capítulo 2:
  // atrapada por la mariposa, o una tubería sin los 8 lirios)
  function teleport(position, target) {
    camera.position.sub(shakeOffset);
    shakeOffset.set(0, 0, 0);
    shake = null;
    camera.position.copy(position);
    camera.lookAt(target);
    velocity.set(0, 0, 0);
    floorMin = null;
    pushHold = 0;
  }

  // Empujón (capítulo 2: un escarabajo): suma esa velocidad (m/s) y la cámara se sacude
  function push(v) {
    velocity.add(v);
    pushHold = 0.3;
    const size = bee.params().radius;
    shake = { t: 0, strength: 1, size };
    bumpWait = BUMP.wait;
  }

  // La lleva algo que se mueve (capítulo 4: el lomo del ciempiés gigante): se
  // corre lo mismo que eso, sin cambiar su velocidad ni hacia dónde mira
  function carry(dx, dy, dz) {
    camera.position.x += dx;
    camera.position.y += dy;
    camera.position.z += dz;
    if (floorMin !== null) floorMin = Math.min(floorMin, camera.position.y);
  }

  function setPaused(on) {
    if (on === paused) return;
    paused = on;
    look.enabled = !on && mode === 'fly' && !scene;
    boosting = false;
  }

  return {
    update, lookFrom, flyState, lock, cancelLock, playScene, fits, setPaused, teleport, push, carry,
    get inScene() { return Boolean(scene); },
    get mode() { return mode; },
    get locked() { return look.isLocked; },
  };
}
