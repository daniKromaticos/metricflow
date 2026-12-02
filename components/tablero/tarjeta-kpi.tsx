import Link from "next/link";
import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import type { Kpi, PeriodoComparado } from "@/lib/contracts";
import { AnclasKpi } from "./anclas";
import { AyudaKpi } from "./ayuda-kpi";
import { ayudaDe, TEXTO_APROXIMADO } from "./ayuda-kpis";
import { formatearRango, formatearValor } from "./formato";
import { Variacion } from "./variacion";

/** Kpi con las claves del Resumen que apuntan a su tarjeta en la pestaña destino. */
export type KpiConAncla = Kpi & { clave?: string; anclas?: readonly string[] };

type Enlace = { href: string; etiqueta: string };

/** Tarjeta de un indicador: valor, variación y periodo contra el que se compara. */
export function TarjetaKpi({
  kpi,
  periodo,
  moneda,
  ayuda,
  anclas,
  enlace,
}: {
  kpi: Kpi;
  periodo: PeriodoComparado;
  moneda?: string;
  /** Qué mide el indicador: pinta el icono «ⓘ» junto a la etiqueta. */
  ayuda?: string;
  /** Claves del Resumen que apuntan a esta tarjeta (`#kpi-<clave>`). */
  anclas?: readonly string[];
  /** Si llega, toda la tarjeta lleva a su pestaña (enlace extendido; el ⓘ queda por encima). */
  enlace?: Enlace;
}) {
  const rangoAnterior = formatearRango(periodo.anteriorDesde, periodo.anteriorHasta);
  const textoSinDato = "Sin datos suficientes para calcularlo";
  const envuelta = Boolean(enlace) || Boolean(anclas?.length);
  const claseCard = envuelta
    ? enlace
      ? "h-full transition-shadow group-hover/kpi:shadow-md group-hover/kpi:ring-foreground/30"
      : "h-full"
    : undefined;

  const envolver = (tarjeta: ReactNode): ReactNode =>
    !envuelta ? (
      tarjeta
    ) : (
      <AnclasKpi claves={anclas ?? []} className={enlace ? "group/kpi cursor-pointer" : undefined}>
        {tarjeta}
        {enlace ? (
          <Link
            href={enlace.href}
            aria-label={enlace.etiqueta}
            className="rounded-xl outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          />
        ) : null}
      </AnclasKpi>
    );

  const encabezado = (
    <div className="flex items-center gap-1">
      <p className="text-sm text-muted-foreground">{kpi.etiqueta}</p>
      {ayuda ? (
        <span className="relative z-10">
          <AyudaKpi
            etiqueta={kpi.etiqueta}
            texto={ayuda}
            nota={kpi.aproximado ? TEXTO_APROXIMADO : undefined}
          />
        </span>
      ) : null}
    </div>
  );

  if (kpi.sinDato) {
    return envolver(
      <Card size="sm" className={claseCard}>
        <CardContent className="flex flex-col gap-1.5">
          {encabezado}
          <p
            className="text-2xl font-semibold tracking-tight"
            title={textoSinDato}
            aria-label={textoSinDato}
          >
            —
          </p>
        </CardContent>
      </Card>,
    );
  }
  return envolver(
    <Card size="sm" className={claseCard}>
      <CardContent className="flex flex-col gap-1.5">
        {encabezado}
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
    </Card>,
  );
}

/** Rejilla responsive de tarjetas: una columna en móvil. */
export function RejillaKpis({
  kpis,
  periodo,
  moneda,
  grupo,
  enlace,
}: {
  /** Los del Resumen traen `clave`, con la que se busca su ayuda; los de las pestañas, `anclas`. */
  kpis: KpiConAncla[];
  periodo: PeriodoComparado;
  moneda?: string;
  /** Clave del grupo del Resumen (anuncios, trafico, ecommerce, seo) para buscar la ayuda. */
  grupo?: string;
  /** Resumen: enlace de cada tarjeta a su pestaña (undefined = sin enlace). */
  enlace?: (clave: string, etiqueta: string) => Enlace | undefined;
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
          anclas={kpi.anclas}
          enlace={enlace && kpi.clave ? enlace(kpi.clave, kpi.etiqueta) : undefined}
        />
      ))}
    </div>
  );
}
