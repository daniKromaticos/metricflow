import type { SerieMensual } from "@/lib/contracts";
import { formatearMesCorto } from "@/components/tablero/formato";

/**
 * Línea mínima (sparkline) de una serie mensual. Excluye el mes en curso: su punto está
 * incompleto y dibujaría una caída falsa al final. Decorativa: el dato real va en los KPI.
 */
export function MiniTendencia({ serie, mesParcial }: { serie: SerieMensual; mesParcial: string }) {
  const puntos = serie.puntos.filter((p) => p.mes !== mesParcial);
  if (puntos.length < 2) return null;

  const ANCHO = 120;
  const ALTO = 32;
  const valores = puntos.map((p) => p.valor);
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  const rango = max - min || 1;
  const coords = puntos.map((p, i) => {
    const x = (i / (puntos.length - 1)) * ANCHO;
    const y = ALTO - 2 - ((p.valor - min) / rango) * (ALTO - 4);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const desde = formatearMesCorto(puntos[0]!.mes);
  const hasta = formatearMesCorto(puntos.at(-1)!.mes);

  return (
    <figure className="flex flex-col items-end gap-0.5">
      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="h-8 w-30 overflow-visible text-primary"
        aria-hidden="true"
      >
        <polyline
          points={coords.join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <figcaption className="text-[11px] text-muted-foreground">
        {serie.etiqueta} · {desde}–{hasta}
      </figcaption>
    </figure>
  );
}
