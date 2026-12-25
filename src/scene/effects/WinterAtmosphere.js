import * as THREE from 'three';

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeBackdropTexture(theme) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');

  const linear = ctx.createLinearGradient(0, 0, 0, 512);
  linear.addColorStop(0, theme.bgTop);
  linear.addColorStop(0.56, theme.bgMid);
  linear.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = linear;
  ctx.fillRect(0, 0, 512, 512);

  const glow = ctx.createRadialGradient(256, 265, 10, 256, 265, 240);
  glow.addColorStop(0, theme.bgGlow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSnowflakeCrystalTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.translate(size / 2, size / 2);
  ctx.strokeStyle = 'rgba(240, 248, 255, 0.92)';
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(200, 232, 255, 0.45)';
  ctx.shadowBlur = 4;

  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -48);
    ctx.stroke();

    ctx.lineWidth = 1.9;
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

  ctx.lineWidth = 1.6;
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

export class WinterAtmosphere {
  constructor(scene, theme, qualityPreset) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.backdropTex = makeBackdropTexture(theme);
    this.scene.background = this.backdropTex;

    this._crystalTex = makeSnowflakeCrystalTexture();
    this._targetSnowColor = new THREE.Color(theme.snowTint);

    this._setupSkyStars();
    this._setupCrystalSnowflakes(theme);
    this._setupSnowDust(theme, qualityPreset.snowParticles);
    this._setupShootingStar();
  }

  _setupSkyStars() {
    const starCount = 640;
    const rand = seededRandom(314159);
    const positions = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);
    const phases = new Float32Array(starCount);

    for (let i = 0; i < starCount; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = rand() * Math.PI * 0.7;
      const r = 24 + rand() * 20;
      positions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      positions[i * 3 + 1] = Math.cos(phi) * r * 0.78 - 2.0;
      positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      sizes[i] = 3.5 + Math.pow(rand(), 2.2) * 14.0;
      phases[i] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.skyUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 }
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
          gl_PointSize = aSize * uPixelRatio * (18.0 / max(1.0, -mvPosition.z));
          vAlpha = 0.25 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.9 + aPhase * 5.0));
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float g = pow(1.0 - d * 2.0, 2.5);
          gl_FragColor = vec4(0.95, 0.96, 1.0, g * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.skyStars = new THREE.Points(geo, mat);
    this.group.add(this.skyStars);
  }

  _setupCrystalSnowflakes(theme) {
    const rand = seededRandom(9012);
    this.crystalFlakes = [];
    this.flakeGroup = new THREE.Group();

    for (let i = 0; i < 36; i += 1) {
      const mat = new THREE.SpriteMaterial({
        map: this._crystalTex,
        color: new THREE.Color(theme.snowTint),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.18 + rand() * 0.34
      });
      const sp = new THREE.Sprite(mat);
      const x = (rand() - 0.5) * 22;
      const y = -3.6 + rand() * 12.5;
      const z = (rand() - 0.5) * 18;
      const sx = Math.abs(x) < 2.5 && z > 1.5 ? (x >= 0 ? x + 2.8 : x - 2.8) : x;
      sp.position.set(sx, y, z);
      const size = 0.18 + Math.pow(rand(), 1.7) * 0.52;
      sp.scale.set(size, size, 1);
      sp.userData = {
        baseX: sx,
        baseY: y,
        speed: 0.22 + rand() * 0.38,
        phase: rand() * Math.PI * 2,
        spinSpeed: (rand() - 0.5) * 0.5
      };
      this.flakeGroup.add(sp);
      this.crystalFlakes.push(sp);
    }
    this.group.add(this.flakeGroup);
  }

  _setupSnowDust(theme, snowCount) {
    const rand = seededRandom(4409);
    const positions = new Float32Array(snowCount * 3);
    const sizes = new Float32Array(snowCount);
    const speeds = new Float32Array(snowCount);
    const phases = new Float32Array(snowCount);

    for (let i = 0; i < snowCount; i += 1) {
      positions[i * 3] = (rand() - 0.5) * 26;
      positions[i * 3 + 1] = -4.0 + rand() * 14.5;
      positions[i * 3 + 2] = (rand() - 0.5) * 26;
      sizes[i] = 4.5 + rand() * 11.5;
      speeds[i] = 0.28 + rand() * 0.65;
      phases[i] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.snowUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uColor: { value: new THREE.Color(theme.snowTint) }
    };

    const mat = new THREE.ShaderMaterial({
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
          p.y = mod(p.y - uTime * aSpeed + 4.0, range) - 4.0;
          p.x += sin(uTime * 0.38 + aPhase) * 0.4;
          p.z += cos(uTime * 0.32 + aPhase * 1.3) * 0.35;
          vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (9.5 / max(1.0, -mvPosition.z));
          vAlpha = smoothstep(10.0, 7.2, p.y) * smoothstep(-4.0, -2.0, p.y) * 0.55;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.2);
          gl_FragColor = vec4(uColor, soft * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    this.snowPoints = new THREE.Points(geo, mat);
    this.group.add(this.snowPoints);
  }

  _setupShootingStar() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 32;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 16, 256, 16);
    g.addColorStop(0, 'rgba(255, 240, 200, 0)');
    g.addColorStop(0.68, 'rgba(255, 232, 182, 0.55)');
    g.addColorStop(0.95, 'rgba(255, 252, 244, 1)');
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
    this.meteorMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 0.22), this.meteorMat);
    this.meteorMesh.rotation.z = -0.34;
    this.group.add(this.meteorMesh);
  }

  setTheme(theme) {
    const oldBg = this.backdropTex;
    this.backdropTex = makeBackdropTexture(theme);
    this.scene.background = this.backdropTex;
    if (oldBg) oldBg.dispose();

    this._targetSnowColor.set(theme.snowTint);
  }

  setQuality(qualityPreset, theme) {
    if (this.snowPoints) {
      this.group.remove(this.snowPoints);
      this.snowPoints.geometry.dispose();
      this.snowPoints.material.dispose();
    }
    this._setupSnowDust(theme, qualityPreset.snowParticles);
  }

  update(time, dt, pixelRatio) {
    this.skyUniforms.uTime.value = time;
    this.skyUniforms.uPixelRatio.value = pixelRatio;
    this.snowUniforms.uTime.value = time;
    this.snowUniforms.uPixelRatio.value = pixelRatio;

    const lerpRate = Math.min(1, dt * 4.5);
    this.snowUniforms.uColor.value.lerp(this._targetSnowColor, lerpRate);
    for (const sp of this.crystalFlakes) {
      sp.material.color.lerp(this._targetSnowColor, lerpRate);
      const d = sp.userData;
      const range = 12.5;
      const y = (((d.baseY - time * d.speed + 3.6) % range) + range) % range - 3.6;
      sp.position.y = y;
      sp.position.x = d.baseX + Math.sin(time * 0.42 + d.phase) * 0.48;
      sp.material.rotation = time * d.spinSpeed;
    }

    // Periodic shooting star every 6.8 seconds
    const cycle = time % 6.8;
    if (cycle < 1.1) {
      const p = cycle / 1.1;
      this.meteorMesh.position.set(
        THREE.MathUtils.lerp(-9.5, 5.2, p),
        THREE.MathUtils.lerp(7.2, 3.2, p),
        -13
      );
      this.meteorMat.opacity = Math.sin(p * Math.PI) * 0.92;
    } else {
      this.meteorMat.opacity = 0;
    }
  }

  dispose() {
    this.backdropTex?.dispose();
    this._crystalTex?.dispose();
    this.skyStars?.geometry.dispose();
    this.skyStars?.material.dispose();
    this.snowPoints?.geometry.dispose();
    this.snowPoints?.material.dispose();
    this.meteorMesh?.geometry.dispose();
    this.meteorMat?.map?.dispose();
    this.meteorMat?.dispose();
    this.crystalFlakes.forEach((sp) => sp.material.dispose());
  }
}
