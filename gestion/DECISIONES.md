# Decisiones

Formato: `## AAAA-MM-DD · Título` → **Decisión**, **Por qué**, **Descartado**.

## 2026-11-26 · Stack base
**Decisión:** Next.js 16 + Supabase (Postgres + Auth) + Drizzle + Vercel; Claude API directa.
**Por qué:** un solo proveedor para base de datos y login; Postgres estándar con Drizzle, sin quedar atados a Supabase.
**Descartado:** Neon + Auth.js, porque son dos piezas que mantener para el mismo resultado.

## 2026-11-26 · GA4 sin claves JSON
**Decisión:** service account con Workload Identity Federation vía Vercel OIDC.
**Por qué:** no hay credenciales de larga vida que filtrar.
**Descartado:** clave JSON en variables de entorno.

## 2026-11-26 · Secretos de clientes en Supabase Vault
**Decisión:** las API keys de Algolia se guardan en Vault; la tabla solo guarda `secret_id`.
**Por qué:** no escribimos código criptográfico propio.
**Descartado:** AES-GCM propio con `ENCRYPTION_KEY`.

## 2026-11-26 · Motor de reglas determinístico antes de la IA
**Decisión:** las preguntas de sí/no se responden en código TS (`lib/rules`); la IA solo clasifica y redacta.
**Por qué:** ahorra tokens, da resultados reproducibles y testeables, y reduce el riesgo de cifras inventadas.
**Descartado:** expresiones en texto (jexl), por el riesgo de inyección y porque no están tipadas. json-logic queda como opción si alguien que no programa necesita crear reglas.

## 2026-11-26 · Jerarquía de modelos
**Decisión:** en el producto, reglas (costo 0) → Haiku (clasificador) → Opus (reporte con entrada compacta). En desarrollo, orquestador Opus → especialistas Sonnet → tareas mecánicas Haiku.
**Por qué:** lo caro solo donde aporta criterio.
**Descartado:** un único modelo para todo.

## 2026-11-26 · Contratos en código
**Decisión:** los contratos entre módulos son schemas Zod en `lib/contracts/`.
**Por qué:** `tsc` detecta la deriva, cosa que un markdown (como `CONTRATOS-API.md` de OfiBites) no hace.

## 2026-11-26 · Nombre
**Decisión:** el proyecto se llama **MetricFlow**. La carpeta local sigue siendo `campy`.

## 2026-11-26 · Validación del entorno al arrancar, no en build
**Decisión:** `lib/env.ts` valida con Zod y se invoca en `instrumentation.ts` (`register()`), que corre al arrancar el servidor. `next build` no necesita variables.
**Por qué:** falla rápido en runtime sin exigir secretos en el CI. Las reglas cruzadas (GCP todo o nada, https en producción) van fuera del schema para reportar todos los errores en un solo paso.
**Descartado:** validar al importar el módulo, porque rompería el build del CI sin secretos.

## 2026-11-26 · Sin service role key de Supabase
**Decisión:** el servidor accede a Postgres y Vault con `DATABASE_URL` (Drizzle). El navegador solo usa la publishable key.
**Por qué:** un secreto menos que gestionar y filtrar.
**Descartado:** `SUPABASE_SERVICE_ROLE_KEY`, que por ahora no se necesita.

## 2026-11-26 · Flujo de ramas feat/* → dev → main
**Decisión:** las ramas de trabajo salen de `dev` y abren PR a `dev` (integración). `dev` → `main` (producción) solo en releases. `main` arranca en T-00, sin código de la app.
**Por qué:** `main` siempre desplegable y `dev` como punto de integración con preview.
**Descartado:** `main` vacía con commit raíz propio, porque obligaba a reescribir `chore/env`, que ya estaba publicada (force push).

## 2026-11-26 · CI sin secretos, en Node 24
**Decisión:** el job `gate` corre lint, typecheck, test y build sin variables de entorno, en Node 24.
**Por qué:** el build no las necesita (la validación es al arrancar), así que ningún secreto llega a GitHub Actions. Node 24 es el target de producción.

## 2026-11-26 · Tests de migraciones con PGlite
**Decisión:** `db/migrations.test.ts` aplica las migraciones versionadas en PGlite (Postgres en WASM, en memoria) y simula los roles anon/authenticated y Vault de Supabase.
**Por qué:** prueba el SQL real (checks, RLS, grants, trigger) en cada PR sin necesitar una base ni secretos en CI.
**Descartado:** Supabase local con Docker en CI (lento y pesado). Limitación: PGlite corre como superusuario, así que los permisos sobre `vault` se verifican a mano en Supabase (T-08).

