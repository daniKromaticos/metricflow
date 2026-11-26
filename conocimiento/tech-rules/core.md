# Tech rules: core

Una línea por lección no obvia. Formato: `- AAAA-MM-DD · lección (contexto breve)`.
- 2026-11-26 · `typecheck` corre `next typegen` antes de `tsc` porque los tipos globales LayoutProps/PageProps salen de .next/types (scaffold T-01)
- 2026-11-26 · En Zod 4, un superRefine sobre un objeto no corre si el objeto ya tiene issues: las validaciones cruzadas van aparte para reportar todo junto (lib/env.ts)
- 2026-11-26 · server-only lanza fuera del bundler de Next: en Vitest se aliasa a test/server-only-vacio.ts (vitest.config.mts)
- 2026-11-26 · La regla deny Read(./.env.*) también bloquea escribir .env.example: lo crea el usuario
- 2026-11-26 · La protección de ramas y los rulesets de GitHub no funcionan en repos privados de cuentas personales gratis (403 "Upgrade to GitHub Pro"): hace falta Pro o una org con Team
- 2026-11-26 · El merge de dev → main crea un merge commit que solo existe en main: dev queda "detrás" de main por ese commit, y es normal
