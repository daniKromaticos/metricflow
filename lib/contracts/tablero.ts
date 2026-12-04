import { z } from "zod";
import { GscDispositivo } from "./search-console";
import { GeoMotor } from "./geo";
import { MetaEstadoCampana, MetaPresupuesto, EnlacesAnuncio, UrlMiniaturaMeta } from "./meta-ads";

/**
 * Vista del tablero de un cliente: lo que lib/rules (construirTablero) CALCULA a partir de
 * los snapshots de las fuentes y lo que la UI PINTA. La UI no calcula nada: ni variaciones,
 * ni CTR, ni medias. Solo el orquestador modifica este contrato.
 *
 * Secciones (spec del cliente): 1 Resumen SEO & GEO · 2 Posicionamiento en Google (GSC) ·
 * 3 Tráfico web (GA4) · 4 Tendencias (Google Trends) · 5 GEO (motores de IA) ·
 * 6 Anuncios (Meta Ads).
 */

const noNegativo = z.number().nonnegative().finite();
const fecha = z.iso.date();
/** Mes en formato "YYYY-MM". */
const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** Cómo formatear un valor en la UI. */
export const FormatoValor = z.enum([
  "entero", // 12.345
  "decimal", // 3,4
  "porcentaje", // valor en 0..1 → 4,2 %
  "moneda", // usa la moneda de la sección
  "posicion", // 7,3 (posición media; menor es mejor)
  "duracion", // segundos → 2 min 14 s
]);
export type FormatoValor = z.infer<typeof FormatoValor>;

/**
 * Indicador con comparación contra el periodo anterior.
 * variacion = (valor - anterior) / anterior; null si no hay anterior o anterior = 0.
 * mejorSiBaja: true para la posición media (bajar de 8 a 5 es una mejora).
 */
export const Kpi = z.object({
  etiqueta: z.string().min(1),
  valor: z.number().finite(),
  anterior: z.number().finite().nullable(),
  variacion: z.number().finite().nullable(),
  formato: FormatoValor,
  mejorSiBaja: z.boolean().default(false),
  /**
   * true si el valor no se puede calcular (p. ej. coste por compra sin compras): la UI
   * muestra "—" en vez de `valor` (que vale 0) y no muestra variación.
   */
  sinDato: z.boolean().optional(),
  /**
   * true si `valor` (o `anterior`) es una ESTIMACIÓN: cifras no sumables (usuarios de GA4,
   * alcance de Meta) en un rango sin total exacto guardado, p. ej. un periodo personalizado.
   * La UI lo marca "aprox.".
   */
  aproximado: z.boolean().optional(),
});
export type Kpi = z.infer<typeof Kpi>;

export const PuntoMensual = z.object({ mes, valor: z.number().finite() });
export type PuntoMensual = z.infer<typeof PuntoMensual>;

/** Serie de evolución mensual (últimos 12 meses, el mes en curso incluido y marcado parcial). */
export const SerieMensual = z.object({
  clave: z.string().min(1),
  etiqueta: z.string().min(1),
  formato: FormatoValor,
  puntos: z.array(PuntoMensual).max(36),
});
export type SerieMensual = z.infer<typeof SerieMensual>;

/**
 * Periodos que se pueden elegir en el filtro global del tablero (afecta a GA4 y Meta Ads).
 * Todos terminan AYER en la zona de la agencia (hoy está incompleto):
 * - "7d" | "28d" | "90d": los N días que terminan ayer; anterior = los N días justo antes.
 * - "este_mes": del día 1 del mes de ayer hasta ayer; anterior = los mismos días (1..N) del
 *   mes previo, recortados a su último día.
 * - "mes_pasado": el mes completo anterior al de ayer; anterior = el mes completo previo.
 * Las cifras no sumables (usuarios de GA4, alcance de Meta) se piden EXACTAS en cada
 * sincronización para el actual y el anterior de cada preset.
 */
export const PresetPeriodo = z.enum(["7d", "28d", "90d", "este_mes", "mes_pasado"]);
export type PresetPeriodo = z.infer<typeof PresetPeriodo>;
export const PRESET_POR_DEFECTO: PresetPeriodo = "28d";

