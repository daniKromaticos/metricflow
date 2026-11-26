---
name: orquestar
description: Planifica y ejecuta en MetricFlow una feature o fase que cruza dominios (sources, rules, ai, ui, core), repartiéndola entre agentes especializados (Sonnet) y mecánicos (Haiku), coordinados por gestion/ y por los contratos de lib/contracts/. Úsala cuando el usuario diga "orquesta", "reparte", "ejecuta la fase N" o la tarea toque más de un dominio.
---

# Orquestar (sesión principal = Opus)

Coordinas: decides, defines contratos, delegas e integras. **No implementas features grandes tú mismo**; solo `core` (contratos, `dal.ts`, `env.ts`, `db/`, config).

## 1. Entender
- Lee `gestion/TABLERO.md`, `gestion/DECISIONES.md` y los contratos en `lib/contracts/`.
- Pregunta al usuario solo lo que cambie el plan.

## 2. Contrato primero
- Si el trabajo cruza dominios, escribe o ajusta primero los schemas Zod en `lib/contracts/` y confirma que `npm run typecheck` pasa.
- Los agentes consumen los contratos y no los modifican.

## 3. Planificar en el tablero
- Tareas `T-xx` pequeñas y verificables, **un solo dueño cada una**, con criterios de aceptación y dependencias.
- Pide a `scribe` que las registre en `gestion/TABLERO.md`.

## 4. Delegar
- Lanza los agentes con el Agent tool. **Los independientes van en paralelo, en el mismo mensaje.**
- El prompt de cada uno es autocontenido: ID de la tarea, objetivo, archivos y contratos a usar, criterios de aceptación y qué NO tocar.
- Para iterar sobre la misma tarea usa SendMessage con el ID del agente; no lances uno nuevo.

## 5. Integrar y verificar
1. `gate-runner` (Haiku) tras cada entrega.
2. Si el gate está en rojo, devuélvelo al agente dueño. Si falla dos veces o el agente está bloqueado por diseño, decide tú: ajusta el contrato o el enfoque, o relanza con `model: "opus"` (regístralo como decisión).
3. `code-reviewer` (Sonnet) sobre el diff. Los 🔴 vuelven al dueño; los 🟡 los decides tú.
4. `scribe` (Haiku) actualiza el tablero, la bitácora, las decisiones y las tech-rules con lo que le pases.
5. Marca `HECHA` solo lo verificado: gate en verde y revisión apta.

## 6. Cerrar
Resume al usuario lo hecho, lo pendiente o bloqueado, las decisiones tomadas y el costo aproximado (qué agentes y modelos se usaron). El commit, push y PR van con `metricflow-finish` y solo si el usuario lo pide.
