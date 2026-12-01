import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createPalmGeometries } from './beach.js';
import { createRandom } from './random.js';
import {
  TEMPLE, INNER, ROOF_Y, WALL_TOP, CENTER, PORTAL, COLUMN, COLUMNS, PALMS, PALM_SCALE, HOLES, SUN, PIPES, PIPE, HALLS, COURTS,
} from './templo-plano.js';

// El templo de los Lirios Lazo (capítulo 2): un gran salón de columnas de piedra
// gigantes con relieves tallados, en penumbra, con haces de luz que bajan del
// techo roto y niebla baja. Entre las columnas, palmeras gigantes que rompieron
// el piso y el techo. Inspirado en las salas de columnas de los templos
// antiguos, con relieves inventados: abejas, lirios, panales, soles, ondas,
// mariposas y escarabajos. Todo generado por código. El plano (dónde va cada
// cosa) está en templo-plano.js.
//
// La penumbra sale sola: el techo hace sombra (el sol del capítulo 2 está casi
// a pico) y la luz solo entra por los agujeros. Los haces de luz son conos
// transparentes que siguen la dirección del sol.

const STONE = 0xc4ae86; // arenisca ocre
const STONE_DARK = 0x8a7652;
const STONE_LIGHT = 0xe6d6b0;
const PAINT = ['#4f8f93', '#a5603f', '#c9952f', '#7f63a6']; // restos de pintura: turquesa, óxido, ocre, violeta
const CEILING_BLUE = '#203f62';
const LIGHT_COLOR = 0xffe7b0;

// --- Texturas (canvas) -------------------------------------------------------------

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function texture(c, { repeat = [1, 1], color = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 4;
  return t;
}

// Fondo de piedra: color parejo con motas y vetas
function stoneBase(ctx, w, h, random, base = '#c4ae86') {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 60; i++) {
    const v = random.range(-1, 1);
    ctx.fillStyle = v > 0 ? `rgba(240,226,190,${v * 0.18})` : `rgba(90,72,45,${-v * 0.18})`;
    ctx.fillRect(random.range(0, w), random.range(0, h), random.range(1, 3), random.range(1, 3));
  }
}

