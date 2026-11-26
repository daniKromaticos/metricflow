import type { SerieMensual } from "@/lib/contracts";
import { GraficoLineas } from "./grafico-lineas";
import { Panel, SinDatos } from "./seccion";
import { filasDeSeriesMensuales } from "./series";

/**
 * Una tarjeta con gráfico por serie mensual (small multiples): las series tienen escalas
 * distintas (clics vs. CTR vs. posición), así que nunca comparten eje.
 */
export function GraficosEvolucion({
  series,
  mesParcial,
  moneda,
  titulo = "Evolución mensual",
}: {
  series: SerieMensual[];
  mesParcial: string;
  moneda?: string;
  titulo?: string;
}) {
  if (series.length === 0) {
    return (
      <Panel titulo={titulo}>
        <SinDatos />
      </Panel>
    );
  }
  return (
    <section aria-label={titulo} className="grid gap-4 lg:grid-cols-2">
      {series.map((serie) => (
        <Panel key={serie.clave} titulo={serie.etiqueta} descripcion="Últimos 12 meses">
          <GraficoLineas
            titulo={`${serie.etiqueta} por mes`}
            series={[{ clave: serie.clave, etiqueta: serie.etiqueta }]}
            filas={filasDeSeriesMensuales([serie])}
            formato={serie.formato}
            moneda={moneda}
            mesParcial={mesParcial}
            invertido={serie.formato === "posicion"}
          />
        </Panel>
      ))}
    </section>
  );
}
