import "server-only";

import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { clientLogos, clients, dataSources, ga4Totales, metaAdsAlcance } from "@/db/schema";
import {
  type ClaveGrupoResumen,
  type FilaAnuncioCliente,
  type VariacionAnuncio,
  type VariacionAnuncioCliente,
  type Kpi,
  PRESET_POR_DEFECTO,
  type PresetPeriodo,
  type SeccionAnuncios,
  type SeccionResumen,
  type SeccionTrafico,
  type SeleccionPeriodo,
  type TableroCliente,
} from "@/lib/contracts";
import { clientesDeUsuario, esAgencia, puedeVerCliente } from "@/lib/auth/autorizacion";
import { requireUser, type Usuario } from "@/lib/dal";
import { periodosDeTodosLosPresets, sumarDias, ultimosMeses } from "@/lib/rules/periodos";
import { construirTablero } from "@/lib/rules/tablero";
import { crearFuenteDemo } from "@/lib/sources/demo";
import { leerSnapshotGa4 } from "@/lib/sources/ga4-lectura";
import { leerSnapshotMetaAds } from "@/lib/sources/meta-ads-lectura";

/**
 * Rango que necesita el tablero: los 12 meses de las series (mes en curso incluido) y, como
 * mínimo, el actual + el anterior de TODOS los presets del filtro. Termina AYER (zona de la
 * agencia), como los periodos.
 */
export function rangoDelTablero(ahora: Date): { desde: string; hasta: string } {
  const periodos = periodosDeTodosLosPresets(ahora).map((p) => p.periodo);
  let desde = `${ultimosMeses(ahora, 12)[0]}-01`;
  let hasta = periodos[0]!.hasta;
  for (const p of periodos) {
    if (p.anteriorDesde < desde) desde = p.anteriorDesde;
    if (p.hasta > hasta) hasta = p.hasta;
  }
  return { desde, hasta };
}

/** Tablero de un cliente cuya fuente es la demo (pura salvo por el cálculo de la demo). */
export async function tableroDesdeDemo(entrada: {
  cliente: { nombre: string; slug: string };
  escenario: string;
  ahora: Date;
  preset?: PresetPeriodo;
  seleccion?: SeleccionPeriodo;
}): Promise<TableroCliente> {
  const { cliente, escenario, ahora, seleccion } = entrada;
  const preset = entrada.preset ?? PRESET_POR_DEFECTO;
  const fuente = crearFuenteDemo(escenario, { ahora: () => ahora });
  const rango = rangoDelTablero(ahora);

  const [ga4, gsc, trends, geo] = await Promise.all([
    fuente.obtenerGa4Diario({ propiedadId: "1", ...rango }),
    fuente.obtenerGsc(rango),
    // Trends se mira con más perspectiva: el año anterior completo ayuda a ver estacionalidad.
    fuente.obtenerTrends({ desde: sumarDias(rango.hasta, -364), hasta: rango.hasta }),
    fuente.obtenerGeo(rango),
  ]);

  return construirTablero({
    cliente,
    ahora,
    preset,
    seleccion,
    snapshots: { ga4, gsc, trends, geo },
    actualizacion: {
      ga4: ga4.obtenidoEn,
      gsc: gsc.obtenidoEn,
      trends: trends.obtenidoEn,
      geo: geo.obtenidoEn,
    },
    esDemo: true,
  });
}

/**
 * Punto de entrada de la UI para el tablero de un cliente:
 * requireUser() → cliente por slug → fuentes conectadas → snapshots → construirTablero().
 * Devuelve null si el cliente no existe o está archivado (la página responde notFound()).
 *
 * Fuente `demo` → todo de ejemplo. Si no, GA4 y Meta Ads reales desde la BD; Search Console,
 * Trends y GEO se integran en T-13/T-14/T-15; hasta
 * entonces un cliente real muestra sus secciones como "sin conectar".
 * `periodo`: preset del filtro global o rango personalizado del calendario (la página lo lee
 * de ?periodo= o ?desde=&hasta=). lib/rules normaliza el personalizado: nunca falla.
 * Con cacheComponents: llamarlo dentro de un <Suspense>.
 */
export async function obtenerTableroCliente(
  slug: string,
  periodo: PresetPeriodo | SeleccionPeriodo = PRESET_POR_DEFECTO,
): Promise<TableroCliente | null> {
  const usuario = await requireUser();
  const seleccion: SeleccionPeriodo =
    typeof periodo === "string" ? { tipo: "preset", preset: periodo } : periodo;
  const tablero = await construirTableroCliente(slug, usuario, seleccion);
  return tablero ? recortarTablero(tablero, usuario) : null;
}

