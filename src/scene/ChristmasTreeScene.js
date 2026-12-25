import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { THEMES } from '../data/presets.js';
import {
  createPolaroidOrnament,
  updatePolaroidTexture,
  disposePolaroidOrnament
} from './PolaroidFactory.js';

const TREE_BASE_Y = -2.9;
const TREE_HEIGHT = 6.25;
const TREE_MAX_RADIUS = 2.15;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeOutQuint(t) {
  return 1 - Math.pow(1 - clamp01(t), 5);
}

function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * clamp01(t)) - 1) / 2;
}

function easeOutBackSoft(t) {
  const x = clamp01(t);
  const c1 = 1.12;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

// Smooth radial profile matching the sculpted GLB tree's canopy (1.23w x 1.86h)
function getGlbCanopyRadius(t) {
  // t=0 at base of foliage (~12% up), t=1 near star (~88% up)
  return Math.pow(Math.max(0, 1 - t), 0.92) * TREE_MAX_RADIUS;
}

function makeGlowTexture(innerRgba, midRgba, outerRgba = 'rgba(0,0,0,0)') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.35, midRgba);
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Crisp geometric 6-pointed vector snowflake crystal texture
function makeSnowflakeCrystalTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.translate(size / 2, size / 2);
  ctx.strokeStyle = 'rgba(236, 246, 255, 0.92)';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(200, 232, 255, 0.45)';
  ctx.shadowBlur = 4;

  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -48);
    ctx.stroke();

    // Inner & outer crystal branches
    ctx.lineWidth = 2.0;
    for (const [yPos, len] of [[-18, 11], [-32, 14], [-42, 8]]) {
      ctx.beginPath();
      ctx.moveTo(0, yPos);
      ctx.lineTo(-len, yPos - len * 0.72);
      ctx.moveTo(0, yPos);
      ctx.lineTo(len, yPos - len * 0.72);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Delicate center hexagon
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (i * Math.PI) / 3;
    const x = Math.cos(a) * 9;
    const y = Math.sin(a) * 9;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStarFlareTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 2, 128, 128, 122);
  g.addColorStop(0, 'rgba(255, 252, 235, 0.95)');
  g.addColorStop(0.16, 'rgba(255, 224, 148, 0.65)');
  g.addColorStop(0.42, 'rgba(255, 196, 94, 0.18)');
  g.addColorStop(1, 'rgba(255, 190, 80, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.save();
  ctx.translate(128, 128);
  for (let i = 0; i < 4; i += 1) {
    ctx.rotate(Math.PI / 4);
    const len = i % 2 === 0 ? 122 : 68;
    const rg = ctx.createLinearGradient(-len, 0, len, 0);
    rg.addColorStop(0, 'rgba(255, 234, 180, 0)');
    rg.addColorStop(0.5, i % 2 === 0 ? 'rgba(255, 245, 214, 0.68)' : 'rgba(255, 226, 155, 0.34)');
    rg.addColorStop(1, 'rgba(255, 234, 180, 0)');
    ctx.fillStyle = rg;
    ctx.fillRect(-len, -2, len * 2, 4);
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeBackdropTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  // Deep velvety cosmic winter night so the sculpted PBR tree & galaxy floor shine with rich contrast
  const linear = ctx.createLinearGradient(0, 0, 0, 512);
  linear.addColorStop(0, '#040507');
  linear.addColorStop(0.58, theme.id === 'frost' ? '#070d16' : theme.id === 'classic' ? '#0d0607' : '#060c0a');
  linear.addColorStop(1, '#030406');
  ctx.fillStyle = linear;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle warm atmospheric halo centered right behind the tree
  const glow = ctx.createRadialGradient(256, 260, 14, 256, 260, 220);
  glow.addColorStop(0, theme.bgGlow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Warm luxury studio environment map so the GLB's PBR normal/metallic/roughness textures gleam realistically
function createWarmStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0c1310);

  const addPanel = (color, pos, scale) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.scale.set(scale[0], scale[1], 1);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  // Warm key softbox (fireplace right-front)
  addPanel(0xffe1a8, [6, 3.5, 6], [7, 7]);
  // Soft champagne top light
  addPanel(0xfff3d4, [0, 9, 2], [8, 8]);
  // Cool winter moon rim light (left-back)
  addPanel(0x88b4d8, [-7, 4.5, -5], [6, 7]);
  // Warm bounce from front-left so tree never has dead black shadow sides
  addPanel(0xd4a464, [-5, 1.5, 6], [5, 5]);
  // Subtle warm floor bounce
  addPanel(0x78562b, [0, -6, 0], [10, 10]);

  const rt = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return rt.texture;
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
    this.camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    this.defaultCamPos = new THREE.Vector3(0, 0.9, 12.8);
    this.defaultTarget = new THREE.Vector3(0, -0.05, 0);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    const initPr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(initPr);
    this.renderer.setSize(w, h, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.envMap = createWarmStudioEnvMap(this.renderer);
    this.scene.environment = this.envMap;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 5.4;
    this.controls.maxDistance = 19.0;
    this.controls.minPolarAngle = 0.25;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.45;

    this.isChoreographyActive = false;
    this.savedViewport = { w, h, pr: initPr };
    this.savedCamPos = this.defaultCamPos.clone();
    this.savedTarget = this.defaultTarget.clone();

    this.raycaster = new THREE.Raycaster();
    this.pointerDownPos = { x: 0, y: 0 };
    this.ornaments = [];

    this.treeGroup = new THREE.Group();
    this.scene.add(this.treeGroup);

    this.glbRoot = null;
    this.glbMaterials = [];
    this.modelApexY = TREE_BASE_Y + TREE_HEIGHT - 0.15;

    this._setupLights();
    this._setupBackdrop();
    this._setupGalaxyStardustFloor();
    this._setupSkyStarsAndBokeh();
    this._setupVectorSnowflakes();
    this._setupShootingStar();
    this._loadDecoratedTreeGlb();
    this._setupFairyLightSparks();
    this._setupStarHalo();
    this._setupStardustVortex();

    this._bindEvents();
    this._rafId = null;
    this._startLoop();
  }

  _setupLights() {
    this.ambientLight = new THREE.AmbientLight(0xf6e9d2, 0.72);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xffe8be, 0x162b22, 1.05);
    this.scene.add(this.hemiLight);

    // Primary warm gallery spotlight illuminating the sculpted branches & baubles
    this.keyLight = new THREE.DirectionalLight(0xffe4b3, 2.2);
    this.keyLight.position.set(5.5, 7.5, 8.5);
    this.scene.add(this.keyLight);

    // Cool winter backlight separating tree silhouette cleanly from dark sky
    this.rimLight = new THREE.DirectionalLight(0xa4cdf0, 1.25);
    this.rimLight.position.set(-6.5, 6.0, -7.0);
    this.scene.add(this.rimLight);

    // Soft warm fill from front-left so both sides of the tree stay lush and readable
    this.fillLight = new THREE.DirectionalLight(0xffcf88, 0.95);
    this.fillLight.position.set(-5.5, 2.2, 6.5);
    this.scene.add(this.fillLight);

    // Warm golden crown light right at the 8-point star
    this.starPointLight = new THREE.PointLight(0xffe29e, 4.0, 11, 1.5);
    this.starPointLight.position.set(0, this.modelApexY + 0.15, 0.35);
    this.treeGroup.add(this.starPointLight);
  }

  _setupBackdrop() {
    this.backdropTex = makeBackdropTexture(this.theme);
    this.scene.background = this.backdropTex;
    this.scene.fog = new THREE.FogExp2('#040608', 0.022);
  }

  _loadDecoratedTreeGlb() {
    const loader = new GLTFLoader();
    loader.load(
      './models/decorated-christmas-tree.glb',
      (gltf) => {
        const root = gltf.scene;
        const box = new THREE.Box3().setFromObject(root);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const scale = TREE_HEIGHT / Math.max(0.001, size.y);
        root.scale.setScalar(scale);

        // Recompute bounds after scaling and seat base flush on TREE_BASE_Y
        const scaledBox = new THREE.Box3().setFromObject(root);
        const scaledCenter = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);
        root.position.x -= scaledCenter.x;
        root.position.z -= scaledCenter.z;
        root.position.y += TREE_BASE_Y - scaledBox.min.y;

        this.modelApexY = TREE_BASE_Y + TREE_HEIGHT - 0.18;
        if (this.starFlare) {
          this.starFlare.position.set(0, this.modelApexY, 0);
        }
        if (this.starPointLight) {
          this.starPointLight.position.set(0, this.modelApexY + 0.15, 0.35);
        }

        const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
        root.traverse((obj) => {
          if (obj.isMesh && obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((m) => {
              if (m.map) {
                m.map.anisotropy = Math.min(8, maxAniso);
                m.map.needsUpdate = true;
              }
              if (m.normalMap) m.normalMap.anisotropy = Math.min(8, maxAniso);
              m.envMapIntensity = 1.45;
              // Gently elevate festive warmth so metallic ornaments pop in dark night scene
              m.roughness = Math.min(m.roughness, 0.92);
              m.needsUpdate = true;
              this.glbMaterials.push(m);
            });
          }
        });

        this.glbRoot = root;
        this.treeGroup.add(root);
        this._applyThemeToModel();
      },
      undefined,
      (err) => {
        console.error('Failed to load decorated-christmas-tree.glb:', err);
      }
    );
  }

  _applyThemeToModel() {
    const tint =
      this.themeId === 'frost'
        ? new THREE.Color(0xcce2ff)
        : this.themeId === 'classic'
          ? new THREE.Color(0xffe8df)
          : new THREE.Color(0xfff7ea);

    this.glbMaterials.forEach((m) => {
      m.color.copy(tint);
      m.needsUpdate = true;
    });
  }

  // Wide galaxy stardust floor inspired by galaxy-christmas-tree (1 ultra-fast draw call!)
  _setupGalaxyStardustFloor() {
    const count = 9200;
    const rand = seededRandom(20261225);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    const palette = [
      new THREE.Color('#f7dfa0'),
      new THREE.Color('#d8a854'),
      new THREE.Color('#6ca87d'),
      new THREE.Color('#fff4d8'),
      new THREE.Color('#d87b56')
    ];

    for (let i = 0; i < count; i += 1) {
      // Spiral galaxy distribution denser around tree base, fading smoothly far out
      const u = Math.pow(rand(), 0.72);
      const r = 1.15 + u * 13.5;
      const arm = (i % 4) * (Math.PI * 0.5);
      const swirl = r * 0.42 + arm + (rand() - 0.5) * (1.2 + u * 2.2);
      positions[i * 3] = Math.cos(swirl) * r;
      positions[i * 3 + 1] = TREE_BASE_Y + (rand() - 0.5) * 0.14;
      positions[i * 3 + 2] = Math.sin(swirl) * r;

      const c = palette[Math.floor(rand() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      sizes[i] = (3.5 + Math.pow(rand(), 2.2) * 14.0) * (1.0 - u * 0.4);
      phases[i] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.floorUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uTint: { value: new THREE.Color(1, 1, 1) }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.floorUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float r = length(p.xz);
          // Subtle cosmic drift rotation
          float ang = uTime * 0.035 / (1.0 + r * 0.18);
          float ca = cos(ang);
          float sa = sin(ang);
          p.xz = mat2(ca, -sa, sa, ca) * p.xz;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (11.5 / -mvPosition.z);
          float twinkle = 0.52 + 0.48 * sin(uTime * 2.1 + aPhase * 3.0);
          float radialFade = smoothstep(14.8, 3.2, r);
          vColor = aColor;
          vAlpha = twinkle * radialFade * 0.85;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTint;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float spark = pow(1.0 - d * 2.0, 2.2);
          gl_FragColor = vec4(vColor * uTint, spark * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.galaxyFloor = new THREE.Points(geo, mat);
    this.scene.add(this.galaxyFloor);

    // Subtle soft warm golden ground pool right beneath the tree stand
    const poolTex = makeGlowTexture(
      'rgba(255, 224, 152, 0.34)',
      'rgba(180, 148, 86, 0.1)',
      'rgba(0,0,0,0)'
    );
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(7.2, 7.2),
      new THREE.MeshBasicMaterial({
        map: poolTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, TREE_BASE_Y + 0.02, 0);
    this.treeGroup.add(pool);
  }

  _setupSkyStarsAndBokeh() {
    // Crisp distant winter night stars
    const starCount = 460;
    const rand = seededRandom(31415);
    const positions = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);
    const phases = new Float32Array(starCount);

    for (let i = 0; i < starCount; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = rand() * Math.PI * 0.62;
      const r = 24 + rand() * 18;
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r * 0.72 - 1.0;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      sizes[i] = 4 + Math.pow(rand(), 2.0) * 14;
      phases[i] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.skyUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (18.0 / -mvPosition.z);
          vAlpha = 0.35 + 0.55 * (0.5 + 0.5 * sin(uTime * 1.8 + aPhase * 4.0));
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float g = pow(1.0 - d * 2.0, 2.4);
          gl_FragColor = vec4(1.0, 0.95, 0.84, g * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.skyStars = new THREE.Points(geo, mat);
    this.scene.add(this.skyStars);

    // Subtle out-of-focus bokeh orbs in background
    const bokehGroup = new THREE.Group();
    this.bokehSprites = [];
    this.bokehTextures = this.theme.bokehColors.map((c) => makeGlowTexture(c, c, 'rgba(0,0,0,0)'));

    for (let i = 0; i < 14; i += 1) {
      const tex = this.bokehTextures[i % this.bokehTextures.length];
      const spMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.22 + rand() * 0.18
      });
      const sp = new THREE.Sprite(spMat);
      const a = rand() * Math.PI * 2;
      const dist = 14 + rand() * 12;
      sp.position.set(Math.cos(a) * dist, -1.5 + rand() * 9.5, Math.sin(a) * dist);
      const scale = 2.0 + rand() * 3.6;
      sp.scale.set(scale, scale, 1);
      sp.userData = {
        baseY: sp.position.y,
        phase: rand() * Math.PI * 2,
        speed: 0.2 + rand() * 0.28,
        baseOpacity: spMat.opacity
      };
      bokehGroup.add(sp);
      this.bokehSprites.push(sp);
    }
    this.scene.add(bokehGroup);
  }

  // Crisp 6-pointed vector crystal snowflakes + delicate snow dust
  _setupVectorSnowflakes() {
    const crystalTex = makeSnowflakeCrystalTexture();
    const rand = seededRandom(9012);

    // 1. 42 crisp rotating 6-pointed crystal snowflakes at varied depths (signature charm!)
    this.crystalFlakes = [];
    const flakeGroup = new THREE.Group();
    for (let i = 0; i < 42; i += 1) {
      const mat = new THREE.SpriteMaterial({
        map: crystalTex,
        color: new THREE.Color(this.theme.snowTint),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.22 + rand() * 0.42
      });
      const sp = new THREE.Sprite(mat);
      const x = (rand() - 0.5) * 20;
      const y = -3.2 + rand() * 11.5;
      const z = (rand() - 0.5) * 18;
      // Keep immediate center-front clear so flakes never cover the tree face
      const sx = Math.abs(x) < 2.2 && z > 2 ? (x >= 0 ? x + 2.6 : x - 2.6) : x;
      sp.position.set(sx, y, z);
      const size = 0.22 + Math.pow(rand(), 1.6) * 0.62;
      sp.scale.set(size, size, 1);
      sp.userData = {
        baseX: sx,
        baseY: y,
        baseZ: z,
        speed: 0.24 + rand() * 0.42,
        phase: rand() * Math.PI * 2,
        spinSpeed: (rand() - 0.5) * 0.55
      };
      flakeGroup.add(sp);
      this.crystalFlakes.push(sp);
    }
    this.scene.add(flakeGroup);

    // 2. 420 fine atmospheric snow motes
    const snowCount = 420;
    const positions = new Float32Array(snowCount * 3);
    const sizes = new Float32Array(snowCount);
    const speeds = new Float32Array(snowCount);
    const phases = new Float32Array(snowCount);

    for (let i = 0; i < snowCount; i += 1) {
      positions[i * 3] = (rand() - 0.5) * 24;
      positions[i * 3 + 1] = -3.8 + rand() * 13.5;
      positions[i * 3 + 2] = (rand() - 0.5) * 24;
      sizes[i] = 5 + rand() * 11;
      speeds[i] = 0.28 + rand() * 0.65;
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
          float range = 13.5;
          p.y = mod(p.y - uTime * aSpeed + 3.8, range) - 3.8;
          p.x += sin(uTime * 0.38 + aPhase) * 0.35;
          p.z += cos(uTime * 0.32 + aPhase * 1.3) * 0.3;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (9.5 / -mvPosition.z);
          vAlpha = smoothstep(9.5, 7.0, p.y) * smoothstep(-3.8, -2.0, p.y) * 0.58;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.0);
          gl_FragColor = vec4(uColor, soft * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.scene.add(this.snowPoints);
  }

  // Periodic golden shooting star streaking across the upper night sky
  _setupShootingStar() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 32;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 16, 256, 16);
    g.addColorStop(0, 'rgba(255, 240, 200, 0)');
    g.addColorStop(0.7, 'rgba(255, 228, 165, 0.55)');
    g.addColorStop(0.95, 'rgba(255, 252, 238, 1)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 12, 256, 8);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;

    this.meteorMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      opacity: 0
    });
    this.meteorMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.24), this.meteorMat);
    this.meteorMesh.rotation.z = -0.34;
    this.scene.add(this.meteorMesh);
  }

  // Subtle pinpoint warm fairy-light sparks hugging the sculpted GLB tree
  _setupFairyLightSparks() {
    const count = 260;
    const rand = seededRandom(7711);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const heights = new Float32Array(count);

    const turns = 6.2;
    for (let i = 0; i < count; i += 1) {
      const f = i / (count - 1);
      const t = 0.08 + f * 0.78;
      const angle = f * turns * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const r = getGlbCanopyRadius(t) * (0.98 + rand() * 0.14);
      const y = TREE_BASE_Y + 0.75 + t * (TREE_HEIGHT - 1.25) + (rand() - 0.5) * 0.16;

      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(angle) * r;

      const c = new THREE.Color(this.theme.lights[i % this.theme.lights.length]);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      sizes[i] = 14 + rand() * 18;
      phases[i] = rand() * Math.PI * 2;
      heights[i] = t;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aHeight', new THREE.BufferAttribute(heights, 1));

    this.bulbUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uIgniteHeight: { value: 1.2 },
      uBrightness: { value: 1.0 }
    };

    const mat = new THREE.ShaderMaterial({
      uniforms: this.bulbUniforms,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        attribute float aHeight;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform float uIgniteHeight;
        varying vec3 vColor;
        varying float vGlow;
        void main() {
          float ignited = smoothstep(aHeight - 0.08, aHeight + 0.05, uIgniteHeight);
          float pulse = 0.55 + 0.45 * sin(uTime * 2.5 + aPhase * 2.7);
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (11.0 / -mvPosition.z) * (0.65 + 0.45 * pulse * ignited);
          vColor = aColor;
          vGlow = ignited * pulse;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uBrightness;
        varying vec3 vColor;
        varying float vGlow;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = exp(-d * d * 48.0);
          float halo = pow(1.0 - d * 2.0, 2.8) * 0.52;
          float a = clamp(core + halo, 0.0, 1.0) * vGlow;
          vec3 col = mix(vColor, vec3(1.0, 0.98, 0.92), core * 0.9);
          gl_FragColor = vec4(col * uBrightness, a);
        }
      `,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.bulbGeo = geo;
    this.bulbPoints = new THREE.Points(geo, mat);
    this.treeGroup.add(this.bulbPoints);
  }

  _setupStarHalo() {
    // Luminous star-flare halo aligned with the GLB model's built-in 8-pointed gold star!
    const flareTex = makeStarFlareTexture();
    this.starFlareMat = new THREE.SpriteMaterial({
      map: flareTex,
      color: new THREE.Color(this.theme.starGlow),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.88
    });
    this.starFlare = new THREE.Sprite(this.starFlareMat);
    this.starFlare.position.set(0, this.modelApexY, 0);
    this.starFlare.scale.set(2.4, 2.4, 1);
    this.treeGroup.add(this.starFlare);
  }

  _setupStardustVortex() {
    const count = 420;
    const rand = seededRandom(4242);
    const positions = new Float32Array(count * 3);
    const progress = new Float32Array(count);
    const radii = new Float32Array(count);
    const sizes = new Float32Array(count);

    for (let i = 0; i < count; i += 1) {
      progress[i] = i / count;
      radii[i] = 0.92 + rand() * 0.35;
      sizes[i] = 14 + rand() * 22;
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
          float angle = t * 20.5 + uHead * 6.5;
          float r = pow(max(0.0, 1.0 - t), 0.84) * 2.85 * aRadius;
          vec3 p = vec3(
            cos(angle) * r,
            -2.6 + t * 6.3,
            sin(angle) * r
          );
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float dist = abs(t - uHead);
          float band = smoothstep(0.32, 0.0, dist);
          gl_PointSize = aSize * uPixelRatio * (11.0 / -mvPosition.z) * (0.35 + 0.95 * band);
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
          gl_FragColor = vec4(uColor * 1.4, glow * vAlpha * uOpacity);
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
    // Hug the sculpted GLB canopy cleanly at golden-angle intervals
    const minT = 0.16;
    const maxT = 0.72;
    const frac = total <= 1 ? 0.42 : index / (total - 1);
    const t = minT + frac * (maxT - minT);
    const angle = index * GOLDEN_ANGLE + 0.4;
    const r = getGlbCanopyRadius(t) + 0.44;
    const y = TREE_BASE_Y + 0.9 + t * (TREE_HEIGHT - 1.55);

    const pos = new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);

    const dummy = new THREE.Object3D();
    dummy.position.copy(pos);
    dummy.lookAt(Math.cos(angle) * (r + 3.5), y + 0.36, Math.sin(angle) * (r + 3.5));
    return { pos, quat: dummy.quaternion.clone() };
  }

  syncPhotos(photos, animateNew = false) {
    const existingById = new Map(this.ornaments.map((o) => [o.photo.id, o]));
    const nextIds = new Set(photos.map((p) => p.id));
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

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
        const group = createPolaroidOrnament(photo, maxAniso);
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
          stackTiltZ: (idx % 2 === 0 ? 1 : -1) * (0.045 + (idx % 5) * 0.024),
          stackOffsetX: ((idx % 3) - 1) * 0.065,
          stackOffsetY: ((idx % 4) - 1.5) * 0.045
        };
      } else {
        entry.photo = photo;
        entry.anchorPos = pos;
        entry.anchorQuat = quat;
        entry.stackTiltZ = (idx % 2 === 0 ? 1 : -1) * (0.045 + (idx % 5) * 0.024);
      }
      nextOrnaments.push(entry);
    });

    this.ornaments = nextOrnaments;
  }

  updatePhotoCaption(photo) {
    const entry = this.ornaments.find((o) => o.photo.id === photo.id);
    if (!entry) return;
    entry.photo = photo;
    updatePolaroidTexture(entry.group, photo, this.renderer.capabilities.getMaxAnisotropy());
  }

  setTheme(themeId) {
    const theme = THEMES[themeId];
    if (!theme) return;
    this.themeId = themeId;
    this.theme = theme;

    const oldBg = this.backdropTex;
    this.backdropTex = makeBackdropTexture(theme);
    this.scene.background = this.backdropTex;
    if (oldBg) oldBg.dispose();

    this._applyThemeToModel();

    if (themeId === 'frost') {
      this.keyLight.color.set('#d8ecff');
      this.rimLight.color.set('#7fb8ff');
      this.floorUniforms.uTint.value.set('#b8dbff');
    } else if (themeId === 'classic') {
      this.keyLight.color.set('#ffdfaa');
      this.rimLight.color.set('#f2a298');
      this.floorUniforms.uTint.value.set('#ffdfbe');
    } else {
      this.keyLight.color.set('#ffe4b3');
      this.rimLight.color.set('#a4cdf0');
      this.floorUniforms.uTint.value.set('#ffffff');
    }

    const lightColorsAttr = this.bulbGeo.getAttribute('aColor');
    for (let i = 0; i < lightColorsAttr.count; i += 1) {
      const c = new THREE.Color(theme.lights[i % theme.lights.length]);
      lightColorsAttr.setXYZ(i, c.r, c.g, c.b);
    }
    lightColorsAttr.needsUpdate = true;

    this.starFlareMat.color.set(theme.starGlow);
    this.snowUniforms.uColor.value.set(theme.snowTint);
    this.vortexUniforms.uColor.value.set(theme.starColor);
    this.crystalFlakes.forEach((f) => f.material.color.set(theme.snowTint));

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

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.floorUniforms.uPixelRatio.value = 1;
    this.skyUniforms.uPixelRatio.value = 1;
    this.bulbUniforms.uPixelRatio.value = 1;
    this.snowUniforms.uPixelRatio.value = 1;
    this.vortexUniforms.uPixelRatio.value = 1;
  }

  exitChoreographyMode() {
    this.isChoreographyActive = false;
    this.vortexUniforms.uOpacity.value = 0;
    this.bulbUniforms.uIgniteHeight.value = 1.2;
    this.bulbUniforms.uBrightness.value = 1.0;
    this.starFlare.scale.set(2.4, 2.4, 1);

    const { w, h, pr } = this.savedViewport;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.floorUniforms.uPixelRatio.value = pr;
    this.skyUniforms.uPixelRatio.value = pr;
    this.bulbUniforms.uPixelRatio.value = pr;
    this.snowUniforms.uPixelRatio.value = pr;
    this.vortexUniforms.uPixelRatio.value = pr;

    this.camera.position.copy(this.savedCamPos);
    this.controls.target.copy(this.savedTarget);
    this.controls.enabled = true;
    this.controls.update();

    for (const o of this.ornaments) {
      o.group.position.copy(o.anchorPos);
      o.group.quaternion.copy(o.anchorQuat);
      o.group.scale.setScalar(1);
      o.group.visible = true;
    }
  }

  // Silky 15.0s 4-Act Cinematic Choreography
  renderChoreographyFrame(t, duration = 15.0, aspect = '9:16') {
    const isPortrait = aspect === '9:16';
    const time = this.elapsed + t;
    this._updateAmbientShaders(time);

    const heroDist = isPortrait ? 15.8 : 11.4;
    const act1Dist = isPortrait ? 14.0 : 10.6;
    const stackCenter = new THREE.Vector3(0, isPortrait ? 0.42 : 0.35, act1Dist - (isPortrait ? 6.0 : 4.8));
    const stackScale = isPortrait ? 1.56 : 1.46;
    const totalPhotos = this.ornaments.length;

    if (t < 3.6) {
      const p = easeInOutSine(t / 3.6);
      const z = THREE.MathUtils.lerp(act1Dist + 0.65, act1Dist, p);
      this.camera.position.set(Math.sin(p * Math.PI * 0.4) * 0.25, 0.72 + p * 0.1, z);
      this.camera.lookAt(0, isPortrait ? 0.42 : 0.3, 0);
      this.bulbUniforms.uIgniteHeight.value = 0.2 + p * 0.2;
      this.bulbUniforms.uBrightness.value = 0.8;
      this.vortexUniforms.uOpacity.value = 0;
      this.starFlare.scale.set(2.1, 2.1, 1);
    } else if (t < 6.8) {
      const p = easeInOutCubic((t - 3.6) / 3.2);
      const z = THREE.MathUtils.lerp(act1Dist, heroDist, p);
      this.camera.position.set(
        Math.sin(p * Math.PI * 0.5) * 0.55,
        THREE.MathUtils.lerp(0.82, 1.08, p),
        z
      );
      this.camera.lookAt(0, THREE.MathUtils.lerp(isPortrait ? 0.42 : 0.3, isPortrait ? 1.05 : 0.45, p), 0);

      this.vortexUniforms.uHead.value = p * 1.18 - 0.08;
      this.vortexUniforms.uOpacity.value = Math.sin(p * Math.PI) * 0.95;
      this.bulbUniforms.uIgniteHeight.value = THREE.MathUtils.lerp(0.3, 1.25, p);
      this.bulbUniforms.uBrightness.value = THREE.MathUtils.lerp(0.8, 1.22, p);
      const starBurst = 2.1 + Math.pow(Math.max(0, p - 0.35), 1.35) * 2.2;
      this.starFlare.scale.set(starBurst, starBurst, 1);
    } else if (t < 13.5) {
      const p = (t - 6.8) / 6.7;
      const easedAngle = easeInOutSine(Math.min(1, p)) * Math.PI * 2;
      const radius = heroDist - Math.sin(p * Math.PI) * 1.0;
      const camY = 1.08 + Math.sin(p * Math.PI) * 0.78;
      this.camera.position.set(Math.sin(easedAngle) * radius, camY, Math.cos(easedAngle) * radius);
      this.camera.lookAt(0, isPortrait ? 1.05 : 0.45, 0);

      this.vortexUniforms.uOpacity.value = Math.max(0, (1 - p * 3.8) * 0.45);
      this.bulbUniforms.uIgniteHeight.value = 1.25;
      this.bulbUniforms.uBrightness.value = 1.12 + 0.1 * Math.sin(t * 2.2);
      const sf = 2.6 + Math.sin(t * 3.0) * 0.25;
      this.starFlare.scale.set(sf, sf, 1);
    } else {
      const p = easeOutQuint((t - 13.5) / Math.max(0.1, duration - 13.5));
      this.camera.position.set(0, THREE.MathUtils.lerp(1.08, 0.9, p), THREE.MathUtils.lerp(heroDist, heroDist + 0.4, p));
      this.camera.lookAt(0, isPortrait ? 1.05 : 0.45, 0);
      this.vortexUniforms.uOpacity.value = 0;
      this.bulbUniforms.uIgniteHeight.value = 1.25;
      this.bulbUniforms.uBrightness.value = 1.14;
      this.starFlare.scale.set(2.7 + p * 0.2, 2.7 + p * 0.2, 1);
    }

    const stackQuatBase = new THREE.Quaternion();
    const euler = new THREE.Euler();

    this.ornaments.forEach((o, idx) => {
      const n = Math.max(1, totalPhotos);
      const frac = n === 1 ? 0 : idx / (n - 1);

      const finalStackPos = new THREE.Vector3(
        stackCenter.x + o.stackOffsetX,
        stackCenter.y + o.stackOffsetY,
        stackCenter.z + idx * 0.038
      );
      euler.set(-0.04, 0.04 * Math.sin(idx * 1.9), o.stackTiltZ);
      stackQuatBase.setFromEuler(euler);

      if (t < 3.6) {
        const arriveStart = 0.15 + frac * 2.05;
        const arriveDur = 0.78;
        const lp = (t - arriveStart) / arriveDur;
        if (lp <= 0) {
          o.group.visible = false;
        } else {
          o.group.visible = true;
          const e = easeOutBackSoft(Math.min(1, lp));
          const fromSide = idx % 2 === 0 ? -1 : 1;
          const startPos = new THREE.Vector3(fromSide * 5.6, stackCenter.y + 1.6 - (idx % 3) * 0.85, stackCenter.z + 1.3);
          o.group.position.lerpVectors(startPos, finalStackPos, e);
          const startQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24, fromSide * 0.7, fromSide * 0.52));
          o.group.quaternion.slerpQuaternions(startQ, stackQuatBase, Math.min(1, easeOutCubic(lp)));
          o.group.scale.setScalar(stackScale * THREE.MathUtils.lerp(1.18, 1.0, Math.min(1, lp)));
        }
      } else if (t < 6.8) {
        o.group.visible = true;
        const scatterStart = 3.65 + frac * 1.35;
        const scatterDur = 1.55;
        const lp = (t - scatterStart) / scatterDur;
        if (lp <= 0) {
          o.group.position.copy(finalStackPos);
          o.group.position.y += Math.sin(t * 2.4 + idx) * 0.015;
          o.group.quaternion.copy(stackQuatBase);
          o.group.scale.setScalar(stackScale);
        } else if (lp < 1) {
          const e = easeInOutCubic(lp);
          const mid = new THREE.Vector3().lerpVectors(finalStackPos, o.anchorPos, 0.5);
          const outDir = o.anchorPos.clone().setY(0).normalize();
          mid.addScaledVector(outDir, 2.3);
          mid.y += 1.25;

          const oneMinus = 1 - e;
          o.group.position.set(
            oneMinus * oneMinus * finalStackPos.x + 2 * oneMinus * e * mid.x + e * e * o.anchorPos.x,
            oneMinus * oneMinus * finalStackPos.y + 2 * oneMinus * e * mid.y + e * e * o.anchorPos.y,
            oneMinus * oneMinus * finalStackPos.z + 2 * oneMinus * e * mid.z + e * e * o.anchorPos.z
          );
          o.group.quaternion.slerpQuaternions(stackQuatBase, o.anchorQuat, e);
          o.group.rotateZ(Math.sin(lp * Math.PI) * 0.22 * (idx % 2 === 0 ? 1 : -1));
          o.group.scale.setScalar(THREE.MathUtils.lerp(stackScale, 1.0, e));
        } else {
          o.group.position.copy(o.anchorPos);
          o.group.quaternion.copy(o.anchorQuat);
          o.group.scale.setScalar(1.0);
        }
      } else {
        o.group.visible = true;
        o.group.position.copy(o.anchorPos);
        o.group.quaternion.copy(o.anchorQuat);
        o.group.rotateZ(Math.sin(t * 1.35 + o.swayPhase) * 0.025);
        o.group.scale.setScalar(1.0);
      }
    });

    this.renderer.render(this.scene, this.camera);
  }

  _updateAmbientShaders(t) {
    this.floorUniforms.uTime.value = t;
    this.skyUniforms.uTime.value = t;
    this.bulbUniforms.uTime.value = t;
    this.snowUniforms.uTime.value = t;

    // Gentle drift & slow crystal spin for 6-pointed vector snowflakes
    for (const sp of this.crystalFlakes) {
      const d = sp.userData;
      const range = 11.5;
      const y = ((d.baseY - t * d.speed + 3.2) % range + range) % range - 3.2;
      sp.position.y = y;
      sp.position.x = d.baseX + Math.sin(t * 0.42 + d.phase) * 0.45;
      sp.material.rotation = t * d.spinSpeed;
    }

    // Periodic shooting star streaking across upper sky every 7 seconds
    const cycle = t % 7.0;
    if (cycle < 1.15) {
      const p = cycle / 1.15;
      this.meteorMesh.position.set(
        THREE.MathUtils.lerp(-8.5, 4.5, p),
        THREE.MathUtils.lerp(6.8, 3.0, p),
        -12
      );
      this.meteorMat.opacity = Math.sin(p * Math.PI) * 0.9;
    } else {
      this.meteorMat.opacity = 0;
    }

    this.bokehSprites.forEach((sp) => {
      const d = sp.userData;
      sp.position.y = d.baseY + Math.sin(t * d.speed + d.phase) * 0.32;
      sp.material.opacity = d.baseOpacity * (0.84 + 0.16 * Math.sin(t * 0.85 + d.phase));
    });
  }

  _animateInteractive(t) {
    this._updateAmbientShaders(t);

    const starPulse = 2.4 + Math.sin(t * 2.0) * 0.22;
    this.starFlare.scale.set(starPulse, starPulse, 1);

    for (const o of this.ornaments) {
      const age = t - o.appearStart;
      if (age >= 0 && age < 0.85) {
        const e = easeOutBackSoft(age / 0.85);
        o.group.position.copy(o.anchorPos);
        o.group.position.y += (1 - e) * 1.05;
        o.group.quaternion.copy(o.anchorQuat);
        o.group.scale.setScalar(THREE.MathUtils.lerp(0.28, 1.0, e));
      } else {
        o.group.position.copy(o.anchorPos);
        o.group.quaternion.copy(o.anchorQuat);
        o.group.rotateZ(Math.sin(t * 1.2 + o.swayPhase) * 0.026);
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
    this.floorUniforms.uPixelRatio.value = pr;
    this.skyUniforms.uPixelRatio.value = pr;
    this.bulbUniforms.uPixelRatio.value = pr;
    this.snowUniforms.uPixelRatio.value = pr;
    this.vortexUniforms.uPixelRatio.value = pr;
  }

  _handlePointerDown(e) {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  }

  _handlePointerUp(e) {
    if (this.isChoreographyActive) return;
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 7) return;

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
