import * as THREE from 'three';

// Halos: cuadrados que miran a la cámara, aditivos, que laten o titilan (blink:
// 0, fijo; si no, ese ritmo en Hz, cada uno con su desfase). Se ven de lejos: la
// niebla los apaga solo a medias. Los usan la terraza de la Reina (torre.js), el
// capítulo 4 (juego4.js) y los destellos dorados de los Lirios Lazo (lirios.js).
export function createGlows(points, { color, size, strength = 1, blink = 0, fogKeep = 0.5 }) {
  const phase = new Float32Array(points.length).map((_, i) => i * 1.7);
  const geometry = new THREE.PlaneGeometry(1, 1);
  geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uStrength: { value: strength },
    }]),
    fog: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying vec2 vUv;
      varying float vDepth;
      varying float vPhase;
      void main() {
        vUv = uv;
        vPhase = aPhase;
        vec3 center = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float size = length(instanceMatrix[0].xyz);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec4 mv = viewMatrix * vec4(center + (right * position.x + up * position.y) * size, 1.0);
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uStrength;
      uniform float fogNear;
      uniform float fogFar;
      varying vec2 vUv;
      varying float vDepth;
      varying float vPhase;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float a = pow(max(1.0 - d, 0.0), 2.0) + 0.6 * pow(max(1.0 - d, 0.0), 8.0);
        float on = ${blink > 0 ? `smoothstep(-0.2, 0.4, sin(uTime * ${(blink * Math.PI * 2).toFixed(3)} + vPhase))` : '1.0'};
        float fog = 1.0 - ${(1 - fogKeep).toFixed(2)} * smoothstep(fogNear, fogFar, vDepth);
        gl_FragColor = vec4(uColor * a * on * uStrength * fog, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, points.length);
  const matrix = new THREE.Matrix4();
  points.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(p.x, p.y, p.z)));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return { mesh, update(dt) { material.uniforms.uTime.value += dt; }, material };
}