## 2026-11-26 · Defensa en profundidad sobre RLS
**Decisión:** además de RLS sin políticas, la migración 0001 quita a anon y authenticated todos los permisos sobre las tablas de public (también las futuras). Un trigger borra el secreto de Vault al borrar o rotar una fuente.
**Por qué:** un error futuro (una política de prueba, RLS desactivado) no expone datos por la Data API con la publishable key, y no quedan API keys huérfanas de clientes borrados.
**Descartado:** desactivar la Data API desde el panel de Supabase, porque no queda versionado.

## 2026-11-26 · Migraciones por conexión directa
**Decisión:** `drizzle-kit migrate` usa `DIRECT_URL` (5432, rol postgres), con `DATABASE_URL` como respaldo. La app usa el pooler en modo transacción (6543) con `prepare: false` y `max: 5`.
**Por qué:** el DDL necesita una sesión estable, y ALTER DEFAULT PRIVILEGES solo cubre lo que crea el rol que migra.

## 2026-11-26 · Login solo con Google y allowlist en el DAL
**Estado:** reemplazada por "Login con email y contraseña, solo por invitación" (2026-11-26).
**Decisión:** Supabase Auth con Google (PKCE, sin proveedor Email). `requireUser()` en `lib/dal.ts` verifica el JWT con `getClaims()` y exige: cuenta solo de Google, sesión iniciada por OAuth (`amr`) y email en `ALLOWED_EMAILS`. `proxy.ts` solo refresca la sesión y redirige a quien no tiene una.
**Por qué:** la allowlist debe vivir junto a los datos (DAL), no en el proxy. Exigir solo Google + OAuth cierra el ataque de pre-registro con contraseña y linking de identidades.
**Descartado:** aceptar cualquier cuenta con Google vinculado (vulnerable al linking) y la allowlist en el proxy (es un chequeo optimista, no una puerta).

## 2026-11-26 · Login con email y contraseña, solo por invitación
**Decisión:** Supabase Auth con email y contraseña. Registro público desactivado: el admin invita desde el dashboard. Los enlaces de invitación y recuperación van a `/auth/confirm` (verifyOtp con token_hash, solo tipos `invite` y `recovery`) y de ahí a `/nueva-contrasena` (mínimo 12 caracteres). `requireUser()` exige cuenta solo de email y email en `ALLOWED_EMAILS`. Login y recuperación responden siempre lo mismo para no revelar qué emails existen.
**Por qué:** el equipo no necesita Google; menos piezas externas (sin OAuth client en Google Cloud). La invitación evita cuentas ajenas en auth.users (resuelve T-09).
**Descartado:** Google OAuth (decisión anterior) y enlace mágico, que depende del correo para cada login y el SMTP por defecto de Supabase tiene límites bajos.

## 2026-11-26 · Cambio de contraseña solo desde un enlace de correo reciente
**Decisión:** `/nueva-contrasena` y `cambiarContrasena` exigen que la sesión venga de un enlace de correo (invitación o recuperación) de hace ≤10 min, según el claim `amr` del JWT con LISTA BLANCA de métodos (otp, recovery, invite, magiclink). Tras cambiarla se cierran las demás sesiones. El enlace del correo lleva a `/confirmar`, que canjea el token por POST (botón "Continuar"), no por GET.
**Por qué:** una cookie robada no basta para quedarse con la cuenta; los escáneres de correo (Safe Links) no gastan el token de un solo uso; y el canje por Server Action cierra el login-CSRF.
**Descartado:** lista negra de métodos ("todo menos password"), porque GoTrue añade `token_refresh` con la hora actual en cada refresco; y canje por GET.

## 2026-11-27 · GA4: totales no sumables y páginas en tablas aparte
**Decisión:** `ga4_totales` guarda por cliente los totales de histórico, actual y anterior con usuarios activos exactos, orgánicos, zona horaria y moneda. `ga4_paginas` guarda el top 100 del periodo actual. Ambas se reemplazan en la misma transacción de la sync. El contrato `Ga4Snapshot` añade `usuariosPorRango` y `rangoPaginas` opcionales.
**Por qué:** los usuarios activos no son sumables entre días; solo GA4 sabe el total de un rango.
**Descartado:** sumar usuarios diarios (sobreestima) y consultar GA4 en cada render (lento y con cuota).

