// Respuestas de la Data/Admin API de GA4 con la forma real, anonimizadas (IDs y nombres ficticios).

const v = (value: string) => ({ value });

export const metadata = { currencyCode: "EUR", timeZone: "Europe/Madrid" };

export const filaOrganica = {
  dimensionValues: [v("20261120"), v("Organic Search"), v("(organic)")],
  metricValues: [v("120"), v("98"), v("75"), v("80"), v("6"), v("3"), v("245.5")],
};
export const filaNotSet = {
  dimensionValues: [v("20261120"), v("Direct"), v("(not set)")],
  metricValues: [v("40"), v("35"), v("20"), v("22"), v("1"), v("0"), v("0")],
};
/** GA4 a veces devuelve valores vacíos en las métricas. */
export const filaVacia = {
  dimensionValues: [v("20261121"), v("Paid Search"), v("(other)")],
  metricValues: [v(""), v("0"), v("0"), v("0"), v("0"), v("0"), v("0")],
};
export const filaCampana = {
  dimensionValues: [v("20261121"), v("Paid Search"), v("rebajas_invierno")],
  metricValues: [v("55"), v("50"), v("30"), v("31"), v("2"), v("1"), v("89.9")],
};

export const paginaUno = { rows: [filaOrganica, filaNotSet], rowCount: 4, metadata };
export const paginaDos = { rows: [filaVacia, filaCampana], rowCount: 4, metadata };

export const totales = { rows: [{ dimensionValues: [], metricValues: [v("150")] }], rowCount: 1 };

/** Datos imposibles: sesiones negativas y fecha mal formada. */
export const respuestaImposible = {
  rows: [
    {
      dimensionValues: [v("2026-11-20"), v("Direct"), v("(not set)")],
      metricValues: [v("-5"), v("1"), v("1"), v("1"), v("0"), v("0"), v("0")],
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
