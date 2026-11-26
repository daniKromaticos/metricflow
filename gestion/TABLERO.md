# Tablero

## Objetivo actual
Fase 1: base del proyecto (scaffold, env, auth, DB, CI).

## Tareas

| ID | Fase | Tarea | Dueño | Estado | Depende de | Notas |
|---|---|---|---|---|---|---|
| T-00 | 0 | Equipo de agentes: `.claude/`, `gestion/`, `conocimiento/`, `CLAUDE.md` | orquestador | HECHA | | |
| T-01 | 1 | Scaffold Next.js 16 + TS estricto + Tailwind + shadcn + ESLint + Vitest + scripts del gate | orquestador | HECHA | T-00 | Rama chore/scaffold. Next 16.4.6, Tailwind 4, shadcn (base-nova), Vitest 4, Prettier. Gate verde. |
| T-02 | 1 | `lib/env.ts` con validación Zod + `.env.example` | orquestador | HECHA | T-01 | Rama chore/env. lib/env.ts (server-only) + lib/env-public.ts + instrumentation.ts + .env.example. Gate verde. |
| T-03 | 1 | Drizzle + schema inicial (`clients`, `data_sources`, `reports`, `client_rule_settings`) + migración con RLS | orquestador | HECHA | T-02 | Rama feat/db. db/schema.ts + migraciones 0000_inicial (tablas, RLS, checks) y 0001_seguridad (REVOKE a anon/authenticated, trigger que borra secretos de Vault). 48 tests con PGlite. |
| T-04 | 1 | Supabase Auth (Google) + `proxy.ts` + `lib/dal.ts` (`requireUser` + allowlist) + `/login` | ui-dev | PENDIENTE | T-02 | Requiere proveedor Google en Supabase |
| T-05 | 1 | CI de GitHub Actions (lint, typecheck, test, build) | orquestador | HECHA | T-01 | Rama chore/ci, PR #4. Job `gate` en Node 24; verde en 44s. |
| T-06 | 1 | Contratos iniciales en `lib/contracts/` (Ga4Snapshot, AlgoliaSnapshot, Metrics, RuleResult, Report) | orquestador | PENDIENTE | T-01 | Contrato primero |
| T-07 | 1 | Proteger main y dev (PR obligatorio + check `gate`) | orquestador | BLOQUEADA | T-05 | Requiere GitHub Pro (repo privado de cuenta personal: la API responde 403) |
| T-08 | 1 | Aplicar migraciones en Supabase (`npm run db:migrate` con DIRECT_URL) y verificar el trigger de Vault: crear secreto → crear data_source algolia → borrarla → el secreto desaparece | usuario | HECHA | T-03 | Migraciones 0000 y 0001 aplicadas en Supabase. Verificado: 4 tablas con RLS, 0 políticas, 0 grants a anon/authenticated, trigger de Vault probado end-to-end con rollback, Data API con publishable key → 401 (42501). |
| T-10 | 2 | Fuente demo + seed del cliente de ejemplo | sources-dev | PENDIENTE | T-03, T-06 | |
| T-11 | 2 | Fuente GA4 vía WIF + listado de propiedades + caché | sources-dev | PENDIENTE | T-06 | Requiere GCP + Vercel |
| T-12 | 2 | Vista general + dashboard "Tráfico y ventas" | ui-dev | PENDIENTE | T-04, T-10 | |
| T-20 | 3 | Fuente Algolia con key en Vault | sources-dev | PENDIENTE | T-06 | |
| T-21 | 3 | Pestaña "Búsquedas" + formulario de conexión | ui-dev | PENDIENTE | T-20 | |
| T-30 | 4 | Métricas derivadas + catálogo inicial (~10 reglas) + tests | rules-dev | PENDIENTE | T-06 | |
| T-31 | 4 | Umbrales por cliente + panel de alertas | ui-dev | PENDIENTE | T-30 | |
| T-40 | 5 | Clasificador (Haiku) de términos sin resultados | ai-dev | PENDIENTE | T-20 | Interfaz `Classifier` (Jev en el futuro) |
| T-41 | 5 | Reporte (Opus) + verificación por `rule_id` + control de costo | ai-dev | PENDIENTE | T-30 | |
| T-42 | 5 | Pantalla de reporte + historial | ui-dev | PENDIENTE | T-41 | |
| T-50 | 6 | Deploy en Vercel + README de setup (GCP WIF, Supabase, Algolia, Anthropic) | orquestador | PENDIENTE | T-42 | |
