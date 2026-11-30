import { z } from "zod";

/**
 * Contrato de la fuente GA4. ÚNICA fuente de verdad entre lib/sources (produce),
 * db (almacena en ga4_daily) y lib/rules (consume). Los agentes no lo modifican:
 * cambios aquí los hace el orquestador.
 *
 * Granularidad: una fila por día × canal × campaña. Así cualquier periodo se calcula
 * agregando filas, sin volver a consultar GA4 (ver DECISIONES).
 */

/** ID numérico de propiedad GA4 (p. ej. "123456789"; sin el prefijo "properties/"). */
export const Ga4PropiedadId = z.string().regex(/^\d{1,20}$/, "ID de propiedad GA4 inválido");
export type Ga4PropiedadId = z.infer<typeof Ga4PropiedadId>;

const entero = z.number().int().nonnegative();
const importe = z.number().nonnegative().finite();

/** Métricas de GA4 por fila (nombres de la Data API entre paréntesis). */
export const Ga4Metricas = z.object({
  /** Sesiones (sessions). */
  sesiones: entero,
  /**
   * Usuarios activos (activeUsers) de esta fila. NO es sumable entre filas: ni entre días
   * ni entre canales/campañas del mismo día (un usuario que llega por dos canales cuenta
   * en ambas). Para un periodo usar Ga4Snapshot.usuariosActivosTotales.
   */
  usuariosActivos: entero,
  /** Usuarios nuevos (newUsers). Sumable. */
  usuariosNuevos: entero,
  /** Sesiones con interacción (engagedSessions). */
  sesionesConInteraccion: entero,
  /** Eventos clave, antes "conversiones" (keyEvents). Puede ser decimal si se ponderan. */
  eventosClave: importe,
  /** Transacciones de ecommerce (transactions). */
  transacciones: entero,
  /**
   * Ingresos por compras en la moneda de la propiedad (purchaseRevenue). Puede ser NEGATIVO:
   * los reembolsos (evento refund) restan ingresos en el día y canal en que se registran.
   */
  ingresos: z.number().finite(),
  /**
   * Embudo de ecommerce: NÚMERO DE EVENTOS (eventCount) de cada evento estándar de GA4 en la
   * fila. Sumables. Si la propiedad no envía el evento, valen 0 (p. ej. Beco no envía
   * view_item ni add_to_wishlist a 2026-11-30). Las compras son `transacciones`.
   */
  /** Vistas de producto: eventos view_item. */
  vistasProducto: entero,
  /** Agregados al carrito: eventos add_to_cart. */
  agregadosCarrito: entero,
  /** Agregados a favoritos: eventos add_to_wishlist. */
  agregadosFavoritos: entero,
  /** Inicios de checkout: eventos begin_checkout. */
  iniciosCheckout: entero,
  /**
   * Tiempo de interacción total en segundos (userEngagementDuration). Sumable.
   * Tiempo medio por sesión = tiempoInteraccionSeg / sesiones (lo calcula lib/rules).
   */
  tiempoInteraccionSeg: importe,
});
export type Ga4Metricas = z.infer<typeof Ga4Metricas>;

export const Ga4FilaDiaria = Ga4Metricas.extend({
  /** Día en la zona horaria de la propiedad (YYYY-MM-DD). */
  fecha: z.iso.date(),
  /** Grupo de canales predeterminado (sessionDefaultChannelGroup), p. ej. "Organic Search". */
  canal: z.string().min(1).max(200),
  /** Campaña de la sesión (sessionCampaignName); GA4 usa "(not set)", "(direct)", "(organic)"… */
  campana: z.string().min(1).max(500),
});
export type Ga4FilaDiaria = z.infer<typeof Ga4FilaDiaria>;

/** Página más visitada en el rango (informe aparte, por pagePath, top 100 por vistas). */
export const Ga4Pagina = z.object({
  /** Ruta sin dominio (pagePath), p. ej. "/productos/cafe". */
  ruta: z.string().min(1).max(2000),
  /** Título de la página (pageTitle); "(not set)" si GA4 no lo tiene. */
  titulo: z.string().max(500),
  /** Vistas de página (screenPageViews). */
  vistas: entero,
  /** Usuarios activos en la página en el rango (activeUsers; no sumable entre páginas). */
  usuariosActivos: entero,
  /** Tiempo de interacción total en la página, en segundos (userEngagementDuration). */
  tiempoInteraccionSeg: importe,
});
export type Ga4Pagina = z.infer<typeof Ga4Pagina>;

