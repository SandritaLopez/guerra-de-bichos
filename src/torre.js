import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createButterflyBrain } from './mariposa.js';
import { createLilies } from './lirios.js';
import { LILIES } from './templo-plano.js';
import { QUEEN, SLEEPER, SLEEPER_LEAVE, DOME, planTerrace, sleeperLeavePath } from './capitulo4.js';
import { createSleepingBug, BEETLE_SIZE } from './bichos.js';
import { piece, waspGeometry, createBugMaterial, createBugMesh, writePose } from './enjambre.js';
import { createBeacon } from './baliza.js';
import { createGlows } from './halos.js';

// La terraza de la torre de la Reina Avispa (capítulo 4): ocupa toda la planta
// de la torre, con baranda baja. Tiene una antena alta, un tanque de agua, una
// maceta con un Lirio Lazo robado, que recarga el polen, y, en la esquina
// suroeste, una cúpula de panal de avispa semitransparente con la Flor Recielo
// adentro. Su única entrada, chiquita, la tapa el bicho dormido. La Recielo
// brilla verde celeste y su rayo sale a través de la cúpula: se ve desde toda la
// ciudad. Y la Reina, que persigue a la abeja por la terraza: el cerebro es el
// de la mariposa del capítulo 2 (mariposa.js), con los números de la Reina
// (capitulo4.js). Dónde va cada cosa lo dice planTerrace (capitulo4.js), que se
// prueba en Node.

const RECIELO = 0x7fffe0;

// Halos (halos.js): se reexportan para juego4.js
export { createGlows };

// Recielo: siete pétalos verde celeste que brillan alrededor de un centro claro
function recieloGeometry() {
  const parts = [piece(new THREE.CylinderGeometry(0.03, 0.04, 0.45, 5).translate(0, 0.22, 0), 0x3f8a5c)];
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2;
    parts.push(piece(new THREE.SphereGeometry(1, 6, 4).scale(0.07, 0.02, 0.17).translate(0, 0, 0.15).rotateX(-0.5).rotateY(a).translate(0, 0.48, 0), RECIELO, { glow: 1.4 }));
  }
  parts.push(piece(new THREE.SphereGeometry(0.06, 6, 4).translate(0, 0.5, 0), 0xf5fff9, { glow: 1.6 }));
  return mergeGeometries(parts);
}

// Panal de avispa semitransparente: celdas hexagonales (de cell m) sobre la
// media esfera, con bordes de cera más oscuros y opacos y el centro de cada
// celda casi transparente, iluminado desde adentro por la Recielo. Sin texturas:
// las celdas se calculan en la placa de video.
// hole: { w, h }: el hueco de la entrada, del lado norte (+z), al ras del piso
// (un arco: recto hasta h − w/2 y redondo arriba): ahí no se dibuja.
function createHoneycombMaterial({ center, radius, cell = 0.42, hole = { w: 0, h: 0 } }) {
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uCenter: { value: new THREE.Vector3(center.x, center.y, center.z) },
      uRadius: { value: radius }, uCell: { value: cell }, uTime: { value: 0 },
      uHole: { value: new THREE.Vector2(hole.w / 2, hole.h) },
      uWax: { value: new THREE.Color(0xc98a2a) }, uEdge: { value: new THREE.Color(0x5a3a12) }, uGlow: { value: new THREE.Color(RECIELO) },
    }]),
    fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      varying float vDepth;
      #include <fog_pars_vertex>
      void main() {
        vLocal = position;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vDepth = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uRadius;
      uniform float uCell;
      uniform float uTime;
      uniform vec3 uWax;
      uniform vec3 uEdge;
      uniform vec3 uGlow;
      uniform vec2 uHole;
      varying vec3 vLocal;
      varying float vDepth;
      #include <fog_pars_fragment>
      float hexLen(vec2 p) { p = abs(p); return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x); }
      void main() {
        // La entrada: un hueco de verdad
        float hr = uHole.x;
        if (vLocal.z > 0.0 && abs(vLocal.x) < hr
          && (vLocal.y < uHole.y - hr || length(vec2(vLocal.x, vLocal.y - (uHole.y - hr))) < hr)) discard;
        // Coordenadas sobre la esfera: a lo largo del ecuador y desde la base hacia arriba (en m)
        float around = atan(vLocal.z, vLocal.x) * uRadius;
        float up = asin(clamp(vLocal.y / uRadius, 0.0, 1.0)) * uRadius;
        vec2 uv = vec2(around, up) / uCell;
        vec2 r = vec2(1.0, 1.7320508);
        vec2 h = r * 0.5;
        vec2 a = mod(uv, r) - h;
        vec2 b = mod(uv - h, r) - h;
        vec2 g = dot(a, a) < dot(b, b) ? a : b;
        float inside = smoothstep(0.04, 0.1, 0.5 - hexLen(g)); // 0 en el borde de la celda, 1 en el centro
        // Más luz abajo, cerca de la flor; late con la Recielo
        float glow = (0.55 + 0.45 * (1.0 - vLocal.y / uRadius)) * (0.9 + 0.1 * sin(uTime * 2.2));
        vec3 color = mix(uEdge, uWax * 1.2, inside) + uGlow * glow * mix(0.18, 0.4, inside);
        float alpha = mix(0.88, 0.22, inside);
        gl_FragColor = vec4(color, alpha);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  return material;
}

