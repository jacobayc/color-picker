import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getStore } from '@netlify/blobs';

const STORE_NAME = 'published-html-pages';
const INDEX_KEY = '_index';
const MAX_HTML_CHARS = 512 * 1024;
const MAX_ITEMS = 500;
const MIN_PASSCODE_LEN = 6;
const MAX_PASSCODE_LEN = 128;
const ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,79}$/;

export const config = {
  path: ['/api/html', '/api/html/*'],
};

function corsHeaders(extra = {}) {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-admin-key',
    ...extra,
  };
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: corsHeaders({
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    }),
  });
}

function pageKey(id) {
  return `page/${id}`;
}

export function isValidId(id) {
  return (
    typeof id === 'string' &&
    id !== '_index' &&
    id !== 'unlock' &&
    !id.includes('..') &&
    ID_REGEX.test(id)
  );
}

function verifyAdminKey(req, adminKey) {
  if (!adminKey) {
    return { ok: false, status: 503, error: 'Server admin key is not configured' };
  }
  const provided = req.headers.get('x-admin-key') || '';
  const expectedBuf = Buffer.from(adminKey, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !timingSafeEqual(expectedBuf, providedBuf)) {
    return { ok: false, status: 401, error: 'Invalid or missing x-admin-key' };
  }
  return { ok: true };
}

function hashPasscode(passcode) {
  const passSalt = randomBytes(16).toString('hex');
  const passHash = scryptSync(passcode, passSalt, 32).toString('hex');
  return { passSalt, passHash };
}

function verifyPasscode(passcode, passSalt, expectedHex) {
  if (typeof passcode !== 'string' || !passSalt || !expectedHex) return false;
  const derived = scryptSync(passcode, passSalt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  return derived.length === expected.length && timingSafeEqual(derived, expected);
}

function extractTitle(html, fallbackId) {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (match && match[1]) {
    const cleaned = match[1].replace(/\s+/g, ' ').trim().slice(0, 120);
    if (cleaned) return cleaned;
  }
  return fallbackId;
}

async function readIndex(store) {
  const raw = await store.get(INDEX_KEY, { type: 'json' });
  return Array.isArray(raw) ? raw : [];
}

async function cleanupOverflow(store, overflowItems) {
  if (!overflowItems.length) return;
  await Promise.allSettled(overflowItems.map((it) => store.delete(pageKey(it.id))));
}

function generateUniqueId(existingIds) {
  let id = randomBytes(4).toString('hex');
  while (existingIds.has(id) || !isValidId(id)) {
    id = randomBytes(4).toString('hex');
  }
  return id;
}

async function handleList(store) {
  const items = await readIndex(store);
  return jsonResponse({ items, total: items.length }, 200, { 'Cache-Control': 'no-store' });
}

async function handlePublish(req, store) {
  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const html = typeof body?.html === 'string' ? body.html : '';
  if (!html.trim() || html.length > MAX_HTML_CHARS) {
    return jsonResponse(
      { error: `HTML is empty or exceeds ${MAX_HTML_CHARS} characters` },
      400
    );
  }

  const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
  if (passcode.length > 0 && (passcode.length < MIN_PASSCODE_LEN || passcode.length > MAX_PASSCODE_LEN)) {
    return jsonResponse(
      { error: `Passcode must be between ${MIN_PASSCODE_LEN} and ${MAX_PASSCODE_LEN} characters` },
      400
    );
  }

  const index = await readIndex(store);
  const existingIds = new Set(index.map((it) => it?.id).filter(Boolean));

  const rawId = typeof body?.id === 'string' ? body.id.trim() : '';
  let id;
  if (rawId) {
    if (!isValidId(rawId)) {
      return jsonResponse(
        { error: 'Invalid URL ID. Use 2-80 chars: letters, digits, ".", "_", "-" (no "..")' },
        400
      );
    }
    id = rawId;
  } else {
    id = generateUniqueId(existingIds);
  }

  const rawTitle = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : '';
  const title = rawTitle || extractTitle(html, id);
  const sizeBytes = Buffer.byteLength(html, 'utf8');
  const now = Date.now();

  const existingIdx = index.findIndex((it) => it && it.id === id);
  const overwritten = existingIdx >= 0;
  const createdAt = overwritten && index[existingIdx]?.createdAt ? index[existingIdx].createdAt : now;
  const keepPasscode = body?.keepPasscode === true;

  let locked = passcode.length > 0;
  let passFields = locked ? hashPasscode(passcode) : {};

  if (!locked && overwritten && keepPasscode) {
    const prev = await store.get(pageKey(id), { type: 'json' });
    if (prev?.locked && prev?.passSalt && prev?.passHash) {
      locked = true;
      passFields = { passSalt: prev.passSalt, passHash: prev.passHash };
    }
  }

  const meta = {
    id,
    title,
    locked,
    sizeBytes,
    createdAt,
    updatedAt: now,
  };

  const record = {
    ...meta,
    html,
    ...passFields,
  };

  await store.setJSON(pageKey(id), record);

  if (overwritten) {
    index.splice(existingIdx, 1);
  }
  index.unshift(meta);

  const overflow = index.length > MAX_ITEMS ? index.splice(MAX_ITEMS) : [];
  await store.setJSON(INDEX_KEY, index);
  await cleanupOverflow(store, overflow);

  return jsonResponse({ ...meta, overwritten }, overwritten ? 200 : 201, {
    'Cache-Control': 'no-store',
  });
}

async function handleGetPage(req, store, id, adminKey) {
  const record = await store.get(pageKey(id), { type: 'json' });
  if (!record) {
    return jsonResponse({ error: 'HTML page not found' }, 404, { 'Cache-Control': 'no-store' });
  }

  const base = {
    id: record.id,
    title: record.title || record.id,
    locked: Boolean(record.locked),
    sizeBytes: record.sizeBytes || 0,
    createdAt: record.createdAt || 0,
    updatedAt: record.updatedAt || 0,
  };

  if (base.locked) {
    const isAdmin = Boolean(req.headers.get('x-admin-key')) && verifyAdminKey(req, adminKey).ok;
    if (!isAdmin) {
      return jsonResponse(base, 200, { 'Cache-Control': 'no-store' });
    }
  }

  return jsonResponse({ ...base, html: record.html || '' }, 200, { 'Cache-Control': 'no-store' });
}

async function handleUnlockPage(req, store, id, failDelayMs) {
  let body;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON body' }, 400);
  }

  const record = await store.get(pageKey(id), { type: 'json' });
  if (!record) {
    return jsonResponse({ error: 'HTML page not found' }, 404, { 'Cache-Control': 'no-store' });
  }

  const base = {
    id: record.id,
    title: record.title || record.id,
    locked: Boolean(record.locked),
    sizeBytes: record.sizeBytes || 0,
    createdAt: record.createdAt || 0,
    updatedAt: record.updatedAt || 0,
  };

  if (!base.locked) {
    return jsonResponse({ ...base, html: record.html || '' }, 200, { 'Cache-Control': 'no-store' });
  }

  const passcode = typeof body?.passcode === 'string' ? body.passcode : '';
  if (!verifyPasscode(passcode, record.passSalt, record.passHash)) {
    if (failDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, failDelayMs));
    }
    return jsonResponse({ error: 'Invalid passcode' }, 403, { 'Cache-Control': 'no-store' });
  }

  return jsonResponse({ ...base, html: record.html || '' }, 200, { 'Cache-Control': 'no-store' });
}

