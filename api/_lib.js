// Código compartido por las funciones: sesión con contraseña y almacenamiento.
// En Vercel los datos viven en un almacén privado de Vercel Blob. Para pruebas
// locales, sin token de Blob, se usa la carpeta que indique LOCAL_DATA_DIR.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { get, put, BlobPreconditionFailedError } from '@vercel/blob';

const COOKIE = 'ca_sesion';
const STATE = 'db/state.json';
export const COLLECTIONS = ['lotes', 'cartas', 'ofertas', 'eventos', 'config'];

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

/* ---- sesión ---- */
const sessionValue = () =>
  crypto.createHmac('sha256', process.env.PANEL_PASSWORD).update('cartas-arbitraje-sesion-v1').digest('hex');
const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
export const configured = () => !!process.env.PANEL_PASSWORD;
export const checkPassword = (p) => configured() && same(p, process.env.PANEL_PASSWORD);
export function authed(request) {
  if (!configured()) return false;
  const m = (request.headers.get('cookie') || '').match(new RegExp('(?:^|;\\s*)' + COOKIE + '=([a-f0-9]+)'));
  return !!m && same(m[1], sessionValue());
}
export const sessionCookie = (clear) =>
  `${COOKIE}=${clear ? '' : sessionValue()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${clear ? 0 : 60 * 60 * 24 * 30}${
    process.env.LOCAL_DATA_DIR ? '' : '; Secure'
  }`;
/** Devuelve una respuesta de rechazo, o null si la petición trae sesión válida. */
export function guard(request) {
  if (!configured()) return json({ error: 'Falta configurar PANEL_PASSWORD en Vercel.' }, 503);
  if (!authed(request)) return json({ error: 'Sesión no iniciada.' }, 401);
  return null;
}

/* ---- almacenamiento ---- */
const local = () => (!process.env.BLOB_READ_WRITE_TOKEN && process.env.LOCAL_DATA_DIR) || null;
const lpath = (p) => path.join(local(), p.replace(/\//g, '__'));
const empty = () => Object.fromEntries(COLLECTIONS.map((c) => [c, {}]));

async function readState() {
  if (local()) {
    try {
      return { state: { ...empty(), ...JSON.parse(await fs.readFile(lpath(STATE), 'utf8')) }, etag: null };
    } catch {
      return { state: empty(), etag: null };
    }
  }
  const r = await get(STATE, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return { state: empty(), etag: null };
  return { state: { ...empty(), ...JSON.parse(await new Response(r.stream).text()) }, etag: r.blob.etag };
}
export const loadState = async () => (await readState()).state;

const okPath = (p) => {
  const [col, id, extra] = String(p || '').split('/');
  if (extra !== undefined || !COLLECTIONS.includes(col) || !/^[\w.-]{1,80}$/.test(id || '')) return null;
  return [col, id];
};
function apply(state, ops) {
  for (const o of ops) {
    const t = okPath(o.path);
    if (!t) throw new Error('Ruta no válida: ' + o.path);
    const [col, id] = t;
    const data = o.data && typeof o.data === 'object' && !Array.isArray(o.data) ? o.data : {};
    if (o.op === 'set') state[col][id] = data;
    else if (o.op === 'update') state[col][id] = { ...(state[col][id] || {}), ...data };
    else if (o.op === 'delete') delete state[col][id];
    else throw new Error('Operación no válida: ' + o.op);
  }
  return state;
}
/** Aplica cambios sobre el estado. Si otra escritura se adelanta, vuelve a leer y reintenta. */
export async function mutate(ops) {
  for (let i = 0; i < 5; i++) {
    const { state, etag } = await readState();
    const body = JSON.stringify(apply(state, ops));
    if (local()) {
      await fs.mkdir(local(), { recursive: true });
      await fs.writeFile(lpath(STATE), body);
      return;
    }
    try {
      await put(STATE, body, {
        access: 'private',
        contentType: 'application/json',
        ...(etag ? { ifMatch: etag, allowOverwrite: true } : {}),
      });
      return;
    } catch (e) {
      // Con etag: alguien escribió antes. Sin etag: el archivo se creó entre la lectura y la escritura.
      if (e instanceof BlobPreconditionFailedError || !etag) continue;
      throw e;
    }
  }
  throw new Error('No se pudo guardar después de varios intentos.');
}

/* ---- archivos (fotos y archivo de precios) ---- */
const okFile = (id) => /^[a-f0-9]{32}(\.gz)?$/.test(id || '');
export async function saveFile(buf, type, gz) {
  const id = crypto.randomBytes(16).toString('hex') + (gz ? '.gz' : '');
  if (local()) {
    await fs.mkdir(local(), { recursive: true });
    await fs.writeFile(lpath('files/' + id), buf);
    await fs.writeFile(lpath('files/' + id) + '.type', gz ? 'application/gzip' : type);
  } else {
    await put('files/' + id, buf, { access: 'private', contentType: gz ? 'application/gzip' : type });
  }
  return id;
}
export async function readFile(id) {
  if (!okFile(id)) return null;
  if (local()) {
    try {
      const f = lpath('files/' + id);
      return { body: await fs.readFile(f), type: await fs.readFile(f + '.type', 'utf8') };
    } catch {
      return null;
    }
  }
  const r = await get('files/' + id, { access: 'private' });
  if (!r || r.statusCode !== 200) return null;
  return { body: r.stream, type: r.blob.contentType };
}
