import "server-only";

import { and, asc, eq, gte, lte } from "drizzle-orm";
import { dataSources, metaAdsAlcance, metaAdsDaily } from "@/db/schema";
import { MetaAdsSnapshot } from "@/lib/contracts";
import { type BaseDeDatos, datosParaLog } from "./meta-ads-sync";

/**
 * Reconstruye el MetaAdsSnapshot del tablero a partir de lo sincronizado en la BD.
 * Devuelve null si el cliente no tiene fuente Meta Ads habilitada o aún no hay fila 'historico'
 * (no se ha completado una sincronización con relleno).
 *
 * Sin requireUser: solo se llama desde lib/tablero.ts (que lo exige). No exponer en Server Actions.
 */
export async function leerSnapshotMetaAds(params: {
  clientId: string;
  baseDeDatos: BaseDeDatos;
}): Promise<{ snapshot: MetaAdsSnapshot; ultimaSincronizacion: Date | null } | null> {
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
): Promise<{ snapshot: MetaAdsSnapshot; ultimaSincronizacion: Date | null } | null> {
  const [origen] = await baseDeDatos
    .select()
    .from(dataSources)
    .where(
      and(
        eq(dataSources.clientId, clientId),
        eq(dataSources.kind, "meta_ads"),
        eq(dataSources.enabled, true),
      ),
    )
    .limit(1);
  if (!origen || origen.config.kind !== "meta_ads") return null;

  const alcances = await baseDeDatos
    .select()
    .from(metaAdsAlcance)
    .where(eq(metaAdsAlcance.clientId, clientId));
  const historico = alcances.find((t) => t.tipo === "historico");
  if (!historico) return null;

  const filas = await baseDeDatos
    .select()
    .from(metaAdsDaily)
    .where(
      and(
        eq(metaAdsDaily.clientId, clientId),
        gte(metaAdsDaily.date, historico.desde),
        lte(metaAdsDaily.date, historico.hasta),
      ),
    )
    .orderBy(asc(metaAdsDaily.date), asc(metaAdsDaily.campaignId));

  const resultado = MetaAdsSnapshot.safeParse({
    cuentaId: origen.config.adAccountId,
    moneda: historico.currency,
    zonaHoraria: historico.timeZone,
    desde: historico.desde,
    hasta: historico.hasta,
    filas: filas.map((f) => ({
      fecha: f.date,
      campanaId: f.campaignId,
      campana: f.campaignName,
      objetivo: f.objective,
      gasto: f.spend,
      impresiones: f.impressions,
      alcance: f.reach,
      clicsEnlace: f.linkClicks,
      compras: f.purchases,
      valorCompras: f.purchaseValue,
      leads: f.leads,
    })),
    alcancePorRango: alcances.map((a) => ({ desde: a.desde, hasta: a.hasta, alcance: a.reach })),
    obtenidoEn: historico.syncedAt.toISOString(),
  });

  if (!resultado.success) {
    console.error("[meta-ads-lectura] los datos guardados no cumplen el contrato MetaAdsSnapshot", {
      clientId,
      ...datosParaLog(resultado.error),
      problemas: resultado.error.issues.slice(0, 3).map((i) => i.path.join(".") + ": " + i.message),
    });
    return null;
  }
  return { snapshot: resultado.data, ultimaSincronizacion: origen.lastSyncedAt };
}
