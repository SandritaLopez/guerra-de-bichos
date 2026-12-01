import * as THREE from 'three';
import { BLOCKERS, INNER, TEMPLE, hitBlocker, segmentBlocked, inOpen } from './templo-plano.js';

// Mariposa gigante del capítulo 2: persigue a la abeja por el templo.
//
// createButterflyBrain: lo que hace (sin Three.js: se prueba en Node).
// createButterfly: cómo se ve (alas que aletean, sombra en el piso y polen
// pegado).
//
// Modos:
// - hidden: todavía no apareció
// - intro: la escena en que aparece (se acerca despacio, no atrapa)
// - chase: persigue a la abeja. Gira despacio (turn): si la abeja dobla detrás
//   de una columna, la mariposa sigue de largo y choca
// - flyby: una pasada por delante de la abeja, más rápida (para que se note que
//   la persigue, aunque no la vea)
// - dizzy: mareada, después de chocar contra una columna o de perder de vista a
//   la abeja. Ahí el polen la pega al piso
// - stuck: pegada al piso con polen
// - frozen: congelada por el canto de aves
// - wait: recién reaparecida, espera un momento antes de volver a perseguir

export const BUTTERFLY = {
  speed: 6, // m/s: la abeja gigante va a 7 (14 acelerando); la chiquita, a 1,5
  openFactor: 1.5, // en los patios abiertos, más rápida (9 m/s): la abeja queda expuesta
  turn: 1.6, // rad/s
  radius: 1.2, // cuerpo, para chocar con columnas y palmeras
  catch: 1.4, // atrapa a la abeja si la distancia es menor que esto más medio cuerpo de la abeja
  dizzy: 4, // s
  stuck: 8, // s pegada al piso
  slow: 3, // s frenada (si el polen le pega sin estar mareada)
  slowFactor: 0.5,
  lost: 1.5, // s sin ver a la abeja hasta marearse
  minHeight: 0.8, // sobre el piso
  maxHeight: 13, // por debajo de los capiteles
  flybyEvery: [14, 20], // s entre pasadas
  flybyRange: [6, 25], // a qué distancia de la abeja puede hacer una pasada
  flybyAhead: 7, // m por delante de la abeja
  flybySide: 3, // m al costado (así no la atrapa al pasar)
  flybySpeed: 1.6, // veces la velocidad normal
  flybyTime: 3, // s como máximo
  wait: 3, // s al reaparecer
  introSpeed: 2.5,
  introStop: 9, // en la escena se acerca hasta acá
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const length3 = (v) => Math.hypot(v.x, v.y, v.z);
const normalize = (v) => {
  const l = length3(v) || 1;
  v.x /= l; v.y /= l; v.z /= l;
  return v;
};

// blockers: círculos que chocan y tapan la vista; bounds: el salón; floorY;
// random: para las pasadas (Math.random, o uno con semilla para probar);
// open(x, z): si ahí es un patio abierto (va más rápido)
export function createButterflyBrain({
  blockers = BLOCKERS, bounds = INNER, floorY = TEMPLE.floorY, random = Math.random, params = BUTTERFLY, open = inOpen,
} = {}) {
  const B = params;
  const pos = { x: 0, y: 0, z: 0 };
  const dir = { x: 0, y: 0, z: 1 };
  let mode = 'hidden';
  let timer = 0;
  let slowFor = 0;
  let lostFor = 0;
  let resume = 'chase'; // a qué modo vuelve después de congelarse
  let flybyTarget = null;
  // Buscándola (con B.search: la Reina del capítulo 4): la abeja se volvió
  // invisible con una hoja. Va hacia donde la vio por última vez y da vueltas ahí.
  const lastSeen = { x: 0, y: 0, z: 0 };
  let searchAngle = 0;
  const between = ([a, b]) => a + (b - a) * random();
  let flybyIn = between(B.flybyEvery);

  // Gira dir hacia target, a lo sumo rate·dt radianes
  function steer(target, dt, rate = B.turn) {
    const want = normalize({ x: target.x - pos.x, y: target.y - pos.y, z: target.z - pos.z });
    const dot = clamp(dir.x * want.x + dir.y * want.y + dir.z * want.z, -1, 1);
    const angle = Math.acos(dot);
    if (angle < 1e-4) return;
    if (dot < -0.999) { // justo de espaldas: empieza a girar hacia un costado
      want.x += dir.z * 0.3;
      want.z -= dir.x * 0.3;
      normalize(want);
    }
    const t = Math.min(1, (rate * dt) / angle);
    dir.x += (want.x - dir.x) * t;
    dir.y += (want.y - dir.y) * t;
    dir.z += (want.z - dir.z) * t;
    normalize(dir);
  }

  // Avanza y se queda dentro del salón (en los muros rebota, sin marearse)
  function move(speed, dt) {
    pos.x += dir.x * speed * dt;
    pos.y += dir.y * speed * dt;
    pos.z += dir.z * speed * dt;
    pos.y = clamp(pos.y, floorY + B.minHeight, floorY + B.maxHeight);
    const r = B.radius;
    if (pos.x < bounds.x0 + r || pos.x > bounds.x1 - r) {
      pos.x = clamp(pos.x, bounds.x0 + r, bounds.x1 - r);
      dir.x = -dir.x * 0.5;
      normalize(dir);
    }
    if (pos.z < bounds.z0 + r || pos.z > bounds.z1 - r) {
      pos.z = clamp(pos.z, bounds.z0 + r, bounds.z1 - r);
      dir.z = -dir.z * 0.5;
      normalize(dir);
    }
  }

  // Bichos que se mueven (los escarabajos) en este cuadro: [{ x, z, r, top }]
  let moving = [];
  // Si quedó dentro de una columna, una palmera o un escarabajo (volando más
  // bajo que su lomo), la saca hacia afuera. Devuelve con qué chocó.
  function collide() {
    const b = hitBlocker(pos, B.radius, blockers)
      ?? moving.find((d) => pos.y < d.top + B.radius && Math.hypot(pos.x - d.x, pos.z - d.z) < d.r + B.radius)
      ?? null;
    if (!b) return null;
    const dx = pos.x - b.x;
    const dz = pos.z - b.z;
    const d = Math.hypot(dx, dz) || 1;
    pos.x = b.x + (dx / d) * (b.r + B.radius + 0.05);
    pos.z = b.z + (dz / d) * (b.r + B.radius + 0.05);
    return { b, nx: dx / d, nz: dz / d };
  }

  function getDizzy(hit) {
    mode = 'dizzy';
    timer = B.dizzy;
    lostFor = 0;
    if (hit) { // rebota
      dir.x = hit.nx;
      dir.y = 0;
      dir.z = hit.nz;
    }
  }

  // bee: { x, y, z, fx, fz (hacia dónde mira, en el plano), r (medio cuerpo),
  // invisible (con una hoja: solo cuenta si params.search) }
  // others: escarabajos, [{ x, z, r, top }]: choca con ellos como con una columna
  // Devuelve los eventos del cuadro: 'crash', 'lost', 'found', 'recovered', 'flyby', 'caught'
  function update(dt, bee, others = []) {
    moving = others;
    const events = [];
    if (mode === 'hidden') return events;
    slowFor = Math.max(0, slowFor - dt);
    const toBee = { x: bee.x - pos.x, y: bee.y - pos.y, z: bee.z - pos.z };
    const distance = length3(toBee);

    if (mode === 'intro') {
      steer(bee, dt, B.turn * 2);
      move(distance > B.introStop ? B.introSpeed : 0.4, dt);
      collide();
      return events;
    }
    if (mode === 'wait' || mode === 'frozen') {
      timer -= dt;
      if (timer <= 0) mode = mode === 'frozen' ? resume : 'chase';
      return events;
    }
    if (mode === 'dizzy') {
      // Da vueltas en el lugar y baja un poco
      timer -= dt;
      const a = 3 * dt;
      const x = dir.x * Math.cos(a) - dir.z * Math.sin(a);
      dir.z = dir.x * Math.sin(a) + dir.z * Math.cos(a);
      dir.x = x;
      dir.y = 0;
      normalize(dir);
      pos.y = Math.max(floorY + B.minHeight + 0.5, pos.y - 0.4 * dt);
      move(0.8, dt);
      collide();
      if (timer <= 0) {
        mode = 'chase';
        flybyIn = between(B.flybyEvery);
        events.push('recovered');
      }
      return events;
    }
    if (mode === 'stuck') {
      timer -= dt;
      pos.y = Math.max(floorY + 0.35, pos.y - 4 * dt);
      if (timer <= 0) {
        mode = 'chase';
        lostFor = 0;
        events.push('recovered');
      }
      return events;
    }

    // Con una hoja, la abeja es invisible: pierde el rastro y la busca, sin atacarla
    if (B.search && bee.invisible && (mode === 'chase' || mode === 'flyby')) {
      mode = 'search';
      lastSeen.x = bee.x; lastSeen.y = bee.y; lastSeen.z = bee.z;
      searchAngle = Math.atan2(pos.z - lastSeen.z, pos.x - lastSeen.x);
      events.push('lost');
    }
    if (mode === 'search') {
      if (!bee.invisible) { // se terminó la hoja: la vuelve a ver y la persigue
        mode = 'chase';
        lostFor = 0;
        flybyIn = between(B.flybyEvery);
        events.push('found');
        return events;
      }
      const S = B.search;
      const toLast = Math.hypot(lastSeen.x - pos.x, lastSeen.z - pos.z);
      let target = lastSeen;
      if (toLast < S.radius * 1.5) {
        // Ya llegó: da vueltas alrededor de ese lugar
        searchAngle += (S.speed * B.speed * dt) / S.radius;
        target = { x: lastSeen.x + Math.cos(searchAngle) * S.radius, y: lastSeen.y + 1, z: lastSeen.z + Math.sin(searchAngle) * S.radius };
      }
      steer(target, dt, B.turn * 1.5);
      move(B.speed * S.speed * (slowFor > 0 ? B.slowFactor : 1), dt);
      // (buscando, si roza algo no se marea: solo se aparta)
      collide();
      return events;
    }

    // chase o flyby
    let target = bee;
    let speed = B.speed * (slowFor > 0 ? B.slowFactor : 1) * (open(pos.x, pos.z) ? B.openFactor : 1);
    let rate = B.turn;
    if (mode === 'flyby') {
      timer -= dt;
      target = flybyTarget;
      speed *= B.flybySpeed;
      rate *= 1.5;
      const left = Math.hypot(target.x - pos.x, target.z - pos.z);
      if (left < 2.5 || timer <= 0) {
        mode = 'chase';
        flybyIn = between(B.flybyEvery);
      }
    } else {
      // ¿Una pasada? Si está a media distancia y la abeja no la está mirando
      flybyIn -= dt;
      const seen = distance > 0 && (-toBee.x * bee.fx - toBee.z * bee.fz) / Math.hypot(toBee.x, toBee.z) > 0.34;
      if (flybyIn <= 0 && distance > B.flybyRange[0] && distance < B.flybyRange[1] && !seen) {
        const side = random() < 0.5 ? -1 : 1;
        flybyTarget = {
          x: clamp(bee.x + bee.fx * B.flybyAhead - bee.fz * B.flybySide * side, bounds.x0 + 2, bounds.x1 - 2),
          y: bee.y + 0.5,
          z: clamp(bee.z + bee.fz * B.flybyAhead + bee.fx * B.flybySide * side, bounds.z0 + 2, bounds.z1 - 2),
        };
        mode = 'flyby';
        timer = B.flybyTime;
        events.push('flyby');
      }
    }
    steer(target, dt, rate);
    move(speed, dt);
    const hit = collide();
    if (hit) {
      getDizzy(hit);
      events.push('crash');
      return events;
    }
    if (mode === 'chase') {
      // Si una columna le tapa la abeja un rato, la pierde y se marea
      lostFor = segmentBlocked(pos, bee, blockers) ? lostFor + dt : 0;
      if (lostFor >= B.lost) {
        getDizzy(null);
        events.push('lost');
        return events;
      }
      if (distance < B.catch + bee.r * 0.5) {
        mode = 'wait';
        timer = B.wait;
        events.push('caught');
      }
    }
    return events;
  }

  return {
    update,
    /** Aparece en p, mirando hacia d (la escena). */
    appear(p, d = dir) {
      Object.assign(pos, p);
      Object.assign(dir, d);
      normalize(dir);
      mode = 'intro';
    },
    startChase() {
      mode = 'chase';
      lostFor = 0;
      flybyIn = between(B.flybyEvery);
    },
    /** Reaparece en p y espera un momento. */
    respawn(p) {
      Object.assign(pos, p);
      mode = 'wait';
      timer = B.wait;
      lostFor = 0;
      slowFor = 0;
    },
    /** Le pegó el polen: mareada, queda pegada al piso; si no, solo se frena. */
    hitByPollen() {
      if (mode === 'hidden') return null;
      if (mode === 'dizzy' || mode === 'stuck') {
        mode = 'stuck';
        timer = B.stuck;
        return 'stuck';
      }
      slowFor = B.slow;
      return 'slowed';
    },
    /** Canto de aves: congelada unos segundos. */
    freeze(seconds) {
      if (mode === 'hidden' || mode === 'stuck') return false;
      if (mode !== 'frozen') resume = mode === 'intro' ? 'intro' : 'chase'; // (si buscaba, vuelve a perseguir: si sigue invisible, otra vez busca)
      mode = 'frozen';
      timer = seconds;
      return true;
    },
    pos,
    dir,
    get mode() { return mode; },
    get slowed() { return slowFor > 0; },
    get active() { return mode !== 'hidden'; },
  };
}

// --- Cómo se ve ---------------------------------------------------------------------

const WING = { span: 2.3 }; // de punta a cuerpo (4,6 m de punta a punta)

// Alas: violeta y fucsia hacia el borde naranja, con borde negro, manchas
// blancas y ojos turquesa (las flores experimentales del jardín)
function wingTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(0, 128, 10, 0, 128, 250);
  g.addColorStop(0, '#3a1d5c');
  g.addColorStop(0.35, '#8e2f9e');
  g.addColorStop(0.7, '#e0559a');
  g.addColorStop(0.9, '#f39a3c');
  g.addColorStop(1, '#1a1015');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(20,10,20,0.8)';
  ctx.lineWidth = 3;
  for (let k = 0; k < 6; k++) { // venas
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.quadraticCurveTo(120, 128 + (k - 2.5) * 30, 250, 128 + (k - 2.5) * 50);
    ctx.stroke();
  }
  for (const [x, y, r] of [[170, 80, 22], [175, 180, 18]]) { // ojos
    ctx.fillStyle = '#111';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#39c2c9';
    ctx.beginPath(); ctx.arc(x, y, r * 0.7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(x - r * 0.2, y - r * 0.2, r * 0.25, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (let k = 0; k < 9; k++) {
    ctx.beginPath();
    ctx.arc(228 + Math.sin(k) * 6, 30 + k * 24, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Ala derecha (hacia +x), acostada en el plano xz, con el frente hacia +z
function wingGeometry(front) {
  const s = new THREE.Shape();
  const S = WING.span;
  if (front) {
    s.moveTo(0, 0.1);
    s.bezierCurveTo(S * 0.4, 0.9, S * 0.95, 1.1, S, 0.6);
    s.bezierCurveTo(S * 1.02, 0.2, S * 0.7, -0.1, 0, -0.15);
  } else {
    s.moveTo(0, -0.1);
    s.bezierCurveTo(S * 0.6, -0.1, S * 0.85, -0.5, S * 0.7, -1.1);
    s.bezierCurveTo(S * 0.5, -1.5, S * 0.15, -1.0, 0, -0.45);
  }
  const g = new THREE.ShapeGeometry(s, 12);
  // UV: de 0 a 1 en la caja del ala (la textura va del cuerpo al borde)
  g.computeBoundingBox();
  const { min, max } = g.boundingBox;
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) - min.x) / (max.x - min.x), 0.05 + 0.9 * ((pos.getY(i) - min.y) / (max.y - min.y)));
  }
  return g.rotateX(Math.PI / 2); // (x, y) → (x, 0, y): acostada, el frente hacia +z
}

function shadowTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// Devuelve { group, shadow, update(dt, brain), flapRate }
export function createButterfly({ floorY = TEMPLE.floorY } = {}) {
  const group = new THREE.Group();
  group.name = 'mariposa gigante';
  const body = new THREE.Group();
  group.add(body);
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b1f1a });
  const parts = [
    new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1.3, 4, 8).rotateX(Math.PI / 2).translate(0, 0, -0.35), dark),
    new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8).scale(1, 0.9, 1.2).translate(0, 0, 0.45), dark),
    new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8).translate(0, 0.05, 0.85), dark),
  ];
  for (const side of [-1, 1]) {
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.9, 4).translate(0, 0.45, 0).rotateX(0.9).rotateZ(side * 0.35).translate(side * 0.07, 0.15, 0.95), dark);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), dark);
    tip.position.set(side * 0.07 + side * 0.28, 0.15 + 0.5, 0.95 + 0.7);
    parts.push(antenna, tip);
  }
  for (const p of parts) { p.castShadow = false; body.add(p); }

  const wingMat = new THREE.MeshLambertMaterial({
    map: wingTexture(), side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.25,
  });
  wingMat.emissiveMap = wingMat.map;
  const front = wingGeometry(true);
  const back = wingGeometry(false);
  const blobMat = new THREE.MeshLambertMaterial({ color: 0xffb627, emissive: 0x7a4a00 });
  const blobs = [];
  const wings = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    for (const g of [front, back]) {
      const mesh = new THREE.Mesh(g, wingMat);
      mesh.scale.x = side;
      pivot.add(mesh);
    }
    // Polen pegado (se ve cuando la frenaron o la pegaron)
    for (let k = 0; k < 3; k++) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(0.12 + k * 0.03, 6, 4).scale(1, 0.4, 1), blobMat);
      blob.position.set(side * (0.6 + k * 0.5), 0.03, 0.3 - k * 0.35);
      blob.visible = false;
      pivot.add(blob);
      blobs.push(blob);
    }
    body.add(pivot);
    return { pivot, side };
  });

  // Sombra en el piso: una mancha suave que crece y se aclara con la altura
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.5, 3.2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: shadowTexture(), color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
  );
  shadow.name = 'sombra de la mariposa';
  shadow.renderOrder = 1;

  let phase = 0;
  let flapRate = 0;
  const target = new THREE.Vector3();
  const RATES = { intro: 2, chase: 2.4, flyby: 3.6, wait: 1.4, dizzy: 1, frozen: 0, stuck: 0, hidden: 0 };

  function update(dt, brain) {
    const visible = brain.active;
    group.visible = visible;
    shadow.visible = visible;
    if (!visible) { flapRate = 0; return; }
    const { mode } = brain;
    flapRate = RATES[mode] ?? 2;
    phase += dt * flapRate * Math.PI * 2;
    group.position.set(brain.pos.x, brain.pos.y + (flapRate ? Math.sin(phase) * 0.15 : 0), brain.pos.z);
    target.set(brain.pos.x + brain.dir.x, brain.pos.y + brain.dir.y * 0.5, brain.pos.z + brain.dir.z);
    group.lookAt(target);
    // Alas: arriba y abajo; quieta y abierta si está pegada; arriba y cerrada si
    // está congelada. Mareada, se tambalea.
    let angle = 0.25 + 0.85 * Math.sin(phase);
    if (mode === 'stuck') angle = -0.05;
    if (mode === 'frozen') angle = 1.25;
    for (const w of wings) w.pivot.rotation.z = w.side * angle;
    body.rotation.z = mode === 'dizzy' ? Math.sin(phase * 2.3) * 0.5 : 0;
    const sticky = mode === 'stuck' || brain.slowed;
    for (const b of blobs) b.visible = sticky;
    // Sombra
    const height = Math.max(0, brain.pos.y - floorY);
    shadow.position.set(brain.pos.x, floorY + 0.03, brain.pos.z);
    shadow.rotation.y = Math.atan2(brain.dir.x, brain.dir.z);
    shadow.scale.setScalar(1 + height * 0.1);
    shadow.material.opacity = 0.6 * clamp(1 - (height - 1) / 14, 0.15, 1);
  }

  return { group, shadow, update, get flapRate() { return flapRate; } };
}
