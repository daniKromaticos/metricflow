import "server-only";

import { and, eq, gte, isNull, lte, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { dataSources, ga4Daily } from "@/db/schema";
import type { FuenteGa4 } from "@/lib/contracts";
import { ErrorGa4 } from "./ga4-errores";

/** Primera sincronización: cuántos días hacia atrás. */
export const DIAS_PRIMERA_SINCRONIZACION = 90;
/** GA4 reprocesa datos recientes: se vuelve a pedir este margen antes de la última sync. */
export const DIAS_SOLAPE = 3;
const TAMANO_LOTE = 1000;

/** Cualquier instancia Drizzle de Postgres (postgres-js en producción, PGlite en tests). */
export type BaseDeDatos = PgDatabase<PgQueryResultHKT, typeof import("@/db/schema")>;

export type ResultadoSincronizacion = {
  desde: string;
  hasta: string;
  filas: number;
  /** true si otra sincronización más reciente ya escribió y esta no tocó nada. */
  omitida?: boolean;
};

/**
 * Datos seguros para el log. Los GaxiosError pueden traer headers y tokens: nunca se registra el
 * objeto entero; el mensaje solo si es un ErrorGa4 (escrito por nosotros).
 */
export function datosParaLog(error: unknown): { name?: string; code?: unknown; message?: string } {
  const e = error as { name?: unknown; code?: unknown } | null | undefined;
  return {
    name: typeof e?.name === "string" ? e.name : undefined,
    code: typeof e?.code === "string" || typeof e?.code === "number" ? e.code : undefined,
    message: error instanceof ErrorGa4 ? error.message : undefined,
  };
}

const aFechaIso = (d: Date) => d.toISOString().slice(0, 10);

function restarDias(d: Date, dias: number): Date {
  return new Date(d.getTime() - dias * 86_400_000);
}

/**
 * Descarga de GA4 el rango pendiente de un cliente y lo guarda en ga4_daily.
 * Todo o nada: si algo falla no queda nada a medias y el motivo se guarda en
 * data_sources.last_sync_error.
 *
 * "Hoy" se calcula en UTC; el día parcial de hoy se sobrescribe en la siguiente sincronización.
 */
export async function sincronizarGa4(opciones: {
  clientId: string;
  fuente: FuenteGa4;
  baseDeDatos: BaseDeDatos;
  ahora?: Date;
}): Promise<ResultadoSincronizacion> {
  const { clientId, fuente, baseDeDatos } = opciones;
  const ahora = opciones.ahora ?? new Date();

  // Se fija en cuanto se localiza la fuente; sirve para registrar el error.
  let origenId: string | undefined;

  try {
    // 1. Fuera de transacción: configuración y rango.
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
    if (!origen || origen.config.kind !== "ga4") {
      throw new ErrorGa4("Este cliente no tiene una fuente GA4 activa. Conéctala primero.", "otro");
    }
    origenId = origen.id;
    const propiedadId = origen.config.propertyId;

    const hasta = aFechaIso(ahora);
    const desde = aFechaIso(
      restarDias(
        origen.lastSyncedAt ?? ahora,
        origen.lastSyncedAt ? DIAS_SOLAPE : DIAS_PRIMERA_SINCRONIZACION,
      ),
    );

    // 2. Fuera de transacción: la llamada de red puede tardar segundos y no debe retener una
    // conexión del pooler ni dejar la sesión "idle in transaction".
    const snapshot = await fuente.obtenerDiario({ propiedadId, desde, hasta });

    // 3. Transacción corta: solo escritura.
    return await baseDeDatos.transaction(async (tx) => {
      // Las escrituras del mismo cliente se serializan; cada sincronización reemplaza SU rango.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"ga4:" + clientId}))`);

      // La fuente no debe haber cambiado mientras se esperaba a GA4.
      const [vigente] = await tx
        .select({
          enabled: dataSources.enabled,
          config: dataSources.config,
          lastSyncedAt: dataSources.lastSyncedAt,
        })
        .from(dataSources)
        .where(eq(dataSources.id, origen.id))
        .limit(1)
        // Bloquea también frente a un UPDATE de config que no toma el advisory lock.
        .for("update");
      if (
        !vigente ||
        !vigente.enabled ||
        vigente.config.kind !== "ga4" ||
        vigente.config.propertyId !== propiedadId
      ) {
        throw new ErrorGa4(
          "La configuración de GA4 cambió durante la sincronización; vuelve a intentarlo.",
          "otro",
        );
      }

      // Otra sincronización más reciente ya escribió: no se pisan sus datos.
      if (vigente.lastSyncedAt && vigente.lastSyncedAt > ahora) {
        return { desde, hasta, filas: 0, omitida: true };
      }

      await tx
        .delete(ga4Daily)
        .where(
          and(
            eq(ga4Daily.clientId, clientId),
            gte(ga4Daily.date, desde),
            lte(ga4Daily.date, hasta),
          ),
        );

      const filas = snapshot.filas.map((f) => ({
        clientId,
        date: f.fecha,
        channel: f.canal,
        campaign: f.campana,
        sessions: f.sesiones,
        activeUsers: f.usuariosActivos,
        newUsers: f.usuariosNuevos,
        engagedSessions: f.sesionesConInteraccion,
        keyEvents: f.eventosClave,
        transactions: f.transacciones,
        revenue: f.ingresos,
        engagementSeconds: f.tiempoInteraccionSeg,
        currency: snapshot.moneda,
        syncedAt: ahora,
      }));
      for (let i = 0; i < filas.length; i += TAMANO_LOTE) {
        await tx.insert(ga4Daily).values(filas.slice(i, i + TAMANO_LOTE));
      }

      await tx
        .update(dataSources)
        .set({
          // greatest ignora NULL: nunca retrocede.
          lastSyncedAt: sql`greatest(${dataSources.lastSyncedAt}, ${ahora.toISOString()}::timestamptz)`,
          lastSyncError: null,
        })
        .where(eq(dataSources.id, origen.id));

      return { desde, hasta, filas: snapshot.filas.length };
    });
  } catch (error) {
    // Los mensajes de ErrorGa4 están pensados para el equipo; cualquier otro (p. ej. de la
    // base de datos) podría incluir SQL o valores, así que se sustituye por uno genérico.
    const mensaje =
      error instanceof ErrorGa4
        ? error.message
        : "No se pudo completar la sincronización de GA4. Revisa los registros del servidor.";
    console.error("[ga4-sync] falló la sincronización", { clientId, ...datosParaLog(error) });
    if (origenId) {
      try {
        await baseDeDatos
          .update(dataSources)
          .set({ lastSyncError: mensaje })
          .where(
            and(
              eq(dataSources.id, origenId),
              // Un fallo tardío no deja un error sobre un éxito más reciente.
              or(isNull(dataSources.lastSyncedAt), lte(dataSources.lastSyncedAt, ahora)),
            ),
          );
      } catch (errorAlGuardar) {
        console.error("[ga4-sync] no se pudo guardar lastSyncError", datosParaLog(errorAlGuardar));
      }
    }
    throw error instanceof ErrorGa4 ? error : new ErrorGa4(mensaje, "otro");
  }
}
