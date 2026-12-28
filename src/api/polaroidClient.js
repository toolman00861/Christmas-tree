const DEFAULT_API_BASE =
  'https://tender-hawk-d2g5r5oouaa6825ce-1322431581.ap-shanghai.app.tcloudbase.com/polaroid-api';

export const POLAROID_API_BASE = (
  import.meta.env?.VITE_POLAROID_API_BASE || DEFAULT_API_BASE
).replace(/\/+$/, '');

const OWNER_ID_KEY = 'christmas_tree_owner_id';
const OWNER_TOKEN_KEY = 'christmas_tree_owner_token';

function randomHex(byteLength) {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getOwnerIdentity() {
  let ownerId = '';
  let ownerToken = '';
  try {
    ownerId = localStorage.getItem(OWNER_ID_KEY) || '';
    ownerToken = localStorage.getItem(OWNER_TOKEN_KEY) || '';
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(ownerId)) {
      ownerId = `u_${randomHex(8)}`;
      localStorage.setItem(OWNER_ID_KEY, ownerId);
    }
    if (ownerToken.length < 16) {
      ownerToken = randomHex(24);
      localStorage.setItem(OWNER_TOKEN_KEY, ownerToken);
    }
  } catch {
    ownerId = ownerId || `u_${randomHex(8)}`;
    ownerToken = ownerToken || randomHex(24);
  }
  return { ownerId, ownerToken };
}

function ownerHeaders(extra = {}) {
  const { ownerId, ownerToken } = getOwnerIdentity();
  return {
    'X-Owner-Id': ownerId,
    'X-Owner-Token': ownerToken,
    ...extra
  };
}

export async function compressImageElementToJpeg(img, maxDim = 1280, quality = 0.88) {
  const srcW = img.naturalWidth || img.width || 1;
  const srcH = img.naturalHeight || img.height || 1;
  const ratio = Math.min(1, maxDim / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * ratio));
  const targetH = Math.max(1, Math.round(srcH * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return {
    imageBase64: canvas.toDataURL('image/jpeg', quality),
    mimeType: 'image/jpeg'
  };
}

async function apiRequest(path, options = {}) {
  const res = await fetch(`${POLAROID_API_BASE}${path}`, {
    ...options,
    headers: ownerHeaders(options.headers || {})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

export async function fetchMyPolaroids() {
  const data = await apiRequest('/polaroids', { method: 'GET' });
  return Array.isArray(data.items) ? data.items : [];
}

export async function uploadPolaroid({ imageBase64, mimeType = 'image/jpeg', note = '', noteColor = 'gold' }) {
  const data = await apiRequest('/polaroids', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64, mimeType, note, noteColor })
  });
  return data.item;
}

export async function updatePolaroid(id, { note, noteColor }) {
  const data = await apiRequest(`/polaroids/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note, noteColor })
  });
  return data.item;
}

export async function deletePolaroid(id) {
  return apiRequest(`/polaroids/${encodeURIComponent(id)}`, {
    method: 'DELETE'
  });
}

export function loadRemoteImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load remote image'));
    img.src = url;
  });
}
