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
- 2026-11-26 · `new URL("/.//evil.com", base).pathname` normaliza a "//evil.com": validar rutas de redirección DESPUÉS de normalizar (lib/auth/autorizacion.ts)
- 2026-11-26 · Un Server Component no puede borrar cookies: para cerrar una sesión no autorizada, requireUser() redirige a la ruta /auth/salir, que sí puede
- 2026-11-26 · `app_metadata.providers` incluye las identidades vinculadas, no el método de ESTA sesión: para eso está el claim `amr` (ya no aplica: el login con Google se eliminó)
- 2026-11-26 · Las plantillas de correo de Supabase deben apuntar a /auth/confirm?token_hash={{ .TokenHash }}&type=...: con @supabase/ssr el enlace por defecto ({{ .ConfirmationURL }}) no deja la sesión en cookies del servidor
- 2026-11-26 · GET /auth/v1/settings con la publishable key expone la config de Auth (external.*, disable_signup, mailer_autoconfirm): sirve para verificarla sin entrar al dashboard (scripts/probar-conexion.mjs)
- 2026-11-26 · GoTrue añade {method:"token_refresh", timestamp: ahora} al amr en cada refresco: para "sesión reciente desde X" usar lista BLANCA de métodos, nunca "distinto de password"
- 2026-11-26 · Los enlaces de un solo uso en correos no se canjean con GET: Safe Links y antivirus los visitan antes que el usuario. GET muestra un botón; el canje va por POST (Server Action)
- 2026-11-26 · Los rate limits de Supabase Auth son por IP: si las llamadas salen del servidor (Server Actions), todo el tráfico comparte la IP de Vercel
- 2026-11-26 · Para no revelar por latencia si un email existe, el trabajo lento (enviar correo) va en after() de next/server; el cliente de Supabase se crea antes, porque cookies() no está disponible tras responder
- 2026-11-26 · Si un enlace de Supabase llega a la app como /login#access_token=…&type=recovery, la plantilla de correo NO se guardó: usa {{ .ConfirmationURL }} (flujo implícito). Ese fragmento contiene tokens válidos: nunca pegarlo en tickets ni chats
- 2026-11-26 · Tras verifyOtp (enlace de correo) GoTrue emite amr: [{ method: "otp", timestamp }] (verificado con un JWT real)
- 2026-11-27 · Un dato que el usuario no puede ver no debe salir del servidor: recortar en lib/tablero.ts, no ocultar en la UI.
- 2026-11-27 · Otro workspace responde 404, nunca 403: no revelar qué clientes existen.
- 2026-11-27 · 'use cache' de datos compartidos entre usuarios solo con el dato COMPLETO por cliente y la autorización y el recorte FUERA de la función cacheada, en cada request; invalidar con updateTag(etiqueta) desde las Server Actions que escriben
- 2026-11-27 · Sin SMTP, el correo de serie de Supabase solo llega a miembros de la organización y las plantillas personalizadas pueden no aplicarse: para dar acceso, generateLink + hashed_token hacia /confirmar (nunca la action_link, que usa el flujo implícito)
