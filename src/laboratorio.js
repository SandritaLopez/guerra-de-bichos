import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPipeMesh } from './templo.js';
import { PIPE } from './templo-plano.js';
import { createRandom } from './random.js';
import { BIG_SCREEN_TEXT } from './capitulo3.js';
import {
  ROOMS, GARDEN_WALL, WALLS, LINTELS, CEILINGS, PATHS, BEDS, RECIELO_BED, PLAQUE, PLAQUE_BOARD, GARDEN_BENCHES, GARDEN_LAMPS,
  DESK, SCREEN, BIG_SCREEN, TABLES, CHAIRS, FLOOR_COMPUTERS, ARMORED_PLANT, PATIO_BEDS, LEAVES, PIPES, PIPE_AXIS_Y,
  VENTS, LIGHTS, FLOOR_Y,
} from './laboratorio-plano.js';

// El laboratorio abandonado (capítulo 3). Al principio, con luz blanca: paredes
// blancas, el jardín experimental de noche bajo el techo de vidrio roto (con
// caminos de piedra, canteros con flores, bancos, faroles bajos y la placa
// celeste junto al cantero vacío de la Recielo), la oficina con la pantalla
// enorme («No hay bichos en el área») y el patio de las plantas con la Planta
// acorazada y sus hojas. Al tomar las hojas, la luz pasa a roja (setAlarm) y,
// al volver a la oficina, la pantalla avisa la infestación (setScreen). Todo
// generado por código. El plano está en laboratorio-plano.js.

const COLORS = {
  wall: 0xdde4e8, wallLow: 0xa9b4ba, patioWall: 0x8f8a80, ceiling: 0xc3ccd1,
  gardenFloor: 0x3e4a32, path: 0xc9c2b0, patioFloor: 0x4a5236,
  metal: 0x39434a, glass: 0xa9d6e8, bed: 0x9a9c96, soil: 0x3c2c20, plant: 0x3f7a3a, plantDark: 0x2c4d27,
  armored: 0x2f5d3a, armoredEdge: 0x8fbf6a, desk: 0x5a6168, wood: 0x7a5a3c,
  white: 0xf0f4ff, red: 0xff2a1a, screen: 0x9fe8ff, plaque: 0x7fe0ff,
};
const FLOWERS = [0xf4a6c8, 0xffffff, 0xb79cf0, 0xffd76a, 0xff8a7a];
const LIGHT = { normal: 32, alarm: 55 };
const box = (x, y, z, w, h, d, extra = {}) => ({ x, y, z, w, h, d, ...extra });
const boxGeometry = (b) => new THREE.BoxGeometry(b.w, b.h, b.d).translate(b.x, b.y + b.h / 2, b.z);
const nonIndexed = (g) => (g.index ? g.toNonIndexed() : g);

// --- Texturas (canvas) -------------------------------------------------------------

