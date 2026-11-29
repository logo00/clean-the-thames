// Thames water: a gently heaving polygon sheet with a slightly pixelated, limited-palette look.
// Each water vertex carries the ground height beneath it (aGround), so the shader knows the depth:
// shallow water is browner and more see-through, and a broken foam line marks where it laps the bank.
import * as THREE from 'three';

const vertexShader = /* glsl */ `
  uniform float uTime;
  uniform float uLevel;
  attribute float aGround;
  varying vec3 vWorld;
  varying float vGround;
  #include <fog_pars_vertex>

  float swell(vec2 p, float t) {
    return 0.075 * sin(t * 0.85 + p.x * 0.035 + p.y * 0.02)
         + 0.035 * sin(t * 1.6 - p.x * 0.11 + p.y * 0.06)
         + 0.02  * sin(t * 2.3 + p.x * 0.23 - p.y * 0.17);
  }

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    world.y = uLevel + swell(world.xz, uTime);
    vWorld = world.xyz;
    vGround = aGround;
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uFoam;
  uniform vec3 uTint;
  uniform vec3 uGlow;
  varying vec3 vWorld;
  varying float vGround;
  #include <fog_pars_fragment>

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }

  void main() {
    // Snap to a coarse world grid and step time slightly: this gives the pixelated feel.
    vec2 cell = (floor(vWorld.xz / uPixel) + 0.5) * uPixel;
    float t = floor(uTime * 10.0) / 10.0;
    float depth = vWorld.y - vGround;

    float n = vnoise(cell * 0.12 + vec2(t * 0.35, t * 0.05)) * 0.6
            + vnoise(cell * 0.45 + vec2(t * 0.6, -t * 0.12)) * 0.4;
    float band = floor(n * 4.0) / 4.0;   // limited palette

    vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 2.2, depth));
    col *= 0.86 + band * 0.26;

    float glint = step(0.93, vnoise(cell * 0.9 + vec2(t * 1.3, t * 0.4)));
    col = mix(col, vec3(0.88, 0.9, 0.86), glint * 0.35);

    float lap = 0.025 + 0.02 * (0.5 + 0.5 * sin(uTime * 1.9 + cell.x * 0.35 + cell.y * 0.21));
    float foamNoise = vnoise(cell * 2.6 + vec2(t * 0.8, 0.0));
    float foam = (1.0 - step(lap, depth)) * step(0.5, foamNoise);
    col = mix(col, uFoam, foam * 0.5);

    float alpha = mix(0.55, 0.95, smoothstep(0.0, 0.9, depth));
    alpha = max(alpha, foam * 0.7);
    // time of day: tint and darken, plus warm glints of lamplight at dusk
    col *= uTint;
    col += uGlow * glint * 1.4;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

export function createWaterMaterial({ pixel = 0.4, level = 0 } = {}) {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uLevel: { value: level },
      uPixel: { value: pixel },
      uDeep: { value: new THREE.Color('#4b5a4c') },
      uShallow: { value: new THREE.Color('#7d7a5c') },
      uFoam: { value: new THREE.Color('#d8d5c6') },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uGlow: { value: new THREE.Color(0, 0, 0) },
    },
  ]);
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
  return {
    material,
    update(time) { uniforms.uTime.value = time; },
    setLevel(y) { uniforms.uLevel.value = y; },
    /** Time-of-day colour: multiply (tint) and lamplight sparkle (glow). */
    setLight(tint, glow) { uniforms.uTint.value.copy(tint); uniforms.uGlow.value.copy(glow); },
  };
}
