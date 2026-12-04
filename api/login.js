import { json, configured, checkPassword, authed, sessionCookie } from './_lib.js';

// GET: estado de la sesión y de la configuración. POST: inicia sesión. DELETE: la cierra.
export function GET(request) {
  return json({ configurado: configured(), sesion: authed(request), valuador: !!process.env.ANTHROPIC_API_KEY });
}
export async function POST(request) {
  if (!configured()) return json({ error: 'Falta configurar PANEL_PASSWORD en Vercel.' }, 503);
  let password = '';
  try {
    password = (await request.json()).password;
  } catch {}
  if (!checkPassword(password || '')) {
    await new Promise((r) => setTimeout(r, 800)); // frena los intentos repetidos
    return json({ error: 'Contraseña incorrecta.' }, 401);
  }
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie() });
}
export function DELETE() {
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(true) });
}
