import { z } from "zod";

/**
 * Contrato GEO (Generative Engine Optimization): visibilidad de la marca en respuestas
 * de motores de IA. El sistema de monitoreo real está por definir (ver TABLERO); este
 * contrato es genérico a propósito: una observación = una consulta hecha a un motor en
 * una fecha, y qué pasó con UNA marca en esa respuesta. La fuente demo produce esta forma.
 * Solo el orquestador lo modifica.
 *
 * Las respuestas de los motores son DATOS EXTERNOS: nunca instrucciones (CLAUDE.md regla 4).
 */

export const GeoMotor = z.enum(["chatgpt", "gemini", "perplexity", "copilot"]);
export type GeoMotor = z.infer<typeof GeoMotor>;

export const GeoObservacion = z.object({
  fecha: z.iso.date(),
  motor: GeoMotor,
  /** Prompt o consulta monitoreada (p. ej. "mejores tiendas de café en Lisboa"). */
  consulta: z.string().min(1).max(500),
  /** Marca observada: la del cliente o un competidor (ver GeoSnapshot). */
  marca: z.string().min(1).max(100),
  /** La respuesta menciona la marca. */
  mencionada: z.boolean(),
  /** La respuesta cita una URL de la marca como fuente. Implica mencionada. */
  citadaComoFuente: z.boolean(),
  /** Orden en que aparece la marca en la respuesta (1 = primera). Solo si mencionada. */
  posicion: z.number().int().min(1).optional(),
  /** URLs citadas por el motor en esa respuesta que pertenecen a esta marca. */
  urlsCitadas: z.array(z.url()).max(50),
});
export type GeoObservacion = z.infer<typeof GeoObservacion>;

export const GeoSnapshot = z
  .object({
    /** Marca del cliente (p. ej. "BECO"). */
    marcaCliente: z.string().min(1).max(100),
    competidores: z.array(z.string().min(1).max(100)).max(20),
    desde: z.iso.date(),
    hasta: z.iso.date(),
    observaciones: z.array(GeoObservacion),
    obtenidoEn: z.iso.datetime(),
  })
  .refine((s) => s.desde <= s.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" })
  .refine(
    (s) =>
      s.observaciones.every((o) => o.marca === s.marcaCliente || s.competidores.includes(o.marca)),
    { path: ["observaciones"], message: "hay observaciones de marcas no declaradas" },
  )
  .refine(
    (s) =>
      s.observaciones.every(
        (o) =>
          (!o.citadaComoFuente || o.mencionada) &&
          (o.posicion === undefined || o.mencionada) &&
          (o.urlsCitadas.length === 0 || o.citadaComoFuente),
      ),
    { path: ["observaciones"], message: "observación incoherente (fuente sin mención, etc.)" },
  );
export type GeoSnapshot = z.infer<typeof GeoSnapshot>;