// Motivos del relieve: cada uno dibuja un camino alrededor de (0, 0), de tamaño s
const MOTIFS = {
  abeja(ctx, s) {
    ctx.ellipse(0, s * 0.05, s * 0.16, s * 0.3, 0, 0, Math.PI * 2);
    for (const y of [-0.05, 0.08, 0.21]) { ctx.moveTo(-s * 0.15, s * y); ctx.lineTo(s * 0.15, s * y); }
    ctx.moveTo(s * 0.12, -s * 0.12);
    ctx.ellipse(s * 0.32, -s * 0.15, s * 0.22, s * 0.12, -0.4, Math.PI, Math.PI * 3);
    ctx.moveTo(-s * 0.12, -s * 0.12);
    ctx.ellipse(-s * 0.32, -s * 0.15, s * 0.22, s * 0.12, 0.4, 0, Math.PI * 2);
    ctx.moveTo(-s * 0.05, -s * 0.25); ctx.quadraticCurveTo(-s * 0.1, -s * 0.42, -s * 0.2, -s * 0.45);
    ctx.moveTo(s * 0.05, -s * 0.25); ctx.quadraticCurveTo(s * 0.1, -s * 0.42, s * 0.2, -s * 0.45);
  },
  lirio(ctx, s) {
    // Tallo y tres pétalos como cintas que se enrulan (un lazo)
    ctx.moveTo(0, s * 0.48); ctx.lineTo(0, s * 0.02);
    for (const side of [-1, 1]) {
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(side * s * 0.15, -s * 0.3, side * s * 0.5, -s * 0.2, side * s * 0.38, s * 0.02);
      ctx.bezierCurveTo(side * s * 0.3, s * 0.12, side * s * 0.18, s * 0.02, side * s * 0.26, -s * 0.06);
    }
    ctx.moveTo(0, 0); ctx.bezierCurveTo(-s * 0.12, -s * 0.25, s * 0.12, -s * 0.38, 0, -s * 0.45);
    ctx.moveTo(-s * 0.2, s * 0.3); ctx.quadraticCurveTo(-s * 0.05, s * 0.25, 0, s * 0.35);
  },
  panal(ctx, s) {
    const r = s * 0.17;
    for (const [cx, cy] of [[-r * 0.87, -r * 1.5], [r * 0.87, -r * 1.5], [0, 0], [-r * 1.73, 0], [r * 1.73, 0], [-r * 0.87, r * 1.5], [r * 0.87, r * 1.5]]) {
      for (let k = 0; k <= 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        const x = cx + Math.cos(a) * r * 0.95;
        const y = cy + Math.sin(a) * r * 0.95;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    }
  },
  sol(ctx, s) {
    ctx.moveTo(s * 0.2, 0);
    ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2);
    ctx.moveTo(s * 0.08, 0);
    ctx.arc(0, 0, s * 0.08, 0, Math.PI * 2);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const r = k % 2 ? 0.36 : 0.44;
      ctx.moveTo(Math.cos(a) * s * 0.26, Math.sin(a) * s * 0.26);
      ctx.lineTo(Math.cos(a) * s * r, Math.sin(a) * s * r);
    }
  },
  ondas(ctx, s) {
    for (const y of [-0.25, 0, 0.25]) {
      ctx.moveTo(-s * 0.45, s * y);
      for (let k = 1; k <= 24; k++) {
        const x = -0.45 + (0.9 * k) / 24;
        ctx.lineTo(s * x, s * (y + Math.sin(k * 0.8) * 0.07));
      }
    }
  },
  espiral(ctx, s) {
    ctx.moveTo(0, 0);
    for (let k = 0; k <= 60; k++) {
      const a = k * 0.3;
      const r = s * 0.012 * k * 0.6;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
  },
  figura(ctx, s) {
    // Una figura de perfil, con una flor en alto (inventada)
    ctx.moveTo(s * 0.1, -s * 0.28); ctx.arc(0, -s * 0.28, s * 0.1, 0, Math.PI * 2);
    ctx.moveTo(-s * 0.12, -s * 0.16); ctx.lineTo(s * 0.12, -s * 0.16); ctx.lineTo(s * 0.17, s * 0.25); ctx.lineTo(-s * 0.17, s * 0.25); ctx.closePath();
    ctx.moveTo(-s * 0.08, s * 0.25); ctx.lineTo(-s * 0.1, s * 0.47);
    ctx.moveTo(s * 0.08, s * 0.25); ctx.lineTo(s * 0.12, s * 0.47);
    ctx.moveTo(s * 0.1, -s * 0.12); ctx.lineTo(s * 0.3, -s * 0.3); ctx.lineTo(s * 0.32, -s * 0.42);
    ctx.moveTo(s * 0.39, -s * 0.44); ctx.arc(s * 0.32, -s * 0.44, s * 0.07, 0, Math.PI * 2);
  },
  escarabajo(ctx, s) {
    ctx.ellipse(0, s * 0.05, s * 0.2, s * 0.3, 0, 0, Math.PI * 2);
    ctx.moveTo(0, -s * 0.15); ctx.lineTo(0, s * 0.35);
    ctx.moveTo(s * 0.1, -s * 0.3); ctx.arc(0, -s * 0.3, s * 0.1, 0, Math.PI * 2);
    for (const y of [-0.08, 0.06, 0.2]) {
      for (const side of [-1, 1]) {
        ctx.moveTo(side * s * 0.19, s * y);
        ctx.lineTo(side * s * 0.36, s * (y - 0.08));
      }
    }
  },
  mariposa(ctx, s) {
    ctx.moveTo(0, -s * 0.3); ctx.lineTo(0, s * 0.3);
    for (const side of [-1, 1]) {
      ctx.moveTo(0, -s * 0.05);
      ctx.bezierCurveTo(side * s * 0.2, -s * 0.5, side * s * 0.5, -s * 0.4, side * s * 0.42, -s * 0.08);
      ctx.bezierCurveTo(side * s * 0.38, 0, side * s * 0.15, 0, 0, s * 0.02);
      ctx.bezierCurveTo(side * s * 0.3, s * 0.05, side * s * 0.4, s * 0.35, side * s * 0.2, s * 0.32);
      ctx.bezierCurveTo(side * s * 0.1, s * 0.3, side * s * 0.05, s * 0.2, 0, s * 0.1);
    }
  },
};
const MOTIF_NAMES = Object.keys(MOTIFS);

// Tallado: en el color, una sombra corrida, una luz y la línea; en el relieve
// (bump), el surco oscuro. paint: relleno con restos de pintura, o null.
function carve(ctx, bump, name, x, y, s, paint) {
  const draw = (c, dx, dy, style, width) => {
    c.save();
    c.translate(x + dx, y + dy);
    c.beginPath();
    MOTIFS[name](c, s);
    c.strokeStyle = style;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke();
    c.restore();
  };
  if (paint) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    MOTIFS[name](ctx, s);
    ctx.globalAlpha = 0.38;
    ctx.fillStyle = paint;
    ctx.fill('evenodd');
    ctx.restore();
  }
  draw(ctx, 1.6, 1.6, 'rgba(70,55,32,0.75)', s * 0.06);
  draw(ctx, -1, -1, 'rgba(245,232,200,0.55)', s * 0.035);
  draw(ctx, 0, 0, 'rgba(120,98,64,0.85)', s * 0.03);
  draw(bump, 0, 0, '#000', s * 0.07);
}