## 2026-11-27 · El tablero se calcula a fecha de la última sincronización
**Decisión:** `lib/tablero.ts` usa como "ahora" el `obtenidoEn` de GA4, que es el mismo `synced_at` escrito con el mismo instante de la sync.
**Por qué:** los usuarios exactos y las páginas corresponden al periodo de la sync; recalcular con la fecha de hoy los convertiría en estimados sin avisar tras medianoche UTC.
**Descartado:** marcar "estimado" en la UI, y depender solo de una sync diaria.

## 2026-11-27 · Histórico de GA4: ventana móvil de 13 meses
**Decisión:** la sync guarda desde el inicio de las series del tablero (12 meses más el mes en curso, o el periodo anterior si empieza antes), rellena lo que falte y borra las filas más viejas.
**Por qué:** la lectura del tablero y la cartera no crecen sin límite.
**Descartado:** histórico acumulado sin recortar.

## 2026-11-26 · Datos de GA4 en filas diarias
**Decisión:** la tabla `ga4_daily` guarda una fila por cliente × día × canal × campaña con las métricas de GA4. La sincronización reemplaza en una transacción el rango consultado: 90 días la primera vez y después desde 3 días antes de la última sincronización, porque GA4 reprocesa datos recientes.
**Por qué:** cualquier periodo (semana contra semana anterior, mes, etc.) se calcula agregando filas, sin volver a llamar a GA4. Las reglas trabajan sobre datos propios y reproducibles.
**Descartado:** snapshot JSON por periodo, porque exige una consulta a GA4 por cada periodo nuevo y no se puede re-agregar. Limitación aceptada: `activeUsers` no es sumable entre días; para un periodo se usa la consulta de totales.

## 2026-11-26 · Credenciales de GA4 sin claves JSON, también en local
**Decisión:** en Vercel se usa Workload Identity Federation con el token OIDC. En local, ADC de gcloud con impersonación de la service account (`gcloud auth application-default login --impersonate-service-account=…`). Es el mismo código y ninguna clave queda guardada.
**Por qué:** mantiene la decisión "GA4 sin claves JSON" sin bloquear el desarrollo local hasta el deploy.
**Descartado:** clave JSON local "solo para desarrollo" (acaba filtrándose) y probar solo en Vercel (cada prueba exigiría un deploy).

## 2026-11-26 · Node ≥22
**Decisión:** `engines.node` pasa a `>=22`. CI y Vercel usan Node 24.
**Por qué:** las librerías de Google (`@google-analytics/data`, `@google-analytics/admin`, `google-auth-library`) lo exigen.

## 2026-11-26 · Sincronización de GA4: red fuera de la transacción
**Decisión:** `sincronizarGa4` consulta GA4 sin transacción abierta y después escribe en una transacción corta: `pg_advisory_xact_lock` por cliente, relectura de la fuente con `FOR UPDATE` (aborta si cambió la propiedad), DELETE del rango, INSERT por lotes y `lastSyncedAt = greatest(...)`. Si otra sincronización más reciente ya escribió, esta se omite.
**Por qué:** una llamada de red dentro de la transacción ocupa una conexión del pooler de Supabase durante segundos y se arriesga a timeouts. El lock solo en la escritura serializa las sincronizaciones simultáneas sin choques de PK ni errores falsos.
**Descartado:** lock + llamada a GA4 dentro de la misma transacción, y upsert sin borrar (dejaría filas que GA4 ya no devuelve en el rango).

## 2026-11-26 · Tablero del cliente: la UI solo pinta una vista calculada
**Decisión:** el tablero se describe con el contrato `TableroCliente` (`lib/contracts/tablero.ts`). `lib/rules/construirTablero()` lo calcula a partir de los snapshots de las fuentes (GSC, GA4, Trends y GEO): KPI con variación frente al periodo anterior (28 días que terminan ayer), series de 12 meses, CTR y posición ponderada, y rankings. La UI no calcula nada. La maqueta usa la fuente `demo`, sin flags globales.
**Por qué:** los cálculos son determinísticos y testeables (regla 3). La UI queda lista para los datos reales sin cambios: solo cambia de qué fuente salen los snapshots.
**Descartado:** calcular en los componentes, y datos dummy dentro de la UI.

