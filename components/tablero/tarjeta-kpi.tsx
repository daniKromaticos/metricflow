import { Card, CardContent } from "@/components/ui/card";
import type { Kpi, PeriodoComparado } from "@/lib/contracts";
import { formatearRango, formatearValor } from "./formato";
import { Variacion } from "./variacion";

/** Tarjeta de un indicador: valor, variación y periodo contra el que se compara. */
export function TarjetaKpi({
  kpi,
  periodo,
  moneda,
}: {
  kpi: Kpi;
  periodo: PeriodoComparado;
  moneda?: string;
}) {
  const rangoAnterior = formatearRango(periodo.anteriorDesde, periodo.anteriorHasta);
  const textoSinDato = "Sin datos suficientes para calcularlo";
  if (kpi.sinDato) {
    return (
      <Card size="sm">
        <CardContent className="flex flex-col gap-1.5">
          <p className="text-sm text-muted-foreground">{kpi.etiqueta}</p>
          <p
            className="text-2xl font-semibold tracking-tight"
            title={textoSinDato}
            aria-label={textoSinDato}
          >
            —
          </p>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1.5">
        <p className="text-sm text-muted-foreground">{kpi.etiqueta}</p>
        <p className="text-2xl font-semibold tracking-tight tabular-nums">
          {formatearValor(kpi.valor, kpi.formato, moneda)}
        </p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <Variacion variacion={kpi.variacion} mejorSiBaja={kpi.mejorSiBaja} />
          <span
            className="text-xs text-muted-foreground"
            title={
              kpi.anterior === null
                ? undefined
                : `Periodo anterior: ${formatearValor(kpi.anterior, kpi.formato, moneda)}`
            }
          >
            vs {rangoAnterior}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/** Rejilla responsive de tarjetas: una columna en móvil. */
export function RejillaKpis({
  kpis,
  periodo,
  moneda,
}: {
  kpis: Kpi[];
  periodo: PeriodoComparado;
  moneda?: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {kpis.map((kpi) => (
        <TarjetaKpi key={kpi.etiqueta} kpi={kpi} periodo={periodo} moneda={moneda} />
      ))}
    </div>
  );
}
