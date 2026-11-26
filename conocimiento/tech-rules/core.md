# Tech rules: core

Una línea por lección no obvia. Formato: `- AAAA-MM-DD · lección (contexto breve)`.
- 2026-11-26 · `typecheck` corre `next typegen` antes de `tsc` porque los tipos globales LayoutProps/PageProps salen de .next/types (scaffold T-01)
- 2026-11-26 · En Zod 4, un superRefine sobre un objeto no corre si el objeto ya tiene issues: las validaciones cruzadas van aparte para reportar todo junto (lib/env.ts)
- 2026-11-26 · server-only lanza fuera del bundler de Next: en Vitest se aliasa a test/server-only-vacio.ts (vitest.config.mts)
- 2026-11-26 · La regla deny Read(./.env.*) también bloquea escribir .env.example: lo crea el usuario
- 2026-11-26 · La protección de ramas y los rulesets de GitHub no funcionan en repos privados de cuentas personales gratis (403 "Upgrade to GitHub Pro"): hace falta Pro o una org con Team
- 2026-11-26 · El merge de dev → main crea un merge commit que solo existe en main: dev queda "detrás" de main por ese commit, y es normal
- 2026-11-26 · Un CHECK que evalúa a NULL pasa: `config->>'kind' = kind` acepta configs sin `kind`. Envolver en coalesce(..., false) (db/schema.ts)
- 2026-11-26 · `.enableRLS()` de Drizzle devuelve un tipo Omit<...> que no es asignable a PgTable; en tests se filtra con is(x, PgTable) y se castea (db/schema.test.ts)
- 2026-11-26 · El EXECUTE de las funciones viene del rol PUBLIC: revocarlo a anon/authenticated no sirve. Cada función de public hace REVOKE ... FROM PUBLIC (0001_seguridad.sql)
- 2026-11-26 · Para conservar una migración custom al regenerar la 0000, hay que respaldarla antes de borrar db/migrations y restaurarla después de `generate --custom`
- 2026-11-26 · Con el REVOKE de la 0001, la Data API de Supabase responde 401 (42501, permission denied) antes de evaluar RLS: si algún día responde 200 con [] es que volvieron los grants
- 2026-11-26 · En Supabase, la URL del Session pooler (5432) también sirve como DATABASE_URL y conecta, pero la app debe usar el Transaction pooler (6543); el 5432 va en DIRECT_URL
