import { z } from "zod";

/**
 * Contrato de Google Search Console (API searchanalytics.query). Lo producen lib/sources
 * (gsc.ts y demo.ts) y lo consume lib/rules. Solo el orquestador lo modifica.
 */

const entero = z.number().int().nonnegative();

/** Propiedad de Search Console: "sc-domain:ejemplo.com" o una URL con prefijo ("https://…/"). */
export const GscSitio = z
  .string()
  .regex(/^(sc-domain:[a-z0-9.-]+|https?:\/\/\S+\/)$/i, "Propiedad de Search Console inválida");

export const GscDispositivo = z.enum(["DESKTOP", "MOBILE", "TABLET"]);
export type GscDispositivo = z.infer<typeof GscDispositivo>;

/**
 * Fila por día × consulta × página × país × dispositivo.
 * El CTR NO se guarda: es clics / impresiones (lo calcula lib/rules).
 * La posición es la media de GSC para esa fila; para agregar se pondera por impresiones.
 */
export const GscFila = z.object({
  fecha: z.iso.date(),
  consulta: z.string().min(1).max(500),
  pagina: z.url(),
  /** País ISO 3166-1 alfa-3 en minúsculas, como lo devuelve GSC (p. ej. "arg", "prt"). */
  pais: z.string().regex(/^[a-z]{3}$/),
  dispositivo: GscDispositivo,
  clics: entero,
  impresiones: entero,
  posicion: z.number().min(1).finite(),
});
export type GscFila = z.infer<typeof GscFila>;

/**
 * Totales por día (consulta solo por fecha). Son los totales REALES: las filas con
 * consulta omiten las búsquedas anonimizadas, así que su suma es menor que esto.
 */
export const GscTotalDiario = z.object({
  fecha: z.iso.date(),
  clics: entero,
  impresiones: entero,
  posicion: z.number().min(1).finite(),
});
export type GscTotalDiario = z.infer<typeof GscTotalDiario>;

export const GscSnapshot = z
  .object({
    sitio: GscSitio,
    desde: z.iso.date(),
    hasta: z.iso.date(),
    totalesDiarios: z.array(GscTotalDiario),
    filas: z.array(GscFila),
    obtenidoEn: z.iso.datetime(),
  })
  .refine((s) => s.desde <= s.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" })
  .refine(
    (s) => [...s.totalesDiarios, ...s.filas].every((f) => f.fecha >= s.desde && f.fecha <= s.hasta),
    { path: ["filas"], message: "hay filas fuera del rango" },
  )
  .refine((s) => s.filas.every((f) => f.clics <= f.impresiones), {
    path: ["filas"],
    message: "hay filas con más clics que impresiones",
  });
export type GscSnapshot = z.infer<typeof GscSnapshot>;