// Bandas talladas: filas de motivos grandes, separadas por renglones de signos
// chicos (una escritura inventada)
function reliefTexture(w, h, { rows, seed, paintChance = 0.45 }) {
  const random = createRandom(`templo:${seed}`);
  const color = canvas(w, h);
  const bump = canvas(w, h);
  const ctx = color.getContext('2d');
  const b = bump.getContext('2d');
  stoneBase(ctx, w, h, random);
  b.fillStyle = '#808080';
  b.fillRect(0, 0, w, h);
  const rowH = h / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH;
    // Líneas dobles entre bandas
    for (const c of [ctx, b]) {
      c.fillStyle = c === ctx ? 'rgba(80,64,40,0.6)' : '#202020';
      c.fillRect(0, y0, w, 3);
      c.fillRect(0, y0 + 7, w, 2);
    }
    if (r % 2) {
      // Renglones de signos chicos
      const lines = 2;
      for (let l = 0; l < lines; l++) {
        const cy = y0 + 18 + (l * (rowH - 24)) / lines + (rowH - 24) / lines / 2;
        for (let x = 10; x < w - 10; x += random.range(14, 22)) {
          const kind = random.int(5);
          const sz = random.range(5, 8);
          for (const [c, style, width] of [[ctx, 'rgba(90,72,46,0.8)', 2], [b, '#000', 3]]) {
            c.strokeStyle = style;
            c.lineWidth = width;
            c.beginPath();
            if (kind === 0) { c.moveTo(x, cy - sz); c.lineTo(x, cy + sz); }
            else if (kind === 1) { c.moveTo(x + sz * 0.7, cy); c.arc(x, cy, sz * 0.7, 0, Math.PI * 2); }
            else if (kind === 2) { c.moveTo(x - sz, cy + sz); c.lineTo(x, cy - sz); c.lineTo(x + sz, cy + sz); }
            else if (kind === 3) { c.moveTo(x - sz, cy); c.quadraticCurveTo(x, cy - sz * 1.4, x + sz, cy); }
            else { c.rect(x - sz * 0.6, cy - sz * 0.6, sz * 1.2, sz * 1.2); }
            c.stroke();
          }
        }
      }
    } else {
      const count = Math.max(2, Math.round(w / rowH));
      const s = Math.min(rowH * 0.8, w / count * 0.85);
      for (let k = 0; k < count; k++) {
        const name = random.pick(MOTIF_NAMES);
        const paint = random.chance(paintChance) ? random.pick(PAINT) : null;
        carve(ctx, b, name, (k + 0.5) * (w / count), y0 + rowH / 2 + 4, s, paint);
      }
    }
  }
  return { map: texture(color), bump: texture(bump, { color: false }) };
}

// Capitel: pétalos de lirio abiertos, con restos de pintura violeta y turquesa
function capitalTexture() {
  const random = createRandom('templo:capitel');
  const c = canvas(512, 256);
  const ctx = c.getContext('2d');
  stoneBase(ctx, 512, 256, random);
  const petals = 8;
  for (let k = 0; k < petals; k++) {
    const x = (k + 0.5) * (512 / petals);
    ctx.save();
    ctx.translate(x, 0);
    ctx.beginPath();
    ctx.moveTo(-26, 250);
    ctx.bezierCurveTo(-34, 150, -30, 40, 0, 6);
    ctx.bezierCurveTo(30, 40, 34, 150, 26, 250);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = k % 2 ? '#7f63a6' : '#4f8f93';
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(80,62,40,0.85)';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 240);
    ctx.lineTo(0, 30);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
  // Banda ámbar abajo (donde el capitel nace del fuste)
  ctx.fillStyle = 'rgba(201,149,47,0.55)';
  ctx.fillRect(0, 226, 512, 30);
  return texture(c);
}

// Techo: azul con estrellas ocres, como los techos pintados de los templos antiguos
function ceilingTexture() {
  const c = canvas(128, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = CEILING_BLUE;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(201,160,80,0.5)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, 124, 124);
  ctx.fillStyle = '#c9a05a';
  ctx.beginPath();
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const r = k % 2 ? 9 : 22;
    ctx.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  return texture(c);
}

// Piso: losas grandes, gastadas, con juntas y grietas
function floorTexture() {
  const random = createRandom('templo:piso');
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  stoneBase(ctx, 256, 256, random, '#9d8b6e');
  ctx.strokeStyle = 'rgba(50,40,26,0.7)';
  ctx.lineWidth = 3;
  for (const v of [0, 128, 256]) {
    ctx.beginPath(); ctx.moveTo(v, 0); ctx.lineTo(v, 256); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, v); ctx.lineTo(256, v); ctx.stroke();
  }
  ctx.lineWidth = 1.2;
  for (let k = 0; k < 7; k++) {
    let x = random.range(0, 256);
    let y = random.range(0, 256);
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += random.range(-14, 14);
      y += random.range(-14, 14);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return texture(c);
}

// Niebla baja: manchas muy suaves, repetibles
function mistTexture() {
  const random = createRandom('templo:niebla');
  const c = canvas(256, 256);
  const ctx = c.getContext('2d');
  for (let k = 0; k < 40; k++) {
    const x = random.range(0, 256);
    const y = random.range(0, 256);
    const r = random.range(20, 60);
    for (const dx of [-256, 0, 256]) {
      for (const dy of [-256, 0, 256]) {
        const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        g.addColorStop(0, 'rgba(255,255,255,0.35)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
  return texture(c, { repeat: [3, 8] });
}

// Haz de luz: más fuerte arriba, se apaga hacia el piso
function shaftTexture() {
  const c = canvas(4, 128);
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(255,255,255,0.4)');
  g.addColorStop(0.08, '#fff');
  g.addColorStop(0.7, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0.12)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 128);
  return texture(c, { color: false });
}

// --- Geometría -------------------------------------------------------------------

// Caja con la textura repetida cada `tile` metros en cada cara
function tiledBox(w, h, d, tile) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; // +x, −x, +y, −y, +z, −z
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * sizes[f][0]) / tile, (uv.getY(i) * sizes[f][1]) / tile);
    }
  }
  return g;
}

