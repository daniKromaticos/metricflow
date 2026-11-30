// Respuestas de la Data/Admin API de GA4 con la forma real, anonimizadas (IDs y nombres ficticios).

const v = (value: string) => ({ value });

export const metadata = { currencyCode: "EUR", timeZone: "Europe/Madrid" };

export const filaOrganica = {
  dimensionValues: [v("20261120"), v("Organic Search"), v("(organic)")],
  metricValues: [v("120"), v("98"), v("75"), v("80"), v("6"), v("3"), v("245.5"), v("9800.5")],
};
export const filaNotSet = {
  dimensionValues: [v("20261120"), v("Direct"), v("(not set)")],
  metricValues: [v("40"), v("35"), v("20"), v("22"), v("1"), v("0"), v("0"), v("2100")],
};
/** GA4 a veces devuelve valores vacíos en las métricas. */
export const filaVacia = {
  dimensionValues: [v("20261121"), v("Paid Search"), v("(other)")],
  metricValues: [v(""), v("0"), v("0"), v("0"), v("0"), v("0"), v("0"), v("")],
};
export const filaCampana = {
  dimensionValues: [v("20261121"), v("Paid Search"), v("rebajas_invierno")],
  metricValues: [v("55"), v("50"), v("30"), v("31"), v("2"), v("1"), v("89.9"), v("3300")],
};

export const paginaUno = { rows: [filaOrganica, filaNotSet], rowCount: 4, metadata };
export const paginaDos = { rows: [filaVacia, filaCampana], rowCount: 4, metadata };

export const totales = { rows: [{ dimensionValues: [], metricValues: [v("150")] }], rowCount: 1 };

/** Informe de páginas (pagePath + pageTitle). */
export const paginas = {
  rows: [
    {
      dimensionValues: [v("/"), v("Inicio | Tienda Ejemplo")],
      metricValues: [v("900"), v("610"), v("30500.5")],
    },
    {
      dimensionValues: [v("/productos/cafe"), v("")],
      metricValues: [v("300"), v("220"), v("")],
    },
  ],
  rowCount: 2,
};

/** Datos imposibles: sesiones negativas y fecha mal formada. */
export const respuestaImposible = {
  rows: [
    {
      dimensionValues: [v("2026-11-20"), v("Direct"), v("(not set)")],
      metricValues: [v("-5"), v("1"), v("1"), v("1"), v("0"), v("0"), v("0"), v("0")],
    },
  ],
  rowCount: 1,
  metadata,
};

export const resumenesDeCuentas = [
  {
    displayName: "Cuenta Ejemplo",
    propertySummaries: [
      { property: "properties/111111111", displayName: "Tienda Ejemplo" },
      { property: "properties/222222222", displayName: "Blog Ejemplo" },
    ],
  },
  { displayName: "Otra Cuenta", propertySummaries: [] },
];

/** batchRunReports de obtenerTotales: usuarios (3 rangos), usuarios orgánicos y páginas del actual. */
export const lote = {
  reports: [
    {
      metadata: { timeZone: "Europe/Madrid", currencyCode: "EUR" },
      // Orden de filas distinto al de los rangos: se asigna por el índice date_range_N.
      rows: [
        { dimensionValues: [v("date_range_0")], metricValues: [v("5000")] },
        { dimensionValues: [v("date_range_2")], metricValues: [v("410")] },
        { dimensionValues: [v("date_range_1")], metricValues: [v("450")] },
      ],
    },
    {
      metadata: { timeZone: "Europe/Madrid", currencyCode: "EUR" },
      // El rango 2 no tuvo usuarios orgánicos: GA4 omite la fila y debe valer 0.
      rows: [
        { dimensionValues: [v("date_range_0")], metricValues: [v("2100")] },
        { dimensionValues: [v("date_range_1")], metricValues: [v("190")] },
      ],
    },
    { metadata: { timeZone: "Europe/Madrid" }, rows: paginas.rows },
  ],
};

/** Informe del embudo sin eventos (la propiedad no envía ninguno de los 4). */
export const eventosVacio = { rows: [], rowCount: 0 };

/**
 * Informe del embudo (date, canal, campaña, eventName | eventCount). Incluye una clave que NO existe
 * en el informe diario (Email / lanzamiento) y un evento ajeno que debe ignorarse.
 */
export const eventosEmbudo = {
  rows: [
    {
      dimensionValues: [v("20261120"), v("Organic Search"), v("(organic)"), v("add_to_cart")],
      metricValues: [v("14")],
    },
    {
      dimensionValues: [v("20261120"), v("Organic Search"), v("(organic)"), v("begin_checkout")],
      metricValues: [v("5")],
    },
    {
      dimensionValues: [v("20261120"), v("Organic Search"), v("(organic)"), v("view_item")],
      metricValues: [v("40")],
    },
    {
      dimensionValues: [v("20261120"), v("Email"), v("lanzamiento"), v("add_to_wishlist")],
      metricValues: [v("3")],
    },
    {
      dimensionValues: [v("20261120"), v("Direct"), v("(not set)"), v("page_view")],
      metricValues: [v("999")],
    },
  ],
  rowCount: 5,
};
