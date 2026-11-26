# Decisiones

Formato: `## AAAA-MM-DD · Título` → **Decisión**, **Por qué**, **Descartado**.

## 2026-11-26 · Stack base
**Decisión:** Next.js 16 + Supabase (Postgres + Auth) + Drizzle + Vercel; Claude API directa.
**Por qué:** un solo proveedor para base de datos y login; Postgres estándar con Drizzle, sin quedar atados a Supabase.
**Descartado:** Neon + Auth.js, porque son dos piezas que mantener para el mismo resultado.

## 2026-11-26 · GA4 sin claves JSON
**Decisión:** service account con Workload Identity Federation vía Vercel OIDC.
**Por qué:** no hay credenciales de larga vida que filtrar.
**Descartado:** clave JSON en variables de entorno.

## 2026-11-26 · Secretos de clientes en Supabase Vault
**Decisión:** las API keys de Algolia se guardan en Vault; la tabla solo guarda `secret_id`.
**Por qué:** no escribimos código criptográfico propio.
**Descartado:** AES-GCM propio con `ENCRYPTION_KEY`.

## 2026-11-26 · Motor de reglas determinístico antes de la IA
**Decisión:** las preguntas de sí/no se responden en código TS (`lib/rules`); la IA solo clasifica y redacta.
**Por qué:** ahorra tokens, da resultados reproducibles y testeables, y reduce el riesgo de cifras inventadas.
**Descartado:** expresiones en texto (jexl), por el riesgo de inyección y porque no están tipadas. json-logic queda como opción si alguien que no programa necesita crear reglas.

## 2026-11-26 · Jerarquía de modelos
**Decisión:** en el producto, reglas (costo 0) → Haiku (clasificador) → Opus (reporte con entrada compacta). En desarrollo, orquestador Opus → especialistas Sonnet → tareas mecánicas Haiku.
**Por qué:** lo caro solo donde aporta criterio.
**Descartado:** un único modelo para todo.

## 2026-11-26 · Contratos en código
**Decisión:** los contratos entre módulos son schemas Zod en `lib/contracts/`.
**Por qué:** `tsc` detecta la deriva, cosa que un markdown (como `CONTRATOS-API.md` de OfiBites) no hace.

## 2026-11-26 · Nombre
**Decisión:** el proyecto se llama **MetricFlow**. La carpeta local sigue siendo `campy`.