// Colisión: caja con base en y; cilindro de radio r (round, como ve cameraModes.js)
const box = (x, y, z, w, h, d) => ({ x, y, z, w, h, d });
const cylinder = (x, y, z, r, h) => ({ x, y, z, w: r * 2, h, d: r * 2, round: true });

function addMesh(group, geometry, material, { cast = true, receive = true, name } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  if (name) mesh.name = name;
  group.add(mesh);
  return mesh;
}

function instanced(group, geometry, material, spots, name) {
  const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
  const dummy = new THREE.Object3D();
  spots.forEach((s, i) => {
    dummy.position.set(s.x, s.y ?? TEMPLE.floorY, s.z);
    dummy.rotation.set(0, s.angle ?? 0, 0);
    dummy.scale.setScalar(s.scale ?? 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  group.add(mesh);
  return mesh;
}

export function createTemple() {
  const group = new THREE.Group();
  group.name = 'templo de los Lirios Lazo';
  const colliders = [];
  const random = createRandom('templo');
  const W = TEMPLE.x1 - TEMPLE.x0;
  const D = TEMPLE.z1 - TEMPLE.z0;
  const top = ROOF_Y + TEMPLE.roof; // arriba del techo

  // Materiales
  const wallRelief = reliefTexture(512, 512, { rows: 6, seed: 'muro' });
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: wallRelief.map, bumpMap: wallRelief.bump, bumpScale: 1.5 });
  const shaftRelief = reliefTexture(512, 1024, { rows: 9, seed: 'columna' });
  const shaftMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: shaftRelief.map, bumpMap: shaftRelief.bump, bumpScale: 1.5 });
  const capitalMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: capitalTexture() });
  const stoneMat = new THREE.MeshLambertMaterial({ color: STONE });
  const floorMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: floorTexture() });
  const ceilingMat = new THREE.MeshLambertMaterial({ color: 0xffffff, map: ceilingTexture() });

  // Plataforma y piso (la textura se repite cada 4 m)
  const floor = addMesh(group, tiledBox(W, TEMPLE.floorY, D, 4), floorMat, { cast: false, name: 'piso del templo' });
  floor.position.set(CENTER.x, TEMPLE.floorY / 2, CENTER.z);

  // Muros: la textura de relieve se repite cada 8 m
  const wallH = top;
  const walls = [
    [CENTER.x, TEMPLE.z0 + TEMPLE.wall / 2, W, TEMPLE.wall],
    [CENTER.x, TEMPLE.z1 - TEMPLE.wall / 2, W, TEMPLE.wall],
    [TEMPLE.x0 + TEMPLE.wall / 2, CENTER.z, TEMPLE.wall, D - TEMPLE.wall * 2],
    [TEMPLE.x1 - TEMPLE.wall / 2, CENTER.z, TEMPLE.wall, D - TEMPLE.wall * 2],
  ];
  const wallGeometry = mergeGeometries(walls.map(([x, z, w, d]) => tiledBox(w, wallH, d, 8).translate(x, wallH / 2, z)));
  addMesh(group, wallGeometry, wallMat, { name: 'muros' });
  for (const [x, z, w, d] of walls) colliders.push(box(x, 0, z, w, wallH, d));

  // Pórtico hacia la Plaza Central (al este): dos torres y la puerta tapada por
  // bloques caídos
  const pylonZ = [CENTER.z - PORTAL.halfGap, CENTER.z + PORTAL.halfGap];
  const pylonX = TEMPLE.x1 + PORTAL.depth / 2;
  const pylons = pylonZ.map((z) => tiledBox(PORTAL.depth, top + 4, 10, 8).translate(pylonX, (top + 4) / 2, z));
  addMesh(group, mergeGeometries(pylons), wallMat, { name: 'pórtico' });
  for (const z of pylonZ) colliders.push(box(pylonX, 0, z, PORTAL.depth, top + 4, 10));
  const door = addMesh(group, new THREE.PlaneGeometry(7, 11), new THREE.MeshLambertMaterial({ color: 0x1d1912 }), { cast: false, name: 'puerta' });
  door.rotation.y = Math.PI / 2;
  door.position.set(TEMPLE.x1 + 0.02, TEMPLE.floorY + 5.5, CENTER.z);
  const rubble = [];
  for (let k = 0; k < 9; k++) {
    const w = random.range(1.6, 3);
    const h = random.range(1, 2.2);
    const g = tiledBox(w, h, random.range(1.4, 2.6), 4)
      .rotateY(random.range(-0.5, 0.5)).rotateZ(random.range(-0.25, 0.25))
      .translate(TEMPLE.x1 + random.range(1, PORTAL.depth - 0.5), h / 2 + (k > 5 ? 1.8 : 0), CENTER.z + random.range(-3.2, 3.2));
    rubble.push(g);
  }
  addMesh(group, mergeGeometries(rubble), wallMat, { name: 'bloques caídos' });
  colliders.push(box(TEMPLE.x1 + PORTAL.depth / 2, 0, CENTER.z, PORTAL.depth, 4.5, 8));

  // Columnas: base, fuste tallado, capitel de lirio abierto y ábaco
  const C = COLUMN;
  const abacusH = ROOF_Y - 1.4 - TEMPLE.floorY - C.capitalTop; // hasta la viga
  const baseGeometry = mergeGeometries([
    new THREE.CylinderGeometry(C.base, C.base * 1.04, C.baseH, 24).translate(0, C.baseH / 2, 0),
    tiledBox(3.1, abacusH, 3.1, 4).translate(0, C.capitalTop + abacusH / 2, 0),
  ]);
  const shaftGeometry = new THREE.CylinderGeometry(C.radius, C.radius * 1.03, C.shaftTop - C.baseH, 24, 1, true)
    .translate(0, (C.shaftTop + C.baseH) / 2, 0);
  const lathe = [[C.radius, 0], [C.radius * 1.05, 0.5], [C.radius * 1.35, 1.2], [C.capital * 0.92, 1.9], [C.capital, C.capitalTop - C.shaftTop]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const capitalGeometry = new THREE.LatheGeometry(lathe, 24).translate(0, C.shaftTop, 0);
  const columnSpots = COLUMNS.map((c) => ({ ...c, angle: random.range(0, Math.PI * 2) }));
  instanced(group, baseGeometry, stoneMat, columnSpots, 'bases y ábacos');
  instanced(group, shaftGeometry, shaftMat, columnSpots, 'fustes tallados');
  instanced(group, capitalGeometry, capitalMat, columnSpots, 'capiteles');
  // Colisión de las columnas: cilindros como los que se ven (base, fuste, la
  // parte baja del capitel y la de arriba con el ábaco)
  for (const c of COLUMNS) {
    colliders.push(
      cylinder(c.x, TEMPLE.floorY, c.z, C.base * 1.04, C.baseH),
      cylinder(c.x, TEMPLE.floorY + C.baseH, c.z, C.radius * 1.03, C.shaftTop - C.baseH),
      cylinder(c.x, TEMPLE.floorY + C.shaftTop, c.z, C.radius * 1.4, 1.2),
      cylinder(c.x, TEMPLE.floorY + C.shaftTop + 1.2, c.z, C.capital, ROOF_Y - TEMPLE.floorY - C.shaftTop - 1.2),
    );
  }

  // Salas: vigas sobre cada fila de columnas y en los bordes que dan a los
  // patios, de muro a muro; techo de losas de 2 m, menos las de los agujeros
  // (con bordes rotos al azar); abajo, el cielo raso azul con estrellas. Los
  // patios quedan a cielo abierto.
  const beams = [];
  const CELL = 2;
  const slabs = [];
  const ceiling = [];
  for (const hall of HALLS) {
    const rows = [...new Set(COLUMNS.map((c) => c.z))].filter((z) => z > hall.z0 && z < hall.z1);
    const edges = [hall.z0, hall.z1].filter((z) => z > INNER.z0 && z < INNER.z1);
    for (const z of [...rows, ...edges]) beams.push(tiledBox(INNER.x1 - INNER.x0, 1.4, 2.6, 8).translate(CENTER.x, ROOF_Y - 0.7, z));
    for (let x = INNER.x0 + CELL / 2; x < INNER.x1; x += CELL) {
      for (let z = hall.z0 + CELL / 2; z < hall.z1; z += CELL) {
        const near = HOLES.map((h) => Math.hypot(x - h.x, z - h.z) - h.r).reduce((a, b) => Math.min(a, b), Infinity);
        if (near < 0 || (near < 1 && random.chance(0.55))) continue;
        const tilt = near < 2.2 ? random.range(-0.06, 0.06) : 0; // las del borde, un poco caídas
        slabs.push(tiledBox(CELL, TEMPLE.roof, CELL, 4).rotateX(tilt).translate(x, ROOF_Y + TEMPLE.roof / 2 - Math.abs(tilt) * 2, z));
        ceiling.push(new THREE.PlaneGeometry(CELL, CELL).rotateX(Math.PI / 2).rotateX(tilt).translate(x, ROOF_Y - 0.01 - Math.abs(tilt) * 2, z));
      }
    }
    // Colisión del techo de la sala: entero (por los agujeros no se sale)
    colliders.push(box(CENTER.x, ROOF_Y, (hall.z0 + hall.z1) / 2, W, TEMPLE.roof + 10, hall.z1 - hall.z0));
  }
  addMesh(group, mergeGeometries(beams), wallMat, { name: 'vigas' });
  addMesh(group, mergeGeometries(slabs), stoneMat, { name: 'techo' });
  addMesh(group, mergeGeometries(ceiling), ceilingMat, { cast: false, name: 'cielo raso' });
  // Patios: una tapa invisible a la altura de los muros, para no salir del templo
  for (const court of COURTS) colliders.push(box(CENTER.x, WALL_TOP, (court.z0 + court.z1) / 2, W, 10, court.z1 - court.z0));

  // Palmeras gigantes, más rectas, que rompieron el piso y el techo
  const palm = createPalmGeometries({ lean: 0.25 });
  const palmSpots = PALMS.map((p) => ({ x: p.x, y: TEMPLE.floorY - 0.4, z: p.z, angle: random.range(0, Math.PI * 2), scale: PALM_SCALE }));
  instanced(group, palm.trunk, new THREE.MeshLambertMaterial({ color: palm.colors.trunk }), palmSpots, 'troncos de palmera');
  instanced(group, palm.crown, new THREE.MeshLambertMaterial({ color: palm.colors.crown, side: THREE.DoubleSide }), palmSpots, 'copas de palmera');
  const broken = [];
  for (const p of PALMS) {
    colliders.push(cylinder(p.x, TEMPLE.floorY - 0.4, p.z, p.radius * 1.05, WALL_TOP + 8));
    // Losas levantadas alrededor del tronco, pegadas a él: un anillo bajo, que
    // choca como un cilindro de 18 cm (la abeja chiquita lo rodea o sube; la
    // gigante pasa por encima: no tapa los pasos entre columnas)
    const ring = p.radius + 1.1;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + random.range(-0.3, 0.3);
      const r = p.radius + random.range(0.4, 0.7);
      broken.push(tiledBox(1.1, 0.16, 0.8, 4)
        .rotateZ(random.range(0.15, 0.3)).rotateY(-a)
        .translate(p.x + Math.cos(a) * r, TEMPLE.floorY + 0.12, p.z + Math.sin(a) * r));
    }
    colliders.push(cylinder(p.x, TEMPLE.floorY, p.z, ring, 0.18));
  }
  addMesh(group, mergeGeometries(broken), stoneMat, { name: 'losas rotas' });

  // Haces de luz: dos conos transparentes por agujero (el de adentro, más
  // fuerte), en la dirección del sol, del techo al piso
  const sun = new THREE.Vector3(SUN.x, SUN.y, SUN.z);
  const length = TEMPLE.height / SUN.y;
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sun);
  const shaftAlpha = shaftTexture();
  const lightMat = (opacity) => new THREE.MeshBasicMaterial({
    color: LIGHT_COLOR, alphaMap: shaftAlpha, transparent: true, opacity, side: THREE.DoubleSide,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const outer = [];
  const inner = [];
  const spots = [];
  const motes = []; // { x, z (agujero), r, s (0 abajo a 1 arriba), a, speed }
  for (const h of HOLES) {
    const mid = new THREE.Vector3(h.x, ROOF_Y, h.z).addScaledVector(sun, -length / 2);
    const m4 = new THREE.Matrix4().compose(mid, turn, new THREE.Vector3(1, 1, 1));
    outer.push(new THREE.CylinderGeometry(h.r * 0.95, h.r * 1.05, length, 20, 1, true).applyMatrix4(m4));
    inner.push(new THREE.CylinderGeometry(h.r * 0.55, h.r * 0.6, length, 16, 1, true).applyMatrix4(m4));
    const foot = new THREE.Vector3(h.x, ROOF_Y, h.z).addScaledVector(sun, -length);
    spots.push(new THREE.CircleGeometry(h.r * 1.1, 24).rotateX(-Math.PI / 2).translate(foot.x, TEMPLE.floorY + 0.02, foot.z));
    for (let k = 0; k < 26; k++) {
      motes.push({ hole: h, r: Math.sqrt(random.next()) * h.r * 0.85, a: random.range(0, Math.PI * 2), s: random.next(), speed: random.range(0.004, 0.012) });
    }
  }
  addMesh(group, mergeGeometries(outer), lightMat(0.1), { cast: false, receive: false, name: 'haces de luz' }).renderOrder = 2;
  addMesh(group, mergeGeometries(inner), lightMat(0.12), { cast: false, receive: false, name: 'haces de luz (centro)' }).renderOrder = 2;
  const spotMat = new THREE.MeshBasicMaterial({ color: LIGHT_COLOR, transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2 });
  addMesh(group, mergeGeometries(spots), spotMat, { cast: false, receive: false, name: 'manchas de luz' });

  // Polvo que flota en los haces
  const motePositions = new Float32Array(motes.length * 3);
  const moteGeometry = new THREE.BufferGeometry();
  moteGeometry.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const dust = new THREE.Points(moteGeometry, new THREE.PointsMaterial({
    color: 0xfff1cf, size: 0.06, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  dust.frustumCulled = false;
  dust.name = 'polvo';
  group.add(dust);

  // Niebla baja: tres planos que se mueven despacio
  const mist = mistTexture();
  const mistLayers = [[0.35, 0.45], [0.9, 0.32], [1.6, 0.2]].map(([y, opacity], k) => {
    const map = mist.clone();
    map.needsUpdate = true;
    map.offset.set(k * 0.37, k * 0.21);
    const mesh = addMesh(group, new THREE.PlaneGeometry(INNER.x1 - INNER.x0, INNER.z1 - INNER.z0).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xd6dcd4, map, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }),
      { cast: false, receive: false, name: 'niebla baja' });
    mesh.position.set((INNER.x0 + INNER.x1) / 2, TEMPLE.floorY + y, (INNER.z0 + INNER.z1) / 2);
    mesh.renderOrder = 1;
    return { map, speed: [0.004 + k * 0.002, 0.002 - k * 0.0015] };
  });

  let time = 0;
  function update(dt) {
    time += dt;
    for (const layer of mistLayers) {
      layer.map.offset.x += layer.speed[0] * dt;
      layer.map.offset.y += layer.speed[1] * dt;
    }
    motes.forEach((d, i) => {
      d.s = (d.s + d.speed * dt) % 1;
      const a = d.a + time * 0.15;
      const along = length * (1 - d.s);
      motePositions[i * 3] = d.hole.x - sun.x * along + Math.cos(a) * d.r;
      motePositions[i * 3 + 1] = ROOF_Y - sun.y * along;
      motePositions[i * 3 + 2] = d.hole.z - sun.z * along + Math.sin(a) * d.r;
    });
    moteGeometry.attributes.position.needsUpdate = true;
  }
  update(0);

  return { group, colliders, update };
}

// --- Selva alrededor -----------------------------------------------------------------

// Mientras se juega el capítulo 2, la ciudad no se dibuja (main.js): alrededor
// del templo hay una selva de palmeras gigantes (de 30 a 55 m), que entre la
// niebla se ven como siluetas por encima de los muros. Sin sombras (no oscurecen
// los patios) y con dos llamadas de dibujo en total.
const JUNGLE = { count: 170, near: 4, far: 70, scale: [3.4, 6], lean: 0.7 };

export function createJungle() {
  const random = createRandom('templo:selva');
  const palm = createPalmGeometries({ lean: JUNGLE.lean });
  const spots = [];
  for (let tries = 0; spots.length < JUNGLE.count && tries < 20000; tries++) {
    const x = random.range(TEMPLE.x0 - JUNGLE.far, TEMPLE.x1 + JUNGLE.far);
    const z = random.range(TEMPLE.z0 - JUNGLE.far, TEMPLE.z1 + JUNGLE.far);
    // Distancia al templo (0 adentro): entre near y far
    const d = Math.hypot(Math.max(TEMPLE.x0 - x, 0, x - TEMPLE.x1), Math.max(TEMPLE.z0 - z, 0, z - TEMPLE.z1));
    if (d < JUNGLE.near || d > JUNGLE.far) continue;
    if (x > TEMPLE.x1 && Math.abs(z - CENTER.z) < PORTAL.halfGap + 6 && d < 20) continue; // frente al pórtico
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 6)) continue;
    spots.push({ x, y: 0, z, angle: random.range(0, Math.PI * 2), scale: random.range(...JUNGLE.scale) });
  }
  const group = new THREE.Group();
  group.name = 'selva';
  const add = (geometry, color, extra) => {
    const mesh = instanced(group, geometry, new THREE.MeshLambertMaterial({ color, ...extra }), spots, 'selva');
    mesh.castShadow = false;
    mesh.receiveShadow = false;
  };
  add(palm.trunk, 0x5b4632);
  add(palm.crown, 0x2f5a2c, { side: THREE.DoubleSide });
  return group;
}

