import "server-only";

import { and, asc, eq, gte, lte } from "drizzle-orm";
import {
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
import { MetaAdsSnapshot } from "@/lib/contracts";
import { type BaseDeDatos, datosParaLog } from "./meta-ads-sync";
import { rangosUnicos } from "./tipos-periodo";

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

  // Si el cliente aún no se re-sincronizó tras la migración, estas tablas están vacías: se
  // devuelven arrays vacíos sin fallar.
  const campanas = await baseDeDatos
    .select()
    .from(metaAdsCampaigns)
    .where(eq(metaAdsCampaigns.clientId, clientId))
    .orderBy(asc(metaAdsCampaigns.campaignId));
  const alcancesCampana = await baseDeDatos
    .select()
    .from(metaAdsAlcanceCampana)
    .where(eq(metaAdsAlcanceCampana.clientId, clientId))
    .orderBy(asc(metaAdsAlcanceCampana.campaignId), asc(metaAdsAlcanceCampana.tipo));

  const anunciosPeriodo = await baseDeDatos
    .select()
    .from(metaAdsAnunciosPeriodo)
    .where(eq(metaAdsAnunciosPeriodo.clientId, clientId))
    .orderBy(asc(metaAdsAnunciosPeriodo.adId), asc(metaAdsAnunciosPeriodo.tipo));
  const anuncios = await baseDeDatos
    .select()
    .from(metaAdsAnuncios)
    .where(eq(metaAdsAnuncios.clientId, clientId))
    .orderBy(asc(metaAdsAnuncios.adId));

  // Sin cobertura (aún no se sincronizó con el diario por anuncio) = sin histórico: [] y null.
  const [cobertura] = await baseDeDatos
    .select()
    .from(metaAdsAnunciosDiarioCobertura)
    .where(eq(metaAdsAnunciosDiarioCobertura.clientId, clientId))
    .limit(1);
  const diario = cobertura
    ? await baseDeDatos
        .select()
        .from(metaAdsAnunciosDiario)
        .where(
          and(
            eq(metaAdsAnunciosDiario.clientId, clientId),
            gte(metaAdsAnunciosDiario.date, cobertura.desde),
            lte(metaAdsAnunciosDiario.date, cobertura.hasta),
          ),
        )
        .orderBy(asc(metaAdsAnunciosDiario.date), asc(metaAdsAnunciosDiario.adId))
    : [];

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
      clics: f.clicks,
      visitasPaginaDestino: f.landingPageViews,
      visitasPerfilInstagram: f.igProfileVisits,
      resultados: f.results,
      tipoResultado: f.resultIndicator,
    })),
    // Sin rangos repetidos (dos presets pueden compartirlo).
    alcancePorRango: rangosUnicos(
      alcances.map((a) => ({ desde: a.desde, hasta: a.hasta, alcance: a.reach })),
    ),
    campanas: campanas.map((c) => ({
      campanaId: c.campaignId,
      nombre: c.name,
      estado: c.status,
      presupuesto:
        c.budgetType === "conjuntos"
          ? { tipo: "conjuntos" }
          : { tipo: c.budgetType, importe: c.budgetAmount ?? 0 },
    })),
    alcancePorCampana: [
      ...new Map(
        alcancesCampana.map((a) => [
          `${a.campaignId}|${a.desde}|${a.hasta}`,
          { campanaId: a.campaignId, desde: a.desde, hasta: a.hasta, alcance: a.reach },
        ]),
      ).values(),
    ],
    // Sin repetir (anuncio, rango): dos presets pueden compartir rango.
    anunciosPorRango: [
      ...new Map(
        anunciosPeriodo.map((a) => [
          `${a.adId}|${a.desde}|${a.hasta}`,
          {
            anuncioId: a.adId,
            anuncio: a.adName,
            conjunto: a.adsetName,
            campanaId: a.campaignId,
            desde: a.desde,
            hasta: a.hasta,
            gasto: a.spend,
            impresiones: a.impressions,
            alcance: a.reach,
            clicsEnlace: a.linkClicks,
            clics: a.clicks,
            compras: a.purchases,
            valorCompras: a.purchaseValue,
            resultados: a.results,
            tipoResultado: a.resultIndicator,
          },
        ]),
      ).values(),
    ],
    anuncios: anuncios.map((a) => ({
      anuncioId: a.adId,
      nombre: a.name,
      campanaId: a.campaignId,
      estado: a.status,
      miniatura: a.thumbnailUrl,
      miniaturaGrande: a.thumbnailUrlLarge,
      enlaces: {
        instagram: a.instagramUrl,
        facebook: a.facebookUrl,
        vistaPrevia: a.previewUrl,
      },
    })),
    anunciosDiario: diario.map((a) => ({
      fecha: a.date,
      anuncioId: a.adId,
      anuncio: a.adName,
      conjunto: a.adsetName,
      campanaId: a.campaignId,
      gasto: a.spend,
      impresiones: a.impressions,
      alcance: a.reach,
      clicsEnlace: a.linkClicks,
      clics: a.clicks,
      compras: a.purchases,
      valorCompras: a.purchaseValue,
      resultados: a.results,
      tipoResultado: a.resultIndicator,
    })),
    coberturaAnunciosDiario: cobertura ? { desde: cobertura.desde, hasta: cobertura.hasta } : null,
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
