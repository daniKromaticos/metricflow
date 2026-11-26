import type { TableroCliente, TrendsSnapshot } from "@/lib/contracts";
import { porDescYTexto, suma } from "./kpi";

export type SeccionTendenciasCalculada = NonNullable<TableroCliente["tendencias"]>;

/**
 * Sección "Tendencias". `enAlza`: relacionadas "en-alza", explosivas primero y luego por
 * crecimiento desc; `relacionadas`: tipo "top" por valor desc; `comparacion`: interés medio
 * de cada término sobre los puntos de la serie (periodo del snapshot) donde tiene valor.
 * Los valores de Trends son relativos (0-100) dentro de esta consulta.
 */
export function construirTendencias(trends: TrendsSnapshot): SeccionTendenciasCalculada {
  const enAlza = trends.relacionadas
    .filter((r) => r.tipo === "en-alza")
    .map((r) => ({
      termino: r.termino,
      consulta: r.consulta,
      crecimiento: r.valor,
      explosiva: r.explosiva,
    }))
    .sort((a, b) => {
      const porExplosiva = Number(b.explosiva) - Number(a.explosiva);
      if (porExplosiva !== 0) return porExplosiva;
      return porDescYTexto<typeof a>(
        (x) => x.crecimiento,
        (x) => `${x.termino}|${x.consulta}`,
      )(a, b);
    })
    .slice(0, 25);

  const relacionadas = trends.relacionadas
    .filter((r) => r.tipo === "top")
    .map((r) => ({ termino: r.termino, consulta: r.consulta, valor: r.valor }))
    .sort(
      porDescYTexto(
        (x) => x.valor,
        (x) => `${x.termino}|${x.consulta}`,
      ),
    )
    .slice(0, 25);

  const regiones = trends.regiones
    .map((r) => ({ termino: r.termino, region: r.region, interes: r.interes }))
    .sort(
      porDescYTexto(
        (x) => x.interes,
        (x) => `${x.termino}|${x.region}`,
      ),
    )
    .slice(0, 50);

  const comparacion = trends.terminos.map((termino) => {
    const valores = trends.interes.flatMap((p) => {
      const v = p.valores[termino];
      return v === undefined ? [] : [v];
    });
    return { termino, interesMedio: valores.length > 0 ? suma(valores) / valores.length : 0 };
  });

  return {
    terminos: trends.terminos,
    geo: trends.geo,
    interes: trends.interes.map((p) => ({ fecha: p.fecha, valores: p.valores })),
    enAlza,
    relacionadas,
    regiones,
    comparacion,
  };
}