/** Rango cerrado de fechas (YYYY-MM-DD, zona horaria de la propiedad). */
export const Ga4Rango = z
  .object({ desde: z.iso.date(), hasta: z.iso.date() })
  .refine((r) => r.desde <= r.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
export type Ga4Rango = z.infer<typeof Ga4Rango>;

/** Usuarios activos distintos de un rango, según GA4 (no derivables de las filas). */
export const Ga4UsuariosRango = z
  .object({
    desde: z.iso.date(),
    hasta: z.iso.date(),
    /** Usuarios activos del rango, todos los canales. */
    usuariosActivos: entero,
    /** Usuarios activos del rango con sesión de canal "Organic Search". */
    usuariosOrganicos: entero,
  })
  .refine((r) => r.desde <= r.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
export type Ga4UsuariosRango = z.infer<typeof Ga4UsuariosRango>;

/** Resultado de consultar un rango de fechas a GA4. */
export const Ga4Snapshot = z
  .object({
    propiedadId: Ga4PropiedadId,
    /** Moneda de la propiedad (ISO 4217), p. ej. "EUR". */
    moneda: z.string().regex(/^[A-Z]{3}$/),
    /** Zona horaria de la propiedad (IANA), p. ej. "Europe/Madrid". */
    zonaHoraria: z.string().min(1),
    desde: z.iso.date(),
    hasta: z.iso.date(),
    filas: z.array(Ga4FilaDiaria),
    /**
     * Páginas más visitadas (máx. 100, ordenadas por vistas) del rango `rangoPaginas`;
     * si no viene, del rango completo del snapshot.
     */
    paginas: z.array(Ga4Pagina).max(100),
    /** Rango al que corresponden `paginas` (p. ej. el periodo actual del tablero). */
    rangoPaginas: Ga4Rango.optional(),
    /**
     * Usuarios activos EXACTOS (calculados por GA4) de rangos concretos, p. ej. el periodo
     * actual y el anterior del tablero. lib/rules los usa cuando el rango pedido coincide;
     * si no, estima a partir de `usuariosActivosTotales`.
     */
    usuariosPorRango: z.array(Ga4UsuariosRango).optional(),
    /**
     * Usuarios activos del rango completo, calculados por GA4 (no sumables desde las filas:
     * un usuario que vuelve varios días contaría varias veces).
     */
    usuariosActivosTotales: entero,
    /** Momento de la consulta (ISO 8601, UTC). */
    obtenidoEn: z.iso.datetime(),
  })
  .refine((s) => s.desde <= s.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" })
  .refine((s) => s.filas.every((f) => f.fecha >= s.desde && f.fecha <= s.hasta), {
    path: ["filas"],
    message: "hay filas fuera del rango",
  })
  // Garantía para ga4_daily (PK cliente × fecha × canal × campaña): la fuente agrupa
  // las filas repetidas (p. ej. "(other)") sumando métricas antes de devolverlas.
  .refine(
    (s) =>
      new Set(s.filas.map((f) => JSON.stringify([f.fecha, f.canal, f.campana]))).size ===
      s.filas.length,
    { path: ["filas"], message: "hay filas repetidas para la misma fecha, canal y campaña" },
  );
export type Ga4Snapshot = z.infer<typeof Ga4Snapshot>;

/** Propiedad GA4 accesible por la service account (para elegirla al conectar un cliente). */
export const Ga4Propiedad = z.object({
  id: Ga4PropiedadId,
  nombre: z.string(),
  /** Nombre de la cuenta de Analytics a la que pertenece. */
  cuenta: z.string(),
});
export type Ga4Propiedad = z.infer<typeof Ga4Propiedad>;

/** Parámetros de consulta: rango cerrado en la zona horaria de la propiedad. */
export const Ga4Consulta = z
  .object({
    propiedadId: Ga4PropiedadId,
    desde: z.iso.date(),
    hasta: z.iso.date(),
  })
  .refine((c) => c.desde <= c.hasta, { path: ["hasta"], message: "hasta debe ser ≥ desde" });
export type Ga4Consulta = z.infer<typeof Ga4Consulta>;

/** Interfaz que implementa lib/sources/ga4.ts (y que los tests sustituyen). */
export interface FuenteGa4 {
  listarPropiedades(): Promise<Ga4Propiedad[]>;
  obtenerDiario(consulta: Ga4Consulta): Promise<Ga4Snapshot>;
}
