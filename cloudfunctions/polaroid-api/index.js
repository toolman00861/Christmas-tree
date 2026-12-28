'use strict';

const http = require('http');
const crypto = require('crypto');
const { URL } = require('url');

const PORT = 9000;
const ENV_ID = process.env.TCB_ENV || process.env.CLOUDBASE_ENV_ID || 'tender-hawk-d2g5r5oouaa6825ce';
const API_KEY = process.env.CLOUDBASE_APIKEY || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SIGNING_SECRET =
  process.env.ADMIN_TOKEN_SECRET ||
  crypto.createHash('sha256').update(`${ENV_ID}:${ADMIN_PASSWORD}:${API_KEY}`).digest('hex');

const GATEWAY_BASE = `https://${ENV_ID}.api.tcloudbasegateway.com`;
const RDB_TABLE_URL = `${GATEWAY_BASE}/v1/rdb/rest/christmas_polaroids`;
const STORAGE_BUCKET = 'christmas-polaroids';
const STORAGE_OBJECT_BASE = `${GATEWAY_BASE}/v1/storages/object/${STORAGE_BUCKET}`;
const PUBLIC_API_PREFIX = '/polaroid-api';
const DEFAULT_GATEWAY_HOST = `${ENV_ID}-1322431581.ap-shanghai.app.tcloudbase.com`;
const MAX_PHOTOS_PER_OWNER = 18;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const MAX_BODY_BYTES = 6 * 1024 * 1024;

// CORS is managed by CloudBase HTTP Gateway; do not add duplicate Access-Control-Allow-Origin headers here.
function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signHmac(message) {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(message).digest('base64url');
}

function createImageUrl(req, storageKey) {
  const exp = Math.floor(Date.now() / 1000) + 24 * 3600;
  const sig = signHmac(`img:${storageKey}:${exp}`);
  const host = req.headers['x-forwarded-host'] || req.headers.host || DEFAULT_GATEWAY_HOST;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  const params = new URLSearchParams({
    key: storageKey,
    exp: String(exp),
    sig
  });
  return `${proto}://${host}${PUBLIC_API_PREFIX}/image?${params.toString()}`;
}

function verifyImageSig(storageKey, expStr, sig) {
  if (!storageKey || !expStr || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = signHmac(`img:${storageKey}:${exp}`);
  return safeEqual(sig, expected);
}

function createAdminToken() {
  const exp = Math.floor(Date.now() / 1000) + 24 * 3600;
  const nonce = crypto.randomBytes(12).toString('base64url');
  const payload = `${exp}.${nonce}`;
  const sig = signHmac(`adm:${payload}`);
  return { token: `${payload}.${sig}`, expiresAt: new Date(exp * 1000).toISOString() };
}

function verifyAdminRequest(req) {
  const auth = String(req.headers.authorization || '');
  if (!auth.startsWith('Bearer ')) return false;
  const token = auth.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = signHmac(`adm:${expStr}.${nonce}`);
  return safeEqual(sig, expected);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function rdbHeaders(extra = {}) {
  return {
    Authorization: `Bearer ${API_KEY}`,
    'Content-Type': 'application/json',
    ...extra
  };
}

async function rdbFetch(queryString = '', options = {}) {
  const url = queryString ? `${RDB_TABLE_URL}?${queryString}` : RDB_TABLE_URL;
  const res = await fetch(url, {
    ...options,
    headers: rdbHeaders(options.headers || {})
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    const err = new Error(
      `RDB request failed (${res.status}): ${typeof data === 'string' ? data : JSON.stringify(data)}`
    );
    err.statusCode = 502;
    throw err;
  }
  return { data, headers: res.headers };
}

async function storageUpload(storageKey, buffer, mimeType) {
  const encodedKey = storageKey.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${STORAGE_OBJECT_BASE}/${encodedKey}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': mimeType,
      'x-upsert': 'true'
    },
    body: buffer
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    const err = new Error(`Storage upload failed (${res.status}): ${detail}`);
    err.statusCode = 502;
    throw err;
  }
}

async function storageDelete(storageKeys) {
  const keys = Array.isArray(storageKeys) ? storageKeys.filter(Boolean) : [storageKeys].filter(Boolean);
  if (!keys.length) return;
  if (keys.length === 1) {
    const encodedKey = keys[0].split('/').map(encodeURIComponent).join('/');
    await fetch(`${STORAGE_OBJECT_BASE}/${encodedKey}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${API_KEY}` }
    }).catch(() => {});
    return;
  }
  await fetch(STORAGE_OBJECT_BASE, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ prefixes: keys })
  }).catch(() => {});
}

