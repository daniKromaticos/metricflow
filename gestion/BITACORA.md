# Bitácora

Formato: `AAAA-MM-DD · T-xx · agente · qué se hizo`

- 2026-11-26 · T-00 · orquestador · Fase 0: agentes (8), skills (4), settings, gestion/, conocimiento/ y CLAUDE.md
- 2026-11-26 · T-01 · orquestador · Scaffold Next.js 16.4 + TS estricto (noUncheckedIndexedAccess) + Tailwind 4 + shadcn (button, card) + ESLint --max-warnings=0 + Vitest + Prettier + scripts del gate. Gate verde.
- 2026-11-26 · T-00, T-01 · orquestador · Cierre en rama chore/scaffold: commits ff35315 (equipo de agentes) y a7994d7 (scaffold). Sin push ni PR: el repo aún no tiene remoto.
- 2026-11-26 · T-02 · orquestador · Validación Zod del entorno: lib/env.ts (servidor, server-only), lib/env-public.ts (NEXT_PUBLIC_*), validación al arrancar vía instrumentation.ts, mensajes en español sin valores, 16 tests. Revisado por code-reviewer (sin blockers; sugerencias aplicadas). También .gitattributes (eol=lf). Rama chore/env.
