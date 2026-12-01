import * as THREE from 'three';

// Polen pegajoso de los Lirios Lazo (capítulo 2): bolitas ámbar que se lanzan
// con el clic izquierdo, hacia donde mira la abeja, y caen apenas. Al pegarle a
// un bicho, avisan; al pegarle a una pared, una columna o el piso, quedan
// pegadas como una mancha que se va al rato.

export const SHOT = { speed: 20, gravity: 5, life: 2.5, trail: 3 };
const SPLATS = 12;
const SPLAT_LIFE = 6; // s

// colliders: cajas { x, y, z, w, h, d } (con y = base) contra las que choca;
// floorAt(x, z): altura del piso
export function createPollenShots({ colliders, floorAt }) {
  const group = new THREE.Group();
  group.name = 'polen lanzado';
  const glow = new THREE.MeshLambertMaterial({ color: 0xffb627, emissive: 0xc77800, emissiveIntensity: 0.8 });
  const ball = new THREE.SphereGeometry(1, 8, 6);
  const shots = [];
  const splats = Array.from({ length: SPLATS }, () => {
    const mesh = new THREE.Mesh(ball, glow);
    mesh.visible = false;
    group.add(mesh);
    return { mesh, age: Infinity, size: 0 };
  });
  let nextSplat = 0;

  function splat(p, size, flat) {
    const s = splats[nextSplat];
    nextSplat = (nextSplat + 1) % SPLATS;
    s.mesh.position.copy(p);
    s.size = size * 1.8;
    s.flat = flat;
    s.age = 0;
    s.mesh.visible = true;
  }

  /** Lanza una bolita desde origin (Vector3) hacia dir (Vector3, unitario); size: radio. */
  function launch(origin, dir, size) {
    const meshes = Array.from({ length: SHOT.trail + 1 }, (_, k) => {
      const mesh = new THREE.Mesh(ball, glow);
      mesh.scale.setScalar(size * (1 - k * 0.22));
      mesh.position.copy(origin);
      group.add(mesh);
      return mesh;
    });
    shots.push({
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(SHOT.speed).add(new THREE.Vector3(0, 0.8, 0)),
      size, age: 0, meshes, history: [],
    });
  }

  function remove(i) {
    for (const mesh of shots[i].meshes) group.remove(mesh);
    shots.splice(i, 1);
  }

  const inBox = (b, p, r) => p.y > b.y - r && p.y < b.y + b.h + r && (b.round
    ? Math.hypot(p.x - b.x, p.z - b.z) < b.w / 2 + r
    : Math.abs(p.x - b.x) < b.w / 2 + r && Math.abs(p.z - b.z) < b.d / 2 + r);

  // targets: [{ touches(p, r), hit(point) }]. Devuelve cuántos bichos tocó.
  function update(dt, targets) {
    let hits = 0;
    for (let i = shots.length - 1; i >= 0; i--) {
      const s = shots[i];
      s.age += dt;
      s.vel.y -= SHOT.gravity * dt;
      s.history.unshift(s.pos.clone());
      if (s.history.length > SHOT.trail * 2) s.history.pop();
      s.pos.addScaledVector(s.vel, dt);
      const target = targets.find((t) => t.touches(s.pos, s.size));
      if (target) {
        target.hit(s.pos);
        hits++;
        remove(i);
        continue;
      }
      const floor = floorAt(s.pos.x, s.pos.z);
      if (s.pos.y < floor + s.size) {
        s.pos.y = floor + s.size * 0.3;
        splat(s.pos, s.size, true);
        remove(i);
        continue;
      }
      if (colliders.some((b) => inBox(b, s.pos, s.size)) || s.age > SHOT.life) {
        if (s.age <= SHOT.life) splat(s.pos, s.size, false);
        remove(i);
        continue;
      }
      // La bolita y su estela (las posiciones de los cuadros anteriores)
      s.meshes[0].position.copy(s.pos);
      for (let k = 1; k < s.meshes.length; k++) {
        const h = s.history[Math.min(s.history.length - 1, k * 2 - 1)];
        if (h) s.meshes[k].position.copy(h);
      }
    }
    for (const s of splats) {
      if (!s.mesh.visible) continue;
      s.age += dt;
      const left = 1 - Math.max(0, s.age - SPLAT_LIFE + 1);
      if (left <= 0) {
        s.mesh.visible = false;
        continue;
      }
      const grow = Math.min(1, s.age * 12);
      s.mesh.scale.set(s.size * grow * left, s.size * (s.flat ? 0.25 : 0.6) * grow * left, s.size * grow * left);
    }
    return hits;
  }

  return { group, launch, update, get flying() { return shots.length; } };
}
