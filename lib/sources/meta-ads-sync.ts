import "server-only";

import { and, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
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
import { DIAS_HISTORICO_ANUNCIOS, type FuenteMetaAds, type RangoFechas } from "@/lib/contracts";
import { hoyEnZona, ultimosMeses } from "@/lib/rules/periodos";
import { type BaseDeDatos } from "./ga4-sync";
import type { FuenteMetaAdsExtendida } from "./meta-ads";
import { ErrorMetaAds } from "./meta-ads-errores";
import { rangosDeTodosLosPresets, rangosUnicos } from "./tipos-periodo";

export type { BaseDeDatos };

/** Primera sincronización: cuántos días hacia atrás. */
export const DIAS_PRIMERA_SINCRONIZACION = 90;
/** Meta reatribuye conversiones hasta 28 días después: se vuelve a pedir ese margen. */
export const DIAS_SOLAPE = 28;
const TAMANO_LOTE = 1000;

const aFechaIso = (d: Date) => d.toISOString().slice(0, 10);
const restarDias = (d: Date, dias: number) => new Date(d.getTime() - dias * 86_400_000);
const fechaUtc = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * Rango del diario por anuncio que hay que pedir a Meta. La ventana móvil es
 * [ayer − (DIAS_HISTORICO_ANUNCIOS − 1), ayer]. Se pide entera si no hay cobertura guardada, si
 * esta no llega al inicio de la ventana o si quedaría un hueco entre su fin y el solape; si no,
 * solo desde el solape (Meta reatribuye DIAS_SOLAPE días) hasta ayer. Así la cobertura que se
 * guarda ({inicio de la ventana, ayer}) solo afirma días que se pidieron alguna vez.
 */
export function rangoDiarioAnuncios(
  ayer: string,
  cobertura: RangoFechas | null,
): { ventana: RangoFechas; pedido: RangoFechas } {
  const ventana = {
    desde: aFechaIso(restarDias(fechaUtc(ayer), DIAS_HISTORICO_ANUNCIOS - 1)),
    hasta: ayer,
  };
  if (!cobertura || cobertura.desde > ventana.desde || cobertura.hasta < ventana.desde) {
    return { ventana, pedido: ventana };
  }
  const solape = aFechaIso(restarDias(fechaUtc(cobertura.hasta), DIAS_SOLAPE - 1));
  const desde = solape > ventana.desde ? solape : ventana.desde;
  // Hueco entre el fin de la cobertura y el inicio de lo pedido: se pide la ventana entera.
  if (desde > aFechaIso(new Date(fechaUtc(cobertura.hasta).getTime() + 86_400_000))) {
    return { ventana, pedido: ventana };
  }
  return { ventana, pedido: { desde: desde < ayer ? desde : ayer, hasta: ayer } };
}

export type ResultadoSincronizacionMetaAds = {
  desde: string;
  hasta: string;
  filas: number;
  /** true si otra sincronización más reciente ya escribió y esta no tocó nada. */
  omitida?: boolean;
};

/**
 * Datos seguros para el log: el mensaje solo si es un ErrorMetaAds (escrito por nosotros). Para el
 * resto, name y code (SQLSTATE en errores de Postgres) y constraint, también de `cause` (Drizzle
 * envuelve el error del driver); nunca el mensaje, que puede incluir SQL o valores.
 */
export function datosParaLog(error: unknown): {
  name?: string;
  code?: unknown;
  constraint?: string;
  message?: string;
} {
  type Posible = { name?: unknown; code?: unknown; constraint?: unknown; cause?: unknown } | null;
  const e = error as Posible | undefined;
  const causa = (typeof e?.cause === "object" ? e.cause : null) as Posible;
  const codigo = [e?.code, causa?.code].find((c) => typeof c === "string" || typeof c === "number");
  const restriccion = [e?.constraint, causa?.constraint].find((c) => typeof c === "string");
  return {
    name: typeof e?.name === "string" ? e.name : undefined,
    code: codigo,
    constraint: restriccion as string | undefined,
    message: error instanceof ErrorMetaAds ? error.message : undefined,
  };
}

// Vive en lib/rules/periodos (una sola definición de "hoy"); se reexporta por compatibilidad.
export { hoyEnZona };

/** Serializa las escrituras Meta Ads de un cliente (sincronización y conexión). Dentro de una transacción. */
export async function bloquearMetaAdsCliente(
  tx: Pick<BaseDeDatos, "execute">,
  clientId: string,
): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"meta_ads:" + clientId}))`);
}

/**
 * Descarga de Meta el rango pendiente de un cliente y lo guarda en meta_ads_daily y
 * meta_ads_alcance. Todo o nada: si algo falla no queda nada a medias y el motivo se guarda en
 * data_sources.last_sync_error. El rango descargado termina hoy en la zona de la cuenta; el
 * periodo y el alcance exacto usan la zona de la agencia (ZONA_HORARIA_AGENCIA).
 */
export async function sincronizarMetaAds(opciones: {
  clientId: string;
  fuente: FuenteMetaAds & Partial<Pick<FuenteMetaAdsExtendida, "obtenerCuenta">>;
  baseDeDatos: BaseDeDatos;
  ahora?: Date;
}): Promise<ResultadoSincronizacionMetaAds> {
  const { clientId, fuente, baseDeDatos } = opciones;
  const ahora = opciones.ahora ?? new Date();

  let origenId: string | undefined;
  let origenCuentaId: string | undefined;

  try {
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
    if (!origen || origen.config.kind !== "meta_ads") {
      throw new ErrorMetaAds(
        "Este cliente no tiene una fuente Meta Ads activa. Conéctala primero.",
        "desconocido",
      );
    }
    origenId = origen.id;
    const cuentaId = origen.config.adAccountId;
    origenCuentaId = cuentaId;

    // "Hoy" en la zona de la cuenta: nunca se pide un `until` posterior a su día local.
    // Sin obtenerCuenta (fuentes de prueba) se usa UTC.
    const zona = fuente.obtenerCuenta ? (await fuente.obtenerCuenta(cuentaId)).zonaHoraria : "UTC";
    const hasta = hoyEnZona(ahora, zona || "UTC");
    const menor = (a: string, b: string) => (a < b ? a : b);
    const presets = rangosDeTodosLosPresets(ahora);
    const inicioSeries = `${ultimosMeses(ahora, 12)[0]}-01`;
    // El histórico cubre la serie de 12 meses y el periodo anterior más antiguo de los presets.
    const inicioHistorico = [inicioSeries, ...presets.map((r) => r.desde)].reduce((a, b) =>
      a < b ? a : b,
    );

    const [historicoGuardado] = await baseDeDatos
      .select({ desde: metaAdsAlcance.desde })
      .from(metaAdsAlcance)
      .where(and(eq(metaAdsAlcance.clientId, clientId), eq(metaAdsAlcance.tipo, "historico")))
      .limit(1);
    // Diario por anuncio: ventana móvil hasta ayer y lo que hay que pedir según la cobertura guardada.
    const ayer = aFechaIso(restarDias(fechaUtc(hasta), 1));
    const [coberturaGuardada] = await baseDeDatos
      .select({
        desde: metaAdsAnunciosDiarioCobertura.desde,
        hasta: metaAdsAnunciosDiarioCobertura.hasta,
      })
      .from(metaAdsAnunciosDiarioCobertura)
      .where(eq(metaAdsAnunciosDiarioCobertura.clientId, clientId))
      .limit(1);
    const { ventana, pedido } = rangoDiarioAnuncios(ayer, coberturaGuardada ?? null);
    const rellenar = !historicoGuardado || historicoGuardado.desde > inicioHistorico;
    const desde = menor(
      rellenar
        ? inicioHistorico
        : aFechaIso(
            restarDias(
              origen.lastSyncedAt ?? ahora,
              origen.lastSyncedAt ? DIAS_SOLAPE : DIAS_PRIMERA_SINCRONIZACION,
            ),
          ),
      hasta,
    );

    // Un rango por tipo ('historico' y '<preset>:actual|anterior'), con `hasta` recortado a hoy.
    const rangosTipo = [
      { tipo: "historico", desde: inicioHistorico, hasta },
      ...presets.map((r) => ({ ...r, hasta: menor(r.hasta, hasta) })),
    ];
    // Los actuales por campaña: uno por preset.
    const tiposCampana = rangosTipo.filter((r) => r.tipo.endsWith(":actual"));

    // Fuera de transacción: la red puede tardar y no debe retener una conexión del pooler.
    const snapshot = await fuente.obtenerDiario({
      cuentaId,
      desde,
      hasta,
      // Sin repetir: dos presets pueden compartir rango y no se pide dos veces.
      rangosAlcance: rangosUnicos(rangosTipo).map(({ desde, hasta }) => ({ desde, hasta })),
      rangosAlcanceCampanas: rangosUnicos(tiposCampana).map(({ desde, hasta }) => ({
        desde,
        hasta,
      })),
      rangoAnunciosDiario: pedido,
    });
    // Nunca se guarda una cobertura que no se pidió.
    if (
      snapshot.coberturaAnunciosDiario?.desde !== pedido.desde ||
      snapshot.coberturaAnunciosDiario.hasta !== pedido.hasta
    ) {
      throw new ErrorMetaAds("Meta no devolvió el diario por anuncio del rango pedido.", "formato");
    }
    const alcanceDe = (r: { desde: string; hasta: string }) => {
      const e = snapshot.alcancePorRango.find((x) => x.desde === r.desde && x.hasta === r.hasta);
      if (!e) {
        throw new ErrorMetaAds(
          "Meta no devolvió el alcance de uno de los rangos pedidos.",
          "formato",
        );
      }
      return e.alcance;
    };
    const alcances = rangosTipo.map((r) => ({ ...r, alcance: alcanceDe(r) }));

    return await baseDeDatos.transaction(async (tx) => {
      await bloquearMetaAdsCliente(tx, clientId);

      const [vigente] = await tx
        .select({
          enabled: dataSources.enabled,
          config: dataSources.config,
          lastSyncedAt: dataSources.lastSyncedAt,
        })
        .from(dataSources)
        .where(eq(dataSources.id, origen.id))
        .limit(1)
        .for("update");
      if (
        !vigente ||
        !vigente.enabled ||
        vigente.config.kind !== "meta_ads" ||
        vigente.config.adAccountId !== cuentaId
      ) {
        throw new ErrorMetaAds(
          "La configuración de Meta Ads cambió durante la sincronización; vuelve a intentarlo.",
          "desconocido",
        );
      }

      if (vigente.lastSyncedAt && vigente.lastSyncedAt > ahora) {
        return { desde, hasta, filas: 0, omitida: true };
      }

      const [historicoVigente] = await tx
        .select({ desde: metaAdsAlcance.desde })
        .from(metaAdsAlcance)
        .where(and(eq(metaAdsAlcance.clientId, clientId), eq(metaAdsAlcance.tipo, "historico")))
        .limit(1)
        .for("update");
      if (historicoVigente?.desde !== historicoGuardado?.desde) {
        throw new ErrorMetaAds(
          "Los datos de Meta Ads cambiaron durante la sincronización; vuelve a intentarlo.",
          "desconocido",
        );
      }

      const [coberturaVigente] = await tx
        .select({
          desde: metaAdsAnunciosDiarioCobertura.desde,
          hasta: metaAdsAnunciosDiarioCobertura.hasta,
        })
        .from(metaAdsAnunciosDiarioCobertura)
        .where(eq(metaAdsAnunciosDiarioCobertura.clientId, clientId))
        .limit(1)
        .for("update");
      if (
        coberturaVigente?.desde !== coberturaGuardada?.desde ||
        coberturaVigente?.hasta !== coberturaGuardada?.hasta
      ) {
        throw new ErrorMetaAds(
          "Los datos de Meta Ads cambiaron durante la sincronización; vuelve a intentarlo.",
          "desconocido",
        );
      }

      await tx
        .delete(metaAdsDaily)
        .where(
          and(
            eq(metaAdsDaily.clientId, clientId),
            gte(metaAdsDaily.date, desde),
            lte(metaAdsDaily.date, hasta),
          ),
        );
      // Ventana móvil: lo anterior al inicio del histórico ya no se usa.
      await tx
        .delete(metaAdsDaily)
        .where(and(eq(metaAdsDaily.clientId, clientId), lt(metaAdsDaily.date, inicioHistorico)));

      const filas = snapshot.filas.map((f) => ({
        clientId,
        date: f.fecha,
        campaignId: f.campanaId,
        campaignName: f.campana,
        objective: f.objetivo,
        spend: f.gasto,
        impressions: f.impresiones,
        reach: f.alcance,
        linkClicks: f.clicsEnlace,
        purchases: f.compras,
        purchaseValue: f.valorCompras,
        leads: f.leads,
        clicks: f.clics,
        landingPageViews: f.visitasPaginaDestino,
        igProfileVisits: f.visitasPerfilInstagram,
        results: f.resultados,
        resultIndicator: f.tipoResultado,
        currency: snapshot.moneda,
        syncedAt: ahora,
      }));
      for (let i = 0; i < filas.length; i += TAMANO_LOTE) {
        await tx.insert(metaAdsDaily).values(filas.slice(i, i + TAMANO_LOTE));
      }

      // Diario por anuncio: se borra lo pedido (se reemplaza) y lo anterior a la ventana (purga).
      await tx
        .delete(metaAdsAnunciosDiario)
        .where(
          and(
            eq(metaAdsAnunciosDiario.clientId, clientId),
            or(
              and(
                gte(metaAdsAnunciosDiario.date, pedido.desde),
                lte(metaAdsAnunciosDiario.date, pedido.hasta),
              ),
              lt(metaAdsAnunciosDiario.date, ventana.desde),
            ),
          ),
        );
      const diario = snapshot.anunciosDiario
        .filter((a) => a.fecha >= pedido.desde && a.fecha <= pedido.hasta)
        .map((a) => ({
          clientId,
          date: a.fecha,
          adId: a.anuncioId,
          adName: a.anuncio,
          adsetName: a.conjunto,
          campaignId: a.campanaId,
          spend: a.gasto,
          impressions: a.impresiones,
          reach: a.alcance,
          linkClicks: a.clicsEnlace,
          clicks: a.clics,
          purchases: a.compras,
          purchaseValue: a.valorCompras,
          results: a.resultados,
          resultIndicator: a.tipoResultado,
          syncedAt: ahora,
        }));
      for (let i = 0; i < diario.length; i += TAMANO_LOTE) {
        await tx.insert(metaAdsAnunciosDiario).values(diario.slice(i, i + TAMANO_LOTE));
      }
      await tx
        .insert(metaAdsAnunciosDiarioCobertura)
        .values({ clientId, desde: ventana.desde, hasta: ventana.hasta, syncedAt: ahora })
        .onConflictDoUpdate({
          target: metaAdsAnunciosDiarioCobertura.clientId,
          set: { desde: ventana.desde, hasta: ventana.hasta, syncedAt: ahora },
        });

      await tx.delete(metaAdsAlcance).where(eq(metaAdsAlcance.clientId, clientId));
      await tx.insert(metaAdsAlcance).values(
        alcances.map((a) => ({
          clientId,
          tipo: a.tipo,
          desde: a.desde,
          hasta: a.hasta,
          reach: a.alcance,
          timeZone: snapshot.zonaHoraria,
          currency: snapshot.moneda,
          // Mismo `ahora` con el que se calcularon los periodos.
          syncedAt: ahora,
        })),
      );

      // Tabla de campañas: se reemplaza entera, en la misma transacción (todo o nada).
      await tx.delete(metaAdsCampaigns).where(eq(metaAdsCampaigns.clientId, clientId));
      if (snapshot.campanas.length > 0) {
        await tx.insert(metaAdsCampaigns).values(
          snapshot.campanas.map((c) => ({
            clientId,
            campaignId: c.campanaId,
            name: c.nombre,
            status: c.estado,
            budgetType: c.presupuesto.tipo,
            budgetAmount: c.presupuesto.tipo === "conjuntos" ? null : c.presupuesto.importe,
            currency: snapshot.moneda,
            syncedAt: ahora,
          })),
        );
      }
      await tx.delete(metaAdsAlcanceCampana).where(eq(metaAdsAlcanceCampana.clientId, clientId));
      // Una fila por (campaña, tipo '<preset>:actual'), aunque dos presets compartan rango.
      const alcancesCampana = tiposCampana.flatMap((r) =>
        snapshot.alcancePorCampana
          .filter((a) => a.desde === r.desde && a.hasta === r.hasta)
          .map((a) => ({
            clientId,
            campaignId: a.campanaId,
            tipo: r.tipo,
            desde: a.desde,
            hasta: a.hasta,
            reach: a.alcance,
            syncedAt: ahora,
          })),
      );
      if (alcancesCampana.length > 0) {
        await tx.insert(metaAdsAlcanceCampana).values(alcancesCampana);
      }

      // Anuncios: totales por rango (una fila por anuncio y tipo '<preset>:actual', aunque dos
      // presets compartan rango) y datos del anuncio. Ambas tablas se reemplazan enteras.
      await tx.delete(metaAdsAnunciosPeriodo).where(eq(metaAdsAnunciosPeriodo.clientId, clientId));
      const anunciosPeriodo = tiposCampana.flatMap((r) =>
        snapshot.anunciosPorRango
          .filter((a) => a.desde === r.desde && a.hasta === r.hasta)
          .map((a) => ({
            clientId,
            tipo: r.tipo,
            adId: a.anuncioId,
            adName: a.anuncio,
            adsetName: a.conjunto,
            campaignId: a.campanaId,
            desde: a.desde,
            hasta: a.hasta,
            spend: a.gasto,
            impressions: a.impresiones,
            reach: a.alcance,
            linkClicks: a.clicsEnlace,
            clicks: a.clics,
            purchases: a.compras,
            purchaseValue: a.valorCompras,
            results: a.resultados,
            resultIndicator: a.tipoResultado,
            syncedAt: ahora,
          })),
      );
      for (let i = 0; i < anunciosPeriodo.length; i += TAMANO_LOTE) {
        await tx.insert(metaAdsAnunciosPeriodo).values(anunciosPeriodo.slice(i, i + TAMANO_LOTE));
      }
      await tx.delete(metaAdsAnuncios).where(eq(metaAdsAnuncios.clientId, clientId));
      const datosAnuncios = snapshot.anuncios.map((a) => ({
        clientId,
        adId: a.anuncioId,
        name: a.nombre,
        campaignId: a.campanaId,
        status: a.estado,
        thumbnailUrl: a.miniatura,
        thumbnailUrlLarge: a.miniaturaGrande,
        instagramUrl: a.enlaces.instagram,
        facebookUrl: a.enlaces.facebook,
        previewUrl: a.enlaces.vistaPrevia,
        syncedAt: ahora,
      }));
      for (let i = 0; i < datosAnuncios.length; i += TAMANO_LOTE) {
        await tx.insert(metaAdsAnuncios).values(datosAnuncios.slice(i, i + TAMANO_LOTE));
      }

      await tx
        .update(dataSources)
        .set({
          lastSyncedAt: sql`greatest(${dataSources.lastSyncedAt}, ${ahora.toISOString()}::timestamptz)`,
          lastSyncError: null,
        })
        .where(eq(dataSources.id, origen.id));

      return { desde, hasta, filas: snapshot.filas.length };
    });
  } catch (error) {
    const mensaje =
      error instanceof ErrorMetaAds
        ? error.message
        : "No se pudo completar la sincronización de Meta Ads. Revisa los registros del servidor.";
    console.error("[meta-ads-sync] falló la sincronización", { clientId, ...datosParaLog(error) });
    if (origenId && origenCuentaId) {
      try {
        await baseDeDatos
          .update(dataSources)
          .set({ lastSyncError: mensaje })
          .where(
            and(
              eq(dataSources.id, origenId),
              // Si la cuenta cambió durante la sync, el error no pertenece a la conexión nueva.
              sql`${dataSources.config}->>'adAccountId' = ${origenCuentaId}`,
              or(isNull(dataSources.lastSyncedAt), lte(dataSources.lastSyncedAt, ahora)),
            ),
          );
      } catch (errorAlGuardar) {
        console.error(
          "[meta-ads-sync] no se pudo guardar lastSyncError",
          datosParaLog(errorAlGuardar),
        );
      }
    }
    throw error instanceof ErrorMetaAds ? error : new ErrorMetaAds(mensaje, "desconocido");
  }
}
