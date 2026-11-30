import { Card, CardContent } from "@/components/ui/card";
import type { Kpi, PeriodoComparado } from "@/lib/contracts";
import { AyudaKpi } from "./ayuda-kpi";
import { ayudaDe, TEXTO_APROXIMADO } from "./ayuda-kpis";
import { formatearRango, formatearValor } from "./formato";
import { Variacion } from "./variacion";

/** Tarjeta de un indicador: valor, variación y periodo contra el que se compara. */
export function TarjetaKpi({
  kpi,
  periodo,
  moneda,
  ayuda,
}: {
  kpi: Kpi;
  periodo: PeriodoComparado;
  moneda?: string;
  /** Qué mide el indicador: pinta el icono «ⓘ» junto a la etiqueta. */
  ayuda?: string;
}) {
  const rangoAnterior = formatearRango(periodo.anteriorDesde, periodo.anteriorHasta);
  const textoSinDato = "Sin datos suficientes para calcularlo";
  if (kpi.sinDato) {
    return (
      <Card size="sm">
        <CardContent className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1">
            <p className="text-sm text-muted-foreground">{kpi.etiqueta}</p>
            {ayuda ? (
              <AyudaKpi
                etiqueta={kpi.etiqueta}
                texto={ayuda}
                nota={kpi.aproximado ? TEXTO_APROXIMADO : undefined}
              />
            ) : null}
          </div>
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
        <div className="flex items-center gap-1">
          <p className="text-sm text-muted-foreground">{kpi.etiqueta}</p>
          {ayuda ? (
            <AyudaKpi
              etiqueta={kpi.etiqueta}
              texto={ayuda}
              nota={kpi.aproximado ? TEXTO_APROXIMADO : undefined}
            />
          ) : null}
        </div>
        <p className="text-2xl font-semibold tracking-tight tabular-nums">
          {formatearValor(kpi.valor, kpi.formato, moneda)}
          {kpi.aproximado ? (
            <abbr
              data-tour="aprox"
              title={TEXTO_APROXIMADO}
              className="ml-1.5 align-middle text-xs font-normal text-muted-foreground no-underline"
            >
              aprox.
            </abbr>
          ) : null}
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
  grupo,
}: {
  /** Los del Resumen traen `clave`, con la que se busca su ayuda. */
  kpis: (Kpi & { clave?: string })[];
  periodo: PeriodoComparado;
  moneda?: string;
  /** Clave del grupo del Resumen (anuncios, trafico, ecommerce, seo) para buscar la ayuda. */
  grupo?: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {kpis.map((kpi) => (
        <TarjetaKpi
          key={kpi.etiqueta}
          kpi={kpi}
          periodo={periodo}
          moneda={moneda}
          ayuda={grupo ? ayudaDe(grupo, kpi.clave) : undefined}
        />
      ))}
    </div>
  );
}
