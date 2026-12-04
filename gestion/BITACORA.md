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
- 2026-11-26 · T-03, T-08 · orquestador · Cierre de feat/db: commits a67f59f (schema y migraciones), 1fb344c (script db:probar), 06958d7 (memoria) y .env.example con DIRECT_URL. PR #6 a dev.
- 2026-11-26 · T-04 · orquestador + ui-dev · Login con Google (Supabase Auth, PKCE): lib/dal.ts (requireUser), proxy.ts, /auth/callback, /auth/salir, pantalla de login y cabecera. code-reviewer: endurecido el chequeo de proveedor (solo Google + amr oauth, contra el linking), rutaSegura rechaza "//" tras normalizar, no-store en redirecciones con cookies, /auth/salir cierra sesiones no autorizadas. 103 tests. Rama feat/auth.
- 2026-11-26 · T-04 · orquestador + ui-dev · Cambio de diseño: login con email y contraseña (solo por invitación) en lugar de Google. Nuevas rutas /auth/confirm, /recuperar-contrasena, /nueva-contrasena; eliminado /auth/callback. db:probar verifica la configuración de Supabase. 127 tests.
- 2026-11-26 · T-04 · orquestador · Endurecido el login con contraseña tras dos revisiones: reautenticación por enlace reciente (amr con lista blanca), cierre de otras sesiones, canje del enlace por POST en /confirmar, recuperación en after() (sin fuga por tiempo), Referrer-Policy/X-Frame-Options/nosniff. 151 tests. Nueva T-04b (rate limit, CAPTCHA, SMTP).
- 2026-11-26 · T-04 · usuario + orquestador · Login con contraseña verificado con un usuario creado desde el dashboard. Invitación y recuperación por correo fallan (llegan con el enlace implícito por defecto de Supabase): registrado como deuda técnica T-04c. /login ahora borra tokens del fragmento de la URL.
- 2026-11-26 · T-04 · orquestador · Cierre de feat/auth: commits c6eb382, fcc7eac y 6ab072d; PR #7 a dev con CI en verde.
- 2026-11-26 · T-06, T-11a · orquestador · Contrato lib/contracts/ga4.ts y migración 0002 (ga4_daily). Delegada la fuente GA4 a sources-dev (T-11b, T-11c). Rama feat/ga4.
- 2026-11-26 · T-11b, T-11c · sources-dev + orquestador · Fuente GA4 y sync a ga4_daily tras dos rondas de code-reviewer: concurrencia, duplicados (other), logs sin tokens. 211 tests.
- 2026-11-26 · T-11 · orquestador · Cierre de feat/ga4: commits 4055817, 575daf8 y 14a2f40; PR #8 a dev. PR #7 (auth) ya mergeado.
- 2026-11-26 · T-06, T-12 · orquestador · Contratos search-console, trends, geo, tablero y GA4 ampliado; migración 0003. Lanzados en paralelo sources-dev (demo + T-11f), rules-dev (construirTablero) y ui-dev (tablero). Rama feat/maqueta-tablero sobre feat/ga4.
- 2026-11-26 · T-06, T-10, T-11f, T-12, T-30a · orquestador · Cierre de feat/maqueta-tablero: commits 583caf6, eca4ae4, 0c1d2a0, f7e07b0 y 5abe84b, más el commit de docs; gate en verde (288 tests). PR #9 a dev (depende de #8).
- 2026-11-27 · T-11d · usuario · GCP configurado (service account metricflow-ga4, ADC con impersonación, Lector en 548656510). ga4:probar OK: 94 filas, 754 sesiones.
- 2026-11-27 · T-11b · orquestador · lib/sources/ga4.ts: autoPaginate:false en listAccountSummariesAsync (quita AutopaginateTrueWarning).
- 2026-11-27 · T-12b · orquestador + sources-dev + rules-dev · Contrato Ga4Rango, migración 0004, sync de 13 meses, reglas con usuarios exactos, tablero integrado; revisión: 2 blockers y 8 endurecimientos.
- 2026-11-27 · T-11e, T-12b · orquestador · Rama feat/conexion-ga4, commits 2488f9a y eab51e3, PR #10 a dev. Incluye fix de ingresos negativos (migración 0005).
2026-11-27 · T-60 · orquestador · Contrato meta-ads.ts, SeccionAnuncios en tablero.ts, migración 0006 (enum meta_ads, meta_ads_daily, meta_ads_alcance), META_SYSTEM_USER_TOKEN en lib/env.ts.
- 2026-11-27 · T-70 · orquestador · Roles de acceso: acceso.ts, tabla usuarios (0007), DAL por request, tablero recortado en servidor. CLAUDE.md: ya no solo interno.
- 2026-11-27 · T-71, T-72 · ui-dev · Permisos en UI (404 por sección, navegación por rol, cartera de cliente redirige), panel /admin/usuarios con menú ⋯ y toasts (sonner), enlace de acceso copiable sin SMTP. Revisión de seguridad: sin blockers; 3 endurecimientos aplicados (email confirmado en auth.users, vinculación solo de cuentas confirmadas y solo email, sin deleteUser de cuentas previas).
- 2026-11-27 · T-70 · orquestador · Caché 'use cache' del tablero completo por cliente (recorte por usuario fuera de la caché, updateTag al sincronizar/conectar), staleTimes.dynamic 30 s, cartera en un solo Suspense, scrollbar-gutter estable.
- 2026-11-27 · T-70, T-71, T-72 · orquestador · Rama feat/administracion, commits 7029d27 y 4ace9ee, PR #11 contra feat/meta-ads (apilado).
- 2026-11-27 · T-70 · orquestador · Quitado 'use cache' del tablero (consultas colgadas en ClientRead → 57014) y staleTimes; refresh() en las Server Actions que cambian datos; reintento de la lectura del DAL ante errores de conexión; suppressHydrationWarning en html/body por extensiones del navegador.
- 2026-11-28 · — · orquestador · feat/branding (PR #12 sobre #11): 0b1c8ed marca, logos, migración 0008, pooler, reintento DAL; ae098c9 última conexión, navbar, menú de cuenta.
2026-11-28 · — · orquestador · Rama feat/toasts-minimalistas, commit 897e1cb: toasts sonner unstyled con tokens de marca (color solo en icono, sin richColors), PR #16 a dev.
2026-11-28 · T-12c · orquestador · Rama fix/invitacion-y-zona-horaria, PR #18: ede0b5e desbloquea la cuenta de Auth al volver a invitar; 592f9c9 periodo en zona de la agencia (America/Caracas).
- 2026-11-29 · T-30 · rules-dev · Contratos, 12 reglas y revisión con 2 blockers corregidos en feat/reglas; gate verde, 764 tests.
- 2026-11-30 · T-30 · orquestador · Rama feat/reglas, PR #19 a dev: 81fa24e métricas, catálogo de 12 reglas, evaluación y KPI sinDato; 9c3238f docs. Gate verde (764 tests).
- 2026-11-30 · T-63 · usuario · Meta configurada: token del usuario del sistema y cuenta publicitaria de Beco asignada; Conexiones → Meta Ads funcionando.
- 2026-11-30 · T-65/T-66/T-67 · orquestador · Rama feat/tabla-campanas (apilada sobre feat/reglas): tabla de campañas estilo Administrador de anuncios; spike T-65a contra la API real; revisión de código con 1 🔴 (relleno histórico) y 5 🟡 corregidos; gate verde, 850 tests. Sin commit todavía.
- 2026-11-30 · T-65, T-66, T-67 · orquestador · Rama feat/tabla-campanas, commit a7d7781, PR #20 a dev (https://github.com/daniKromaticos/metricflow/pull/20), apilado sobre #19 (mergear antes). Gate verde, 850 tests.
- 2026-11-30 · T-75, T-76, T-77, T-78 · orquestador · Vista cliente solo Resumen, presets de periodo, KPI en 0 ocultos, migración 0010; gate verde (~925 tests); revisión: concurrencia Meta, cabecera 404.
- 2026-11-30 · T-75, T-76, T-77, T-78 · orquestador · Rama feat/vista-cliente subida (commits 9f60beb y 31458be), sin PR; apilada sobre feat/tabla-campanas (#20).
- 2026-11-30 · T-75..T-78 · orquestador · PR #22 (feat/vista-cliente: 9f60beb, 31458be) a dev.
- 2026-11-30 · T-80..T-90 · orquestador · PR #23 (feat/indicadores-ga4: bd5dd2d, a4da5d9) a dev, apilado sobre #22. Gate verde, 1015 tests.
- 2026-11-30 · T-81 (ajuste) · orquestador · PR #25 (refactor/resumen-sin-tasa-conversion: ae6cebe, cd9906f): tasa de conversión fuera del Resumen. #22, #23 y #24 (dev→main) ya mergeados.
- 2026-12-02 · — · orquestador · Rama feat/trafico-para-clientes, commit 6d04f12 (Tráfico web y Anuncios para clientes; gráficas de Tráfico por periodo). PR #27 a dev.
- 2026-12-02 · T-91, T-92, T-93, T-94, T-95, T-96, T-97 · orquestador · Tabla por anuncio Meta Ads, miniaturas y enlaces; migraciones 0013-0015; commit 4dac528, PR #28 apilado sobre #27; gate 1112 tests
- 2026-12-04 · T-98..T-102 · orquestador, sources-dev, rules-dev, ui-dev, scribe, gate-runner, code-reviewer · Histórico diario por anuncio: contratos, migración 0016, sync 120 días, tabla ≤60 días, UI y motivos. Pendiente T-103.
- 2026-12-04 · T-98..T-102 · orquestador · Rama feat/anuncios-historico-diario, commit 1e26081, PR #30 a dev; histórico diario por anuncio.
- 2026-12-04 · T-104, T-105, T-106, T-107 · orquestador · Credencial de Meta propia por cliente en Vault, migración 0017; pendiente T-108 (token La Internacional, aplicar 0017, conectar, sincronizar).
- 2026-12-04 · T-109, T-110, T-111 · orquestador · Usuario cliente con varios workspaces (T-109..T-111), migración 0018; pendiente T-112.
