import { handleSchedule } from "@vercel/schedules";
import { db } from "@/db";
import { sincronizarFuentesProgramadas } from "@/lib/sources/sync-programada";

/**
 * Función PRIVADA de Vercel Schedules (trigger `schedule/v1beta` en vercel.json): solo la
 * invoca el planificador, no tiene URL pública. Por eso no pasa por requireUser(): no hay
 * usuario. No añadir rutas ni rewrites hacia ella.
 *
 * - `sync-diaria`: sincroniza todas las fuentes activas.
 * - `sync-repaso`: solo las que hoy no se sincronizaron bien (las funciones programadas no se
 *   reintentan solas).
 */
export const POST = handleSchedule(async (metadata) => {
  const soloPendientes = metadata.name === "sync-repaso";
  const resumen = await sincronizarFuentesProgramadas({ baseDeDatos: db(), soloPendientes });
  console.info("[sync-programada] fin", {
    schedule: metadata.name,
    ejecucion: metadata.executionId,
    programadaPara: metadata.scheduledAt.toISOString(),
    ...resumen,
  });
});