/**
 * Periodo elegido en el filtro global: un preset (cifras exactas) o un rango personalizado
 * del calendario (?desde=&hasta=). lib/rules normaliza el personalizado para que nunca dé
 * error: recorta a [limites.minimo, limites.maximo] (máximo = ayer), invierte desde/hasta si
 * vienen al revés y el anterior es el mismo número de días justo antes. Si no se puede
 * normalizar (fechas inválidas), se usa el preset por defecto.
 */
export const SeleccionPeriodo = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("preset"), preset: PresetPeriodo }),
  z.object({ tipo: z.literal("personalizado"), desde: fecha, hasta: fecha }),
]);
export type SeleccionPeriodo = z.infer<typeof SeleccionPeriodo>;

/** Fechas elegibles en el calendario: lo que cubre el histórico sincronizado, hasta ayer. */
export const LimitesPeriodo = z
  .object({ minimo: fecha, maximo: fecha })
  .refine((l) => l.minimo <= l.maximo, { message: "minimo debe ser ≤ maximo" });
export type LimitesPeriodo = z.infer<typeof LimitesPeriodo>;

/** Periodo actual y el anterior (de igual duración salvo en los presets de mes). */
export const PeriodoComparado = z
  .object({
    /** Preset que lo generó. Opcional para productores previos (ausente = "28d"). */
    preset: PresetPeriodo.optional(),
    /** true si es un rango personalizado del calendario (entonces `preset` va ausente). */
    personalizado: z.boolean().optional(),
    desde: fecha,
    hasta: fecha,
    anteriorDesde: fecha,
    anteriorHasta: fecha,
    /** Mes en curso: su punto en las series mensuales está incompleto. */
    mesParcial: mes,
  })
  .refine((p) => p.anteriorDesde <= p.anteriorHasta && p.anteriorHasta < p.desde, {
    message: "el periodo anterior debe terminar antes del actual",
  })
  .refine((p) => p.desde <= p.hasta, { message: "hasta debe ser ≥ desde" });
export type PeriodoComparado = z.infer<typeof PeriodoComparado>;

/** Última actualización de cada fuente (null = nunca sincronizada o sin conectar). */
export const ActualizacionFuentes = z.object({
  gsc: z.iso.datetime().nullable(),
  ga4: z.iso.datetime().nullable(),
  trends: z.iso.datetime().nullable(),
  geo: z.iso.datetime().nullable(),
  /** Opcional para no obligar a los productores previos; ausente = sin conectar. */
  metaAds: z.iso.datetime().nullable().optional(),
});

// ---------- 1. Resumen (la vista del cliente) ----------

/**
 * El Resumen es la ÚNICA sección que ve el rol cliente (DECISIONES 2026-11-30): KPIs del
 * periodo elegido agrupados por fuente. La agencia ve todos los grupos y KPIs; al cliente
 * lib/tablero.ts le quita los KPIs sin dato o con valor 0, los grupos que se quedan vacíos o
 * sin conectar y la evolución mensual.
 */
export const ClaveGrupoResumen = z.enum(["anuncios", "trafico", "ecommerce", "seo"]);
export type ClaveGrupoResumen = z.infer<typeof ClaveGrupoResumen>;

/** Kpi con clave estable dentro de su grupo (la UI la usa como key y en tests). */
export const KpiResumen = Kpi.extend({ clave: z.string().min(1).max(50) });
export type KpiResumen = z.infer<typeof KpiResumen>;

export const GrupoResumen = z.object({
  clave: ClaveGrupoResumen,
  /** "Anuncios (Meta Ads)", "Tráfico web (GA4)", "Posicionamiento en Google". */
  titulo: z.string().min(1),
  /** Moneda (ISO 4217) para los KPIs con formato "moneda"; null si el grupo no tiene. */
  moneda: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable(),
  /** false si la fuente no está conectada o no se ha sincronizado (KPIs vacíos). */
  conectado: z.boolean(),
  kpis: z.array(KpiResumen).max(12),
});
export type GrupoResumen = z.infer<typeof GrupoResumen>;

export const SeccionResumen = z.object({
  /** Orden fijo: anuncios, trafico, ecommerce, seo (al cliente pueden faltarle grupos). */
  grupos: z.array(GrupoResumen).max(4),
  /** Series mensuales (solo agencia; al cliente le llega vacía). */
  evolucion: z.array(SerieMensual),
});
export type SeccionResumen = z.infer<typeof SeccionResumen>;