async function handleDeletePage(store, id) {
  const index = await readIndex(store);
  const targetIdx = index.findIndex((it) => it && it.id === id);
  const existingRecord = targetIdx >= 0 ? true : Boolean(await store.get(pageKey(id), { type: 'json' }));

  if (!existingRecord) {
    return jsonResponse({ error: 'HTML page not found' }, 404, { 'Cache-Control': 'no-store' });
  }

  if (targetIdx >= 0) {
    index.splice(targetIdx, 1);
  }

  await Promise.allSettled([
    store.delete(pageKey(id)),
    store.setJSON(INDEX_KEY, index),
  ]);

  return jsonResponse({ deleted: id, total: index.length }, 200, { 'Cache-Control': 'no-store' });
}

/**
 * Route and execute /api/html requests against a Netlify Blobs store instance.
 */
export async function handleHtmlRequest(req, store, adminKey = '', options = {}) {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }

  const failDelayMs = typeof options.failDelayMs === 'number' ? options.failDelayMs : 400;
  const url = new URL(req.url);
  const pathname = url.pathname.replace(/\/+$/, '') || '/';

  let subPath;
  if (pathname === '/api/html') {
    subPath = '';
  } else if (pathname.startsWith('/api/html/')) {
    subPath = pathname.slice('/api/html/'.length);
  } else {
    return jsonResponse({ error: 'Not Found' }, 404);
  }

  let segments = [];
  if (subPath) {
    try {
      segments = subPath.split('/').map((s) => decodeURIComponent(s));
    } catch {
      return jsonResponse({ error: 'Malformed path' }, 400);
    }
  }

  try {
    if (req.method === 'GET' && segments.length === 0) {
      const auth = verifyAdminKey(req, adminKey);
      if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);
      return await handleList(store);
    }

    if (req.method === 'POST' && segments.length === 0) {
      const auth = verifyAdminKey(req, adminKey);
      if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);
      return await handlePublish(req, store);
    }

    if (req.method === 'GET' && segments.length === 1) {
      if (!isValidId(segments[0])) {
        return jsonResponse({ error: 'Invalid HTML ID' }, 400);
      }
      return await handleGetPage(req, store, segments[0], adminKey);
    }

    if (req.method === 'POST' && segments.length === 2 && segments[1] === 'unlock') {
      if (!isValidId(segments[0])) {
        return jsonResponse({ error: 'Invalid HTML ID' }, 400);
      }
      return await handleUnlockPage(req, store, segments[0], failDelayMs);
    }

    if (req.method === 'DELETE' && segments.length === 1) {
      const auth = verifyAdminKey(req, adminKey);
      if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);
      if (!isValidId(segments[0])) {
        return jsonResponse({ error: 'Invalid HTML ID' }, 400);
      }
      return await handleDeletePage(store, segments[0]);
    }

    return jsonResponse({ error: 'Not Found' }, 404);
  } catch (err) {
    return jsonResponse({ error: err?.message || 'Internal Server Error' }, 500);
  }
}

export default async function handler(req, _context) {
  const store = getStore({ name: STORE_NAME, consistency: 'strong' });
  const adminKey = process.env.HISTORY_ADMIN_KEY || '';
  return handleHtmlRequest(req, store, adminKey);
}