/**
 * Lo que puede ver este usuario del tablero. Para el equipo de la agencia, todo. Para un
 * cliente, SOLO SECCIONES_CLIENTE (ya no hay permisos por sección):
 * - Resumen: solo lo que tiene valor: fuera los KPIs sin dato o con valor 0, los grupos sin
 *   conectar o vacíos y la evolución mensual.
 * - Tráfico web: versión simplificada (`traficoParaCliente`).
 * - Anuncios: solo alcance, impresiones y clics en enlaces (`anunciosParaCliente`).
 * El resto de secciones sale null, así que esos datos NUNCA llegan a la UI ni al navegador.
 * Pura: se prueba sin BD.
 */
export function recortarTablero(tablero: TableroCliente, usuario: Usuario): TableroCliente {
  if (esAgencia(usuario)) return tablero;
  const { actualizacion } = tablero;
  return {
    ...tablero,
    resumen: tablero.resumen ? resumenParaCliente(tablero.resumen) : null,
    seo: null,
    trafico: tablero.trafico ? traficoParaCliente(tablero.trafico) : null,
    anuncios: tablero.anuncios ? anunciosParaCliente(tablero.anuncios) : null,
    tendencias: null,
    geo: null,
    actualizacion: {
      // Fuentes que alimentan el Resumen.
      gsc: actualizacion.gsc,
      ga4: actualizacion.ga4,
      metaAds: actualizacion.metaAds ?? null,
      trends: null,
      geo: null,
    },
  };
}

/** Un KPI se le muestra al cliente solo si tiene dato y no vale 0 (DECISIONES 2026-11-30). */
export function kpiVisibleParaCliente(kpi: Pick<Kpi, "sinDato" | "valor">): boolean {
  return kpi.sinDato !== true && kpi.valor !== 0;
}

/**
 * KPIs del Resumen que el cliente no ve, por grupo. Tráfico: sin "Usuarios orgánicos", para
 * que queden 4 tarjetas en una fila (DECISIONES 2026-12-02).
 */
const KPIS_RESUMEN_OCULTOS_CLIENTE: Partial<Record<ClaveGrupoResumen, ReadonlySet<string>>> = {
  trafico: new Set(["usuariosOrganicos"]),
};

function resumenParaCliente(resumen: SeccionResumen): SeccionResumen {
  return {
    grupos: resumen.grupos
      .filter((g) => g.conectado)
      .map((g) => ({
        ...g,
        kpis: g.kpis.filter(
          (k) => kpiVisibleParaCliente(k) && !KPIS_RESUMEN_OCULTOS_CLIENTE[g.clave]?.has(k.clave),
        ),
      }))
      .filter((g) => g.kpis.length > 0),
    evolucion: [],
  };
}

/** Series del Tráfico web que el cliente no ve. */
const SERIES_TRAFICO_INTERNAS: ReadonlySet<string> = new Set(["ingresos"]);

/**
 * Tráfico web para el rol cliente (DECISIONES 2026-12-02): una vista limpia sin métricas
 * internas que confunden o alarman. Fuera: tiempo de interacción, ingresos (KPI y serie),
 * favoritos, tasa de conversión, vistas de producto y el tiempo medio por página. Los pasos
 * del embudo (carrito, checkout, compras) solo se conservan si tienen dato y no valen 0 (un 0
 * es una señal interna: falta configurar el evento en GA4).
 */
export function traficoParaCliente(trafico: SeccionTrafico): SeccionTrafico {
  const k = trafico.kpis;
  const kpis: SeccionTrafico["kpis"] = {
    usuarios: k.usuarios,
    sesiones: k.sesiones,
    usuariosNuevos: k.usuariosNuevos,
    sesionesOrganicas: k.sesionesOrganicas,
    conversiones: k.conversiones,
  };
  // Pasos del embudo: solo con dato y distintos de 0.
  for (const clave of ["agregadosCarrito", "iniciosCheckout", "compras"] as const) {
    const kpi = k[clave];
    if (kpi && kpiVisibleParaCliente(kpi)) kpis[clave] = kpi;
  }
  return {
    ...trafico,
    kpis,
    evolucion: trafico.evolucion.filter((s) => !SERIES_TRAFICO_INTERNAS.has(s.clave)),
    paginas: trafico.paginas.map((p) => ({
      ruta: p.ruta,
      titulo: p.titulo,
      vistas: p.vistas,
      usuarios: p.usuarios,
    })),
  };
}