## 2026-11-26 · Contratos de Search Console, Trends y GEO
**Decisión:** GSC guarda filas día × consulta × página × país × dispositivo más totales diarios, porque las filas omiten las búsquedas anonimizadas. Trends guarda valores relativos 0-100 por consulta. GEO usa un contrato genérico: una observación = consulta × motor × fecha × marca, con mención, cita como fuente, posición y URLs.
**Por qué:** cubren los indicadores pedidos y no dependen del proveedor, que en Trends y GEO todavía no está elegido.

## 2026-11-27 · Meta: un token de usuario del sistema de la agencia, en variable de entorno
**Decisión:** los clientes comparten sus activos con el Business Manager de Kromáticos; un usuario del sistema con token sin caducidad lee todos. El token vive en `META_SYSTEM_USER_TOKEN` (`lib/env.ts`, opcional), siempre en cabecera `Authorization`, nunca en URL ni logs.
**Por qué:** es una credencial de la agencia, no de un cliente (Vault es para secretos de clientes); un solo token simplifica la rotación.
**Descartado:** token por cliente en Vault (cada cliente tendría que generar uno) y tokens de usuario personal (caducan a los 60 días).

## 2026-11-27 · Meta Ads: una fila por día × campaña y alcance exacto aparte
**Decisión:** `meta_ads_daily` (cliente × día × campaña) y `meta_ads_alcance` (histórico/actual/anterior), mismo patrón que GA4. Solape incremental de 28 días porque Meta reatribuye conversiones. Compras = acción `purchase`, o `offsite_conversion.fb_pixel_purchase` si no hay `purchase` (nunca sumar ambas).
**Por qué:** los periodos se agregan sin volver a llamar a Meta; el alcance no es sumable.
**Descartado:** nivel anuncio (volumen sin valor para el reporte) y solape de 3 días (perdería conversiones tardías).

## 2026-11-27 · Acceso de clientes por invitación con tres roles
**Decisión:** roles admin (gestiona usuarios), equipo (ve y opera todos los clientes) y cliente (un único workspace y secciones permitidas por usuario). Perfil en la tabla `usuarios`, leído en cada request por `lib/dal.ts`.
**Por qué:** los clientes quieren ver su información; desactivar a alguien corta el acceso al instante sin redesplegar.
**Descartado:** permisos por workspace (todos los usuarios de un cliente verían lo mismo) y varios workspaces por usuario (no hace falta hoy).

## 2026-11-27 · ALLOWED_EMAILS pasa a ser la lista de admins de arranque
**Decisión:** esos emails entran siempre como admin aunque no tengan fila en `usuarios`.
**Por qué:** evita quedarse fuera al migrar o si se rompe la tabla; es una vía de emergencia controlada por variable de entorno.
**Descartado:** migrar el equipo a filas y eliminar la variable.

## 2026-11-27 · Los permisos se aplican en el servidor recortando el tablero
**Decisión:** `obtenerTableroCliente` devuelve `null` para otro workspace (404, no revela que existe) y pone a `null` las secciones no permitidas y sus fechas antes de llegar a la UI. Las páginas sin permiso responden 404; Conexiones y sincronizar exigen `requireAgencia`. El Resumen mezcla KPI de SEO, tráfico orgánico y GEO: quien ve Resumen ve esos KPI (se avisa en el panel).
**Por qué:** ocultar en la UI no protege, porque los datos viajarían al navegador.
**Descartado:** filtrar solo en componentes.

## 2026-11-28 · Periodo "hoy" y "ayer" en zona horaria fija de la agencia
**Decisión:** "hoy" y "ayer" se calculan en una zona horaria fija de la agencia (America/Caracas), no en UTC ni por cliente ni por fuente.
**Por qué:** el periodo debe ser el mismo en la sync de GA4, la de Meta (totales exactos guardados) y el tablero; una sola zona evita mezclar periodos en el resumen.
**Descartado:** zona por cliente (migración + contrato, más complejidad sin clientes fuera de la zona hoy) y zona de cada fuente (el resumen mezclaría periodos). Si llega un cliente en otra zona, pasar a zona por cliente.

## 2026-11-29 · Las reglas se evalúan sobre el tablero ya calculado
**Decisión:** `calcularMetricas` parte del `TableroCliente` completo (antes del recorte por permisos), no de los snapshots. Cada métrica tiene un id estable `<fuente>.<nombre>` con valor, anterior, variación y diferencia. Derivadas: `ga4.tasaConversion`, `ga4.proporcionOrganica`, `metaAds.frecuencia`.
**Por qué:** las cifras de alertas y del reporte coinciden siempre con las del tablero, sin un segundo cálculo.
**Descartado:** métricas desde los snapshots, porque duplicaría la lógica de periodos y agregación.

