import Anthropic from '@anthropic-ai/sdk';
import { json, guard } from './_lib.js';

// El valuador: recibe las instrucciones y las fotos del lote, y devuelve el JSON de cartas.
const MODEL = process.env.VALUADOR_MODEL || 'claude-opus-5-5';
const nul = (t) => ({ type: [t, 'null'] });
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['cartas', 'comunes', 'resumen'],
  properties: {
    cartas: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nombre', 'set', 'numero', 'idioma', 'estado', 'confianza_estado', 'senal_falsificacion', 'precio_usd', 'nota'],
        properties: {
          nombre: { type: 'string' },
          set: { type: 'string' },
          numero: { type: 'string' },
          idioma: { type: 'string', enum: ['es', 'en', 'jp', 'otro'] },
          estado: { type: 'string', enum: ['NM', 'LP', 'MP', 'HP', 'DMG'] },
          confianza_estado: { type: 'number' },
          senal_falsificacion: nul('string'),
          precio_usd: nul('number'),
          nota: nul('string'),
        },
      },
    },
    comunes: { type: 'integer' },
    resumen: { type: 'string' },
  },
};

export async function POST(request) {
  const no = guard(request);
  if (no) return no;
  if (!process.env.ANTHROPIC_API_KEY)
    return json({ error: 'El valuador no tiene llave de Claude. Agrega ANTHROPIC_API_KEY en las variables del proyecto en Vercel y vuelve a desplegar.' }, 503);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Petición no válida.' }, 400);
  }
  const images = Array.isArray(body.images) ? body.images.slice(0, 8) : [];
  if (typeof body.prompt !== 'string' || !body.prompt || !images.length) return json({ error: 'Faltan las instrucciones o las fotos.' }, 400);
  for (const im of images)
    if (!/^image\/(jpeg|png|webp)$/.test(im.media_type) || typeof im.data !== 'string') return json({ error: 'Foto no válida.' }, 400);

  const client = new Anthropic();
  try {
    const message = await client.messages
      .stream(
        {
          model: MODEL,
          max_tokens: 32000,
          output_config: { format: { type: 'json_schema', schema: SCHEMA } },
          messages: [
            {
              role: 'user',
              content: [
                ...images.map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.media_type, data: im.data } })),
                { type: 'text', text: body.prompt },
              ],
            },
          ],
        },
        { signal: request.signal },
      )
      .finalMessage();
    if (message.stop_reason === 'refusal') return json({ error: 'Claude no aceptó valuar estas fotos.' }, 422);
    if (message.stop_reason === 'max_tokens') return json({ error: 'La respuesta salió cortada. Valúa menos fotos a la vez.' }, 502);
    const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return json({ result: JSON.parse(text), usage: message.usage });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return json({ error: 'La llave de Claude no es válida. Revisa ANTHROPIC_API_KEY en Vercel.' }, 502);
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'Claude está recibiendo demasiadas peticiones. Intenta de nuevo en un minuto.' }, 429);
    if (e instanceof Anthropic.APIError) return json({ error: 'Claude respondió con un error (' + e.status + '): ' + e.message }, 502);
    return json({ error: 'No se pudo leer la respuesta del valuador: ' + e.message }, 502);
  }
}