// ---------- 2. Posicionamiento en Google (Search Console) ----------

export const UrlDePalabra = z.object({
  url: z.url(),
  clics: noNegativo,
  impresiones: noNegativo,
  posicion: z.number().min(1).finite(),
});

export const PalabraClave = z.object({
  consulta: z.string().min(1),
  clics: noNegativo,
  impresiones: noNegativo,
  ctr: z.number().min(0).max(1),
  posicion: z.number().min(1).finite(),
  /** Variación de posición frente al periodo anterior (negativa = mejoró). */
  variacionPosicion: z.number().finite().nullable(),
  /** URL que más clics obtuvo con esta consulta (la "URL asociada"). */
  urlPrincipal: z.url().nullable(),
  /** Detalle al seleccionar la palabra: evolución mensual y todas sus URLs. */
  serie: z.array(SerieMensual).max(4),
  urls: z.array(UrlDePalabra).max(20),
});
export type PalabraClave = z.infer<typeof PalabraClave>;

export const PaginaPosicionada = z.object({
  url: z.url(),
  clics: noNegativo,
  impresiones: noNegativo,
  ctr: z.number().min(0).max(1),
  posicion: z.number().min(1).finite(),
});

export const SeccionSeo = z.object({
  kpis: z.object({ clics: Kpi, impresiones: Kpi, ctr: Kpi, posicionMedia: Kpi }),
  evolucion: z.array(SerieMensual),
  /** Top 50 por clics. */
  palabrasClave: z.array(PalabraClave).max(50),
  /** Top 20 por clics. */
  paginas: z.array(PaginaPosicionada).max(20),
  /** País ISO alfa-3 en minúsculas (UI lo traduce a nombre); top 10 por clics. */
  paises: z
    .array(z.object({ pais: z.string(), clics: noNegativo, impresiones: noNegativo }))
    .max(10),
  dispositivos: z.array(
    z.object({
      dispositivo: GscDispositivo,
      clics: noNegativo,
      impresiones: noNegativo,
      /** Proporción de clics (0..1). */
      proporcion: z.number().min(0).max(1),
    }),
  ),
});

// ---------- 3. Tráfico web (GA4) ----------

/** Granularidad de una serie del periodo: por día (periodos ≤ 92 días) o por mes. */
export const GranularidadSerie = z.enum(["dia", "mes"]);
export type GranularidadSerie = z.infer<typeof GranularidadSerie>;

/** Días máximos de un periodo que se pinta por día; más largo se agrupa por mes. */
export const MAX_DIAS_SERIE_DIARIA = 92;

/** Punto de una serie del periodo: `x` es "YYYY-MM-DD" (día) o "YYYY-MM" (mes). */
export const PuntoSerie = z.object({ x: z.string().min(7), valor: z.number().finite() });
export type PuntoSerie = z.infer<typeof PuntoSerie>;

/**
 * Serie de evolución DENTRO del periodo elegido en el filtro global (no los 12 meses fijos).
 * Por día si el periodo dura ≤ MAX_DIAS_SERIE_DIARIA días; si no, por mes (meses del periodo).
 * `parcial`: `x` del punto incompleto (mes cortado por el final del periodo), si lo hay.
 * Los días o meses sin cobertura del histórico se omiten (no se pinta 0).
 */
export const SeriePeriodo = z.object({
  clave: z.string().min(1),
  etiqueta: z.string().min(1),
  formato: FormatoValor,
  granularidad: GranularidadSerie,
  puntos: z.array(PuntoSerie).max(MAX_DIAS_SERIE_DIARIA),
  parcial: z.string().optional(),
});
export type SeriePeriodo = z.infer<typeof SeriePeriodo>;

const KpisTraficoCompletos = z.object({
  usuarios: Kpi,
  sesiones: Kpi,
  usuariosNuevos: Kpi,
  sesionesOrganicas: Kpi,
  /** Tiempo medio de interacción por sesión, en segundos. */
  tiempoInteraccionMedio: Kpi,
  conversiones: Kpi,
  ingresos: Kpi,
  /** Embudo de ecommerce (eventos de GA4). tasaConversion = compras / sesiones (0..1). */
  vistasProducto: Kpi,
  agregadosCarrito: Kpi,
  agregadosFavoritos: Kpi,
  iniciosCheckout: Kpi,
  compras: Kpi,
  tasaConversion: Kpi,
});