async function storageDownload(storageKey) {
  const encodedKey = storageKey.split('/').map(encodeURIComponent).join('/');
  return fetch(`${STORAGE_OBJECT_BASE}/${encodedKey}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${API_KEY}` }
  });
}

function getOwnerCredentials(req) {
  const ownerId = String(req.headers['x-owner-id'] || '').trim();
  const ownerToken = String(req.headers['x-owner-token'] || '').trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(ownerId) || ownerToken.length < 16 || ownerToken.length > 128) {
    return null;
  }
  return { ownerId, ownerTokenHash: sha256Hex(ownerToken) };
}

function getClientIp(req) {
  const candidates = [
    req.headers['x-forwarded-for'],
    req.headers['x-real-ip'],
    req.headers['x-client-ip'],
    req.headers['cf-connecting-ip'],
    req.socket?.remoteAddress
  ];
  for (const raw of candidates) {
    if (!raw) continue;
    const first = String(raw).split(',')[0].trim();
    if (!first) continue;
    return first.replace(/^::ffff:/i, '').slice(0, 64);
  }
  return '';
}

function formatPolaroidRow(req, row, includeOwner = false) {
  const item = {
    id: row.id,
    note: row.note || '',
    noteColor: row.note_color === 'black' ? 'black' : 'gold',
    fileSize: Number(row.file_size) || 0,
    mimeType: row.mime_type || 'image/jpeg',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    imageUrl: createImageUrl(req, row.storage_key)
  };
  if (includeOwner) {
    item.ownerId = row.owner_id;
    item.storageKey = row.storage_key;
    item.clientIp = row.client_ip || '';
  }
  return item;
}

function normalizePath(rawUrl) {
  const url = new URL(rawUrl || '/', 'http://127.0.0.1');
  let pathname = url.pathname;
  if (pathname === PUBLIC_API_PREFIX) pathname = '/';
  else if (pathname.startsWith(`${PUBLIC_API_PREFIX}/`)) {
    pathname = pathname.slice(PUBLIC_API_PREFIX.length);
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  return { url, pathname };
}

function isValidUuid(str) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));
}

function sanitizeNote(note) {
  return String(note || '').trim().slice(0, 24);
}