// --- Tuberías ----------------------------------------------------------------------

// Un caño de hormigón que sale del muro hacia el salón, con la boca oscura. El
// grupo mira hacia +z local (la boca) y se gira hacia pipe.dir. (También lo usa
// el laboratorio del capítulo 3.)
export function createPipeMesh() {
  const P = PIPE;
  const length = P.out + 0.1; // se mete 10 cm en el muro
  const ring = new THREE.CylinderGeometry(P.outer, P.outer, length, 14, 1, true).rotateX(Math.PI / 2);
  const inside = new THREE.CylinderGeometry(P.inner, P.inner, length, 14, 1, true).rotateX(Math.PI / 2).scale(-1, 1, 1);
  const lip = new THREE.RingGeometry(P.inner, P.outer, 14).translate(0, 0, length / 2);
  const concrete = new THREE.MeshLambertMaterial({ color: 0x9a958a, side: THREE.DoubleSide });
  const g = new THREE.Group();
  const tube = new THREE.Mesh(mergeGeometries([ring, inside, lip]), concrete);
  tube.position.z = length / 2 - 0.1;
  tube.castShadow = true;
  const dark = new THREE.Mesh(new THREE.CircleGeometry(P.inner, 14), new THREE.MeshBasicMaterial({ color: 0x050607 }));
  dark.position.z = P.out - 0.4;
  g.add(tube, dark);
  return g;
}