/**
 * building: la torre de la Reina (de city.buildings). Devuelve la terraza con
 * sus cosas, la Reina y lo que pasa al final.
 */
export function createQueenTower(building) {
  const sleeperSize = { length: BEETLE_SIZE.length * SLEEPER.scale, across: BEETLE_SIZE.across * SLEEPER.scale, height: BEETLE_SIZE.height * SLEEPER.scale };
  const plan = planTerrace(building, sleeperSize);
  const { top, rect: { x0, x1, z0, z1 }, dome } = plan;
  const { x: cx, z: cz } = plan.flower; // (la Recielo, en el medio de la cúpula)
  const group = new THREE.Group();
  group.name = 'terraza de la Reina';
  // Las cajas de choque son las del plan (sin el dormilón, que va aparte); las
  // de la cúpula se sacan al romperse
  const colliders = plan.colliders.map(({ part, ...c }) => c);
  const domeColliders = colliders.filter((c, k) => plan.colliders[k].part === 'cupula');
  const stone = new THREE.MeshLambertMaterial({ color: 0x8b8a86 });
  const metal = new THREE.MeshLambertMaterial({ color: 0x5b6168 });
  const box = (w, h, d, x, y, z, mat = stone) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y + h / 2, z);
    group.add(mesh);
    return mesh;
  };
  const drawPart = (part, mat) => {
    for (const c of plan.colliders.filter((k) => k.part === part)) box(c.w, c.h, c.d, c.x, c.y, c.z, mat);
  };

  // Baranda baja alrededor
  drawPart('baranda', stone);

  // La cúpula de panal: media esfera semitransparente, con celdas hexagonales,
  // y la entrada chiquita al ras del piso, del lado norte: un hueco de verdad en
  // el panal (el dibujo de la cúpula se corta ahí), con una boca de cera en arco
  // que entra como un túnel corto, oscuro, y el brillo de la Recielo asomando
  // desde adentro (como la boca de las tuberías)
  const e = dome.entrance;
  const RIM = 0.12; // ancho del borde de cera
  const honeycomb = createHoneycombMaterial({
    center: { x: dome.x, y: top, z: dome.z }, radius: dome.radius,
    hole: { w: e.w + RIM * 2 - 0.04, h: e.h + RIM - 0.02 },
  });
  const shell = new THREE.Mesh(new THREE.SphereGeometry(dome.radius, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), honeycomb);
  shell.position.set(dome.x, top, dome.z);
  shell.renderOrder = 3;
  group.add(shell);
  // La boca: una banda en arco (por fuera, la medida del hueco más el borde; por
  // dentro, la entrada), de 0,6 m de fondo, que atraviesa la pared del panal
  const DEPTH = 0.6;
  const band = new THREE.Shape();
  const ro = e.w / 2 + RIM;
  const ri = e.w / 2;
  band.moveTo(-ro, 0);
  band.lineTo(-ro, e.h - ri);
  band.absarc(0, e.h - ri, ro, Math.PI, 0, true);
  band.lineTo(ro, 0);
  band.lineTo(ri, 0);
  band.lineTo(ri, e.h - ri);
  band.absarc(0, e.h - ri, ri, 0, Math.PI, false);
  band.lineTo(-ri, 0);
  band.lineTo(-ro, 0);
  const waxRim = new THREE.MeshLambertMaterial({ color: 0x9a6a26, emissive: 0x3a2408 });
  const waxTunnel = new THREE.MeshLambertMaterial({ color: 0x2a1a0c, side: THREE.DoubleSide }); // (adentro, oscuro)
  const collar = new THREE.Mesh(new THREE.ExtrudeGeometry(band, { depth: DEPTH, bevelEnabled: false, curveSegments: 8 }), [waxRim, waxTunnel]);
  collar.position.set(e.x, top, e.z + 0.12 - DEPTH);
  group.add(collar);
  // El piso del túnel, oscuro, y el brillo turquesa de la Recielo al fondo
  const tunnelFloor = new THREE.Mesh(new THREE.PlaneGeometry(e.w, DEPTH).rotateX(-Math.PI / 2), waxTunnel);
  tunnelFloor.position.set(e.x, top + 0.01, e.z + 0.12 - DEPTH / 2);
  group.add(tunnelFloor);
  const peek = createGlows([{ x: e.x, y: top + e.h * 0.45, z: e.z - DEPTH }], { color: RECIELO, size: 1.3, strength: 0.75, blink: 0.25, fogKeep: 0.8 });
  group.add(peek.mesh);

  // Antena alta: base, mástil, travesaños y una luz roja arriba
  const { antenna } = plan;
  box(1.4, 1.2, 1.4, antenna.x, top, antenna.z, metal);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.3, antenna.h, 6), metal);
  mast.position.set(antenna.x, top + 1.2 + antenna.h / 2, antenna.z);
  group.add(mast);
  for (let k = 1; k <= 3; k++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(2.4 - k * 0.4, 0.1, 0.1), metal);
    bar.position.set(antenna.x, top + 1.2 + k * 3.4, antenna.z);
    bar.rotation.y = k * 0.6;
    group.add(bar);
  }

  // Tanque de agua sobre cuatro patas
  const { tank } = plan;
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) box(0.25, 1.6, 0.25, tank.x + sx * 1.1, top, tank.z + sz * 1.1, metal);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(tank.r, tank.r, 3, 12), new THREE.MeshLambertMaterial({ color: 0x3d6fa8 }));
  drum.position.set(tank.x, top + 1.6 + 1.5, tank.z);
  group.add(drum);

  // La Recielo, en el piso, en el medio de la cúpula (agrandada, para que se vea
  // desde afuera). Un montoncito de tierra debajo.
  const soil = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.35, 1), new THREE.MeshLambertMaterial({ color: 0x4a3626 }));
  soil.position.set(cx, top, cz);
  group.add(soil);
  const flowerY = top + 0.1;
  const F = DOME.flowerScale;
  const { material: glowMaterial, uniforms: glowUniforms } = createBugMaterial();
  const flower = createBugMesh(recieloGeometry(), glowMaterial, 1, { rate: 0.5 });
  flower.anim[1] = 0;
  flower.anim[2] = 0.4;
  writePose(flower.mesh.instanceMatrix.array, 0, cx, flowerY, cz, 0, 0, 1, 0, 1, 0, F);
  group.add(flower.mesh);
  const bloomY = flowerY + 0.5 * F; // (el centro de la flor)
  // La luz verde celeste: una luz de verdad en la terraza, un halo y una columna
  // que sale a través de la cúpula y se ve desde toda la ciudad (la baliza del capítulo)
  const light = new THREE.PointLight(RECIELO, 40, 28, 2);
  light.position.set(cx, bloomY + 0.3, cz);
  group.add(light);
  const halo = createGlows([{ x: cx, y: bloomY, z: cz }], { color: RECIELO, size: 6, strength: 0.9, fogKeep: 0.9 });
  group.add(halo.mesh);
  const beam = createBeacon({ color: RECIELO, radius: 1.1, height: 150, strength: 0.5, pulse: 3, pulseDepth: 0.2, near: 5 });
  beam.set({ x: cx, y: bloomY, z: cz });
  group.add(beam.mesh);

  // Maceta con un Lirio Lazo robado (recarga el polen)
  const pot = plan.pot;
  box(1.1, 0.55, 1.1, pot.x, top, pot.z, new THREE.MeshLambertMaterial({ color: 0x9c5a3c }));
  // (con los destellos dorados de todos los Lirios Lazo, lirios.js, mientras
  // tiene polen: así no se confunde con la Recielo)
  const lily = createLilies([{ x: pot.x, z: pot.z, color: LILIES[0].color, tip: LILIES[0].tip, number: LILIES[0].number }], top + 0.55);
  group.add(lily.group);
  const setLilyReady = (ready) => lily.setReady(0, ready);

  // El bicho dormido (el tierno del capítulo 1, más grande): echado de costado
  // delante de la entrada de la cúpula, tapándola. Con el canto de aves se asusta
  // y se corre, y deja la entrada libre.
  const { at: sleeperAt, facing: sleeperFacing, away, blocker: sleeperBlocker } = plan.sleeper;
  const sleeper = createSleepingBug(sleeperAt, top, sleeperFacing, { scale: SLEEPER.scale, scaredTo: away });
  group.add(sleeper.group);
  colliders.push(sleeper.collider);

  // La Reina Avispa: tres veces más grande que una avispa (choca con la antena,
  // el tanque, la cúpula y el dormilón)
  const queenBrain = createButterflyBrain({ blockers: plan.blockers, bounds: plan.bounds, floorY: top, params: QUEEN, open: () => false });
  const { material: queenMaterial, uniforms: queenUniforms } = createBugMaterial({ amp: 0.6 });
  const queen = createBugMesh(waspGeometry(7.8, true), queenMaterial, 1, { rate: 22 });
  queen.mesh.name = 'Reina Avispa';
  group.add(queen.mesh);
  // Polen pegado en las alas (cuando la frenaron o la pegaron)
  const blobMat = new THREE.MeshLambertMaterial({ color: 0xffb627, emissive: 0x7a4a00 });
  const blobs = new THREE.Group();
  for (let k = 0; k < 6; k++) {
    const blob = new THREE.Mesh(new THREE.SphereGeometry(0.28 + (k % 3) * 0.08, 6, 4).scale(1, 0.45, 1), blobMat);
    blob.position.set((k < 3 ? -1 : 1) * (1.2 + (k % 3) * 0.9), 2.95, -0.6 - (k % 3) * 0.3);
    blobs.add(blob);
  }
  blobs.visible = false;
  group.add(blobs);
  const queenPose = new THREE.Object3D();

  // Al final: la cúpula se rompe en pedazos de panal (grupitos de celdas que
  // saltan hacia afuera y caen), la Recielo brilla y una onda de luz se extiende
  // por la ciudad
  const pieceMaterial = new THREE.MeshLambertMaterial({ color: 0xc98a2a, emissive: 0x4a2c08, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const shards = Array.from({ length: 70 }, (_, k) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.22 + (k % 3) * 0.12, 0.22 + (k % 3) * 0.12, 0.06, 6), pieceMaterial);
    mesh.visible = false;
    group.add(mesh);
    return { mesh, v: new THREE.Vector3(), spin: new THREE.Vector3() };
  });
  const wave = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.MeshBasicMaterial({
    color: RECIELO, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  wave.position.set(cx, bloomY, cz);
  wave.visible = false;
  wave.renderOrder = 5;
  group.add(wave);

  // En el final, el dormilón se va: hasta el borde norte, baja por la fachada,
  // se aleja y se mete bajo tierra (sleeperLeavePath, capitulo4.js)
  let leaving = null; // { path, s }
  const leavePoint = {};
  const leaveBasis = new THREE.Matrix4();
  const leaveTurn = new THREE.Quaternion();
  const fwd = new THREE.Vector3();
  const upv = new THREE.Vector3();
  const right = new THREE.Vector3();
  function moveSleeperOut(dt) {
    const g = sleeper.group;
    if (!g.visible) return;
    leaving.s += SLEEPER_LEAVE.speed * dt;
    const p = leaving.path.sample(leaving.s, leavePoint);
    g.position.set(p.x, p.y, p.z);
    // Mira hacia donde va, con la espalda hacia afuera (gira de a poco)
    fwd.set(p.fx, p.fy, p.fz).normalize();
    upv.set(p.ux, p.uy, p.uz);
    upv.addScaledVector(fwd, -upv.dot(fwd)).normalize();
    right.crossVectors(upv, fwd);
    leaveTurn.setFromRotationMatrix(leaveBasis.makeBasis(right, upv, fwd));
    g.quaternion.slerp(leaveTurn, 1 - Math.exp(-8 * dt));
    // Al final se hunde y se achica hasta desaparecer
    const left = leaving.path.length - leaving.s;
    g.scale.setScalar(SLEEPER.scale * THREE.MathUtils.clamp(left / SLEEPER_LEAVE.sink, 0, 1));
    if (left <= 0) g.visible = false;
  }

  let time = 0;
  let broken = -1; // s desde que se rompió la cúpula (−1: entera)
  let queenAway = -1; // s desde que la Reina se va (el final)

  function drawQueen(dt) {
    queenUniforms.uTime.value = time;
    const b = queenBrain;
    const away = queenAway >= 0;
    const visible = b.active || away;
    if (!visible) {
      writePose(queen.mesh.instanceMatrix.array, 0, 0, -1000, 0, 0, 0, 1, 0, 1, 0, 0);
      queen.mesh.instanceMatrix.needsUpdate = true;
      blobs.visible = false;
      return;
    }
    if (away) {
      // Se va hacia el horizonte, con las demás avispas
      queenAway += dt;
      b.pos.x += -0.6 * 12 * dt;
      b.pos.z += 0.8 * 12 * dt;
      b.pos.y += 3 * dt;
      b.dir.x = -0.6; b.dir.y = 0.1; b.dir.z = 0.8;
    }
    const mode = away ? 'chase' : b.mode;
    const wobble = mode === 'dizzy' ? Math.sin(time * 7) * 0.45 : 0;
    let fx = b.dir.x; let fy = mode === 'stuck' ? 0 : b.dir.y * 0.5; let fz = b.dir.z;
    const l = Math.hypot(fx, fy, fz) || 1;
    fx /= l; fy /= l; fz /= l;
    // Mareada se tambalea (la espalda se inclina hacia los costados)
    const ux = Math.cos(time * 3.1) * wobble;
    const uz = Math.sin(time * 3.1) * wobble;
    const y = b.pos.y - (mode === 'stuck' ? 0.2 : 1.1) + (mode === 'chase' ? Math.sin(time * 5) * 0.15 : 0);
    writePose(queen.mesh.instanceMatrix.array, 0, b.pos.x, y, b.pos.z, fx, fy, fz, ux, 1, uz, 1);
    queen.anim[1] = mode === 'stuck' || mode === 'frozen' ? 0 : 1;
    queen.anim[2] = mode === 'dizzy' ? 0.1 : 0.6;
    queen.mesh.instanceMatrix.needsUpdate = true;
    queen.attr.needsUpdate = true;
    blobs.visible = !away && (mode === 'stuck' || b.slowed);
    queenPose.position.set(b.pos.x, y, b.pos.z);
    queenPose.lookAt(b.pos.x + fx, y + fy, b.pos.z + fz);
    blobs.position.copy(queenPose.position);
    blobs.quaternion.copy(queenPose.quaternion);
  }

  function update(dt) {
    time += dt;
    glowUniforms.uTime.value = time;
    honeycomb.uniforms.uTime.value = time;
    halo.update(dt);
    beam.update(dt);
    peek.update(dt);
    if (leaving) moveSleeperOut(dt);
    else sleeper.update(dt);
    lily.update(dt);
    // La Recielo late apenas
    const pulse = 0.9 + 0.1 * Math.sin(time * 2.2);
    light.intensity = (broken >= 0 ? 90 : 40) * pulse;
    flower.anim[2] = broken >= 0 ? 1 : 0.4 * pulse;
    flower.attr.needsUpdate = true;
    if (broken >= 0) {
      broken += dt;
      for (const s of shards) {
        if (!s.mesh.visible) continue;
        s.v.y -= 9 * dt;
        s.mesh.position.addScaledVector(s.v, dt);
        s.mesh.rotation.x += s.spin.x * dt;
        s.mesh.rotation.z += s.spin.z * dt;
        // Caen a la terraza (o, los que saltan afuera, siguen cayendo hasta perderse)
        if (s.mesh.position.y < top + 0.05 && s.mesh.position.x > x0 && s.mesh.position.x < x1 && s.mesh.position.z > z0 && s.mesh.position.z < z1) {
          s.mesh.position.y = top + 0.04;
          s.v.set(0, 0, 0);
          s.spin.set(0, 0, 0);
        }
        if (s.mesh.position.y < top - 40) s.mesh.visible = false;
      }
      pieceMaterial.opacity = Math.max(0, 0.85 * (1 - Math.max(0, broken - 6) / 3)); // (y se desvanecen)
      // La onda: crece hasta cubrir la ciudad y se desvanece
      const r = 2 + broken * 110;
      wave.scale.setScalar(r);
      wave.material.opacity = Math.max(0, 0.35 * (1 - broken / 6));
      wave.visible = broken < 6;
      const grow = Math.min(2.2, 1 + broken * 0.6);
      writePose(flower.mesh.instanceMatrix.array, 0, cx, flowerY + Math.min(1.5, broken * 0.4), cz, 0, 0, 1, 0, 1, 0, grow * F);
      flower.mesh.instanceMatrix.needsUpdate = true;
    }
    drawQueen(dt);
  }

  return {
    group,
    colliders,
    top,
    rect: { x0, x1, z0, z1 },
    center: plan.center, // (el centro de la torre)
    flower: { x: cx, y: bloomY, z: cz }, // (el centro de la Recielo)
    lily: pot,
    lilyMesh: lily,
    /** El Lirio Lazo con polen (puntitos y destellos dorados) o recién tomado (sin). */
    setLilyReady,
    queen: queenBrain,
    /** Dónde arranca la Reina en la escena, dónde vuelve la abeja si la atrapa y dónde reaparece la Reina. */
    spots: plan.spots,
    /** ¿p está en la terraza? (sobre la torre o junto a la baranda, por fuera: ver TERRACE.margin) */
    onTerrace: plan.onTerrace,
    /** La cúpula de la Recielo: ¿p está adentro?, ¿llegó a la flor?, su centro y su entrada. */
    dome: { inside: plan.inDome, atFlower: plan.atFlower, x: dome.x, z: dome.z, radius: dome.radius, entrance: dome.entrance },
    /** Corre p afuera de la terraza (los otros bichos no entran). Devuelve si lo corrió. */
    keepOut(p) {
      const m = plan.margin + 1.5; // (un poco más allá de donde la abeja ya cuenta como en la terraza)
      if (p.y < top - 2 || p.y > top + 16) return false;
      if (p.x < x0 - m || p.x > x1 + m || p.z < z0 - m || p.z > z1 + m) return false;
      const out = [[p.x - (x0 - m), 'x', x0 - m], [(x1 + m) - p.x, 'x', x1 + m], [p.z - (z0 - m), 'z', z0 - m], [(z1 + m) - p.z, 'z', z1 + m]]
        .sort((a, b) => a[0] - b[0])[0];
      p[out[1]] = out[2];
      return true;
    },
    update,
    /** La cúpula se rompe en pedazos (y deja de chocar), la Recielo brilla y la onda de luz. */
    breakDome() {
      if (broken >= 0) return;
      broken = 0;
      shell.visible = false;
      collar.visible = false;
      tunnelFloor.visible = false;
      peek.mesh.visible = false;
      beam.mesh.visible = false;
      for (const c of domeColliders) { c.h = 0; c.y = -1000; }
      for (const s of shards) {
        // Cada pedazo sale de un lugar de la cúpula y salta hacia afuera
        const a = Math.random() * Math.PI * 2;
        const up = Math.random() * 1.3;
        const nx = Math.cos(a) * Math.cos(up);
        const ny = Math.sin(up);
        const nz = Math.sin(a) * Math.cos(up);
        s.mesh.visible = true;
        s.mesh.position.set(dome.x + nx * dome.radius, top + ny * dome.radius, dome.z + nz * dome.radius);
        s.mesh.lookAt(dome.x + nx * 2 * dome.radius, top + ny * 2 * dome.radius, dome.z + nz * 2 * dome.radius);
        s.mesh.rotateX(Math.PI / 2); // (la celda, de plano sobre la cúpula)
        const speed = 3 + Math.random() * 5;
        s.v.set(nx * speed, ny * speed + 2 + Math.random() * 3, nz * speed);
        s.spin.set((Math.random() - 0.5) * 12, 0, (Math.random() - 0.5) * 12);
      }
      wave.visible = true;
    },
    /** El bicho dormido delante de la cúpula: dónde está, si ya se despertó y despertarlo. */
    sleeper: {
      position: sleeperAt,
      get awake() { return sleeper.awake; },
      wakeUp() {
        if (sleeper.awake) return false;
        sleeper.wakeUp();
        sleeperBlocker.r = 0; // (ya no está ahí)
        return true;
      },
    },
    /** El final: el dormilón se va (borde norte, fachada abajo, se aleja y se mete bajo tierra). */
    sleeperLeaves() {
      if (leaving) return;
      if (!sleeper.awake) sleeper.wakeUp();
      leaving = { path: sleeperLeavePath(sleeper.group.position.clone(), top, z1, building.y), s: 0 };
    },
    get sleeperGone() { return Boolean(leaving) && !sleeper.group.visible; },
    /** La Reina se va hacia el horizonte, con las demás avispas. */
    queenLeaves() { if (queenAway < 0) queenAway = 0; },
    get broken() { return broken >= 0; },
  };
}