const canalesTrafico = z.array(
  z.object({ canal: z.string(), sesiones: noNegativo, proporcion: z.number().min(0).max(1) }),
);

const paginaTrafico = z.object({
  ruta: z.string(),
  titulo: z.string(),
  vistas: noNegativo,
  usuarios: noNegativo,
  tiempoMedioSeg: noNegativo,
});

/**
 * Tráfico web COMPLETO, tal como lo calcula lib/rules (construirTrafico). Es lo que ve la
 * agencia y lo que consumen el Resumen y las métricas.
 */
export const SeccionTraficoCompleta = z.object({
  /** Moneda de la propiedad (ISO 4217) para los Kpi con formato "moneda". */
  moneda: z.string().regex(/^[A-Z]{3}$/),
  kpis: KpisTraficoCompletos,
  /** Series del periodo elegido: sesiones, sesiones orgánicas, conversiones e ingresos. */
  evolucion: z.array(SeriePeriodo),
  canales: canalesTrafico,
  /** Top 20 por vistas. */
  paginas: z.array(paginaTrafico).max(20),
});
export type SeccionTraficoCompleta = z.infer<typeof SeccionTraficoCompleta>;

/**
 * Tráfico web tal como llega a la UI. Para el rol cliente, lib/tablero.ts (recortarTablero)
 * QUITA las métricas internas (DECISIONES 2026-12-02): tiempo de interacción, ingresos
 * (KPI y serie), favoritos, tasa de conversión, vistas de producto y el tiempo medio por
 * página; y los pasos del embudo (carrito, checkout, compras) sin dato o en 0. Por eso esos
 * campos son opcionales aquí: ausente = no se pinta.
 */
export const SeccionTrafico = SeccionTraficoCompleta.extend({
  kpis: KpisTraficoCompletos.partial({
    tiempoInteraccionMedio: true,
    ingresos: true,
    vistasProducto: true,
    agregadosCarrito: true,
    agregadosFavoritos: true,
    iniciosCheckout: true,
    compras: true,
    tasaConversion: true,
  }),
  paginas: z.array(paginaTrafico.partial({ tiempoMedioSeg: true })).max(20),
});
export type SeccionTrafico = z.infer<typeof SeccionTrafico>;

// ---------- 4. Tendencias (Google Trends) ----------

export const SeccionTendencias = z.object({
  terminos: z.array(z.string()).min(1).max(5),
  /** Región de la consulta ("" = mundial). */
  geo: z.string(),
  /** Interés en el tiempo (0-100, relativo dentro de esta consulta). */
  interes: z.array(z.object({ fecha, valores: z.record(z.string(), z.number().min(0).max(100)) })),
  /** "Tendencias en crecimiento": consultas relacionadas en alza. */
  enAlza: z
    .array(
      z.object({
        termino: z.string(),
        consulta: z.string(),
        crecimiento: noNegativo,
        explosiva: z.boolean(),
      }),
    )
    .max(25),
  /** Búsquedas relacionadas más frecuentes (0-100). */
  relacionadas: z
    .array(z.object({ termino: z.string(), consulta: z.string(), valor: noNegativo }))
    .max(25),
  regiones: z
    .array(z.object({ termino: z.string(), region: z.string(), interes: noNegativo }))
    .max(50),
  /** Interés medio de cada término en el periodo, para la comparación entre términos. */
  comparacion: z.array(z.object({ termino: z.string(), interesMedio: noNegativo })),
});

// ---------- 5. GEO (motores de IA) ----------

