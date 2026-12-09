import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { clients, dataSources } from "@/db/schema";
import { hoyEnZona, ZONA_HORARIA_AGENCIA } from "@/lib/rules/periodos";
import { crearFuenteGa4 } from "./ga4";
import { datosParaLog as datosParaLogGa4, type BaseDeDatos, sincronizarGa4 } from "./ga4-sync";
import { fuenteMetaAdsDeCliente } from "./meta-ads-credencial";
import { datosParaLog as datosParaLogMeta, sincronizarMetaAds } from "./meta-ads-sync";

/**
 * Sincronización programada (Vercel Schedules, app/api/sync-diaria): recorre las fuentes
 * activas de clientes no archivados y sincroniza cada una con la misma función que el botón
 * "Sincronizar". No hay usuario: NUNCA se expone como Server Action ni ruta pública; solo la
 * llama la función privada del planificador.
 *
 * Cada fuente va en su propio try/catch: si una falla, las demás siguen. El motivo ya queda en
 * data_sources.last_sync_error (lo escribe la propia sincronización) y aquí solo se resume.
 */

/** Fuentes con sincronización. Algolia y demo no tienen (aún). */
const TIPOS_SINCRONIZABLES = ["ga4", "meta_ads"] as const;
type TipoSincronizable = (typeof TIPOS_SINCRONIZABLES)[number];

/** Cuántas fuentes se sincronizan a la vez: pocas, por las cuotas de GA4 y Meta y el pool de BD. */
export const CONCURRENCIA = 2;

export type FuenteProgramada = {
  clientId: string;
  kind: TipoSincronizable;
  lastSyncedAt: Date | null;
  lastSyncError: string | null;
};

export type ResumenSyncProgramada = {
  total: number;
  ok: number;
  fallidas: { clientId: string; kind: TipoSincronizable }[];
};

/** Sincroniza una fuente; se inyecta en los tests. Debe lanzar si falla. */
export type Sincronizador = (fuente: FuenteProgramada, baseDeDatos: BaseDeDatos) => Promise<void>;

const sincronizadorReal: Sincronizador = async ({ clientId, kind }, baseDeDatos) => {
  if (kind === "ga4") {
    await sincronizarGa4({ clientId, fuente: crearFuenteGa4(), baseDeDatos });
  } else {
    await sincronizarMetaAds({
      clientId,
      fuente: await fuenteMetaAdsDeCliente(baseDeDatos, clientId),
      baseDeDatos,
    });
  }
};

/**
 * Pendiente = no se ha sincronizado bien hoy (zona de la agencia): nunca sincronizada, con
 * error en la última o la última es de un día anterior. Lo usa el repaso tras la sync diaria.
 */
export function estaPendiente(fuente: FuenteProgramada, ahora: Date): boolean {
  if (fuente.lastSyncError !== null || fuente.lastSyncedAt === null) return true;
  return (
    hoyEnZona(fuente.lastSyncedAt, ZONA_HORARIA_AGENCIA) < hoyEnZona(ahora, ZONA_HORARIA_AGENCIA)
  );
}

/** Fuentes activas sincronizables de clientes no archivados. */
export async function listarFuentesProgramadas(
  baseDeDatos: BaseDeDatos,
): Promise<FuenteProgramada[]> {
  const filas = await baseDeDatos
    .select({
      clientId: dataSources.clientId,
      kind: dataSources.kind,
      lastSyncedAt: dataSources.lastSyncedAt,
      lastSyncError: dataSources.lastSyncError,
    })
    .from(dataSources)
    .innerJoin(clients, eq(clients.id, dataSources.clientId))
    .where(
      and(
        eq(dataSources.enabled, true),
        inArray(dataSources.kind, [...TIPOS_SINCRONIZABLES]),
        isNull(clients.archivedAt),
      ),
    );
  return filas.filter((f): f is FuenteProgramada =>
    (TIPOS_SINCRONIZABLES as readonly string[]).includes(f.kind),
  );
}

export async function sincronizarFuentesProgramadas(opciones: {
  baseDeDatos: BaseDeDatos;
  /** true: solo las pendientes (repaso). false: todas (sync diaria). */
  soloPendientes: boolean;
  ahora?: Date;
  sincronizar?: Sincronizador;
}): Promise<ResumenSyncProgramada> {
  const { baseDeDatos, soloPendientes } = opciones;
  const ahora = opciones.ahora ?? new Date();
  const sincronizar = opciones.sincronizar ?? sincronizadorReal;

  const todas = await listarFuentesProgramadas(baseDeDatos);
  const cola = soloPendientes ? todas.filter((f) => estaPendiente(f, ahora)) : todas;
  const resumen: ResumenSyncProgramada = { total: cola.length, ok: 0, fallidas: [] };

  let siguiente = 0;
  async function trabajador() {
    while (siguiente < cola.length) {
      const fuente = cola[siguiente++]!;
      try {
        await sincronizar(fuente, baseDeDatos);
        resumen.ok++;
      } catch (error) {
        resumen.fallidas.push({ clientId: fuente.clientId, kind: fuente.kind });
        const datos = fuente.kind === "ga4" ? datosParaLogGa4(error) : datosParaLogMeta(error);
        console.error("[sync-programada] falló una fuente", {
          clientId: fuente.clientId,
          kind: fuente.kind,
          ...datos,
        });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCIA, cola.length) }, trabajador));
  return resumen;
}
