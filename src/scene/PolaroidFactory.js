import * as THREE from 'three';

const CARD_TEX_W = 640;
const CARD_TEX_H = 776;
const PHOTO_PAD_X = 42;
const PHOTO_PAD_TOP = 46;
const PHOTO_SIZE = CARD_TEX_W - PHOTO_PAD_X * 2; // 556

const HANDWRITING_STACK =
  "'Caveat', 'Kaiti SC', 'STKaiti', 'KaiTi', 'BiauKai', 'Songti SC', 'Noto Serif SC', Georgia, serif";

let sharedBackTexture = null;
let sharedPaperNoise = null;

function getPaperNoisePattern(ctx) {
  if (!sharedPaperNoise) {
    const n = document.createElement('canvas');
    n.width = 96;
    n.height = 96;
    const nctx = n.getContext('2d');
    const img = nctx.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 235 + Math.floor(Math.random() * 18);
      img.data[i] = v;
      img.data[i + 1] = v - 3;
      img.data[i + 2] = v - 7;
      img.data[i + 3] = 24;
    }
    nctx.putImageData(img, 0, 0);
    sharedPaperNoise = n;
  }
  return ctx.createPattern(sharedPaperNoise, 'repeat');
}

function getBackTexture() {
  if (sharedBackTexture) return sharedBackTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 310;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f4ecdd';
  ctx.fillRect(0, 0, 256, 310);

  const noise = getPaperNoisePattern(ctx);
  if (noise) {
    ctx.fillStyle = noise;
    ctx.fillRect(0, 0, 256, 310);
  }

  ctx.strokeStyle = 'rgba(182, 138, 56, 0.3)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 220, 274);

  ctx.save();
  ctx.translate(128, 155);
  ctx.strokeStyle = 'rgba(182, 138, 56, 0.38)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const angle = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? 34 : 11;
    const x = Math.cos(angle - Math.PI / 2) * r;
    const y = Math.sin(angle - Math.PI / 2) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  sharedBackTexture = new THREE.CanvasTexture(canvas);
  sharedBackTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedBackTexture;
}

function drawCoverImage(ctx, img, dx, dy, dw, dh) {
  const iw = img.naturalWidth || img.videoWidth || img.width;
  const ih = img.naturalHeight || img.videoHeight || img.height;
  if (!iw || !ih) return;

  const srcRatio = iw / ih;
  const dstRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (srcRatio > dstRatio) {
    sw = ih * dstRatio;
    sx = (iw - sw) * 0.5;
  } else {
    sh = iw / dstRatio;
    // Slight upper bias preserves faces in portraits/group photos
    sy = (ih - sh) * 0.34;
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

export function renderPolaroidFrontCanvas(photo) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_TEX_W;
  canvas.height = CARD_TEX_H;
  const ctx = canvas.getContext('2d');

  // Warm archival cream paper base
  const paperGrad = ctx.createLinearGradient(0, 0, CARD_TEX_W, CARD_TEX_H);
  paperGrad.addColorStop(0, '#fffcf5');
  paperGrad.addColorStop(0.55, '#faf3e5');
  paperGrad.addColorStop(1, '#f1e6d2');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, CARD_TEX_W, CARD_TEX_H);

  const noise = getPaperNoisePattern(ctx);
  if (noise) {
    ctx.fillStyle = noise;
    ctx.fillRect(0, 0, CARD_TEX_W, CARD_TEX_H);
  }

  // Subtle gilded archival edge hairline
  ctx.strokeStyle = 'rgba(176, 138, 72, 0.24)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, CARD_TEX_W - 4, CARD_TEX_H - 4);

  // Soft recessed photo shadow
  ctx.fillStyle = 'rgba(26, 18, 10, 0.14)';
  ctx.fillRect(PHOTO_PAD_X - 2, PHOTO_PAD_TOP - 2, PHOTO_SIZE + 4, PHOTO_SIZE + 4);

  ctx.save();
  ctx.beginPath();
  ctx.rect(PHOTO_PAD_X, PHOTO_PAD_TOP, PHOTO_SIZE, PHOTO_SIZE);
  ctx.clip();
  drawCoverImage(ctx, photo.image, PHOTO_PAD_X, PHOTO_PAD_TOP, PHOTO_SIZE, PHOTO_SIZE);

  // Very subtle warm photographic vignette
  const vig = ctx.createRadialGradient(
    CARD_TEX_W * 0.5,
    PHOTO_PAD_TOP + PHOTO_SIZE * 0.5,
    PHOTO_SIZE * 0.32,
    CARD_TEX_W * 0.5,
    PHOTO_PAD_TOP + PHOTO_SIZE * 0.5,
    PHOTO_SIZE * 0.74
  );
  vig.addColorStop(0, 'rgba(255, 244, 222, 0.02)');
  vig.addColorStop(1, 'rgba(20, 12, 6, 0.18)');
  ctx.fillStyle = vig;
  ctx.fillRect(PHOTO_PAD_X, PHOTO_PAD_TOP, PHOTO_SIZE, PHOTO_SIZE);
  ctx.restore();

  // Crisp inset frame around photo
  ctx.strokeStyle = 'rgba(84, 62, 38, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(PHOTO_PAD_X, PHOTO_PAD_TOP, PHOTO_SIZE, PHOTO_SIZE);

  // Optional handwritten caption — strictly blank when note is empty
  const text = (photo.note || '').trim();
  if (text.length > 0) {
    const centerY = PHOTO_PAD_TOP + PHOTO_SIZE + (CARD_TEX_H - (PHOTO_PAD_TOP + PHOTO_SIZE)) * 0.52;
    const maxW = CARD_TEX_W - 116;
    let fontSize = 62;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    while (fontSize > 30) {
      ctx.font = `600 ${fontSize}px ${HANDWRITING_STACK}`;
      if (ctx.measureText(text).width <= maxW) break;
      fontSize -= 2;
    }

    if (photo.noteColor === 'black') {
      ctx.fillStyle = '#1e1b18';
      ctx.fillText(text, CARD_TEX_W * 0.5, centerY);
    } else {
      const foil = ctx.createLinearGradient(CARD_TEX_W * 0.18, centerY - 28, CARD_TEX_W * 0.82, centerY + 28);
      foil.addColorStop(0, '#8a5d12');
      foil.addColorStop(0.32, '#cfa042');
      foil.addColorStop(0.55, '#ebd07c');
      foil.addColorStop(0.8, '#b58022');
      foil.addColorStop(1, '#7f520d');
      ctx.save();
      ctx.shadowColor = 'rgba(202, 150, 48, 0.28)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1;
      ctx.fillStyle = foil;
      ctx.fillText(text, CARD_TEX_W * 0.5, centerY);
      ctx.restore();
    }
  }

  return canvas;
}

