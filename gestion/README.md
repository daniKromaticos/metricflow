# gestion/: memoria compartida entre agentes

| Archivo | Para qué | Quién escribe |
|---|---|---|
| `TABLERO.md` | Tareas `T-xx`, con dueño, estado y dependencias | `scribe`, a pedido del orquestador |
| `DECISIONES.md` | Decisiones con su porqué y las alternativas descartadas | `scribe`, a pedido del orquestador |
| `BITACORA.md` | Una línea por entrega | `scribe` |

Los **contratos** entre módulos no viven aquí: están en `lib/contracts/` (schemas Zod), que es la única fuente de verdad.
Las **lecciones técnicas** están en `conocimiento/tech-rules/`.

Estados de las tareas: `PENDIENTE` → `EN_CURSO` → `EN_REVISION` → `HECHA` (o `BLOQUEADA`, con motivo).