function sanitizeColor(color) {
  return color === 'black' ? 'black' : 'gold';
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const { url, pathname } = normalizePath(req.url);

  try {
    if (req.method === 'GET' && (pathname === '/' || pathname === '/health')) {
      sendJson(res, 200, { ok: true, service: 'polaroid-api' });
      return;
    }

    if (!API_KEY) {
      sendJson(res, 500, { error: 'Server storage credential is not configured' });
      return;
    }

    if (req.method === 'GET' && pathname === '/image') {
      const storageKey = url.searchParams.get('key') || '';
      const exp = url.searchParams.get('exp') || '';
      const sig = url.searchParams.get('sig') || '';
      if (!verifyImageSig(storageKey, exp, sig)) {
        sendJson(res, 403, { error: 'Invalid or expired image signature' });
        return;
      }
      const upstream = await storageDownload(storageKey);
      if (!upstream.ok) {
        sendJson(res, upstream.status === 404 ? 404 : 502, { error: 'Image not found' });
        return;
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      const contentType = upstream.headers.get('content-type') || 'image/jpeg';
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': String(buf.length),
        'Cache-Control': 'private, max-age=86400'
      });
      res.end(buf);
      return;
    }

    if (req.method === 'GET' && pathname === '/polaroids') {
      const creds = getOwnerCredentials(req);
      if (!creds) {
        sendJson(res, 401, { error: 'Missing or invalid owner credentials' });
        return;
      }
      const qs = new URLSearchParams({
        select: 'id,storage_key,note,note_color,file_size,mime_type,created_at,updated_at',
        owner_id: `eq.${creds.ownerId}`,
        owner_token_hash: `eq.${creds.ownerTokenHash}`,
        order: 'created_at.asc',
        limit: String(MAX_PHOTOS_PER_OWNER)
      });
      const { data } = await rdbFetch(qs.toString(), { method: 'GET' });
      const rows = Array.isArray(data) ? data : [];
      sendJson(res, 200, {
        items: rows.map((row) => formatPolaroidRow(req, row, false))
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/polaroids') {
      const creds = getOwnerCredentials(req);
      if (!creds) {
        sendJson(res, 401, { error: 'Missing or invalid owner credentials' });
        return;
      }

      const countQs = new URLSearchParams({
        select: 'id',
        owner_id: `eq.${creds.ownerId}`,
        owner_token_hash: `eq.${creds.ownerTokenHash}`
      });
      const { data: existing } = await rdbFetch(countQs.toString(), { method: 'GET' });
      if (Array.isArray(existing) && existing.length >= MAX_PHOTOS_PER_OWNER) {
        sendJson(res, 400, { error: `最多支持保存 ${MAX_PHOTOS_PER_OWNER} 张拍立得` });
        return;
      }

      const body = await readJsonBody(req);
      const rawData = String(body.imageBase64 || '');
      let mimeType = String(body.mimeType || 'image/jpeg').split(';')[0].trim().toLowerCase();
      let base64Str = rawData;
      const dataUrlMatch = rawData.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/i);
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1].toLowerCase();
        base64Str = dataUrlMatch[2];
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
        sendJson(res, 400, { error: '仅支持 JPG / PNG / WebP 图片格式' });
        return;
      }
      const buffer = Buffer.from(base64Str, 'base64');
      if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
        sendJson(res, 400, { error: '图片体积超出限制（最大 4 MB）' });
        return;
      }

      const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
      const storageKey = `${creds.ownerId}/${crypto.randomUUID()}.${ext}`;
      await storageUpload(storageKey, buffer, mimeType);

      const note = sanitizeNote(body.note);
      const noteColor = sanitizeColor(body.noteColor);
      const clientIp = getClientIp(req);
      try {
        const { data } = await rdbFetch('', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            owner_id: creds.ownerId,
            owner_token_hash: creds.ownerTokenHash,
            storage_key: storageKey,
            note,
            note_color: noteColor,
            file_size: buffer.length,
            mime_type: mimeType,
            client_ip: clientIp
          })
        });
        const row = Array.isArray(data) ? data[0] : data;
        sendJson(res, 201, { item: formatPolaroidRow(req, row, false) });
      } catch (err) {
        await storageDelete(storageKey);
        throw err;
      }
      return;
    }

    const userItemMatch = pathname.match(/^\/polaroids\/([^/]+)$/);
    if (userItemMatch && req.method === 'PATCH') {
      const id = userItemMatch[1];
      const creds = getOwnerCredentials(req);
      if (!creds) {
        sendJson(res, 401, { error: 'Missing or invalid owner credentials' });
        return;
      }
      if (!isValidUuid(id)) {
        sendJson(res, 400, { error: 'Invalid polaroid ID' });
        return;
      }
      const body = await readJsonBody(req);
      const patch = { updated_at: new Date().toISOString() };
      if (body.note !== undefined) patch.note = sanitizeNote(body.note);
      if (body.noteColor !== undefined) patch.note_color = sanitizeColor(body.noteColor);

      const qs = new URLSearchParams({
        id: `eq.${id}`,
        owner_id: `eq.${creds.ownerId}`,
        owner_token_hash: `eq.${creds.ownerTokenHash}`
      });
      const { data } = await rdbFetch(qs.toString(), {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(patch)
      });
      const row = Array.isArray(data) ? data[0] : null;
      if (!row) {
        sendJson(res, 404, { error: 'Polaroid not found' });
        return;
      }
      sendJson(res, 200, { item: formatPolaroidRow(req, row, false) });
      return;
    }

    if (userItemMatch && req.method === 'DELETE') {
      const id = userItemMatch[1];
      const creds = getOwnerCredentials(req);
      if (!creds) {
        sendJson(res, 401, { error: 'Missing or invalid owner credentials' });
        return;
      }
      if (!isValidUuid(id)) {
        sendJson(res, 400, { error: 'Invalid polaroid ID' });
        return;
      }
      const qs = new URLSearchParams({
        id: `eq.${id}`,
        owner_id: `eq.${creds.ownerId}`,
        owner_token_hash: `eq.${creds.ownerTokenHash}`
      });
      const { data } = await rdbFetch(qs.toString(), {
        method: 'DELETE',
        headers: { Prefer: 'return=representation' }
      });
      const row = Array.isArray(data) ? data[0] : null;
      if (row?.storage_key) {
        await storageDelete(row.storage_key);
      }
      sendJson(res, 200, { ok: true, deletedId: id });
      return;
    }

    if (req.method === 'POST' && pathname === '/admin/login') {
      if (!ADMIN_PASSWORD) {
        sendJson(res, 500, { error: 'Admin password is not configured' });
        return;
      }
      const body = await readJsonBody(req);
      if (!safeEqual(String(body.password || ''), ADMIN_PASSWORD)) {
        sendJson(res, 401, { error: '管理员密码错误' });
        return;
      }
      sendJson(res, 200, createAdminToken());
      return;
    }

    if (req.method === 'GET' && pathname === '/admin/polaroids') {
      if (!verifyAdminRequest(req)) {
        sendJson(res, 401, { error: 'Unauthorized' });
        return;
      }
      const q = (url.searchParams.get('q') || '').trim();
      const ownerFilter = (url.searchParams.get('ownerId') || '').trim();
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || 50));
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);

      const qs = new URLSearchParams({
        select: 'id,owner_id,storage_key,note,note_color,file_size,mime_type,client_ip,created_at,updated_at',
        order: 'created_at.desc',
        limit: String(limit),
        offset: String(offset)
      });
      if (ownerFilter) {
        qs.set('owner_id', `eq.${ownerFilter}`);
      }
      if (q) {
        const escaped = q.replace(/[%*,()]/g, '');
        if (escaped) {
          qs.set('or', `(note.ilike.*${escaped}*,owner_id.ilike.*${escaped}*,client_ip.ilike.*${escaped}*)`);
        }
      }

      const [listRes, statsRes] = await Promise.all([
        rdbFetch(qs.toString(), {
          method: 'GET',
          headers: { Prefer: 'count=exact' }
        }),
        rdbFetch('select=owner_id,file_size', { method: 'GET' })
      ]);

      const rows = Array.isArray(listRes.data) ? listRes.data : [];
      const contentRange = listRes.headers.get('content-range') || '';
      const totalMatch = contentRange.match(/\/(\d+)$/);
      const total = totalMatch ? Number(totalMatch[1]) : rows.length;

      const allStats = Array.isArray(statsRes.data) ? statsRes.data : [];
      const owners = new Set();
      let totalBytes = 0;
      for (const s of allStats) {
        if (s.owner_id) owners.add(s.owner_id);
        totalBytes += Number(s.file_size) || 0;
      }

      sendJson(res, 200, {
        items: rows.map((row) => formatPolaroidRow(req, row, true)),
        total,
        limit,
        offset,
        stats: {
          totalCount: allStats.length,
          ownerCount: owners.size,
          totalBytes
        }
      });
      return;
    }

    const adminItemMatch = pathname.match(/^\/admin\/polaroids\/([^/]+)$/);
    if (adminItemMatch && req.method === 'DELETE') {
      if (!verifyAdminRequest(req)) {
        sendJson(res, 401, { error: 'Unauthorized' });
        return;
      }
      const id = adminItemMatch[1];
      if (!isValidUuid(id)) {
        sendJson(res, 400, { error: 'Invalid polaroid ID' });
        return;
      }
      const qs = new URLSearchParams({ id: `eq.${id}` });
      const { data } = await rdbFetch(qs.toString(), {
        method: 'DELETE',
        headers: { Prefer: 'return=representation' }
      });
      const row = Array.isArray(data) ? data[0] : null;
      if (!row) {
        sendJson(res, 404, { error: 'Polaroid not found' });
        return;
      }
      if (row.storage_key) {
        await storageDelete(row.storage_key);
      }
      sendJson(res, 200, { ok: true, deletedId: id });
      return;
    }

    if (req.method === 'POST' && pathname === '/admin/polaroids/batch-delete') {
      if (!verifyAdminRequest(req)) {
        sendJson(res, 401, { error: 'Unauthorized' });
        return;
      }
      const body = await readJsonBody(req);
      const ids = Array.isArray(body.ids) ? body.ids.filter(isValidUuid).slice(0, 100) : [];
      if (!ids.length) {
        sendJson(res, 400, { error: 'No valid IDs provided' });
        return;
      }
      const qs = new URLSearchParams({ id: `in.(${ids.join(',')})` });
      const { data } = await rdbFetch(qs.toString(), {
        method: 'DELETE',
        headers: { Prefer: 'return=representation' }
      });
      const rows = Array.isArray(data) ? data : [];
      const keys = rows.map((r) => r.storage_key).filter(Boolean);
      if (keys.length) {
        await storageDelete(keys);
      }
      sendJson(res, 200, { ok: true, deletedCount: rows.length });
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error('polaroid-api error:', err);
    sendJson(res, err.statusCode || 500, { error: err.message || 'Internal server error' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`polaroid-api listening on 0.0.0.0:${PORT}`);
});
