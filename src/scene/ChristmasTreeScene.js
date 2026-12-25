import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { THEMES } from '../data/presets.js';
import {
  createPolaroidOrnament,
  updatePolaroidTexture,
  disposePolaroidOrnament
} from './PolaroidFactory.js';

const TREE_BASE_Y = -2.85;
const TREE_HEIGHT = 6.2;
const TREE_MAX_RADIUS = 2.48;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function easeInOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutBack(t) {
  const x = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function makeGlowTexture(innerRgba, midRgba, outerRgba = 'rgba(0,0,0,0)') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.32, midRgba);
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStarFlareTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 2, 128, 128, 120);
  g.addColorStop(0, 'rgba(255, 252, 232, 1)');
  g.addColorStop(0.18, 'rgba(255, 224, 145, 0.85)');
  g.addColorStop(0.45, 'rgba(255, 198, 92, 0.25)');
  g.addColorStop(1, 'rgba(255, 190, 80, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Anamorphic delicate cross rays
  ctx.save();
  ctx.translate(128, 128);
  for (let i = 0; i < 4; i += 1) {
    ctx.rotate(Math.PI / 4);
    const len = i % 2 === 0 ? 124 : 74;
    const rg = ctx.createLinearGradient(-len, 0, len, 0);
    rg.addColorStop(0, 'rgba(255, 232, 175, 0)');
    rg.addColorStop(0.5, i % 2 === 0 ? 'rgba(255, 244, 204, 0.68)' : 'rgba(255, 228, 155, 0.4)');
    rg.addColorStop(1, 'rgba(255, 232, 175, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(-len, -2.5, len * 2, 5);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBackdropTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext('2d');

  const linear = ctx.createLinearGradient(0, 0, 0, 1024);
  linear.addColorStop(0, theme.bgTop);
  linear.addColorStop(0.5, theme.bgMid);
  linear.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = linear;
  ctx.fillRect(0, 0, 1024, 1024);

  const glow = ctx.createRadialGradient(512, 470, 20, 512, 470, 480);
  glow.addColorStop(0, theme.bgGlow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1024, 1024);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Compute organic scalloped tier radius for a given normalized height t in [0, 1]
function getTreeRadiusAt(t, angle = 0) {
  const tiers = 7.5;
  const baseProfile = Math.pow(Math.max(0, 1 - t), 0.84) * TREE_MAX_RADIUS;
  const tierPhase = t * tiers;
  const local = tierPhase - Math.floor(tierPhase);
  const tierWave = 1 - local; // 1 at bottom of tier, 0 at top
  const tierFlare = 0.58 + 0.52 * Math.pow(tierWave, 0.72);
  const scallop = 0.9 + 0.14 * Math.sin(angle * 8 + Math.floor(tierPhase) * 2.1);
  return baseProfile * tierFlare * scallop;
}

function getSmoothConeRadiusAt(t) {
  return Math.pow(Math.max(0, 1 - t), 0.84) * TREE_MAX_RADIUS;
}

export class ChristmasTreeScene {
  constructor(canvas, onPhotoClick) {
    this.canvas = canvas;
    this.onPhotoClick = onPhotoClick;
    this.themeId = 'hearth';
    this.theme = THEMES.hearth;

    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();
    this.elapsed = 0;

    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 80);
    this.defaultCamPos = new THREE.Vector3(0, 1.1, 13.0);
    this.defaultTarget = new THREE.Vector3(0, -0.35, 0);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 4.6;
    this.controls.maxDistance = 17.5;
    this.controls.minPolarAngle = 0.28;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.55;

    this.isChoreographyActive = false;
    this.savedViewport = { w, h, pr: Math.min(window.devicePixelRatio || 1, 2) };
    this.savedCamPos = this.defaultCamPos.clone();
    this.savedTarget = this.defaultTarget.clone();

    this.raycaster = new THREE.Raycaster();
    this.pointerDownPos = { x: 0, y: 0 };
    this.ornaments = []; // { photo, group, anchorPos, anchorQuat, swayPhase, appearStart, stackTarget, stackRot }

    this.treeGroup = new THREE.Group();
    this.scene.add(this.treeGroup);

    this._setupLights();
    this._setupBackdrop();
    this._setupBokehBackground();
    this._setupTreeCore();
    this._setupFoliageParticles();
    this._setupFairyLightsAndGarland();
    this._setupBaubles();
    this._setupStarTopper();
    this._setupBaseAndGifts();
    this._setupSnowAndEmbers();
    this._setupStardustVortex();

    this._bindEvents();
    this._rafId = null;
    this._startLoop();
  }

  _setupLights() {
    this.ambientLight = new THREE.AmbientLight(0xf6e6c8, 0.72);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xffe7b8, 0x163326, 0.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffdf9e, 1.55);
    this.keyLight.position.set(5, 7, 8);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x9ac6d8, 0.68);
    this.rimLight.position.set(-7, 4, -6);
    this.scene.add(this.rimLight);

    this.treeInnerLight = new THREE.PointLight(0xffc970, 3.8, 12, 1.4);
    this.treeInnerLight.position.set(0, 0.4, 0.6);
    this.treeGroup.add(this.treeInnerLight);

    this.starPointLight = new THREE.PointLight(0xffe2a0, 3.2, 10, 1.6);
    this.starPointLight.position.set(0, TREE_BASE_Y + TREE_HEIGHT + 0.45, 0);
    this.treeGroup.add(this.starPointLight);
  }

  _setupBackdrop() {
    this.backdropTex = makeBackdropTexture(this.theme);
    this.scene.background = this.backdropTex;
    this.scene.fog = new THREE.FogExp2(this.theme.bgBottom, 0.032);
  }

  _setupBokehBackground() {
    const rand = seededRandom(888);
    const group = new THREE.Group();
    this.bokehSprites = [];
    this.bokehTextures = this.theme.bokehColors.map((c) => makeGlowTexture(c, c, 'rgba(0,0,0,0)'));

    for (let i = 0; i < 24; i += 1) {
      const tex = this.bokehTextures[i % this.bokehTextures.length];
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.42 + rand() * 0.35
      });
      const sprite = new THREE.Sprite(mat);
      const angle = rand() * Math.PI * 2;
      const dist = 10 + rand() * 14;
      sprite.position.set(Math.cos(angle) * dist, -2.5 + rand() * 9.5, Math.sin(angle) * dist);
      const scale = 2.6 + rand() * 4.8;
      sprite.scale.set(scale, scale, 1);
      sprite.userData = {
        baseY: sprite.position.y,
        phase: rand() * Math.PI * 2,
        speed: 0.25 + rand() * 0.35,
        baseOpacity: mat.opacity
      };
      group.add(sprite);
      this.bokehSprites.push(sprite);
    }
    this.scene.add(group);
  }

  _setupTreeCore() {
    // Rich dark trunk peeking gently at bottom
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.38, 1.3, 12);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x3b2619,
      roughness: 0.92,
      metalness: 0.02
    });
    const trunk = new THREE.Mesh(trunkGeo, trunkMat);
    trunk.position.set(0, TREE_BASE_Y + 0.3, 0);
    this.treeGroup.add(trunk);

    // Soft receding inner shadow core so particles shine lushly with no hard cone outline
    const coreGeo = new THREE.ConeGeometry(TREE_MAX_RADIUS * 0.42, TREE_HEIGHT * 0.82, 16, 1, true);
    const coreMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.theme.needleInner).multiplyScalar(0.35),
      roughness: 0.98,
      metalness: 0.0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.38,
      depthWrite: false
    });
    this.coreCone = new THREE.Mesh(coreGeo, coreMat);
    this.coreCone.position.set(0, TREE_BASE_Y + TREE_HEIGHT * 0.45, 0);
    this.treeGroup.add(this.coreCone);
  }

  _setupFoliageParticles() {
    const count = 14800;
    const rand = seededRandom(20261225);
    const positions = new Float32Array(count * 3);
    const tHeight = new Float32Array(count);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const tipMix = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      // Skew denser toward lower lush boughs
      const u = Math.pow(rand(), 1.18);
      const y = TREE_BASE_Y + 0.36 + u * (TREE_HEIGHT - 0.25);
      const angle = rand() * Math.PI * 2;
      const outerR = getTreeRadiusAt(u, angle);
      // Concentrate strongly near scalloped outer bough tips for unmistakable layered fullness
      const isOuter = rand() > 0.28;
      const radialFactor = isOuter ? 0.62 + Math.pow(rand(), 0.55) * 0.44 : rand() * 0.68;
      const r = outerR * radialFactor;

      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = y + (rand() - 0.5) * 0.14;
      positions[i * 3 + 2] = Math.sin(angle) * r;

      tHeight[i] = u;
      sizes[i] = isOuter ? 16 + rand() * 26 : 26 + rand() * 28;
      phases[i] = rand() * Math.PI * 2;
      tipMix[i] = Math.max(0, (radialFactor - 0.72) / 0.34);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aHeight', new THREE.BufferAttribute(tHeight, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aTip', new THREE.BufferAttribute(tipMix, 1));

    this.foliageUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uInnerColor: { value: new THREE.Color(this.theme.needleInner) },
      uOuterColor: { value: new THREE.Color(this.theme.needleOuter) },
      uTipColor: { value: new THREE.Color(this.theme.needleHighlight) },
      uBoost: { value: 1.0 }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.foliageUniforms,
      vertexShader: /* glsl */ `
        attribute float aHeight;
        attribute float aSize;
        attribute float aPhase;
        attribute float aTip;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vHeight;
        varying float vTip;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          float sway = sin(uTime * 0.9 + aPhase + p.y * 0.5) * 0.018 * aTip;
          p.x += sway;
          p.z += cos(uTime * 0.8 + aPhase) * 0.018 * aTip;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (12.0 / -mvPosition.z);
          vHeight = aHeight;
          vTip = aTip;
          vTwinkle = 0.72 + 0.28 * sin(uTime * 2.2 + aPhase * 3.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uInnerColor;
        uniform vec3 uOuterColor;
        uniform vec3 uTipColor;
        uniform float uBoost;
        varying float vHeight;
        varying float vTip;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float alpha = pow(1.0 - d * 2.0, 1.45);
          vec3 baseCol = mix(uInnerColor * 0.72, uOuterColor * 1.05, clamp(vHeight * 0.38 + vTip * 0.68, 0.0, 1.0));
          vec3 col = mix(baseCol, uTipColor * 0.92, smoothstep(0.68, 1.0, vTip) * 0.38);
          col *= (0.86 + 0.24 * vTwinkle) * uBoost;
          gl_FragColor = vec4(col, alpha * (0.48 + 0.34 * vTip));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending
    });

    this.foliagePoints = new THREE.Points(geo, mat);
    this.treeGroup.add(this.foliagePoints);
  }

  _setupFairyLightsAndGarland() {
    const turns = 6.2;
    const count = 380;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const rand = seededRandom(7711);

    const curvePoints = [];
    for (let i = 0; i < count; i += 1) {
      const f = i / (count - 1);
      const t = 0.04 + f * 0.9;
      const angle = f * turns * Math.PI * 2;
      // Smooth continuous conical spiral — zero kinks!
      const smoothR = getSmoothConeRadiusAt(t) * 1.02 + 0.09;
      const y = TREE_BASE_Y + 0.38 + t * (TREE_HEIGHT - 0.34);

      const x = Math.cos(angle) * smoothR;
      const z = Math.sin(angle) * smoothR;
      curvePoints.push(new THREE.Vector3(x, y, z));

      positions[i * 3] = x + (rand() - 0.5) * 0.14;
      positions[i * 3 + 1] = y + (rand() - 0.5) * 0.12;
      positions[i * 3 + 2] = z + (rand() - 0.5) * 0.14;

      const c = new THREE.Color(this.theme.lights[i % this.theme.lights.length]);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      sizes[i] = 26 + rand() * 24;
      phases[i] = rand() * Math.PI * 2;
    }

    // Silky smooth golden garland curve
    const curve = new THREE.CatmullRomCurve3(curvePoints);
    const tubeGeo = new THREE.TubeGeometry(curve, 320, 0.013, 6, false);
    this.garlandMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.theme.ribbonColor),
      emissive: new THREE.Color(this.theme.ribbonColor),
      emissiveIntensity: 0.45,
      metalness: 0.72,
      roughness: 0.3,
      transparent: true,
      opacity: 0.55
    });
    this.garlandMesh = new THREE.Mesh(tubeGeo, this.garlandMat);
    this.treeGroup.add(this.garlandMesh);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.lightsUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uIntensity: { value: 1.0 }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.lightsUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vPulse;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float pulse = 0.62 + 0.38 * sin(uTime * 2.6 + aPhase * 3.1);
          gl_PointSize = aSize * uPixelRatio * (11.0 / -mvPosition.z) * (0.85 + 0.32 * pulse);
          vColor = aColor;
          vPulse = pulse;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIntensity;
        varying vec3 vColor;
        varying float vPulse;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = exp(-d * d * 28.0);
          float halo = pow(1.0 - d * 2.0, 2.4) * 0.62;
          float a = clamp(core + halo, 0.0, 1.0);
          vec3 col = mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.85);
          gl_FragColor = vec4(col * uIntensity * (0.75 + 0.45 * vPulse), a);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.fairyLights = new THREE.Points(geo, mat);
    this.treeGroup.add(this.fairyLights);
  }

  _setupBaubles() {
    this.baubles = [];
    const baubleGeo = new THREE.SphereGeometry(0.115, 20, 20);
    const capGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.055, 10);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xe6c373,
      metalness: 0.9,
      roughness: 0.25
    });

    const rand = seededRandom(5209);
    const count = 50;
    for (let i = 0; i < count; i += 1) {
      const f = i / count;
      const t = 0.08 + f * 0.82;
      const angle = i * GOLDEN_ANGLE * 2.0 + rand() * 0.25;
      const r = getTreeRadiusAt(t, angle) + 0.03;
      const y = TREE_BASE_Y + 0.4 + t * (TREE_HEIGHT - 0.35);

      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(this.theme.baubles[i % this.theme.baubles.length]),
        metalness: 0.82,
        roughness: 0.2
      });
      const sphere = new THREE.Mesh(baubleGeo, mat);
      const scale = 0.72 + rand() * 0.56;
      sphere.scale.setScalar(scale);
      sphere.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(0, 0.125, 0);
      sphere.add(cap);

      this.treeGroup.add(sphere);
      this.baubles.push({ mesh: sphere, mat, idx: i });
    }
  }

  _setupStarTopper() {
    this.starGroup = new THREE.Group();
    this.starGroup.position.set(0, TREE_BASE_Y + TREE_HEIGHT + 0.28, 0);

    // Sculpted 8-point bevel star
    const shape = new THREE.Shape();
    const spikes = 5;
    const outerR = 0.44;
    const innerR = 0.19;
    for (let i = 0; i < spikes * 2; i += 1) {
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.09,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.035,
      bevelSegments: 3
    });
    geo.center();

    this.starMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.theme.starColor),
      emissive: new THREE.Color(this.theme.starGlow),
      emissiveIntensity: 1.35,
      metalness: 0.85,
      roughness: 0.18
    });
    this.starMesh = new THREE.Mesh(geo, this.starMat);
    this.starGroup.add(this.starMesh);

    const flareTex = makeStarFlareTexture();
    this.starFlareMat = new THREE.SpriteMaterial({
      map: flareTex,
      color: new THREE.Color(this.theme.starGlow),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.92
    });
    this.starFlare = new THREE.Sprite(this.starFlareMat);
    this.starFlare.scale.set(2.55, 2.55, 1);
    this.starGroup.add(this.starFlare);

    this.treeGroup.add(this.starGroup);
  }

  _setupBaseAndGifts() {
    // Luminous soft snow pedestal ring on floor
    const floorTex = makeGlowTexture(
      'rgba(255, 240, 210, 0.34)',
      'rgba(210, 224, 218, 0.12)',
      'rgba(0,0,0,0)'
    );
    const floorMat = new THREE.MeshBasicMaterial({
      map: floorTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const floorDisc = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6), floorMat);
    floorDisc.rotation.x = -Math.PI / 2;
    floorDisc.position.set(0, TREE_BASE_Y + 0.02, 0);
    this.treeGroup.add(floorDisc);

    // Subtle concentric golden rings
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe9c474,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide
    });
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.59, 64), ringMat);
    ring1.rotation.x = -Math.PI / 2;
    ring1.position.set(0, TREE_BASE_Y + 0.03, 0);
    this.treeGroup.add(ring1);

    const ring2 = new THREE.Mesh(new THREE.RingGeometry(3.15, 3.175, 64), ringMat.clone());
    ring2.material.opacity = 0.14;
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.set(0, TREE_BASE_Y + 0.03, 0);
    this.treeGroup.add(ring2);

    // Wrapped Christmas gift boxes around base
    const giftSpecs = [
      { x: -1.45, z: 1.25, w: 0.68, h: 0.56, d: 0.68, box: 0x9d2932, rib: 0xe6be6f, rot: 0.35 },
      { x: -0.78, z: 1.7, w: 0.52, h: 0.44, d: 0.52, box: 0xf2e6cf, rib: 0xb9363e, rot: -0.22 },
      { x: 1.28, z: 1.38, w: 0.72, h: 0.62, d: 0.62, box: 0x1e4d3a, rib: 0xe6be6f, rot: -0.45 },
      { x: 1.65, z: 0.65, w: 0.5, h: 0.4, d: 0.5, box: 0xc9963c, rib: 0x9d2932, rot: 0.28 },
      { x: 0.18, z: -1.68, w: 0.76, h: 0.58, d: 0.64, box: 0x8d242c, rib: 0xf0dfb8, rot: 0.18 },
      { x: -1.55, z: -0.95, w: 0.64, h: 0.52, d: 0.64, box: 0xeae0cd, rib: 0x24563f, rot: -0.6 }
    ];

    for (const g of giftSpecs) {
      const gg = new THREE.Group();
      const boxMesh = new THREE.Mesh(
        new THREE.BoxGeometry(g.w, g.h, g.d),
        new THREE.MeshStandardMaterial({ color: g.box, roughness: 0.55, metalness: 0.18 })
      );
      const ribMat = new THREE.MeshStandardMaterial({ color: g.rib, roughness: 0.32, metalness: 0.55 });
      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(g.w * 1.02, g.h * 1.02, g.d * 0.16), ribMat);
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(g.w * 0.16, g.h * 1.02, g.d * 1.02), ribMat);
      gg.add(boxMesh, rib1, rib2);
      gg.position.set(g.x, TREE_BASE_Y + g.h * 0.5, g.z);
      gg.rotation.y = g.rot;
      this.treeGroup.add(gg);
    }
  }

  _setupSnowAndEmbers() {
    // 3-layer parallax 3D snowfall
    const snowCount = 860;
    const rand = seededRandom(9012);
    const positions = new Float32Array(snowCount * 3);
    const sizes = new Float32Array(snowCount);
    const speeds = new Float32Array(snowCount);
    const phases = new Float32Array(snowCount);

    for (let i = 0; i < snowCount; i += 1) {
      positions[i * 3] = (rand() - 0.5) * 26;
      positions[i * 3 + 1] = -4.5 + rand() * 14.5;
      positions[i * 3 + 2] = (rand() - 0.5) * 26;
      const layer = rand();
      sizes[i] = layer > 0.85 ? 24 + rand() * 16 : 8 + rand() * 14;
      speeds[i] = 0.35 + rand() * 0.85;
      phases[i] = rand() * Math.PI * 2;
    }

    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    snowGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    snowGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    snowGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.snowUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uColor: { value: new THREE.Color(this.theme.snowTint) }
    };

    const snowMat = new THREE.ShaderMaterial({
      uniforms: this.snowUniforms,
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aSpeed;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float range = 14.5;
          p.y = mod(p.y - uTime * aSpeed + 4.5, range) - 4.5;
          p.x += sin(uTime * 0.45 + aPhase) * 0.42;
          p.z += cos(uTime * 0.38 + aPhase * 1.3) * 0.36;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (9.5 / -mvPosition.z);
          vAlpha = smoothstep(10.0, 7.5, p.y) * smoothstep(-4.5, -2.5, p.y) * 0.72;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 1.8);
          gl_FragColor = vec4(uColor, soft * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.scene.add(this.snowPoints);

    // Rising golden warm embers
    const emberCount = 160;
    const ePos = new Float32Array(emberCount * 3);
    const eSpeed = new Float32Array(emberCount);
    const ePhase = new Float32Array(emberCount);
    for (let i = 0; i < emberCount; i += 1) {
      const a = rand() * Math.PI * 2;
      const r = 1.2 + rand() * 4.8;
      ePos[i * 3] = Math.cos(a) * r;
      ePos[i * 3 + 1] = -3 + rand() * 9;
      ePos[i * 3 + 2] = Math.sin(a) * r;
      eSpeed[i] = 0.25 + rand() * 0.45;
      ePhase[i] = rand() * Math.PI * 2;
    }
    const eGeo = new THREE.BufferGeometry();
    eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3));
    eGeo.setAttribute('aSpeed', new THREE.BufferAttribute(eSpeed, 1));
    eGeo.setAttribute('aPhase', new THREE.BufferAttribute(ePhase, 1));

    this.emberUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uColor: { value: new THREE.Color(this.theme.starGlow) }
    };
    const eMat = new THREE.ShaderMaterial({
      uniforms: this.emberUniforms,
      vertexShader: /* glsl */ `
        attribute float aSpeed;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.y = mod(p.y + uTime * aSpeed + 3.0, 9.0) - 3.0;
          p.x += sin(uTime * 0.7 + aPhase) * 0.22;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = (10.0 + 8.0 * sin(aPhase)) * uPixelRatio * (10.0 / -mvPosition.z);
          vAlpha = 0.35 + 0.3 * sin(uTime * 2.2 + aPhase);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float glow = pow(1.0 - d * 2.0, 2.2);
          gl_FragColor = vec4(uColor, glow * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    this.emberPoints = new THREE.Points(eGeo, eMat);
    this.scene.add(this.emberPoints);
  }

  _setupStardustVortex() {
    const count = 420;
    const rand = seededRandom(4242);
    const positions = new Float32Array(count * 3);
    const progress = new Float32Array(count);
    const radii = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      const f = i / count;
      progress[i] = f;
      radii[i] = 0.85 + rand() * 0.4;
      sizes[i] = 16 + rand() * 24;
      positions[i * 3] = 0;
      positions[i * 3 + 1] = TREE_BASE_Y;
      positions[i * 3 + 2] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aProgress', new THREE.BufferAttribute(progress, 1));
    geo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

    this.vortexUniforms = {
      uHead: { value: -0.2 },
      uOpacity: { value: 0.0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uColor: { value: new THREE.Color(this.theme.starColor) }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.vortexUniforms,
      vertexShader: /* glsl */ `
        attribute float aProgress;
        attribute float aRadius;
        attribute float aSize;
        uniform float uHead;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          float t = aProgress;
          float angle = t * 18.84 + uHead * 6.0;
          float r = pow(max(0.0, 1.0 - t), 0.82) * 2.95 * aRadius;
          vec3 p = vec3(
            cos(angle) * r,
            -2.6 + t * 6.55,
            sin(angle) * r
          );
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float dist = abs(t - uHead);
          float band = smoothstep(0.32, 0.0, dist);
          gl_PointSize = aSize * uPixelRatio * (11.0 / -mvPosition.z) * (0.4 + 0.9 * band);
          vAlpha = band;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float glow = pow(1.0 - d * 2.0, 2.2);
          gl_FragColor = vec4(uColor, glow * vAlpha * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.vortexPoints = new THREE.Points(geo, mat);
    this.treeGroup.add(this.vortexPoints);
  }

  _computeAnchorTransform(index, total) {
    // Golden-angle spiral placement across middle 70% of tree height
    const minT = 0.16;
    const maxT = 0.78;
    const frac = total <= 1 ? 0.45 : index / (total - 1);
    const t = minT + frac * (maxT - minT);
    const angle = index * GOLDEN_ANGLE + 0.35;
    const r = getTreeRadiusAt(t, angle) + 0.34;
    const y = TREE_BASE_Y + 0.42 + t * (TREE_HEIGHT - 0.35);

    const pos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);

    // Orient facing outward radially with slight upward tilt to match tree cone
    const dummy = new THREE.Object3D();
    dummy.position.copy(pos);
    dummy.lookAt(Math.cos(angle) * (r + 3), y + 0.45, Math.sin(angle) * (r + 3));
    return { pos, quat: dummy.quaternion.clone() };
  }

  syncPhotos(photos, animateNew = false) {
    const existingById = new Map(this.ornaments.map((o) => [o.photo.id, o]));
    const nextIds = new Set(photos.map((p) => p.id));

    // Dispose removed ornaments
    for (const old of this.ornaments) {
      if (!nextIds.has(old.photo.id)) {
        this.treeGroup.remove(old.group);
        disposePolaroidOrnament(old.group);
      }
    }

    const nextOrnaments = [];
    const total = photos.length;
    photos.forEach((photo, idx) => {
      const { pos, quat } = this._computeAnchorTransform(idx, total);
      let entry = existingById.get(photo.id);
      if (!entry) {
        const group = createPolaroidOrnament(photo);
        group.position.copy(pos);
        group.quaternion.copy(quat);
        this.treeGroup.add(group);
        entry = {
          photo,
          group,
          anchorPos: pos,
          anchorQuat: quat,
          swayPhase: idx * 1.37,
          appearStart: animateNew ? this.elapsed : -10,
          stackTiltZ: ((idx % 2 === 0 ? 1 : -1) * (0.04 + (idx % 5) * 0.025)),
          stackOffsetX: ((idx % 3) - 1) * 0.06,
          stackOffsetY: ((idx % 4) - 1.5) * 0.04
        };
      } else {
        entry.photo = photo;
        entry.anchorPos = pos;
        entry.anchorQuat = quat;
        entry.stackTiltZ = ((idx % 2 === 0 ? 1 : -1) * (0.04 + (idx % 5) * 0.025));
      }
      nextOrnaments.push(entry);
    });

    this.ornaments = nextOrnaments;
  }

  updatePhotoCaption(photo) {
    const entry = this.ornaments.find((o) => o.photo.id === photo.id);
    if (!entry) return;
    entry.photo = photo;
    updatePolaroidTexture(entry.group, photo);
  }

  setTheme(themeId) {
    const theme = THEMES[themeId];
    if (!theme) return;
    this.themeId = themeId;
    this.theme = theme;

    const oldBg = this.backdropTex;
    this.backdropTex = makeBackdropTexture(theme);
    this.scene.background = this.backdropTex;
    this.scene.fog.color.set(theme.bgBottom);
    if (oldBg) oldBg.dispose();

    this.coreCone.material.color.set(theme.needleInner).multiplyScalar(0.35);
    this.foliageUniforms.uInnerColor.value.set(theme.needleInner);
    this.foliageUniforms.uOuterColor.value.set(theme.needleOuter);
    this.foliageUniforms.uTipColor.value.set(theme.needleHighlight);

    this.garlandMat.color.set(theme.ribbonColor);
    this.garlandMat.emissive.set(theme.ribbonColor);

    const lightColorsAttr = this.fairyLights.geometry.getAttribute('aColor');
    for (let i = 0; i < lightColorsAttr.count; i += 1) {
      const c = new THREE.Color(theme.lights[i % theme.lights.length]);
      lightColorsAttr.setXYZ(i, c.r, c.g, c.b);
    }
    lightColorsAttr.needsUpdate = true;

    this.baubles.forEach(({ mat, idx }) => {
      mat.color.set(theme.baubles[idx % theme.baubles.length]);
    });

    this.starMat.color.set(theme.starColor);
    this.starMat.emissive.set(theme.starGlow);
    this.starFlareMat.color.set(theme.starGlow);
    this.snowUniforms.uColor.value.set(theme.snowTint);
    this.emberUniforms.uColor.value.set(theme.starGlow);
    this.vortexUniforms.uColor.value.set(theme.starColor);

    // Update bokeh textures
    this.bokehTextures.forEach((t) => t.dispose());
    this.bokehTextures = theme.bokehColors.map((c) => makeGlowTexture(c, c, 'rgba(0,0,0,0)'));
    this.bokehSprites.forEach((sp, idx) => {
      sp.material.map = this.bokehTextures[idx % this.bokehTextures.length];
      sp.material.needsUpdate = true;
    });
  }

  enterChoreographyMode(width, height) {
    this.isChoreographyActive = true;
    this.controls.enabled = false;
    this.savedCamPos.copy(this.camera.position);
    this.savedTarget.copy(this.controls.target);
    this.savedViewport = {
      w: this.canvas.clientWidth || window.innerWidth,
      h: this.canvas.clientHeight || window.innerHeight,
      pr: this.renderer.getPixelRatio()
    };

    // Match renderer resolution cleanly to target recording aspect ratio
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.foliageUniforms.uPixelRatio.value = 1;
    this.lightsUniforms.uPixelRatio.value = 1;
    this.snowUniforms.uPixelRatio.value = 1;
    this.emberUniforms.uPixelRatio.value = 1;
    this.vortexUniforms.uPixelRatio.value = 1;
  }

  exitChoreographyMode() {
    this.isChoreographyActive = false;
    this.vortexUniforms.uOpacity.value = 0;
    this.lightsUniforms.uIntensity.value = 1.0;
    this.foliageUniforms.uBoost.value = 1.0;
    this.starFlare.scale.set(2.55, 2.55, 1);

    const { w, h, pr } = this.savedViewport;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.foliageUniforms.uPixelRatio.value = pr;
    this.lightsUniforms.uPixelRatio.value = pr;
    this.snowUniforms.uPixelRatio.value = pr;
    this.emberUniforms.uPixelRatio.value = pr;
    this.vortexUniforms.uPixelRatio.value = pr;

    this.camera.position.copy(this.savedCamPos);
    this.controls.target.copy(this.savedTarget);
    this.controls.enabled = true;
    this.controls.update();

    // Reset ornaments cleanly to tree anchors
    for (const o of this.ornaments) {
      o.group.position.copy(o.anchorPos);
      o.group.quaternion.copy(o.anchorQuat);
      o.group.scale.setScalar(1);
      o.group.visible = true;
    }
  }

  // Deterministic 15.0s 4-Act Choreography Frame Update
  renderChoreographyFrame(t, duration = 15.0, aspect = '9:16') {
    const isPortrait = aspect === '9:16';
    const time = this.elapsed + t;
    this._updateAmbientShaders(time);

    const heroDist = isPortrait ? 15.8 : 11.4;
    const act1Dist = isPortrait ? 14.2 : 10.8;
    const stackCenter = new THREE.Vector3(0, isPortrait ? 0.42 : 0.35, act1Dist - (isPortrait ? 6.0 : 4.8));
    const stackScale = isPortrait ? 1.8 : 1.65;

    const totalPhotos = this.ornaments.length;

    // Camera choreography across 4 acts
    if (t < 3.5) {
      // Act 1: gentle steady gaze slightly pulled back, tree warmly glowing behind
      const p = t / 3.5;
      this.camera.position.set(Math.sin(p * 0.4) * 0.32, 0.72 + p * 0.1, act1Dist);
      this.camera.lookAt(0, isPortrait ? 0.42 : 0.32, 0);
      this.lightsUniforms.uIntensity.value = 0.85;
      this.foliageUniforms.uBoost.value = 0.92;
      this.vortexUniforms.uOpacity.value = 0;
      this.starFlare.scale.set(2.35, 2.35, 1);
    } else if (t < 6.5) {
      // Act 2: slight graceful pull back + rising golden vortex as cards scatter onto tree
      const p = easeInOutCubic((t - 3.5) / 3.0);
      const z = THREE.MathUtils.lerp(act1Dist, heroDist, p);
      this.camera.position.set(Math.sin(p * Math.PI * 0.5) * 0.65, THREE.MathUtils.lerp(0.82, 1.1, p), z);
      this.camera.lookAt(0, THREE.MathUtils.lerp(isPortrait ? 0.42 : 0.32, isPortrait ? 1.15 : 0.48, p), 0);

      this.vortexUniforms.uHead.value = p * 1.15 - 0.08;
      this.vortexUniforms.uOpacity.value = Math.sin(p * Math.PI) * 0.95;
      this.lightsUniforms.uIntensity.value = THREE.MathUtils.lerp(0.85, 1.28, p);
      this.foliageUniforms.uBoost.value = THREE.MathUtils.lerp(0.92, 1.1, p);
      const starBurst = 2.35 + Math.pow(Math.max(0, p - 0.4), 1.4) * 2.2;
      this.starFlare.scale.set(starBurst, starBurst, 1);
    } else if (t < 13.5) {
      // Act 3: full majestic 360-degree orbit around the illuminated Christmas tree
      const p = (t - 6.5) / 7.0;
      const easedAngle = easeInOutCubic(Math.min(1, p)) * Math.PI * 2;
      const radius = heroDist - Math.sin(p * Math.PI) * 1.0;
      const camY = 1.1 + Math.sin(p * Math.PI) * 0.65;
      this.camera.position.set(Math.sin(easedAngle) * radius, camY, Math.cos(easedAngle) * radius);
      // Generous headroom in portrait mode so "Merry Christmas" + subtitle float well above the star
      this.camera.lookAt(0, isPortrait ? 1.15 : 0.48, 0);

      this.vortexUniforms.uOpacity.value = Math.max(0, (1 - p * 3.5) * 0.5);
      this.lightsUniforms.uIntensity.value = 1.18 + 0.14 * Math.sin(t * 2.4);
      this.foliageUniforms.uBoost.value = 1.08;
      const sf = 2.85 + Math.sin(t * 3.2) * 0.35;
      this.starFlare.scale.set(sf, sf, 1);
    } else {
      // Act 4: warm hero settle
      const p = easeOutCubic((t - 13.5) / Math.max(0.1, duration - 13.5));
      this.camera.position.set(0, THREE.MathUtils.lerp(1.1, 0.92, p), THREE.MathUtils.lerp(heroDist, heroDist + 0.35, p));
      this.camera.lookAt(0, isPortrait ? 1.15 : 0.48, 0);
      this.vortexUniforms.uOpacity.value = 0;
      this.lightsUniforms.uIntensity.value = 1.2 + 0.1 * Math.sin(t * 2.0);
      this.starFlare.scale.set(2.9 + p * 0.25, 2.9 + p * 0.25, 1);
    }

    // Polaroid ornament choreography
    const stackQuatBase = new THREE.Quaternion();
    const euler = new THREE.Euler();

    this.ornaments.forEach((o, idx) => {
      const n = Math.max(1, totalPhotos);
      const frac = n === 1 ? 0 : idx / (n - 1);

      const finalStackPos = new THREE.Vector3(
        stackCenter.x + o.stackOffsetX,
        stackCenter.y + o.stackOffsetY,
        stackCenter.z + idx * 0.032
      );
      euler.set(-0.04, 0.05 * Math.sin(idx * 1.9), o.stackTiltZ);
      stackQuatBase.setFromEuler(euler);

      if (t < 3.5) {
        // Sequential card fly-in into a tilted tactile Polaroid pile
        const arriveStart = 0.15 + frac * 2.0;
        const arriveDur = 0.68;
        const lp = (t - arriveStart) / arriveDur;
        if (lp <= 0) {
          o.group.visible = false;
        } else {
          o.group.visible = true;
          const e = easeOutBack(Math.min(1, lp));
          const fromSide = idx % 2 === 0 ? -1 : 1;
          const startPos = new THREE.Vector3(fromSide * 5.2, stackCenter.y + 1.8 - (idx % 3) * 0.9, stackCenter.z + 1.2);
          o.group.position.lerpVectors(startPos, finalStackPos, e);
          const startQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, fromSide * 0.8, fromSide * 0.65));
          o.group.quaternion.slerpQuaternions(startQ, stackQuatBase, Math.min(1, easeOutCubic(lp)));
          o.group.scale.setScalar(stackScale * THREE.MathUtils.lerp(1.22, 1.0, Math.min(1, lp)));
        }
      } else if (t < 6.5) {
        // Act 2: fan out from pile and fly along curved 3D arcs onto their branches
        o.group.visible = true;
        const scatterStart = 3.55 + frac * 1.25;
        const scatterDur = 1.45;
        const lp = (t - scatterStart) / scatterDur;
        if (lp <= 0) {
          // Gentle breathing while waiting to take flight
          o.group.position.copy(finalStackPos);
          o.group.position.y += Math.sin(t * 2.5 + idx) * 0.018;
          o.group.quaternion.copy(stackQuatBase);
          o.group.scale.setScalar(stackScale);
        } else if (lp < 1) {
          const e = easeInOutCubic(lp);
          const mid = new THREE.Vector3().lerpVectors(finalStackPos, o.anchorPos, 0.5);
          // Outward radial flare mid-flight
          const outDir = o.anchorPos.clone().setY(0).normalize();
          mid.addScaledVector(outDir, 2.2);
          mid.y += 1.25;

          const oneMinus = 1 - e;
          o.group.position.set(
            oneMinus * oneMinus * finalStackPos.x + 2 * oneMinus * e * mid.x + e * e * o.anchorPos.x,
            oneMinus * oneMinus * finalStackPos.y + 2 * oneMinus * e * mid.y + e * e * o.anchorPos.y,
            oneMinus * oneMinus * finalStackPos.z + 2 * oneMinus * e * mid.z + e * e * o.anchorPos.z
          );
          o.group.quaternion.slerpQuaternions(stackQuatBase, o.anchorQuat, e);
          o.group.scale.setScalar(THREE.MathUtils.lerp(stackScale, 1.0, e));
        } else {
          o.group.position.copy(o.anchorPos);
          o.group.quaternion.copy(o.anchorQuat);
          o.group.scale.setScalar(1.0);
        }
      } else {
        // Act 3 & 4: hanging on tree with gentle warm breeze sway
        o.group.visible = true;
        o.group.position.copy(o.anchorPos);
        o.group.quaternion.copy(o.anchorQuat);
        o.group.rotateZ(Math.sin(t * 1.45 + o.swayPhase) * 0.03);
        o.group.scale.setScalar(1.0);
      }
    });

    this.renderer.render(this.scene, this.camera);
  }

  _updateAmbientShaders(t) {
    this.foliageUniforms.uTime.value = t;
    this.lightsUniforms.uTime.value = t;
    this.snowUniforms.uTime.value = t;
    this.emberUniforms.uTime.value = t;

    this.starMesh.lookAt(this.camera.position);
    this.starMesh.rotateZ(Math.sin(t * 0.9) * 0.08);
    this.bokehSprites.forEach((sp) => {
      const d = sp.userData;
      sp.position.y = d.baseY + Math.sin(t * d.speed + d.phase) * 0.35;
      sp.material.opacity = d.baseOpacity * (0.82 + 0.18 * Math.sin(t * 0.9 + d.phase));
    });
  }

  _animateInteractive(t) {
    this._updateAmbientShaders(t);

    const starPulse = 2.5 + Math.sin(t * 2.1) * 0.25;
    this.starFlare.scale.set(starPulse, starPulse, 1);

    for (const o of this.ornaments) {
      const age = t - o.appearStart;
      if (age >= 0 && age < 0.85) {
        const e = easeOutBack(age / 0.85);
        o.group.position.copy(o.anchorPos);
        o.group.position.y += (1 - e) * 1.1;
        o.group.quaternion.copy(o.anchorQuat);
        o.group.scale.setScalar(THREE.MathUtils.lerp(0.25, 1.0, e));
      } else {
        o.group.position.copy(o.anchorPos);
        o.group.quaternion.copy(o.anchorQuat);
        o.group.rotateZ(Math.sin(t * 1.25 + o.swayPhase) * 0.032);
        o.group.scale.setScalar(1.0);
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  _startLoop() {
    const tick = () => {
      this._rafId = requestAnimationFrame(tick);
      if (this.isChoreographyActive) return;
      this.elapsed += this.clock.getDelta();
      this._animateInteractive(this.elapsed);
    };
    tick();
  }

  _handleResize() {
    if (this.isChoreographyActive) return;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.foliageUniforms.uPixelRatio.value = pr;
    this.lightsUniforms.uPixelRatio.value = pr;
    this.snowUniforms.uPixelRatio.value = pr;
    this.emberUniforms.uPixelRatio.value = pr;
    this.vortexUniforms.uPixelRatio.value = pr;
  }

  _handlePointerDown(e) {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  }

  _handlePointerUp(e) {
    if (this.isChoreographyActive) return;
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 7) return; // Ignore drags

    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    const targets = this.ornaments.map((o) => o.group.userData.bodyMesh);
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0 && this.onPhotoClick) {
      const photoId = hits[0].object.userData.photoId;
      if (photoId) this.onPhotoClick(photoId);
    }
  }

  _bindEvents() {
    this._onResize = () => this._handleResize();
    this._onPointerDown = (e) => this._handlePointerDown(e);
    this._onPointerUp = (e) => this._handlePointerUp(e);

    window.addEventListener('resize', this._onResize);
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointerup', this._onPointerUp);
  }

  dispose() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointerup', this._onPointerUp);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