function canvasTexture(w, h, draw, repeat = null) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return { texture: t, canvas: c, ctx: c.getContext('2d') };
}
// Baldosas de laboratorio, apenas gastadas
function tiles(random) {
  return canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c9d2d6';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const v = random.range(-8, 8);
        ctx.fillStyle = `rgb(${204 + v},${212 + v},${216 + v})`;
        ctx.fillRect(i * 64 + 2, j * 64 + 2, 60, 60);
      }
    }
    for (let k = 0; k < 8; k++) {
      ctx.fillStyle = `rgba(70,60,50,${random.range(0.04, 0.1)})`;
      ctx.beginPath();
      ctx.ellipse(random.range(0, w), random.range(0, h), random.range(6, 24), random.range(4, 14), random.range(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
  }).texture;
}
// La pantalla de la computadora: texto celeste sobre fondo oscuro
function screenTexture() {
  return canvasTexture(256, 160, (ctx, w, h) => {
    ctx.fillStyle = '#06141c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#9fe8ff';
    ctx.font = 'bold 15px monospace';
    ctx.fillText('REGISTRO — DÍA 212', 14, 26);
    ctx.globalAlpha = 0.75;
    for (let k = 0; k < 7; k++) ctx.fillRect(14, 44 + k * 15, 150 + ((k * 53) % 80), 5);
    ctx.globalAlpha = 1;
    ctx.fillRect(14, 150, 10, 4); // el cursor
  }).texture;
}
// La placa de la Recielo: letras claras sobre celeste
function plaqueTexture() {
  return canvasTexture(512, 192, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#0f3a4c');
    g.addColorStop(1, '#0a2733');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#7fe0ff';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8fbff';
    ctx.font = 'bold 54px Georgia, serif';
    ctx.fillText(PLAQUE.text[0], w / 2, 88);
    ctx.fillStyle = '#9fe8ff';
    ctx.font = 'italic 34px Georgia, serif';
    ctx.fillText(PLAQUE.text[1], w / 2, 146);
  }).texture;
}
// La pantalla enorme de la oficina: dos estados (calm y alarm)
function createBigScreen() {
  const { texture, canvas, ctx } = canvasTexture(1024, 333, () => {});
  function draw(state) {
    const { width: w, height: h } = canvas;
    const alarm = state === 'alarm';
    ctx.fillStyle = alarm ? '#3a0606' : '#061a24';
    ctx.fillRect(0, 0, w, h);
    if (alarm) {
      // Franjas de peligro arriba y abajo
      for (let x = -40; x < w + 40; x += 60) {
        ctx.fillStyle = '#c81e14';
        for (const y of [0, h - 34]) {
          ctx.beginPath();
          ctx.moveTo(x, y); ctx.lineTo(x + 30, y); ctx.lineTo(x + 64, y + 34); ctx.lineTo(x + 34, y + 34);
          ctx.fill();
        }
      }
    } else {
      ctx.strokeStyle = '#2b6f86';
      ctx.lineWidth = 4;
      ctx.strokeRect(14, 14, w - 28, h - 28);
      // Un tilde verde
      ctx.strokeStyle = '#6fe08a';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(90, 165); ctx.lineTo(130, 205); ctx.lineTo(205, 120);
      ctx.stroke();
    }
    const text = BIG_SCREEN_TEXT[state];
    const lines = text.title.map((s) => s.toUpperCase());
    const sensors = text.sensors.toUpperCase();
    ctx.textAlign = alarm ? 'center' : 'left';
    ctx.fillStyle = alarm ? '#ffffff' : '#bff3ff';
    const x = alarm ? w / 2 : 250;
    // Ancho máximo: si el texto no entra, el canvas lo angosta en vez de cortarlo
    const maxW = alarm ? w - 60 : w - x - 40;
    if (!alarm) {
      ctx.font = 'bold 58px monospace';
      ctx.fillText(lines[0], x, 185, maxW);
      ctx.font = '24px monospace';
      ctx.fillStyle = '#6aa8bb';
      ctx.fillText(sensors, x, 240, maxW);
    } else {
      ctx.font = 'bold 50px monospace';
      ctx.fillText(lines[0], x, 118, maxW);
      ctx.fillStyle = '#ffd76a';
      ctx.font = 'bold 56px monospace';
      ctx.fillText(lines[1], x, 192, maxW);
      ctx.font = 'bold 26px monospace';
      ctx.fillStyle = '#ff9a8a';
      ctx.fillText(sensors, x, 250, maxW);
    }
    texture.needsUpdate = true;
  }
  draw('calm');
  return { texture, draw };
}

// --- Plantas -----------------------------------------------------------------------

// Hoja de la Planta acorazada: ovalada, gruesa, con placas como una coraza
function armoredLeafGeometry(size) {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.45 * size, 0.15 * size, 0.45 * size, 0.8 * size, 0, size);
  shape.bezierCurveTo(-0.45 * size, 0.8 * size, -0.45 * size, 0.15 * size, 0, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.04 * size, bevelEnabled: true, bevelThickness: 0.02 * size, bevelSize: 0.03 * size, bevelSegments: 1, curveSegments: 6 });
  g.rotateX(-Math.PI / 2); // acostada: la punta hacia −z
  return g;
}

function createArmoredPlant(random) {
  const group = new THREE.Group();
  group.name = 'Planta acorazada';
  const stemMat = new THREE.MeshLambertMaterial({ color: COLORS.plantDark });
  const leafMat = new THREE.MeshLambertMaterial({ color: COLORS.armored, emissive: 0x0b2410, side: THREE.DoubleSide });
  const edgeMat = new THREE.MeshLambertMaterial({ color: COLORS.armoredEdge });
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.7, 0.8, 10), new THREE.MeshLambertMaterial({ color: COLORS.bed }));
  pot.position.y = 0.4;
  group.add(pot);
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + random.range(-0.3, 0.3);
    const len = random.range(1.8, 3);
    const tilt = random.range(0.4, 0.8);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, len, 5), stemMat);
    stem.position.set(Math.cos(a) * Math.sin(tilt) * len * 0.5, 0.8 + Math.cos(tilt) * len * 0.5, Math.sin(a) * Math.sin(tilt) * len * 0.5);
    stem.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt, 'XZY');
    group.add(stem);
    const size = random.range(1, 1.4);
    const leaf = new THREE.Mesh(armoredLeafGeometry(size), leafMat);
    leaf.position.set(Math.cos(a) * Math.sin(tilt) * len, 0.8 + Math.cos(tilt) * len, Math.sin(a) * Math.sin(tilt) * len);
    leaf.rotation.set(-0.4, -a - Math.PI / 2, 0);
    group.add(leaf);
    for (let p = 1; p <= 3; p++) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.5 - p * 0.08, 0.02, 0.05), edgeMat);
      plate.position.set(0, 0.05, -p * 0.28 * size);
      leaf.add(plate);
    }
  }
  group.position.set(ARMORED_PLANT.x, FLOOR_Y, ARMORED_PLANT.z);
  return group;
}

