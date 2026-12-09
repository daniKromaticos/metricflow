import type { SerieMensual, SeriePeriodo } from "@/lib/contracts";
import { GraficoLineas } from "./grafico-lineas";
import { Panel, SinDatos } from "./seccion";
import { filasDeSeriesMensuales, filasDeSeriesPeriodo } from "./series";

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

/**
 * Igual que `GraficosEvolucion`, pero para series DENTRO del periodo elegido (por día o por mes).
 * La descripción refleja la granularidad, no una ventana fija.
 */
export function GraficosEvolucionPeriodo({
  series,
  moneda,
  titulo = "Evolución en el periodo",
}: {
  series: SeriePeriodo[];
  moneda?: string;
  titulo?: string;
}) {
  // Una serie sin puntos (periodo sin cobertura del histórico) no se dibuja vacía.
  const conPuntos = series.filter((s) => s.puntos.length > 0);
  if (conPuntos.length === 0) {
    return (
      <Panel titulo={titulo}>
        <SinDatos />
      </Panel>
    );
  }
  return (
    <section aria-label={titulo} className="grid gap-4 lg:grid-cols-2">
      {conPuntos.map((serie) => {
        const porDia = serie.granularidad === "dia";
        return (
          <Panel
            key={serie.clave}
            titulo={serie.etiqueta}
            descripcion={porDia ? "Por día" : "Por mes"}
          >
            <GraficoLineas
              titulo={`${serie.etiqueta} ${porDia ? "por día" : "por mes"}`}
              series={[{ clave: serie.clave, etiqueta: serie.etiqueta }]}
              filas={filasDeSeriesPeriodo([serie])}
              formato={serie.formato}
              moneda={moneda}
              mesParcial={serie.parcial}
              invertido={serie.formato === "posicion"}
            />
          </Panel>
        );
      })}
    </section>
  );
}
