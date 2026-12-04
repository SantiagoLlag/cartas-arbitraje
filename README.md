# cartas-arbitraje

Panel de control y agentes para comprar lotes de cartas Pokémon a particulares, valuarlos y revenderlos carta por carta. Un humano aprueba toda compra y todo pago.

- Brief del proyecto: https://claude.ai/artifact/FisAAQmhbiAdXYFUcHDpP1
- Diseño del panel: https://claude.ai/artifact/Tiy6jY9r6UqLDDjrGkKXj5
- Panel publicado: https://claude.ai/artifact/9TDe9u3r56HBV36YRgV9Uv

## Qué hay hoy

`panel/cartas-arbitraje.html` es el panel completo en un solo archivo. Se publica como artefacto de claude.ai y usa cuatro capacidades del artefacto:

| Capacidad | Para qué |
| --- | --- |
| `db` | Lotes, cartas, ofertas, eventos de agentes y supuestos |
| `sample` | El agente valuador: Claude lee las fotos y devuelve cartas, estado y precio |
| `assets` | Fotos de los lotes y el archivo diario de PriceCharting |
| `downloads` | Exportar los datos a CSV |

Agentes: solo existe el **valuador**. Negociador, riesgo, comité y listador están sin crear; el tope de oferta lo aplica el panel.

## Reglas que el código hace cumplir

- Ninguna oferta supera el tope (65% del valor neto por defecto): `proponer()` la bloquea.
- Un pago solo se crea a partir de una oferta aprobada y por el mismo monto.
- Una carta con señal de falsificación vale $0 en el valor del lote.
- Una carta con estado incierto se valúa un grado abajo.

## Colecciones

`lotes`, `cartas`, `ofertas`, `eventos` y el documento `config/main`.

## Versión en Vercel

El mismo panel corre fuera de claude.ai. `scripts/build.mjs` arma `public/index.html` con el panel sin cambios y le antepone `public/shim.js`, un puente que ofrece las cuatro capacidades sobre las funciones de `api/`:

| Capacidad | En Vercel |
| --- | --- |
| `db` | `api/data.js`: todo el estado en un JSON dentro de un almacén privado de Vercel Blob. Los cambios se envían en lote y se escriben con control de versión (`ifMatch`) |
| `sample` | `api/sample.js`: llama a Claude con el SDK de Anthropic y salida con esquema JSON. 3 fotos por petición |
| `assets` | `api/blob.js` y la ruta `/_blob/<id>`: fotos y archivo de precios en el mismo almacén |
| `downloads` | Descarga directa en el navegador |

Variables del proyecto en Vercel:

| Variable | Para qué |
| --- | --- |
| `PANEL_PASSWORD` | Contraseña del panel. Sin ella, el panel no abre |
| `ANTHROPIC_API_KEY` | Llave de la API de Claude para el valuador. Sin ella, todo funciona menos valuar |
| `BLOB_READ_WRITE_TOKEN` | La crea Vercel al conectar el almacén de Blob |
| `VALUADOR_MODEL` | Opcional. Modelo del valuador; por defecto `claude-opus-5-5` |

Los datos de Vercel y los del panel de claude.ai son independientes.

Prueba local sin Vercel: las funciones usan la carpeta de `LOCAL_DATA_DIR` cuando no hay token de Blob.
