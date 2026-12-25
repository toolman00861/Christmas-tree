import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GALAXY_THEMES, QUALITY_PRESETS } from '../data/themes.js';
import { GalaxyTreeMesh } from './tree/GalaxyTreeMesh.js';
import { SpiralRibbon } from './tree/SpiralRibbon.js';
import { WinterAtmosphere } from './effects/WinterAtmosphere.js';
import { PhotoOrnamentLayer } from './photos/PhotoOrnamentLayer.js';
import { ChoreographyDirector } from './ChoreographyDirector.js';

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const TAU = Math.PI * 2;

function shortestAngleDelta(from, to) {
  let d = ((to - from + Math.PI) % TAU + TAU) % TAU - Math.PI;
  if (d < -Math.PI) d += TAU;
  return d;
}

/**
 * Dual-pass 3D Stage Engine:
 * - Pass 1-4: Main Galaxy Scene (Particles + Spiral Ribbon + Atmosphere) -> Lightweight 3-Pass 1/4-res HDR Bloom -> Composite with ACES Filmic tone mapping
 * - Pass 5: Independent Polaroid Photo Layer rendered directly on top (bypassing Bloom so photos & notes remain crisp)
 */
export class StageEngine {
  constructor(
    canvas,
    { themeId = 'classicEmerald', qualityId = 'standard', onPhotoClick, onBackgroundClick } = {}
  ) {
    this.canvas = canvas;
    this.onPhotoClick = onPhotoClick;
    this.onBackgroundClick = onBackgroundClick;
    this.themeId = themeId;
    this.theme = GALAXY_THEMES[themeId] || GALAXY_THEMES.classicEmerald;
    this.qualityId = qualityId;
    this.quality = QUALITY_PRESETS[qualityId] || QUALITY_PRESETS.standard;

    this.scene = new THREE.Scene();
    this.clock = new THREE.Clock();
    this.elapsed = 0;

    // Animated tree states
    this._introAge = 0;
    this._growth = 0.0;
    this._scatter = 0.0;
    this._targetScatter = 0.0;
    this.focusedPhotoId = null;
    this._alignTargetAz = null;
    this._autoRotatePref = true;

    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 120);
    this.defaultCamPos = new THREE.Vector3(0, 0.85, 13.4);
    this.defaultTarget = new THREE.Vector3(0, 0.05, 0);
    this.camera.position.copy(this.defaultCamPos);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance'
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const pr = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatioCap);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.defaultTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 5.2;
    this.controls.maxDistance = 22.0;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = Math.PI * 0.58;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.48;

    this.isChoreographyActive = false;
    this.savedViewport = { w, h, pr };
    this.savedCamPos = this.defaultCamPos.clone();
    this.savedTarget = this.defaultTarget.clone();
    this.pointerDownPos = { x: 0, y: 0 };
    this._isPointerDown = false;

    // Rotational velocity & acceleration state for hanging card inertia
    this._prevAzimuth = null;
    this._prevPolar = null;
    this._spinVel = 0;
    this._spinAccel = 0;
    this._tiltVel = 0;
    this._tiltAccel = 0;

    // Pluggable scene components
    this.atmosphere = new WinterAtmosphere(this.scene, this.theme, this.quality);
    this.galaxyTree = new GalaxyTreeMesh(this.theme, this.quality);
    this.spiralRibbon = new SpiralRibbon(this.theme);
    this.scene.add(this.galaxyTree.group);
    this.scene.add(this.spiralRibbon.group);

    this.photoLayer = new PhotoOrnamentLayer(this.renderer);
    this.photoLayer.setTheme(this.theme);
    this.director = new ChoreographyDirector();

    this._initBloomPipeline(w, h, pr);
    this._bindEvents();
    this._rafId = null;
    this._startLoop();
  }

  _makeRenderTarget(w, h, useHalfFloat) {
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      type: useHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false
    });
  }

  _initBloomPipeline(w, h, pr) {
    this._supportsHalfFloat =
      this.renderer.capabilities.isWebGL2 || Boolean(this.renderer.extensions.get('OES_texture_half_float'));

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    this.extractMat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: null },
        uThreshold: { value: 0.78 }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        uniform float uThreshold;
        varying vec2 vUv;
        void main() {
          vec3 c = texture2D(uTex, vUv).rgb;
          float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
          float soft = smoothstep(uThreshold, uThreshold + 0.52, lum);
          gl_FragColor = vec4(c * soft, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: null },
        uStep: { value: new THREE.Vector2(1 / 256, 0) }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        uniform vec2 uStep;
        varying vec2 vUv;
        void main() {
          vec3 sum = texture2D(uTex, vUv).rgb * 0.227027;
          sum += texture2D(uTex, vUv + uStep * 1.384615).rgb * 0.316216;
          sum += texture2D(uTex, vUv - uStep * 1.384615).rgb * 0.316216;
          sum += texture2D(uTex, vUv + uStep * 3.230769).rgb * 0.070270;
          sum += texture2D(uTex, vUv - uStep * 3.230769).rgb * 0.070270;
          gl_FragColor = vec4(sum, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        uScene: { value: null },
        uBloom: { value: null },
        uBloomStrength: { value: this.quality.bloomStrength ?? 0.34 },
        uExposure: { value: 0.94 }
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: /* glsl */ `
        uniform sampler2D uScene;
        uniform sampler2D uBloom;
        uniform float uBloomStrength;
        uniform float uExposure;
        varying vec2 vUv;

        vec3 acesFilm(vec3 x) {
          const float a = 2.51;
          const float b = 0.03;
          const float c = 2.43;
          const float d = 0.59;
          const float e = 0.14;
          return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
        }

        void main() {
          vec3 hdr = texture2D(uScene, vUv).rgb + texture2D(uBloom, vUv).rgb * uBloomStrength;
          vec3 mapped = acesFilm(hdr * uExposure);
          mapped = pow(mapped, vec3(1.0 / 2.2));
          gl_FragColor = vec4(mapped, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false
    });

    this.postQuad = new THREE.Mesh(quadGeo, this.compositeMat);
    this.postScene.add(this.postQuad);

    this.mainTarget = null;
    this.bloomA = null;
    this.bloomB = null;
    this._resizeRenderTargets(w, h, pr);
  }

  _resizeRenderTargets(w, h, pr) {
    const rw = Math.max(1, Math.floor(w * pr));
    const rh = Math.max(1, Math.floor(h * pr));
    const div = this.quality.bloomDivisor || 4;
    const bw = Math.max(1, Math.floor(rw / div));
    const bh = Math.max(1, Math.floor(rh / div));

    this.mainTarget?.dispose();
    this.bloomA?.dispose();
    this.bloomB?.dispose();

    this.mainTarget = this._makeRenderTarget(rw, rh, this._supportsHalfFloat);
    this.bloomA = this._makeRenderTarget(bw, bh, this._supportsHalfFloat);
    this.bloomB = this._makeRenderTarget(bw, bh, this._supportsHalfFloat);
  }

  _renderDualPass() {
    this.renderer.setRenderTarget(this.mainTarget);
    this.renderer.clear(true, true, false);
    this.renderer.render(this.scene, this.camera);

    this.postQuad.material = this.extractMat;
    this.extractMat.uniforms.uTex.value = this.mainTarget.texture;
    this.renderer.setRenderTarget(this.bloomA);
    this.renderer.clear(true, false, false);
    this.renderer.render(this.postScene, this.postCamera);

    this.postQuad.material = this.blurMat;
    this.blurMat.uniforms.uTex.value = this.bloomA.texture;
    this.blurMat.uniforms.uStep.value.set(1.25 / this.bloomA.width, 0);
    this.renderer.setRenderTarget(this.bloomB);
    this.renderer.render(this.postScene, this.postCamera);

    this.blurMat.uniforms.uTex.value = this.bloomB.texture;
    this.blurMat.uniforms.uStep.value.set(0, 1.25 / this.bloomB.height);
    this.renderer.setRenderTarget(this.bloomA);
    this.renderer.render(this.postScene, this.postCamera);

    this.postQuad.material = this.compositeMat;
    this.compositeMat.uniforms.uScene.value = this.mainTarget.texture;
    this.compositeMat.uniforms.uBloom.value = this.bloomA.texture;
    this.renderer.setRenderTarget(null);
    this.renderer.clear(true, true, false);
    this.renderer.render(this.postScene, this.postCamera);

    this.renderer.clearDepth();
    this.renderer.render(this.photoLayer.scene, this.camera);
  }

  syncPhotos(photos, animateNew = false) {
    this.photoLayer.syncPhotos(photos, this.elapsed, animateNew);
  }

  updatePhotoCaption(photo) {
    this.photoLayer.updatePhotoCaption(photo);
  }

  focusPhoto(photoId, { alignCamera = false } = {}) {
    this.focusedPhotoId = photoId || null;
    this.photoLayer.setFocusedPhoto(this.focusedPhotoId);
    this.canvas.style.cursor = '';

    if (this.focusedPhotoId) {
      this.controls.autoRotate = false;
      this.controls.enableRotate = false;
      this.controls.enableZoom = false;

      if (alignCamera && this._targetScatter < 0.5) {
        const treeAngle = this.photoLayer.getPhotoTreeAngle(this.focusedPhotoId);
        if (treeAngle !== null) {
          this._alignTargetAz = Math.atan2(Math.cos(treeAngle), Math.sin(treeAngle));
        }
      } else {
        this._alignTargetAz = null;
      }
    } else {
      this._alignTargetAz = null;
      this.controls.enableRotate = true;
      this.controls.enableZoom = true;
      this.controls.autoRotate = this._autoRotatePref;
    }
  }

  setTheme(themeId) {
    const next = GALAXY_THEMES[themeId];
    if (!next) return;
    this.themeId = themeId;
    this.theme = next;
    this.atmosphere.setTheme(next);
    this.galaxyTree.setTheme(next, false);
    this.spiralRibbon.setTheme(next, false);
    this.photoLayer.setTheme(next);
  }

  setQuality(qualityId) {
    const preset = QUALITY_PRESETS[qualityId];
    if (!preset) return;
    this.qualityId = qualityId;
    this.quality = preset;

    this.galaxyTree.setQuality(preset);
    this.atmosphere.setQuality(preset, this.theme);
    if (this.compositeMat) {
      this.compositeMat.uniforms.uBloomStrength.value = preset.bloomStrength ?? 0.34;
    }

    if (!this.isChoreographyActive) {
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      const pr = Math.min(window.devicePixelRatio || 1, preset.pixelRatioCap);
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(w, h, false);
      this._resizeRenderTargets(w, h, pr);
    }
  }

  setMode(mode) {
    this._targetScatter = mode === 'nebula' ? 1.0 : 0.0;
  }

  enterChoreographyMode(width, height) {
    this.isChoreographyActive = true;
    this._lastChoreoElapsed = 0;
    this.focusedPhotoId = null;
    this._alignTargetAz = null;
    this.photoLayer.prepareForChoreography();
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
    this._resizeRenderTargets(width, height, 1);
  }

  exitChoreographyMode() {
    this.isChoreographyActive = false;
    const { w, h, pr } = this.savedViewport;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._resizeRenderTargets(w, h, pr);

    this.camera.position.copy(this.savedCamPos);
    this.controls.target.copy(this.savedTarget);
    this.controls.enabled = true;
    this.controls.enableRotate = true;
    this.controls.enableZoom = true;
    this.controls.autoRotate = this._autoRotatePref;
    this.controls.update();

    this._prevAzimuth = null;
    this._prevPolar = null;
    this._spinVel = 0;
    this._spinAccel = 0;
    this.photoLayer.resetToAnchors();
  }

  renderChoreographyFrame(elapsed, duration = 15.0, aspect = '9:16') {
    const dt = Math.max(0.001, Math.min(0.05, elapsed - (this._lastChoreoElapsed || 0)));
    this._lastChoreoElapsed = elapsed;
    const time = this.elapsed + elapsed;
    const { growth, scatter } = this.director.applyFrame({
      t: elapsed,
      duration,
      aspect,
      camera: this.camera,
      ornaments: this.photoLayer.ornaments
    });

    this.photoLayer.setOccluderEnabled(elapsed >= 3.4);
    this.atmosphere.update(time, dt, 1.0);
    this.galaxyTree.update(time, dt, 1.0, growth, scatter);
    this.spiralRibbon.update(time, dt, growth, scatter);
    this._renderDualPass();
  }

  _updateCameraAndMotion(dt) {
    // Smoothly align camera azimuth when focusing a card from drawer or prev/next
    if (this._alignTargetAz !== null) {
      const target = this.controls.target;
      const dx = this.camera.position.x - target.x;
      const dz = this.camera.position.z - target.z;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist > 0.01) {
        const curAz = Math.atan2(dx, dz);
        const delta = shortestAngleDelta(curAz, this._alignTargetAz);
        if (Math.abs(delta) < 0.004) {
          this._alignTargetAz = null;
        } else {
          const nextAz = curAz + delta * (1 - Math.exp(-dt * 7.5));
          this.camera.position.x = target.x + Math.sin(nextAz) * horizDist;
          this.camera.position.z = target.z + Math.cos(nextAz) * horizDist;
          this.camera.lookAt(target);
        }
      }
    }

    this.controls.update();

    // Measure effective tree spin angular velocity & acceleration from camera spherical orbit
    const target = this.controls.target;
    const dx = this.camera.position.x - target.x;
    const dy = this.camera.position.y - target.y;
    const dz = this.camera.position.z - target.z;
    const dist = Math.max(0.01, Math.hypot(dx, dy, dz));
    const az = Math.atan2(dx, dz);
    const polar = Math.acos(THREE.MathUtils.clamp(dy / dist, -1, 1));

    if (this._prevAzimuth === null || dt <= 0.0001) {
      this._prevAzimuth = az;
      this._prevPolar = polar;
      this._spinVel = 0;
      this._spinAccel = 0;
      this._tiltVel = 0;
      this._tiltAccel = 0;
      return;
    }

    const dAz = shortestAngleDelta(this._prevAzimuth, az);
    const dPolar = polar - this._prevPolar;
    this._prevAzimuth = az;
    this._prevPolar = polar;

    // Subtract slow constant autoRotate drift so idle tree cards hang plumb
    let rawSpinVel = -dAz / dt;
    if (!this._isPointerDown && this._alignTargetAz === null && Math.abs(rawSpinVel) < 0.14) {
      rawSpinVel = 0;
    }
    rawSpinVel = THREE.MathUtils.clamp(rawSpinVel, -12.5, 12.5);
    const rawTiltVel = THREE.MathUtils.clamp(dPolar / dt, -8.0, 8.0);

    const smooth = 1 - Math.exp(-dt * 26.0);
    const nextSpinVel = this._spinVel + (rawSpinVel - this._spinVel) * smooth;
    const nextTiltVel = this._tiltVel + (rawTiltVel - this._tiltVel) * smooth;

    this._spinAccel = THREE.MathUtils.clamp((nextSpinVel - this._spinVel) / dt, -60, 60);
    this._tiltAccel = THREE.MathUtils.clamp((nextTiltVel - this._tiltVel) / dt, -40, 40);
    this._spinVel = nextSpinVel;
    this._tiltVel = nextTiltVel;
  }

  _animateInteractive(dt) {
    this._introAge = Math.min(2.6, this._introAge + dt);
    const introT = this._introAge / 2.6;
    this._growth = 1.0 - Math.pow(1.0 - introT, 3);

    this._scatter += (this._targetScatter - this._scatter) * Math.min(1, dt * 3.8);
    if (Math.abs(this._targetScatter - this._scatter) < 0.001) {
      this._scatter = this._targetScatter;
    }

    this._updateCameraAndMotion(dt);

    const pr = this.renderer.getPixelRatio();
    this.atmosphere.update(this.elapsed, dt, pr);
    this.galaxyTree.update(this.elapsed, dt, pr, this._growth, this._scatter);
    this.spiralRibbon.update(this.elapsed, dt, this._growth, this._scatter);
    this.photoLayer.updateInteractive(this.elapsed, dt, this._scatter, this.camera, {
      spinVel: this._spinVel,
      spinAccel: this._spinAccel,
      tiltAccel: this._tiltAccel
    });

    this._renderDualPass();
  }

  _startLoop() {
    const tick = () => {
      this._rafId = requestAnimationFrame(tick);
      if (this.isChoreographyActive) return;
      const dt = Math.min(0.05, this.clock.getDelta());
      this.elapsed += dt;
      this._animateInteractive(dt);
    };
    tick();
  }

  _handleResize() {
    if (this.isChoreographyActive) return;
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    if (!w || !h) return;
    const pr = Math.min(window.devicePixelRatio || 1, this.quality.pixelRatioCap);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this._resizeRenderTargets(w, h, pr);
  }

  _eventToNdc(e) {
    const rect = this.canvas.getBoundingClientRect();
    return new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
  }

  _handlePointerDown(e) {
    this._isPointerDown = true;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  }

  _handlePointerMove(e) {
    if (this.isChoreographyActive || this._isPointerDown) return;
    const ndc = this._eventToNdc(e);
    const hitId = this.photoLayer.pickPhoto(ndc, this.camera);
    this.photoLayer.setHoveredPhoto(hitId);
    this.canvas.style.cursor = hitId && !this.focusedPhotoId ? 'pointer' : '';
  }

  _handlePointerUp(e) {
    this._isPointerDown = false;
    if (this.isChoreographyActive) return;
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 7) return;

    const ndc = this._eventToNdc(e);
    const photoId = this.photoLayer.pickPhoto(ndc, this.camera);

    if (this.focusedPhotoId) {
      if (photoId && photoId !== this.focusedPhotoId) {
        this.onPhotoClick?.(photoId);
      } else if (!photoId) {
        this.onBackgroundClick?.();
      }
      return;
    }

    if (photoId && this.onPhotoClick) {
      this.onPhotoClick(photoId);
    }
  }

  _bindEvents() {
    this._onResize = () => this._handleResize();
    this._onPointerDown = (e) => this._handlePointerDown(e);
    this._onPointerMove = (e) => this._handlePointerMove(e);
    this._onPointerUp = (e) => this._handlePointerUp(e);
    this._onPointerLeave = () => {
      this._isPointerDown = false;
      this.photoLayer.setHoveredPhoto(null);
      this.canvas.style.cursor = '';
    };

    window.addEventListener('resize', this._onResize);
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    this.canvas.addEventListener('pointermove', this._onPointerMove);
    this.canvas.addEventListener('pointerup', this._onPointerUp);
    this.canvas.addEventListener('pointerleave', this._onPointerLeave);
  }

  dispose() {
    if (this._rafId) cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    this.canvas.removeEventListener('pointermove', this._onPointerMove);
    this.canvas.removeEventListener('pointerup', this._onPointerUp);
    this.canvas.removeEventListener('pointerleave', this._onPointerLeave);

    this.atmosphere.dispose();
    this.galaxyTree.dispose();
    this.spiralRibbon.dispose();
    this.photoLayer.dispose();

    this.mainTarget?.dispose();
    this.bloomA?.dispose();
    this.bloomB?.dispose();
    this.postQuad?.geometry.dispose();
    this.extractMat?.dispose();
    this.blurMat?.dispose();
    this.compositeMat?.dispose();

    this.controls.dispose();
    this.renderer.dispose();
  }
}
