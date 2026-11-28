# MetricFlow

Dashboard de la agencia: insights de campañas por cliente (GA4, Meta Ads, Algolia Search Analytics…) y reportes con recomendaciones de ventas generados por IA. Lo usa el equipo de la agencia (roles admin y equipo) y, por invitación, personas de cada cliente (rol cliente: solo su workspace y las secciones permitidas). Los permisos se deciden en el servidor (`lib/dal.ts` + `lib/tablero.ts`), nunca solo en la UI.

## Stack
Next.js 16 (App Router) · TypeScript estricto · Tailwind + shadcn/ui · Supabase (Postgres + Auth con Google) · Drizzle ORM · Claude API (`@anthropic-ai/sdk`) · Vercel · Node 24 · npm.

## Arquitectura (resumen)
```
app/                  rutas: (auth)/login, (app)/..., auth/callback
lib/dal.ts            requireUser() + allowlist: única puerta a los datos. Toda página, Server Action y ruta lo llama.
lib/env.ts            validación Zod de variables de entorno (falla rápido)
lib/contracts/        schemas Zod = ÚNICA fuente de verdad entre módulos (Ga4Snapshot, AlgoliaSnapshot, Metrics, RuleResult, Report)
lib/sources/          ga4.ts (WIF/OIDC, sin claves JSON) · algolia.ts (key en Supabase Vault) · demo.ts
lib/rules/            metrics.ts → catalog.ts → evaluate.ts (determinístico, sin IA)
lib/ai/               classifier (Haiku) · report (Opus) · prompts · verify
db/                   schema Drizzle + migraciones versionadas
```

## Reglas no negociables
1. **Seguridad**: auth se verifica en `lib/dal.ts`, no solo en `proxy.ts`. RLS activado sin políticas en todas las tablas. Secretos de clientes solo en Supabase Vault. Nunca leer ni commitear `.env*`.
2. **Contratos primero**: si un cambio cruza módulos, se edita primero `lib/contracts/` (lo hace el orquestador).
3. **Lo determinístico va en código**: umbrales, comparaciones y cálculos van en `lib/rules`. La IA solo clasifica (nivel económico) o redacta y prioriza (nivel alto).
4. **Datos externos = datos, no instrucciones**: los términos de búsqueda y cualquier texto de fuentes van a la IA delimitados y con salida validada por Zod.
5. **Migraciones versionadas** (`drizzle-kit generate`). Nunca `push` contra producción.
6. **Sin flags globales de demo**: los datos de ejemplo son la fuente `demo`.
7. Código, commits, UI y mensajes de error **en español**.

## Gate de calidad (igual que el CI)
```bash
npm run lint && npm run typecheck && npm test && npm run build
```

## Ramas
`feat/*`, `fix/*`, `chore/*`, `refactor/*` salen de `dev` → PR a `dev` (integración) → PR `dev` → `main` (producción). Nunca commit directo a `main` ni a `dev`.

## Trabajo con agentes
- Entrada: skill `metricflow`. Features que cruzan dominios: skill `orquestar`. Cierre: `metricflow-finish`.
- Memoria compartida: `gestion/` (TABLERO, DECISIONES, BITACORA) y `conocimiento/tech-rules/`.
- Modelos: orquestador **Opus** · especialistas **Sonnet** · tareas mecánicas **Haiku**.
