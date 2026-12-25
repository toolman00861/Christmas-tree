import * as THREE from 'three';
import {
  TREE_BASE_Y,
  TREE_HEIGHT,
  getGalaxyCanopyRadius,
  getHelixPoint
} from './SpiralRibbon.js';

const TAU = Math.PI * 2;

class FastRNG {
  constructor(seed = 20261225) {
    this.s = seed | 0 || 1;
  }
  rand() {
    let x = this.s;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.s = x;
    return (x >>> 0) / 4294967296;
  }
  between(a, b) {
    return a + (b - a) * this.rand();
  }
  normal(mean = 0, std = 1) {
    const u1 = Math.max(1e-7, this.rand());
    const u2 = this.rand();
    return mean + std * Math.sqrt(-2 * Math.log(u1)) * Math.cos(TAU * u2);
  }
}

/**
 * Multi-layered GPU Galaxy Particle Christmas Tree:
 * 1. Main spiral canopy particles (dense luminous foliage & helical stardust)
 * 2. Hanging tassel dust cascading off the spiral tiers
 * 3. Sparkling ornament bokeh orbs & 4-point star glints
 * 4. 12-ring rippled galaxy stardust disc with 4 spiral arms at the base
 * 5. SDF 5-pointed apex star + multi-hue burst sparkles
 */
export class GalaxyTreeMesh {
  constructor(theme, qualityPreset) {
    this.group = new THREE.Group();
    this.theme = theme;
    this.quality = qualityPreset;
    this.apexY = TREE_BASE_Y + TREE_HEIGHT + 0.08;

    this._initThemeUniforms(theme);
    this._buildParticleSystem(qualityPreset);
    this._buildApexStar();
  }

  _initThemeUniforms(theme) {
    const mk = (hex) => new THREE.Color(hex);
    this.uniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uGrowth: { value: 1.0 },
      uScatter: { value: 0.0 },
      uDensityComp: { value: this.quality.densityComp ?? 0.86 },
      uPointSizeScale: { value: this.quality.pointSizeScale ?? 0.94 },
      uPrimary: { value: mk(theme.treePrimary) },
      uSecondary: { value: mk(theme.treeSecondary) },
      uAccent: { value: mk(theme.treeAccent) },
      uSpark: { value: mk(theme.treeSpark) },
      uBaseInner: { value: mk(theme.baseInner) },
      uBaseOuter: { value: mk(theme.baseOuter) },
      uOrnA: { value: mk(theme.ornamentColors[0]) },
      uOrnB: { value: mk(theme.ornamentColors[1]) },
      uOrnC: { value: mk(theme.ornamentColors[2]) },
      uOrnD: { value: mk(theme.ornamentColors[3]) }
    };

