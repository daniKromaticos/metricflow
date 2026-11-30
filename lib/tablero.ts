import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { clientLogos, clients, dataSources } from "@/db/schema";
import type { SeccionAnuncios, SeccionTablero, TableroCliente } from "@/lib/contracts";
import { esAgencia, puedeVerCliente, puedeVerSeccion } from "@/lib/auth/autorizacion";
import { requireUser, type Usuario } from "@/lib/dal";
import { calcularPeriodo, sumarDias, ultimosMeses } from "@/lib/rules/periodos";
import { construirTablero } from "@/lib/rules/tablero";
import { crearFuenteDemo } from "@/lib/sources/demo";
import { leerSnapshotGa4 } from "@/lib/sources/ga4-lectura";
import { leerSnapshotMetaAds } from "@/lib/sources/meta-ads-lectura";

/**
 * Rango que necesita el tablero: los 12 meses de las series (mes en curso incluido) y,
 * como mínimo, el periodo actual + el anterior. Termina AYER (zona de la agencia), como el periodo.
 */
export function rangoDelTablero(ahora: Date): { desde: string; hasta: string } {
  const periodo = calcularPeriodo(ahora);
  const inicioSeries = `${ultimosMeses(ahora, 12)[0]}-01`;
  const desde = inicioSeries < periodo.anteriorDesde ? inicioSeries : periodo.anteriorDesde;
  return { desde, hasta: periodo.hasta };
}

/** Tablero de un cliente cuya fuente es la demo (pura salvo por el cálculo de la demo). */
export async function tableroDesdeDemo(entrada: {
  cliente: { nombre: string; slug: string };
  escenario: string;
  ahora: Date;
}): Promise<TableroCliente> {
  const { cliente, escenario, ahora } = entrada;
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
 * Con cacheComponents: llamarlo dentro de un <Suspense>.
 */
export async function obtenerTableroCliente(slug: string): Promise<TableroCliente | null> {
  const usuario = await requireUser();
  const tablero = await construirTableroCliente(slug, usuario);
  return tablero ? recortarTablero(tablero, usuario) : null;
}

/**
 * Lo que puede ver este usuario del tablero. Para el equipo de la agencia, todo. Para un
 * cliente, solo sus secciones permitidas: el resto sale como null (y su fecha de
 * actualización también), así que esos datos NUNCA llegan a la UI ni al navegador.
 * Pura: se prueba sin BD.
 */
export function recortarTablero(tablero: TableroCliente, usuario: Usuario): TableroCliente {
  if (esAgencia(usuario)) return tablero;
  const ve = (s: SeccionTablero) => puedeVerSeccion(usuario, s);
  const { actualizacion } = tablero;
  return {
    ...tablero,
    resumen: ve("resumen") ? tablero.resumen : null,
    seo: ve("seo") ? tablero.seo : null,
    trafico: ve("trafico") ? tablero.trafico : null,
    anuncios: ve("anuncios") && tablero.anuncios ? sinPresupuestos(tablero.anuncios) : null,
    tendencias: ve("tendencias") ? tablero.tendencias : null,
    geo: ve("geo") ? tablero.geo : null,
    actualizacion: {
      // El Resumen usa GSC, GA4 y GEO: si lo ve, conserva sus fechas.
      gsc: ve("seo") || ve("resumen") ? actualizacion.gsc : null,
      ga4: ve("trafico") || ve("resumen") ? actualizacion.ga4 : null,
      trends: ve("tendencias") ? actualizacion.trends : null,
      geo: ve("geo") || ve("resumen") ? actualizacion.geo : null,
      metaAds: ve("anuncios") ? (actualizacion.metaAds ?? null) : null,
    },
  };
}

/** Los presupuestos de campaña son solo de la agencia: a un cliente no le llegan. */
function sinPresupuestos(anuncios: SeccionAnuncios): SeccionAnuncios {
  return {
    ...anuncios,
    campanas: anuncios.campanas.map((c) => ({ ...c, presupuesto: null })),
    presupuestoVisible: false,
  };
}

/** Tablero completo del cliente por slug, si el usuario puede ver ese workspace. */
async function construirTableroCliente(
  slug: string,
  usuario: Usuario,
): Promise<TableroCliente | null> {
  const completo = await tableroCompletoPorSlug(slug);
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
): Promise<{ clientId: string; tablero: TableroCliente } | null> {
  const [cliente] = await db()
    .select({ id: clients.id, nombre: clients.name, slug: clients.slug })
    .from(clients)
    .where(and(eq(clients.slug, slug), isNull(clients.archivedAt)))
    .limit(1);
  if (!cliente) return null;

  const [tablero, [logo]] = await Promise.all([
    calcularTablero(cliente),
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

async function calcularTablero(cliente: {
  id: string;
  nombre: string;
  slug: string;
}): Promise<TableroCliente> {
  const fuentes = await db()
    .select({ config: dataSources.config })
    .from(dataSources)
    .where(and(eq(dataSources.clientId, cliente.id), eq(dataSources.enabled, true)));

  const ahora = new Date();
  const datosCliente = { nombre: cliente.nombre, slug: cliente.slug };
  const demo = fuentes.find((f) => f.config.kind === "demo");
  if (demo && demo.config.kind === "demo") {
    return tableroDesdeDemo({ cliente: datosCliente, escenario: demo.config.escenario, ahora });
  }

  // Fuentes reales desde la BD. Sin sincronizar → null.
  const [ga4, metaAds] = await Promise.all([
    leerSnapshotGa4({ clientId: cliente.id, baseDeDatos: db() }),
    leerSnapshotMetaAds({ clientId: cliente.id, baseDeDatos: db() }),
  ]);

  return construirTablero({
    cliente: datosCliente,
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
