import * as THREE from 'three';

const TAU = Math.PI * 2;
export const TREE_BASE_Y = -3.15;
export const TREE_HEIGHT = 6.95;
export const TREE_BASE_RADIUS = 2.68;
export const TREE_TURNS = 4.75;

/**
 * Shared sculptural canopy radius profile for the galaxy tree, spiral ribbon, and photo anchors.
 * t in [0, 1] from bottom of tree to apex.
 */
export function getGalaxyCanopyRadius(t) {
  const rem = Math.max(0, 1 - Math.max(0, Math.min(1, t)));
  // Graceful slight flare near base, tapering smoothly to apex
  const baseCone = Math.pow(rem, 0.88) * TREE_BASE_RADIUS;
  const tierRipple = 1.0 + 0.055 * Math.sin(t * TAU * 4.5);
  return baseCone * tierRipple;
}

export function getHelixPoint(t, angleOffset = 0, radiusScale = 1.0) {
  const r = getGalaxyCanopyRadius(t) * radiusScale;
  const angle = t * TAU * TREE_TURNS + 0.4 + angleOffset;
  const y = TREE_BASE_Y + 0.28 + t * (TREE_HEIGHT - 0.48);
  return { r, angle, y, x: Math.cos(angle) * r, z: Math.sin(angle) * r };
}

export class SpiralRibbon {
  constructor(theme) {
    this.group = new THREE.Group();

    const segments = 320;
    const positions = new Float32Array((segments + 1) * 2 * 3);
    const uvs = new Float32Array((segments + 1) * 2 * 2);
    const indices = [];

    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const { angle, y, r } = getHelixPoint(t, 0, 1.03);
      const halfW = (0.19 * Math.pow(1 - t, 0.55) + 0.018) * (0.88 + 0.16 * Math.sin(t * TAU * 3.0));

      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      // Slight outward & vertical ribbon tilt
      const topR = r + halfW * 0.22;
      const botR = r + halfW * 0.45;
      const idx0 = i * 2;
      const idx1 = i * 2 + 1;

      positions[idx0 * 3] = cosA * topR;
      positions[idx0 * 3 + 1] = y + halfW;
      positions[idx0 * 3 + 2] = sinA * topR;

      positions[idx1 * 3] = cosA * botR;
      positions[idx1 * 3 + 1] = y - halfW;
      positions[idx1 * 3 + 2] = sinA * botR;

      uvs[idx0 * 2] = t;
      uvs[idx0 * 2 + 1] = 0;
      uvs[idx1 * 2] = t;
      uvs[idx1 * 2 + 1] = 1;

      if (i < segments) {
        const a = idx0;
        const b = idx1;
        const c = idx0 + 2;
        const d = idx1 + 2;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);

    this.uniforms = {
      uTime: { value: 0 },
      uGrowth: { value: 1 },
      uScatter: { value: 0 },
      uColorA: { value: new THREE.Color(theme.ribbonColor) },
      uColorB: { value: new THREE.Color(theme.ribbonGlow) }
    };
    this._targetColorA = new THREE.Color(theme.ribbonColor);
    this._targetColorB = new THREE.Color(theme.ribbonGlow);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uGrowth;
        uniform float uScatter;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec2 vUv;
        void main() {
          float growthMask = smoothstep(vUv.x - 0.04, vUv.x + 0.03, uGrowth);
          float edge = sin(vUv.y * 3.14159265);
          float core = pow(edge, 1.8);
          float shimmer = 0.65 + 0.35 * sin(vUv.x * 38.0 - uTime * 2.4);
          float sparkle = pow(max(0.0, sin(vUv.x * 115.0 + uTime * 3.1) * sin(vUv.y * 12.0)), 6.0);
          float endFade = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.9, vUv.x);
          float topAtten = mix(1.0, 0.46, smoothstep(0.32, 0.94, vUv.x));
          float scatterFade = 1.0 - smoothstep(0.0, 0.65, uScatter);

          vec3 col = mix(uColorA, uColorB, core * 0.55 + shimmer * 0.35) + vec3(1.0, 0.96, 0.88) * sparkle * 0.55;
          float alpha = (core * 0.28 * shimmer + sparkle * 0.36) * endFade * topAtten * growthMask * scatterFade;
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col * 1.12, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.group.add(this.mesh);
  }

  setTheme(theme, instant = false) {
    this._targetColorA.set(theme.ribbonColor);
    this._targetColorB.set(theme.ribbonGlow);
    if (instant) {
      this.uniforms.uColorA.value.copy(this._targetColorA);
      this.uniforms.uColorB.value.copy(this._targetColorB);
    }
  }

  update(time, dt, growth, scatter) {
    this.uniforms.uTime.value = time;
    this.uniforms.uGrowth.value = growth;
    this.uniforms.uScatter.value = scatter;

    const lerpRate = Math.min(1, dt * 4.5);
    this.uniforms.uColorA.value.lerp(this._targetColorA, lerpRate);
    this.uniforms.uColorB.value.lerp(this._targetColorB, lerpRate);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