export const SeccionGeo = z.object({
  marca: z.string(),
  motores: z.array(GeoMotor),
  kpis: z.object({
    /** Respuestas que mencionan a la marca. */
    menciones: Kpi,
    /** Respuestas que citan una URL de la marca como fuente. */
    comoFuente: Kpi,
    /** Consultas distintas en las que aparece la marca. */
    consultasConMarca: Kpi,
    /** menciones / (menciones de la marca + de todos los competidores), 0..1. */
    cuotaDeVoz: Kpi,
  }),
  porMotor: z.array(
    z.object({
      motor: GeoMotor,
      menciones: noNegativo,
      comoFuente: noNegativo,
      consultas: noNegativo,
    }),
  ),
  /** Marca del cliente + competidores, ordenados por menciones. */
  competidores: z.array(
    z.object({
      marca: z.string(),
      esCliente: z.boolean(),
      menciones: noNegativo,
      cuota: z.number().min(0).max(1),
    }),
  ),
  /** Consultas donde aparece la marca (top 30 por menciones). */
  consultas: z
    .array(
      z.object({
        consulta: z.string(),
        motores: z.array(GeoMotor),
        menciones: noNegativo,
        comoFuente: noNegativo,
        posicionMedia: z.number().min(1).nullable(),
      }),
    )
    .max(30),
  /** URLs de la marca citadas por los motores (top 20). */
  urlsCitadas: z
    .array(z.object({ url: z.url(), veces: noNegativo, motores: z.array(GeoMotor) }))
    .max(20),
  /** Evolución mensual de la visibilidad (0..1) y de las menciones. */
  evolucion: z.array(SerieMensual),
});

// ---------- 6. Anuncios (Meta Ads) ----------

/**
 * KPI de Meta Ads del periodo frente al anterior. Ratios (los calcula lib/rules):
 * ctr = clicsEnlace / impresiones · cpc = gasto / clicsEnlace · cpm = gasto / impresiones × 1000
 * roas = valorCompras / gasto · costePorCompra = gasto / compras.
 * Con divisor 0 el ratio vale 0 y su variación es null.
 */
const KpisAnunciosCompletos = z.object({
  gasto: Kpi,
  impresiones: Kpi,
  /** Alcance exacto del periodo si Meta lo dio; si no, estimado (ver lib/rules). */
  alcance: Kpi,
  clicsEnlace: Kpi,
  ctr: Kpi,
  cpc: Kpi,
  cpm: Kpi,
  compras: Kpi,
  valorCompras: Kpi,
  roas: Kpi,
  costePorCompra: Kpi,
});

/**
 * Anuncios COMPLETO, tal como lo calcula lib/rules (construirAnuncios). Es lo que ve la
 * agencia y lo que consumen el Resumen y las métricas.
 */
export const SeccionAnunciosCompleta = z.object({
  /** Moneda de la cuenta publicitaria (ISO 4217) para los Kpi con formato "moneda". */
  moneda: z.string().regex(/^[A-Z]{3}$/),
  kpis: KpisAnunciosCompletos,
  /** Gasto, compras, valor de compras y ROAS por mes. */
  evolucion: z.array(SerieMensual),
  /**
   * Tabla de campañas del periodo actual, como la del Administrador de anuncios: las campañas
   * no archivadas de la cuenta más las que tuvieron actividad, ordenadas por gasto desc.
   * Ratios null si el divisor es 0. Ver CampanaAnuncios y TotalesCampanas.
   */
  campanas: z.array(z.lazy(() => CampanaAnuncios)).max(100),
  /** Fila de totales de la tabla de campañas. Opcional para productores previos. */
  totalesCampanas: z.lazy(() => TotalesCampanas).optional(),
  /**
   * false si el usuario no puede ver presupuestos (rol cliente): lib/tablero.ts pone
   * presupuesto = null en todas las campañas y la UI oculta la columna. Ausente = true.
   */
  presupuestoVisible: z.boolean().optional(),
  /**
   * Tabla de anuncios del periodo (máx. 100, activas primero y luego gasto desc). Presets:
   * totales por rango de Meta (alcance exacto). Rango personalizado de hasta
   * MAX_DIAS_RANGO_ANUNCIOS días dentro de la cobertura del diario por anuncio: suma del
   * diario (alcance null). Si no se puede: vacía, tablaAnunciosDisponible = false y
   * motivoSinTablaAnuncios dice por qué.
   */
  tablaAnuncios: z.array(z.lazy(() => FilaAnuncio)).max(100),
  tablaAnunciosDisponible: z.boolean(),
  /** Solo si tablaAnunciosDisponible = false (DECISIONES 2026-12-04). Ausente = sin motivo. */
  motivoSinTablaAnuncios: z.lazy(() => MotivoSinTablaAnuncios).optional(),
  /**
   * Días cubiertos por el histórico diario por anuncio (para que la UI explique hasta dónde
   * se puede filtrar). Ausente o null = sin histórico diario.
   */
  coberturaAnunciosDiario: z
    .object({ desde: fecha, hasta: fecha })
    .nullable()
    .optional(),
});
export type SeccionAnunciosCompleta = z.infer<typeof SeccionAnunciosCompleta>;

