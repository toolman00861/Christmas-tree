import * as THREE from 'three';

const CARD_TEX_W = 512;
const CARD_TEX_H = 620;
const PHOTO_PAD_X = 34;
const PHOTO_PAD_TOP = 38;
const PHOTO_SIZE = CARD_TEX_W - PHOTO_PAD_X * 2; // 444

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
      const v = 232 + Math.floor(Math.random() * 22);
      img.data[i] = v;
      img.data[i + 1] = v - 3;
      img.data[i + 2] = v - 8;
      img.data[i + 3] = 28;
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

  ctx.fillStyle = '#f3ebdc';
  ctx.fillRect(0, 0, 256, 310);

  const noise = getPaperNoisePattern(ctx);
  if (noise) {
    ctx.fillStyle = noise;
    ctx.fillRect(0, 0, 256, 310);
  }

  // Subtle gold embossed border & star watermark
  ctx.strokeStyle = 'rgba(182, 138, 56, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 220, 274);

  ctx.save();
  ctx.translate(128, 155);
  ctx.strokeStyle = 'rgba(182, 138, 56, 0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const angle = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? 32 : 11;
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
    sy = (ih - sh) * 0.35;
  }

  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

export function renderPolaroidFrontCanvas(photo) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_TEX_W;
  canvas.height = CARD_TEX_H;
  const ctx = canvas.getContext('2d');

  // Cream archival paper base
  const paperGrad = ctx.createLinearGradient(0, 0, CARD_TEX_W, CARD_TEX_H);
  paperGrad.addColorStop(0, '#fdf9f0');
  paperGrad.addColorStop(0.55, '#faf3e6');
  paperGrad.addColorStop(1, '#f2e8d6');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, CARD_TEX_W, CARD_TEX_H);

  const noise = getPaperNoisePattern(ctx);
  if (noise) {
    ctx.fillStyle = noise;
    ctx.fillRect(0, 0, CARD_TEX_W, CARD_TEX_H);
  }

  // Subtle card edge hairline
  ctx.strokeStyle = 'rgba(130, 102, 64, 0.18)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, CARD_TEX_W - 3, CARD_TEX_H - 3);

  // Inner photo shadow & viewport
  ctx.fillStyle = 'rgba(30, 20, 12, 0.12)';
  ctx.fillRect(PHOTO_PAD_X - 2, PHOTO_PAD_TOP - 2, PHOTO_SIZE + 4, PHOTO_SIZE + 4);

  ctx.save();
  ctx.beginPath();
  ctx.rect(PHOTO_PAD_X, PHOTO_PAD_TOP, PHOTO_SIZE, PHOTO_SIZE);
  ctx.clip();
  drawCoverImage(ctx, photo.image, PHOTO_PAD_X, PHOTO_PAD_TOP, PHOTO_SIZE, PHOTO_SIZE);

  // Soft warm film tint inside photo
  const vig = ctx.createRadialGradient(
    CARD_TEX_W * 0.5,
    PHOTO_PAD_TOP + PHOTO_SIZE * 0.5,
    PHOTO_SIZE * 0.28,
    CARD_TEX_W * 0.5,
    PHOTO_PAD_TOP + PHOTO_SIZE * 0.5,
    PHOTO_SIZE * 0.72
  );
  vig.addColorStop(0, 'rgba(255, 240, 210, 0.03)');
  vig.addColorStop(1, 'rgba(24, 15, 8, 0.22)');
  ctx.fillStyle = vig;
  ctx.fillRect(PHOTO_PAD_X, PHOTO_PAD_TOP, PHOTO_SIZE, PHOTO_SIZE);
  ctx.restore();

  // Inner inset frame
  ctx.strokeStyle = 'rgba(90, 68, 42, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(PHOTO_PAD_X, PHOTO_PAD_TOP, PHOTO_SIZE, PHOTO_SIZE);

  // Optional handwritten caption — strictly blank when note is empty!
  const text = (photo.note || '').trim();
  if (text.length > 0) {
    const centerY = PHOTO_PAD_TOP + PHOTO_SIZE + (CARD_TEX_H - (PHOTO_PAD_TOP + PHOTO_SIZE)) * 0.52;
    const maxW = CARD_TEX_W - 96;
    let fontSize = 50;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    while (fontSize > 26) {
      ctx.font = `600 ${fontSize}px ${HANDWRITING_STACK}`;
      if (ctx.measureText(text).width <= maxW) break;
      fontSize -= 2;
    }

    if (photo.noteColor === 'black') {
      ctx.fillStyle = '#1e1b18';
      ctx.fillText(text, CARD_TEX_W * 0.5, centerY);
    } else {
      // Metallic foil champagne-gold calligraphy
      const foil = ctx.createLinearGradient(CARD_TEX_W * 0.18, centerY - 24, CARD_TEX_W * 0.82, centerY + 24);
      foil.addColorStop(0, '#8f6114');
      foil.addColorStop(0.32, '#cfa042');
      foil.addColorStop(0.55, '#e8c468');
      foil.addColorStop(0.8, '#b68224');
      foil.addColorStop(1, '#84560f');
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

export function createPolaroidOrnament(photo) {
  const group = new THREE.Group();
  const width = 0.72;
  const height = width * (CARD_TEX_H / CARD_TEX_W);
  const depth = 0.022;

  const frontCanvas = renderPolaroidFrontCanvas(photo);
  const frontTex = new THREE.CanvasTexture(frontCanvas);
  frontTex.colorSpace = THREE.SRGBColorSpace;
  frontTex.anisotropy = 4;

  const backTex = getBackTexture();

  const sideMat = new THREE.MeshStandardMaterial({
    color: 0xe6dac4,
    roughness: 0.78,
    metalness: 0.05
  });
  const frontMat = new THREE.MeshStandardMaterial({
    map: frontTex,
    roughness: 0.62,
    metalness: 0.04,
    emissive: 0x261d10,
    emissiveIntensity: 0.28
  });
  const backMat = new THREE.MeshStandardMaterial({
    map: backTex,
    roughness: 0.75,
    metalness: 0.05,
    emissive: 0x1a130a,
    emissiveIntensity: 0.16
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
  bodyMesh.userData.photoId = photo.id;
  group.add(bodyMesh);

  // Tiny metallic gold hanging clip & loop at top
  const clipMat = new THREE.MeshStandardMaterial({
    color: 0xe7c270,
    metalness: 0.88,
    roughness: 0.24,
    emissive: 0x5c3e10,
    emissiveIntensity: 0.3
  });
  const clip = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.045), clipMat);
  clip.position.set(0, height * 0.5 + 0.015, 0);
  group.add(clip);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.008, 8, 18), clipMat);
  ring.position.set(0, height * 0.5 + 0.072, 0);
  group.add(ring);

  // Delicate hanging string
  const stringGeo = new THREE.CylinderGeometry(0.0035, 0.0035, 0.24, 6);
  const string = new THREE.Mesh(stringGeo, clipMat);
  string.position.set(0, height * 0.5 + 0.18, -0.015);
  string.rotation.x = 0.08;
  group.add(string);

  group.userData = {
    photoId: photo.id,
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

export function updatePolaroidTexture(group, photo) {
  const { frontMat, frontTex } = group.userData;
  const nextCanvas = renderPolaroidFrontCanvas(photo);
  const nextTex = new THREE.CanvasTexture(nextCanvas);
  nextTex.colorSpace = THREE.SRGBColorSpace;
  nextTex.anisotropy = 4;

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
