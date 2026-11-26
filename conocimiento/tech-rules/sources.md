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
