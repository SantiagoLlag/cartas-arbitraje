import { json, guard, saveFile, readFile } from './_lib.js';

const TYPES = /^(image\/(jpeg|png|webp)|text\/csv|text\/plain)$/;

// GET /_blob/<id>: devuelve una foto o el archivo de precios. POST: guarda uno nuevo.
export async function GET(request) {
  const no = guard(request);
  if (no) return no;
  const f = await readFile(new URL(request.url).searchParams.get('id'));
  if (!f) return json({ error: 'Archivo no encontrado.' }, 404);
  return new Response(f.body, {
    headers: {
      'content-type': f.type,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, max-age=31536000, immutable',
    },
  });
}
export async function POST(request) {
  const no = guard(request);
  if (no) return no;
  const type = (request.headers.get('content-type') || '').split(';')[0].trim();
  if (!TYPES.test(type)) return json({ error: 'Tipo de archivo no permitido.' }, 415);
  const buf = Buffer.from(await request.arrayBuffer());
  if (!buf.length) return json({ error: 'Archivo vacío.' }, 400);
  try {
    const id = await saveFile(buf, type, request.headers.get('x-gzip') === '1');
    return json({ id, url: '/_blob/' + id });
  } catch (e) {
    return json({ error: 'No se pudo guardar el archivo: ' + e.message }, 500);
  }
}