## 2026-11-29 · Resultado de regla con cuatro estados y umbrales por cliente tolerantes
**Decisión:** `RuleResult` tiene estado disparada/ok/sin-datos/desactivada, severidad info/aviso/critico, mensaje determinístico en es-ES y evidencia con las cifras exactas. Los umbrales tienen valores por defecto en el catálogo; las sobrescrituras de `client_rule_settings` se validan primero como conjunto y, si falla, clave por clave; las inválidas se ignoran sin romper la evaluación. Umbrales inclusivos salvo ROAS (`<` estricto: 1 es equilibrio). `metaAds.gasto-sin-compras` solo dispara si el periodo anterior tuvo compras (evita ruido en cuentas de leads).
**Por qué:** el reporte IA (T-41) solo podrá citar `ruleId` y cifras de evidencia; una fila mal guardada no debe tumbar el tablero.

## 2026-11-29 · KPI sin datos cuando el periodo actual no tiene filas
**Decisión:** si una fuente no tiene filas en el periodo actual (GA4 o Meta), totales diarios (GSC) u observaciones (GEO), sus KPI llevan `sinDato` y la UI muestra «—» en vez de 0.
**Por qué:** una sync retrasada producía «caídas del 100 %» falsas en reglas y tablero. Contrapartida: una cuenta de Meta pausada todo el periodo también sale «—».
**Descartado:** tratar 0 como dato real.

