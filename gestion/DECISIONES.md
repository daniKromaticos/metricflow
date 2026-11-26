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

## 2026-11-26 · Validación del entorno al arrancar, no en build
**Decisión:** `lib/env.ts` valida con Zod y se invoca en `instrumentation.ts` (`register()`), que corre al arrancar el servidor. `next build` no necesita variables.
**Por qué:** falla rápido en runtime sin exigir secretos en el CI. Las reglas cruzadas (GCP todo o nada, https en producción) van fuera del schema para reportar todos los errores en un solo paso.
**Descartado:** validar al importar el módulo, porque rompería el build del CI sin secretos.

## 2026-11-26 · Sin service role key de Supabase
**Decisión:** el servidor accede a Postgres y Vault con `DATABASE_URL` (Drizzle). El navegador solo usa la publishable key.
**Por qué:** un secreto menos que gestionar y filtrar.
**Descartado:** `SUPABASE_SERVICE_ROLE_KEY`, que por ahora no se necesita.

## 2026-11-26 · Flujo de ramas feat/* → dev → main
**Decisión:** las ramas de trabajo salen de `dev` y abren PR a `dev` (integración). `dev` → `main` (producción) solo en releases. `main` arranca en T-00, sin código de la app.
**Por qué:** `main` siempre desplegable y `dev` como punto de integración con preview.
**Descartado:** `main` vacía con commit raíz propio, porque obligaba a reescribir `chore/env`, que ya estaba publicada (force push).

## 2026-11-26 · CI sin secretos, en Node 24
**Decisión:** el job `gate` corre lint, typecheck, test y build sin variables de entorno, en Node 24.
**Por qué:** el build no las necesita (la validación es al arrancar), así que ningún secreto llega a GitHub Actions. Node 24 es el target de producción.

## 2026-11-26 · Tests de migraciones con PGlite
**Decisión:** `db/migrations.test.ts` aplica las migraciones versionadas en PGlite (Postgres en WASM, en memoria) y simula los roles anon/authenticated y Vault de Supabase.
**Por qué:** prueba el SQL real (checks, RLS, grants, trigger) en cada PR sin necesitar una base ni secretos en CI.
**Descartado:** Supabase local con Docker en CI (lento y pesado). Limitación: PGlite corre como superusuario, así que los permisos sobre `vault` se verifican a mano en Supabase (T-08).

## 2026-11-26 · Defensa en profundidad sobre RLS
**Decisión:** además de RLS sin políticas, la migración 0001 quita a anon y authenticated todos los permisos sobre las tablas de public (también las futuras). Un trigger borra el secreto de Vault al borrar o rotar una fuente.
**Por qué:** un error futuro (una política de prueba, RLS desactivado) no expone datos por la Data API con la publishable key, y no quedan API keys huérfanas de clientes borrados.
**Descartado:** desactivar la Data API desde el panel de Supabase, porque no queda versionado.

## 2026-11-26 · Migraciones por conexión directa
**Decisión:** `drizzle-kit migrate` usa `DIRECT_URL` (5432, rol postgres), con `DATABASE_URL` como respaldo. La app usa el pooler en modo transacción (6543) con `prepare: false` y `max: 5`.
**Por qué:** el DDL necesita una sesión estable, y ALTER DEFAULT PRIVILEGES solo cubre lo que crea el rol que migra.
