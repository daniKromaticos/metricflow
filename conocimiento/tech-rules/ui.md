# Tech rules: ui

Una línea por lección no obvia. Formato: `- AAAA-MM-DD · lección (contexto breve)`.
- 2026-11-26 · shadcn actual instala el paquete `cn` (de shadcn-ui) en lugar de clsx + tailwind-merge, y globals.css importa `shadcn/tailwind.css`: el CLI `shadcn` debe estar instalado como devDependency (scaffold T-01)
- 2026-11-26 · Con cacheComponents, lo que queda fuera del <Suspense> entra en el static shell: todo dato sensible se renderiza dentro del Suspense, después de await requireUser(). Cada página llama requireUser() por sí misma; el layout no protege a sus páginas (T-04)
- 2026-12-04 · RSC: un Server Component no puede importar VALORES (objetos, constantes) de un módulo "use client", solo componentes; Vitest no lo detecta. Las constantes compartidas van en un módulo sin directiva