/**
 * Anuncios tal como llega a la UI. Para el rol cliente, lib/tablero.ts (recortarTablero) deja
 * SOLO alcance, impresiones y clics en enlaces (DECISIONES 2026-12-02): sin gasto, ratios ni
 * compras, sin evolución y sin tabla de campañas; la tabla de anuncios con FilaAnuncioCliente
 * (solo anuncios activos, sin inversión; reordenada por impresiones). Por eso el resto es
 * opcional aquí: ausente = no se pinta.
 */
export const SeccionAnuncios = SeccionAnunciosCompleta.extend({
  kpis: KpisAnunciosCompletos.partial({
    gasto: true,
    ctr: true,
    cpc: true,
    cpm: true,
    compras: true,
    valorCompras: true,
    roas: true,
    costePorCompra: true,
  }),
  evolucion: SeccionAnunciosCompleta.shape.evolucion.optional(),
  campanas: SeccionAnunciosCompleta.shape.campanas.optional(),
  /** Agencia: FilaAnuncio completa. Cliente: solo los campos de FilaAnuncioCliente. */
  tablaAnuncios: z
    .array(
      z.lazy(() =>
        FilaAnuncio.partial({
          conjunto: true,
          campanaId: true,
          estado: true,
          resultado: true,
          resultados: true,
          costePorResultado: true,
          gasto: true,
          ctr: true,
          compras: true,
          valorCompras: true,
          roas: true,
        }).extend({
          /** Agencia: VariacionAnuncio. Cliente: VariacionAnuncioCliente (sin inversión). */
          variacion: z
            .union([VariacionAnuncio, VariacionAnuncioCliente])
            .nullable()
            .optional(),
        }),
      ),
    )
    .max(100),
});
export type SeccionAnuncios = z.infer<typeof SeccionAnuncios>;

/** Resultado de una campaña con su etiqueta legible (lista cerrada en lib/rules). */
export const ResultadoCampana = z.object({
  /** Indicador crudo de Meta (p. ej. "actions:omni_landing_page_view"). */
  tipo: z.string(),
  /** Etiqueta en español, p. ej. «Visitas a la página de destino». Si el indicador no está
   * en la lista: «Resultados». */
  etiqueta: z.string(),
  /** Etiqueta del coste, p. ej. «Por visita a la página de destino». */
  etiquetaCoste: z.string(),
});
export type ResultadoCampana = z.infer<typeof ResultadoCampana>;

/**
 * Fila de la tabla de campañas. Fórmulas (lib/rules): costePorResultado = gasto / resultados ·
 * tasaResultados = resultados / impresiones · ctrTodos = clics / impresiones ·
 * ctr = clicsEnlace / impresiones · roas = valorCompras / gasto · costePorCompra = gasto / compras.
 */
export const CampanaAnuncios = z.object({
  campanaId: z.string(),
  campana: z.string(),
  objetivo: z.string(),
  /** null si la campaña no apareció en la última lectura de /campaigns. */
  estado: MetaEstadoCampana.nullable(),
  /** null si no se conoce o si el usuario no puede ver presupuestos. */
  presupuesto: MetaPresupuesto.nullable(),
  /** null si la campaña no informó tipo de resultado en el periodo. */
  resultado: ResultadoCampana.nullable(),
  resultados: noNegativo,
  costePorResultado: noNegativo.nullable(),
  tasaResultados: noNegativo.nullable(),
  gasto: noNegativo,
  impresiones: noNegativo,
  /** Alcance exacto de la campaña en el periodo; null si Meta no lo dio para ese rango. */
  alcance: noNegativo.nullable(),
  clics: noNegativo,
  clicsEnlace: noNegativo,
  ctrTodos: noNegativo.nullable(),
  ctr: noNegativo.nullable(),
  visitasPerfilInstagram: noNegativo,
  visitasPaginaDestino: noNegativo,
  compras: noNegativo,
  valorCompras: noNegativo,
  roas: noNegativo.nullable(),
  costePorCompra: noNegativo.nullable(),
});
export type CampanaAnuncios = z.infer<typeof CampanaAnuncios>;

