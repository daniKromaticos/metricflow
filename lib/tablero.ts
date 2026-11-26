import "server-only";

import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { clients, dataSources } from "@/db/schema";
import type { TableroCliente } from "@/lib/contracts";
import { requireUser } from "@/lib/dal";
import { calcularPeriodo, sumarDias, ultimosMeses } from "@/lib/rules/periodos";
import { construirTablero } from "@/lib/rules/tablero";
import { crearFuenteDemo } from "@/lib/sources/demo";

/**
 * Rango que necesita el tablero: los 12 meses de las series (mes en curso incluido) y,
 * como mínimo, el periodo actual + el anterior. Termina AYER (UTC), como el periodo.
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
 * Hoy solo hay datos para clientes con fuente `demo`. Las fuentes reales (GA4 desde
 * ga4_daily, Search Console, Trends, GEO) se integran en T-11/T-13/T-14/T-15; hasta
 * entonces un cliente real muestra sus secciones como "sin conectar".
 * Con cacheComponents: llamarlo dentro de un <Suspense>.
 */
export async function obtenerTableroCliente(slug: string): Promise<TableroCliente | null> {
  await requireUser();

  const [cliente] = await db()
    .select({ id: clients.id, nombre: clients.name, slug: clients.slug })
    .from(clients)
    .where(and(eq(clients.slug, slug), isNull(clients.archivedAt)))
    .limit(1);
  if (!cliente) return null;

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

  return construirTablero({
    cliente: datosCliente,
    ahora,
    snapshots: {},
    actualizacion: { gsc: null, ga4: null, trends: null, geo: null },
    esDemo: false,
  });
}

/** Clientes activos, por nombre (para /clientes y el selector). */
export async function listarClientes(): Promise<{ nombre: string; slug: string }[]> {
  await requireUser();
  return db()
    .select({ nombre: clients.name, slug: clients.slug })
    .from(clients)
    .where(isNull(clients.archivedAt))
    .orderBy(asc(clients.name));
}