/**
 * Anuncios para el rol cliente (DECISIONES 2026-12-02): SOLO alcance, impresiones y clics en
 * enlaces, con lista blanca explícita. Fuera gasto, CTR, CPC, CPM, compras, valor, ROAS y
 * coste por compra, la evolución (gasto/compras/ROAS) y la tabla de campañas (presupuestos,
 * gasto por campaña). La tabla de anuncios va con FilaAnuncioCliente: solo anuncios ACTIVOS,
 * sin inversión, presupuesto ni estado, sin resultados de mensajes ni de visitas a la página,
 * y REORDENADA por impresiones (el orden por gasto con que llega delataría la inversión).
 */
export function anunciosParaCliente(anuncios: SeccionAnuncios): SeccionAnuncios {
  const k = anuncios.kpis;
  return {
    moneda: anuncios.moneda,
    kpis: { alcance: k.alcance, impresiones: k.impresiones, clicsEnlace: k.clicsEnlace },
    presupuestoVisible: false,
    tablaAnuncios: anuncios.tablaAnuncios
      // Solo anuncios activos y con impresiones (uno con gasto y 0 impresiones delataría la
      // inversión). El estado se usa para filtrar y no se envía.
      .filter((f) => f.estado === "activa" && f.impresiones > 0)
      .sort(
        (a, b) =>
          b.impresiones - a.impresiones ||
          (a.anuncio < b.anuncio ? -1 : a.anuncio > b.anuncio ? 1 : 0),
      )
      .map((f): FilaAnuncioCliente => {
        const oculto = f.resultado ? RESULTADOS_OCULTOS_CLIENTE.has(f.resultado.tipo) : false;
        return {
          anuncioId: f.anuncioId,
          anuncio: f.anuncio,
          conjunto: f.conjunto ?? "",
          campana: f.campana,
          miniatura: f.miniatura,
          miniaturaGrande: f.miniaturaGrande,
          enlaces: f.enlaces,
          resultado: oculto ? null : (f.resultado ?? null),
          ...(oculto || f.resultados === undefined ? {} : { resultados: f.resultados }),
          impresiones: f.impresiones,
          alcance: f.alcance,
          clicsEnlace: f.clicsEnlace,
          ctr: f.ctr ?? null,
          compras: f.compras ?? 0,
          variacion: variacionParaCliente(f.variacion, oculto),
        };
      }),
    tablaAnunciosDisponible: anuncios.tablaAnunciosDisponible,
    ...(anuncios.motivoSinTablaAnuncios === undefined
      ? {}
      : { motivoSinTablaAnuncios: anuncios.motivoSinTablaAnuncios }),
    ...(anuncios.coberturaAnunciosDiario === undefined
      ? {}
      : { coberturaAnunciosDiario: anuncios.coberturaAnunciosDiario }),
  };
}

/**
 * Variación de una fila de anuncio para el cliente, con lista blanca explícita (sin gasto,
 * coste por resultado, valor de compras ni ROAS). Si el resultado está oculto, su variación
 * también (delataría que existe).
 */
function variacionParaCliente(
  v: VariacionAnuncio | VariacionAnuncioCliente | null | undefined,
  resultadoOculto: boolean,
): VariacionAnuncioCliente | null {
  if (!v) return null;
  return {
    resultados: resultadoOculto ? null : v.resultados,
    impresiones: v.impresiones,
    clicsEnlace: v.clicsEnlace,
    ctr: v.ctr,
    compras: v.compras,
  };
}

/**
 * Tipos de resultado de Meta que el cliente no ve en la tabla de anuncios (DECISIONES
 * 2026-12-02): conversaciones con mensajes y visitas a la página de destino.
 */
const RESULTADOS_OCULTOS_CLIENTE: ReadonlySet<string> = new Set([
  "actions:onsite_conversion.messaging_conversation_started_7d",
  "actions:omni_landing_page_view",
  "actions:landing_page_view",
]);

/** Tablero completo del cliente por slug, si el usuario puede ver ese workspace. */
async function construirTableroCliente(
  slug: string,
  usuario: Usuario,
  seleccion: SeleccionPeriodo,
): Promise<TableroCliente | null> {
  const completo = await tableroCompletoPorSlug(slug, seleccion);
  // Otro workspace = como si no existiera (404): no revela qué clientes hay.
  if (!completo || !puedeVerCliente(usuario, completo.clientId)) return null;
  return completo.tablero;
}

