import * as THREE from 'three';

const TAU = Math.PI * 2;

function clamp01(t) {
  return Math.max(0, Math.min(1, t));
}

/** C2-continuous quintic smootherstep (zero 1st & 2nd derivatives at endpoints) */
function smootherstep(t) {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeOutBackSoft(t) {
  const x = clamp01(t);
  const c1 = 1.04;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Seamless 15-second one-take cinematic director.
 * Uses globally continuous C2 camera curves (azimuth, radius, height, lookAtY)
 * and continuous tree growth so transitions between stacking, scattering,
 * 360-degree orbital showcase, and finale hold have zero jerks or velocity pauses.
 */
export class ChoreographyDirector {
  constructor() {
    this._stackCenter = new THREE.Vector3();
    this._finalStackPos = new THREE.Vector3();
    this._startPos = new THREE.Vector3();
    this._midPos = new THREE.Vector3();
    this._outDir = new THREE.Vector3();
    this._stackQuatBase = new THREE.Quaternion();
    this._startQuat = new THREE.Quaternion();
    this._euler = new THREE.Euler();
    this._startEuler = new THREE.Euler();
  }

  applyFrame({ t, duration = 15.0, aspect = '9:16', camera, ornaments }) {
    const isPortrait = aspect === '9:16';
    const act1Dist = isPortrait ? 14.4 : 10.8;
    const heroDist = isPortrait ? 16.4 : 11.8;
    const totalPhotos = ornaments.length;

    // 1. Globally continuous C2 spherical camera trajectory (zero discontinuities)
    const pushIn = smootherstep(t / 3.2);
    const pullBack = smootherstep((t - 2.9) / 4.3);
    const orbitP = smootherstep((t - 2.6) / Math.max(1.0, duration - 2.6));
    const orbitArc = Math.sin(smootherstep((t - 5.2) / 9.2) * Math.PI);
    const finaleDrift = smootherstep((t - 12.0) / Math.max(0.5, duration - 12.0));

    const azimuth = orbitP * TAU;
    const radius =
      act1Dist +
      0.55 * (1 - pushIn) +
      (heroDist - act1Dist) * pullBack -
      0.92 * orbitArc +
      0.42 * finaleDrift;

    const camY =
      0.72 +
      0.34 * pullBack +
      0.72 * orbitArc -
      0.16 * finaleDrift;

    const baseLookY = isPortrait ? 0.35 : 0.25;
    const heroLookY = isPortrait ? 0.92 : 0.36;
    const lookY = baseLookY + (heroLookY - baseLookY) * pullBack;

    camera.position.set(
      Math.sin(azimuth) * radius,
      camY,
      Math.cos(azimuth) * radius
    );
    camera.lookAt(0, lookY, 0);

    // 2. Globally continuous spiral tree growth curve
    const growth = 0.14 + 0.86 * smootherstep((t - 1.1) / 5.5);

    // 3. Polaroid stacking -> outward bezier scatter -> hanging sway
    this._stackCenter.set(0, isPortrait ? 0.35 : 0.25, act1Dist - (isPortrait ? 6.0 : 4.8));
    const stackScale = isPortrait ? 1.48 : 1.38;
    // Generous Z step (0.115) exceeds scaled brass clip thickness (~0.08) so stacked cards never clip
    const stackZStep = 0.115;

    ornaments.forEach((o, idx) => {
      const n = Math.max(1, totalPhotos);
      const frac = n === 1 ? 0 : idx / (n - 1);
      const targetTreeScale = o.treeScale || 0.62;

      this._finalStackPos.set(
        this._stackCenter.x + o.stackOffsetX * 1.25,
        this._stackCenter.y + o.stackOffsetY * 1.25,
        this._stackCenter.z + (idx - (n - 1) * 0.5) * stackZStep
      );
      this._euler.set(-0.04, 0.04 * Math.sin(idx * 1.9), o.stackTiltZ);
      this._stackQuatBase.setFromEuler(this._euler);

      const arriveStart = 0.12 + frac * 1.95;
      const arriveDur = 0.82;
      const scatterStart = 3.25 + frac * 1.45;
      const scatterDur = 1.75;

      if (t < scatterStart) {
        const lp = (t - arriveStart) / arriveDur;
        if (lp <= 0) {
          o.group.visible = false;
        } else if (lp < 1) {
          o.group.visible = true;
          const e = easeOutBackSoft(lp);
          const fromSide = idx % 2 === 0 ? -1 : 1;
          this._startPos.set(
            fromSide * 5.6,
            this._stackCenter.y + 1.5 - (idx % 3) * 0.8,
            this._stackCenter.z + 1.4
          );
          o.group.position.lerpVectors(this._startPos, this._finalStackPos, e);
          this._startEuler.set(0.24, fromSide * 0.7, fromSide * 0.52);
          this._startQuat.setFromEuler(this._startEuler);
          o.group.quaternion.slerpQuaternions(this._startQuat, this._stackQuatBase, easeOutCubic(lp));
          o.group.scale.setScalar(stackScale * THREE.MathUtils.lerp(1.16, 1.0, lp));
        } else {
          o.group.visible = true;
          // Smooth gentle float that tapers to 0 right as scatter begins
          const holdFade = smootherstep((scatterStart - t) / 0.35);
          o.group.position.copy(this._finalStackPos);
          o.group.position.y += Math.sin(t * 2.1 + idx) * 0.014 * holdFade;
          o.group.quaternion.copy(this._stackQuatBase);
          o.group.scale.setScalar(stackScale);
        }
      } else {
        o.group.visible = true;
        const lp = (t - scatterStart) / scatterDur;
        if (lp < 1) {
          const e = smootherstep(lp);
          this._midPos.lerpVectors(this._finalStackPos, o.anchorPos, 0.5);
          this._outDir.copy(o.anchorPos).setY(0);
          if (this._outDir.lengthSq() < 0.001) this._outDir.set(0, 0, 1);
          this._outDir.normalize();
          this._midPos.addScaledVector(this._outDir, 2.35);
          this._midPos.y += 1.25;

          const omt = 1 - e;
          o.group.position.set(
            omt * omt * this._finalStackPos.x + 2 * omt * e * this._midPos.x + e * e * o.anchorPos.x,
            omt * omt * this._finalStackPos.y + 2 * omt * e * this._midPos.y + e * e * o.anchorPos.y,
            omt * omt * this._finalStackPos.z + 2 * omt * e * this._midPos.z + e * e * o.anchorPos.z
          );
          o.group.quaternion.slerpQuaternions(this._stackQuatBase, o.anchorQuat, e);
          o.group.rotateZ(Math.sin(e * Math.PI) * 0.2 * (idx % 2 === 0 ? 1 : -1));
          o.group.scale.setScalar(THREE.MathUtils.lerp(stackScale, targetTreeScale, e));
        } else {
          const swayBlend = smootherstep((t - (scatterStart + scatterDur)) / 0.6);
          o.group.position.copy(o.anchorPos);
          o.group.quaternion.copy(o.anchorQuat);
          o.group.rotateZ(Math.sin(t * 1.35 + o.swayPhase) * 0.02 * swayBlend);
          o.group.scale.setScalar(targetTreeScale);
        }
      }
    });

    return { growth, scatter: 0.0 };
  }
}