// Reja de la tubería de llegada: barrotes verticales en la boca
function createGrate() {
  const bars = [];
  for (let k = -2; k <= 2; k++) bars.push(new THREE.BoxGeometry(0.02, PIPE.outer * 2, 0.02).translate(k * 0.07, 0, 0));
  bars.push(new THREE.BoxGeometry(PIPE.outer * 2, 0.025, 0.025));
  const mesh = new THREE.Mesh(mergeGeometries(bars), new THREE.MeshLambertMaterial({ color: 0x3b3530 }));
  mesh.position.z = PIPE.out + 0.02;
  return mesh;
}

// Las tuberías del templo (templo-plano.js: PIPES). Cada una: aparece saliendo
// del muro (appear), se abre (open: saca la reja) y avisa si la abeja está
// adentro (inside). Las cajas de colisión las suma juego2.js cuando aparecen.
export function createTemplePipes() {
  const group = new THREE.Group();
  group.name = 'tuberías del templo';
  const pipes = PIPES.map((p, index) => {
    const mesh = createPipeMesh();
    const holder = new THREE.Group();
    holder.add(mesh);
    holder.position.set(p.x, PIPE.axisY, p.z);
    holder.rotation.y = Math.atan2(p.dir.x, p.dir.z);
    holder.visible = false;
    let grate = null;
    if (p.opensAt > p.appearsAt) {
      grate = createGrate();
      mesh.add(grate);
    }
    group.add(holder);
    // Colisión: cuatro cajas alrededor del agujero (arriba, abajo y a los costados)
    const t = PIPE.outer - PIPE.inner;
    const alongZ = p.dir.x === 0;
    const cx = p.x + (p.dir.x * PIPE.out) / 2;
    const cz = p.z + (p.dir.z * PIPE.out) / 2;
    const side = (offset, w, h, y) => (alongZ
      ? box(cx + offset, y, cz, w, h, PIPE.out)
      : box(cx, y, cz + offset, PIPE.out, h, w));
    const colliders = [
      side(0, PIPE.outer * 2, t, PIPE.axisY + PIPE.inner),
      side(0, PIPE.outer * 2, t, PIPE.axisY - PIPE.outer),
      side(-PIPE.inner - t / 2, t, PIPE.inner * 2, PIPE.axisY - PIPE.inner),
      side(PIPE.inner + t / 2, t, PIPE.inner * 2, PIPE.axisY - PIPE.inner),
    ];
    // La reja tapa la boca
    const grateCollider = grate ? (alongZ
      ? box(p.x, PIPE.axisY - PIPE.inner, p.z + p.dir.z * (PIPE.out - 0.02), PIPE.inner * 2, PIPE.inner * 2, 0.06)
      : box(p.x + p.dir.x * (PIPE.out - 0.02), PIPE.axisY - PIPE.inner, p.z, 0.06, PIPE.inner * 2, PIPE.inner * 2)) : null;
    return { ...p, index, holder, mesh, grate, colliders, grateCollider, shown: false, open: false, slide: 1 };
  });

  const SLIDE = 2; // s que tarda en salir del muro

  /** Aparece (sale del muro). instant: ya afuera (al empezar, o para probar). */
  function appear(i, { instant = false } = {}) {
    const p = pipes[i];
    if (p.shown) return;
    p.shown = true;
    p.holder.visible = true;
    p.slide = instant ? 1 : 0;
    if (p.opensAt <= p.appearsAt) p.open = true;
  }
  /** Saca la reja. */
  function open(i) {
    const p = pipes[i];
    p.open = true;
    if (p.grate) p.grate.visible = false;
  }
  /** ¿p ({ x, y, z }) está dentro de la tubería i? (pasó la boca) */
  function inside(i, q) {
    const p = pipes[i];
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    const along = dx * p.dir.x + dz * p.dir.z;
    const across = Math.abs(dx * p.dir.z - dz * p.dir.x);
    return across < PIPE.inner && Math.abs(q.y - PIPE.axisY) < PIPE.inner && along > -0.3 && along < PIPE.out - 0.05;
  }
  function update(dt) {
    for (const p of pipes) {
      if (!p.shown || p.slide >= 1) continue;
      p.slide = Math.min(1, p.slide + dt / SLIDE);
      const t = p.slide * p.slide * (3 - 2 * p.slide);
      p.mesh.position.z = -(PIPE.out + 0.2) * (1 - t); // desde adentro del muro
    }
  }
  return { group, pipes, appear, open, inside, update };
}
