/**
 * Se ejecuta una vez al arrancar el servidor, antes de atender requests.
 * Valida el entorno para fallar rápido si falta o sobra algo mal configurado.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { env } = await import("@/lib/env");
    env();
  }
}
