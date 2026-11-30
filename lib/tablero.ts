import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { clientLogos, clients, dataSources } from "@/db/schema";
import {
  type KpiResumen,
  PRESET_POR_DEFECTO,
  type PresetPeriodo,
  type SeccionResumen,
  type TableroCliente,
} from "@/lib/contracts";
import { esAgencia, puedeVerCliente } from "@/lib/auth/autorizacion";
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
}): Promise<TableroCliente> {
  const { cliente, escenario, ahora, preset = PRESET_POR_DEFECTO } = entrada;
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
 * `preset`: periodo del filtro global (la página lo lee de ?periodo=; inválido → por defecto).
 * Con cacheComponents: llamarlo dentro de un <Suspense>.
 */
export async function obtenerTableroCliente(
  slug: string,
  preset: PresetPeriodo = PRESET_POR_DEFECTO,
): Promise<TableroCliente | null> {
  const usuario = await requireUser();
  const tablero = await construirTableroCliente(slug, usuario, preset);
  return tablero ? recortarTablero(tablero, usuario) : null;
}

/**
 * Lo que puede ver este usuario del tablero. Para el equipo de la agencia, todo. Para un
 * cliente, SOLO el Resumen (SECCIONES_CLIENTE; ya no hay permisos por sección) y, dentro de
 * él, solo lo que tiene valor: fuera los KPIs sin dato o con valor 0, los grupos sin conectar
 * o vacíos y la evolución mensual. El resto de secciones sale null, así que esos datos NUNCA
 * llegan a la UI ni al navegador. Pura: se prueba sin BD.
 */
export function recortarTablero(tablero: TableroCliente, usuario: Usuario): TableroCliente {
  if (esAgencia(usuario)) return tablero;
  const { actualizacion } = tablero;
  return {
    ...tablero,
    resumen: tablero.resumen ? resumenParaCliente(tablero.resumen) : null,
    seo: null,
    trafico: null,
    anuncios: null,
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
export function kpiVisibleParaCliente(kpi: KpiResumen): boolean {
  return kpi.sinDato !== true && kpi.valor !== 0;
}

function resumenParaCliente(resumen: SeccionResumen): SeccionResumen {
  return {
    grupos: resumen.grupos
      .filter((g) => g.conectado)
      .map((g) => ({ ...g, kpis: g.kpis.filter(kpiVisibleParaCliente) }))
      .filter((g) => g.kpis.length > 0),
    evolucion: [],
  };
}

/** Tablero completo del cliente por slug, si el usuario puede ver ese workspace. */
async function construirTableroCliente(
  slug: string,
  usuario: Usuario,
  preset: PresetPeriodo,
): Promise<TableroCliente | null> {
  const completo = await tableroCompletoPorSlug(slug, preset);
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
  preset: PresetPeriodo,
): Promise<{ clientId: string; tablero: TableroCliente } | null> {
  const [cliente] = await db()
    .select({ id: clients.id, nombre: clients.name, slug: clients.slug })
    .from(clients)
    .where(and(eq(clients.slug, slug), isNull(clients.archivedAt)))
    .limit(1);
  if (!cliente) return null;

  const [tablero, [logo]] = await Promise.all([
    calcularTablero(cliente, preset),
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
  preset: PresetPeriodo,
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
      preset,
    });
  }

  // Fuentes reales desde la BD. Sin sincronizar → null.
  const [ga4, metaAds] = await Promise.all([
    leerSnapshotGa4({ clientId: cliente.id, baseDeDatos: db() }),
    leerSnapshotMetaAds({ clientId: cliente.id, baseDeDatos: db() }),
  ]);

  return construirTablero({
    cliente: datosCliente,
    preset,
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

/** Clientes activos, por nombre (para /clientes y el selector). */
export async function listarClientes(): Promise<{ nombre: string; slug: string }[]> {
  const usuario = await requireUser();
  return db()
    .select({ nombre: clients.name, slug: clients.slug })
    .from(clients)
    .where(
      esAgencia(usuario) || usuario.clienteId === null
        ? isNull(clients.archivedAt)
        : and(isNull(clients.archivedAt), eq(clients.id, usuario.clienteId)),
    )
    .orderBy(asc(clients.name));
}
