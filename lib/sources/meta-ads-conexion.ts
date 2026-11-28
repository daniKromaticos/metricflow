import "server-only";

import { and, countDistinct, eq, max, min } from "drizzle-orm";
import { db } from "@/db";
import { clients, dataSources, metaAdsAlcance, metaAdsDaily } from "@/db/schema";
import { requireAgencia } from "@/lib/dal";
import { ErrorMetaAds } from "./meta-ads-errores";
import { type BaseDeDatos, bloquearMetaAdsCliente } from "./meta-ads-sync";

export type EstadoConexionMetaAds = {
  cuentaId: string;
  habilitada: boolean;
  ultimaSincronizacion: Date | null;
  ultimoError: string | null;
  /** count(distinct fecha) en meta_ads_daily del cliente. */
  diasGuardados: number;
  /** 'YYYY-MM-DD' */
  primerDia: string | null;
  ultimoDia: string | null;
};

export type ClienteConConexionMetaAds = {
  cliente: { id: string; nombre: string; slug: string };
  /** null si no tiene fuente meta_ads. */
  conexion: EstadoConexionMetaAds | null;
};

/** Cliente (no archivado) y estado de su conexión Meta Ads. null si el slug no existe o está archivado. */
export async function obtenerConexionMetaAdsPorSlug(
  slug: string,
): Promise<ClienteConConexionMetaAds | null> {
  await requireAgencia();
  return leerConexionMetaAdsPorSlug(db(), slug);
}

/** Lógica pura sobre la BD (sin requireUser), inyectable en tests. */
export async function leerConexionMetaAdsPorSlug(
  baseDeDatos: BaseDeDatos,
  slug: string,
): Promise<ClienteConConexionMetaAds | null> {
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
    .where(and(eq(dataSources.clientId, cliente.id), eq(dataSources.kind, "meta_ads")))
    .limit(1);
  if (!fuente || fuente.config.kind !== "meta_ads")
    return { cliente: datosCliente, conexion: null };

  const [resumen] = await baseDeDatos
    .select({
      dias: countDistinct(metaAdsDaily.date),
      primero: min(metaAdsDaily.date),
      ultimo: max(metaAdsDaily.date),
    })
    .from(metaAdsDaily)
    .where(eq(metaAdsDaily.clientId, cliente.id));

  return {
    cliente: datosCliente,
    conexion: {
      cuentaId: fuente.config.adAccountId,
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
 * Conecta (o cambia) la cuenta publicitaria de un cliente, en una transacción con el mismo lock
 * por cliente que la sincronización. Al cambiar de cuenta se borran los datos guardados para no
 * mezclar dos cuentas.
 */
export async function conectarCuenta(params: {
  clientId: string;
  cuentaId: string;
  baseDeDatos: BaseDeDatos;
}): Promise<{ cambio: "nueva" | "cambiada" | "sin_cambios" | "reactivada" }> {
  const { clientId, cuentaId, baseDeDatos } = params;
  return baseDeDatos.transaction(async (tx) => {
    await bloquearMetaAdsCliente(tx, clientId);

    const [cliente] = await tx
      .select({ archivedAt: clients.archivedAt })
      .from(clients)
      .where(eq(clients.id, clientId))
      .limit(1);
    if (!cliente) throw new ErrorMetaAds("El cliente no existe.", "desconocido");
    if (cliente.archivedAt) {
      throw new ErrorMetaAds(
        "El cliente está archivado; no se puede conectar Meta Ads.",
        "desconocido",
      );
    }

    const [fuente] = await tx
      .select()
      .from(dataSources)
      .where(and(eq(dataSources.clientId, clientId), eq(dataSources.kind, "meta_ads")))
      .limit(1)
      .for("update");

    if (!fuente) {
      await tx.insert(dataSources).values({
        clientId,
        kind: "meta_ads",
        config: { kind: "meta_ads", adAccountId: cuentaId },
        enabled: true,
      });
      return { cambio: "nueva" as const };
    }

    if (fuente.config.kind === "meta_ads" && fuente.config.adAccountId === cuentaId) {
      if (!fuente.enabled) {
        await tx.update(dataSources).set({ enabled: true }).where(eq(dataSources.id, fuente.id));
        return { cambio: "reactivada" as const };
      }
      return { cambio: "sin_cambios" as const };
    }

    await tx
      .update(dataSources)
      .set({
        config: { kind: "meta_ads", adAccountId: cuentaId },
        enabled: true,
        lastSyncedAt: null,
        lastSyncError: null,
      })
      .where(eq(dataSources.id, fuente.id));
    await tx.delete(metaAdsDaily).where(eq(metaAdsDaily.clientId, clientId));
    await tx.delete(metaAdsAlcance).where(eq(metaAdsAlcance.clientId, clientId));
    return { cambio: "cambiada" as const };
  });
}
