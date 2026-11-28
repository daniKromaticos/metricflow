import "server-only";

import { and, countDistinct, eq, max, min } from "drizzle-orm";
import { db } from "@/db";
import { clients, dataSources, ga4Daily, ga4Paginas, ga4Totales } from "@/db/schema";
import { requireAgencia } from "@/lib/dal";
import { ErrorGa4 } from "./ga4-errores";
import { type BaseDeDatos, bloquearGa4Cliente } from "./ga4-sync";

export type EstadoConexionGa4 = {
  propiedadId: string;
  habilitada: boolean;
  ultimaSincronizacion: Date | null;
  ultimoError: string | null;
  /** count(distinct fecha) en ga4_daily del cliente. */
  diasGuardados: number;
  /** 'YYYY-MM-DD' */
  primerDia: string | null;
  ultimoDia: string | null;
};

export type ClienteConConexionGa4 = {
  cliente: { id: string; nombre: string; slug: string };
  /** null si no tiene fuente ga4. */
  conexion: EstadoConexionGa4 | null;
};

/** Cliente (no archivado) y estado de su conexión GA4. null si el slug no existe o está archivado. */
export async function obtenerConexionGa4PorSlug(
  slug: string,
): Promise<ClienteConConexionGa4 | null> {
  await requireAgencia();
  return leerConexionGa4PorSlug(db(), slug);
}

/** Lógica pura sobre la BD (sin requireUser), inyectable en tests. */
export async function leerConexionGa4PorSlug(
  baseDeDatos: BaseDeDatos,
  slug: string,
): Promise<ClienteConConexionGa4 | null> {
  const [cliente] = await baseDeDatos
    .select({
      id: clients.id,
      nombre: clients.name,
      slug: clients.slug,
      archivado: clients.archivedAt,
    })
    .from(clients)
    .where(eq(clients.slug, slug))
    .limit(1);
  if (!cliente || cliente.archivado) return null;
  const datosCliente = { id: cliente.id, nombre: cliente.nombre, slug: cliente.slug };

  const [fuente] = await baseDeDatos
    .select()
    .from(dataSources)
    .where(and(eq(dataSources.clientId, cliente.id), eq(dataSources.kind, "ga4")))
    .limit(1);
  if (!fuente || fuente.config.kind !== "ga4") return { cliente: datosCliente, conexion: null };

  const [resumen] = await baseDeDatos
    .select({
      dias: countDistinct(ga4Daily.date),
      primero: min(ga4Daily.date),
      ultimo: max(ga4Daily.date),
    })
    .from(ga4Daily)
    .where(eq(ga4Daily.clientId, cliente.id));

  return {
    cliente: datosCliente,
    conexion: {
      propiedadId: fuente.config.propertyId,
      habilitada: fuente.enabled,
      ultimaSincronizacion: fuente.lastSyncedAt,
      ultimoError: fuente.lastSyncError,
      diasGuardados: Number(resumen?.dias ?? 0),
      primerDia: resumen?.primero ?? null,
      ultimoDia: resumen?.ultimo ?? null,
    },
  };
}

/**
 * Conecta (o cambia) la propiedad GA4 de un cliente, en una transacción con el mismo lock por
 * cliente que la sincronización. Al cambiar de propiedad se borran los históricos para no mezclar
 * datos de dos propiedades.
 */
export async function conectarPropiedad(params: {
  clientId: string;
  propiedadId: string;
  baseDeDatos: BaseDeDatos;
}): Promise<{ cambio: "nueva" | "cambiada" | "sin_cambios" | "reactivada" }> {
  const { clientId, propiedadId, baseDeDatos } = params;
  return baseDeDatos.transaction(async (tx) => {
    await bloquearGa4Cliente(tx, clientId);

    const [cliente] = await tx
      .select({ archivedAt: clients.archivedAt })
      .from(clients)
      .where(eq(clients.id, clientId))
      .limit(1);
    if (!cliente) throw new ErrorGa4("El cliente no existe.", "otro");
    if (cliente.archivedAt) {
      throw new ErrorGa4("El cliente está archivado; no se puede conectar GA4.", "otro");
    }

    const [fuente] = await tx
      .select()
      .from(dataSources)
      .where(and(eq(dataSources.clientId, clientId), eq(dataSources.kind, "ga4")))
      .limit(1)
      .for("update");

    if (!fuente) {
      await tx.insert(dataSources).values({
        clientId,
        kind: "ga4",
        config: { kind: "ga4", propertyId: propiedadId },
        enabled: true,
      });
      return { cambio: "nueva" as const };
    }

    if (fuente.config.kind === "ga4" && fuente.config.propertyId === propiedadId) {
      if (!fuente.enabled) {
        await tx.update(dataSources).set({ enabled: true }).where(eq(dataSources.id, fuente.id));
        return { cambio: "reactivada" as const };
      }
      return { cambio: "sin_cambios" as const };
    }

    await tx
      .update(dataSources)
      .set({
        config: { kind: "ga4", propertyId: propiedadId },
        enabled: true,
        lastSyncedAt: null,
        lastSyncError: null,
      })
      .where(eq(dataSources.id, fuente.id));
    await tx.delete(ga4Daily).where(eq(ga4Daily.clientId, clientId));
    await tx.delete(ga4Totales).where(eq(ga4Totales.clientId, clientId));
    await tx.delete(ga4Paginas).where(eq(ga4Paginas.clientId, clientId));
    return { cambio: "cambiada" as const };
  });
}