export function createPolaroidOrnament(photo, maxAnisotropy = 8) {
  const group = new THREE.Group();
  const width = 0.92;
  const height = width * (CARD_TEX_H / CARD_TEX_W);
  const depth = 0.026;
  // Top hanging pivot where the gold cord hooks onto the pine branch
  const pivotY = height * 0.5 + 0.28;

  const pendulumPivot = new THREE.Group();
  pendulumPivot.position.set(0, pivotY, 0);
  group.add(pendulumPivot);

  const frontCanvas = renderPolaroidFrontCanvas(photo);
  const frontTex = new THREE.CanvasTexture(frontCanvas);
  frontTex.colorSpace = THREE.SRGBColorSpace;
  frontTex.anisotropy = Math.min(8, maxAnisotropy);
  frontTex.minFilter = THREE.LinearMipmapLinearFilter;

  const backTex = getBackTexture();

  const sideMat = new THREE.MeshStandardMaterial({
    color: 0xe8ddc8,
    roughness: 0.72,
    metalness: 0.06
  });
  // Keep emissive subtle (< bloom threshold) so Polaroid photos stay crisp and never wash out
  const frontMat = new THREE.MeshStandardMaterial({
    map: frontTex,
    roughness: 0.52,
    metalness: 0.04,
    emissive: 0x241c12,
    emissiveIntensity: 0.22
  });
  const backMat = new THREE.MeshStandardMaterial({
    map: backTex,
    roughness: 0.72,
    metalness: 0.05,
    emissive: 0x16100a,
    emissiveIntensity: 0.14
  });

  const bodyGeo = new THREE.BoxGeometry(width, height, depth);
  const bodyMesh = new THREE.Mesh(bodyGeo, [
    sideMat,
    sideMat,
    sideMat,
    sideMat,
    frontMat,
    backMat
  ]);
  bodyMesh.position.set(0, -pivotY, 0);
  bodyMesh.userData.photoId = photo.id;
  pendulumPivot.add(bodyMesh);

  // Sculpted brushed-brass hanging clip & gold cord
  const clipMat = new THREE.MeshStandardMaterial({
    color: 0xe8c36e,
    metalness: 0.92,
    roughness: 0.2,
    emissive: 0x4a310a,
    emissiveIntensity: 0.22
  });
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.095, 0.052), clipMat);
  clip.position.set(0, height * 0.5 + 0.016 - pivotY, 0);
  pendulumPivot.add(clip);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.01, 10, 20), clipMat);
  ring.position.set(0, height * 0.5 + 0.088 - pivotY, 0);
  pendulumPivot.add(ring);

  const stringGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.28, 6);
  const string = new THREE.Mesh(stringGeo, clipMat);
  string.position.set(0, height * 0.5 + 0.22 - pivotY, -0.02);
  string.rotation.x = 0.08;
  pendulumPivot.add(string);

  group.userData = {
    photoId: photo.id,
    pendulumPivot,
    pivotY,
    bodyMesh,
    frontMat,
    frontTex,
    sideMat,
    backMat,
    clipMat,
    clip,
    ring,
    string,
    bodyGeo
  };

  return group;
}

export function updatePolaroidTexture(group, photo, maxAnisotropy = 8) {
  const { frontMat, frontTex } = group.userData;
  const nextCanvas = renderPolaroidFrontCanvas(photo);
  const nextTex = new THREE.CanvasTexture(nextCanvas);
  nextTex.colorSpace = THREE.SRGBColorSpace;
  nextTex.anisotropy = Math.min(8, maxAnisotropy);
  nextTex.minFilter = THREE.LinearMipmapLinearFilter;

  frontMat.map = nextTex;
  frontMat.needsUpdate = true;
  if (frontTex) frontTex.dispose();
  group.userData.frontTex = nextTex;
}

export function disposePolaroidOrnament(group) {
  const d = group.userData;
  if (d.frontTex) d.frontTex.dispose();
  if (d.frontMat) d.frontMat.dispose();
  if (d.backMat) d.backMat.dispose();
  if (d.sideMat) d.sideMat.dispose();
  if (d.clipMat) d.clipMat.dispose();
  if (d.bodyGeo) d.bodyGeo.dispose();
}