    this._targets = {
      uPrimary: mk(theme.treePrimary),
      uSecondary: mk(theme.treeSecondary),
      uAccent: mk(theme.treeAccent),
      uSpark: mk(theme.treeSpark),
      uBaseInner: mk(theme.baseInner),
      uBaseOuter: mk(theme.baseOuter),
      uOrnA: mk(theme.ornamentColors[0]),
      uOrnB: mk(theme.ornamentColors[1]),
      uOrnC: mk(theme.ornamentColors[2]),
      uOrnD: mk(theme.ornamentColors[3]),
      starCore: mk(theme.starCore),
      starGlow: mk(theme.starGlow)
    };
  }

  _buildParticleSystem(preset) {
    const nTree = preset.treeParticles;
    const nTassel = preset.tasselParticles;
    const nOrnament = preset.ornamentParticles;
    const nFloor = preset.floorParticles;
    const total = nTree + nTassel + nOrnament + nFloor;
    this._particleCount = total;

    const positions = new Float32Array(total * 3);
    const nebulaPos = new Float32Array(total * 3);
    const meta = new Float32Array(total * 4); // x: heightT (0..1), y: size, z: phase, w: kind
    const colorMix = new Float32Array(total * 4); // weights for palette blending

    const rng = new FastRNG(20261225);
    let idx = 0;

    const writeNebula = (i, radiusBias = 1.0) => {
      const arm = (i % 3) * (TAU / 3);
      const u = Math.pow(rng.rand(), 0.62);
      const r = (2.6 + u * 8.4) * radiusBias;
      const theta = arm + r * 0.42 + rng.normal(0, 0.58);
      const y = rng.normal(0.35, 2.35 * (1.05 - u * 0.45));
      nebulaPos[i * 3] = Math.cos(theta) * r;
      nebulaPos[i * 3 + 1] = y;
      nebulaPos[i * 3 + 2] = Math.sin(theta) * r;
    };

    // 1. Main Tree Body & Helical Stardust Ribbons (kind = 0)
    for (let i = 0; i < nTree; i += 1, idx += 1) {
      // Bias slightly denser near lower-mid canopy where surface area is larger
      const u = rng.rand();
      const t = 1.0 - Math.pow(1.0 - u, 0.62);
      const onHelixBand = rng.rand() < 0.62;

      let x;
      let y;
      let z;
      let radialFrac;

      if (onHelixBand) {
        const strand = rng.rand() < 0.72 ? 0 : Math.PI;
        const hp = getHelixPoint(t, strand, 1.0);
        const spreadR = rng.normal(0, 0.16 * (1 - t * 0.62) + 0.03);
        const spreadY = rng.normal(0, 0.14 * (1 - t * 0.55) + 0.025);
        const r = Math.max(0.03, hp.r + spreadR);
        const a = hp.angle + rng.normal(0, 0.12);
        x = Math.cos(a) * r;
        y = hp.y + spreadY;
        z = Math.sin(a) * r;
        radialFrac = 0.85 + rng.rand() * 0.15;
      } else {
        // Volumetric pine canopy body
        const maxR = getGalaxyCanopyRadius(t);
        radialFrac = Math.pow(rng.rand(), 0.36); // denser near outer shell
        const r = maxR * radialFrac;
        const a = rng.rand() * TAU;
        x = Math.cos(a) * r;
        y = TREE_BASE_Y + 0.28 + t * (TREE_HEIGHT - 0.48) + rng.normal(0, 0.07);
        z = Math.sin(a) * r;
      }

      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      writeNebula(idx, 1.0);

      const isGoldAccent = onHelixBand ? rng.rand() < 0.34 : rng.rand() < 0.12;
      const isWhiteSpark = rng.rand() < 0.05;
      meta[idx * 4] = t;
      meta[idx * 4 + 1] = (isWhiteSpark ? 5.8 : isGoldAccent ? 4.4 : 2.8) + Math.pow(rng.rand(), 2.8) * 4.5;
      meta[idx * 4 + 2] = rng.rand() * TAU;
      meta[idx * 4 + 3] = 0.0; // tree particle

      colorMix[idx * 4] = radialFrac; // 0=secondary inner, 1=primary outer
      colorMix[idx * 4 + 1] = isGoldAccent ? 0.78 + rng.rand() * 0.22 : 0.0;
      colorMix[idx * 4 + 2] = isWhiteSpark ? 0.85 : 0.0;
      colorMix[idx * 4 + 3] = (onHelixBand ? 0.26 : 0.16) + radialFrac * 0.14;
    }

    // 2. Hanging Tassels along Helical Edges (kind = 1)
    for (let i = 0; i < nTassel; i += 1, idx += 1) {
      const t = 1.0 - Math.pow(1.0 - rng.rand(), 0.7);
      const hp = getHelixPoint(t, rng.rand() < 0.5 ? 0 : Math.PI, 1.02);
      const drop = Math.pow(rng.rand(), 1.35) * (0.48 * (1 - t * 0.55) + 0.08);
      const a = hp.angle + rng.normal(0, 0.06);
      const r = hp.r + rng.normal(0, 0.05) + drop * 0.12;

      positions[idx * 3] = Math.cos(a) * r;
      positions[idx * 3 + 1] = hp.y - drop;
      positions[idx * 3 + 2] = Math.sin(a) * r;
      writeNebula(idx, 1.08);

      meta[idx * 4] = t;
      meta[idx * 4 + 1] = (2.4 + rng.rand() * 3.8) * (1.0 - drop * 0.55);
      meta[idx * 4 + 2] = rng.rand() * TAU;
      meta[idx * 4 + 3] = 1.0;

      colorMix[idx * 4] = 0.75;
      colorMix[idx * 4 + 1] = 0.65 + rng.rand() * 0.35;
      colorMix[idx * 4 + 2] = rng.rand() < 0.16 ? 0.6 : 0.0;
      colorMix[idx * 4 + 3] = (0.34 - drop * 0.25);
    }

    // 3. Large Sparkling Ornament Bokeh & Star Glints (kind = 2)
    for (let i = 0; i < nOrnament; i += 1, idx += 1) {
      const t = 0.04 + (1.0 - Math.pow(1.0 - rng.rand(), 0.72)) * 0.92;
      const hp = getHelixPoint(t, rng.rand() * TAU, 0.99 + rng.rand() * 0.07);
      positions[idx * 3] = hp.x;
      positions[idx * 3 + 1] = hp.y + rng.normal(0, 0.08);
      positions[idx * 3 + 2] = hp.z;
      writeNebula(idx, 0.95);

      const isCrossStar = rng.rand() < 0.34;
      meta[idx * 4] = t;
      meta[idx * 4 + 1] = (isCrossStar ? 10.8 : 7.2) + rng.rand() * 6.2;
      meta[idx * 4 + 2] = rng.rand() * TAU;
      meta[idx * 4 + 3] = isCrossStar ? 2.5 : 2.0;

      const slot = Math.floor(rng.rand() * 4);
      colorMix[idx * 4] = slot === 0 ? 1 : 0;
      colorMix[idx * 4 + 1] = slot === 1 ? 1 : 0;
      colorMix[idx * 4 + 2] = slot === 2 ? 1 : 0;
      colorMix[idx * 4 + 3] = slot === 3 ? 1 : 0;
    }

    // 4. Galaxy Stardust Base: 12 Rippled Rings + 4 Spiral Arms (kind = 3)
    for (let i = 0; i < nFloor; i += 1, idx += 1) {
      const isRing = rng.rand() < 0.44;
      let r;
      let a;
      if (isRing) {
        const ringIdx = Math.floor(rng.rand() * 12);
        const baseR = 0.9 + (ringIdx / 11) * 7.8;
        r = baseR + rng.normal(0, 0.14);
        a = rng.rand() * TAU;
      } else {
        const u = Math.pow(rng.rand(), 0.72);
        r = 0.75 + u * 11.2;
        const arm = (i % 4) * (TAU / 4);
        a = arm + r * 0.45 + rng.normal(0, 0.42 + u * 0.55);
      }

      const rippleY = Math.sin(r * 2.2) * 0.055;
      positions[idx * 3] = Math.cos(a) * r;
      positions[idx * 3 + 1] = TREE_BASE_Y + rippleY + rng.normal(0, 0.04);
      positions[idx * 3 + 2] = Math.sin(a) * r;
      writeNebula(idx, 1.25);

      const radialNorm = Math.min(1, r / 11.5);
      meta[idx * 4] = 0.0; // floor starts illuminated right away
      meta[idx * 4 + 1] = (2.8 + Math.pow(rng.rand(), 2.2) * 7.2) * (1.1 - radialNorm * 0.45);
      meta[idx * 4 + 2] = rng.rand() * TAU;
      meta[idx * 4 + 3] = 3.0;

      colorMix[idx * 4] = radialNorm;
      colorMix[idx * 4 + 1] = isRing ? 0.55 : 0.25;
      colorMix[idx * 4 + 2] = rng.rand() < 0.1 ? 0.75 : 0.0;
      colorMix[idx * 4 + 3] = (1.0 - radialNorm * 0.65) * 0.48;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aNebula', new THREE.BufferAttribute(nebulaPos, 3));
    geo.setAttribute('aMeta', new THREE.BufferAttribute(meta, 4));
    geo.setAttribute('aMix', new THREE.BufferAttribute(colorMix, 4));

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aNebula;
        attribute vec4 aMeta;
        attribute vec4 aMix;

        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uGrowth;
        uniform float uScatter;
        uniform float uDensityComp;
        uniform float uPointSizeScale;

        uniform vec3 uPrimary;
        uniform vec3 uSecondary;
        uniform vec3 uAccent;
        uniform vec3 uSpark;
        uniform vec3 uBaseInner;
        uniform vec3 uBaseOuter;
        uniform vec3 uOrnA;
        uniform vec3 uOrnB;
        uniform vec3 uOrnC;
        uniform vec3 uOrnD;

        varying vec3 vColor;
        varying float vAlpha;
        varying float vKind;

        void main() {
          float hT = aMeta.x;
          float baseSize = aMeta.y;
          float phase = aMeta.z;
          float kind = aMeta.w;
          vKind = kind;

          vec3 p = position;

          // Subtle alive swirl for galaxy floor
          if (kind > 2.8) {
            float r = length(p.xz);
            float spin = uTime * 0.045 / (1.0 + r * 0.16);
            float cs = cos(spin);
            float sn = sin(spin);
            p.xz = mat2(cs, -sn, sn, cs) * p.xz;
            p.y += sin(r * 2.2 - uTime * 1.1) * 0.035;
          } else {
            // Gentle breathing & shimmer sway on tree particles
            p.y += sin(uTime * 1.2 + phase) * 0.025;
            p.x += cos(uTime * 0.9 + phase * 1.3) * 0.015;
          }

          // Helical growth emergence animation (bottom -> top)
          float growthVis = 1.0;
          if (kind < 2.8) {
            float gProgress = smoothstep(hT - 0.14, hT + 0.04, uGrowth);
            growthVis = gProgress;
            float swirlLag = (1.0 - gProgress) * 2.8;
            float cg = cos(swirlLag);
            float sg = sin(swirlLag);
            p.xz = mat2(cg, -sg, sg, cg) * p.xz * (0.25 + 0.75 * gProgress);
            p.y -= (1.0 - gProgress) * 0.85;
          } else {
            growthVis = smoothstep(0.0, 0.25, uGrowth);
          }

          // Smooth nebula scatter transition with orbital curl
          if (uScatter > 0.001) {
            float s = uScatter;
            float curl = sin(s * 3.14159265) * 1.65;
            vec3 blended = mix(p, aNebula, s);
            float ca = cos(curl);
            float sa = sin(curl);
            blended.xz = mat2(ca, -sa, sa, ca) * blended.xz;
            p = blended;
          }

          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;

          float dist = max(1.5, -mvPosition.z);
          float twinkle = 0.62 + 0.38 * sin(uTime * (2.2 + mod(phase, 2.0)) + phase * 3.7);
          float heightSizeAtten = kind < 2.8 ? mix(1.0, 0.66, smoothstep(0.2, 0.95, hT)) : 1.0;
          float heightAlphaAtten = kind < 1.5 ? mix(1.0, 0.38, smoothstep(0.22, 0.96, hT)) : (kind < 2.8 ? mix(1.0, 0.62, hT) : 1.0);
          float sizeScale = kind > 1.8 && kind < 2.8 ? (0.86 + 0.24 * twinkle) : (0.78 + 0.26 * twinkle);
          float qualitySize = (kind > 1.8 && kind < 2.8) ? mix(1.0, uPointSizeScale, 0.5) : uPointSizeScale;
          gl_PointSize = baseSize * uPixelRatio * qualitySize * (11.5 / dist) * sizeScale * heightSizeAtten * (0.35 + 0.65 * growthVis);

          vec3 col;
          if (kind < 1.5) {
            // Tree foliage & tassels (energy-normalized across quality presets)
            col = mix(uSecondary, uPrimary, aMix.x);
            col = mix(col, uAccent, aMix.y);
            col = mix(col, uSpark, aMix.z);
            vAlpha = aMix.w * (0.58 + 0.42 * twinkle) * growthVis * heightAlphaAtten * uDensityComp;
          } else if (kind < 2.8) {
            // Delicate ornament lights & star glints (restrained so tree never blows out)
            col = uOrnA * aMix.x + uOrnB * aMix.y + uOrnC * aMix.z + uOrnD * aMix.w;
            vAlpha = (0.42 + 0.24 * twinkle) * growthVis * heightAlphaAtten * mix(1.0, uDensityComp, 0.45);
          } else {
            // Galaxy base floor
            col = mix(uBaseInner, uBaseOuter, aMix.x);
            col = mix(col, uAccent, aMix.y * 0.45);
            col = mix(col, uSpark, aMix.z);
            vAlpha = aMix.w * (0.55 + 0.45 * twinkle) * growthVis * 0.80 * mix(1.0, uDensityComp, 0.65);
          }

          vColor = col;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        varying float vKind;

        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;

          float core = exp(-d * d * 38.0);
          float halo = pow(max(0.0, 1.0 - d * 2.0), 3.0);

          float shape = core * 0.78 + halo * 0.30;
          float boost = 0.70;

          // Delicate 4-point diamond star glint
          if (vKind > 2.3 && vKind < 2.8) {
            float sx = exp(-abs(uv.y) * 28.0) * exp(-abs(uv.x) * 5.2);
            float sy = exp(-abs(uv.x) * 28.0) * exp(-abs(uv.y) * 5.2);
            shape = max(shape * 0.75, (sx + sy) * 0.78);
            boost = 1.04;
          } else if (vKind > 1.8 && vKind < 2.3) {
            // Soft fairy-light ornament dot
            shape = exp(-d * d * 26.0) * 0.82 + halo * 0.28;
            boost = 0.94;
          }

          vec3 col = mix(vColor, vec3(1.0, 0.98, 0.94), core * 0.24) * boost;
          float alpha = clamp(shape * vAlpha, 0.0, 1.0);
          if (alpha < 0.006) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.points = new THREE.Points(geo, mat);
    this.group.add(this.points);
  }

  _buildApexStar() {
    this.starUniforms = {
      uTime: { value: 0 },
      uGrowth: { value: 1.0 },
      uCore: { value: new THREE.Color(this.theme.starCore) },
      uGlow: { value: new THREE.Color(this.theme.starGlow) }
    };

    const starMat = new THREE.ShaderMaterial({
      uniforms: this.starUniforms,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          // Billboard plane facing camera
          vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mvCenter.xy += position.xy;
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uGrowth;
        uniform vec3 uCore;
        uniform vec3 uGlow;
        varying vec2 vUv;

        // 5-pointed star SDF (Inigo Quilez)
        float sdStar5(vec2 p, float r, float rf) {
          const vec2 k1 = vec2(0.809016994375, -0.587785252292);
          const vec2 k2 = vec2(-k1.x, k1.y);
          p.x = abs(p.x);
          p -= 2.0 * max(dot(k1, p), 0.0) * k1;
          p -= 2.0 * max(dot(k2, p), 0.0) * k2;
          p.x = abs(p.x);
          p.y -= r;
          vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
          float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
          return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
        }

        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float d = length(p);
          if (d > 1.0) discard;

          float edgeFeather = smoothstep(1.0, 0.35, d);
          float pulse = 0.92 + 0.08 * sin(uTime * 2.8);
          float reveal = smoothstep(0.76, 1.0, uGrowth);

          float rot = sin(uTime * 0.7) * 0.06;
          float cr = cos(rot);
          float sr = sin(rot);
          vec2 rp = mat2(cr, -sr, sr, cr) * p;

          float sd = sdStar5(rp, 0.35 * pulse, 0.42);
          float body = smoothstep(0.025, -0.015, sd);
          float rimGlow = exp(-max(0.0, sd) * 14.0) * 0.65;
          float radialHalo = exp(-d * d * 11.5) * 0.34;

          // Subtle cross flare rays smoothly feathered to circular edge
          float rayX = exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 4.2) * 0.38;
          float rayY = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 4.2) * 0.38;

          float intensity = (body * 1.15 + (rimGlow + radialHalo + rayX + rayY) * edgeFeather) * reveal;
          vec3 col = mix(uGlow, uCore, clamp(body * 0.72 + exp(-d * 8.0) * 0.35, 0.0, 1.0));
          float alpha = clamp(intensity, 0.0, 1.0);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * 1.18, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.starMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 2.15), starMat);
    this.starMesh.position.set(0, this.apexY, 0);
    this.group.add(this.starMesh);

    // Multi-colored sparkle halo particles around apex star
    const sparkCount = 96;
    const rng = new FastRNG(8888);
    const sPos = new Float32Array(sparkCount * 3);
    const sCol = new Float32Array(sparkCount * 3);
    const sPhase = new Float32Array(sparkCount);
    const palette = [
      new THREE.Color('#ffe49e'),
      new THREE.Color('#7cf5c2'),
      new THREE.Color('#ff8ea8'),
      new THREE.Color('#92e3ff'),
      new THREE.Color('#ffffff')
    ];

    for (let i = 0; i < sparkCount; i += 1) {
      const a = rng.rand() * TAU;
      const elev = rng.between(-0.6, 0.85);
      const r = 0.25 + Math.pow(rng.rand(), 0.7) * 0.92;
      sPos[i * 3] = Math.cos(a) * Math.cos(elev) * r;
      sPos[i * 3 + 1] = this.apexY + Math.sin(elev) * r * 0.8;
      sPos[i * 3 + 2] = Math.sin(a) * Math.cos(elev) * r;

      const c = palette[i % palette.length];
      sCol[i * 3] = c.r;
      sCol[i * 3 + 1] = c.g;
      sCol[i * 3 + 2] = c.b;
      sPhase[i] = rng.rand() * TAU;
    }

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
    sGeo.setAttribute('aColor', new THREE.BufferAttribute(sCol, 3));
    sGeo.setAttribute('aPhase', new THREE.BufferAttribute(sPhase, 1));

    this.starSparkUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uGrowth: { value: 1.0 }
    };

    const sMat = new THREE.ShaderMaterial({
      uniforms: this.starSparkUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uGrowth;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float orbit = uTime * 0.45 + aPhase;
          p.y += sin(orbit * 1.4) * 0.06;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float tw = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 3.8 + aPhase * 4.0));
          float rev = smoothstep(0.75, 1.0, uGrowth);
          gl_PointSize = (6.5 + tw * 8.0) * uPixelRatio * (11.5 / max(1.5, -mv.z)) * rev;
          vColor = aColor;
          vAlpha = tw * rev * 0.92;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float g = exp(-d * d * 24.0);
          gl_FragColor = vec4(vColor * 1.5, g * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.starSparks = new THREE.Points(sGeo, sMat);
    this.group.add(this.starSparks);
  }

  getCanopyRadius(t) {
    return getGalaxyCanopyRadius(t);
  }

  getParticleCount() {
    return this._particleCount;
  }

  setTheme(theme, instant = false) {
    this.theme = theme;
    const t = this._targets;
    t.uPrimary.set(theme.treePrimary);
    t.uSecondary.set(theme.treeSecondary);
    t.uAccent.set(theme.treeAccent);
    t.uSpark.set(theme.treeSpark);
    t.uBaseInner.set(theme.baseInner);
    t.uBaseOuter.set(theme.baseOuter);
    t.uOrnA.set(theme.ornamentColors[0]);
    t.uOrnB.set(theme.ornamentColors[1]);
    t.uOrnC.set(theme.ornamentColors[2]);
    t.uOrnD.set(theme.ornamentColors[3]);
    t.starCore.set(theme.starCore);
    t.starGlow.set(theme.starGlow);

    if (instant) {
      for (const k of [
        'uPrimary', 'uSecondary', 'uAccent', 'uSpark',
        'uBaseInner', 'uBaseOuter', 'uOrnA', 'uOrnB', 'uOrnC', 'uOrnD'
      ]) {
        this.uniforms[k].value.copy(t[k]);
      }
      this.starUniforms.uCore.value.copy(t.starCore);
      this.starUniforms.uGlow.value.copy(t.starGlow);
    }
  }

  setQuality(qualityPreset) {
    this.quality = qualityPreset;
    this.uniforms.uDensityComp.value = qualityPreset.densityComp ?? 0.86;
    this.uniforms.uPointSizeScale.value = qualityPreset.pointSizeScale ?? 0.94;
    if (this.points) {
      this.group.remove(this.points);
      this.points.geometry.dispose();
      this.points.material.dispose();
    }
    this._buildParticleSystem(qualityPreset);
  }

  update(time, dt, pixelRatio, growth, scatter) {
    this.uniforms.uTime.value = time;
    this.uniforms.uPixelRatio.value = pixelRatio;
    this.uniforms.uGrowth.value = growth;
    this.uniforms.uScatter.value = scatter;

    this.starUniforms.uTime.value = time;
    this.starUniforms.uGrowth.value = growth;

    this.starSparkUniforms.uTime.value = time;
    this.starSparkUniforms.uPixelRatio.value = pixelRatio;
    this.starSparkUniforms.uGrowth.value = growth;

    const rate = Math.min(1, dt * 4.5);
    for (const k of [
      'uPrimary', 'uSecondary', 'uAccent', 'uSpark',
      'uBaseInner', 'uBaseOuter', 'uOrnA', 'uOrnB', 'uOrnC', 'uOrnD'
    ]) {
      this.uniforms[k].value.lerp(this._targets[k], rate);
    }
    this.starUniforms.uCore.value.lerp(this._targets.starCore, rate);
    this.starUniforms.uGlow.value.lerp(this._targets.starGlow, rate);
  }

  dispose() {
    this.points?.geometry.dispose();
    this.points?.material.dispose();
    this.starMesh?.geometry.dispose();
    this.starMesh?.material.dispose();
    this.starSparks?.geometry.dispose();
    this.starSparks?.material.dispose();
  }
}
