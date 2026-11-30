import "server-only";

import { and, eq, gte, isNull, lt, lte, or, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { dataSources, ga4Daily, ga4Paginas, ga4Totales } from "@/db/schema";
import type { Ga4Pagina } from "@/lib/contracts";
import { ultimosMeses } from "@/lib/rules/periodos";
import type { FuenteGa4Extendida } from "./ga4";
import { ErrorGa4 } from "./ga4-errores";
import { rangosDeTodosLosPresets, rangosUnicos } from "./tipos-periodo";

/** Las páginas top solo se piden para el periodo actual del preset por defecto. */
export const TIPO_PAGINAS = "28d:actual";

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

/** Serializa las escrituras GA4 de un cliente (sincronización y conexión). Dentro de una transacción. */
export async function bloquearGa4Cliente(
  tx: Pick<BaseDeDatos, "execute">,
  clientId: string,
): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"ga4:" + clientId}))`);
}

const aFechaIso = (d: Date) => d.toISOString().slice(0, 10);

function restarDias(d: Date, dias: number): Date {
  return new Date(d.getTime() - dias * 86_400_000);
}

/**
 * GA4 puede devolver la misma ruta con varios títulos y la PK es (cliente, ruta): se unen
 * sumando vistas y tiempo (usuarios = máximo, no sumable) y quedándose con el título más visto.
 */
function unirPaginasPorRuta(paginas: Ga4Pagina[]): Ga4Pagina[] {
  const mapa = new Map<string, Ga4Pagina>();
  const mejorVistas = new Map<string, number>();
  for (const p of paginas) {
    const previa = mapa.get(p.ruta);
    if (!previa) {
      mapa.set(p.ruta, { ...p });
      mejorVistas.set(p.ruta, p.vistas);
      continue;
    }
    if (p.vistas > (mejorVistas.get(p.ruta) ?? 0)) {
      previa.titulo = p.titulo;
      mejorVistas.set(p.ruta, p.vistas);
    }
    previa.vistas += p.vistas;
    previa.tiempoInteraccionSeg += p.tiempoInteraccionSeg;
    previa.usuariosActivos = Math.max(previa.usuariosActivos, p.usuariosActivos);
  }
  return [...mapa.values()];
}

/**
 * Descarga de GA4 el rango pendiente de un cliente y lo guarda en ga4_daily.
 * Todo o nada: si algo falla no queda nada a medias y el motivo se guarda en
 * data_sources.last_sync_error.
 *
 * El rango descargado termina hoy en UTC (nunca antes que el hoy de la agencia); el periodo y
 * los totales exactos usan la zona de la agencia (ZONA_HORARIA_AGENCIA). El día parcial de hoy
 * se sobrescribe en la siguiente sincronización.
 */
export async function sincronizarGa4(opciones: {
  clientId: string;
  fuente: FuenteGa4Extendida;
  baseDeDatos: BaseDeDatos;
  ahora?: Date;
}): Promise<ResultadoSincronizacion> {
  const { clientId, fuente, baseDeDatos } = opciones;
  const ahora = opciones.ahora ?? new Date();

  // Se fija en cuanto se localiza la fuente; sirve para registrar el error.
  let origenId: string | undefined;
  let origenPropiedadId: string | undefined;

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
    origenPropiedadId = propiedadId;

    const hasta = aFechaIso(ahora);
    const rangosPresets = rangosDeTodosLosPresets(ahora);
    const inicioSeries = `${ultimosMeses(ahora, 12)[0]}-01`;
    // El histórico cubre la serie de 12 meses y el periodo anterior más antiguo de los presets.
    const inicioHistorico = [inicioSeries, ...rangosPresets.map((r) => r.desde)].reduce((a, b) =>
      a < b ? a : b,
    );

    const [historicoGuardado] = await baseDeDatos
      .select({ desde: ga4Totales.desde })
      .from(ga4Totales)
      .where(and(eq(ga4Totales.clientId, clientId), eq(ga4Totales.tipo, "historico")))
      .limit(1);
    // Sin histórico (o más corto que el necesario): se rellena el rango completo.
    const rellenar = !historicoGuardado || historicoGuardado.desde > inicioHistorico;
    const desde = rellenar
      ? inicioHistorico
      : aFechaIso(
          restarDias(
            origen.lastSyncedAt ?? ahora,
            origen.lastSyncedAt ? DIAS_SOLAPE : DIAS_PRIMERA_SINCRONIZACION,
          ),
        );

    // 2. Fuera de transacción: la llamada de red puede tardar segundos y no debe retener una
    // conexión del pooler ni dejar la sesión "idle in transaction".
    // Ventana móvil: el histórico siempre empieza en inicioHistorico.
    const rangosTipo = [{ tipo: "historico", desde: inicioHistorico, hasta }, ...rangosPresets];
    const rangoPaginas = rangosTipo.find((r) => r.tipo === TIPO_PAGINAS)!;
    const [snapshot, totales] = await Promise.all([
      fuente.obtenerDiario({ propiedadId, desde, hasta }),
      fuente.obtenerTotales({
        propiedadId,
        // Sin repetir: dos presets pueden compartir rango y no se pide dos veces.
        rangos: rangosUnicos(rangosTipo).map(({ desde, hasta }) => ({ desde, hasta })),
        rangoPaginas: { desde: rangoPaginas.desde, hasta: rangoPaginas.hasta },
      }),
    ]);
    const usuariosDe = (r: { desde: string; hasta: string }) => {
      const u = totales.usuarios.find((x) => x.desde === r.desde && x.hasta === r.hasta);
      if (!u)
        throw new ErrorGa4("GA4 no devolvió los usuarios de uno de los rangos pedidos.", "otro");
      return u;
    };

    // 3. Transacción corta: solo escritura.
    return await baseDeDatos.transaction(async (tx) => {
      // Las escrituras del mismo cliente se serializan; cada sincronización reemplaza SU rango.
      await bloquearGa4Cliente(tx, clientId);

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

      // El histórico guardado no debe haber cambiado (otra sync) desde que se decidió el rango.
      const [historicoVigente] = await tx
        .select({ desde: ga4Totales.desde })
        .from(ga4Totales)
        .where(and(eq(ga4Totales.clientId, clientId), eq(ga4Totales.tipo, "historico")))
        .limit(1)
        .for("update");
      if (historicoVigente?.desde !== historicoGuardado?.desde) {
        throw new ErrorGa4(
          "Los datos de GA4 cambiaron durante la sincronización; vuelve a intentarlo.",
          "otro",
        );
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

      // Ventana móvil: lo anterior al inicio del histórico ya no se usa.
      await tx
        .delete(ga4Daily)
        .where(and(eq(ga4Daily.clientId, clientId), lt(ga4Daily.date, inicioHistorico)));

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
        itemViews: f.vistasProducto,
        addToCarts: f.agregadosCarrito,
        addToWishlists: f.agregadosFavoritos,
        beginCheckouts: f.iniciosCheckout,
        engagementSeconds: f.tiempoInteraccionSeg,
        currency: snapshot.moneda,
        syncedAt: ahora,
      }));
      for (let i = 0; i < filas.length; i += TAMANO_LOTE) {
        await tx.insert(ga4Daily).values(filas.slice(i, i + TAMANO_LOTE));
      }

      // Una fila por tipo aunque dos presets compartan rango.
      const filasTotales = rangosTipo.map(({ tipo, desde, hasta }) => {
        const u = usuariosDe({ desde, hasta });
        return {
          clientId,
          tipo,
          desde,
          hasta,
          activeUsers: u.usuariosActivos,
          organicActiveUsers: u.usuariosOrganicos,
          timeZone: totales.zonaHoraria || snapshot.zonaHoraria,
          currency: snapshot.moneda,
          // Mismo `ahora` con el que se calcularon los periodos: calcularPeriodo(synced_at) los reproduce.
          syncedAt: ahora,
        };
      });
      await tx.delete(ga4Totales).where(eq(ga4Totales.clientId, clientId));
      await tx.insert(ga4Totales).values(filasTotales);

      await tx.delete(ga4Paginas).where(eq(ga4Paginas.clientId, clientId));
      const paginas = unirPaginasPorRuta(totales.paginas).map((p) => ({
        clientId,
        path: p.ruta,
        title: p.titulo,
        desde: rangoPaginas.desde,
        hasta: rangoPaginas.hasta,
        views: p.vistas,
        activeUsers: p.usuariosActivos,
        engagementSeconds: p.tiempoInteraccionSeg,
        syncedAt: ahora,
      }));
      if (paginas.length > 0) await tx.insert(ga4Paginas).values(paginas);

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
    if (origenId && origenPropiedadId) {
      try {
        await baseDeDatos
          .update(dataSources)
          .set({ lastSyncError: mensaje })
          .where(
            and(
              eq(dataSources.id, origenId),
              // Si la propiedad cambió durante la sync, el error no pertenece a la conexión nueva.
              sql`${dataSources.config}->>'propertyId' = ${origenPropiedadId}`,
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
