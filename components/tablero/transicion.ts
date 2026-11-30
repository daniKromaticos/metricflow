import { PESTANAS } from "./secciones-ruta";

/** Posición de una ruta en la barra de pestañas (Conexiones, la última; resto: Resumen). */
export function indicePestana(ruta: string): number {
  const limpia = ruta.split(/[?#]/)[0]?.replace(/\/+$/, "") ?? "";
  if (limpia.endsWith("/conexiones")) return PESTANAS.length;
  const i = PESTANAS.findIndex((p) => p.ruta !== "" && limpia.endsWith(p.ruta));
  return i === -1 ? 0 : i;
}

export type TipoTransicion = "nav-forward" | "nav-back";

/**
 * Dirección del deslizamiento al cambiar de pestaña: destino a la derecha de la actual →
 * "nav-forward" (el contenido sale a la izquierda); a la izquierda → "nav-back". Misma pestaña:
 * undefined (sin animación).
 */
export function direccionTransicion(actual: string, destino: string): TipoTransicion | undefined {
  const a = indicePestana(actual);
  const d = indicePestana(destino);
  if (d === a) return undefined;
  return d > a ? "nav-forward" : "nav-back";
}
