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
