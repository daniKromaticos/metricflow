import "server-only";

import { and, countDistinct, eq, max, min } from "drizzle-orm";
import { db } from "@/db";
import {
  clients,
  dataSources,
  metaAdsAlcance,
  metaAdsAlcanceCampana,
  metaAdsAnuncios,
  metaAdsAnunciosDiario,
  metaAdsAnunciosDiarioCobertura,
  metaAdsAnunciosPeriodo,
  metaAdsCampaigns,
  metaAdsDaily,
} from "@/db/schema";
import type { CredencialMetaCliente, OrigenCredencialMeta } from "@/lib/contracts";
import { requireAgencia } from "@/lib/dal";
import { guardarSecreto } from "@/lib/vault";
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
  /** "cliente" si la fuente tiene un token propio en Vault; nunca expone el secreto. */
  credencial: OrigenCredencialMeta;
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
      credencial: fuente.secretId ? "cliente" : "agencia",
    },
  };
}

/**
 * Conecta (o cambia) la cuenta publicitaria de un cliente, en una transacción con el mismo lock
 * por cliente que la sincronización. Al cambiar de cuenta se borran los datos guardados para no
 * mezclar dos cuentas. `credencial`: undefined = no tocar; "agencia" = secretId a null; objeto =
 * guarda el secreto en Vault (en la misma transacción) y apunta a él. El trigger de la BD borra el
 * secreto anterior al cambiar o anular secret_id. Cambiar solo la credencial no borra datos.
 */
export async function conectarCuenta(params: {
  clientId: string;
  cuentaId: string;
  baseDeDatos: BaseDeDatos;
  credencial?: CredencialMetaCliente | "agencia";
}): Promise<{ cambio: "nueva" | "cambiada" | "sin_cambios" | "reactivada" }> {
  const { clientId, cuentaId, baseDeDatos, credencial } = params;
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

    // undefined = sin cambios; null = a la agencia; id = secreto nuevo (el trigger borra el previo).
    let secretId: string | null | undefined;
    if (credencial === "agencia") secretId = null;
    else if (credencial) {
      secretId = await guardarSecreto(tx, JSON.stringify(credencial), `meta_ads:${clientId}`);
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
        secretId: secretId ?? null,
      });
      return { cambio: "nueva" as const };
    }

    if (fuente.config.kind === "meta_ads" && fuente.config.adAccountId === cuentaId) {
      const cambios: Partial<typeof dataSources.$inferInsert> = {};
      if (secretId !== undefined) {
        cambios.secretId = secretId;
        cambios.lastSyncError = null;
      }
      if (!fuente.enabled) cambios.enabled = true;
      if (Object.keys(cambios).length > 0) {
        await tx.update(dataSources).set(cambios).where(eq(dataSources.id, fuente.id));
      }
      return { cambio: fuente.enabled ? ("sin_cambios" as const) : ("reactivada" as const) };
    }

    await tx
      .update(dataSources)
      .set({
        config: { kind: "meta_ads", adAccountId: cuentaId },
        enabled: true,
        lastSyncedAt: null,
        lastSyncError: null,
        ...(secretId !== undefined ? { secretId } : {}),
      })
      .where(eq(dataSources.id, fuente.id));
    // Todas las tablas de datos de la cuenta anterior, no solo daily y alcance.
    for (const tabla of [
      metaAdsDaily,
      metaAdsAlcance,
      metaAdsCampaigns,
      metaAdsAlcanceCampana,
      metaAdsAnunciosPeriodo,
      metaAdsAnuncios,
      metaAdsAnunciosDiario,
      metaAdsAnunciosDiarioCobertura,
    ]) {
      await tx.delete(tabla).where(eq(tabla.clientId, clientId));
    }
    return { cambio: "cambiada" as const };
  });
}
