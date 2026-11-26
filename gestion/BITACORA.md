# Bitácora

Formato: `AAAA-MM-DD · T-xx · agente · qué se hizo`

- 2026-11-26 · T-00 · orquestador · Fase 0: agentes (8), skills (4), settings, gestion/, conocimiento/ y CLAUDE.md
- 2026-11-26 · T-01 · orquestador · Scaffold Next.js 16.4 + TS estricto (noUncheckedIndexedAccess) + Tailwind 4 + shadcn (button, card) + ESLint --max-warnings=0 + Vitest + Prettier + scripts del gate. Gate verde.
- 2026-11-26 · T-00, T-01 · orquestador · Cierre en rama chore/scaffold: commits ff35315 (equipo de agentes) y a7994d7 (scaffold). Sin push ni PR: el repo aún no tiene remoto.
- 2026-11-26 · T-02 · orquestador · Validación Zod del entorno: lib/env.ts (servidor, server-only), lib/env-public.ts (NEXT_PUBLIC_*), validación al arrancar vía instrumentation.ts, mensajes en español sin valores, 16 tests. Revisado por code-reviewer (sin blockers; sugerencias aplicadas). También .gitattributes (eol=lf). Rama chore/env.
- 2026-11-26 · — · orquestador · Ramas main y dev creadas en ff35315 (T-00); main es la rama por defecto. PRs #1 (T-01, T-02), #2 (flujo de ramas) y #3 (dev → main) mergeados.
- 2026-11-26 · T-05 · orquestador · CI de GitHub Actions (.github/workflows/ci.yml), job gate en Node 24, verde en el PR #4. La protección de ramas queda bloqueada por el plan de GitHub (T-07).
- 2026-11-26 · T-03 · orquestador · Drizzle + schema (clients, data_sources, reports, client_rule_settings) + migraciones 0000 y 0001. Dos rondas de code-reviewer: arreglado un CHECK que aceptaba config sin kind (NULL pasa), REVOKE a anon/authenticated, trigger de Vault, UNIQUE en secret_id, pool acotado y DIRECT_URL para migrar. 48 tests. Rama feat/db.
- 2026-11-26 · T-08 · usuario + orquestador · Conexión con Supabase probada (npm run db:probar, scripts/probar-conexion.mjs). Migraciones aplicadas con npm run db:migrate y verificadas en la base real, incluido el trigger de Vault (prueba revertida).
