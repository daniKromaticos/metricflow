# Tablero

## Objetivo actual
Fase 2: tablero por cliente (SEO, GA4, Trends, GEO) maquetado con la fuente demo; conexión real de GA4 en curso (T-11d).

## Tareas

| ID | Fase | Tarea | Dueño | Estado | Depende de | Notas |
|---|---|---|---|---|---|---|
| T-00 | 0 | Equipo de agentes: `.claude/`, `gestion/`, `conocimiento/`, `CLAUDE.md` | orquestador | HECHA | | |
| T-01 | 1 | Scaffold Next.js 16 + TS estricto + Tailwind + shadcn + ESLint + Vitest + scripts del gate | orquestador | HECHA | T-00 | Rama chore/scaffold. Next 16.4.6, Tailwind 4, shadcn (base-nova), Vitest 4, Prettier. Gate verde. |
| T-02 | 1 | `lib/env.ts` con validación Zod + `.env.example` | orquestador | HECHA | T-01 | Rama chore/env. lib/env.ts (server-only) + lib/env-public.ts + instrumentation.ts + .env.example. Gate verde. |
| T-03 | 1 | Drizzle + schema inicial (`clients`, `data_sources`, `reports`, `client_rule_settings`) + migración con RLS | orquestador | HECHA | T-02 | Rama feat/db. db/schema.ts + migraciones 0000_inicial (tablas, RLS, checks) y 0001_seguridad (REVOKE a anon/authenticated, trigger que borra secretos de Vault). 48 tests con PGlite. |
| T-04 | 1 | Supabase Auth (email + contraseña, solo por invitación) + `proxy.ts` + `lib/dal.ts` (`requireUser` + allowlist) + `/login` | ui-dev | HECHA | T-02 | Rama feat/auth. Login con email y contraseña funcionando; los usuarios se crean desde el dashboard de Supabase (Users → Add user, con contraseña y Auto Confirm). Invitación y cambio de contraseña por correo NO funcionan aún: ver T-04c. |
| T-05 | 1 | CI de GitHub Actions (lint, typecheck, test, build) | orquestador | HECHA | T-01 | Rama chore/ci, PR #4. Job `gate` en Node 24; verde en 44s. |
| T-06 | 1 | Contratos iniciales en `lib/contracts/` (Ga4Snapshot, AlgoliaSnapshot, Metrics, RuleResult, Report) | orquestador | EN CURSO | T-01 | Contrato GA4 hecho (lib/contracts/ga4.ts, rama feat/ga4). Faltan AlgoliaSnapshot, Metrics, RuleResult y Report: se escriben al empezar T-20, T-30 y T-41. Contratos nuevos: search-console.ts, trends.ts, geo.ts, tablero.ts; GA4 ampliado (tiempoInteraccionSeg, paginas). Commits 583caf6 y eca4ae4. |
| T-07 | 1 | Proteger main y dev (PR obligatorio + check `gate`) | orquestador | BLOQUEADA | T-05 | Requiere GitHub Pro (repo privado de cuenta personal: la API responde 403) |
| T-08 | 1 | Aplicar migraciones en Supabase (`npm run db:migrate` con DIRECT_URL) y verificar el trigger de Vault: crear secreto → crear data_source algolia → borrarla → el secreto desaparece | usuario | HECHA | T-03 | Migraciones 0000 y 0001 aplicadas en Supabase. Verificado: 4 tablas con RLS, 0 políticas, 0 grants a anon/authenticated, trigger de Vault probado end-to-end con rollback, Data API con publishable key → 401 (42501). |
| T-09 | 1 | Bloquear el alta de cuentas ajenas en auth.users (hook Before User Created con la allowlist, o desactivar signups tras dar de alta al equipo) | orquestador | HECHA | T-04 | Resuelto por diseño: registro público desactivado en Supabase (solo por invitación). Lo verifica `npm run db:probar`. |
| T-04b | 1 | Antes de producción: SMTP propio en Supabase, CAPTCHA (Turnstile) en login y recuperación, y límite de intentos propio por IP real + email | orquestador | PENDIENTE | T-04 | Los rate limits de Supabase se aplican a la IP del servidor (todas las peticiones salen de Vercel): un atacante puede bloquear al equipo o probar contraseñas. El SMTP por defecto tiene cuota muy baja |
| T-04c | 1 | DEUDA TÉCNICA: invitación y recuperación de contraseña por correo no funcionan | orquestador | PENDIENTE | T-04 | Los correos salen con el enlace por defecto de Supabase (flujo implícito, tokens en #access_token) en vez de /confirmar?token_hash=…: revisar que las plantillas Invite user y Reset password estén guardadas y probar de nuevo. El código de /confirmar y /nueva-contrasena está hecho y testeado; falta el flujo real. Mitigación aplicada: /login borra el token del fragmento de la URL. Mientras tanto, altas por el dashboard |
| T-10 | 2 | Fuente demo + seed del cliente de ejemplo | sources-dev | HECHA | T-03, T-06 | Rama feat/maqueta-tablero. Fuente demo determinista para GA4, Search Console, Trends y GEO (escenario beco) + script db:seed-demo (cliente 'BECO (demo)'). Commit 0c1d2a0. |
| T-11 | 2 | Fuente GA4: credenciales (WIF en Vercel, gcloud ADC + impersonación en local), listar propiedades, consulta diaria y sincronización a ga4_daily | sources-dev | EN CURSO | T-06 | Rama feat/ga4. Subtareas T-11a..T-11d. |
| T-11a | 2 | Migración 0002: tabla ga4_daily (cliente × día × canal × campaña) + data_sources.last_synced_at/last_sync_error | orquestador | HECHA | T-03 | Rama feat/ga4. Tests PGlite en verde |
| T-11b | 2 | lib/sources/ga4.ts + google-credenciales.ts: listar propiedades (Admin API) y consulta diaria (Data API) validada con Ga4Snapshot | sources-dev | HECHA | T-06, T-11a | Rama feat/ga4. Listado de propiedades y consulta diaria validada con Ga4Snapshot (agrupa duplicadas de "(other)", error si se trunca la paginación). Librerías: @google-analytics/data 7.3, admin 10.2, google-auth-library 11.3. Sin probar contra Google real (T-11d). |
| T-11c | 2 | lib/sources/ga4-sync.ts + Server Actions: sincronización (90 días la primera vez, solape de 3 días) en una transacción; script npm run ga4:probar | sources-dev | HECHA | T-11b | Rama feat/ga4. Sync: red fuera de transacción; escritura en transacción corta con advisory lock por cliente + SELECT FOR UPDATE; lastSyncedAt con greatest(); una sync vieja no pisa a una más nueva. Server Actions devuelven {ok, mensaje}. Script npm run ga4:probar. 211 tests. |
| T-11d | 2 | Configurar GCP: APIs Data y Admin, service account, permiso de impersonación, gcloud ADC local y acceso Lector en cada propiedad GA4 | usuario | PENDIENTE | | Requiere Node ≥22 en local |
| T-11e | 2 | Pantalla de conexión GA4 por cliente (elegir propiedad, botón sincronizar, estado y último error) | ui-dev | PENDIENTE | T-11c, T-12 | Al cambiar la propiedad de un cliente: borrar sus filas de ga4_daily y poner lastSyncedAt = null (si no, se mezcla el histórico de dos propiedades). |
| T-11f | 2 | GA4 real con tiempo de interacción y páginas más visitadas (contrato ampliado) + migración 0003 (ga4_daily.engagement_seconds) | sources-dev | EN CURSO | T-11c | Las páginas aún no se guardan en BD (ver T-11g). Contrato y migración 0003 (583caf6) y consulta GA4 (0c1d2a0) hechos; falta probar contra Google real (T-11d) y guardar páginas (T-11g). |
| T-11g | 2 | Decidir y crear el almacenamiento de páginas de GA4 (granularidad por periodo) | orquestador | PENDIENTE | T-11f | |
| T-12 | 2 | Tablero del cliente /clientes/[slug]: 1 Resumen SEO & GEO · 2 Posicionamiento en Google · 3 Tráfico web · 4 Tendencias · 5 GEO, más /clientes | ui-dev | HECHA | T-04, T-10 | Rama feat/maqueta-tablero. Maqueta con datos demo; la UI solo pinta TableroCliente (lib/contracts/tablero.ts). Commit 5abe84b. Falta integrar datos reales: T-12b. |
| T-12b | 2 | Integrar lib/tablero.ts (cliente por slug → fuentes o demo → construirTablero) | orquestador | PENDIENTE | T-10, T-30a | |
| T-13 | 2 | Fuente Search Console real (searchanalytics.query con la misma service account) + tabla + sync | sources-dev | PENDIENTE | T-11d | Añadir la service account como usuario en cada propiedad de Search Console |
| T-14 | 2 | Fuente Google Trends real | orquestador | BLOQUEADA | | Google no tiene API pública estable (la oficial está en alfa con acceso restringido); decidir proveedor |
| T-15 | 2 | Fuente GEO real (ChatGPT, Gemini, Perplexity, Copilot) | orquestador | BLOQUEADA | | Falta elegir el sistema de monitoreo GEO; el contrato geo.ts es genérico |
| T-20 | 3 | Fuente Algolia con key en Vault | sources-dev | PENDIENTE | T-06 | |
| T-21 | 3 | Pestaña "Búsquedas" + formulario de conexión | ui-dev | PENDIENTE | T-20 | |
| T-30 | 4 | Métricas derivadas + catálogo inicial (~10 reglas) + tests | rules-dev | PENDIENTE | T-06 | |
| T-30a | 4 | lib/rules/tablero.ts: construirTablero() (periodos, KPI con variación, series mensuales, rankings) | rules-dev | HECHA | T-06 | Rama feat/maqueta-tablero, commit f7e07b0. Determinista, sin IA. |
| T-31 | 4 | Umbrales por cliente + panel de alertas | ui-dev | PENDIENTE | T-30 | |
| T-40 | 5 | Clasificador (Haiku) de términos sin resultados | ai-dev | PENDIENTE | T-20 | Interfaz `Classifier` (Jev en el futuro) |
| T-41 | 5 | Reporte (Opus) + verificación por `rule_id` + control de costo | ai-dev | PENDIENTE | T-30 | |
| T-42 | 5 | Pantalla de reporte + historial | ui-dev | PENDIENTE | T-41 | |
| T-50 | 6 | Deploy en Vercel + README de setup (GCP WIF, Supabase, Algolia, Anthropic) | orquestador | PENDIENTE | T-42 | |
