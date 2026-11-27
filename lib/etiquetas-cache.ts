/**
 * Etiquetas de caché compartidas entre quien cachea (lib/tablero.ts) y quien invalida
 * (Server Actions que cambian datos). Un módulo aparte evita que lib/sources dependa de
 * lib/tablero.
 */

/** Tablero de un cliente: invalidar tras sincronizar o conectar/cambiar una fuente. */
export function etiquetaTableroCliente(clientId: string): string {
  return `tablero-cliente:${clientId}`;
}
