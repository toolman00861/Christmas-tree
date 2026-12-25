import * as THREE from 'three';
import {
  createPolaroidOrnament,
  updatePolaroidTexture,
  disposePolaroidOrnament
} from '../PolaroidFactory.js';
import {
  TREE_BASE_Y,
  TREE_HEIGHT,
  TREE_TURNS,
  getGalaxyCanopyRadius,
  getHelixPoint
} from '../tree/SpiralRibbon.js';

const TREE_CARD_SCALE = 0.62;
const NEBULA_CARD_SCALE = 1.02;
const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}

function smootherstep(t) {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function easeOutBackSoft(t) {
  const x = clamp01(t);
  const c1 = 1.08;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function shortestAngleDelta(from, to) {
  let d = ((to - from + Math.PI) % TAU + TAU) % TAU - Math.PI;
  if (d < -Math.PI) d += TAU;
  return d;
}

/**
 * Independent 3D Polaroid Photo Layer:
 * - Bypasses HDR Bloom for crisp photography & foil/ink handwriting
 * - Sculpted depth-only tree occluder prevents back-facing cards bleeding through
 * - Cylindrical dynamic reflow on add/remove + unhooked flutter-out exit animation
 * - 3D Fly-to-Camera inspection focus & hover micro-lift
 * - Top-hinged rotational inertia pendulum swing & centrifugal flare when spinning the intact tree
 */
export class PhotoOrnamentLayer {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.ornaments = [];
    this.exitingOrnaments = [];
    this.focusedPhotoId = null;
    this.hoveredPhotoId = null;

    this.raycaster = new THREE.Raycaster();
    this._dummy = new THREE.Object3D();
    this._tmpTreePos = new THREE.Vector3();
    this._tmpTreeQuat = new THREE.Quaternion();
    this._tmpNebPos = new THREE.Vector3();
    this._tmpNebQuat = new THREE.Quaternion();
    this._tmpBasePos = new THREE.Vector3();
    this._tmpBaseQuat = new THREE.Quaternion();
    this._camForward = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._focusPos = new THREE.Vector3();
    this._focusQuat = new THREE.Quaternion();
    this._midPos = new THREE.Vector3();
    this._outDir = new THREE.Vector3();
    this._breathEuler = new THREE.Euler();
    this._breathQuat = new THREE.Quaternion();

    this._setupLights();
    this._setupTreeOccluder();
  }

  _setupLights() {
    this.ambient = new THREE.AmbientLight(0xfff8ef, 1.38);
    this.scene.add(this.ambient);

    this.keyLight = new THREE.DirectionalLight(0xfff2dc, 1.42);
    this.keyLight.position.set(4.5, 6.5, 8.5);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xdcebff, 0.78);
    this.fillLight.position.set(-5.5, 2.5, -5.0);
    this.scene.add(this.fillLight);
  }

  _setupTreeOccluder() {
    const pts = [];
    const steps = 28;
    pts.push(new THREE.Vector2(0.001, TREE_BASE_Y + 0.18));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      // Slightly inset (85%) so angled & swinging Polaroid corners never clip into the invisible cone
      const r = Math.max(0.02, getGalaxyCanopyRadius(t) * 0.85);
      const y = TREE_BASE_Y + 0.28 + t * (TREE_HEIGHT - 0.48);
      pts.push(new THREE.Vector2(r, y));
    }
    pts.push(new THREE.Vector2(0.001, TREE_BASE_Y + TREE_HEIGHT - 0.16));

    const geo = new THREE.LatheGeometry(pts, 36);
    const mat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true
    });

    this.occluderMesh = new THREE.Mesh(geo, mat);
    this.occluderMesh.renderOrder = -10;
    this.scene.add(this.occluderMesh);
  }

  setTheme(theme) {
    if (!theme) return;
    const accent = new THREE.Color(theme.uiAccent || '#f3d28b');
    const warmWhite = new THREE.Color(0xffffff);
    this.keyLight.color.copy(warmWhite).lerp(accent, 0.22);
    this.fillLight.color.copy(warmWhite).lerp(new THREE.Color(theme.treePrimary || '#66ccaa'), 0.18);
  }

  setFocusedPhoto(photoId) {
    this.focusedPhotoId = photoId || null;
    if (this.focusedPhotoId) {
      this.hoveredPhotoId = null;
    }
  }

  setHoveredPhoto(photoId) {
    this.hoveredPhotoId = this.focusedPhotoId ? null : (photoId || null);
  }

  getPhotoTreeAngle(photoId) {
    const entry = this.ornaments.find((o) => o.photo.id === photoId);
    return entry ? entry.targetTree.angle : null;
  }

  _buildTreeTransform(cyl, outPos, outQuat, extraHoverTilt = 0) {
    const { angle, radius, y, tiltZ } = cyl;
    outPos.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    this._dummy.position.copy(outPos);
    this._dummy.lookAt(Math.cos(angle) * (radius + 5.0), y, Math.sin(angle) * (radius + 5.0));
    this._dummy.rotateX(-0.2 + extraHoverTilt);
    this._dummy.rotateZ(tiltZ);
    outQuat.copy(this._dummy.quaternion);
  }

  _buildNebulaTransform(cyl, outPos, outQuat) {
    const { angle, radius, y } = cyl;
    outPos.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
    this._dummy.position.copy(outPos);
    this._dummy.lookAt(Math.cos(angle) * (radius + 5.0), y, Math.sin(angle) * (radius + 5.0));
    outQuat.copy(this._dummy.quaternion);
  }

  /**
   * Computes non-overlapping 3D tree anchor points for all photos using
   * surface-area-weighted golden-angle spiral seeding + 3D Euclidean collision relaxation.
   */
  _computeAllTreeAnchors(total) {
    const n = Math.max(0, total);
    if (n === 0) return [];

    const minT = 0.12;
    const maxT = n <= 6 ? 0.66 : 0.76;
    const nodes = [];

    for (let i = 0; i < n; i += 1) {
      const frac = n === 1 ? 0.36 : i / (n - 1);
      // Surface-area-weighted height: wider lower tiers hold more cards, narrow apex stays airy
      const weighted = 1.0 - Math.pow(1.0 - frac, 0.64);
      const t = minT + weighted * (maxT - minT);
      // Golden angle gives optimal 360-degree phyllotaxis dispersion with zero clustering
      const angle = i * GOLDEN_ANGLE + Math.PI * 0.42;
      const tiltZ = (i % 2 === 0 ? 1 : -1) * (0.032 + (i % 3) * 0.014);
      nodes.push({ t, angle, tiltZ });
    }

    // Iterative 3D minimum-distance repulsion on the conical surface
    // Card at scale 0.62 has width 0.57, height 0.69, diagonal ~0.89 -> enforce >= 0.98 spacing
    const minDist = n > 14 ? 0.94 : 1.04;
    const minDistSq = minDist * minDist;

    const toPos = (node) => {
      const r = getGalaxyCanopyRadius(node.t) + 0.22;
      const y = TREE_BASE_Y + 0.34 + node.t * (TREE_HEIGHT - 0.56);
      return { x: Math.cos(node.angle) * r, y, z: Math.sin(node.angle) * r, r };
    };

    for (let iter = 0; iter < 28; iter += 1) {
      let moved = false;
      for (let i = 0; i < n; i += 1) {
        const pi = toPos(nodes[i]);
        for (let j = i + 1; j < n; j += 1) {
          const pj = toPos(nodes[j]);
          const dx = pj.x - pi.x;
          const dy = pj.y - pi.y;
          const dz = pj.z - pi.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < minDistSq) {
            moved = true;
            const d = Math.max(0.001, Math.sqrt(dSq));
            const overlap = (minDist - d) * 0.52;

            // Push apart tangentially in azimuth and vertically along canopy height
            const avgR = Math.max(0.55, (pi.r + pj.r) * 0.5);
            const dAngle = shortestAngleDelta(nodes[i].angle, nodes[j].angle);
            const signA = dAngle === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dAngle);
            const angPush = (overlap * 0.82) / avgR;

            nodes[i].angle -= signA * angPush;
            nodes[j].angle += signA * angPush;

            const dT = nodes[j].t - nodes[i].t;
            const signT = dT === 0 ? 1 : Math.sign(dT);
            const tPush = (overlap * 0.32) / (TREE_HEIGHT - 0.56);
            nodes[i].t = Math.max(minT, Math.min(maxT, nodes[i].t - signT * tPush));
            nodes[j].t = Math.max(minT, Math.min(maxT, nodes[j].t + signT * tPush));
          }
        }
      }
      if (!moved) break;
    }

    return nodes.map((node) => {
      const radius = getGalaxyCanopyRadius(node.t) + 0.22;
      const y = TREE_BASE_Y + 0.34 + node.t * (TREE_HEIGHT - 0.56);
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      this._buildTreeTransform({ angle: node.angle, radius, y, tiltZ: node.tiltZ }, pos, quat);
      return { pos, quat, angle: node.angle, radius, y, tiltZ: node.tiltZ };
    });
  }

  _computeNebulaAnchor(index, total) {
    const n = Math.max(1, total);
    if (n <= 10) {
      const angle = (index / n) * TAU + Math.PI * 0.5;
      // Ensure circumferential spacing is always wider than card width (0.94) + margin
      const radius = Math.max(4.4, (n * 1.45) / TAU);
      const y = Math.sin(index * 1.55) * 1.15 + 0.15;
      const pos = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      this._buildNebulaTransform({ angle, radius, y }, pos, quat);
      return { pos, quat, angle, radius, y };
    }

    // Two staggered vertical tiers for 11..18 photos so nebula gallery never overlaps
    const tier = index % 2;
    const tierCount = Math.ceil((n - tier) / 2);
    const tierIdx = Math.floor(index / 2);
    const angle = (tierIdx / tierCount) * TAU + (tier === 1 ? Math.PI / tierCount : 0) + Math.PI * 0.5;
    const radius = Math.max(4.8, (tierCount * 1.55) / TAU) + tier * 0.35;
    const y = tier === 0 ? -0.95 : 1.15;

    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    this._buildNebulaTransform({ angle, radius, y }, pos, quat);
    return { pos, quat, angle, radius, y };
  }

  _startExitAnimation(oldEntry) {
    const g = oldEntry.group;
    const d = g.userData;
    [d.frontMat, d.backMat, d.sideMat, d.clipMat].forEach((m) => {
      if (m) {
        m.transparent = true;
        m.depthTest = true;
        m.needsUpdate = true;
      }
    });

    const outward = g.position.clone().setY(0);
    if (outward.lengthSq() < 0.001) outward.set(0, 0, 1);
    outward.normalize();

    this.exitingOrnaments.push({
      group: g,
      age: 0,
      duration: 0.54,
      startScale: g.scale.x || TREE_CARD_SCALE,
      vel: new THREE.Vector3(outward.x * 0.85, 0.35, outward.z * 0.85),
      rotVel: new THREE.Vector3(
        (Math.random() - 0.5) * 2.2,
        (Math.random() - 0.5) * 2.8,
        (Math.random() > 0.5 ? 1 : -1) * 2.4
      )
    });
  }

  syncPhotos(photos, elapsed = 0, animateNew = false) {
    const existingById = new Map(this.ornaments.map((o) => [o.photo.id, o]));
    const nextIds = new Set(photos.map((p) => p.id));
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    for (const old of this.ornaments) {
      if (!nextIds.has(old.photo.id)) {
        if (this.focusedPhotoId === old.photo.id) {
          this.focusedPhotoId = null;
        }
        if (this.hoveredPhotoId === old.photo.id) {
          this.hoveredPhotoId = null;
        }
        this._startExitAnimation(old);
      }
    }

    const nextOrnaments = [];
    const total = photos.length;
    const treeAnchors = this._computeAllTreeAnchors(total);
    let newIndex = 0;

    photos.forEach((photo, idx) => {
      const treeA = treeAnchors[idx];
      const nebulaA = this._computeNebulaAnchor(idx, total);
      let entry = existingById.get(photo.id);

      if (!entry) {
        const group = createPolaroidOrnament(photo, maxAniso);
        const startTree = animateNew
          ? {
              angle: treeA.angle - 0.48,
              radius: treeA.radius + 1.55,
              y: treeA.y - 1.25,
              tiltZ: treeA.tiltZ
            }
          : { angle: treeA.angle, radius: treeA.radius, y: treeA.y, tiltZ: treeA.tiltZ };

        this._buildTreeTransform(startTree, group.position, group.quaternion);
        group.scale.setScalar(animateNew ? 0.14 : TREE_CARD_SCALE);
        this.group.add(group);

        entry = {
          photo,
          group,
          anchorPos: treeA.pos,
          anchorQuat: treeA.quat,
          nebulaPos: nebulaA.pos,
          nebulaQuat: nebulaA.quat,
          curTree: startTree,
          targetTree: { angle: treeA.angle, radius: treeA.radius, y: treeA.y, tiltZ: treeA.tiltZ },
          curNebula: { angle: nebulaA.angle, radius: nebulaA.radius, y: nebulaA.y },
          targetNebula: { angle: nebulaA.angle, radius: nebulaA.radius, y: nebulaA.y },
          treeScale: TREE_CARD_SCALE,
          swayPhase: idx * 1.37,
          appearStart: animateNew ? elapsed + newIndex * 0.085 : -10,
          appearImpulsed: !animateNew,
          focusT: 0,
          hoverT: 0,
          pendulum: {
            roll: 0,
            rollVel: 0,
            pitch: 0,
            pitchVel: 0,
            omega0: 6.3 + (idx % 5) * 0.36,
            zeta: 0.21 + (idx % 3) * 0.025
          },
          stackTiltZ: (idx % 2 === 0 ? 1 : -1) * (0.045 + (idx % 5) * 0.024),
          stackOffsetX: ((idx % 3) - 1) * 0.065,
          stackOffsetY: ((idx % 4) - 1.5) * 0.045
        };
        newIndex += 1;
      } else {
        entry.photo = photo;
        entry.anchorPos = treeA.pos;
        entry.anchorQuat = treeA.quat;
        entry.nebulaPos = nebulaA.pos;
        entry.nebulaQuat = nebulaA.quat;
        entry.targetTree.angle = entry.curTree.angle + shortestAngleDelta(entry.curTree.angle, treeA.angle);
        entry.targetTree.radius = treeA.radius;
        entry.targetTree.y = treeA.y;
        entry.targetTree.tiltZ = treeA.tiltZ;

        entry.targetNebula.angle = entry.curNebula.angle + shortestAngleDelta(entry.curNebula.angle, nebulaA.angle);
        entry.targetNebula.radius = nebulaA.radius;
        entry.targetNebula.y = nebulaA.y;

        entry.treeScale = TREE_CARD_SCALE;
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

  setOccluderEnabled(enabled) {
    if (this.occluderMesh) {
      this.occluderMesh.visible = Boolean(enabled);
    }
  }

  _setOrnamentRenderOrder(group, order) {
    const d = group.userData;
    if (d._renderOrderState === order) return;
    d._renderOrderState = order;
    [d.bodyMesh, d.clip, d.ring, d.string].forEach((mesh) => {
      if (mesh) mesh.renderOrder = order;
    });
  }

  _updateExiting(dt) {
    if (this.exitingOrnaments.length === 0) return;
    for (let i = this.exitingOrnaments.length - 1; i >= 0; i -= 1) {
      const ex = this.exitingOrnaments[i];
      ex.age += dt;
      const p = clamp01(ex.age / ex.duration);

      ex.vel.y -= 6.5 * dt;
      ex.group.position.addScaledVector(ex.vel, dt);
      ex.group.rotation.x += ex.rotVel.x * dt;
      ex.group.rotation.y += ex.rotVel.y * dt;
      ex.group.rotation.z += ex.rotVel.z * dt;
      ex.group.scale.setScalar(ex.startScale * (1 - p * 0.42));

      const alpha = Math.pow(1 - p, 1.4);
      const d = ex.group.userData;
      [d.frontMat, d.backMat, d.sideMat, d.clipMat].forEach((m) => {
        if (m) m.opacity = alpha;
      });

      if (ex.age >= ex.duration) {
        this.group.remove(ex.group);
        disposePolaroidOrnament(ex.group);
        this.exitingOrnaments.splice(i, 1);
      }
    }
  }

  updateInteractive(time, dt, scatter = 0, camera = null, motion = null) {
    this._updateExiting(dt);

    if (this.occluderMesh) {
      this.occluderMesh.visible = scatter < 0.18;
    }

    const reflowLerp = 1 - Math.exp(-dt * 6.8);
    const hoverLerp = 1 - Math.exp(-dt * 14.0);
    const baseRestingScale = THREE.MathUtils.lerp(TREE_CARD_SCALE, NEBULA_CARD_SCALE, scatter);

    // Precompute 3D camera inspection target if needed
    let focusScale = 1.12;
    if (camera) {
      this._camForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      this._camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      const focusDist = 3.35;
      const visH = 2 * focusDist * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const aspect = camera.aspect || 1;
      const visW = visH * aspect;
      const isPortrait = aspect < 0.85;

      focusScale = isPortrait
        ? Math.min(1.06, (visH * 0.44) / 1.12, (visW * 0.72) / 0.92)
        : Math.min(1.18, (visH * 0.52) / 1.12, (visW * 0.78) / 0.92);

      const yOffset = isPortrait ? visH * 0.085 : visH * 0.068;

      this._focusPos
        .copy(camera.position)
        .addScaledVector(this._camForward, focusDist)
        .addScaledVector(this._camUp, yOffset);

      this._breathEuler.set(
        Math.cos(time * 1.15) * 0.018,
        Math.sin(time * 1.4) * 0.032,
        Math.sin(time * 0.9) * 0.008
      );
      this._breathQuat.setFromEuler(this._breathEuler);
      this._focusQuat.copy(camera.quaternion).multiply(this._breathQuat);
    }

    const spinVel = motion?.spinVel || 0;
    const spinAccel = motion?.spinAccel || 0;
    const tiltAccel = motion?.tiltAccel || 0;

    for (let idx = 0; idx < this.ornaments.length; idx += 1) {
      const o = this.ornaments[idx];

      // 1. Cylindrical dynamic reflow along spiral canopy & nebula gallery
      o.curTree.angle += (o.targetTree.angle - o.curTree.angle) * reflowLerp;
      o.curTree.radius += (o.targetTree.radius - o.curTree.radius) * reflowLerp;
      o.curTree.y += (o.targetTree.y - o.curTree.y) * reflowLerp;
      o.curTree.tiltZ += (o.targetTree.tiltZ - o.curTree.tiltZ) * reflowLerp;

      o.curNebula.angle += (o.targetNebula.angle - o.curNebula.angle) * reflowLerp;
      o.curNebula.radius += (o.targetNebula.radius - o.curNebula.radius) * reflowLerp;
      o.curNebula.y += (o.targetNebula.y - o.curNebula.y) * reflowLerp;

      // 2. Hover micro-feedback
      const wantHover = this.hoveredPhotoId === o.photo.id && !this.focusedPhotoId ? 1 : 0;
      o.hoverT += (wantHover - o.hoverT) * hoverLerp;

      this._buildTreeTransform(o.curTree, this._tmpTreePos, this._tmpTreeQuat, o.hoverT * 0.11);
      this._buildNebulaTransform(o.curNebula, this._tmpNebPos, this._tmpNebQuat);

      this._tmpBasePos.lerpVectors(this._tmpTreePos, this._tmpNebPos, scatter);
      this._tmpBaseQuat.slerpQuaternions(this._tmpTreeQuat, this._tmpNebQuat, scatter);

      // Pull hovered card slightly outward from branches
      if (o.hoverT > 0.002) {
        this._outDir.copy(this._tmpBasePos).setY(0);
        if (this._outDir.lengthSq() > 0.001) {
          this._outDir.normalize();
          this._tmpBasePos.addScaledVector(this._outDir, o.hoverT * 0.12);
        }
      }

      // 3. Staggered entrance animation for newly uploaded cards
      const age = time - o.appearStart;
      if (age < 0) {
        o.group.visible = false;
        continue;
      }
      o.group.visible = true;

      let appearSettled = 1.0;
      let cardScale = baseRestingScale * (1 + o.hoverT * 0.085);
      if (age < 0.78) {
        const p = clamp01(age / 0.78);
        const e = easeOutBackSoft(p);
        appearSettled = p;
        cardScale = THREE.MathUtils.lerp(0.16, cardScale, e);
      } else if (!o.appearImpulsed) {
        o.appearImpulsed = true;
        o.pendulum.rollVel += (idx % 2 === 0 ? 1 : -1) * 1.1;
      }

      // 4. 3D Fly-to-Camera focus progress
      const isFocused = this.focusedPhotoId === o.photo.id;
      const prevFocusT = o.focusT;
      if (isFocused) {
        o.focusT = Math.min(1, o.focusT + dt / 0.44);
      } else if (o.focusT > 0) {
        o.focusT = Math.max(0, o.focusT - dt / 0.38);
        if (prevFocusT > 0.05 && o.focusT === 0) {
          // Gentle settle swing when hooking back onto the tree branch
          o.pendulum.rollVel += (idx % 2 === 0 ? 1 : -1) * 0.95;
        }
      }
      const smoothFocus = smootherstep(o.focusT);

      // 5. Top-hinged Rotational Inertia Pendulum Swing (active ONLY when tree is intact & card is on tree)
      const treeIntactWeight = clamp01(1.0 - scatter * 3.5) * (1.0 - smoothFocus) * appearSettled;
      const pend = o.pendulum;
      const radialRatio = THREE.MathUtils.clamp(o.curTree.radius / 2.4, 0.38, 1.18);
      const stiff = pend.omega0 * pend.omega0;
      const damp = 2 * pend.zeta * pend.omega0;

      // Tangential trailing inertia + angular acceleration lag/overshoot
      const torqueZ = (-spinAccel * 0.48 - spinVel * 3.4) * radialRatio * treeIntactWeight;
      const rollAcc = -stiff * pend.roll - damp * pend.rollVel + torqueZ;
      pend.rollVel += rollAcc * dt;
      pend.roll += pend.rollVel * dt;
      if (Math.abs(pend.roll) > 0.56) {
        pend.roll = Math.sign(pend.roll) * 0.56;
        pend.rollVel *= 0.4;
      }

      // Centrifugal outward flare when spinning fast + vertical tilt impulse
      const centrifugalPitch = -Math.min(0.30, spinVel * spinVel * 0.013 * radialRatio) * treeIntactWeight;
      const torqueX = (centrifugalPitch * stiff) + (tiltAccel * 0.25 * treeIntactWeight);
      const pitchAcc = -stiff * pend.pitch - damp * 1.15 * pend.pitchVel + torqueX;
      pend.pitchVel += pitchAcc * dt;
      pend.pitch += pend.pitchVel * dt;
      pend.pitch = THREE.MathUtils.clamp(pend.pitch, -0.36, 0.18);

      const pendulumPivot = o.group.userData.pendulumPivot;
      if (pendulumPivot) {
        const idleGentleSway = Math.sin(time * 1.25 + o.swayPhase) * 0.018 * (1 - smoothFocus);
        pendulumPivot.rotation.z = pend.roll * (1 - smoothFocus) + idleGentleSway;
        pendulumPivot.rotation.x = pend.pitch * (1 - smoothFocus);
      }

      // Subtle floating drift in nebula mode
      if (scatter > 0.05 && smoothFocus < 0.99) {
        this._tmpBasePos.y += Math.sin(time * 1.15 + o.swayPhase) * 0.08 * scatter * (1 - smoothFocus);
      }

      // 6. Blend between branch/nebula pose and 3D camera inspection pose along an outward arc
      if (smoothFocus > 0.0005 && camera) {
        const arc = Math.sin(smoothFocus * Math.PI);
        this._outDir.copy(this._tmpBasePos).setY(0);
        if (this._outDir.lengthSq() < 0.001) this._outDir.set(0, 0, 1);
        this._outDir.normalize();

        this._midPos
          .lerpVectors(this._tmpBasePos, this._focusPos, 0.5)
          .addScaledVector(this._outDir, 1.05 * arc)
          .addScaledVector(this._camUp, 0.16 * arc);

        const omt = 1 - smoothFocus;
        o.group.position.set(
          omt * omt * this._tmpBasePos.x + 2 * omt * smoothFocus * this._midPos.x + smoothFocus * smoothFocus * this._focusPos.x,
          omt * omt * this._tmpBasePos.y + 2 * omt * smoothFocus * this._midPos.y + smoothFocus * smoothFocus * this._focusPos.y,
          omt * omt * this._tmpBasePos.z + 2 * omt * smoothFocus * this._midPos.z + smoothFocus * smoothFocus * this._focusPos.z
        );
        o.group.quaternion.slerpQuaternions(this._tmpBaseQuat, this._focusQuat, smoothFocus);
        o.group.scale.setScalar(THREE.MathUtils.lerp(cardScale, focusScale, smoothFocus));

        this._setOrnamentRenderOrder(o.group, o.focusT > 0.05 ? 20 : 0);
      } else {
        o.group.position.copy(this._tmpBasePos);
        o.group.quaternion.copy(this._tmpBaseQuat);
        o.group.scale.setScalar(cardScale);
        this._setOrnamentRenderOrder(o.group, 0);
      }

      // Subtle warm paper illumination on hover / focus
      const frontMat = o.group.userData.frontMat;
      if (frontMat) {
        frontMat.emissiveIntensity = 0.22 + 0.14 * Math.max(o.hoverT, smoothFocus * 0.6);
      }
    }
  }

  prepareForChoreography() {
    this.focusedPhotoId = null;
    this.hoveredPhotoId = null;
    for (const o of this.ornaments) {
      o.focusT = 0;
      o.hoverT = 0;
      o.pendulum.roll = 0;
      o.pendulum.rollVel = 0;
      o.pendulum.pitch = 0;
      o.pendulum.pitchVel = 0;
      this._setOrnamentRenderOrder(o.group, 0);
      if (o.group.userData.pendulumPivot) {
        o.group.userData.pendulumPivot.rotation.set(0, 0, 0);
      }
    }
  }

  resetToAnchors() {
    this.setOccluderEnabled(true);
    this.prepareForChoreography();
    for (const o of this.ornaments) {
      o.curTree.angle = o.targetTree.angle;
      o.curTree.radius = o.targetTree.radius;
      o.curTree.y = o.targetTree.y;
      o.curTree.tiltZ = o.targetTree.tiltZ;
      o.group.position.copy(o.anchorPos);
      o.group.quaternion.copy(o.anchorQuat);
      o.group.scale.setScalar(TREE_CARD_SCALE);
      o.group.visible = true;
    }
  }

  pickPhoto(ndc, camera) {
    this.raycaster.setFromCamera(ndc, camera);

    // If a card is currently focused in front of camera, test it directly first
    if (this.focusedPhotoId) {
      const focusedEntry = this.ornaments.find((o) => o.photo.id === this.focusedPhotoId);
      if (focusedEntry) {
        const focusedHit = this.raycaster.intersectObject(focusedEntry.group.userData.bodyMesh, false);
        if (focusedHit.length > 0) return this.focusedPhotoId;
      }
    }

    const targets = [];
    if (this.occluderMesh?.visible) targets.push(this.occluderMesh);
    for (const o of this.ornaments) {
      if (o.group.visible) targets.push(o.group.userData.bodyMesh);
    }
    const hits = this.raycaster.intersectObjects(targets, false);
    if (hits.length > 0) {
      if (hits[0].object === this.occluderMesh) return null;
      return hits[0].object.userData.photoId || null;
    }
    return null;
  }

  dispose() {
    for (const o of this.ornaments) {
      this.group.remove(o.group);
      disposePolaroidOrnament(o.group);
    }
    this.ornaments = [];
    for (const ex of this.exitingOrnaments) {
      this.group.remove(ex.group);
      disposePolaroidOrnament(ex.group);
    }
    this.exitingOrnaments = [];
    this.occluderMesh?.geometry.dispose();
    this.occluderMesh?.material.dispose();
  }
}
