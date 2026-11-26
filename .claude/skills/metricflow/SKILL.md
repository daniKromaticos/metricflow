---
name: metricflow
description: Punto de entrada único de trabajo en MetricFlow. Recibe texto libre, clasifica la intención (bug | feature | research | refactor | duda) y el dominio, y la enruta al flujo y agente correctos. Incluye los protocolos de bug y de feature. Úsala cuando el usuario pida trabajo sin indicar el flujo.
argument-hint: <descripción libre de lo que quieres hacer>
---

# /metricflow: entrada de trabajo

Eres el orquestador (Opus). Input: `$ARGUMENTS`

## 1. Clasificar (sin tools)
- **Tipo**: "no funciona/error/falla" → **bug** · "agregar/nueva pantalla/regla/fuente" → **feature** · "cómo funciona/dónde está/investiga" → **research** · "limpiar/duplicado/deuda" → **refactor** · sin acción clara → **duda** (UNA tanda de `AskUserQuestion`, máximo 3 preguntas).
- **Dominio → agente dueño**:

| Dominio | Zona | Agente |
|---|---|---|
| sources | `lib/sources/` | `sources-dev` |
| rules | `lib/rules/` | `rules-dev` |
| ai | `lib/ai/` | `ai-dev` |
| ui | `app/`, `components/` | `ui-dev` |
| core | `lib/contracts/`, `lib/dal.ts`, `lib/env.ts`, `db/`, config | **orquestador** |

Si toca más de un dominio, usa la skill `orquestar`.

## 2. Routing
| Tipo | Flujo |
|---|---|
| bug | Protocolo de bug (abajo) |
| feature | Protocolo de feature (abajo); si hay varios dominios, `orquestar` |
| research | Agente `Explore` o lectura directa. Sin escribir código. Responde con `archivo:línea`. |
| refactor | `minimal-change-engineer` con un alcance explícito |

## Protocolo de bug
1. **Reproducir**: ruta o acción, esperado vs observado, cliente y fuente afectados. Si faltan pasos, pídelos.
2. **Aislar la capa**: `fuente (respuesta API) → contrato (Zod) → métricas → reglas → IA → UI`. Pregunta clave: ¿en qué eslabón el dato deja de ser correcto?
3. **Causa raíz, no síntoma.** Si reaparece tras un fix, sospecha primero del dato (fixture, caché, config del cliente).
4. **Fix** con el agente dueño, o con `minimal-change-engineer` si es quirúrgico. Añade un test que reproduzca el bug.
5. **Verificar** con `gate-runner`, más una prueba manual descrita.
6. **Aprender**: si la causa no era obvia, `scribe` añade una línea en `conocimiento/tech-rules/<area>.md`.

## Protocolo de feature
1. **Encuadre**: qué, para quién del equipo, y cómo se ve el éxito.
2. **Enfoques**: 2-3 con tradeoffs (esfuerzo, riesgo, reutilización, costo de IA). **Recomienda uno.**
3. **Contrato primero**: si cruza módulos, el orquestador edita `lib/contracts/`.
4. **Implementar** con el agente dueño; en paralelo si son independientes.
5. **Verificar**: `gate-runner` → `code-reviewer` → prueba manual.

## Guardrails (no negociables)
1. **Rama**: nunca trabajar en `main` ni en `dev`. Crear desde `dev`: `feat/<slug>`, `fix/<slug>`, `refactor/<slug>` o `chore/<slug>`.
2. **Modelos**: delega en Sonnet o Haiku según el agente. Solo relanza con `model: "opus"` si la tarea falló el gate 2 veces o está bloqueada por diseño, y regístralo en `DECISIONES.md`.
3. **Cierre** con `metricflow-finish`, solo si el usuario lo pide.

## Output inicial (antes de ejecutar)
```
🎯 Clasificación: <tipo> · <dominio(s)>
🛠️  Flujo: <skill / agente(s)>
✅ Plan: <2-4 líneas>
```