/**
 * Totales de la tabla. Si las campañas mezclan tipos de resultado, resultado = null y
 * resultados / costePorResultado = null (Meta: «Conversiones múltiples»). alcance = alcance
 * sin duplicar de la cuenta en el periodo (no la suma de campañas); null si no se conoce.
 * ctrTodos = clics / impresiones del total.
 */
export const TotalesCampanas = z.object({
  /** Todas las campañas del periodo, aunque la tabla muestre solo las 100 primeras. */
  numeroCampanas: noNegativo,
  /**
   * true si las campañas tienen MÁS DE UN tipo de resultado (la UI pinta «Conversiones
   * múltiples»); false si tienen uno o ninguno (con ninguno, resultado = null y la UI pinta «—»).
   */
  mixto: z.boolean(),
  resultado: ResultadoCampana.nullable(),
  resultados: noNegativo.nullable(),
  costePorResultado: noNegativo.nullable(),
  gasto: noNegativo,
  impresiones: noNegativo,
  alcance: noNegativo.nullable(),
  clics: noNegativo,
  clicsEnlace: noNegativo,
  ctrTodos: noNegativo.nullable(),
  visitasPerfilInstagram: noNegativo,
  visitasPaginaDestino: noNegativo,
});
export type TotalesCampanas = z.infer<typeof TotalesCampanas>;

/**
 * Fila de la tabla de ANUNCIOS del periodo (totales de MetaAnuncioPeriodo). Solo anuncios con
 * actividad (impresiones o gasto > 0). Fórmulas (lib/rules): ctr = clicsEnlace / impresiones ·
 * costePorResultado = gasto / resultados · roas = valorCompras / gasto (null si divisor 0).
 * `estado` y `miniatura` son null si el anuncio no vino en /ads (archivado o eliminado).
 */
export const FilaAnuncio = z.object({
  anuncioId: z.string(),
  anuncio: z.string(),
  conjunto: z.string(),
  /** ID de la campaña: la UI filtra los anuncios de una campaña (vínculo desde Campañas). */
  campanaId: z.string(),
  /** Nombre de la campaña ("" si no se conoce). */
  campana: z.string(),
  estado: MetaEstadoCampana.nullable(),
  /** URL https de la miniatura (fbcdn.net, firmada y con caducidad) o null. */
  miniatura: UrlMiniaturaMeta.nullable(),
  /** Miniatura a 600×600 para la vista ampliada (solo se carga al abrirla) o null. */
  miniaturaGrande: UrlMiniaturaMeta.nullable(),
  /** Enlaces a la publicación (Instagram, Facebook, vista previa), para abrirla en otra pestaña. */
  enlaces: EnlacesAnuncio,
  resultado: ResultadoCampana.nullable(),
  resultados: noNegativo,
  costePorResultado: noNegativo.nullable(),
  gasto: noNegativo,
  impresiones: noNegativo,
  /**
   * Alcance exacto del anuncio en el rango (presets). null en un rango personalizado: el
   * alcance diario NO es sumable y no hay total por rango (la UI muestra "—").
   */
  alcance: noNegativo.nullable(),
  clicsEnlace: noNegativo,
  ctr: noNegativo.nullable(),
  compras: noNegativo,
  valorCompras: noNegativo,
  roas: noNegativo.nullable(),
  /**
   * Variación frente al periodo anterior, calculada con el diario por anuncio. null si el
   * periodo anterior no está entero dentro de la cobertura del diario (p. ej. preset 90d).
   * Opcional para productores previos (ausente = null).
   */
  variacion: z.lazy(() => VariacionAnuncio).nullable().optional(),
});
export type FilaAnuncio = z.infer<typeof FilaAnuncio>;

/**
 * Variación relativa de un anuncio frente al periodo anterior, misma fórmula que Kpi:
 * (actual − anterior) / anterior; null si el anterior es 0 o el ratio no existe en algún lado
 * (p. ej. un anuncio que no tuvo actividad en el anterior: todo null). Para los ratios (ctr,
 * costePorResultado, roas) se compara el ratio de cada periodo.
 */
