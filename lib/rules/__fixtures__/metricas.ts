import { Metrics, type FuenteMetrica, type MetricaId, type ValorMetrica } from "@/lib/contracts";

function formatoDe(id: MetricaId): ValorMetrica["formato"] {
  if (id.endsWith("ctr") || id.includes("tasa") || id === "geo.visibilidad") return "porcentaje";
  if (id === "gsc.posicion") return "posicion";
  if (["metaAds.gasto", "metaAds.costePorCompra", "metaAds.valorCompras"].includes(id)) {
    return "moneda";
  }
  if (["metaAds.roas", "metaAds.frecuencia", "metaAds.compras"].includes(id)) return "decimal";
  return "entero";
}

/** [valor, anterior]; null = sin dato. Calcula variación y diferencia como metrics.ts. */
export type ParMetrica = readonly [number | null, number | null];

export function crearMetricas(
  pares: Partial<Record<MetricaId, ParMetrica>>,
  monedas: Metrics["monedas"] = { ga4: "EUR", metaAds: "EUR" },
): Metrics {
  const metricas: Metrics["metricas"] = {};
  const fuentes = new Set<FuenteMetrica>();
  for (const [id, par] of Object.entries(pares) as [MetricaId, ParMetrica][]) {
    const fuente = id.split(".")[0] as FuenteMetrica;
    fuentes.add(fuente);
    const [valor, anterior] = par;
    metricas[id] = {
      fuente,
      formato: formatoDe(id),
      mejorSiBaja: id === "gsc.posicion" || id === "metaAds.costePorCompra",
      valor,
      anterior,
      variacion:
        valor !== null && anterior !== null && anterior !== 0
          ? (valor - anterior) / anterior
          : null,
      diferencia: valor !== null && anterior !== null ? valor - anterior : null,
    };
  }
  return Metrics.parse({
    cliente: { slug: "demo" },
    periodo: {
      desde: "2026-05-08",
      hasta: "2026-05-14",
      anteriorDesde: "2026-05-01",
      anteriorHasta: "2026-05-07",
      mesParcial: "2026-05",
    },
    fuentes: [...fuentes],
    metricas,
    monedas,
  });
}