// Un cantero con plantas: matas, tallos altos y (si flowers) flores de colores
function bedPlants(bed, random, { flowers = true, tall = 1, count = 10 } = {}) {
  const leaves = [];
  const blooms = [];
  const inBed = (m) => [bed.x + random.range(-bed.w / 2 + m, bed.w / 2 - m), bed.z + random.range(-bed.d / 2 + m, bed.d / 2 - m)];
  const top = FLOOR_Y + bed.h;
  for (let k = 0; k < count; k++) {
    const [x, z] = inBed(0.4);
    const h = random.range(0.5, 1.6) * tall;
    leaves.push(new THREE.ConeGeometry(random.range(0.15, 0.35), h, 5).translate(x, top + h / 2, z));
    const [bx, bz] = inBed(0.35);
    leaves.push(new THREE.IcosahedronGeometry(random.range(0.3, 0.55), 0).scale(1, 0.7, 1).translate(bx, top + 0.25, bz));
    if (flowers && random.chance(0.8)) {
      const [fx, fz] = inBed(0.3);
      const fh = random.range(0.4, 0.9);
      leaves.push(new THREE.CylinderGeometry(0.02, 0.02, fh, 4).translate(fx, top + fh / 2, fz));
      blooms.push({ x: fx, y: top + fh, z: fz, color: random.pick(FLOWERS) });
    }
  }
  return { leaves, blooms };
}

// Vidrios: paneles en una grilla; algunos faltan (rotos) y otros quedan a medias
function glassPanels(random, { roof = null, wall = null, broken = 0.3 }) {
  const panes = [];
  const size = 2;
  if (wall) {
    // wall = { axis: 'x' | 'z', at, from, to, y0, y1, skip: [a0, a1] (la puerta) }
    const { axis, at, from, to, y0, y1, skip } = wall;
    for (let a = from; a < to - 0.01; a += size) {
      if (skip && a + size > skip[0] && a < skip[1]) continue;
      for (let h = y0; h < y1 - 0.01; h += size) {
        if (random.chance(broken * 0.5)) continue;
        const cut = random.chance(0.15) ? random.range(0.4, 0.8) : 1;
        const pw = Math.min(size, to - a);
        const ph = Math.min(size, y1 - h) * cut;
        panes.push(axis === 'x'
          ? new THREE.PlaneGeometry(pw, ph).rotateY(Math.PI / 2).translate(at, h + ph / 2, a + pw / 2)
          : new THREE.PlaneGeometry(pw, ph).translate(a + pw / 2, h + ph / 2, at));
      }
    }
  } else {
    const { x0, x1, z0, z1, y } = roof;
    for (let x = x0; x < x1 - 0.01; x += size) {
      for (let z = z0; z < z1 - 0.01; z += size) {
        if (random.chance(broken)) continue; // roto: entra la luna
        const cut = random.chance(0.2) ? random.range(0.35, 0.75) : 1;
        const pw = Math.min(size, x1 - x);
        const pd = Math.min(size, z1 - z) * cut;
        panes.push(new THREE.PlaneGeometry(pw, pd).rotateX(-Math.PI / 2).translate(x + pw / 2, y, z + pd / 2));
      }
    }
  }
  return panes;
}

// --- El laboratorio ----------------------------------------------------------------

