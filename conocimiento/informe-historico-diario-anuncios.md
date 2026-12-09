# Histórico diario por anuncio en Meta Ads

*Informe del ajuste · 2026-12-04 · rama `feat/anuncios-historico-diario`*

## Resumen

La tabla de anuncios de Meta Ads ya se puede filtrar por cualquier rango de fechas de hasta 60 días, no solo por los periodos predefinidos. Cada anuncio muestra además cuánto cambió frente al periodo anterior de la misma duración.

Para lograrlo, MetricFlow guarda ahora los datos de cada anuncio día a día durante los últimos 120 días. Lo más antiguo se borra solo, así que el espacio en la base de datos no crece con el tiempo.

## Cómo se usa

1. Entra en el cliente y abre la sección **Anuncios**.
2. En el selector de periodo, elige un rango en el calendario (por ejemplo, del 19 de noviembre al 2 de diciembre).
3. La tabla de anuncios se recalcula para ese rango. Debajo de cada cifra aparece el cambio frente al periodo anterior de igual duración (en el ejemplo, del 5 al 18 de noviembre).

Los periodos predefinidos (7 días, 28 días, este mes, mes pasado y 90 días) siguen funcionando como antes.

## Qué se ve en la tabla

- **Variación:** debajo de cada cifra, una flecha y un porcentaje (por ejemplo, ▲ +12,3 %). Verde si mejora y rojo si empeora. En el coste por resultado, bajar es mejorar.
- **Alcance «—» en rangos personalizados:** el alcance cuenta personas únicas y no se puede sumar día a día (la misma persona contaría varias veces). En los periodos predefinidos sí aparece, con la cifra exacta que da Meta.
- **Sin variación:** si el anuncio no tuvo actividad en el periodo anterior, o si cambió el tipo de resultado (por ejemplo, de mensajes a compras), no se muestra el cambio de esa cifra, porque no sería comparable.
- **Cuando no hay tabla,** un mensaje explica por qué:

| Situación | Mensaje |
| --- | --- |
| Rango de más de 60 días | «La tabla por anuncio admite rangos de hasta 60 días. Elige un rango más corto.» |
| Rango que empieza hace más de 120 días | «La tabla por anuncio guarda solo los últimos 120 días (del … al …).» |
| Aún no se ha sincronizado Meta con esta versión | Agencia: «Vuelve a sincronizar Meta Ads desde Conexiones.» · Cliente: «Aún no hay datos por anuncio para este periodo.» |

## Qué ve la agencia y qué ve el cliente

El cliente recibe la variación solo de las cifras que ya veía; nunca la de inversión. El recorte se hace en el servidor, así que esos datos ni siquiera llegan a su navegador.

| Cifra | Agencia | Cliente |
| --- | --- | --- |
| Resultados | Sí | Sí, salvo mensajes y visitas a la página de destino |
| Impresiones, clics en el enlace, CTR, compras | Sí | Sí |
| Alcance | Sí | Sí |
| Gasto, coste por resultado, valor de compras, ROAS | Sí | No |
| Variación de cada cifra | De todas | Solo de las que ve |

El cliente sigue viendo solo los anuncios activos, ordenados por impresiones.

## Límites y por qué

- **Rangos de hasta 60 días:** para comparar un rango de 60 días hace falta guardar también los 60 anteriores. Por eso se guardan 120 días en total.
- **Ventana móvil de 120 días hasta ayer:** cada sincronización añade los días nuevos y borra los que quedan fuera. Además vuelve a pedir los últimos 28 días, porque Meta sigue atribuyendo conversiones hasta 28 días después.
- **Alcance solo en periodos predefinidos:** pedir a Meta el alcance exacto de cada rango haría lenta la página. Se descartó a cambio de mostrar «—».
- **Sin variación en el periodo de 90 días:** su periodo anterior empieza hace 180 días, fuera de la ventana. La tabla se ve igual, sin la línea de cambio.
- **Pequeñas diferencias en los periodos predefinidos:** el valor actual es el total que da Meta y el anterior es la suma de los días guardados. Pueden diferir un poco por la reatribución.

## Espacio en base de datos y costo

Con los datos reales de Beco, los 120 días ocupan unos 140 KB: el costo de almacenamiento es despreciable. Cada fila (un anuncio en un día con actividad) ocupa unos 360 bytes.

| Escenario | Filas | Espacio aprox. |
| --- | --- | --- |
| Beco hoy (sonda del 2026-12-04) | 380 | 140 KB |
| Beco con 120 días al ritmo actual (~18 anuncios al día) | ~2.200 | < 1 MB |
| 10 clientes × 50 anuncios activos | ~60.000 | ~22 MB |
| 30 clientes × 100 anuncios activos | ~360.000 | ~130 MB |

Los escenarios con varios clientes son estimaciones. Incluso el mayor cabe en el plan gratuito de Supabase (500 MB).

La primera sincronización pide los 120 días en 18 tramos de 7 días; en Beco, cada tramo cabe en una sola página de resultados. Las siguientes solo piden los últimos 28 días.

## Estado y próximos pasos

El código está terminado y verificado: lint, tipos, 1.162 tests y build en verde, y una revisión de seguridad sin bloqueos. La migración de base de datos ya está aplicada.

- [x] Migración 0016 aplicada (solo añade dos tablas; no afecta al código actual)
- [x] Sonda contra Meta: 120 días de Beco en 18 páginas, actividad desde el 15 de octubre
- [ ] Sincronizar Meta de Beco con la nueva versión desde Conexiones
- [ ] Comprobar 2 o 3 anuncios de un rango personalizado contra el Administrador de anuncios
- [ ] Commit, PR a `dev` y despliegue

Un rango anterior al 15 de octubre mostrará la tabla vacía: esos días se consultaron, pero Beco no tuvo anuncios activos.

## Anexo técnico

| Pieza | Dónde | Qué hace |
| --- | --- | --- |
| Contratos | `lib/contracts/meta-ads.ts`, `lib/contracts/tablero.ts` | `MetaAnuncioDiario`, cobertura del diario, `VariacionAnuncio` (y su versión para el cliente), `MotivoSinTablaAnuncios`; `FilaAnuncio.alcance` pasa a admitir null |
| Base de datos | `db/schema.ts`, `db/migrations/0016_anuncios_diario.sql` | `meta_ads_anuncios_diario` (cliente × día × anuncio, con RLS) y `meta_ads_anuncios_diario_cobertura` (días realmente pedidos por cliente) |
| Fuente y sync | `lib/sources/meta-ads.ts`, `meta-ads-sync.ts`, `meta-ads-lectura.ts` | Insights `level=ad` diario en tramos de 7 días; ventana de 120 días con solape de 28; purga y cobertura en la misma transacción |
| Reglas | `lib/rules/tablero-anuncios.ts` | Agregación por rango, variación con la fórmula de los KPI y motivo cuando no hay tabla; sin IA |
| Recorte cliente | `lib/tablero.ts` | Lista blanca de la variación para el rol cliente |
| UI | `components/tablero/tabla-anuncios.tsx`, `panel-campanas-anuncios.tsx`, `seccion-anuncios.tsx` | Alcance «—», variación por columna y mensajes por motivo |
| Sonda | `npm run meta-ads:probar -- --cuenta <id> --diario` | Filas y páginas por tramo, sin escribir en la base |

Decisión registrada en `gestion/DECISIONES.md` (2026-12-04) y tareas T-98 a T-103 en `gestion/TABLERO.md`.