## 2026-11-30 · Tabla de campañas como el Administrador de anuncios
**Decisión:** la sección Anuncios muestra las campañas no archivadas de la cuenta más las que tuvieron actividad en el periodo, con estado (solo lectura, sin interruptor), resultado según `results.indicator` de Meta, coste por resultado = gasto / resultados (recalculado, nunca sumado), presupuesto, alcance exacto por campaña, clics (todos), CTR (todos), visitas al perfil de Instagram (`instagram_profile_visits`) y visitas a la página de destino. El presupuesto solo lo ve la agencia: lib/tablero.ts lo pone a null para el rol cliente. Presupuesto en conjuntos de anuncios = «Con el presupuesto del conjunto de anuncios», sin sumar los conjuntos. La rama feat/tabla-campanas va apilada sobre feat/reglas (PR #19) porque las dos tocan tablero-anuncios.ts. Los totales se calculan sobre todas las campañas (la tabla muestra máximo 100) y `mixto` distingue «Conversiones múltiples» de «sin resultados». La migración 0009 borra el alcance 'historico' para que la siguiente sync rellene las columnas nuevas en toda la ventana: hasta entonces la sección sale «sin sincronizar», que es mejor que cifras infravaloradas. La columna de presupuesto solo se pinta con presupuestoVisible === true.
**Por qué:** el equipo trabaja con la vista de Meta. `results` reproduce exactamente sus cifras, mientras que `optimization_goal` a nivel campaña da NONE cuando los conjuntos tienen metas distintas. El token solo tiene ads_read.
**Descartado:** interruptor de activar o pausar (requiere permiso de escritura); deducir el resultado de `optimization_goal`; sumar los presupuestos de los conjuntos (otra llamada a la API, y Meta tampoco lo hace).

## 2026-11-30 · Vista de cliente única, filtro de periodo por presets y sin ceros para el cliente
**Decisión:**
- (a) El rol cliente solo ve el Resumen; se eliminan los permisos por sección. La columna `usuarios.secciones` se conserva pero se ignora, y para un cliente siempre vale `['resumen']`. La decisión se toma en el servidor (`lib/auth/autorizacion.ts` + `recortarTablero`).
- (b) El Resumen pasa a grupos de KPI: Meta Ads (gasto, resultados o compras si hay mezcla, coste por resultado, ROAS, alcance), GA4 (usuarios, sesiones, conversiones, usuarios y sesiones orgánicos) y SEO (clics, impresiones, CTR, posición). La visibilidad en IA sale del Resumen. El cliente no recibe la evolución mensual.
- (c) El filtro de periodo global usa presets exactos (7d, 28d, 90d, este mes, mes pasado), cada uno comparado con su anterior. Las syncs precalculan los valores exactos por preset. «Este mes» va del día 1 del mes de ayer hasta ayer; su anterior son los mismos días del mes previo.
- (d) Al cliente no le llegan los KPI con valor 0 o sin dato, ni los grupos sin conectar o vacíos (filtro en el servidor). La agencia lo ve todo, para detectar conexiones rotas.
- (e) Las páginas más visitadas de GA4 solo son exactas para 28 días; con otro preset se muestran vacías y con un aviso.
- (f) El día 1 de cada mes, «Este mes» es el mes anterior completo, porque ayer pertenece a ese mes, y «Mes pasado» es el previo. Es intencional: todos los presets terminan ayer.
- (g) El cliente sí ve el gasto, el coste por resultado, el ROAS y el alcance de Meta. Lo eligió el usuario. Los presupuestos de campaña no le llegan.

**Por qué:** (a) ahorra pensar privilegios por persona. (c) el rango libre se descartó porque los usuarios de GA4 y el alcance de Meta no son sumables. (d) ocultar en la UI no protege: el dato tendría que viajar al navegador.

**Descartado:** rango libre de fechas para el filtro de periodo (c), porque los usuarios de GA4 y el alcance de Meta no son sumables.

## 2026-11-30 · Indicadores de ecommerce de GA4 y periodo personalizado
**Decisión:**
- (a) El embudo se basa en recuentos de eventos estándar de GA4 (eventCount por eventName) y no en las métricas addToCarts/checkouts, para que los cuatro eventos tengan la misma semántica. Las compras son transacciones.
- (b) Si un evento no se envía, el indicador vale 0. El cliente no lo ve (se ocultan los ceros) y la agencia sí, con un aviso. Beco no envía view_item ni add_to_wishlist (verificado con datos reales el 2026-11-30).
- (c) En el Resumen hay un grupo Ecommerce separado de Tráfico. Tráfico deja de mostrar conversiones (los eventos clave de GA4 mezclan conversiones de anuncios). La tasa de conversión es compras / sesiones.
- (d) Se admite un periodo personalizado, además de los presets. El servidor lo normaliza y nunca falla. Usuarios y alcance salen estimados y se marcan «aprox.». Las páginas top de GA4 solo existen para 28 días. Para el calendario se usó el input date nativo, sin añadir dependencias.
- (e) Riesgo de despliegue de la 0011: borra el 'historico' de GA4 para forzar el relleno. Si una sync con código viejo corre entre la migración y el despliegue, el embudo queda en 0 en todo el histórico. Por eso se migra en el mismo despliegue y no hay syncs programadas.

**Por qué:** (a) los cuatro eventos son comparables entre sí. (c) los eventos clave de GA4 mezclan conversiones de anuncios, así que Tráfico no puede mostrarlas. (d) usuarios y alcance no son sumables, por eso salen estimados.

**Descartado:** las métricas addToCarts y checkouts de GA4, por no tener la misma semántica en los cuatro eventos (a).

## 2026-11-30 · Calendario, cabecera persistente y tour de bienvenida
**Decisión:**
- (a) El selector de periodo pasa a usar react-day-picker 10, a petición del usuario, porque los inputs nativos no le funcionaban. El Popover es de base-ui. La URL y la normalización en el servidor no cambian.
- (b) La cabecera vuelve al layout para que no se recargue al navegar. El periodo se calcula en el cliente con las mismas funciones puras y el mismo `momento` que el servidor. Limitación conocida: momento lee syncedAt sin validar el snapshot, lo que es un caso raro.
- (c) View Transitions sin flag experimental, solo en el contenido, y respetando prefers-reduced-motion.
- (d) Tour: se muestra automáticamente al rol cliente cuando tour_visto_en es NULL (también a los clientes que ya existen, porque para ellos es nuevo). Se marca como visto al terminar o al cerrar. Cualquiera puede relanzarlo con «Ver recorrido». Los pasos cuyo elemento no está en el DOM se omiten.
- (e) Los textos de ayuda y del tour van en la UI, porque son textos y no cálculos.

## 2026-12-02 · Tráfico web y Anuncios visibles para el rol cliente (versión simplificada)
**Decisión:**
- (a) El rol cliente ve la sección Tráfico web de su workspace, pero solo si GA4 está conectado. Si no lo está, ni la pestaña ni la ruta existen (responde 404). `SECCIONES_CLIENTE = ["resumen", "trafico", "anuncios"]` en `lib/contracts/acceso.ts`; `puedeVerSeccionConectada` en `lib/auth/autorizacion.ts`.
- (b) El servidor (`traficoParaCliente` en `lib/tablero.ts`) quita las métricas internas que confunden o alarman: tiempo de interacción, ingresos (KPI y serie), agregados a favoritos, tasa de conversión, vistas de producto y tiempo medio por página. También quita los pasos del embudo (carrito, checkout, compras) cuando valen 0 o no tienen dato. Esos campos son opcionales en `SeccionTrafico`; la agencia usa `SeccionTraficoCompleta`.
- (c) Corregido para todos los roles: las gráficas de Tráfico ignoraban el filtro de periodo y siempre mostraban 12 meses. Ahora usan `SeriePeriodo`: por día si el periodo dura ≤ 92 días, si no por mes. Se recortan a la cobertura del histórico (inicio y final). El Resumen sigue con su evolución mensual de 12 meses.
- (e) Anuncios: igual que Tráfico, solo si Meta Ads está conectado (la demo no lo trae). `anunciosParaCliente` deja SOLO alcance, impresiones y clics en enlaces (lista blanca): sin gasto, CTR, CPC, CPM, compras, valor, ROAS ni coste por compra, sin evolución y sin tabla de campañas. Esos campos son opcionales en `SeccionAnuncios`; la agencia usa `SeccionAnunciosCompleta`.
- (f) Tabla por anuncio (T-91..T-97): totales por anuncio solo para los periodos predefinidos (Insights level=ad por rango; datos y miniatura por /act_X/ads con filtering por id y effective_status: `?ids=` está obsoleto en v26). Agencia: panel con pestañas Campañas | Anuncios, vínculo campaña → sus anuncios, activas primero y luego por gasto. Cliente: solo la tabla de Anuncios, SOLO anuncios activos, ordenada por impresiones, con anuncio, conjunto, campaña, miniatura, resultados, impresiones, alcance, clics, CTR y compras; sin gasto, coste por resultado, valor de compras, ROAS, presupuesto ni estado, y sin los resultados de mensajes ni de visitas a la página de destino. Miniaturas solo de fbcdn.net.
- (g) Resumen del cliente: el grupo Tráfico web (GA4) no muestra "Usuarios orgánicos" (quedan Usuarios, Sesiones, Usuarios nuevos y Sesiones orgánicas: 4 tarjetas, una fila). Se recorta en `resumenParaCliente`; la agencia lo conserva.
- (d) Pendiente aceptado: la pestaña se decide con una comprobación ligera (fila sincronizada de GA4 o de Meta Ads) y la página vuelve a comprobarlo con el snapshot validado. Si el snapshot es inválido, el cliente puede ver la pestaña y recibir 404.

**Por qué:** el cliente puede ver su tráfico sin recibir cifras que se malinterpretan o generan alarma; el filtro de periodo debe aplicarse también a Tráfico.

**Descartado:** ocultar las métricas solo en la UI según el rol (los datos llegarían igual al navegador; los permisos se deciden en el servidor). Mantener la evolución de 12 meses en Tráfico (contradice el filtro de periodo que el usuario elige).

## 2026-12-04 · Histórico diario por anuncio con ventana móvil de 120 días
**Decisión:**
- (a) Tabla meta_ads_anuncios_diario (cliente × día × anuncio con actividad) en una ventana MÓVIL de 120 días hasta ayer: rangos personalizados de hasta 60 días para la tabla por anuncio, más su periodo anterior de igual duración. La sync purga lo anterior a la ventana y vuelve a pedir los últimos 28 días (reatribución de Meta).
- (b) La cobertura (días realmente pedidos) se persiste en meta_ads_anuncios_diario_cobertura: un día sin filas significa sin actividad, no un hueco.
- (c) Los nombres de anuncio y de conjunto van en cada fila diaria: los anuncios archivados o eliminados no vuelven en /ads (unos ~60 bytes más por fila; el total estimado es de ~360 B/fila, unos 10–60 MB con 10–30 clientes).
- (d) En un rango personalizado, el alcance por anuncio es null (la UI muestra "—"): el alcance diario no es sumable y no se consulta a Meta en cada render. Los presets conservan el alcance exacto de meta_ads_anuncios_periodo.
- (e) Variación por anuncio frente al anterior, calculada en lib/rules desde el diario. Es null si el anterior no está entero en la cobertura (p. ej. preset 90d). El cliente solo recibe la variación de resultados, impresiones, clics en enlace, CTR y compras.
- (f) Fuera de la ventana o con más de 60 días no hay tabla y se indica el motivo (rango_largo, fuera_de_cobertura, sin_historico_diario, sin_sincronizar).

**Por qué:** filtrar la tabla de anuncios por rangos personalizados y compararla sin que la base crezca sin límite.

**Descartado:** guardar los últimos 60 días de cada anuncio para siempre (crece con cada anuncio nuevo); pedir el alcance a Meta por rango en cada render (latencia y uso del token en la vista); una ventana de 60 días (no permitiría comparar).

## 2026-12-04 (b) · Credencial de Meta propia por cliente, en Vault
**Decisión:**
- (a) Se amplía la decisión del 2026-11-27: el caso normal sigue siendo el usuario del sistema de la agencia (META_SYSTEM_USER_TOKEN), pero un cliente que no comparte su cuenta con el Business Manager de Kromáticos puede conectarse con un token propio (otra app de Meta). Primer caso: La Internacional, que solo tiene Meta.
- (b) El token (y el secreto de la app, opcional) se guarda como JSON en Supabase Vault; data_sources.secret_id apunta a él (migración 0017: secret_id opcional en meta_ads). El trigger existente borra el secreto al rotarlo o al borrar la fuente. lib/vault.ts es la única puerta a Vault.
- (c) Si la app del cliente exige appsecret_proof, se envía el HMAC-SHA256 del token en cada petición. El token va siempre en la cabecera Authorization, nunca en URL, logs ni UI.
- (d) Cambiar solo la credencial conserva los datos; cambiar de cuenta borra todas las tablas meta_ads_* del cliente.

**Por qué:** hay clientes que no comparten su cuenta publicitaria con la agencia; los secretos de clientes solo pueden vivir en Vault (regla 1).

**Descartado:** un token por cliente en variables de entorno (no escala y requiere redeploy); guardar el token en data_sources.config (no es secreto en reposo).

## 2026-12-04 (c) · Un usuario cliente puede ver varios workspaces
**Decisión:**
- (a) Un usuario de rol cliente puede tener varios workspaces: el principal sigue en usuarios.client_id (al que entra por defecto) y los adicionales van en la tabla usuarios_clientes (RLS, cascada al borrar el usuario o el cliente). El principal nunca se repite entre los adicionales.
- (b) puedeVerCliente decide con la lista completa (clienteIds) y listarClientes devuelve solo esos. En cada workspace sigue viendo la versión simplificada (sin inversión, sin Conexiones).
- (c) Con un workspace va directo a él; con varios ve una cartera solo con los suyos.
- (d) Se gestiona en /admin/usuarios («Otros clientes que puede ver»). Al pasar a rol agencia se borran sus adicionales.
- (e) Un adicional cuyo cliente se archiva conserva su fila pero deja de dar acceso: las listas y la cabecera filtran los archivados, igual que con el principal. Si el cliente se reactiva, el acceso vuelve. La base no impide que el principal se repita en usuarios_clientes; lo garantiza lib/admin, y la lectura quita duplicados.

**Por qué:** hay personas que llevan varias marcas (primer caso: Beco y La Internacional) y no deben ver los datos internos de la agencia.

**Descartado:** darles rol equipo (verían todos los clientes, el gasto y Conexiones); una cuenta por cliente (el email es único y obliga a cambiar de sesión); una columna uuid[] en usuarios (sin claves foráneas ni cascada).

## 2026-12-09 · Sincronización diaria programada con Vercel Schedules
**Decisión:**
- (a) Dos schedules estáticos en vercel.json, zona America/Caracas, sobre una función privada (`app/api/sync-diaria`, trigger `schedule/v1beta`): `sync-diaria` sincroniza todas las fuentes activas de GA4 y Meta Ads de clientes no archivados; `sync-repaso`, dos horas después, solo las que hoy no se sincronizaron bien.
- (b) La lógica vive en lib/sources/sync-programada.ts y reutiliza sincronizarGa4/sincronizarMetaAds (incrementales, con lock por cliente): concurrencia 2 y un try/catch por fuente. No pasa por requireAgencia porque no hay usuario; nunca se expone como Server Action ni ruta pública.
- (c) Hora de prueba 09:30 / 11:30; cuando se verifique pasa a 06:00 / 08:00 cambiando solo el cron (sin renombrar los schedules, que perderían su historial).

**Por qué:** los datos deben estar frescos al empezar el día sin que nadie pulse "Sincronizar"; las funciones programadas no se reintentan, de ahí el repaso.

**Descartado:** `crons` (legado) o un schedule de tipo `path` (ruta pública protegida con CRON_SECRET); node-cron o setInterval (no funcionan en serverless); Vercel Queues por fuente (aún no hace falta, sí si se acerca al límite de duración de la función).