export function createLab() {
  const random = createRandom('laboratorio-2');
  const group = new THREE.Group();
  group.name = 'laboratorio';
  const colliders = [...WALLS, ...LINTELS, ...CEILINGS];
  const add = (geometry, material, { shadow = true, receive = true } = {}) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = receive;
    group.add(mesh);
    return mesh;
  };
  const roomFloor = (r, y = FLOOR_Y) => new THREE.PlaneGeometry(r.x1 - r.x0 + 0.8, r.z1 - r.z0 + 0.8)
    .rotateX(-Math.PI / 2).translate((r.x0 + r.x1) / 2, y, (r.z0 + r.z1) / 2);
  const { arrival, hall, garden: g, office: o, patio: p } = ROOMS;

  // Pisos: baldosas en las salas (siguen al mundo, así no se estiran); pasto
  // oscuro y caminos de piedra en el jardín; tierra y pasto en el patio
  const floors = [arrival, hall, o].map((r) => roomFloor(r));
  for (const f of floors) {
    const pos = f.attributes.position;
    const uv = f.attributes.uv;
    for (let k = 0; k < pos.count; k++) uv.setXY(k, pos.getX(k) / 40, pos.getZ(k) / 40);
  }
  const tileTexture = tiles(random);
  tileTexture.wrapS = THREE.RepeatWrapping;
  tileTexture.wrapT = THREE.RepeatWrapping;
  tileTexture.repeat.set(12, 12);
  add(mergeGeometries(floors), new THREE.MeshLambertMaterial({ color: 0xffffff, map: tileTexture }), { shadow: false });
  add(roomFloor(g), new THREE.MeshLambertMaterial({ color: COLORS.gardenFloor }), { shadow: false });
  add(mergeGeometries(PATHS.map((s) => new THREE.PlaneGeometry(s.w, s.d).rotateX(-Math.PI / 2).translate(s.x, FLOOR_Y + 0.02, s.z))),
    new THREE.MeshLambertMaterial({ color: COLORS.path }), { shadow: false });
  // (las juntas de las lajas del camino)
  const joints = [];
  for (const s of PATHS) {
    const along = s.w > s.d;
    for (let a = -(along ? s.w : s.d) / 2 + 1; a < (along ? s.w : s.d) / 2; a += 1) {
      joints.push(new THREE.PlaneGeometry(along ? 0.05 : s.w, along ? s.d : 0.05).rotateX(-Math.PI / 2)
        .translate(s.x + (along ? a : 0), FLOOR_Y + 0.025, s.z + (along ? 0 : a)));
    }
  }
  add(mergeGeometries(joints), new THREE.MeshLambertMaterial({ color: 0x8f887a }), { shadow: false });
  add(roomFloor(p), new THREE.MeshLambertMaterial({ color: COLORS.patioFloor }), { shadow: false });

  // Paredes: blancas en las salas; en el jardín, hormigón hasta GARDEN_WALL y
  // vidrio arriba; en el patio, de ladrillo gris, enteras
  const all = [...WALLS, ...LINTELS];
  const isGarden = (b) => b.height === g.ceiling;
  const isPatio = (b) => b.height === p.ceiling;
  const white = all.filter((b) => !isGarden(b) && !isPatio(b));
  add(mergeGeometries(white.map(boxGeometry)), new THREE.MeshLambertMaterial({ color: COLORS.wall }));
  add(mergeGeometries(WALLS.filter(isGarden).map((b) => boxGeometry({ ...b, h: GARDEN_WALL }))), new THREE.MeshLambertMaterial({ color: COLORS.wallLow }));
  add(mergeGeometries(all.filter(isPatio).map(boxGeometry)), new THREE.MeshLambertMaterial({ color: COLORS.patioWall }));
  // (los dinteles del jardín no se dibujan: arriba de esas puertas hay vidrio)
  // Zócalo oscuro en las salas blancas
  add(mergeGeometries(WALLS.filter((b) => !isGarden(b) && !isPatio(b)).map((b) => boxGeometry({ ...b, w: b.w + 0.04, d: b.d + 0.04, h: 0.5 }))),
    new THREE.MeshLambertMaterial({ color: 0x55626a }), { shadow: false });
  // Techos que se ven (no los del jardín ni el patio)
  add(mergeGeometries(CEILINGS.filter((c) => !c.hidden).map(boxGeometry)), new THREE.MeshLambertMaterial({ color: COLORS.ceiling }));

  // Jardín: techo de vidrio roto y paredes de vidrio arriba del hormigón, con la estructura de metal
  const glass = new THREE.MeshLambertMaterial({ color: COLORS.glass, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false });
  const roofY = FLOOR_Y + g.ceiling;
  const panes = [
    ...glassPanels(random, { roof: { x0: g.x0, x1: g.x1, z0: g.z0, z1: g.z1, y: roofY } }),
    ...glassPanels(random, { wall: { axis: 'x', at: g.x0, from: g.z0, to: g.z1, y0: GARDEN_WALL, y1: roofY } }),
    ...glassPanels(random, { wall: { axis: 'x', at: g.x1, from: g.z0, to: g.z1, y0: GARDEN_WALL, y1: roofY, skip: [g.z0 + 15, g.z0 + 21] } }),
    ...glassPanels(random, { wall: { axis: 'z', at: g.z1, from: g.x0, to: g.x1, y0: GARDEN_WALL, y1: roofY } }),
    ...glassPanels(random, { wall: { axis: 'z', at: g.z0, from: g.x0, to: g.x1, y0: GARDEN_WALL, y1: roofY, skip: [g.x0 + 17, g.x0 + 23] } }),
  ];
  add(mergeGeometries(panes), glass, { shadow: false, receive: false }).renderOrder = 2;
  const frame = [];
  for (let x = g.x0; x <= g.x1 + 0.01; x += 2) frame.push(new THREE.BoxGeometry(0.08, 0.12, g.z1 - g.z0).translate(x, roofY, (g.z0 + g.z1) / 2));
  for (let z = g.z0; z <= g.z1 + 0.01; z += 4) frame.push(new THREE.BoxGeometry(g.x1 - g.x0, 0.12, 0.08).translate((g.x0 + g.x1) / 2, roofY, z));
  for (const [x, z] of [[g.x0, null], [g.x1, null], [null, g.z0], [null, g.z1]]) {
    const along = x === null;
    for (let a = along ? g.x0 : g.z0; a <= (along ? g.x1 : g.z1) + 0.01; a += 2) {
      frame.push(new THREE.BoxGeometry(0.08, roofY - GARDEN_WALL, 0.08).translate(along ? a : x, (roofY + GARDEN_WALL) / 2, along ? z : a));
    }
  }
  add(mergeGeometries(frame), new THREE.MeshLambertMaterial({ color: COLORS.metal }), { shadow: false });
  // Algunos vidrios caídos en el pasto
  const shards = [];
  for (let k = 0; k < 18; k++) {
    shards.push(new THREE.CircleGeometry(random.range(0.08, 0.25), 3).rotateX(-Math.PI / 2).rotateY(random.range(0, 6))
      .translate(random.range(g.x0 + 1, g.x1 - 1), FLOOR_Y + 0.03, random.range(g.z0 + 1, g.z1 - 1)));
  }
  add(mergeGeometries(shards), new THREE.MeshLambertMaterial({ color: COLORS.glass, transparent: true, opacity: 0.45 }), { shadow: false });

  // Canteros con plantas y flores (el de la Recielo, vacío)
  const bedMat = new THREE.MeshLambertMaterial({ color: COLORS.bed });
  const soilMat = new THREE.MeshLambertMaterial({ color: COLORS.soil });
  const plantMat = new THREE.MeshLambertMaterial({ color: COLORS.plant, flatShading: true });
  const leafParts = [];
  const blooms = [];
  const addBed = (b, plants) => {
    add(boxGeometry({ ...b, y: FLOOR_Y }), bedMat);
    add(new THREE.BoxGeometry(b.w - 0.3, 0.05, b.d - 0.3).translate(b.x, FLOOR_Y + b.h + 0.01, b.z), soilMat, { shadow: false });
    colliders.push(box(b.x, FLOOR_Y, b.z, b.w, b.h, b.d));
    if (!plants) return;
    const grown = bedPlants(b, random, plants);
    leafParts.push(...grown.leaves);
    blooms.push(...grown.blooms);
  };
  for (const b of BEDS) addBed(b, b === RECIELO_BED ? null : { count: Math.round((b.w * b.d) / 2.5) });
  for (const b of PATIO_BEDS) addBed(b, { flowers: true, tall: 1.6, count: Math.round((b.w * b.d) / 1.6) });
  // Matas y helechos altos sueltos en el patio
  for (let k = 0; k < 10; k++) {
    const x = random.range(p.x0 + 3.2, p.x1 - 3.2);
    const z = random.range(p.z0 + 1, p.z1 - 4);
    if (Math.hypot(x - ARMORED_PLANT.x, z - ARMORED_PLANT.z) < 2.2 || LEAVES.some((l) => Math.hypot(x - l.x, z - l.z) < 1.2) || Math.abs(x - (p.x0 + p.x1) / 2) < 2.5) continue;
    const h = random.range(1, 2.4);
    leafParts.push(new THREE.ConeGeometry(random.range(0.3, 0.6), h, 6).translate(x, FLOOR_Y + h / 2, z));
  }
  add(mergeGeometries(leafParts.map(nonIndexed)), plantMat, { receive: false });
  // Flores: cada una un pompón del color que le tocó
  const bloomGeometry = new THREE.IcosahedronGeometry(0.11, 0);
  const bloomMesh = new THREE.InstancedMesh(bloomGeometry, new THREE.MeshLambertMaterial({ color: 0xffffff }), blooms.length);
  const m4 = new THREE.Matrix4();
  const c = new THREE.Color();
  blooms.forEach((f, k) => {
    bloomMesh.setMatrixAt(k, m4.makeTranslation(f.x, f.y, f.z));
    bloomMesh.setColorAt(k, c.set(f.color));
  });
  group.add(bloomMesh);

  // El cantero de la Recielo: vacío, con un hoyo donde estaba la flor y la vitrina rota
  const r = RECIELO_BED;
  add(new THREE.CylinderGeometry(0.4, 0.2, 0.06, 10).translate(r.x, FLOOR_Y + r.h + 0.03, r.z), new THREE.MeshBasicMaterial({ color: 0x140c07 }), { shadow: false });
  const case_ = [
    new THREE.PlaneGeometry(3, 1.6).translate(r.x, FLOOR_Y + r.h + 0.8, r.z + 1.5),
    new THREE.PlaneGeometry(3, 1.6).rotateY(Math.PI / 2).translate(r.x - 1.5, FLOOR_Y + r.h + 0.8, r.z),
    new THREE.PlaneGeometry(3, 1.6).rotateY(Math.PI / 2).translate(r.x + 1.5, FLOOR_Y + r.h + 0.8, r.z),
    new THREE.PlaneGeometry(3, 1.6).rotateX(-Math.PI / 2 + 0.15).translate(r.x + 2.6, FLOOR_Y + 0.05, r.z + 1), // caído
  ];
  add(mergeGeometries(case_), glass, { shadow: false, receive: false }).renderOrder = 2;
  // La placa iluminada, en un atril de metal, y su luz celeste
  const plaque = new THREE.Group();
  plaque.position.set(PLAQUE.x, FLOOR_Y, PLAQUE.z);
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.12, PLAQUE.y, 0.12).translate(0, PLAQUE.y / 2, 0), new THREE.MeshLambertMaterial({ color: COLORS.metal }));
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.66, 0.06), new THREE.MeshLambertMaterial({ color: 0x1c2a30 }));
  board.position.set(0, PLAQUE_BOARD.y, 0);
  board.rotation.x = PLAQUE_BOARD.tilt; // inclinada hacia arriba: se lee desde arriba
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.6), new THREE.MeshBasicMaterial({ map: plaqueTexture() }));
  face.position.set(0, 0, -0.035);
  face.rotation.y = Math.PI; // mira al sur (−z), hacia la entrada
  board.add(face);
  plaque.add(stand, board);
  group.add(plaque);
  colliders.push(box(PLAQUE.x, FLOOR_Y, PLAQUE.z, 1.7, PLAQUE.y + 0.5, 0.5));
  const plaqueLight = new THREE.PointLight(COLORS.plaque, 9, 7, 2);
  plaqueLight.position.set(PLAQUE.x, FLOOR_Y + 2.2, PLAQUE.z - 1.4);
  group.add(plaqueLight);

  // Bancos de madera y faroles bajos (brillan solos: no son luces)
  const wood = new THREE.MeshLambertMaterial({ color: COLORS.wood });
  for (const b of GARDEN_BENCHES) {
    const bench = new THREE.Group();
    bench.add(new THREE.Mesh(new THREE.BoxGeometry(2, 0.08, 0.5).translate(0, 0.45, 0), wood));
    bench.add(new THREE.Mesh(new THREE.BoxGeometry(2, 0.45, 0.06).translate(0, 0.75, 0.22), wood));
    for (const s of [-0.85, 0.85]) bench.add(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.45).translate(s, 0.22, 0), new THREE.MeshLambertMaterial({ color: COLORS.metal })));
    bench.position.set(b.x, FLOOR_Y, b.z);
    bench.rotation.y = b.angle;
    group.add(bench);
    colliders.push(box(b.x, FLOOR_Y, b.z, 0.6, 1, 2));
  }
  add(mergeGeometries(GARDEN_LAMPS.map((l) => new THREE.CylinderGeometry(0.04, 0.05, 0.9, 6).translate(l.x, FLOOR_Y + 0.45, l.z))),
    new THREE.MeshLambertMaterial({ color: COLORS.metal }), { shadow: false });
  add(mergeGeometries(GARDEN_LAMPS.map((l) => new THREE.SphereGeometry(0.12, 8, 6).translate(l.x, FLOOR_Y + 0.98, l.z))),
    new THREE.MeshBasicMaterial({ color: 0xfff1cf }), { shadow: false });

  // Oficina: escritorio con la computadora del último humano, la pantalla enorme en
  // la pared, mesas (una volcada), sillas y computadoras tiradas
  const deskMat = new THREE.MeshLambertMaterial({ color: COLORS.desk });
  add(boxGeometry({ ...DESK, y: FLOOR_Y }), deskMat);
  colliders.push(box(DESK.x, FLOOR_Y, DESK.z, DESK.w, DESK.h, DESK.d));
  add(new THREE.BoxGeometry(0.15, 0.7, 1.1).translate(SCREEN.x + 0.12, SCREEN.y, SCREEN.z), new THREE.MeshLambertMaterial({ color: 0x23282c }));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.6), new THREE.MeshBasicMaterial({ map: screenTexture() }));
  screen.rotation.y = -Math.PI / 2;
  screen.position.set(SCREEN.x + 0.04, SCREEN.y, SCREEN.z);
  group.add(screen);
  const big = createBigScreen();
  const B = BIG_SCREEN;
  add(new THREE.BoxGeometry(0.12, B.height + 0.3, B.width + 0.3).translate(B.x + 0.06, B.y, B.z), new THREE.MeshLambertMaterial({ color: 0x15191c }), { shadow: false });
  const bigFace = new THREE.Mesh(new THREE.PlaneGeometry(B.width, B.height), new THREE.MeshBasicMaterial({ map: big.texture }));
  bigFace.rotation.y = -Math.PI / 2;
  bigFace.position.set(B.x - 0.01, B.y, B.z);
  group.add(bigFace);
  const screenLight = new THREE.PointLight(COLORS.screen, 10, 12, 2);
  screenLight.position.set(B.x - 2, B.y, B.z);
  group.add(screenLight);

  const tableParts = [];
  for (const t of TABLES) {
    const top = new THREE.BoxGeometry(t.w, 0.06, t.d).translate(0, t.h, 0);
    const legs = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => new THREE.BoxGeometry(0.06, t.h, 0.06).translate(sx * (t.w / 2 - 0.1), t.h / 2, sz * (t.d / 2 - 0.1))));
    const table = mergeGeometries([top, ...legs]);
    if (t.fallen) table.rotateX(Math.PI / 2).translate(0, t.d / 2, 0); // volcada: la tapa de canto
    tableParts.push(table.translate(t.x, FLOOR_Y, t.z));
    colliders.push(t.fallen ? box(t.x, FLOOR_Y, t.z, t.w, t.d, t.h + 0.1) : box(t.x, FLOOR_Y, t.z, t.w, t.h + 0.06, t.d));
  }
  add(mergeGeometries(tableParts), new THREE.MeshLambertMaterial({ color: 0xcfd3d0 }));
  const chairParts = [];
  for (const ch of CHAIRS) {
    const seat = [
      new THREE.BoxGeometry(0.5, 0.06, 0.5).translate(0, 0.48, 0),
      new THREE.BoxGeometry(0.5, 0.5, 0.06).translate(0, 0.76, -0.22),
      new THREE.CylinderGeometry(0.03, 0.03, 0.45, 5).translate(0, 0.24, 0),
      new THREE.CylinderGeometry(0.28, 0.28, 0.04, 8).translate(0, 0.02, 0),
    ].map(nonIndexed);
    const chair = mergeGeometries(seat);
    if (ch.fallen) chair.rotateZ(Math.PI / 2).translate(0.5, 0, 0);
    chairParts.push(chair.rotateY(ch.angle).translate(ch.x, FLOOR_Y, ch.z));
  }
  add(mergeGeometries(chairParts), new THREE.MeshLambertMaterial({ color: 0x2f3a44 }));
  // Computadoras tiradas: monitores caídos, algunos con la pantalla rota
  const monitorParts = [];
  const crackedParts = [];
  for (const pc of FLOOR_COMPUTERS) {
    const monitor = new THREE.BoxGeometry(0.9, 0.55, 0.08).rotateX(-1.35).translate(0, 0.12, 0).rotateY(pc.angle).translate(pc.x, FLOOR_Y, pc.z);
    monitorParts.push(monitor);
    const tower = new THREE.BoxGeometry(0.22, 0.45, 0.45).rotateZ(1.5).translate(0.8, 0.12, 0.3).rotateY(pc.angle).translate(pc.x, FLOOR_Y, pc.z);
    monitorParts.push(tower);
    if (pc.cracked) {
      crackedParts.push(new THREE.PlaneGeometry(0.8, 0.45).rotateX(-1.35 - Math.PI / 2 + Math.PI).translate(0, 0.17, 0.02).rotateY(pc.angle).translate(pc.x, FLOOR_Y, pc.z));
    }
  }
  add(mergeGeometries(monitorParts), new THREE.MeshLambertMaterial({ color: 0x23282c }));
  if (crackedParts.length) add(mergeGeometries(crackedParts), new THREE.MeshBasicMaterial({ color: 0x2c4a55, side: THREE.DoubleSide }), { shadow: false });
  // Papeles en el piso
  const papers = [];
  for (let k = 0; k < 26; k++) {
    papers.push(new THREE.PlaneGeometry(0.21, 0.3).rotateX(-Math.PI / 2).rotateY(random.range(0, 6))
      .translate(random.range(o.x0 + 1, o.x1 - 2), FLOOR_Y + 0.01 + k * 0.0005, random.range(o.z0 + 1, o.z1 - 1)));
  }
  add(mergeGeometries(papers), new THREE.MeshLambertMaterial({ color: 0xeeeae0, side: THREE.DoubleSide }), { shadow: false });
  // Un archivero junto a la puerta del jardín
  const cabinet = box(o.x0 + 0.6, FLOOR_Y, o.z0 + 1.2, 0.8, 1.4, 1.4);
  add(boxGeometry(cabinet), new THREE.MeshLambertMaterial({ color: 0x6d757c }));
  colliders.push(cabinet);

  // Sala de llegada: mesadas de laboratorio contra las paredes, con frascos
  const benchMat = new THREE.MeshLambertMaterial({ color: 0xe2e6e8 });
  const flasks = [];
  for (const b of [box(arrival.x0 + 0.8, FLOOR_Y, arrival.z0 + 13, 1.4, 1, 5), box(arrival.x1 - 0.8, FLOOR_Y, arrival.z0 + 5, 1.4, 1, 7), box(arrival.x1 - 4, FLOOR_Y, arrival.z1 - 0.8, 5, 1, 1.4)]) {
    add(boxGeometry(b), benchMat);
    colliders.push(b);
    for (let k = 0; k < 6; k++) {
      flasks.push(new THREE.CylinderGeometry(0.06, 0.12, random.range(0.2, 0.45), 6)
        .translate(b.x + random.range(-b.w / 2 + 0.2, b.w / 2 - 0.2), FLOOR_Y + 1.15, b.z + random.range(-b.d / 2 + 0.2, b.d / 2 - 0.2)));
    }
  }
  add(mergeGeometries(flasks), new THREE.MeshLambertMaterial({ color: 0x7fc6c8, transparent: true, opacity: 0.6 }), { shadow: false });

  // Ductos del techo (los del jardín son los vidrios rotos): rejillas oscuras
  const ventParts = VENTS.filter((v) => !v.glass).map((v) => new THREE.BoxGeometry(1.2, 0.08, 1.2).translate(v.x, FLOOR_Y + v.ceiling - 0.02, v.z));
  add(mergeGeometries(ventParts), new THREE.MeshLambertMaterial({ color: 0x1c2125 }), { shadow: false });

  // Luces: blancas; con la alarma, rojas y parpadeando apenas
  const fixtureMat = new THREE.MeshBasicMaterial({ color: COLORS.white });
  const lights = LIGHTS.map((l) => {
    const lamp = new THREE.Mesh(l.wall ? new THREE.BoxGeometry(0.2, 0.3, 0.8) : new THREE.BoxGeometry(1.4, 0.1, 0.4), fixtureMat);
    lamp.position.set(l.x, l.y + (l.wall ? 0 : 0.3), l.z);
    group.add(lamp);
    const light = new THREE.PointLight(COLORS.white, LIGHT.normal, 22, 2);
    light.position.set(l.x + (l.dx ?? 0), l.y, l.z); // (las de pared, un poco hacia adentro)
    group.add(light);
    return { light, phase: random.range(0, 6) };
  });
  let alarm = false;
  function setAlarm(on) {
    alarm = on;
    fixtureMat.color.set(on ? COLORS.red : COLORS.white);
    for (const l of lights) l.light.color.set(on ? COLORS.red : COLORS.white);
    screenLight.color.set(on ? COLORS.red : COLORS.screen);
  }

  // Las hojas caídas de la Planta acorazada (se van al tomarlas)
  const plant = createArmoredPlant(random);
  group.add(plant);
  colliders.push(box(ARMORED_PLANT.x, FLOOR_Y, ARMORED_PLANT.z, ARMORED_PLANT.r * 2, 1.6, ARMORED_PLANT.r * 2, { round: true }));
  const leafMat = new THREE.MeshLambertMaterial({ color: COLORS.armored, emissive: 0x16401f, side: THREE.DoubleSide });
  const leaves = new THREE.Group();
  leaves.name = 'hojas caídas';
  LEAVES.forEach((l, k) => {
    const leaf = new THREE.Mesh(armoredLeafGeometry(0.75), leafMat);
    leaf.position.set(l.x, FLOOR_Y + 0.03, l.z);
    leaf.rotation.y = k * 2.1 + 0.4;
    leaves.add(leaf);
  });
  group.add(leaves);

  // Caños de salida (como los del templo)
  const pipes = PIPES.map((q, index) => {
    const holder = new THREE.Group();
    holder.add(createPipeMesh());
    holder.position.set(q.x, PIPE_AXIS_Y, q.z);
    holder.rotation.y = Math.atan2(q.dir.x, q.dir.z);
    group.add(holder);
    const t = PIPE.outer - PIPE.inner;
    const alongZ = q.dir.x === 0;
    const cx = q.x + (q.dir.x * PIPE.out) / 2;
    const cz = q.z + (q.dir.z * PIPE.out) / 2;
    const side = (offset, w, h, y) => (alongZ ? box(cx + offset, y, cz, w, h, PIPE.out) : box(cx, y, cz + offset, PIPE.out, h, w));
    colliders.push(
      side(0, PIPE.outer * 2, t, PIPE_AXIS_Y + PIPE.inner),
      side(0, PIPE.outer * 2, t, PIPE_AXIS_Y - PIPE.outer),
      side(-PIPE.inner - t / 2, t, PIPE.inner * 2, PIPE_AXIS_Y - PIPE.inner),
      side(PIPE.inner + t / 2, t, PIPE.inner * 2, PIPE_AXIS_Y - PIPE.inner),
    );
    return { ...q, index };
  });
  /** ¿q está dentro del caño i? (pasó la boca) */
  function inPipe(i, q) {
    const pp = pipes[i];
    const dx = q.x - pp.x;
    const dz = q.z - pp.z;
    const along = dx * pp.dir.x + dz * pp.dir.z;
    const across = Math.abs(dx * pp.dir.z - dz * pp.dir.x);
    return across < PIPE.inner && Math.abs(q.y - PIPE_AXIS_Y) < PIPE.inner && along > -0.3 && along < PIPE.out - 0.05;
  }
  const mouthOf = (q) => ({ x: q.x + q.dir.x * PIPE.out, y: PIPE_AXIS_Y, z: q.z + q.dir.z * PIPE.out });

  let screenState = 'calm';
  let time = 0;
  return {
    group,
    colliders,
    pipes,
    inPipe,
    mouthOf,
    /** Se tomaron las hojas: desaparecen del piso. */
    takeLeaves() { leaves.visible = false; },
    /** La luz: blanca (false) o roja de alarma (true). */
    setAlarm,
    /** La pantalla enorme: 'calm' («No hay amenazas en el área») o 'alarm'. */
    setScreen(state) {
      if (state === screenState) return;
      screenState = state;
      big.draw(state);
    },
    update(dt) {
      time += dt;
      for (const l of lights) {
        const base = alarm ? LIGHT.alarm : LIGHT.normal;
        l.light.intensity = alarm ? base * (0.8 + 0.2 * Math.sin(time * 5 + l.phase)) : base;
      }
      // La pantalla enorme, con la alarma, titila
      const blink = screenState === 'alarm' ? 0.75 + 0.25 * Math.sign(Math.sin(time * 6)) : 1;
      bigFace.material.color.setScalar(blink);
      screenLight.intensity = 10 * blink;
      plaqueLight.intensity = 9 * (0.92 + 0.08 * Math.sin(time * 1.3));
    },
  };
}
