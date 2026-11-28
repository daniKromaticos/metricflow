/**
 * Reintento de lecturas ante errores de CONEXIÓN con Postgres (pooler de Supabase que cierra
 * una conexión inactiva, reinicio, timeout de conexión). Solo para lecturas idempotentes:
 * nunca para escrituras ni para errores de datos o permisos, que se propagan tal cual.
 */

/** Códigos de postgres.js y SQLSTATE de clase 08 (conexión) / 57P01-57P03 (cierre). */
const CODIGOS_DE_CONEXION = new Set([
  "CONNECTION_CLOSED",
  "CONNECTION_ENDED",
  "CONNECTION_DESTROYED",
  "CONNECT_TIMEOUT",
  "QUERY_TIMEOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "57P01",
  "57P02",
  "57P03",
]);

/** Código del error (o de su causa: Drizzle envuelve el error del driver en `cause`). */
export function codigoDeError(error: unknown): string | undefined {
  for (let e: unknown = error, i = 0; e && i < 4; e = (e as { cause?: unknown }).cause, i++) {
    const codigo = (e as { code?: unknown }).code;
    if (typeof codigo === "string") return codigo;
  }
  return undefined;
}

export function esErrorDeConexion(error: unknown): boolean {
  const codigo = codigoDeError(error);
  return codigo !== undefined && (CODIGOS_DE_CONEXION.has(codigo) || codigo.startsWith("08"));
}

/**
 * Ejecuta `leer`; si falla por conexión, espera `esperaMs` y lo reintenta UNA vez.
 * Registra el código del error (nunca el mensaje: puede incluir la consulta o sus parámetros).
 */
export async function leerConReintento<T>(
  etiqueta: string,
  leer: () => Promise<T>,
  esperaMs = 150,
): Promise<T> {
  try {
    return await leer();
  } catch (error) {
    if (!esErrorDeConexion(error)) {
      console.error(`[${etiqueta}] la lectura falló`, { codigo: codigoDeError(error) ?? "?" });
      throw error;
    }
    console.warn(`[${etiqueta}] error de conexión, reintentando`, { codigo: codigoDeError(error) });
    await new Promise((r) => setTimeout(r, esperaMs));
    return leer();
  }
}
