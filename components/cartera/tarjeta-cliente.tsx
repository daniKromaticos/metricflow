import Link from "next/link";
import { ChevronRight, CircleDashed } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { Kpi, TableroCliente } from "@/lib/contracts";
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

/**
 * Tarjeta de un cliente en la cartera: los 4 KPI que más se miran, su variación, la
 * tendencia de 12 meses y qué fuentes tiene conectadas. Toda la tarjeta abre el tablero.
 * No calcula nada: todo viene de TableroCliente.
 */
export function TarjetaCliente({ tablero }: { tablero: TableroCliente }) {
  const { cliente, resumen, actualizacion, periodo, esDemo } = tablero;
  const conectadas = FUENTES.filter((f) => actualizacion[f.clave] != null);
  const k = resumen?.kpis ?? null;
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
      className="group flex h-full flex-col gap-4 rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="flex items-start justify-between gap-3">
        <LogoCliente
          nombre={cliente.nombre}
          slug={cliente.slug}
          logoVersion={cliente.logoVersion}
          tamano="sm"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold tracking-tight">{cliente.nombre}</h2>
            {esDemo ? <DistintivoDemo /> : null}
          </div>
          <p className="text-xs text-muted-foreground">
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
        <div className="flex flex-1 items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
          <CircleDashed className="size-4 shrink-0" aria-hidden="true" />
          Ninguna fuente conectada. Abre el cliente para conectar Analytics o Search Console.
        </div>
      ) : k ? (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          <Indicador kpi={k.clicsOrganicos} />
          <Indicador kpi={k.sesionesOrganicas} />
          <Indicador kpi={k.posicionMedia} />
          <Indicador kpi={k.visibilidadIa} />
        </dl>
      ) : (
        <p className="flex-1 text-sm text-muted-foreground">
          Entra para ver las secciones disponibles.
        </p>
      )}

      <div className="mt-auto flex items-center justify-between gap-3 border-t pt-3">
        <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label="Fuentes">
          {FUENTES.map((f) => {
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
        <span className="inline-flex shrink-0 items-center gap-0.5 text-sm font-medium text-muted-foreground group-hover:text-foreground">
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

function Indicador({ kpi }: { kpi: Kpi }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="truncate text-xs text-muted-foreground">{kpi.etiqueta}</dt>
      <dd className="flex flex-wrap items-baseline gap-x-2">
        {kpi.sinDato ? (
          <span
            className="text-lg font-semibold tracking-tight"
            title="Sin datos suficientes para calcularlo"
            aria-label="Sin datos suficientes para calcularlo"
          >
            —
          </span>
        ) : (
          <>
            <span className="text-lg font-semibold tracking-tight tabular-nums">
              {formatearValor(kpi.valor, kpi.formato)}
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
  return <Skeleton className="h-56 rounded-xl" role="status" aria-label="Cargando cliente" />;
}
