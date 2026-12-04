# Tech rules: sources

Una línea por lección no obvia. Formato: `- AAAA-MM-DD · lección (contexto breve)`.

- 2026-11-26 · vi.mock se eleva al inicio del archivo: las variables que use la factory se crean con vi.hoisted
- 2026-11-26 · Los clientes @google-analytics/* traen su propia copia de google-auth-library: tipar authClient con ConstructorParameters<typeof BetaAnalyticsDataClient>[0]["authClient"]
- 2026-11-26 · tsx --conditions=react-server hace que server-only no lance en scripts de CLI
- 2026-11-26 · GA4 puede devolver varias filas con la misma clave de dimensiones al agrupar en "(other)": agrupar sumando antes de validar o insertar
- 2026-11-26 · Los errores de gaxios pueden traer config.headers (tokens): loguear solo name y code, nunca el objeto entero
- 2026-11-26 · "Permission … iam.serviceAccounts.getAccessToken denied" es un error de impersonación/WIF, no de acceso a la propiedad: clasificar IAM/STS antes que "permission"; gaxios usa code como string ("403")
- 2026-11-26 · Con Node 20, npm elige versiones antiguas de las librerías de Google (las nuevas piden Node ≥22): instalar con @latest y engines.node >=22
- 2026-11-26 · En Server Actions de producción Next oculta el mensaje de los errores lanzados: devolver { ok: false, mensaje } y dejar requireUser() fuera del try (su redirect() lanza)
- 2026-11-27 · En gcloud el ID del proyecto no es su nombre: si 'metricflow' da IAM_PERMISSION_DENIED o 'may not exist', usar el PROJECT_ID de `gcloud projects list`
- 2026-11-27 · El acceso Lector a una propiedad GA4 se da en analytics.google.com (Administrar → Gestión de acceso a la propiedad), no en Cloud Console
- 2026-11-27 · En Windows, gcloud no arranca desde Git Bash (busca Python): ejecutarlo desde PowerShell
- 2026-11-27 · batchRunReports con varios dateRanges y sin dimensiones devuelve la dimensión implícita dateRange (date_range_N), sin orden garantizado y omitiendo rangos sin datos: mapear por índice; si hay filas que no casan, error (no ceros)
- 2026-11-27 · ga4_paginas usa PK cliente+ruta: pagePath+pageTitle puede repetir ruta; se unen sumando vistas y tiempo y con usuarios = máximo
- 2026-11-27 · Al editar código por script, revisa que las regex conserven sus barras invertidas (\\d se volvió d en una edición)
- 2026-11-27 · purchaseRevenue de GA4 puede ser negativo por reembolsos (evento refund) en un día × canal × campaña: no exigir ingresos ≥ 0 en contrato ni en CHECK. Lo destapó BECO (ecommerce); Kromáticos sin ventas no lo mostraba. Probar las fuentes con al menos un cliente con ecommerce
- 2026-11-27 · Meta: `purchase` y `offsite_conversion.fb_pixel_purchase` son la misma conversión duplicada en actions y action_values: usar la primera y, si falta, la segunda; nunca sumarlas
- 2026-11-27 · Meta: el token va siempre en `Authorization: Bearer`; si viaja como parámetro, Meta lo incrusta en `paging.next`. Validar el origen del enlace, quitar `access_token` y usar `redirect: "error"`
- 2026-11-27 · Meta omite campos vacíos (actions, inline_link_clicks, objective): ausente = 0 o ""; solape incremental de 28 días porque Meta reatribuye conversiones
- 2026-11-27 · Meta: "hoy" en la zona horaria de la cuenta (timezone_name), nunca pedir un `until` posterior al día local de la cuenta
- 2026-11-27 · Totales no sumables (usuarios GA4, alcance Meta) fuera de un rango guardado: estimar desde el rango guardado con más solape escalado por la métrica sumable (estimarNoSumable en lib/rules/kpi.ts), no repartir el total histórico
- 2026-11-27 · Scripts de prueba que solo necesitan un token leen process.env directamente: env() valida todo el servidor y da errores confusos
- 2026-11-30 · En Insights, `results` y `clicks` e `instagram_profile_visits` son sumables por día, pero el alcance NUNCA: pídelo agregado sin time_increment (T-65a)
- 2026-11-30 · `optimization_goal` a nivel campaña da NONE si los conjuntos tienen metas distintas: el tipo de resultado sale de `results[0].indicator` (T-65a)
- 2026-11-30 · Si añades columnas a una tabla con sync incremental, fuerza un relleno completo en la migración; si no, los días viejos quedan con el default para siempre (T-65)
- 2026-11-30 · La Graph API auto-actualiza v26.0 a v27.0 con la cabecera x-ad-api-version-warning y los paging.next ya traen /v27.0/ (T-65a)
- 2026-11-30 · GA4 batchRunReports admite 5 informes por lote; el tope de 4 dateRanges por informe no figura en la referencia REST, así que se usa como límite conservador. El índice date_range_N es local a cada informe: al trocear, reindexar
- 2026-11-30 · Meta: no lanzar decenas de GET en paralelo; usar un único limitador compartido por sync (4) para el alcance de cuenta y el de campañas, porque un limitador por grupo suma concurrencias
- 2026-11-30 · Si varios presets comparten rango, se pide una sola vez a la API y se guarda una fila por tipo ('<preset>:actual|anterior'), no una por rango (T-76)
- 2026-11-30 · Al cambiar los tipos guardados, la migración renombra las filas viejas (UPDATE) en vez de borrarlas, para no perder cifras exactas hasta la próxima sync (T-76)
- 2026-11-30 · Si unas métricas no tienen métrica propia en GA4 (view_item, add_to_wishlist), usa un informe aparte con eventCount × eventName e inListFilter, fusionado por la clave de la fila: no mezcla semánticas ni depende de compatibilidad con dimensiones de sesión. El informe no devuelve los eventos ausentes: trátalos como 0
- 2026-12-04 · Meta pagina el diario por anuncio con un paging.next que incluye level y time_increment: los mocks deben reproducir esos parámetros en la URL de la página 2
- 2026-12-04 · Con el limitador de concurrencia, las páginas se intercalan entre tramos: los tests no deben asumir el orden de las peticiones
- 2026-12-04 · Una cobertura persistida solo puede afirmar días que se pidieron alguna vez: validar que la fuente devolvió el rango pedido antes de escribir
- 2026-12-04 · Para comparar resultados entre periodos, el tipo de resultado (indicator) debe coincidir; si no, la variación es null
