import Link from "next/link";
import { ChevronRight, CircleDashed } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { ClaveGrupoResumen, KpiResumen, TableroCliente } from "@/lib/contracts";
import { LogoCliente } from "@/components/clientes/logo-cliente";
import { DistintivoDemo } from "@/components/tablero/distintivos";
import { formatearFechaHora, formatearValor } from "@/components/tablero/formato";
import { Variacion } from "@/components/tablero/variacion";
import { MiniTendencia } from "./mini-tendencia";

const FUENTES = [
  { clave: "gsc", nombre: "Search Console" },
  { clave: "ga4", nombre: "Analytics" },
  { clave: "trends", nombre: "Trends" },
  { clave: "geo", nombre: "GEO" },
  { clave: "metaAds", nombre: "Meta Ads" },
] as const;

/** Los KPI que se miran de un vistazo, buscados por grupo del Resumen y clave de KPI. */
const INDICADORES: readonly { grupo: ClaveGrupoResumen; kpi: string }[] = [
  { grupo: "seo", kpi: "clicsOrganicos" },
  { grupo: "trafico", kpi: "sesionesOrganicas" },
  { grupo: "seo", kpi: "posicionMedia" },
  { grupo: "anuncios", kpi: "alcance" },
];

/**
 * Tarjeta de un cliente en la cartera: hasta 4 KPI que más se miran, su variación, la
 * tendencia de 12 meses y qué fuentes tiene conectadas. Toda la tarjeta abre el tablero.
 * No calcula nada: todo viene de TableroCliente.
 *
 * `soloConectadas` (rol cliente): lista solo las fuentes conectadas, sin las grises de «sin
 * conectar», y no le pide conectar nada (no puede: Conexiones es de la agencia).
 */
export function TarjetaCliente({
  tablero,
  soloConectadas = false,
}: {
  tablero: TableroCliente;
  soloConectadas?: boolean;
}) {
  const { cliente, resumen, actualizacion, periodo, esDemo } = tablero;
  const conectadas = FUENTES.filter((f) => actualizacion[f.clave] != null);
  // Solo los KPI de grupos conectados y con dato (el tablero ya llega recortado por el servidor según el rol).
  const indicadores = INDICADORES.flatMap(({ grupo, kpi }) => {
    const g = resumen?.grupos.find((x) => x.clave === grupo);
    const k = g?.conectado ? g.kpis.find((x) => x.clave === kpi) : undefined;
    return g && k ? [{ kpi: k, moneda: g.moneda ?? undefined }] : [];
  });
  const serie =
    !resumen || conectadas.length === 0
      ? null
      : (resumen.evolucion.find((s) => s.clave === "clics") ?? resumen.evolucion[0] ?? null);
  const ultima = conectadas
    .map((f) => actualizacion[f.clave] as string)
    .sort()
    .at(-1);

  return (
    <Link
      href={`/clientes/${cliente.slug}`}
      className="group flex flex-col gap-4 bg-card hover:bg-muted/40 p-4 rounded-xl outline-none ring-1 ring-foreground/10 focus-visible:ring-3 focus-visible:ring-ring/50 h-full transition-colors"
    >
      <div className="flex justify-between items-start gap-3">
        <LogoCliente
          nombre={cliente.nombre}
          slug={cliente.slug}
          logoVersion={cliente.logoVersion}
          tamano="sm"
        />
        <div className="flex flex-col flex-1 gap-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-base truncate tracking-tight">{cliente.nombre}</h2>
            {esDemo ? <DistintivoDemo /> : null}
          </div>
          <p className="text-muted-foreground text-xs">
            {ultima ? (
              <>
                Actualizado el{" "}
                <time dateTime={ultima} className="tabular-nums">
                  {formatearFechaHora(ultima)}
                </time>
              </>
            ) : (
              "Sin datos todavía"
            )}
          </p>
        </div>
        {serie ? <MiniTendencia serie={serie} mesParcial={periodo.mesParcial} /> : null}
      </div>

      {conectadas.length === 0 ? (
        <div className="flex flex-1 items-center gap-2 p-3 border border-dashed rounded-lg text-muted-foreground text-sm">
          <CircleDashed className="size-4 shrink-0" aria-hidden="true" />
          {soloConectadas
            ? "Aún no hay datos para este cliente."
            : "Ninguna fuente conectada. Abre el cliente para conectar Analytics o Search Console."}
        </div>
      ) : indicadores.length > 0 ? (
        <dl className="gap-x-4 gap-y-3 grid grid-cols-2">
          {indicadores.map(({ kpi, moneda }) => (
            <Indicador key={kpi.clave} kpi={kpi} moneda={moneda} />
          ))}
        </dl>
      ) : (
        <p className="flex-1 text-muted-foreground text-sm">
          Aún no hay indicadores para este cliente. Abre el tablero para ver el detalle.
        </p>
      )}

      <div className="flex justify-between items-center gap-3 mt-auto pt-3 border-t">
        <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Fuentes">
          {(soloConectadas ? conectadas : FUENTES).map((f) => {
            const activa = actualizacion[f.clave] != null;
            return (
              <li
                key={f.clave}
                className={
                  activa
                    ? "flex items-center gap-1 text-xs text-foreground"
                    : "flex items-center gap-1 text-xs text-muted-foreground/70"
                }
              >
                <span
                  className={
                    activa
                      ? "size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400"
                      : "size-1.5 rounded-full bg-muted-foreground/40"
                  }
                  aria-hidden="true"
                />
                {f.nombre}
                <span className="sr-only">{activa ? " (conectada)" : " (sin conectar)"}</span>
              </li>
            );
          })}
        </ul>
        <span className="inline-flex items-center gap-0.5 font-medium text-muted-foreground group-hover:text-foreground text-sm shrink-0">
          Ver tablero
          <ChevronRight
            className="size-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </div>
    </Link>
  );
}

function Indicador({ kpi, moneda }: { kpi: KpiResumen; moneda?: string }) {
  return (
    <div className="flex flex-col gap-0.5 min-w-0">
      <dt className="text-muted-foreground text-xs truncate">{kpi.etiqueta}</dt>
      <dd className="flex flex-wrap items-baseline gap-x-2">
        {kpi.sinDato ? (
          <span
            className="font-semibold text-lg tracking-tight"
            title="Sin datos suficientes para calcularlo"
            aria-label="Sin datos suficientes para calcularlo"
          >
            —
          </span>
        ) : (
          <>
            <span className="font-semibold tabular-nums text-lg tracking-tight">
              {formatearValor(kpi.valor, kpi.formato, moneda)}
            </span>
            <Variacion
              variacion={kpi.variacion}
              mejorSiBaja={kpi.mejorSiBaja}
              className="text-xs"
            />
          </>
        )}
      </dd>
    </div>
  );
}

export function TarjetaClienteCargando() {
  return <Skeleton className="rounded-xl h-56" role="status" aria-label="Cargando cliente" />;
}