/**
 * Tablero COMPLETO (sin recortar) de un cliente. Se calcula en cada request (React cache()
 * en app/(app)/clientes/[slug]/datos.ts lo deduplica dentro de la misma).
 *
 * SIN 'use cache' a propósito: se quitó al investigar consultas colgadas en dev; la causa real
 * era el pipelining de postgres.js sobre Supavisor (ver db/index.ts, max_pipeline: 1). Se puede
 * volver a cachear el tablero completo por cliente si hace falta (autorización y recorte
 * siempre fuera de la función cacheada). Ver conocimiento/tech-rules/core.md.
 *
 * Seguridad: esta función NO sabe quién pregunta y nunca debe llegar a la UI tal cual. Solo
 * la llama construirTableroCliente(), que comprueba puedeVerCliente y después recortarTablero.
 */
async function tableroCompletoPorSlug(
  slug: string,
  seleccion: SeleccionPeriodo,
): Promise<{ clientId: string; tablero: TableroCliente } | null> {
  const [cliente] = await db()
    .select({ id: clients.id, nombre: clients.name, slug: clients.slug })
    .from(clients)
    .where(and(eq(clients.slug, slug), isNull(clients.archivedAt)))
    .limit(1);
  if (!cliente) return null;

  const [tablero, [logo]] = await Promise.all([
    calcularTablero(cliente, seleccion),
    db()
      .select({ updatedAt: clientLogos.updatedAt })
      .from(clientLogos)
      .where(eq(clientLogos.clientId, cliente.id))
      .limit(1),
  ]);
  return {
    clientId: cliente.id,
    tablero: {
      ...tablero,
      cliente: { ...tablero.cliente, logoVersion: logo ? logo.updatedAt.toISOString() : null },
    },
  };
}

async function calcularTablero(
  cliente: { id: string; nombre: string; slug: string },
  seleccion: SeleccionPeriodo,
): Promise<TableroCliente> {
  const fuentes = await db()
    .select({ config: dataSources.config })
    .from(dataSources)
    .where(and(eq(dataSources.clientId, cliente.id), eq(dataSources.enabled, true)));

  const ahora = new Date();
  const datosCliente = { nombre: cliente.nombre, slug: cliente.slug };
  const demo = fuentes.find((f) => f.config.kind === "demo");
  if (demo && demo.config.kind === "demo") {
    return tableroDesdeDemo({
      cliente: datosCliente,
      escenario: demo.config.escenario,
      ahora,
      seleccion,
    });
  }

  // Fuentes reales desde la BD. Sin sincronizar → null.
  const [ga4, metaAds] = await Promise.all([
    leerSnapshotGa4({ clientId: cliente.id, baseDeDatos: db() }),
    leerSnapshotMetaAds({ clientId: cliente.id, baseDeDatos: db() }),
  ]);

  return construirTablero({
    cliente: datosCliente,
    seleccion,
    ahora: momentoDelTablero([ga4?.snapshot.obtenidoEn, metaAds?.snapshot.obtenidoEn], ahora),
    snapshots: {
      ...(ga4 ? { ga4: ga4.snapshot } : {}),
      ...(metaAds ? { metaAds: metaAds.snapshot } : {}),
    },
    actualizacion: {
      gsc: null,
      ga4: ga4 ? (ga4.ultimaSincronizacion?.toISOString() ?? ga4.snapshot.obtenidoEn) : null,
      trends: null,
      geo: null,
      metaAds: metaAds
        ? (metaAds.ultimaSincronizacion?.toISOString() ?? metaAds.snapshot.obtenidoEn)
        : null,
    },
    esDemo: false,
  });
}

/**
 * Momento con el que se calcula el periodo del tablero: la sincronización MÁS ANTIGUA de las
 * fuentes reales (o `ahora` si no hay ninguna). Así el periodo coincide con los totales
 * exactos guardados en cada sync (usuarios de GA4, alcance de Meta) y ninguna fuente aparece
 * con días sin sincronizar. Si las fuentes se sincronizaron en días distintos, la más
 * reciente cae en la estimación de sus totales no sumables (DECISIONES).
 */
export function momentoDelTablero(sincronizaciones: (string | undefined)[], ahora: Date): Date {
  const fechas = sincronizaciones.filter((s): s is string => s !== undefined).sort();
  return fechas.length > 0 ? new Date(fechas[0]!) : ahora;
}

