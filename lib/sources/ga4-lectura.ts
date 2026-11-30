import "server-only";

import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { dataSources, ga4Daily, ga4Paginas, ga4Totales } from "@/db/schema";
import { Ga4Snapshot } from "@/lib/contracts";
import { type BaseDeDatos, datosParaLog, TIPO_PAGINAS } from "./ga4-sync";

/**
 * Reconstruye el Ga4Snapshot del tablero a partir de lo sincronizado en la BD.
 * Devuelve null si el cliente no tiene fuente GA4 habilitada o aún no hay totales históricos
 * (es decir, no se ha completado una sincronización con el relleno del histórico).
 *
 * Sin requireUser: solo se llama desde lib/tablero.ts (que lo exige). No exponer en Server Actions.
 */
export async function leerSnapshotGa4(params: {
  clientId: string;
  baseDeDatos: BaseDeDatos;
}): Promise<{ snapshot: Ga4Snapshot; ultimaSincronizacion: Date | null } | null> {
  const { clientId } = params;
  // Lecturas consistentes entre sí aunque una sincronización escriba a la vez.
  return params.baseDeDatos.transaction(
    async (baseDeDatos) => leerEnTransaccion(clientId, baseDeDatos as unknown as BaseDeDatos),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

async function leerEnTransaccion(
  clientId: string,
  baseDeDatos: BaseDeDatos,
): Promise<{ snapshot: Ga4Snapshot; ultimaSincronizacion: Date | null } | null> {
  const [origen] = await baseDeDatos
    .select()
    .from(dataSources)
    .where(
      and(
        eq(dataSources.clientId, clientId),
        eq(dataSources.kind, "ga4"),
        eq(dataSources.enabled, true),
      ),
    )
    .limit(1);
  if (!origen || origen.config.kind !== "ga4") return null;

  const totales = await baseDeDatos
    .select()
    .from(ga4Totales)
    .where(eq(ga4Totales.clientId, clientId));
  const historico = totales.find((t) => t.tipo === "historico");
  if (!historico) return null;

  const filas = await baseDeDatos
    .select()
    .from(ga4Daily)
    .where(
      and(
        eq(ga4Daily.clientId, clientId),
        gte(ga4Daily.date, historico.desde),
        lte(ga4Daily.date, historico.hasta),
      ),
    )
    .orderBy(asc(ga4Daily.date), asc(ga4Daily.channel), asc(ga4Daily.campaign));

  const paginas = await baseDeDatos
    .select()
    .from(ga4Paginas)
    .where(eq(ga4Paginas.clientId, clientId))
    .orderBy(desc(ga4Paginas.views), asc(ga4Paginas.path))
    .limit(100);

  // Todas las filas que no son el histórico, sin rangos repetidos (dos presets pueden compartirlo);
  // el histórico va al final.
  const vistos = new Set<string>();
  const usuariosPorRango = [
    ...totales.filter((t) => t.tipo !== "historico").sort((x, y) => x.tipo.localeCompare(y.tipo)),
    historico,
  ]
    .filter((t) => {
      const clave = `${t.desde}|${t.hasta}`;
      if (vistos.has(clave)) return false;
      vistos.add(clave);
      return true;
    })
    .map((t) => ({
      desde: t.desde,
      hasta: t.hasta,
      usuariosActivos: t.activeUsers,
      usuariosOrganicos: t.organicActiveUsers,
    }));

  const actual = totales.find((t) => t.tipo === TIPO_PAGINAS);
  const resultado = Ga4Snapshot.safeParse({
    propiedadId: origen.config.propertyId,
    moneda: historico.currency,
    zonaHoraria: historico.timeZone,
    desde: historico.desde,
    hasta: historico.hasta,
    filas: filas.map((f) => ({
      fecha: f.date,
      canal: f.channel,
      campana: f.campaign,
      sesiones: f.sessions,
      usuariosActivos: f.activeUsers,
      usuariosNuevos: f.newUsers,
      sesionesConInteraccion: f.engagedSessions,
      eventosClave: f.keyEvents,
      transacciones: f.transactions,
      ingresos: f.revenue,
      vistasProducto: f.itemViews,
      agregadosCarrito: f.addToCarts,
      agregadosFavoritos: f.addToWishlists,
      iniciosCheckout: f.beginCheckouts,
      tiempoInteraccionSeg: f.engagementSeconds,
    })),
    paginas: paginas.map((p) => ({
      ruta: p.path,
      titulo: p.title,
      vistas: p.views,
      usuariosActivos: p.activeUsers,
      tiempoInteraccionSeg: p.engagementSeconds,
    })),
    ...(actual ? { rangoPaginas: { desde: actual.desde, hasta: actual.hasta } } : {}),
    usuariosActivosTotales: historico.activeUsers,
    usuariosPorRango,
    obtenidoEn: historico.syncedAt.toISOString(),
  });

  if (!resultado.success) {
    console.error("[ga4-lectura] los datos guardados no cumplen el contrato Ga4Snapshot", {
      clientId,
      ...datosParaLog(resultado.error),
      problemas: resultado.error.issues.slice(0, 3).map((i) => i.path.join(".") + ": " + i.message),
    });
    return null;
  }
  return { snapshot: resultado.data, ultimaSincronizacion: origen.lastSyncedAt };
}
