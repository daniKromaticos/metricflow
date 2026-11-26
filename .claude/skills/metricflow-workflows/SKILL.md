---
name: metricflow-workflows
description: Flujos de trabajo de MetricFlow. Ramas, commits, PRs, gate de calidad y ciclo de una tarea. Úsala antes de empezar o entregar cualquier tarea en MetricFlow.
---

# Workflows de MetricFlow

## Ciclo de una tarea
1. `/metricflow <texto>` clasifica, planifica y ejecuta (con `orquestar` si cruza dominios).
2. Se implementa en una rama de trabajo, coordinada por `gestion/`.
3. `/metricflow-finish` pasa el gate, hace commit y push, y abre el PR a `dev` si se pide.

## Ramas
- `main`: producción (Vercel). Solo recibe PRs desde `dev` en cada release. **Nunca commit directo.**
- `dev`: integración. Recibe los PRs de las ramas de trabajo y genera el preview. **Nunca commit directo.**
- Flujo: `feat/*` → PR a `dev` → PR `dev` → `main`.
- Ramas de trabajo: `feat/<slug>`, `fix/<slug>`, `refactor/<slug>`, `chore/<slug>`. Salen de `dev`, cortas y de una sola tarea. Cada PR genera un preview deploy.

## Commits
- Formato: `tipo(scope): descripción` en español. Tipos: `feat`, `fix`, `refactor`, `chore`, `docs`, `test`. Scope = dominio (`sources`, `rules`, `ai`, `ui`, `core`, `db`, `auth`).
- Commits atómicos. Nunca `--no-verify` ni force push.

## Gate de calidad (idéntico al CI de GitHub Actions)
```bash
npm run lint        # ESLint, sin --fix
npm run typecheck   # tsc --noEmit
npm test            # Vitest
npm run build       # next build
```
Criterio: **todo en verde**. No hay baseline de errores tolerados.

## Migraciones
- Cambio de schema: `npx drizzle-kit generate` y commit del SQL generado.
- Toda tabla nueva lleva `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` en su migración.
- Nunca `drizzle-kit push`.

## Verificación manual
- Con el cliente **demo** (seed): recorrer las pantallas tocadas cubriendo cargando, vacío, error y con datos.
- Si se tocó la IA: generar un reporte y revisar que pasa Zod y la verificación por `rule_id`, y anotar el costo.

## Aprendizaje
Cuando algo enseña una lección no obvia, se añade **una línea** en `conocimiento/tech-rules/<area>.md` (lo hace `scribe`).