/**
 * Datos LIGEROS de la cabecera del workspace (los pinta el layout, que persiste al cambiar de
 * sección): no calcula el tablero ni depende del periodo. `momento` es el mismo instante con el
 * que calcularTablero resuelve el periodo (momentoDelTablero sobre las syncs reales, o ahora en
 * la demo): la UI lo pasa a resolverPeriodo/limitesDelPeriodo (lib/rules/periodos, puras) y
 * obtiene exactamente el mismo periodo y límites que el servidor.
 * requireUser + puedeVerCliente: otro workspace o archivado → null (la página responde 404).
 * `conectadas`: secciones con su fuente activa y sincronizada (la demo las tiene todas); el
 * layout las usa para mostrarle a un cliente solo las pestañas con datos. Es una aproximación
 * ligera: la página de cada sección vuelve a comprobarlo con el tablero (cargarSeccion).
 *
 * Limitación conocida (rara): lee syncedAt directo, sin la validación Zod de las lecturas ni su
 * transacción. Si un snapshot guardado no cumple el contrato (la lectura lo descarta) o una sync
 * escribe a la vez, la cabecera podría mostrar un periodo de un día distinto al de los datos.
 */
export async function obtenerCabeceraCliente(slug: string): Promise<{
  cliente: { nombre: string; slug: string; logoVersion: string | null };
  esDemo: boolean;
  momento: string;
  conectadas: { trafico: boolean; anuncios: boolean };
} | null> {
  const usuario = await requireUser();
  const [cliente] = await db()
    .select({ id: clients.id, nombre: clients.name, slug: clients.slug })
    .from(clients)
    .where(and(eq(clients.slug, slug), isNull(clients.archivedAt)))
    .limit(1);
  if (!cliente || !puedeVerCliente(usuario, cliente.id)) return null;

  const [fuentes, [logo], [ga4], [meta]] = await Promise.all([
    db()
      .select({ kind: dataSources.kind })
      .from(dataSources)
      .where(and(eq(dataSources.clientId, cliente.id), eq(dataSources.enabled, true))),
    db()
      .select({ updatedAt: clientLogos.updatedAt })
      .from(clientLogos)
      .where(eq(clientLogos.clientId, cliente.id))
      .limit(1),
    db()
      .select({ syncedAt: ga4Totales.syncedAt })
      .from(ga4Totales)
      .where(and(eq(ga4Totales.clientId, cliente.id), eq(ga4Totales.tipo, "historico")))
      .limit(1),
    db()
      .select({ syncedAt: metaAdsAlcance.syncedAt })
      .from(metaAdsAlcance)
      .where(and(eq(metaAdsAlcance.clientId, cliente.id), eq(metaAdsAlcance.tipo, "historico")))
      .limit(1),
  ]);
  const ahora = new Date();
  const esDemo = fuentes.some((f) => f.kind === "demo");
  const activa = (k: string) => fuentes.some((f) => f.kind === k);
  const momento = esDemo
    ? ahora
    : momentoDelTablero(
        [
          activa("ga4") ? ga4?.syncedAt.toISOString() : undefined,
          activa("meta_ads") ? meta?.syncedAt.toISOString() : undefined,
        ],
        ahora,
      );
  return {
    cliente: {
      nombre: cliente.nombre,
      slug: cliente.slug,
      logoVersion: logo ? logo.updatedAt.toISOString() : null,
    },
    esDemo,
    momento: momento.toISOString(),
    conectadas: {
      trafico: esDemo || (activa("ga4") && ga4 !== undefined),
      // La demo no trae Meta Ads.
      anuncios: !esDemo && activa("meta_ads") && meta !== undefined,
    },
  };
}

/** inArray con una lista vacía no filtra nada en algunos drivers: un uuid imposible lo evita. */
function sinVacio(ids: string[]): string[] {
  return ids.length > 0 ? ids : ["00000000-0000-0000-0000-000000000000"];
}

/** Clientes activos, por nombre (para /clientes y el selector). */
export async function listarClientes(): Promise<{ nombre: string; slug: string }[]> {
  const usuario = await requireUser();
  return db()
    .select({ nombre: clients.name, slug: clients.slug })
    .from(clients)
    .where(
      esAgencia(usuario)
        ? isNull(clients.archivedAt)
        : // Un cliente: solo sus workspaces (principal y adicionales). Sin ninguno, nada.
          and(
            isNull(clients.archivedAt),
            inArray(clients.id, sinVacio(clientesDeUsuario(usuario))),
          ),
    )
    .orderBy(asc(clients.name));
}