export const VariacionAnuncio = z.object({
  resultados: z.number().finite().nullable(),
  costePorResultado: z.number().finite().nullable(),
  gasto: z.number().finite().nullable(),
  impresiones: z.number().finite().nullable(),
  clicsEnlace: z.number().finite().nullable(),
  ctr: z.number().finite().nullable(),
  compras: z.number().finite().nullable(),
  valorCompras: z.number().finite().nullable(),
  roas: z.number().finite().nullable(),
});
export type VariacionAnuncio = z.infer<typeof VariacionAnuncio>;

/** Variación visible para el rol cliente: sin inversión (gasto, coste, valor, ROAS). */
export const VariacionAnuncioCliente = VariacionAnuncio.pick({
  resultados: true,
  impresiones: true,
  clicsEnlace: true,
  ctr: true,
  compras: true,
});
export type VariacionAnuncioCliente = z.infer<typeof VariacionAnuncioCliente>;

/**
 * Por qué no hay tabla de anuncios en el periodo elegido:
 * - `rango_largo`: rango personalizado de más de MAX_DIAS_RANGO_ANUNCIOS días;
 * - `fuera_de_cobertura`: el rango no cae entero dentro de coberturaAnunciosDiario;
 * - `sin_historico_diario`: aún no hay diario por anuncio (falta re-sincronizar Meta);
 * - `sin_sincronizar`: preset cuyo rango no se pidió a Meta en la última sync.
 */
export const MotivoSinTablaAnuncios = z.enum([
  "rango_largo",
  "fuera_de_cobertura",
  "sin_historico_diario",
  "sin_sincronizar",
]);
export type MotivoSinTablaAnuncios = z.infer<typeof MotivoSinTablaAnuncios>;

/**
 * Fila de anuncio para el rol cliente (DECISIONES 2026-12-02): solo anuncios ACTIVOS, sin datos
 * de inversión (gasto, coste por resultado, valor de compras, ROAS), sin presupuesto ni estado.
 * Resultados: `resultado` null y `resultados` ausente si el resultado es de mensajes o de
 * visitas a la página de destino (el cliente no los ve).
 */
export const FilaAnuncioCliente = FilaAnuncio.pick({
  anuncioId: true,
  anuncio: true,
  conjunto: true,
  campana: true,
  miniatura: true,
  miniaturaGrande: true,
  enlaces: true,
  resultado: true,
  impresiones: true,
  alcance: true,
  clicsEnlace: true,
  ctr: true,
  compras: true,
}).extend({
  resultados: noNegativo.optional(),
  /** Variación sin inversión. Ausente o null = sin comparación. */
  variacion: VariacionAnuncioCliente.nullable().optional(),
});
export type FilaAnuncioCliente = z.infer<typeof FilaAnuncioCliente>;

// ---------- Tablero completo ----------

export const TableroCliente = z.object({
  cliente: z.object({
    nombre: z.string(),
    slug: z.string(),
    /**
     * Versión del logo del cliente (updated_at ISO) o null si no tiene. La UI lo pide a
     * /clientes/[slug]/logo?v=<versión>, que comprueba el acceso. Opcional para productores previos.
     */
    logoVersion: z.string().nullable().optional(),
  }),
  periodo: PeriodoComparado,
  /** Fechas elegibles en el calendario. Opcional para productores previos. */
  limitesPeriodo: LimitesPeriodo.optional(),
  actualizacion: ActualizacionFuentes,
  /** Cada sección es null si su fuente no está conectada para el cliente. */
  resumen: SeccionResumen.nullable(),
  seo: SeccionSeo.nullable(),
  trafico: SeccionTrafico.nullable(),
  tendencias: SeccionTendencias.nullable(),
  geo: SeccionGeo.nullable(),
  /** Opcional: ausente o null = Meta Ads sin conectar. */
  anuncios: SeccionAnuncios.nullable().optional(),
  /** Generado a partir de la fuente demo: la UI muestra un distintivo "Datos de ejemplo". */
  esDemo: z.boolean(),
});
export type TableroCliente = z.infer<typeof TableroCliente>;
