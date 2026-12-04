import { json, guard, loadState, mutate } from './_lib.js';

// GET: todo el estado (lotes, cartas, ofertas, eventos, config). POST: lista de cambios.
export async function GET(request) {
  const no = guard(request);
  if (no) return no;
  try {
    return json({ state: await loadState() });
  } catch (e) {
    return json({ error: 'No se pudieron leer los datos: ' + e.message }, 500);
  }
}
export async function POST(request) {
  const no = guard(request);
  if (no) return no;
  let ops;
  try {
    ops = (await request.json()).ops;
  } catch {}
  if (!Array.isArray(ops) || !ops.length || ops.length > 2000) return json({ error: 'Cambios no válidos.' }, 400);
  try {
    await mutate(ops);
    return json({ ok: true });
  } catch (e) {
    return json({ error: e.message }, /no válida/.test(e.message) ? 400 : 500);
  }
}
